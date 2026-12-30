# Roda todas as verificações: lint, migrations, testes do backend; typecheck, lint, testes e build do frontend.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location "$root\backend"
.\.venv\Scripts\ruff check .
.\.venv\Scripts\python manage.py makemigrations --check --dry-run
.\.venv\Scripts\python manage.py test tests --settings=config.settings.test
Set-Location "$root\frontend"
npm run lint
npm test
npm run build
