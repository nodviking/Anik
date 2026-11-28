"""Parser coverage on a folder of operator files (local only). Prints counts, never values, and never file names:
files are referred to by their row in SAMPLE_INDEX.csv (or their position), because the organisers' file names
contain phone numbers and names.

    backend/.venv/bin/python scripts/v5_parser_coverage.py "data/cdr_ipdr_td_sample_data copy" [--json out.json] [--fields]
Passes when every file is recognised or sent to mapping, none is a silent zero or a crash, every recognised file
reads at least 98% of its data lines, and the field check (scripts/v5_field_check.py) flags no file.
"""

from __future__ import annotations

import csv
import json
import os
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.ingest import detect, engine  # noqa: E402


def main() -> int:
    d = Path(sys.argv[1])
    out_json = sys.argv[sys.argv.index("--json") + 1] if "--json" in sys.argv else None
    idx_path = d / "SAMPLE_INDEX.csv"
    index = {os.path.basename(r["path"]): (n + 1, r) for n, r in enumerate(csv.DictReader(open(idx_path, encoding="utf-8")))} if idx_path.exists() else {}
    files = sorted(p for p in d.iterdir() if p.is_file() and p.suffix.lower() in (".csv", ".txt") and p.name != "SAMPLE_INDEX.csv")
    res = []
    tmp = Path(tempfile.mkdtemp(prefix="anik-cov-"))
    for k, p in enumerate(files, 1):
        n, r = index.get(p.name, (None, {}))
        row = {"index_row": n or f"#{k}", "operator": r.get("isp"), "variety": r.get("variety"), "index_layout": r.get("layout"), "index_records": r.get("records")}
        t = time.time()
        try:
            det = detect.detect(p)
            row.update(detected=detect.describe(det), layout=det.layout.code if det.layout else None, score=round(det.score, 1), kind=det.kind, request=det.request)
            if det.layout is None:
                row.update(status="needs mapping" if det.header else "failed", reason="sent to column mapping" if det.header else "no header row found")
            else:
                q = engine.run(p, det, f"F{k}", tmp / f"{k}")
                row.update({x: q[x] for x in ("status", "reason", "data_lines", "rows", "skipped", "missing", "coverage", "declared_total", "duplicates", "damaged", "damage", "outside_period", "first", "last")})
        except Exception as e:  # noqa: BLE001  a crash is a result here
            row.update(status="crash", reason=f"{type(e).__name__}: {str(e)[:160]}")
        row["seconds"] = round(time.time() - t, 2)
        res.append(row)
        print(f"{str(row['index_row']):>4} {str(row['operator'])[:13]:13} {str(row['variety'])[:10]:10} idx={str(row['index_layout']):11} got={str(row.get('layout')):11} {row.get('kind','')[:5]:5} "
              f"{row['status']:13} rows={row.get('rows')}/{row.get('data_lines')} cov={row.get('coverage')} decl={row.get('declared_total')} skip={row.get('skipped')} {row.get('reason') or ''}")
    tot = len(res)
    recog = sum(r["status"] in ("imported", "failed") and r.get("layout") is not None for r in res)
    mapping = sum(r["status"] == "needs mapping" for r in res)
    silent = sum(r.get("rows") == 0 and r["status"] == "imported" for r in res)
    crash = sum(r["status"] == "crash" for r in res)
    low = [r["index_row"] for r in res if r.get("layout") and (r.get("coverage") or 0) < 0.98]
    print(f"\n{tot} files: {recog} recognised, {mapping} sent to mapping, {silent} silent zeros, {crash} crashes, below 98% read: {low}")
    dmg: dict[str, int] = {}
    for r in res:
        for k, n in (r.get("damage") or {}).items():
            dmg[k] = dmg.get(k, 0) + n
    print(f"spreadsheet damage: {sum(1 for r in res if r.get('damage'))} file(s), {dmg or 'none'}")
    if out_json:
        Path(out_json).write_text(json.dumps(res, indent=1, default=str))
    # values, not just rows: no key field more than 2% empty and no row outside the file's stated period
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from v5_field_check import check
    flagged = check(res, say=(print if "--fields" in sys.argv else lambda *_: None))
    print(f"field check: {flagged} file(s) flagged")
    return 0 if crash == 0 and silent == 0 and recog + mapping == tot and not low and flagged == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
