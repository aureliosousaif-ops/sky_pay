"""Gera dist/sky-tech-pay-cube.zip para a Cube Hosting (projeto único: Django + site React).

Uso:  python scripts/build_cube_zip.py
"""

import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
OUT = ROOT / "dist" / "sky-tech-pay-cube.zip"
LIMIT = 10 * 1024 * 1024  # limite de .zip nos planos pagos da Cube

SKIP_DIRS = {".venv", "venv", "__pycache__", ".ruff_cache", "staticfiles", "media", "tests", "frontend_dist"}
SKIP_FILES = {"cube.json", "db.sqlite3", ".env", ".dev-credentials.txt", "requirements-dev.txt"}


def build_frontend():
    npm = shutil.which("npm") or shutil.which("npm.cmd")
    if not npm:
        sys.exit("npm não encontrado.")
    subprocess.run([npm, "run", "build"], cwd=FRONTEND, check=True)


def add_tree(zf: zipfile.ZipFile, base: Path, prefix: str = ""):
    for path in sorted(base.rglob("*")):
        rel = path.relative_to(base)
        if any(part in SKIP_DIRS for part in rel.parts[:-1]) or (path.is_dir() and path.name in SKIP_DIRS):
            continue
        if path.is_dir() or path.name in SKIP_FILES or path.suffix in {".pyc", ".sqlite3", ".log"}:
            continue
        if path.name.startswith(".env") and path.name != ".env.example":
            continue
        zf.write(path, f"{prefix}{rel.as_posix()}")


def main():
    build_frontend()
    OUT.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        zf.write(ROOT / "deploy" / "cube" / "cube.json", "cube.json")
        add_tree(zf, BACKEND)
        add_tree(zf, FRONTEND / "dist", "frontend_dist/")
    size = OUT.stat().st_size
    print(f"{OUT} — {size / 1024 / 1024:.2f} MB")
    if size > LIMIT:
        sys.exit("O .zip passou de 10 MB (limite da Cube).")
    names = zipfile.ZipFile(OUT).namelist()
    for forbidden in ("db.sqlite3", ".env", ".dev-credentials.txt"):
        assert forbidden not in names, forbidden
    assert "frontend_dist/index.html" in names and "manage.py" in names


if __name__ == "__main__":
    main()
