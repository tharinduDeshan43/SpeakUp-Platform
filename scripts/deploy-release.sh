#!/usr/bin/env bash
# Upgrade an existing synthetic test installation only. Do not create a public route.
set -euo pipefail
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
for f in "$root/.env" "$root/.local/admin.env" "$gateway/access.sha256"; do
  [[ -s "$f" && -O "$f" && ! -L "$f" && $(stat -c %a "$f") == 600 ]]
done
grep -qx 'DEVELOPMENT_ONLY=true' "$root/.env"
grep -qx 'PRIVATE_TEST_SOCKETS=true' "$root/.env"
grep -Fq "const HOST = '$domain';" "$gateway/gateway.php"
[[ -S "$root/.local/staff.sock" && -f "$control" && ! -L "$control" ]]
previous="$root"
if [[ -L "$current" ]]; then
  previous="$(readlink -f "$current")"
  [[ "$(dirname "$previous")" == "$root/releases" && -s "$previous/.next/BUILD_ID" ]]
else
  [[ ! -e "$current" && -s "$root/.next/BUILD_ID" ]]
fi
check_gate(){
  local base="https://$domain/speakup-test/"
  curl -fsS --max-time 12 "$base" | grep 'name="access"' >/dev/null
  [[ "$(curl -sS --max-time 12 -o /dev/null -w '%{http_code}' "${base}preview.js")" == 401 ]]
}
check_gate
export NEXT_TELEMETRY_DISABLED=1 PRISMA_HIDE_UPDATE_MESSAGE=1 npm_config_cache="$root/.local/npm-cache"
npm ci --include=dev --ignore-scripts --no-audit --no-fund
npm run generate
NODE_OPTIONS=--max-old-space-size=1536 npm run build
npm run build:preview
mv .local/domain-package bundle
rmdir .local
ln -s "$root/.local" .local
printf '%s\n' "$domain" > .preview-host
# Only backward-compatible migrations are eligible for this process.
node --env-file="$root/.env" --env-file="$root/.local/admin.env" scripts/migrate.mjs
(cd "$root" && node "$candidate/scripts/test-services.mjs")
for asset in preview.js preview.css; do cp "$gateway/$asset" "old-$asset"; done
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
  trap - EXIT
  echo "Restoring previous test application."
  bash "$control" stop-app || exit 1
  if [[ "$(readlink -f "$current" || true)" == "$candidate" ]]; then
    if [[ "$previous" == "$root" ]]; then
      mv -T "$current" "$candidate/failed-link"
    else
      switch_to "$previous"
    fi
  fi
  for asset in preview.js preview.css; do replace "old-$asset" "$gateway/$asset" 600; done
  replace old-controller.sh "$control" 700
  bash "$control" start 8>&-
  exit 1
}
replace scripts/virtualmin-test.sh "$control" 700
trap recover EXIT
bash "$control" stop-app
switch_to "$candidate"
for asset in preview.js preview.css; do replace "bundle/$asset" "$gateway/$asset" 600; done
bash "$control" start
node --env-file="$root/.env" scripts/virtualmin-probe.mjs
check_gate
trap - EXIT
echo 'Private application verified.'
