$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$env:TEMP = Join-Path $PWD '.tmp'
$env:TMP = $env:TEMP
New-Item -ItemType Directory -Force $env:TEMP | Out-Null
foreach ($tool in 'node','npm.cmd','python','docker') { Get-Command $tool -ErrorAction Stop | Out-Null }
function Assert-Command { if ($LASTEXITCODE -ne 0) { throw "Command exited with status $LASTEXITCODE" } }
if (!(Test-Path '.env')) {
    $lines = foreach ($name in 'POSTGRES_PASSWORD','MFA_SECRET','WEBHOOK_SECRET') {
        $secret = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
        Assert-Command
        "$name=$secret"
    }
    [IO.File]::WriteAllLines((Join-Path $PWD '.env'), $lines)
}
if (!(Test-Path '.venv/Scripts/python.exe')) { python -m venv .venv; Assert-Command }
& ./.venv/Scripts/python.exe -m pip install --cache-dir .cache/pip -r analytics-service/requirements.txt
Assert-Command
foreach ($project in 'backend','frontend') {
    npm.cmd ci --prefix $project --cache .cache/npm
    Assert-Command
}

