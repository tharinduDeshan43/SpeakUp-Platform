#!/usr/bin/env bash
# Only a restricted request. The test host checks the actual run and fetches its own source.
set -euo pipefail
umask 077
[[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_REF:-} == refs/heads/main ]]
[[ ${GITHUB_EVENT_NAME:-} == push || ${GITHUB_EVENT_NAME:-} == workflow_dispatch ]]
[[ $GITHUB_SHA =~ ^[0-9a-f]{40}$ && $(git rev-parse HEAD) == "$GITHUB_SHA" ]]
[[ $GITHUB_RUN_ID =~ ^[1-9][0-9]+$ && $GITHUB_RUN_ATTEMPT =~ ^[1-9][0-9]*$ ]]
for label in VM_TEST_HOST VM_TEST_USER VM_TEST_PORT VM_TEST_DOMAIN VM_TEST_KNOWN_HOSTS VM_TEST_SSH_KEY; do
  if [[ -z ${!label:-} ]]; then echo "::error::Missing environment secret $label"; exit 1; fi
done
[[ $VM_TEST_USER =~ ^[a-zA-Z_][a-zA-Z0-9_.-]*$ && $VM_TEST_USER != root ]]
[[ $VM_TEST_PORT =~ ^[1-9][0-9]{0,4}$ && $VM_TEST_PORT -le 65535 ]]
for host in "$VM_TEST_HOST" "$VM_TEST_DOMAIN"; do
  [[ $host =~ ^[a-z0-9][a-z0-9.-]*\.[a-z0-9]+$ ]]
done
dir="$(mktemp -d)"
trap 'rm -f "$dir/key" "$dir/hosts" "$dir/ssh-log" "$dir/output"; rmdir "$dir"' EXIT
printf '%s\n' "$VM_TEST_SSH_KEY" >"$dir/key"
printf '%s\n' "$VM_TEST_KNOWN_HOSTS" >"$dir/hosts"
unset VM_TEST_SSH_KEY VM_TEST_KNOWN_HOSTS
ssh-keygen -y -P '' -f "$dir/key" >/dev/null
ssh-keygen -F "$VM_TEST_HOST" -f "$dir/hosts" >/dev/null
echo "Requesting test deployment for $GITHUB_SHA"
if ! ssh -nT -F /dev/null -p "$VM_TEST_PORT" -o BatchMode=yes -o ConnectTimeout=20 \
  -o IdentitiesOnly=yes -o IdentityAgent=none -o StrictHostKeyChecking=yes -o HostKeyAlias="$VM_TEST_HOST" \
  -o "UserKnownHostsFile=$dir/hosts" -o GlobalKnownHostsFile=/dev/null -o ForwardAgent=no \
  -o ServerAliveInterval=20 -o ServerAliveCountMax=6 -i "$dir/key" "$VM_TEST_USER@$VM_TEST_HOST" \
  "speakup-deploy $GITHUB_SHA $GITHUB_RUN_ID $GITHUB_RUN_ATTEMPT" >"$dir/output" 2>"$dir/ssh-log"; then
  grep -E '^(SpeakUp CD: [A-Za-z0-9 .]+|Stage: [a-z ]+|Step failed at line [0-9]+|Restoring previous test application\.|Previous release healthy\.)$' "$dir/ssh-log" || true
  if grep -qi 'permission denied' "$dir/ssh-log"; then echo "::error::Test deployment key not authorized.";
  elif grep -qi 'host key verification failed' "$dir/ssh-log"; then echo "::error::Pinned host key check failed.";
  elif grep -qiE 'timed out|connection refused|network is unreachable' "$dir/ssh-log"; then echo "::error::SSH connection unavailable.";
  else echo "::error::Test deployment not confirmed. Check private release log and release lock."; fi
  exit 1
fi
grep -Eq "^(Active and healthy|Already active) $GITHUB_SHA$" "$dir/output"
echo "Test server confirmed release. Checking the public HTTPS route."
node scripts/ci/health.mjs "$VM_TEST_DOMAIN" "$GITHUB_SHA"
printf '### Virtualmin test release\n\nVerified commit \x60%s\x60 over HTTPS. Company OTP remains enabled.\n' "$GITHUB_SHA" >> "$GITHUB_STEP_SUMMARY"
