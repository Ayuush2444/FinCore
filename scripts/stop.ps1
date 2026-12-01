Set-Location (Join-Path $PSScriptRoot '..')
docker compose -f docker-compose.yml -f docker-compose.tls.yml -f docker-compose.monitoring.yml stop
exit $LASTEXITCODE

