$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
New-Item -ItemType Directory -Force evidence/test-results | Out-Null
& powershell -NoProfile -File ./scripts/test.ps1 *>&1 | Tee-Object evidence/test-results/local-validation.txt
exit $LASTEXITCODE

