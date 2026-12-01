$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
docker compose up --build --wait
if ($LASTEXITCODE -ne 0) { throw 'Compose startup failed.' }
docker compose port frontend 3000
if ($LASTEXITCODE -ne 0) { throw 'Could not determine the published frontend port.' }

