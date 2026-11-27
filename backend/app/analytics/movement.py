"""co_travel, silent_handover and dark_calls over the case frames. Same rules as the training server."""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

import polars as pl

from .frames import CaseFrames


@dataclass(frozen=True)
class Ev:
    t: datetime
    cell: str
    src: str


def km(a: tuple[float, float], b: tuple[float, float]) -> float:
    r = 6371.0
    dlat, dlon = math.radians(b[0] - a[0]), math.radians(b[1] - a[1])
    x = math.sin(dlat / 2) ** 2 + math.cos(math.radians(a[0])) * math.cos(math.radians(b[0])) * math.sin(dlon / 2) ** 2
    return 2 * r * math.asin(math.sqrt(x))


def tower_pos(cf: CaseFrames) -> dict[str, tuple[float, float]]:
    return {r["cell_id"]: (float(r["lat"]), float(r["lon"])) for r in cf.towers.iter_rows(named=True)}


def rel(c1: str, c2: str, pos: dict[str, tuple[float, float]], near_km: float) -> str:
    if not c1 or not c2:
        return "far"
    if c1 == c2:
        return "same"
    if c1 in pos and c2 in pos and km(pos[c1], pos[c2]) <= near_km:
        return "near"
    return "far"


def daily_sequence(cf: CaseFrames, letter: str, day: datetime) -> list[Ev]:
    d0, d1 = day, day + timedelta(days=1)
    rows = cf.cdr.filter((pl.col("subject") == letter) & pl.col("start").is_between(d0, d1, closed="left") & (pl.col("cell") != "")).sort("start")
    out: list[Ev] = []
    for r in rows.iter_rows(named=True):
        if not out or out[-1].cell != r["cell"]:
            out.append(Ev(r["start"], r["cell"], f"{r['file_id']} : {r['row_no']}"))
    return out


def lcs_run(x: list[Ev], y: list[Ev], window_min: int, near_km: float, pos: dict[str, tuple[float, float]]) -> tuple[list[tuple[Ev, Ev]], int]:
    """Time-aware LCS. Returns the longest run of consecutive matches and the total matches."""
    w = timedelta(minutes=window_min)

    def ok(i: int, j: int) -> bool:
        return rel(x[i].cell, y[j].cell, pos, near_km) != "far" and abs(x[i].t - y[j].t) <= w

    n, m = len(x), len(y)
    lcs = [[0] * (m + 1) for _ in range(n + 1)]
    run = [[0] * (m + 1) for _ in range(n + 1)]
    best = bi = bj = 0
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            if ok(i - 1, j - 1):
                lcs[i][j] = lcs[i - 1][j - 1] + 1
                run[i][j] = run[i - 1][j - 1] + 1
                if run[i][j] > best:
                    best, bi, bj = run[i][j], i, j
            else:
                lcs[i][j] = max(lcs[i - 1][j], lcs[i][j - 1])
    pairs = [(x[bi - best + k], y[bj - best + k]) for k in range(best)]
    return pairs, lcs[n][m]


def co_travel(cf: CaseFrames, window_min: int = 10, min_run: int = 4, near_km: float = 1.5) -> list[dict[str, Any]]:
    pos = tower_pos(cf)
    letters = sorted(cf.subjects)
    days = sorted({d.replace(hour=0, minute=0, second=0, microsecond=0) for d in cf.cdr["start"].to_list()})
    out: list[dict[str, Any]] = []
    for i, a in enumerate(letters):
        for b in letters[i + 1:]:
            direct = cf.cdr.filter(((pl.col("subject") == a) & (pl.col("b_party") == cf.subjects[b])) | ((pl.col("subject") == b) & (pl.col("b_party") == cf.subjects[a]))).height
            for day in days:
                x, y = daily_sequence(cf, a, day), daily_sequence(cf, b, day)
                if len(x) < min_run or len(y) < min_run:
                    continue
                pairs, total = lcs_run(x, y, window_min, near_km, pos)
                if len(pairs) < min_run:
                    continue
                sites = len({p[0].cell[:7] for p in pairs})
                score = round((len(pairs) * 10 + total * 2 + sites * 3) * (1.5 if direct == 0 else 1))
                out.append({"a": a, "b": b, "day": day.date().isoformat(), "run": len(pairs), "total": total, "sites": sites, "direct": direct, "score": score,
                            "sources": [[p[0].src, p[1].src] for p in pairs]})
    return sorted(out, key=lambda r: -r["score"])


def silent_handover(cf: CaseFrames, gap_min: int = 15, radius_km: float = 2.0, silence_h: int = 6) -> list[dict[str, Any]]:
    pos = tower_pos(cf)
    out: list[dict[str, Any]] = []
    by = {s: cf.cdr.filter(pl.col("subject") == s).sort("start") for s in cf.subjects}
    for s, rs in by.items():
        top5 = set(rs.group_by("b_party").len().sort("len", descending=True).head(5)["b_party"].to_list())
        rows = rs.to_dicts()
        for i, r in enumerate(rows):
            nxt = rows[i + 1]["start"] if i + 1 < len(rows) else None
            if (nxt and nxt - r["start"] < timedelta(hours=silence_h)) or not r["cell"]:
                continue
            for o, ors in by.items():
                if o == s or ors.height == 0:
                    continue
                first = ors.row(0, named=True)
                if not first["cell"] or first["start"] < r["start"] or first["start"] - r["start"] > timedelta(minutes=gap_min):
                    continue
                if r["cell"] not in pos or first["cell"] not in pos:
                    continue
                d = km(pos[r["cell"]], pos[first["cell"]])
                if d > radius_km:
                    continue
                day = ors.filter(pl.col("start") - first["start"] <= timedelta(hours=24))
                shared = sorted(set(day["b_party"].to_list()) & top5)
                if not shared:
                    continue
                out.append({"from": s, "to": o, "silent_at": r["start"].isoformat(sep=" "), "first_at": first["start"].isoformat(sep=" "), "km": round(d, 1),
                            "gap_min": round((first["start"] - r["start"]).total_seconds() / 60), "shared": shared, "label": "handover pattern to check",
                            "sources": [f"{r['file_id']} : {r['row_no']}", f"{first['file_id']} : {first['row_no']}"]})
    return out


def dark_calls(cf: CaseFrames, port: int = 3478, min_bytes: int = 20000, tol_s: int = 5) -> list[dict[str, Any]]:
    s = cf.ipdr.filter((pl.col("dest_port") == port) & (pl.col("proto").str.to_uppercase() == "UDP") & (pl.col("bytes") >= min_bytes) & pl.col("subject").is_not_null()).sort(["subject", "start"])
    voice = cf.cdr.filter(pl.col("call_type").is_in(["MO", "MT"])).with_columns((pl.col("start") + pl.duration(seconds=pl.col("duration_s"))).alias("end"))
    out: list[dict[str, Any]] = []
    seen: set[tuple[str, int]] = set()
    rows = s.to_dicts()
    tol = timedelta(seconds=tol_s)
    for r in rows:
        if (r["file_id"], r["row_no"]) in seen:
            continue
        clash = voice.filter((pl.col("subject") == r["subject"]) & (pl.col("start") < r["end"]) & (pl.col("end") > r["start"])).height
        if clash:
            continue
        partner = next((o for o in rows if o["subject"] != r["subject"] and abs(o["start"] - r["start"]) <= tol and abs(o["end"] - r["end"]) <= tol), None)
        if partner:
            seen.add((partner["file_id"], partner["row_no"]))
        out.append({"subject": r["subject"], "start": r["start"].isoformat(sep=" "), "end": r["end"].isoformat(sep=" "), "partner": partner["subject"] if partner else None,
                    "label": "possible internet call, content and app unknown", "sources": [f"{r['file_id']} : {r['row_no']}"] + ([f"{partner['file_id']} : {partner['row_no']}"] if partner else [])})
    return out
