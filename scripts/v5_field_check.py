"""Field-level check on top of v5_parser_coverage.py: are the values read, not just the rows?

Prints counts and percentages only, never values or file names.

    backend/.venv/bin/python scripts/v5_parser_coverage.py "data/cdr_ipdr_td_sample_data copy" --json /tmp/cov.json
    backend/.venv/bin/python scripts/v5_field_check.py /tmp/cov.json
"""

from __future__ import annotations

import json
import sys

KEY = {"cdr": ("start", "target", "other", "duration"), "tower": ("start", "target", "other", "cell_first"), "ipdr": ("start", "public_ip", "public_port")}
LIMIT = 0.02  # more than 2% missing in a key field, or any date outside the file's stated period, is flagged


def check(res: list[dict], say=print) -> int:
    """Prints the per-file table and returns how many files are flagged."""
    flagged = 0
    say(f"{'row':>4} {'kind':5} {'layout':11} {'rows':>8}  key fields missing (%)                      outside period")
    for r in res:
        rows = r.get("rows") or 0
        if not rows:
            continue
        miss = r.get("missing") or {}
        key = KEY.get(r.get("kind") or "", ())
        pct = {f: miss.get(f, 0) / rows for f in key}
        out = r.get("outside_period") or 0
        bad = [f for f, p in pct.items() if p > LIMIT]
        flag = bool(bad) or out > 0
        flagged += flag
        cells = "  ".join(f"{f}={p * 100:.1f}" for f, p in pct.items())
        say(f"{str(r['index_row']):>4} {str(r.get('kind'))[:5]:5} {str(r.get('layout'))[:11]:11} {rows:>8}  {cells:44} {out:>6} {'<-- CHECK ' + ','.join(bad) if flag else ''}")
        other = {f: n for f, n in miss.items() if f not in key and n / rows > 0.5}
        if other:
            say(f"{'':>4} {'':5} {'':11} {'':>8}  other fields mostly empty: " + ", ".join(f"{f} {n / rows * 100:.0f}%" for f, n in other.items()))
    say(f"\n{flagged} file(s) flagged")
    return flagged


def main() -> int:
    return 1 if check(json.load(open(sys.argv[1], encoding="utf-8"))) else 0


if __name__ == "__main__":
    raise SystemExit(main())
