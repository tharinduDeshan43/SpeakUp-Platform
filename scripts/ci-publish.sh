#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_EVENT_NAME:-} == workflow_dispatch ]]
[[ $GITHUB_SHA =~ ^[0-9a-f]{40}$ && $(git rev-parse HEAD) == "$GITHUB_SHA" ]]
[[ $VM_TEST_USER =~ ^[a-zA-Z_][a-zA-Z0-9_.-]*$ && $VM_TEST_USER != root ]]
[[ $VM_TEST_PORT =~ ^[1-9][0-9]{0,4}$ && $VM_TEST_PORT -le 65535 ]]
for host in "$VM_TEST_HOST" "$VM_TEST_DOMAIN"; do
  [[ $host =~ ^[a-z0-9][a-z0-9.-]*\.[a-z0-9]+$ ]]
done
[[ -n "$VM_TEST_SSH_KEY" && -n "$VM_TEST_KNOWN_HOSTS" ]]
dir="$(mktemp -d)"
trap 'rm -f "$dir/key" "$dir/hosts" "$dir/code.tar.gz"; rmdir "$dir"' EXIT
printf '%s\n' "$VM_TEST_SSH_KEY" >"$dir/key"
printf '%s\n' "$VM_TEST_KNOWN_HOSTS" >"$dir/hosts"
unset VM_TEST_SSH_KEY VM_TEST_KNOWN_HOSTS
git archive --format=tar.gz -o "$dir/code.tar.gz" "$GITHUB_SHA" -- api app prisma public shared \
  package.json package-lock.json next.config.mjs postcss.config.mjs tsconfig.json prisma.config.ts \
  scripts/{virtualmin-test.sh,virtualmin-probe.mjs,migrate.mjs,deploy-release.sh,test-services.mjs} \
  scripts/domain/{build.mjs,client.tsx,preview.css,index.php,gateway.php,htaccess.txt,install.sh}
sum="$(sha256sum "$dir/code.tar.gz" | cut -d' ' -f1)"
# All arguments have been restricted to shell-safe values above.
ssh -T -F /dev/null -p "$VM_TEST_PORT" -o BatchMode=yes -o ConnectTimeout=20 \
  -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o "UserKnownHostsFile=$dir/hosts" \
  -o GlobalKnownHostsFile=/dev/null -i "$dir/key" "$VM_TEST_USER@$VM_TEST_HOST" \
  "bash -c 'set -euo pipefail
   umask 077
   cd ~/speakup-test
   [[ ! -L releases && -O . && -f .local/domain-preview/access.sha256 ]]
   mkdir -p releases
   cd \"\$(mktemp -d releases/$GITHUB_SHA.XXXXXXXX)\"
   cat > code.tar.gz
   echo \"$sum  code.tar.gz\" | sha256sum -c -
   tar --no-same-owner -xzf code.tar.gz
   bash scripts/deploy-release.sh $VM_TEST_DOMAIN > deploy.log 2>&1 ||
     { echo \"Test release failed. Inspect the private release log.\"; exit 1; }'" <"$dir/code.tar.gz"
echo "Verified private test release $GITHUB_SHA."
