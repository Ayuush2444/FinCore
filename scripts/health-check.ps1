$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
docker compose ps
if ($LASTEXITCODE -ne 0) { throw 'Compose status failed.' }
$address = docker compose port frontend 3000
if ($LASTEXITCODE -ne 0) { throw 'Could not determine the published frontend port.' }
foreach ($path in 'health','ready') {
    Invoke-RestMethod "http://$address/api/v1/$path" | ConvertTo-Json -Depth 4
}

