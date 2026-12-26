param([string]$Bin = "C:\Program Files\PostgreSQL\18\bin", [switch]$Stop)
$ErrorActionPreference = 'Stop'
Set-Location "$PSScriptRoot\.."
$dir = Join-Path (Get-Location) '.local'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$data = Join-Path $dir 'pg'
if ($Stop) { & "$Bin\pg_ctl.exe" stop -D $data -m fast; exit $LASTEXITCODE }
if (!(Test-Path .env)) { node scripts/env.mjs }
if (!(Test-Path "$data\PG_VERSION")) {
 $db = (Get-Content .env | Where-Object { $_ -match '^ADMIN_DATABASE_URL=' })
 if ($db -notmatch 'postgresql://installer:([a-f0-9]+)@127.0.0.1:55482/postgres$') {throw "Use a fresh local environment"}
 Set-Content "$dir\pw" $Matches[1] -Encoding ascii
 try {
   & "$Bin\initdb.exe" -D $data -U installer --auth=scram-sha-256 "--pwfile=$dir\pw" --encoding=UTF8 --locale=C
   if ($LASTEXITCODE) {throw "initdb failed"}
 } finally {Remove-Item -LiteralPath "$dir\pw"}
}
& "$Bin\pg_ctl.exe" status -D $data
if ($LASTEXITCODE) {
 & "$Bin\pg_ctl.exe" start -D $data -l "$dir\postgres.log" -o "-p 55482 -h 127.0.0.1 -c log_statement=none -c log_min_error_statement=panic -c log_parameter_max_length_on_error=0" -w
 if ($LASTEXITCODE) { throw "Could not start PostgreSQL" }
}
