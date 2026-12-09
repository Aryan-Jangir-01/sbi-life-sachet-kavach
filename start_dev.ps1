$ErrorActionPreference = "Stop"

$repoRoot = $PSScriptRoot
$distIndex = Join-Path $repoRoot "frontend\dist\index.html"
if (-not (Test-Path $distIndex)) {
    Write-Host "Building unified frontend bundle..." -ForegroundColor Cyan
    Push-Location (Join-Path $repoRoot "frontend")
    npm.cmd run build
    Pop-Location
}

Write-Host "Starting unified SBI Life Sachet Kavach server on http://localhost:8000/ ..." -ForegroundColor Green
Write-Host "  App URL:      http://localhost:8000/" -ForegroundColor White
Write-Host "  Swagger Docs: http://localhost:8000/docs" -ForegroundColor White
python -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000
