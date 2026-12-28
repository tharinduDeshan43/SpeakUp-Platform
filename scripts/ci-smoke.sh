#!/usr/bin/env bash
# Linux CI only. Exercise the real release switch with a disposable home and stub services.
set -euo pipefail
umask 077
source_dir="$(pwd -P)"
fixture="$(mktemp -d /tmp/speakup-XXXXXXXXXX)"
[[ $fixture =~ ^/tmp/speakup-[a-zA-Z0-9]{10}$ ]]
trap 'rm -rf -- "$fixture"' EXIT
export HOME="$fixture" PATH="$fixture/bin:$PATH"
export ENABLE_EMAIL_LOGIN=1 ENABLE_FORMS=1 ENABLE_OTP=1
export CI_RELEASE_SHA=0123456789abcdef0123456789abcdef01234567
root="$HOME/speakup-test"
gateway="$root/.local/domain-preview"
old="$root/releases/old"
mkdir -p "$old/.next" "$gateway/sessions" "$root/scripts" "$HOME/bin"
echo old >"$old/.next/BUILD_ID"
ln -s "$old" "$root/current"
printf '%s\n' DEVELOPMENT_ONLY=true PRIVATE_TEST_SOCKETS=true >"$root/.env"
for file in admin.env resend-test.json otp-sender.json; do echo '{}' >"$root/.local/$file"; done
python3 -c 'import socket,sys; s=socket.socket(socket.AF_UNIX); s.bind(sys.argv[1]); s.close()' "$root/.local/staff.sock"
echo "const HOST = 'ci.example.invalid';" >"$gateway/gateway.php"
for file in preview.js preview.css; do echo old >"$gateway/$file"; done
echo 'echo previous "$1" >>"$HOME/log"' >"$root/scripts/virtualmin-test.sh"
cp "$root/scripts/virtualmin-test.sh" "$HOME/old.sh"
cp "$gateway/gateway.php" "$HOME/old.php"
cat >"$HOME/bin/npm" <<'STUB'
#!/usr/bin/env bash
set -eu
if [[ "$*" == "run build:preview" ]]; then
  mkdir -p .local/domain-package
  cp scripts/domain/gateway.php .local/domain-package/
  echo 'New form' >.local/domain-package/preview.js
  echo new >.local/domain-package/preview.css
fi
STUB
cat >"$HOME/bin/node" <<'STUB'
#!/usr/bin/env bash
if [[ "$1" == scripts/ci-health.mjs && "$BREAK_HEALTH" == yes ]]; then exit 17; fi
exit 0
STUB
cat >"$HOME/bin/curl" <<'STUB'
#!/usr/bin/env bash
case "${!#}" in
  */preview.js) echo 200 ;;
  */api/me) echo 401 ;;
  */api/email-mode) echo '{"personal":true}' ;;
  *) echo '/speakup-test/preview.js' ;;
esac
STUB
chmod 700 "$HOME/bin/"*
for trial in failed passed; do
  candidate="$root/releases/$trial"
  mkdir -p "$candidate/scripts/domain"
  echo 'echo candidate "$1" >>"$HOME/log"' >"$candidate/scripts/virtualmin-test.sh"
  cat >"$candidate/scripts/domain/gateway.php" <<'PHP'
<?php
const HOST = 'preview.example.invalid';
const ROOT = '/home/test-account/speakup-test';
// SPEAKUP_EMAIL_OTP email-mode
PHP
done
if (cd "$root/releases/failed" && BREAK_HEALTH=yes bash "$source_dir/scripts/deploy-release.sh" ci.example.invalid) >"$HOME/rollback" 2>&1; then
  echo 'A failed health probe must fail the release.' >&2
  exit 1
fi
grep -Fxq 'Stage: health' "$HOME/rollback" || { cat "$HOME/rollback"; exit 1; }
grep -Fxq 'Previous release healthy.' "$HOME/rollback"
grep -Fxq 'previous start' "$HOME/log"
[[ $(readlink -f "$root/current") == "$old" ]]
cmp "$HOME/old.sh" "$root/scripts/virtualmin-test.sh"
cmp "$HOME/old.php" "$gateway/gateway.php"
for file in preview.js preview.css; do grep -Fxq old "$gateway/$file"; done
(cd "$root/releases/passed" && BREAK_HEALTH=no bash "$source_dir/scripts/deploy-release.sh" ci.example.invalid)
[[ $(readlink -f "$root/current") == "$root/releases/passed" ]]
grep -Fxq "$CI_RELEASE_SHA" "$root/current/.revision"
grep -Fxq new "$gateway/preview.css"
grep -Fxq 'candidate start' "$HOME/log"
grep -Fxq '{}' "$root/.local/otp-sender.json"
echo 'Failed switch rolled back and healthy release activated in disposable test home.'
