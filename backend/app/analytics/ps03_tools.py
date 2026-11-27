"""Case CR-2026-0214 (PS03 dataset) tools in Polars. Read only; every row keeps its source as "file : row".

Each function returns plain rows that the Ask pipeline, the analysis endpoints and the web client share.
Wording is patterns to check, never conclusions.
"""

from __future__ import annotations

import csv
import hashlib
from datetime import datetime
from functools import lru_cache
from typing import Any

import polars as pl

from . import ps03

CASE_ID = "CR-2026-0214"
BY_NUM = {n: s for s, n in ps03.SUBJECTS.items()}
CORE = [s for s in ps03.SUBJECTS if s != "V"]  # the six subjects; V is the complainant (a witness)


def _src(file: str, row: int) -> str:
    return f"{file} : {row}"


def _code(n: str) -> str:
    return BY_NUM.get(n, n)


def _voice() -> pl.DataFrame:
    return ps03.events().filter(~pl.col("sms"))


@lru_cache(maxsize=1)
def _cells() -> pl.DataFrame:
    return pl.read_csv(ps03.DATA / "04_reference" / "cell_master.csv", infer_schema_length=0).select(
        "cell_id", "site_id", (pl.col("site_name") + ", " + pl.col("city")).alias("site"))


def _dumps() -> pl.DataFrame:
    """Tower dump rows with their site. Rows on cells missing from the tower list are dropped here and reported by data_quality."""
    return ps03.load().filter(pl.col("req") == "cell").join(_cells(), left_on="cell", right_on="cell_id", how="inner")


def dump_sites() -> list[str]:
    return sorted(_dumps()["site"].unique().to_list())


def number_of(subject: str) -> str:
    s = subject.strip().upper()
    if s not in ps03.SUBJECTS:
        raise ValueError(f"Subject {subject} is not on case {CASE_ID}. Subjects: {', '.join(ps03.SUBJECTS)}.")
    return ps03.SUBJECTS[s]


def top_contacts(subject: str, limit: int = 10) -> list[dict[str, Any]]:
    n = number_of(subject)
    df = _voice().filter((pl.col("target") == n) & pl.col("other").str.contains(r"^\d{10}$"))
    g = df.group_by("other").agg(pl.len().alias("records"), pl.col("file").first(), pl.col("row_no").first()).sort(["records", "other"], descending=[True, False]).head(limit)
    return [{"subject": subject.upper(), "number": r["other"], "code": _code(r["other"]), "records": r["records"], "sources": [_src(r["file"], r["row_no"])]} for r in g.iter_rows(named=True)]


def common_contacts(min_subjects: int = 2) -> list[dict[str, Any]]:
    nums = [ps03.SUBJECTS[s] for s in CORE]
    df = _voice().filter(pl.col("target").is_in(nums) & ~pl.col("other").is_in(list(ps03.SUBJECTS.values())) & pl.col("other").str.contains(r"^\d{10}$"))
    g = df.group_by("other").agg(pl.col("target").n_unique().alias("subjects"), pl.len().alias("records"), pl.col("target").unique().sort().alias("who"),
                                 pl.col("file").first(), pl.col("row_no").first())
    g = g.filter(pl.col("subjects") >= min_subjects).sort(["subjects", "records"], descending=True).head(20)
    return [{"number": r["other"], "subjects": r["subjects"], "records": r["records"], "who": sorted(_code(x) for x in r["who"]), "sources": [_src(r["file"], r["row_no"])]}
            for r in g.iter_rows(named=True)]


def calls_with_number(number: str) -> list[dict[str, Any]]:
    n = ps03._num(number)[-10:]
    df = _voice().filter((pl.col("other") == n) & pl.col("target").is_in([ps03.SUBJECTS[s] for s in CORE]))
    g = df.group_by("target").agg(pl.len().alias("records"), pl.col("ts").min().alias("first"), pl.col("ts").max().alias("last"), pl.col("file").first(), pl.col("row_no").first())
    g = g.sort("records", descending=True)
    return [{"number": n, "subject": _code(r["target"]), "records": r["records"], "first": str(r["first"]), "last": str(r["last"]), "sources": [_src(r["file"], r["row_no"])]}
            for r in g.iter_rows(named=True)]


def _window(date: str | None, from_hour: int | None, to_hour: int | None) -> tuple[datetime | None, datetime | None]:
    if not date:
        return None, None
    d = datetime.strptime(date.replace("/", "-"), "%d-%m-%Y")
    return d.replace(hour=from_hour or 0), d.replace(hour=to_hour or 23, minute=59 if to_hour is None else 0, second=59 if to_hour is None else 0)


def leads() -> dict[str, str]:
    """Numbers outside the subject list that matter, each with the reason. Derived from the data, not a fixed list."""
    out: dict[str, str] = {}
    v = _voice()
    nums = [ps03.SUBJECTS[s] for s in CORE]
    hub = v.filter(pl.col("target").is_in(nums) & ~pl.col("other").is_in(list(ps03.SUBJECTS.values()))).group_by("other").agg(pl.col("target").n_unique().alias("k"))
    for r in hub.filter(pl.col("k") == len(CORE)).iter_rows(named=True):
        out[r["other"]] = f"in voice contact with all {len(CORE)} subjects"
    for c in device_changes():
        if c["kind"] == "new SIM in a subject handset" and c["to"] not in BY_NUM:
            out.setdefault(c["to"], f"new SIM in the handset of {c['from_code']} from {c['at']}")
    sites = _dumps().group_by("target").agg(pl.col("site").n_unique().alias("n"))
    total = _dumps()["site"].n_unique()
    for r in sites.filter(pl.col("n") == total).iter_rows(named=True):
        if r["target"] not in BY_NUM:
            out.setdefault(r["target"], f"present at all {total} tower dump sites, as S1 is; request its CDR")
    return out


def dump_presence(site: str | None = None, date: str | None = None, from_hour: int | None = None, to_hour: int | None = None, known_only: bool = True) -> list[dict[str, Any]]:
    d = _dumps()
    if site:
        d = d.filter(pl.col("site").str.to_lowercase().str.contains(site.split(",")[0].strip().lower(), literal=True))
    t0, t1 = _window(date, from_hour, to_hour)
    if t0 and t1:
        d = d.filter((pl.col("ts") >= t0) & (pl.col("ts") <= t1))
    if known_only:
        d = d.filter(pl.col("target").is_in(list(BY_NUM) + list(leads())))
    g = d.group_by("target", "site").agg(pl.col("ts").min().alias("first"), pl.col("ts").max().alias("last"), pl.len().alias("rows"), pl.col("file").first(), pl.col("row_no").first())
    g = g.sort(["site", "first"])
    return [{"number": r["target"], "code": _code(r["target"]), "site": r["site"], "first": str(r["first"]), "last": str(r["last"]), "rows": r["rows"], "sources": [_src(r["file"], r["row_no"])]}
            for r in g.iter_rows(named=True)]


def device_changes() -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    ev = ps03.events().filter(pl.col("imei") != "").sort("ts")
    for s in CORE:  # same SIM, new handset
        prev = None
        for r in ev.filter(pl.col("target") == ps03.SUBJECTS[s]).iter_rows(named=True):
            if prev is not None and r["imei"] != prev["imei"]:
                out.append({"kind": "handset change", "subject": s, "from": prev["imei"], "to": r["imei"], "at": str(r["ts"]), "sources": [_src(prev["file"], prev["row_no"]), _src(r["file"], r["row_no"])]})
            prev = r
    imei = ps03.load().filter(pl.col("req") == "imei")  # same handset, new SIM (IMEI-wise CDRs)
    for (f,), g in imei.group_by("file"):
        spans = g.group_by("target").agg(pl.col("ts").min().alias("first"), pl.col("ts").max().alias("last"), pl.len().alias("rows"), pl.col("row_no").min().alias("r0")).sort("first").to_dicts()
        for a, b in zip(spans, spans[1:], strict=False):
            if a["target"] in BY_NUM or b["target"] in BY_NUM:
                out.append({"kind": "new SIM in a subject handset", "handset": g["imei"][0], "from": a["target"], "from_code": _code(a["target"]), "to": b["target"], "to_code": _code(b["target"]),
                            "at": str(b["first"]), "from_last": str(a["last"]), "rows": b["rows"], "sources": [_src(str(f), a["r0"]), _src(str(f), b["r0"])]})
    return out


def numbers_outside() -> list[dict[str, Any]]:
    src = _voice().group_by("other").agg(pl.col("file").first(), pl.col("row_no").first())
    first = {r["other"]: _src(r["file"], r["row_no"]) for r in src.iter_rows(named=True)}
    d = _dumps().group_by("target").agg(pl.col("file").first(), pl.col("row_no").first())
    first.update({r["target"]: _src(r["file"], r["row_no"]) for r in d.iter_rows(named=True) if r["target"] not in first})
    return [{"number": n, "why": why, "sources": [first[n]] if n in first else []} for n, why in leads().items()]


def data_quality() -> list[dict[str, Any]]:
    df = ps03.load()
    items: list[dict[str, Any]] = []
    dmg = df.filter(pl.col("damaged"))
    for (f,), g in dmg.group_by("file"):
        items.append({"problem": "spreadsheet damaged copy", "file": f, "rows": g.height, "detail": "long numbers changed by a spreadsheet (E+); use the original", "sources": [_src(str(f), g["row_no"][0])]})
    num = df.filter((pl.col("req") == "number") & ~pl.col("damaged"))
    for (f,), g in num.group_by("file"):
        dup = g.height - g.unique(subset=["target", "other", "out", "sms", "ts", "dur", "cell", "imei"]).height
        if dup:
            items.append({"problem": "exact duplicate rows", "file": f, "rows": dup, "detail": "rows repeat another row of the same file exactly", "sources": [_src(str(f), g["row_no"][0])]})
    s1 = num.filter(pl.col("target") == ps03.SUBJECTS["S1"])
    parts = sorted(s1["file"].unique().to_list())
    if len(parts) == 2:
        k = ["target", "other", "ts", "dur"]
        both = s1.filter(pl.col("file") == parts[1]).join(s1.filter(pl.col("file") == parts[0]).select(k).unique(), on=k, how="semi")
        ov = both.select(k).unique().height
        items.append({"problem": "overlapping parts of one subject", "file": parts[1], "rows": ov, "detail": f"S1 rows in both {parts[0]} and {parts[1]}; counted once",
                      "sources": [_src(parts[1], both["row_no"][0])] if ov else []})
    known = set(_cells()["cell_id"].to_list())
    miss = ps03.events().filter(~pl.col("cell").is_in(list(known)) & ~pl.col("cell").is_in(["", "404-70--", "---"]))
    for (c,), g in miss.group_by("cell"):
        items.append({"problem": "cell missing from the tower list", "file": g["file"][0], "rows": g.height, "detail": f"{c} not in cell_master.csv; location unknown", "sources": [_src(g["file"][0], g["row_no"][0])]})
    items.append({"problem": "records not received", "file": "", "rows": 0, "detail": "no IPDR and no BSNL records", "sources": []})
    return sorted(items, key=lambda x: -x["rows"])


@lru_cache(maxsize=1)
def _manifest() -> dict[str, dict[str, str]]:
    with (ps03.DATA / "MANIFEST.csv").open(encoding="utf-8") as fh:
        return {r["path"]: r for r in csv.DictReader(fh)}


def case_files() -> list[dict[str, Any]]:
    """Case data: every operator file with operator, request kind, parsed rows and hash, checked against MANIFEST.csv."""
    df = ps03.load()
    counts = {r["file"]: (r["n"], r["op"], r["req"]) for r in df.group_by("file").agg(pl.len().alias("n"), pl.col("op").first(), pl.col("req").first()).iter_rows(named=True)}
    out = []
    for path, m in _manifest().items():
        p = ps03.DATA / path
        if not path.startswith(("02_cdr", "05_tower_dump")) or not p.exists():
            continue
        n, op, req = counts.get(p.name, (0, "", ""))
        sha = hashlib.sha256(p.read_bytes()).hexdigest()
        out.append({"path": path, "operator": op, "request": req, "rows": n, "manifest_rows": int(m["records"] or 0), "rows_match": n == int(m["records"] or 0),
                    "sha256": sha, "hash_match": sha == m["sha256"], "description": m["description"]})
    return out


def records(number: str | None = None, offset: int = 0, limit: int = 100) -> dict[str, Any]:
    df = ps03.load()
    if number:
        n = ps03._num(number)[-10:]
        df = df.filter((pl.col("target") == n) | (pl.col("other") == n))
    page = df.slice(offset, limit).with_columns(pl.col("ts").cast(pl.String))
    return {"total": df.height, "offset": offset, "rows": [{**r, "source": _src(r["file"], r["row_no"])} for r in page.drop("caller", "callee").to_dicts()]}
