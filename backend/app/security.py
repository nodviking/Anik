"""Security status for the Security page: the no egress check, run on demand and cached."""

from __future__ import annotations

import subprocess
import sys
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
_last: dict[str, Any] = {}


def egress(run: bool = False) -> dict[str, Any]:
    """The last result of scripts/no_egress_check.py: a static scan of the backend for outside URLs, then every
    endpoint served with outbound sockets blocked. Runs it when asked (or when it has never run)."""
    global _last
    if run or not _last:
        t = time.time()
        script = ROOT / "scripts" / "no_egress_check.py"
        if not script.exists():
            _last = {"ok": None, "detail": "No egress check script in this build.", "at": t}
            return _last
        try:
            p = subprocess.run([sys.executable, str(script)], cwd=ROOT, capture_output=True, text=True, timeout=180)
            out = (p.stdout + p.stderr).strip().splitlines()
            _last = {"ok": p.returncode == 0, "detail": out[-1] if out else "", "at": t, "ms": round((time.time() - t) * 1000)}
        except subprocess.TimeoutExpired:
            _last = {"ok": False, "detail": "The check did not finish in 180 seconds.", "at": t}
    return _last
