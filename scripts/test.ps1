param([switch]$Integration, [switch]$Browser)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
function Assert-Command { if ($LASTEXITCODE -ne 0) { throw "Command exited with status $LASTEXITCODE" } }
npm.cmd --prefix backend run build
Assert-Command
npm.cmd --prefix backend test
Assert-Command
npm.cmd --prefix frontend run build
Assert-Command
npm.cmd --prefix frontend run test:component
Assert-Command
Push-Location analytics-service
try {
    & ../.venv/Scripts/python.exe -m pytest
    Assert-Command
} finally { Pop-Location }
if ($Integration) {
    if (!$env:DATABASE_URL) { throw 'Set DATABASE_URL to an isolated migrated test database.' }
    npm.cmd --prefix backend run migrate
    Assert-Command
    npm.cmd --prefix backend run seed
    Assert-Command
    $env:FINCORE_DB_TEST = '1'
    npm.cmd --prefix backend test
    Assert-Command
}
if ($Browser) {
    $env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $PWD '.cache/playwright'
    npm.cmd --prefix frontend test
    Assert-Command
}

