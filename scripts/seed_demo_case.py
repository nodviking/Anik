"""Seeds the demo case through the real v5 importer, then checks that every planted pattern is found.

    backend/.venv/bin/python scripts/seed_demo_case.py [--scale 1.0] [--check] [--ask]
Uses the unit server's state folder (ANIK_STATE_DIR). Does nothing when the case already exists.
"""

from __future__ import annotations

import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "seed"))

from app.ingest import demo  # noqa: E402


def main() -> int:
    scale = float(sys.argv[sys.argv.index("--scale") + 1]) if "--scale" in sys.argv else 1.0
    t = time.time()
    story = demo.seed(scale)
    print(f"{demo.CASE}: " + (f"{len(story['files'])} files, {story['rows']:,} rows imported in {time.time() - t:.0f} s" if story else "already there"))
    if "--check" in sys.argv or "--ask" in sys.argv:
        from check_facts import check
        res = check(demo.CASE, "--ask" in sys.argv)
        for r in res:
            print(f"{'PASS' if r['analysis'] else 'FAIL'} {r['fact']:13} {r['evidence']}" + (f" | ask: {'PASS' if r.get('ask_ok') else 'FAIL'} ({r['ask']['facts']} facts)" if "ask" in r else ""))
        return 0 if all(r["analysis"] and r.get("ask_ok", True) for r in res) else 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
