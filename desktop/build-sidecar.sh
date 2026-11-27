#!/bin/sh
# Freezes the FastAPI unit server with PyInstaller (one folder build, for start up speed) into desktop/sidecar/.
# The PS03 dataset, the training fixture and the last AI evaluation ship inside it.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/backend"
rm -rf build "$ROOT/desktop/sidecar"
.venv/bin/pyinstaller --noconfirm --clean --onedir --name trinetra-unit \
  --distpath "$ROOT/desktop/sidecar" --workpath "$ROOT/desktop/.pyi-build" --specpath "$ROOT/desktop/.pyi-build" \
  --add-data "$ROOT/data/ps03:data/ps03" --add-data "$ROOT/backend/data:data/fixture" \
  --add-data "$ROOT/artifacts/ai_eval/latest.json:data/ai_eval" \
  --collect-submodules uvicorn --collect-submodules app --collect-all polars --hidden-import duckdb \
  desktop_entry.py
echo "Sidecar: $(du -sh "$ROOT/desktop/sidecar/trinetra-unit" | cut -f1)"
