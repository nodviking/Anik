"""Copy lint entry point (v3 section 9.4). Runs the web copy gate, then checks the last commit message for dashes."""

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
rc = subprocess.call(["node", "tools/lint-copy.mjs"], cwd=ROOT / "web")
msg = subprocess.run(["git", "log", "-1", "--format=%B"], cwd=ROOT, capture_output=True, text=True).stdout
if any(ch in msg for ch in (chr(0x2013), chr(0x2014))):
    print("Last commit message contains an en or em dash.")
    rc = 1
sys.exit(rc)
