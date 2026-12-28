#!/usr/bin/env bash
# Existing synthetic installation only. A shared gate change requires an explicit operator action.
set -euo pipefail
trap 'echo "Step failed at line $LINENO" >&2' ERR
umask 077
root="$HOME/speakup-test"
candidate="$(pwd -P)"
domain="$1"
[[ $EUID != 0 && "$domain" =~ ^[a-z0-9][a-z0-9.-]*\.[a-z0-9]+$ ]]
[[ "$(dirname "$candidate")" == "$root/releases" && -O . && ! -e .local && ! -e .env ]]
for folder in "$root" "$root/releases" "$root/.local" "$root/.local/domain-preview"; do
  [[ -O "$folder" && -d "$folder" && ! -L "$folder" && $(stat -c %a "$folder") == 700 ]]
done
exec 8>"$root/.local/release.lock"
flock -n 8
gateway="$root/.local/domain-preview"
control="$root/scripts/virtualmin-test.sh"
current="$root/current"
for f in "$root/.env" "$root/.local/admin.env" "$root/.local/resend-test.json"; do
  [[ -s "$f" && -O "$f" && ! -L "$f" && $(stat -c %a "$f") == 600 ]]
done
grep -qx 'DEVELOPMENT_ONLY=true' "$root/.env"
grep -qx 'PRIVATE_TEST_SOCKETS=true' "$root/.env"
grep -Fq "const HOST = '$domain';" "$gateway/gateway.php"
[[ -O "$gateway/sessions" && -d "$gateway/sessions" && ! -L "$gateway/sessions" && $(stat -c %a "$gateway/sessions") == 700 ]]
[[ -S "$root/.local/staff.sock" && -f "$control" && ! -L "$control" ]]
previous="$root"
if [[ -L "$current" ]]; then
  previous="$(readlink -f "$current")"
  [[ "$(dirname "$previous")" == "$root/releases" && -s "$previous/.next/BUILD_ID" ]]
else
  [[ ! -e "$current" && -s "$root/.next/BUILD_ID" ]]
fi
base="https://$domain/speakup-test/"
check_entry(){
  local page
  page="$(curl -fsS --max-time 12 "$base")" || return 1
  [[ "$page" == *'/speakup-test/preview.js'* && "$page" != *'name="access"'* ]] || return 1
  [[ "$(curl -sS --max-time 12 -o /dev/null -w '%{http_code}' "${base}preview.js")" == 200 ]]
}
assets=(preview.js preview.css)
if [[ -n ${CI_RELEASE_SHA:-} ]]; then
  [[ $CI_RELEASE_SHA =~ ^[0-9a-f]{40}$ && ${ENABLE_EMAIL_LOGIN:-0} == 1 && "$HOME" =~ ^(/home/[a-zA-Z_][a-zA-Z0-9_.-]*|/tmp/speakup-[a-zA-Z0-9]{10})$ ]]
  [[ -f "$root/.local/otp-sender.json" && -O "$root/.local/otp-sender.json" && ! -L "$root/.local/otp-sender.json" && $(stat -c %a "$root/.local/otp-sender.json") == 600 ]]
  printf '%s\n' "$CI_RELEASE_SHA" >.revision
  # Substitute only the two private constants that the public export replaces.
  sed -i -e "s|^const HOST = 'preview.example.invalid';$|const HOST = '$domain';|" \
         -e "s|^const ROOT = '/home/test-account/speakup-test';$|const ROOT = '$root';|" scripts/domain/gateway.php
  check_entry
fi
if [[ ${ENABLE_EMAIL_LOGIN:-0} == 1 ]]; then
  [[ -O "$gateway/gateway.php" && ! -L "$gateway/gateway.php" ]]
  grep -Fq "const HOST = '$domain';" scripts/domain/gateway.php
  grep -Fq "const ROOT = '$root';" scripts/domain/gateway.php
  grep -Fq SPEAKUP_EMAIL_OTP scripts/domain/gateway.php
  if [[ ${ENABLE_OTP:-0} == 1 ]]; then grep -Fq email-mode scripts/domain/gateway.php; fi
  php -l scripts/domain/gateway.php
  assets+=(gateway.php)
else
  # CI cannot remove an existing shared password.
  grep -Fq SPEAKUP_EMAIL_OTP "$gateway/gateway.php" || { echo 'Explicit email-login upgrade required.'; exit 1; }
  check_entry
fi
echo "Stage: dependencies"
export NEXT_TELEMETRY_DISABLED=1 PRISMA_HIDE_UPDATE_MESSAGE=1 npm_config_cache="$root/.local/npm-cache"
npm ci --include=dev --ignore-scripts --no-audit --no-fund
echo "Stage: build"
npm run generate
NODE_OPTIONS=--max-old-space-size=1536 npm run build
npm run build:preview
mv .local/domain-package bundle
rmdir .local
ln -s "$root/.local" .local
printf '%s\n' "$domain" > .preview-host
node --import tsx --input-type=module -e 'import {testInbox} from "./api/resend-test.ts"; if (!testInbox()) process.exit(1)'
# Only backward-compatible migrations are eligible for this process.
if [[ -n ${CI_RELEASE_SHA:-} ]]; then
  node "$root/.local/ci/receiver.mjs" --guard
  node --env-file="$root/.env" --import tsx --input-type=module -e 'import {otpSender} from "./api/resend-test.ts"; if (otpSender()?.provider !== "gmail") process.exit(1)'
fi
echo "Stage: database checks"
node --env-file="$root/.env" --env-file="$root/.local/admin.env" scripts/migrate.mjs
(cd "$root" && node "$candidate/scripts/test-services.mjs")
for asset in "${assets[@]}"; do cp "$gateway/$asset" "old-$asset"; done
cp "$control" old-controller.sh
replace(){
  install -m "$3" "$1" "$2.next"
  mv -Tf "$2.next" "$2"
}
switch_to(){
  ln -s "$1" "$candidate/selected"
  mv -Tf "$candidate/selected" "$current"
}
recover(){
  trap - EXIT HUP INT TERM
  echo "Restoring previous test application."
  bash "$control" stop-app || exit 1
  if [[ "$(readlink -f "$current" || true)" == "$candidate" ]]; then
    if [[ "$previous" == "$root" ]]; then
      mv -T "$current" "$candidate/failed-link"
    else
      switch_to "$previous"
    fi
  fi
  for asset in "${assets[@]}"; do replace "old-$asset" "$gateway/$asset" 600; done
  replace old-controller.sh "$control" 700
  bash "$control" start 8>&-
  if check_entry && node --env-file="$root/.env" "$previous/scripts/virtualmin-probe.mjs" --email-login; then
    echo 'Previous release healthy.'
  fi
  exit 1
}
echo "Stage: switch"
trap recover EXIT
trap 'exit 1' HUP INT TERM
replace scripts/virtualmin-test.sh "$control" 700
bash "$control" stop-app
switch_to "$candidate"
for asset in "${assets[@]}"; do replace "bundle/$asset" "$gateway/$asset" 600; done
bash "$control" start
node --env-file="$root/.env" scripts/virtualmin-probe.mjs --email-login
if [[ ${ENABLE_FORMS:-0} == 1 ]]; then
  grep -Fq "New form" "$gateway/preview.js"
  ! grep -Fq "Fictional data only" "$gateway/preview.js" || exit 1
fi
# Allow PHP to refresh its cached entry point.
ready=0
for n in {1..8}; do
  if check_entry; then ready=1; break; fi
  sleep 2
done
[[ "$ready" == 1 ]]
for surface in company intalent; do
  status="$(curl -sS --max-time 12 -o /dev/null -w '%{http_code}' -H "Origin: https://$domain" -H 'X-Speak: 1' --data 'payload=%7B%7D' "${base}$surface/api/me")"
  [[ "$status" == 401 ]]
done
if [[ ${ENABLE_OTP:-0} == 1 ]]; then
  curl -fsS --max-time 12 -H "Origin: https://$domain" -H 'X-Speak: 1' --data 'payload=%7B%7D' "${base}company/api/email-mode" | grep -Eq '^\{"personal":(true|false)\}$'
fi
if [[ -n ${CI_RELEASE_SHA:-} ]]; then
  echo "Stage: health"
  node --env-file="$root/.env" scripts/virtualmin-probe.mjs --otp --require-active
  node scripts/ci/health.mjs "$domain" "$CI_RELEASE_SHA"
fi
trap - EXIT HUP INT TERM
echo 'Direct entry and signed-out staff checks passed.'
# One-time maintenance only when upgrading from the first automated release.
# The app is already healthy. Maintenance errors must not undo activation.
if [[ -n ${CI_RELEASE_SHA:-} && -f "$previous/.revision" ]] &&
   grep -Fxq 'be7d0cbc530bd721ea10f971002593f686e63696' "$previous/.revision"; then
  node scripts/ci/cleanup.mjs "$previous"
fi
