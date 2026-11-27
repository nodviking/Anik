"""PS03 operator exports in Polars: Airtel, Jio and Vodafone Idea, by number, IMEI and cell.

Rows keep file, data row number and physical line. Events are deduplicated by (target, caller, callee, start, duration);
pair statistics count a call seen from both ends once. Mirrors web/src/server/ps03/parse.ts.
"""

from __future__ import annotations

import csv
import io
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

import polars as pl

DATA = Path(__file__).resolve().parents[3] / "data" / "ps03"
SUBJECTS = {"S1": "9001472836", "S2": "7340512998", "S3": "9784031562", "S4": "9667204418", "S5": "9799163240", "S6": "6377912045", "V": "9829563104"}


def _num(v: str) -> str:
    s = (v or "").strip().strip("'").strip()
    return s[2:] if re.fullmatch(r"91\d{10}", s) else s


def _rows(path: Path) -> list[dict[str, Any]]:
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    lines = text.split("\n")
    out: list[dict[str, Any]] = []
    if lines[0].startswith("BHARTI AIRTEL"):
        op, req, hdr, f = "Airtel", "cell" if "CELL ID" in lines[4] else "number", next(i for i, ln in enumerate(lines) if ln.startswith("Target No,")), {
            "t": "Target No", "o": "B Party No", "ct": "Call Type", "sv": "Service Type", "d": "Date", "tm": "Time", "du": "Dur(s)", "c": "First CGI", "im": "IMEI"}
    elif lines[0].startswith("Ticket Number"):
        hdr = next(i for i, ln in enumerate(lines) if ln.startswith("Target / A Party Number"))
        op, req = "Jio", "number" if any(ln.startswith("Subscriber Name") for ln in lines[:hdr]) else ("imei" if re.search(r"'\d{14,15}'", lines[1]) else "cell")
        f = {"t": "Target / A Party Number", "o": "B Party Number", "ct": "Call Type (In/Out)", "sv": "Service Type (Voice/SMS)", "d": "Call Date", "tm": "Call Time", "du": "Call Duration", "c": "First Cell ID", "im": "IMEI"}
    else:
        hdr = next(i for i, ln in enumerate(lines) if ln.startswith("Target /A PARTY"))
        op = "Vodafone Idea"
        req = "imei" if any(ln.startswith("IMEI : -") for ln in lines[:8]) else "cell" if any(ln.startswith("CELL ID : -") for ln in lines[:8]) else "number"
        f = {"t": "Target /A PARTY NUMBER", "o": "B PARTY NUMBER", "ct": "CALL_TYPE", "sv": "Service Type", "d": "Call date", "tm": "Call Initiation Time", "du": "Call Duration", "c": "First Cell Global Id", "im": "IMEI"}
    reader = csv.reader(io.StringIO("\n".join(lines[hdr:])))
    cols = [c.strip() for c in next(reader)]
    n = 0
    for i, r in enumerate(reader):
        r = r[: len(cols)]
        if len(r) != len(cols):
            continue
        d = dict(zip(cols, r, strict=True))
        date = d[f["d"]].strip().strip("'").replace("-", "/")
        if not re.fullmatch(r"\d{2}/\d{2}/\d{4}", date):
            continue
        n += 1
        ct, sv = d[f["ct"]].strip().upper(), d[f["sv"]].strip().upper()
        out.append({"file": path.name, "row_no": n, "line": hdr + 2 + i, "op": op, "req": req, "target": _num(d[f["t"]]), "other": _num(d[f["o"]]),
                    "out": ct in ("OUT", "SMO", "VDO-OUT", "OUT-CC", "OUTGOING"), "sms": sv in ("SMS", "A2P", "P2P"), "ts": f"{date} {d[f['tm']].strip()}",
                    "dur": d[f["du"]].strip(), "cell": d[f["c"]].strip().strip("'"), "imei": d[f["im"]].strip().strip("'"), "damaged": any("E+" in str(x) for x in r)})
    return out


@lru_cache(maxsize=1)
def load() -> pl.DataFrame:
    files = sorted((DATA / "02_cdr").rglob("*.csv")) + sorted((DATA / "05_tower_dump").rglob("*.csv"))
    df = pl.DataFrame([row for p in files for row in _rows(p)])
    return df.with_columns(pl.col("ts").str.strptime(pl.Datetime, "%d/%m/%Y %H:%M:%S"),
                           pl.when(pl.col("out")).then(pl.col("target")).otherwise(pl.col("other")).alias("caller"),
                           pl.when(pl.col("out")).then(pl.col("other")).otherwise(pl.col("target")).alias("callee"))


def events() -> pl.DataFrame:
    """CDR events, one per target view: no damaged copy, no tower dumps, repeats across files removed."""
    df = load().filter((pl.col("req") != "cell") & ~pl.col("damaged"))
    return df.unique(subset=["target", "caller", "callee", "ts", "dur"], keep="first", maintain_order=True)


def hub_counts(hub: str = "9772650381") -> dict[str, int]:
    v = events().filter(~pl.col("sms") & (pl.col("other") == hub))
    return {s: v.filter(pl.col("target") == n).height for s, n in SUBJECTS.items() if s != "V"}


def direct_pairs() -> dict[str, int]:
    v = events().filter(~pl.col("sms"))
    out = {}
    for a, na in SUBJECTS.items():
        for b, nb in SUBJECTS.items():
            if a < b:
                n = v.filter(((pl.col("target") == na) & (pl.col("other") == nb)) | ((pl.col("target") == nb) & (pl.col("other") == na))).unique(subset=["caller", "callee", "ts", "dur"]).height
                if n:
                    out[f"{a}-{b}"] = n
    return out


def dump_sites_per_number() -> dict[str, int]:
    cells = pl.read_csv(DATA / "04_reference" / "cell_master.csv", infer_schema_length=0).select("cell_id", "site_id")
    d = load().filter(pl.col("req") == "cell").join(cells, left_on="cell", right_on="cell_id", how="left")
    g = d.group_by("target").agg(pl.col("site_id").n_unique().alias("n"))
    return {r["target"]: r["n"] for r in g.iter_rows(named=True)}
