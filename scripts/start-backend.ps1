# Use the workspace copy of uv when present, so the preview is restartable in Codex.
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$localUv = Join-Path $projectRoot '.local/tools/bin/uv.exe'
$envFile = Join-Path $projectRoot '.env'

if (-not (Test-Path -LiteralPath $envFile)) {
    throw 'Create .env from .env.example before starting the backend.'
}

if (Test-Path -LiteralPath $localUv) {
    $uv = $localUv
    $env:UV_CACHE_DIR = Join-Path $projectRoot '.local/uv-cache'
    $env:UV_PYTHON_INSTALL_DIR = Join-Path $projectRoot '.local/uv-python'
} else {
    $uv = (Get-Command uv -ErrorAction Stop).Source
}

Push-Location -LiteralPath (Join-Path $projectRoot 'backend')
try {
    # uv resolves this path from backend/ on both Windows and Linux.
    # Query strings can carry private search text or old email credentials.
    & $uv run --locked --env-file ../.env uvicorn blog.asgi:application --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers
    if ($LASTEXITCODE -ne 0) { throw "Backend exited with code $LASTEXITCODE." }
} finally {
    Pop-Location
}
