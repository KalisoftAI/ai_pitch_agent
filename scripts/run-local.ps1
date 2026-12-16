# Start the FastAPI backend, the Vite frontend and the Baileys WhatsApp sidecar locally.
# Usage:
#   .\scripts\run-local.ps1
#   .\scripts\run-local.ps1 -BackendOnly
#   .\scripts\run-local.ps1 -FrontendOnly
#   .\scripts\run-local.ps1 -SidecarOnly
#   .\scripts\run-local.ps1 -NoSidecar
[CmdletBinding()]
param(
  [switch]$BackendOnly,
  [switch]$FrontendOnly,
  [switch]$SidecarOnly,
  [switch]$NoSidecar
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$python = if (Test-Path ".venv\Scripts\python.exe") { (Resolve-Path ".venv\Scripts\python.exe").Path } else { "python" }

function Start-Window([string]$command) {
  Start-Process -FilePath "powershell" -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$root'; $command"
  ) | Out-Null
}

$startBackend = -not $FrontendOnly -and -not $SidecarOnly
$startFrontend = -not $BackendOnly -and -not $SidecarOnly
$startSidecar = -not $NoSidecar -and (-not ($BackendOnly -or $FrontendOnly) -or $SidecarOnly)

if ($startBackend) {
  Write-Host "Starting FastAPI on http://localhost:8000 ..." -ForegroundColor Cyan
  Start-Window "& '$python' run.py"
}

if ($startFrontend) {
  Write-Host "Starting Vite on http://localhost:5173 ..." -ForegroundColor Cyan
  Start-Window "npm --prefix frontend run dev"
}

if ($startSidecar) {
  # Only ONE process may hold the Baileys auth_info_baileys session folder.
  if (Get-NetTCPConnection -LocalPort 3001 -State Listen -ErrorAction SilentlyContinue) {
    Write-Host "Baileys sidecar already listening on :3001 - skipping." -ForegroundColor Yellow
  }
  else {
    if (-not (Test-Path "node_modules\@whiskeysockets\baileys")) {
      Write-Host "Installing root Node deps for the Baileys sidecar ..." -ForegroundColor Cyan
      npm install --no-audit --no-fund
      if ($LASTEXITCODE -ne 0) { throw "npm install failed" }
    }
    Write-Host "Starting Baileys sidecar on http://localhost:3001 ..." -ForegroundColor Cyan
    Start-Window "npm run api"
  }
}

Write-Host ""
Write-Host "Backend : http://localhost:8000" -ForegroundColor Green
Write-Host "Frontend: http://localhost:5173" -ForegroundColor Green
Write-Host "API docs: http://localhost:8000/docs" -ForegroundColor Green
Write-Host "Baileys : http://localhost:3001/api/status (QR: /api/qr)" -ForegroundColor Green
Write-Host "WhatsApp QR: open the Outreach WhatsApp tab, click Connect WhatsApp, then scan with your phone." -ForegroundColor Green
