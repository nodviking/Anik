"""Parser parity: the Python reading of every PS03 operator file as JSON, for the TypeScript parity test
(web/src/server/ps03/parity.test.ts). Run: python -m app.analytics.parity <file> [<file> ...]"""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path
from typing import Any

from . import ps03

PLACEHOLDER = {"", "404-70--", "---", "-"}


def _secs(v: str) -> int | None:
    v = v.strip().strip("'")
    if not v:
        return None
    if ":" in v:
        h, m, s = (int(x) for x in v.split(":"))
        return h * 3600 + m * 60 + s
    return int(float(v))


def norm(r: dict[str, Any]) -> dict[str, Any]:
    cell = r["cell"].strip()
    return {"target": r["target"][-10:] if r["target"].isdigit() else r["target"], "other": r["other"][-10:] if r["other"].isdigit() and len(r["other"]) >= 10 else r["other"].upper(),
            "out": r["out"], "sms": r["sms"], "ts": r["ts"].replace("-", "/"), "dur": None if r["sms"] else _secs(r["dur"]), "cell": "" if cell in PLACEHOLDER else cell, "imei": "".join(c for c in r["imei"] if c.isdigit())}


def summary(p: Path) -> dict[str, Any]:
    rows = ps03._rows(p)
    key = [(r["target"], r["other"], r["out"], r["sms"], r["ts"], r["dur"], r["cell"], r["imei"]) for r in rows]
    det = ps03.detect(p.read_text(encoding="utf-8", errors="replace"))
    return {"file": p.name, "sha256": hashlib.sha256(p.read_bytes()).hexdigest(), "operator": det[0] if det else None, "request": det[1] if det else None, "rows": len(rows),
            "damaged": any(r["damaged"] for r in rows), "duplicates": len(key) - len(set(key)), "sample": [norm(r) for r in rows[:3] + rows[-1:]]}


if __name__ == "__main__":
    print(json.dumps([summary(Path(a)) for a in sys.argv[1:]]))
