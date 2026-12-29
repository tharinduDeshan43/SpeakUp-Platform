#!/usr/bin/env bash
# No outside connections or customer material. A real clamd loads only an inert test marker.
set -euo pipefail
dir="$(mktemp -d /tmp/speakup-scan-XXXXXXXX)"
[[ $dir =~ ^/tmp/speakup-scan-[A-Za-z0-9]{8}$ ]]
name="speakup-scan-$$"
cleanup() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  rm -rf -- "$dir"
}
trap cleanup EXIT
mkdir "$dir/db"
marker=SPEAKUP_SYNTHETIC_REJECT_2026
printf 'SpeakUp.Inert.Test:0:*:%s\n' "$(printf '%s' "$marker" | od -An -tx1 | tr -d ' \n')" >"$dir/db/fixture.ndb"
cat >"$dir/clamd.conf" <<'CONF'
DatabaseDirectory /probe/db
LocalSocket /probe/scan.sock
LocalSocketMode 600
LogTime yes
Foreground yes
CONF
docker run -d --name "$name" --network none --user "$(id -u):$(id -g)" --cap-drop ALL \
  --security-opt no-new-privileges --mount "type=bind,source=$dir,target=/probe" \
  --entrypoint clamd clamav/clamav:stable_base --config-file=/probe/clamd.conf >/dev/null
for n in {1..40}; do
  if [[ -S "$dir/scan.sock" ]]; then break; fi
  if [[ $(docker inspect -f '{{.State.Running}}' "$name") != true ]]; then break; fi
  sleep 1
done
if [[ ! -S "$dir/scan.sock" ]]; then docker logs "$name"; exit 1; fi
CLAM_HOST='' CLAM_SOCKET="$dir/scan.sock" MARKER="$marker" node --env-file=.env --import tsx --input-type=module <<'JS'
import {scan} from "./api/evidence.ts";
import {ScanRejected} from "./api/scanner.ts";
import assert from "node:assert/strict";
await scan(Buffer.from("Clean synthetic control"));
await assert.rejects(scan(Buffer.from(process.env.MARKER)),ScanRejected);
await scan(Buffer.from("Second clean control"));
console.log("ClamAV engine accepted both controls and rejected the synthetic marker.");
JS
