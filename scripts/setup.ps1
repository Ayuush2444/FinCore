param([switch]$RecreatePython)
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
$venv = Join-Path $PWD '.venv'
if ($RecreatePython -and (Test-Path -LiteralPath $venv)) {
    $directory = Get-Item -LiteralPath $venv -Force
    if (!$directory.PSIsContainer -or $directory.FullName -ne $venv -or
        ($directory.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'The .venv path must be an ordinary directory inside the FinCore workspace.'
    }
    python -m venv --clear $venv
    Assert-Command
} elseif (!(Test-Path '.venv/Scripts/python.exe')) {
    python -m venv $venv
    Assert-Command
}
& ./.venv/Scripts/python.exe -m pip install --cache-dir .cache/pip -r analytics-service/requirements-dev.txt
Assert-Command
foreach ($project in 'backend','frontend') {
    npm.cmd ci --prefix $project --cache .cache/npm
    Assert-Command
}

