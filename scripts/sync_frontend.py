"""Compila o React e copia para backend/frontend_dist (servido pelo Django na Cube).

Rode antes de cada commit que mude o frontend:  python scripts/sync_frontend.py
"""

import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
npm = shutil.which("npm") or shutil.which("npm.cmd")
subprocess.run([npm, "run", "build"], cwd=ROOT / "frontend", check=True)
target = ROOT / "backend" / "frontend_dist"
shutil.rmtree(target, ignore_errors=True)
shutil.copytree(ROOT / "frontend" / "dist", target)
print(f"Site copiado para {target}")
