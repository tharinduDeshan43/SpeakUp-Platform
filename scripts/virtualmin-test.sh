#!/bin/bash
# For this domain's private synthetic evaluation only. Never run as root.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
root="$(pwd -P)"
[[ $EUID != 0 && "$root" == "$HOME/speakup-test" && -O . && "$(stat -c %a .)" == 700 ]] || { echo "Use only the private test folder as its owner."; exit 1; }
export NEXT_TELEMETRY_DISABLED=1
export PRISMA_HIDE_UPDATE_MESSAGE=1
export npm_config_cache="$root/.local/npm-cache"
unset DATABASE_URL ADMIN_DATABASE_URL PGHOST PGPORT PGPASSWORD NODE_ENV COMPOSE_LOCAL MAIL_SINK MAILPIT_PORT QUEUE_HOST STRIPE_TEST_SECRET_KEY STRIPE_TEST_WEBHOOK_SECRET CLAM_HOST CLAM_SOCKET CLAM_PORT S3_BUCKET
pg=/usr/lib/postgresql/16/bin
mkdir -p .local
[[ -O .local && ! -L .local && "$(stat -c %a .local)" == 700 ]]
data="$root/.local/pg"
exec 9>.local/setup.lock
flock -n 9 || { echo "Setup already running."; exit 1; }
running() {
  [[ -s .local/app.pid ]] || return 1
  local p cwd
  p="$(cat .local/app.pid)"
  [[ "$p" =~ ^[1-9][0-9]+$ ]] || return 1
  cwd="$(readlink "/proc/$p/cwd")" || return 1
  [[ "$cwd" == "$root" || "$cwd" == "$root/releases/"* ]] &&
    grep -qaF 'api/server.ts' "/proc/$p/cmdline"
}
start_db(){
  if ! "$pg/pg_ctl" status -D "$data" >/dev/null 2>&1; then
    "$pg/pg_ctl" -D "$data" -l "$root/.local/postgres.log" -w start 9>&-
  fi
}
case "${1:-status}" in
  status)
    [[ ! -f .local/phase ]] || cat .local/phase
    if "$pg/pg_ctl" status -D "$data" >/dev/null 2>&1; then echo "Private database running"; else echo "Private database stopped"; fi
    if running; then (if [[ -L current ]]; then cd current; fi; node --env-file="$root/.env" scripts/virtualmin-probe.mjs); else echo "Test app stopped"; fi
    exit 0 ;;
  stop|stop-app)
    if running; then
      kill -TERM "$(cat .local/app.pid)"
      for n in {1..20}; do if ! running; then break; fi; sleep 1; done
      if running; then echo "Application did not exit. Database kept running.";exit 1;fi
    fi
    if [[ "$1" == stop-app ]]; then exit 0; fi
    if "$pg/pg_ctl" status -D "$data" >/dev/null 2>&1; then "$pg/pg_ctl" -D "$data" -m fast -w stop; fi
    echo "Stopped" >.local/phase
    exit 0 ;;
  setup|start) ;;
  *) echo "Choose setup, start, status or stop."; exit 1 ;;
esac
if running; then echo "Test process already running."; exit 0; fi
phase(){ echo "$1" | tee .local/phase; }
trap 'phase "Failed at line $LINENO. See the private setup log."' ERR
code="$root"
if [[ -L current ]]; then
  code="$(readlink -f current)"
  [[ "$1" == start && "$code" == "$root/releases/"* && -O "$code" && "$(readlink -f "$code/.local")" == "$root/.local" ]]
  export TEST_PREVIEW_HOST="$(cat "$code/.preview-host")"
  unset SPEAKUP_REVISION
  if [[ -f "$code/.revision" ]]; then
    SPEAKUP_REVISION="$(cat "$code/.revision")"
    [[ "$SPEAKUP_REVISION" =~ ^[0-9a-f]{40}$ ]]
    export SPEAKUP_REVISION
  fi
fi
if [[ "$1" == setup ]]; then
  phase "Checking runtime"
  node -e 'const [a,b]=process.versions.node.split(".").map(Number);if(a<22 || a===22 && b<13)process.exit(1)'
  test -x "$pg/initdb"
  if [[ ! -e .env && ! -e .local/admin.env && ! -d "$data" ]]; then
    node scripts/virtualmin-config.mjs
  fi
  [[ -s .env && -s .local/admin.env ]]
  phase "Installing locked packages"
  npm ci --include=dev --ignore-scripts --no-audit --no-fund --fetch-retries=2
  phase "Generating Prisma client"
  npm run generate
  phase "Building Next application"
  NODE_OPTIONS=--max-old-space-size=1536 npm run build
  if [[ ! -f "$data/PG_VERSION" ]]; then
    phase "Initializing private PostgreSQL"
    "$pg/initdb" -D "$data" -U installer --auth=scram-sha-256 --encoding=UTF8 --locale=C --pwfile=<(node --env-file=.local/admin.env -p 'new URL(process.env.ADMIN_DATABASE_URL).password')
  fi
  if ! grep -q '^# SpeakUp private test' "$data/postgresql.conf"; then
    cat >> "$data/postgresql.conf" <<PG
# SpeakUp private test
listen_addresses = ''
unix_socket_directories = '$root/.local'
unix_socket_permissions = 0700
port = 56483
max_connections = 35
shared_buffers = '32MB'
log_statement = 'none'
log_min_error_statement = panic
log_parameter_max_length_on_error = 0
timezone = 'UTC'
PG
  fi
  start_db
  phase "Applying test migrations"
  node --env-file=.env --env-file=.local/admin.env scripts/migrate.mjs
  node --env-file=.env --import tsx scripts/seed.ts
else
  [[ -s .env && -f "$code/.next/BUILD_ID" && -f "$data/PG_VERSION" ]]
  start_db
fi
phase "Starting private application"
for s in market staff portal platform; do
  f=".local/$s.sock"
  if [[ -S "$f" ]]; then echo "Existing socket. Check for another process before starting."; exit 1; fi
done
cd "$code"
nohup node --env-file="$root/.env" --import tsx api/server.ts </dev/null >>.local/server.log 2>&1 9>&- 8>&- &
cd "$root"
echo "$!" > .local/app.pid
for n in {1..45}; do
  if [[ -S .local/staff.sock && -S .local/portal.sock && -S .local/platform.sock && -S .local/market.sock ]]; then
    (cd "$code" && node --env-file="$root/.env" scripts/virtualmin-probe.mjs)
    phase "Private test ready"
    exit 0
  fi
  sleep 1
done
phase "No application response. Check the private server log."
exit 1
