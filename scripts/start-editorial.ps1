# Run alongside the local Django preview. A disabled desk leaves the worker idle.
$ErrorActionPreference = 'Stop'
$env:PYTHONUNBUFFERED = '1'
$root = Split-Path -Parent $PSScriptRoot
$localUv = Join-Path $root '.local/tools/bin/uv.exe'
if (Test-Path -LiteralPath $localUv) {
    $uv = $localUv
    $env:UV_CACHE_DIR = Join-Path $root '.local/uv-cache'
    $env:UV_PYTHON_INSTALL_DIR = Join-Path $root '.local/uv-python'
} else {
    $uv = (Get-Command uv -ErrorAction Stop).Source
}
Push-Location -LiteralPath (Join-Path $root 'backend')
try {
    & $uv run --locked --env-file ../.env python manage.py run_editorial --init
    if ($LASTEXITCODE) { throw 'Unable to initialize the editorial author.' }
    & $uv run --locked --env-file ../.env python manage.py run_editorial --watch
    if ($LASTEXITCODE) { throw 'Editorial scheduler exited.' }
} finally {
    Pop-Location
}
