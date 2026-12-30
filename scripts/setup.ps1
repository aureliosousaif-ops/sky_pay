# Configura o ambiente local (Windows/PowerShell). Banco: SQLite do Django.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location "$root\backend"
if (-not (Test-Path .venv)) { python -m venv .venv }
.\.venv\Scripts\python -m pip install -q -r requirements-dev.txt
.\.venv\Scripts\python manage.py migrate
.\.venv\Scripts\python manage.py seed_dev
Set-Location "$root\frontend"
npm install
Write-Host "Pronto. Rode scripts\dev.ps1 e acesse http://localhost:5173"
