#!/bin/bash
set -eu
umask 077
root=/home/test-account/speakup-test
target=/home/test-account/public_html/speakup-test
cd "$(dirname "$0")"
[[ "$(pwd -P)" == "$root/.local/domain-preview" && "$(id -un)" == test-account && "$(stat -c %a .)" == 700 ]]
if [[ "${1:-check}" != disable ]]; then
  php -l gateway.php
  php -l index.php
  php -r 'if (!function_exists("curl_init") || !defined("CURLOPT_UNIX_SOCKET_PATH")) exit(1);'
  test -s preview.css && test -s preview.js
  [[ -S "$root/.local/staff.sock" && -S "$root/.local/portal.sock" && -S "$root/.local/market.sock" && -S "$root/.local/platform.sock" ]]
fi
case "${1:-check}" in
  check) echo "Private files checked"; exit 0 ;;
  enable)
    [[ ! -e "$target" && ! -L "$target" ]]
    [[ -s access.sha256 && "$(stat -c %a access.sha256)" == 600 ]]
    grep -Eq '^[a-f0-9]{64}$' access.sha256
    mkdir -p -m 700 sessions
    [[ ! -L sessions && "$(stat -c %a sessions)" == 700 ]]
    incoming="$(mktemp -d "$root/.local/domain-web.XXXXXXXX")"
    install -m 0644 htaccess.txt "$incoming/.htaccess"
    install -m 0644 index.php "$incoming/index.php"
    chmod 0750 "$incoming"
    mv -Tn "$incoming" "$target"
    test ! -e "$incoming"
    echo "Private test gate installed" ;;
  disable)
    [[ -d "$target" && ! -L "$target" ]]
    cmp index.php "$target/index.php"
    cmp htaccess.txt "$target/.htaccess"
    [[ "$(find "$target" -mindepth 1 -maxdepth 1 | wc -l)" == 2 ]]
    mv -Tn "$target" "$root/.local/preview-disabled-$(date +%s)"
    test ! -e "$target"
    echo "Test gate disabled" ;;
  *) exit 2 ;;
esac
