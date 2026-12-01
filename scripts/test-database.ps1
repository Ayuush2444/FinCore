param([switch]$Coverage)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
function Assert-Command { if ($LASTEXITCODE -ne 0) { throw "Command exited with status $LASTEXITCODE" } }
$settings = docker compose config --format json
Assert-Command
$config = $settings | ConvertFrom-Json
$primaryUrl = [URI]$config.services.backend.environment.DATABASE_URL
if ($primaryUrl.Host -ne 'postgres' -or $primaryUrl.AbsolutePath -ne '/fincore') {
    throw 'The test database must use the bundled local PostgreSQL container.'
}
$testDatabase = 'fincore_test_' + [Guid]::NewGuid().ToString('N')
$testUrl = [UriBuilder]::new($primaryUrl)
$testUrl.Path = '/' + $testDatabase
$tests = Join-Path $PWD 'backend/tests'
$coverageDir = Join-Path $PWD 'evidence/coverage'
New-Item -ItemType Directory -Force $coverageDir | Out-Null
$run = 'npm run migrate && npm run seed && npm test'
if ($Coverage) {
    $run += ' -- --coverage.enabled --coverage.reporter=text --coverage.reporter=json-summary --coverage.reportsDirectory=/reports/backend'
}
docker compose exec -T postgres createdb -U fincore $testDatabase
Assert-Command
try {
    $arguments = @('compose','run','--rm','--no-deps','-e','FINCORE_DB_TEST=1','-e',"DATABASE_URL=$($testUrl.Uri.AbsoluteUri)",'-v',"${tests}:/app/tests:ro",'-v',"${coverageDir}:/reports",'backend','sh','-c',$run)
    docker @arguments
    Assert-Command
} finally {
    docker compose exec -T postgres dropdb -U fincore $testDatabase
    Assert-Command
}
