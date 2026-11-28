#!/bin/sh
# Freezes the FastAPI unit server with PyInstaller (one folder build, for start up speed) into desktop/sidecar/.
# The synthetic demo case generator (seed/) and the report fonts ship inside it.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/backend"
rm -rf build "$ROOT/desktop/sidecar"
.venv/bin/pyinstaller --noconfirm --clean --onedir --name anik-unit \
  --distpath "$ROOT/desktop/sidecar" --workpath "$ROOT/desktop/.pyi-build" --specpath "$ROOT/desktop/.pyi-build" \
  --add-data "$ROOT/seed:seed" --add-data "$ROOT/backend/app/assets:app/assets" \
  --collect-submodules uvicorn --collect-submodules app --collect-all polars --hidden-import duckdb \
  desktop_entry.py
echo "Sidecar: $(du -sh "$ROOT/desktop/sidecar/anik-unit" | cut -f1)"
