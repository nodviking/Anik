"""resolve_cgnat: a login line from a bank or platform reply to the subscriber, the tower area and calls around it.

Parsing uses fixed rules, never a model. A missing time zone is reported; the zone is never guessed.
The session lookup runs in DuckDB over the IPDR frame.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

import duckdb
import polars as pl

from .frames import CaseFrames

MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
IST = timedelta(hours=5, minutes=30)


@dataclass
class Parsed:
    raw: str
    ip: str | None = None
    port: int | None = None
    date: tuple[int, int, int] | None = None
    time: tuple[int, int, int] | None = None
    seconds_missing: bool = False
    zone: str | None = None
    problems: list[str] = field(default_factory=list)


def _mon(t: str) -> int:
    return MONTHS.index(t[:3].lower()) + 1 if t[:3].lower() in MONTHS else 0


def parse_line(raw: str) -> Parsed:
    p = Parsed(raw)
    masked = raw

    def mask(a: int, b: int) -> None:
        nonlocal masked
        masked = masked[:a] + " " * (b - a) + masked[b:]

    v4 = re.search(r"(?<![\d.])(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{1,5}))?(?![\d.])", raw)
    v6 = re.search(r"\[([0-9a-fA-F:]{3,39})\](?::(\d{1,5}))?", raw) or re.search(r"(?<![\w:])((?:[0-9a-fA-F]{1,4}:){2,7}[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,6}:(?:[0-9a-fA-F]{1,4})?)(?![\w:])", raw)
    m = v4 or v6
    if m:
        p.ip = m.group(1).lower()
        if m.group(2):
            p.port = int(m.group(2))
        mask(m.start(), m.end())
    else:
        p.problems.append("No IP address found.")
    if p.port is None:
        pm = re.search(r"\bport\s*(?:no\.?|number)?\s*[:#]?\s*(\d{1,5})\b", masked, re.I)
        if pm:
            p.port = int(pm.group(1))
            mask(pm.start(), pm.end())
    if p.port is None:
        p.problems.append("No port found.")
    pats: list[tuple[str, Any]] = [
        (r"\b(\d{4})-(\d{1,2})-(\d{1,2})(?=[T\s,]|$)", lambda g: (int(g[0]), int(g[1]), int(g[2]))),
        (r"\b(\d{1,2})[\s-]([A-Za-z]{3,9})[\s\-,]*(\d{4})\b", lambda g: (int(g[2]), _mon(g[1]), int(g[0]))),
        (r"\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\b", lambda g: (int(g[2]), _mon(g[0]), int(g[1]))),
        (r"\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b", lambda g: (int(g[2]), int(g[1]), int(g[0]))),
        (r"\b(\d{4})/(\d{1,2})/(\d{1,2})\b", lambda g: (int(g[0]), int(g[1]), int(g[2]))),
    ]
    for pat, f in pats:
        dm = re.search(pat, masked)
        if not dm:
            continue
        y, mo, d = f(dm.groups())
        if not 1 <= mo <= 12 or not 1 <= d <= 31:
            continue
        p.date = (y, mo, d)
        mask(dm.start(), dm.end())
        break
    if p.date is None:
        p.problems.append("No date found.")
    tm = re.search(r"(?<![\d:])(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(am|pm)?", masked, re.I)
    if tm:
        h = int(tm.group(1))
        if tm.group(4):
            pm_ = tm.group(4).lower() == "pm"
            h = (12 if pm_ else 0) if h == 12 else h + 12 if pm_ else h
        p.time = (h, int(tm.group(2)), int(tm.group(3) or 0))
        p.seconds_missing = tm.group(3) is None
        after = masked[tm.end():]
        mask(tm.start(), tm.end())
        zm = re.match(r"\s*(?:(Z)\b|\(?\b(UTC|GMT|IST)\b\)?|([+-]\d{2}:?\d{2})\b)", after, re.I) or re.search(r"\b(?:(Z)(?=\s|$)|(UTC|GMT|IST)|([+-]\d{2}:\d{2}))\b", masked, re.I)
        if zm:
            z = zm.group(1) or zm.group(2) or zm.group(3)
            p.zone = "UTC" if z.upper() in ("Z", "UTC", "GMT") else "IST" if z.upper() == "IST" else (z[:3] + ":" + z[3:] if len(z) == 5 else z)
        else:
            p.problems.append("No time zone found. Choose the zone; the system does not guess it.")
    else:
        p.problems.append("No time found.")
    return p


def to_ist(p: Parsed, zone: str) -> datetime | None:
    if not p.date or not p.time:
        return None
    wall = datetime(*p.date, *p.time)
    if zone in ("IST", "+05:30"):
        return wall
    if zone in ("UTC", "+00:00", "-00:00"):
        return wall + IST
    m = re.fullmatch(r"([+-])(\d{2}):(\d{2})", zone)
    if not m:
        return None
    off = timedelta(hours=int(m.group(2)), minutes=int(m.group(3))) * (-1 if m.group(1) == "-" else 1)
    return wall - off + IST


def resolve(cf: CaseFrames, raw: str, zone: str | None = None, tolerance_s: int = 60, window_min: int = 15) -> dict[str, Any]:
    p = parse_line(raw)
    z = zone or p.zone
    if not p.ip or p.port is None or not z:
        return {"status": "needs-input", "problems": p.problems}
    t = to_ist(p, z)
    if t is None:
        return {"status": "needs-input", "problems": p.problems}
    con = duckdb.connect()
    con.register("ipdr", cf.ipdr.to_arrow())
    rows = con.execute(
        """select file_id, row_no, msisdn, subject, imei, port_start, port_end, start, "end", cell,
                  (? between start and "end") as exact
           from ipdr where public_ip = ? and ? between port_start and port_end
           and ? between start - to_seconds(?) and "end" + to_seconds(?)
           order by exact desc, start""",
        [t, p.ip, p.port, t, tolerance_s, tolerance_s],
    ).pl()
    status = "none" if rows.height == 0 else "one" if rows.height == 1 else "several"
    out: dict[str, Any] = {"status": status, "ist": t.isoformat(sep=" "), "utc": (t - IST).isoformat(sep=" "), "matches": rows.to_dicts()}
    if status == "one":
        m = rows.row(0, named=True)
        cdr = cf.cdr.filter(pl.col("a_party") == m["msisdn"]).sort("start")
        w = timedelta(minutes=window_min)
        before = cdr.filter((pl.col("start") <= t) & (pl.col("cell") != "")).tail(1).to_dicts()
        after = cdr.filter((pl.col("start") > t) & (pl.col("cell") != "")).head(1).to_dicts()
        out["subject"] = m["subject"]
        out["cdr"] = {"before": before[0] if before else None, "after": after[0] if after else None, "window": cdr.filter(pl.col("start").is_between(t - w, t + w)).to_dicts()}
        out["source"] = f"[{m['file_id']} : {m['row_no']}]"
    return out
