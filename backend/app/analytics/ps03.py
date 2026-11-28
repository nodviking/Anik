"""PS03 operator exports in Polars: Airtel, Jio and Vodafone Idea, by number, IMEI and cell.

Rows keep file, data row number and physical line. Events are deduplicated by (target, caller, callee, start, duration);
pair statistics count a call seen from both ends once. Mirrors web/src/server/ps03/parse.ts.
"""

from __future__ import annotations

import contextvars
import csv
import io
import os
import re
from collections.abc import Iterator
from contextlib import contextmanager
from functools import lru_cache
from pathlib import Path
from typing import Any

import polars as pl

DATA = Path(os.environ.get("ANIK_PS03_DIR") or Path(__file__).resolve().parents[3] / "data" / "ps03")
SUBJECTS = {"S1": "9001472836", "S2": "7340512998", "S3": "9784031562", "S4": "9667204418", "S5": "9799163240", "S6": "6377912045", "V": "9829563104"}


# The files a query reads. None means the whole shipped PS03 folder (the training case as seeded); automation sets
# it to the files of one dataset version, so every named query runs unchanged on that version.
_FILES: contextvars.ContextVar[tuple[str, ...] | None] = contextvars.ContextVar("ps03_files", default=None)


@contextmanager
def using(files: list[Path] | tuple[Path, ...]) -> Iterator[None]:
    tok = _FILES.set(tuple(sorted(str(p) for p in files)))
    try:
        yield
    finally:
        _FILES.reset(tok)


def default_files() -> tuple[str, ...]:
    return tuple(str(p) for p in sorted((DATA / "02_cdr").rglob("*.csv")) + sorted((DATA / "05_tower_dump").rglob("*.csv")))


def detect(text: str) -> tuple[str, str] | None:
    """Operator and request kind from the file banner, or None for a format with no saved layout.
    Mirrors detect() in web/src/server/ps03/parse.ts."""
    head = text[:3000].replace("\r\n", "\n")
    if head.startswith("BHARTI AIRTEL LIMITED"):
        return "Airtel", "cell" if "Call Details of CELL ID" in head else "number"
    if head.startswith("Ticket Number :"):
        if "Subscriber Name:" in head:
            return "Jio", "number"
        lines = head.split("\n")
        inp = (lines[1].split(",")[1] if len(lines) > 1 and "," in lines[1] else "").strip().strip("'").strip()
        return "Jio", "imei" if re.fullmatch(r"\d{14,15}", inp) else "cell"
    if "Vodafone Idea Call Data Records" in head:
        return "Vodafone Idea", "imei" if "IMEI : -" in head else "cell" if "CELL ID : -" in head else "number"
    return None


def date_readings(path: Path, limit: int | None = None) -> list[str]:
    """Which date orders the file's dates allow (DMY, MDY). The rule of dateReadings() in web/src/server/ingest.ts;
    automation reads every date (limit None), the page reads the first 400 (docs/decisions.md, item 22)."""
    first = second = False
    seen = 0
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        m = re.search(r"(?<!\d)(\d{2})[/-](\d{2})[/-](\d{4})(?!\d)", line)
        if not m:
            continue
        first |= int(m[1]) > 12
        second |= int(m[2]) > 12
        seen += 1
        if limit and seen >= limit:
            break
    if first and not second:
        return ["DMY"]
    if second and not first:
        return ["MDY"]
    return ["DMY", "MDY"]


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
                    "dur": d[f["du"]].strip(), "cell": d[f["c"]].strip().strip("'"), "imei": "" if "E+" in d[f["im"]].upper() else d[f["im"]].strip().strip("'"), "damaged": any("E+" in str(x) for x in r)})
    return out


def load() -> pl.DataFrame:
    """Every row of the current file set (the shipped folder, or one dataset version inside using())."""
    return _load(_FILES.get() or default_files())


@lru_cache(maxsize=8)
def _load(files: tuple[str, ...]) -> pl.DataFrame:
    rows = [row for p in files for row in _rows(Path(p))]
    if not rows:
        return pl.DataFrame(schema={"file": pl.String, "row_no": pl.Int64, "line": pl.Int64, "op": pl.String, "req": pl.String, "target": pl.String, "other": pl.String,
                                    "out": pl.Boolean, "sms": pl.Boolean, "ts": pl.Datetime, "dur": pl.String, "cell": pl.String, "imei": pl.String, "damaged": pl.Boolean,
                                    "caller": pl.String, "callee": pl.String})
    df = pl.DataFrame(rows)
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


def direct_pair_rows() -> list[dict[str, Any]]:
    """direct_pairs with citations: each pair, its call count (same rule as direct_pairs) and its first source rows."""
    v = events().filter(~pl.col("sms"))
    out = []
    for a, na in SUBJECTS.items():
        for b, nb in SUBJECTS.items():
            if a < b:
                d = v.filter(((pl.col("target") == na) & (pl.col("other") == nb)) | ((pl.col("target") == nb) & (pl.col("other") == na))).unique(subset=["caller", "callee", "ts", "dur"], keep="first", maintain_order=True)
                if d.height:
                    out.append({"pair": f"{a}-{b}", "records": d.height, "sources": [f"{r['file']} : {r['row_no']}" for r in d.head(3).iter_rows(named=True)]})
    return out


def dump_sites_per_number() -> dict[str, int]:
    cells = pl.read_csv(DATA / "04_reference" / "cell_master.csv", infer_schema_length=0).select("cell_id", "site_id")
    # Exact cell ID join; cells missing from the tower list have no site and are not counted as one.
    d = load().filter(pl.col("req") == "cell").join(cells, left_on="cell", right_on="cell_id", how="inner")
    g = d.group_by("target").agg(pl.col("site_id").n_unique().alias("n"))
    return {r["target"]: r["n"] for r in g.iter_rows(named=True)}


# ---------------------------------------------------------------- coverage: requested against actual
_MON = {m: i for i, m in enumerate(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], 1)}


def requested_period(path: Path) -> tuple[str, str] | None:
    """The period the operator says it covers, from the banner: Airtel from 'dd-Mon-yyyy' to ..., Jio Date Range,
    Vodafone Idea From Date and To Date. Returned as dd-mm-yyyy."""
    head = "\n".join(path.read_text(encoding="utf-8").splitlines()[:20])
    m = re.search(r"from '(\d{2})-(\w{3})-(\d{4})' to '(\d{2})-(\w{3})-(\d{4})'", head)
    if m:
        return f"{m[1]}-{_MON[m[2]]:02d}-{m[3]}", f"{m[4]}-{_MON[m[5]]:02d}-{m[6]}"
    m = re.search(r"Date Range\s*:,?\s*(\d{4})-(\d{2})-(\d{2}).*?to (\d{4})-(\d{2})-(\d{2})", head)
    if m:
        return f"{m[3]}-{m[2]}-{m[1]}", f"{m[6]}-{m[5]}-{m[4]}"
    f = re.search(r"From Date\s*:-\s*(\d{2})/(\d{2})/(\d{4})", head)
    t = re.search(r"To Date\s*:-\s*(\d{2})/(\d{2})/(\d{4})", head)
    if f and t:
        return f"{f[1]}-{f[2]}-{f[3]}", f"{t[1]}-{t[2]}-{t[3]}"
    return None


def coverage() -> list[dict[str, Any]]:
    """Per CDR file: the requested range from the banner and the actual first and last record."""
    df = load().filter(pl.col("req") != "cell")
    out = []
    for p in sorted((DATA / "02_cdr").rglob("*.csv")):
        rs = df.filter(pl.col("file") == p.name)
        if not rs.height:
            continue
        req = requested_period(p)
        out.append({"file": p.name, "requested_from": req[0] if req else None, "requested_to": req[1] if req else None,
                    "actual_from": rs["ts"].min().strftime("%d-%m-%Y %H:%M"), "actual_to": rs["ts"].max().strftime("%d-%m-%Y %H:%M")})  # type: ignore[union-attr]
    return out


# ---------------------------------------------------------------- a call seen from both ends
def pair_both_ends(tolerance_s: int = 60) -> list[dict[str, Any]]:
    """Pairs the two views of each call between known numbers. Exact first: same caller, callee, start and duration.
    Then tolerant: within tolerance_s and the same duration. Two calls a few seconds apart with different durations
    (28-09 10:56, 24 s and 361 s) stay two calls."""
    known = set(SUBJECTS.values()) | {"9772650381"}
    v = events().filter(~pl.col("sms") & pl.col("target").is_in(list(known)) & pl.col("other").is_in(list(known)))
    rows = v.select("file", "row_no", "target", "caller", "callee", "ts", "dur").to_dicts()
    a = [r for r in rows if r["target"] == r["caller"]]
    b = [r for r in rows if r["target"] == r["callee"]]
    used: set[int] = set()
    pairs: list[dict[str, Any]] = []
    for exact in (True, False):
        for x in a:
            if any(p["out"] is x for p in pairs):
                continue
            for j, y in enumerate(b):
                if j in used or y["caller"] != x["caller"] or y["callee"] != x["callee"] or y["dur"] != x["dur"]:
                    continue
                gap = abs((y["ts"] - x["ts"]).total_seconds())
                if (exact and gap == 0) or (not exact and gap <= tolerance_s):
                    used.add(j)
                    pairs.append({"out": x, "in": y, "exact": exact, "gap_s": gap})
                    break
    return [{"caller": p["out"]["caller"], "callee": p["out"]["callee"], "ts": p["out"]["ts"].strftime("%d-%m-%Y %H:%M:%S"), "dur": p["out"]["dur"], "exact": p["exact"], "gap_s": p["gap_s"],
             "sources": [f"{p['out']['file']}:{p['out']['row_no']}", f"{p['in']['file']}:{p['in']['row_no']}"]} for p in pairs]


# ---------------------------------------------------------------- movement on PS03 data
def _site_rows() -> pl.DataFrame:
    cells = pl.read_csv(DATA / "04_reference" / "cell_master.csv", infer_schema_length=0).select("cell_id", "site_id", "site_name", "city")
    return load().filter(~pl.col("damaged")).join(cells, left_on="cell", right_on="cell_id", how="inner")


def co_travel(max_gap_min: int = 15) -> list[dict[str, Any]]:
    """Numbers seen at two or more of the same sites as a subject, each time within max_gap_min of the subject."""
    d = _site_rows()
    out = []
    for code, num in SUBJECTS.items():
        if code == "V":
            continue
        mine = d.filter(pl.col("target") == num).select("site_id", "site_name", "city", "ts")
        if not mine.height:
            continue
        others = d.filter((pl.col("req") == "cell") & (pl.col("target") != num) & pl.col("target").str.contains(r"^\d{10}$"))
        j = others.join(mine, on="site_id", suffix="_s").filter((pl.col("ts") - pl.col("ts_s")).abs() <= pl.duration(minutes=max_gap_min))
        g = j.group_by("target").agg(pl.col("site_id").n_unique().alias("sites"), pl.col("site_name").unique().alias("names"),
                                     (pl.col("file") + " : " + pl.col("row_no").cast(pl.String)).unique(maintain_order=True).head(3).alias("src")).filter(pl.col("sites") >= 2)
        for r in g.iter_rows(named=True):
            out.append({"subject": code, "number": r["target"], "sites": r["sites"], "site_names": sorted(r["names"]),
                        "sources": r["src"]})
    return sorted(out, key=lambda r: -r["sites"])


def silent_handover() -> list[dict[str, Any]]:
    """A number stops and a new number starts on the same handset (14 digit IMEI): the handover pattern on PS03 data."""
    df = load().filter(~pl.col("damaged") & (pl.col("imei").str.len_chars() >= 14)).with_columns(pl.col("imei").str.slice(0, 14).alias("imei14"))
    out = []
    for (imei,), g in df.group_by(["imei14"]):
        g = g.sort("ts")
        sims = g.group_by("target").agg(pl.col("ts").min().alias("first"), pl.col("ts").max().alias("last"), pl.len().alias("rows"),
                                        (pl.col("file") + " : " + pl.col("row_no").cast(pl.String)).first().alias("src_first"),
                                        (pl.col("file") + " : " + pl.col("row_no").cast(pl.String)).last().alias("src_last")).sort("first")
        rs = sims.to_dicts()
        for x, y in zip(rs, rs[1:], strict=False):
            if y["first"] >= x["last"] and x["target"] in SUBJECTS.values():
                out.append({"imei14": imei, "from": x["target"], "stopped": x["last"].strftime("%d-%m-%Y %H:%M"), "to": y["target"], "started": y["first"].strftime("%d-%m-%Y %H:%M"), "rows_after": y["rows"],
                            "sources": [x["src_last"], y["src_first"]]})
    return out


NEEDS_IPDR = [{"needs": "IPDR", "message": "Needs IPDR. None received for this case."}]
