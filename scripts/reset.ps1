$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if ((Read-Host 'Reset permanently removes all FinCore records. Type RESET FINCORE to continue') -cne 'RESET FINCORE') { return }
docker compose stop frontend backend worker
if ($LASTEXITCODE -ne 0) { throw 'Could not stop application services.' }
docker compose up -d --wait postgres redis
if ($LASTEXITCODE -ne 0) { throw 'Could not start data services.' }
docker compose exec -T postgres psql -U fincore -d fincore -v ON_ERROR_STOP=1 -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public AUTHORIZATION fincore;'
if ($LASTEXITCODE -ne 0) { throw 'Database reset failed.' }
docker compose exec -T redis redis-cli FLUSHDB
if ($LASTEXITCODE -ne 0) { throw 'Cache reset failed.' }
docker compose up -d --wait
exit $LASTEXITCODE

