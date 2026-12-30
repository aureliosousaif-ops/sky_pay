#!/usr/bin/env sh
# Configura o ambiente local (Linux/macOS). Banco: SQLite do Django.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/backend"
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install -q -r requirements-dev.txt
.venv/bin/python manage.py migrate
.venv/bin/python manage.py seed_dev
cd "$ROOT/frontend" && npm install
echo "Pronto. Backend: cd backend && .venv/bin/python manage.py runserver | Frontend: cd frontend && npm run dev"
