"""Cross-suspect forensic analyses (F20-F23): sequential relay, collective silence, circle overlap UpSet, and
asset & territory matrix. Built on Polars and DuckDB over normalized Parquet records (excluding tower dumps unless
explicitly selected), with IST timestamps and exact file/line citations on every claim.
"""

from __future__ import annotations

import ipaddress
import math
import re
import statistics
from datetime import UTC, datetime
from typing import Any

import polars as pl

from . import store, towers
from .query import Scope, _j, connect, norm_number, src


def _non_dump_scope(s: Scope) -> Scope:
    """Active files excluding tower dumps unless the officer explicitly picked files or kind='tower'."""
    chosen = s.chosen()
    if not s.files and s.kind != "tower":
        chosen = [f for f in chosen if f.get("kind") != "tower"]
    return Scope(
        case_id=s.case_id, files=s.files, operator=s.operator, kind=s.kind, layout=s.layout,
        date_from=s.date_from, date_to=s.date_to, night=s.night, night_start=s.night_start, night_end=s.night_end,
        direction=s.direction, service=s.service, subject=None, number=s.number, tower=s.tower, imei=s.imei, text=s.text,
        picked=chosen,
    )


def _subs(s: Scope, given: list[str] | None) -> tuple[list[str], dict[str, str]]:
    all_subs = store.subjects(s.case_id)
    labels = {x["value"]: str(x.get("label") or "") for x in all_subs}
    if given:
        vals = [norm_number(x) for x in given if x]
        return list(dict.fromkeys(vals)), labels
    return [x["value"] for x in all_subs if x["kind"] == "number"], labels


def _cite(fid: Any, line: Any) -> dict[str, Any] | None:
    return {"file_id": str(fid), "line": int(line)} if fid is not None and line is not None else None


def _out(s: Scope, rows: int, headline: tuple[str, dict[str, Any]], **body: Any) -> dict[str, Any]:
    return {"files_used": s.used(), "rows": int(rows), "headline": {"key": headline[0], "values": headline[1]}, **body}


def _where_src(s: Scope, extra: str = "TRUE", alias: str = "") -> tuple[str, list[Any]]:
    w, args = s.where(alias)
    return f"{src(s.chosen())} {alias} WHERE {w} AND ({extra})", args


# --------------------------------------------------------------------------------------------- F20: Sequential relay

def relay(s: Scope, subjects: list[str] | None = None, relay_gap_min: int = 5, limit: int = 100) -> dict[str, Any]:
    """Detect causal call/SMS relay chains A -> B -> C where 0 < e2.start - e1.end <= relay_gap_min and A != C."""
    sc = _non_dump_scope(s)
    subs, labels = _subs(sc, subjects)
    gap_min = max(1, min(int(relay_gap_min or 5), 120))
    max_gap = gap_min * 60
    if len(subs) < 2:
        return _out(sc, 0, ("an.relayNone", {}), relay_gap_min=gap_min, total_chains=0, tower_shifts=0, chains=[], subjects=subs, labels=labels)

    con = connect()
    try:
        q, a = _where_src(sc, "service != 'DATA' AND target IS NOT NULL AND other IS NOT NULL AND start IS NOT NULL")
        tbl = con.execute(
            f"""SELECT file_id, line_no, target, other, direction, service,
                       epoch(start)::BIGINT AS start_ts,
                       (epoch(start) + coalesce(duration, 0))::BIGINT AS end_ts,
                       coalesce(duration, 0)::BIGINT AS duration,
                       start, cell_first, bts_first
                FROM {q} ORDER BY start_ts, file_id, line_no""",
            a,
        ).pl()
    finally:
        con.close()

    if tbl.is_empty():
        return _out(sc, 0, ("an.relayNone", {}), relay_gap_min=gap_min, total_chains=0, tower_shifts=0, chains=[], subjects=subs, labels=labels)

    sub_set = set(subs)
    # Build deduplicated event lists from each bridge subject B's perspective (preferring rows where target == B).
    grouped: dict[tuple[str, str, str], list[dict[str, Any]]] = {}
    pair_counts: dict[tuple[str, str], int] = {}
    span_sec = max(86400, int(tbl["start_ts"].max()) - int(tbl["start_ts"].min()))  # type: ignore[arg-type]
    for bridge in subs:
        df_b = tbl.filter((pl.col("target") == bridge) | (pl.col("other") == bridge))
        if df_b.is_empty():
            continue
        seen_keys: set[tuple[str, int, str]] = set()
        events_b: list[dict[str, Any]] = []
        # Process target == bridge rows first so B's own cell_first takes precedence
        rows_primary = df_b.filter(pl.col("target") == bridge).to_dicts()
        rows_secondary = df_b.filter(pl.col("target") != bridge).to_dicts()
        for is_primary, bucket in ((True, rows_primary), (False, rows_secondary)):
            for r in bucket:
                other_party = str(r["other"] if is_primary else r["target"])
                if not other_party or other_party == bridge:
                    continue
                st_ts = int(r["start_ts"])
                svc = str(r["service"] or "VOICE")
                # Bucket by 2-second window to collapse dual-file copies (e.g. DOT22 + DOT15 for same subject)
                dedup_key = (other_party, st_ts // 2, svc)
                if dedup_key in seen_keys:
                    continue
                seen_keys.add(dedup_key)
                pair_counts[(bridge, other_party)] = pair_counts.get((bridge, other_party), 0) + 1
                cell = str(r["cell_first"]).strip() if (is_primary and r["cell_first"]) else ""
                place = str(r["bts_first"]).strip() if (is_primary and r["bts_first"]) else ""
                direction = str(r["direction"] or "")
                if not is_primary and direction in ("IN", "OUT"):
                    direction = "OUT" if direction == "IN" else "IN"
                events_b.append({
                    "party": other_party,
                    "start_ts": st_ts,
                    "end_ts": int(r["end_ts"]),
                    "duration": int(r["duration"] or 0),
                    "start": _j(r["start"]),
                    "service": svc,
                    "direction": direction,
                    "cell": cell,
                    "place": place,
                    "file_id": str(r["file_id"]),
                    "line": int(r["line_no"]),
                })
        if len(events_b) < 2:
            continue
        by_start = sorted(events_b, key=lambda x: (x["start_ts"], x["file_id"], x["line"]))
        by_end = sorted(events_b, key=lambda x: (x["end_ts"], x["file_id"], x["line"]))
        lo = 0
        hi = 0
        n = len(by_end)
        for e2 in by_start:
            t2 = e2["start_ts"]
            while hi < n and by_end[hi]["end_ts"] < t2:
                hi += 1
            while lo < hi and t2 - by_end[lo]["end_ts"] > max_gap:
                lo += 1
            c_party = e2["party"]
            for idx in range(lo, hi):
                e1 = by_end[idx]
                a_party = e1["party"]
                if a_party == c_party:
                    continue
                lag = t2 - e1["end_ts"]
                if not (0 < lag <= max_gap):
                    continue
                # Prioritize chains where A or C is a case subject or where B is clearly bridging
                if a_party not in sub_set and c_party not in sub_set and bridge not in sub_set:
                    continue
                shift = bool(e1["cell"] and e2["cell"] and e1["cell"] != e2["cell"])
                grouped.setdefault((a_party, bridge, c_party), []).append({
                    "lag_sec": int(lag),
                    "tower_shift": shift,
                    "e1": {
                        "from": a_party, "to": bridge, "start": e1["start"], "duration": e1["duration"],
                        "service": e1["service"], "direction": e1["direction"], "cell": e1["cell"], "place": e1["place"],
                        "cite": _cite(e1["file_id"], e1["line"]),
                    },
                    "e2": {
                        "from": bridge, "to": c_party, "start": e2["start"], "duration": e2["duration"],
                        "service": e2["service"], "direction": e2["direction"], "cell": e2["cell"], "place": e2["place"],
                        "cite": _cite(e2["file_id"], e2["line"]),
                    },
                    "cite_e1": _cite(e1["file_id"], e1["line"]),
                    "cite_e2": _cite(e2["file_id"], e2["line"]),
                })

    chains: list[dict[str, Any]] = []
    for (a_p, b_p, c_p), items in grouped.items():
        items.sort(key=lambda x: (x["lag_sec"], str(x["e1"]["start"])))
        lags = [int(x["lag_sec"]) for x in items]
        shifts = sum(1 for x in items if x["tower_shift"])
        directed = sum(
            1 for x in items
            if (x["e1"]["direction"] == "IN" and x["e2"]["direction"] == "OUT")
            or (not x["e1"]["direction"] and x["e2"]["direction"] == "OUT")
        )
        both_sub = int(a_p in sub_set) + int(c_p in sub_set)
        med_lag = int(round(statistics.median(lags)))
        cnt = len(items)
        pair_ab = pair_counts.get((b_p, a_p), cnt)
        pair_bc = pair_counts.get((b_p, c_p), cnt)
        expected_random = (pair_ab * pair_bc * max_gap) / span_sec
        lift = cnt / max(0.05, expected_random)
        coupling = cnt / max(1, min(pair_ab, pair_bc))
        # Forensic salience: combine Poisson lift over random volume, case-subject involvement, coupling, tight lag, and tower shift
        salience = (
            (18.0 if cnt >= 2 else 0.0)
            + (42.0 if both_sub == 2 else (14.0 if both_sub == 1 else 0.0))
            + min(math.log1p(lift), 8.0) * 14.0
            + min(coupling, 1.0) * 28.0
            + min(cnt, 20) * 3.0
            + min(directed, 10) * 2.5
            + (8.0 if shifts > 0 else 0.0)
            + max(0.0, (max_gap - med_lag) / max(1, max_gap)) * 12.0
        )
        chains.append({
            "id": f"{a_p}>{b_p}>{c_p}",
            "origin": a_p,
            "bridge": b_p,
            "target": c_p,
            "origin_is_subject": a_p in sub_set,
            "target_is_subject": c_p in sub_set,
            "subject_links": both_sub,
            "directed_count": directed,
            "chain_count": cnt,
            "lift": round(lift, 2),
            "coupling": round(coupling, 3),
            "median_lag_sec": med_lag,
            "min_lag_sec": min(lags),
            "tower_shift_count": shifts,
            "tower_shift": shifts > 0,
            "salience": round(salience, 2),
            "samples": items[:8],
            "cite_e1": items[0]["cite_e1"],
            "cite_e2": items[0]["cite_e2"],
        })

    # Filter out coincidental high-volume collisions & one-off noise while keeping all strong forensic signals
    raw_count = len(chains)
    large_corpus = len(tbl) >= 1000
    strong = [
        c for c in chains
        if c["subject_links"] == 2
        or (c["subject_links"] == 1 and c["chain_count"] >= 2 and (not large_corpus or float(c["lift"]) >= 1.5))
        or (c["chain_count"] >= 3 and (not large_corpus or (float(c["lift"]) >= 2.5 and float(c["coupling"]) >= 0.12)))
    ]
    if strong:
        chains = strong
    else:
        repeated = [c for c in chains if c["chain_count"] >= 2]
        if repeated:
            chains = repeated

    chains.sort(key=lambda x: (-float(x["salience"]), -int(x["chain_count"]), int(x["min_lag_sec"]), x["id"]))
    total_chains = sum(int(x["chain_count"]) for x in chains)
    total_shifts = sum(int(x["tower_shift_count"]) for x in chains)

    top = chains[0] if chains else None
    hl = (
        ("an.relay", {"chains": total_chains, "tuples": len(chains), "origin": _tag_num(top["origin"], labels), "bridge": _tag_num(top["bridge"], labels), "target": _tag_num(top["target"], labels)})
        if top else ("an.relayNone", {})
    )
    return _out(
        sc, total_chains, hl, relay_gap_min=gap_min, total_chains=total_chains,
        total_tuples=len(chains), filtered_from=raw_count, tower_shifts=total_shifts,
        chains=chains[:limit], subjects=subs, labels=labels,
    )


# --------------------------------------------------------------------------------------------- F21: Collective silence

def _wall_dt(ts: int) -> datetime:
    """Convert DuckDB wall-clock TIMESTAMP epoch back to naive IST wall-clock datetime."""
    return datetime.fromtimestamp(ts, tz=UTC).replace(tzinfo=None)


def _wall_ts(iso: str) -> int | None:
    """Convert naive IST wall-clock ISO string to DuckDB wall-clock epoch."""
    try:
        return int(datetime.fromisoformat(iso.replace("Z", "")).replace(tzinfo=UTC).timestamp())
    except ValueError:
        return None


def _tag_num(num: str, labels: dict[str, str]) -> str:
    lab = re.split(r"\s*[,(]", labels.get(num, ""), maxsplit=1)[0].strip()
    return f"{num} ({lab})" if lab else num


def _expected_regime_weight(
    ws: int,
    we: int,
    cdr_rate: list[float],
    cdr_span: tuple[int, int] | None,
    ipdr_rate: list[float],
    ipdr_span: tuple[int, int] | None,
) -> tuple[float, float]:
    """Integrate expected activity rate across [ws, we] for CDR and active IPDR windows,
    down-weighting 00:00-06:00 normal sleep hours, and return (weighted_expected, night_frac)."""
    if ws >= we:
        return 0.0, 0.0
    total = 0.0
    night_sec = 0.0
    cur = ws
    while cur < we:
        hr = _wall_dt(cur).hour
        next_hr = cur - (cur % 3600) + 3600
        seg_end = min(we, next_hr)
        seg_len = seg_end - cur
        frac = seg_len / 3600.0
        sleep_w = 0.08 if hr < 6 else 1.0
        if hr < 6:
            night_sec += seg_len
        r_hr = 0.0
        if cdr_span and cdr_span[0] <= cur <= cdr_span[1]:
            r_hr += cdr_rate[hr]
        if ipdr_span and ipdr_span[0] <= cur <= ipdr_span[1]:
            r_hr += ipdr_rate[hr]
        total += frac * r_hr * sleep_w
        cur = seg_end
    return total, night_sec / max(1, we - ws)


def _hourly_rates(sdf: pl.DataFrame) -> tuple[list[float], tuple[int, int] | None]:
    if sdf.is_empty():
        return [0.0] * 24, None
    t_min = int(sdf["start_ts"].min())  # type: ignore[arg-type]
    t_max = int(sdf["end_ts"].max())  # type: ignore[arg-type]
    days = max(1.0, (t_max - t_min) / 86400.0)
    counts = [0] * 24
    for row in sdf.group_by("hr").len().to_dicts():
        h = int(row["hr"])
        if 0 <= h < 24:
            counts[h] = int(row["len"])
    return [c / days for c in counts], (t_min, t_max)


def silence(s: Scope, subjects: list[str] | None = None, min_silence_min: int = 120, handover_at: str | None = None, limit: int = 100) -> dict[str, Any]:
    """Find intervals >= min_silence_min where >= 2 subjects simultaneously have zero CDR and IPDR activity."""
    sc = _non_dump_scope(s)
    subs, labels = _subs(sc, subjects)
    min_min = max(15, min(int(min_silence_min or 120), 1440))
    min_sec = min_min * 60
    if len(subs) < 2:
        return _out(sc, 0, ("an.silenceNone", {}), min_silence_min=min_min, windows=[], tracks=[], span=None, handover_at=handover_at, subjects=subs, labels=labels)

    marks = ", ".join("?" for _ in subs)
    con = connect()
    try:
        q, a = _where_src(sc, f"target IN ({marks}) AND start IS NOT NULL")
        df = con.execute(
            f"""SELECT target, file_id, line_no, coalesce(service, 'VOICE') AS service,
                       epoch(start)::BIGINT AS start_ts,
                       GREATEST(epoch(start), coalesce(epoch("end"), epoch(start) + coalesce(duration, 0)))::BIGINT AS end_ts,
                       hour(start)::INT AS hr
                FROM {q} ORDER BY target, start_ts, file_id, line_no""",
            [*a, *subs],
        ).pl()
    finally:
        con.close()

    if df.is_empty():
        return _out(sc, 0, ("an.silenceNone", {}), min_silence_min=min_min, windows=[], tracks=[], span=None, handover_at=handover_at, subjects=subs, labels=labels)

    span_start = int(df["start_ts"].min())  # type: ignore[arg-type]
    span_end = int(df["end_ts"].max())  # type: ignore[arg-type]
    handover_ts = _wall_ts(handover_at) if handover_at else None

    regimes: dict[str, tuple[list[float], tuple[int, int] | None, list[float], tuple[int, int] | None]] = {}
    sub_silences: dict[str, list[dict[str, Any]]] = {}
    sub_starts: dict[str, list[int]] = {}
    tracks: list[dict[str, Any]] = []
    span_len = max(1, span_end - span_start)
    n_bins = 160

    for sub in subs:
        sdf = df.filter(pl.col("target") == sub)
        if sdf.is_empty():
            regimes[sub] = ([0.0] * 24, None, [0.0] * 24, None)
            sub_silences[sub] = []
            sub_starts[sub] = []
            tracks.append({"subject": sub, "label": labels.get(sub, ""), "events": 0, "ticks": [], "bins": [0] * n_bins, "gaps": []})
            continue

        cdr_r, cdr_sp = _hourly_rates(sdf.filter(pl.col("service") != "DATA"))
        ipdr_r, ipdr_sp = _hourly_rates(sdf.filter(pl.col("service") == "DATA"))
        regimes[sub] = (cdr_r, cdr_sp, ipdr_r, ipdr_sp)

        # Merge overlapping active intervals to derive exact inactivity gaps with boundary citations
        merged: list[dict[str, Any]] = []
        for r in sdf.to_dicts():
            st, en = int(r["start_ts"]), int(r["end_ts"])
            fid, ln = str(r["file_id"]), int(r["line_no"])
            if not merged or st > merged[-1]["end_ts"]:
                merged.append({
                    "start_ts": st, "end_ts": en,
                    "first_fid": fid, "first_line": ln,
                    "last_fid": fid, "last_line": ln,
                })
            else:
                if en >= merged[-1]["end_ts"]:
                    merged[-1]["end_ts"] = en
                    merged[-1]["last_fid"] = fid
                    merged[-1]["last_line"] = ln

        gaps: list[dict[str, Any]] = []
        for idx in range(len(merged) - 1):
            prev_b, next_b = merged[idx], merged[idx + 1]
            gs, ge = int(prev_b["end_ts"]), int(next_b["start_ts"])
            if ge - gs >= min_sec:
                gaps.append({
                    "start_ts": gs,
                    "end_ts": ge,
                    "last_before_cite": _cite(prev_b["last_fid"], prev_b["last_line"]),
                    "first_after_cite": _cite(next_b["first_fid"], next_b["first_line"]),
                })
        sub_silences[sub] = gaps

        starts = [int(x) for x in sdf["start_ts"].to_list()]
        sub_starts[sub] = starts
        # Time-uniform bucketed density across [span_start, span_end] avoids IPDR volume skew
        bins = [0] * n_bins
        for ts in starts:
            bin_i = min(n_bins - 1, max(0, int(((ts - span_start) / span_len) * n_bins)))
            bins[bin_i] += 1
        ticks = [round((bin_i + 0.5) / n_bins, 5) for bin_i, cnt_b in enumerate(bins) if cnt_b > 0]
        tracks.append({
            "subject": sub,
            "label": labels.get(sub, ""),
            "events": len(starts),
            "ticks": ticks,
            "bins": bins,
            "gaps": [{"start_frac": round((g["start_ts"] - span_start) / span_len, 5), "end_frac": round((g["end_ts"] - span_start) / span_len, 5)} for g in gaps[:60]],
        })

    # Sweep-line across all subjects' inactivity intervals to find simultaneous silence >= min_sec
    sweep: list[tuple[int, int, str, dict[str, Any]]] = []
    for sub, gaps in sub_silences.items():
        for g in gaps:
            sweep.append((g["start_ts"], 1, sub, g))
            sweep.append((g["end_ts"], -1, sub, g))
    sweep.sort(key=lambda x: (x[0], x[1]))

    active: dict[str, dict[str, Any]] = {}
    segments: list[dict[str, Any]] = []
    i = 0
    while i < len(sweep):
        t_cur = sweep[i][0]
        while i < len(sweep) and sweep[i][0] == t_cur:
            _, kind, sub, g = sweep[i]
            if kind == 1:
                active[sub] = g
            else:
                active.pop(sub, None)
            i += 1
        if i < len(sweep):
            t_next = sweep[i][0]
            if len(active) >= 2 and t_next - t_cur >= min_sec:
                who = tuple(sorted(active.keys()))
                # Merge adjacent segments with identical participating subject set
                if segments and segments[-1]["who"] == who and segments[-1]["end_ts"] == t_cur:
                    segments[-1]["end_ts"] = t_next
                    segments[-1]["boundaries"].update({k: active[k] for k in who})
                else:
                    segments.append({"start_ts": t_cur, "end_ts": t_next, "who": who, "boundaries": {k: active[k] for k in who}})

    windows: list[dict[str, Any]] = []
    win_spans: dict[str, tuple[int, int]] = {}
    for seg in segments:
        ws, we = int(seg["start_ts"]), int(seg["end_ts"])
        who_list: list[str] = list(seg["who"])
        dur_min = round((we - ws) / 60.0, 1)
        sub_surprisals: list[float] = []
        night_fracs: list[float] = []
        for sub in who_list:
            cdr_r, cdr_sp, ipdr_r, ipdr_sp = regimes[sub]
            exp_ev, nf = _expected_regime_weight(ws, we, cdr_r, cdr_sp, ipdr_r, ipdr_sp)
            # Saturate per-subject score so high-frequency IPDR keepalives don't mask CDR silence across more subjects
            sub_surprisals.append(min(exp_ev, 10.0) + math.log1p(exp_ev))
            night_fracs.append(nf)
        avg_nf = sum(night_fracs) / max(1, len(night_fracs))
        coord_mult = (len(who_list) / 2.0) ** 1.35
        night_penalty = 0.55 if avg_nf > 0.75 else 1.0
        score = round(sum(sub_surprisals) * coord_mult * night_penalty, 2)
        seg_bounds: dict[str, dict[str, Any]] = seg["boundaries"]
        boundaries = []
        for sub in who_list:
            bnd = seg_bounds[sub]
            boundaries.append({
                "subject": sub,
                "label": labels.get(sub, ""),
                "last_before": _wall_dt(int(bnd["start_ts"])).isoformat(sep=" "),
                "first_after": _wall_dt(int(bnd["end_ts"])).isoformat(sep=" "),
                "last_before_cite": bnd["last_before_cite"],
                "first_after_cite": bnd["first_after_cite"],
            })
        wid = f"{ws}-{we}"
        win_spans[wid] = (ws, we)
        windows.append({
            "id": wid,
            "start": _wall_dt(ws).isoformat(sep=" "),
            "end": _wall_dt(we).isoformat(sep=" "),
            "start_frac": round((ws - span_start) / span_len, 5),
            "end_frac": round((we - span_start) / span_len, 5),
            "duration_min": dur_min,
            "subject_count": len(who_list),
            "subjects": who_list,
            "anomaly_score": score,
            "contains_handover": bool(handover_ts is not None and ws <= handover_ts <= we),
            "boundaries": boundaries,
            "cite": boundaries[0]["last_before_cite"] if boundaries else None,
        })

    windows.sort(key=lambda w: (-float(w["anomaly_score"]), -int(w["subject_count"]), -float(w["duration_min"]), w["start"]))

    # Populate local zoomed event ticks for the top 20 windows so the swimlane SVG shows real boundary context
    import bisect
    for w in windows[:20]:
        ws, we = win_spans[str(w["id"])]
        pad = max(4 * 3600, min(10 * 3600, we - ws))
        ctx_s = max(span_start, ws - pad)
        ctx_e = min(span_end, we + pad)
        ctx_len = max(1, ctx_e - ctx_s)
        lanes: dict[str, list[float]] = {}
        for sub in subs:
            arr = sub_starts.get(sub, [])
            lo = bisect.bisect_left(arr, ctx_s)
            hi = bisect.bisect_right(arr, ctx_e)
            sliced = arr[lo:hi]
            # Collapse sub-minute bursts to ~120 distinct normalized positions for sharp tick rendering
            normed = sorted({round((ts - ctx_s) / ctx_len, 4) for ts in sliced})
            if len(normed) > 120:
                step_n = max(1, len(normed) // 120)
                normed = normed[::step_n][:120]
            lanes[sub] = normed
        w["context"] = {
            "start": _wall_dt(ctx_s).isoformat(sep=" "),
            "end": _wall_dt(ctx_e).isoformat(sep=" "),
            "win_start_frac": round((ws - ctx_s) / ctx_len, 5),
            "win_end_frac": round((we - ctx_s) / ctx_len, 5),
            "lanes": lanes,
        }

    top = windows[0] if windows else None
    hl = ("an.silence", {"n": len(windows), "subjects": top["subject_count"], "minutes": int(round(top["duration_min"])), "start": top["start"]}) if top else ("an.silenceNone", {})
    return _out(
        sc, len(windows), hl, min_silence_min=min_min, windows=windows[:limit], tracks=tracks,
        span={"start": _wall_dt(span_start).isoformat(sep=" "), "end": _wall_dt(span_end).isoformat(sep=" ")},
        handover_frac=round((handover_ts - span_start) / span_len, 5) if handover_ts is not None and span_start <= handover_ts <= span_end else None,
        handover_at=handover_at, subjects=subs, labels=labels,
    )


# --------------------------------------------------------------------------------------------- F22: Circle overlap UpSet

def overlap(s: Scope, subjects: list[str] | None = None, sync_window_min: int = 15, exclude_service: bool = True, limit: int = 120) -> dict[str, Any]:
    """Exact contact intersections across 2-8 subjects (UpSet combinations), Jaccard similarity, and synchronized hub cadence."""
    sc = _non_dump_scope(s)
    subs, labels = _subs(sc, subjects)
    sync_min = max(1, min(int(sync_window_min or 15), 120))
    sync_sec = sync_min * 60
    if len(subs) < 2:
        return _out(sc, 0, ("an.overlapNone", {}), sync_window_min=sync_min, exclude_service=exclude_service, combinations=[], numbers=[], jaccard=[], set_sizes=[], subjects=subs, labels=labels)

    marks = ", ".join("?" for _ in subs)
    con = connect()
    try:
        q, a = _where_src(sc, f"service != 'DATA' AND target IN ({marks}) AND other IS NOT NULL AND other NOT IN ({marks})")
        df = con.execute(
            f"SELECT target, other, file_id, line_no, epoch(start)::BIGINT AS ts, start FROM {q} ORDER BY other, ts, file_id, line_no",
            [*a, *subs, *subs],
        ).pl()
    finally:
        con.close()

    if df.is_empty():
        return _out(sc, 0, ("an.overlapNone", {}), sync_window_min=sync_min, exclude_service=exclude_service, combinations=[], numbers=[], jaccard=[], set_sizes=[], subjects=subs, labels=labels)

    # Deduplicate (target, other, ts) so duplicate operator exports (e.g. DOT22 + DOT15) don't double-count
    df = df.unique(subset=["target", "other", "ts"], keep="first")
    if exclude_service:
        df = df.filter(pl.col("other").str.replace_all(r"\D", "").str.len_chars() >= 7)

    # Per-subject set sizes & contact sets
    sub_contacts: dict[str, set[str]] = {sub: set() for sub in subs}
    sub_events: dict[str, int] = {sub: 0 for sub in subs}
    by_other: dict[str, list[dict[str, Any]]] = {}
    for r in df.sort(["other", "ts"]).to_dicts():
        t_sub = str(r["target"])
        oth = str(r["other"])
        sub_contacts.setdefault(t_sub, set()).add(oth)
        sub_events[t_sub] = sub_events.get(t_sub, 0) + 1
        by_other.setdefault(oth, []).append({
            "target": t_sub,
            "ts": int(r["ts"]),
            "start": _j(r["start"]),
            "file_id": str(r["file_id"]),
            "line": int(r["line_no"]),
        })

    set_sizes = [{"subject": sub, "label": labels.get(sub, ""), "unique_contacts": len(sub_contacts[sub]), "events": sub_events[sub]} for sub in subs]

    # Pairwise Jaccard similarity
    jaccard: list[dict[str, Any]] = []
    for i in range(len(subs)):
        for j in range(i + 1, len(subs)):
            sa, sb = sub_contacts[subs[i]], sub_contacts[subs[j]]
            inter = len(sa & sb)
            uni = len(sa | sb)
            if inter > 0:
                jaccard.append({
                    "a": subs[i], "b": subs[j],
                    "shared": inter, "union": uni,
                    "jaccard": round(inter / uni, 4) if uni else 0.0,
                })
    jaccard.sort(key=lambda x: (-float(x["jaccard"]), -int(x["shared"])))

    # UpSet exact combinations & synchronized hub cadence
    combo_buckets: dict[tuple[str, ...], list[str]] = {}
    shared_rows: list[dict[str, Any]] = []
    total_sync_bursts = 0

    for oth, evs in by_other.items():
        per_sub: dict[str, int] = {}
        for e in evs:
            per_sub[e["target"]] = per_sub.get(e["target"], 0) + 1
        who = tuple(sorted(per_sub.keys()))
        if len(who) < 2:
            continue
        combo_buckets.setdefault(who, []).append(oth)

        # Synchronized hub cadence: cluster distinct episodes where >= 2 different subjects contact `oth` within <= sync_sec
        burst_samples: list[dict[str, Any]] = []
        sync_count = 0
        n_ev = len(evs)
        idx = 0
        while idx < n_ev:
            t0 = evs[idx]["ts"]
            jdx = idx + 1
            while jdx < n_ev and evs[jdx]["ts"] - t0 <= sync_sec:
                jdx += 1
            cluster = evs[idx:jdx]
            cluster_subs = {e["target"] for e in cluster}
            if len(cluster_subs) >= 2:
                sync_count += 1
                if len(burst_samples) < 8:
                    # Pick the closest pair inside the episode across two different subjects
                    best_pair: tuple[dict[str, Any], dict[str, Any], int] | None = None
                    for ci in range(len(cluster)):
                        for cj in range(ci + 1, len(cluster)):
                            if cluster[ci]["target"] == cluster[cj]["target"]:
                                continue
                            gap_s = cluster[cj]["ts"] - cluster[ci]["ts"]
                            if best_pair is None or gap_s < best_pair[2]:
                                best_pair = (cluster[ci], cluster[cj], gap_s)
                    if best_pair:
                        e_a, e_b, gap_s = best_pair
                        burst_samples.append({
                            "a": e_a["target"], "b": e_b["target"],
                            "at_a": e_a["start"], "at_b": e_b["start"],
                            "minutes": round(gap_s / 60.0, 1),
                            "cluster_subjects": len(cluster_subs),
                            "span_minutes": round((cluster[-1]["ts"] - cluster[0]["ts"]) / 60.0, 1),
                            "cite_a": _cite(e_a["file_id"], e_a["line"]),
                            "cite_b": _cite(e_b["file_id"], e_b["line"]),
                        })
                idx = jdx
            else:
                idx += 1
        total_sync_bursts += sync_count
        shared_rows.append({
            "number": oth,
            "subjects": len(who),
            "who": list(who),
            "combo_key": "|".join(who),
            "events": len(evs),
            "per_subject": per_sub,
            "sync_bursts": sync_count,
            "burst_samples": burst_samples,
            "first": evs[0]["start"],
            "last": evs[-1]["start"],
            "cite": _cite(evs[0]["file_id"], evs[0]["line"]),
        })

    max_deg = max((len(who) for who in combo_buckets), default=0)
    combinations = [
        {
            "key": "|".join(who),
            "who": list(who),
            "degree": len(who),
            "count": len(nums),
            "is_all": len(who) == len(subs) or (max_deg >= 3 and len(who) == max_deg),
            "sync_bursts": sum(r["sync_bursts"] for r in shared_rows if r["combo_key"] == "|".join(who)),
        }
        for who, nums in combo_buckets.items()
    ]
    combinations.sort(key=lambda c: (-int(c["degree"]), -int(c["sync_bursts"]), -int(c["count"]), c["key"]))
    shared_rows.sort(key=lambda x: (-int(x["subjects"]), -int(x["sync_bursts"]), -int(x["events"]), x["number"]))

    top = shared_rows[0] if shared_rows else None
    hl = ("an.overlap", {"n": len(shared_rows), "combos": len(combinations), "top": top["number"], "subjects": top["subjects"], "bursts": total_sync_bursts}) if top else ("an.overlapNone", {})
    return _out(
        sc, len(shared_rows), hl, sync_window_min=sync_min, exclude_service=exclude_service,
        combinations=combinations[:24], numbers=shared_rows[:limit], jaccard=jaccard[:20],
        set_sizes=set_sizes, total_sync_bursts=total_sync_bursts, subjects=subs, labels=labels,
    )


# --------------------------------------------------------------------------------------------- F23: Asset & territory matrix

def _ip_prefix(ip: str) -> tuple[str, bool]:
    """Return (subnet_prefix, is_non_cgnat_public) for IPv4 /24 or IPv6 /64 without allocating Network objects."""
    s = ip.strip()
    try:
        addr = ipaddress.ip_address(s)
    except ValueError:
        return "", False
    if addr.is_private or addr.is_loopback or addr.is_link_local or addr.is_multicast:
        return "", False
    raw = addr.packed
    if isinstance(addr, ipaddress.IPv4Address):
        # RFC 6598 CGNAT 100.64.0.0/10
        if raw[0] == 100 and 64 <= raw[1] <= 127:
            return "", False
        return f"{raw[0]}.{raw[1]}.{raw[2]}.0/24", True
    net_addr = ipaddress.IPv6Address(raw[:8] + b"\x00" * 8)
    return f"{net_addr.compressed}/64", True


def territory(s: Scope, subjects: list[str] | None = None, top_k: int = 3, limit: int = 120) -> dict[str, Any]:
    """Cross-tabulate subjects against shared Day/Night usual towers, shared IMEI-14s, and shared non-CGNAT IP prefixes."""
    sc = _non_dump_scope(s)
    subs, labels = _subs(sc, subjects)
    k_top = max(1, min(int(top_k or 3), 10))
    if len(subs) < 2:
        return _out(sc, 0, ("an.territoryNone", {}), matrix=[], per_subject={}, subjects=subs, labels=labels)

    marks = ", ".join("?" for _ in subs)
    con = connect()
    try:
        q_all, a_all = _where_src(sc, f"target IN ({marks}) AND start IS NOT NULL")
        # 1. Tower hits per subject (day vs night) enriched with case positions and unit tower list
        q_tw, a_tw = _where_src(sc, f"target IN ({marks}) AND cell_first IS NOT NULL AND start IS NOT NULL")
        pos_files = [f for f in store.imported(sc.case_id) if f.get("kind") != "tower"] or sc.chosen()
        allsrc = src(pos_files)
        con.execute(f"CREATE TEMP TABLE pos_t AS SELECT cell_first cell, any_value(bts_first) bts FROM {allsrc} WHERE cell_first IS NOT NULL AND lat IS NOT NULL AND lat BETWEEN 5 AND 40 GROUP BY 1")
        tower_rows = con.execute(
            f"""SELECT r.target, r.cell_first,
                       coalesce(t.address, p.bts, r.bts_first) AS place,
                       count(*) FILTER (WHERE hour(r.start) >= {sc.night_end} AND hour(r.start) < {sc.night_start}) AS day_n,
                       count(*) FILTER (WHERE hour(r.start) >= {sc.night_start} OR hour(r.start) < {sc.night_end}) AS night_n,
                       count(*) AS total_n,
                       arg_min(r.file_id, r.start) AS fid,
                       arg_min(r.line_no, r.start) AS ln
                FROM (SELECT target, cell_first, bts_first, start, file_id, line_no FROM {q_tw}) r
                LEFT JOIN pos_t p ON p.cell = r.cell_first
                {towers.join_sql('t', 'r.cell_first')}
                GROUP BY 1, 2, 3""",
            [*a_tw, *subs],
        ).fetchall()

        # 2. IMEI-14 per subject
        imei_rows = con.execute(
            f"""SELECT target, left(imei, 14) AS im14, count(*) AS n, arg_min(file_id, start) AS fid, arg_min(line_no, start) AS ln
                FROM {q_all} AND imei IS NOT NULL AND length(imei) >= 14
                GROUP BY 1, 2""",
            [*a_all, *subs],
        ).fetchall()

        # 3. Public IP usage + global subscriber count per IP to filter heavy CGNAT pools
        ip_sub_counts = dict(con.execute(
            f"SELECT public_ip, count(DISTINCT target) FROM {src(sc.chosen())} WHERE public_ip IS NOT NULL AND target IS NOT NULL GROUP BY 1"
        ).fetchall())
        ip_rows = con.execute(
            f"""SELECT target, public_ip, count(*) AS n, arg_min(file_id, start) AS fid, arg_min(line_no, start) AS ln
                FROM {q_all} AND public_ip IS NOT NULL
                GROUP BY 1, 2""",
            [*a_all, *subs],
        ).fetchall()
    finally:
        con.close()

    per_sub: dict[str, dict[str, Any]] = {sub: {"top_day": [], "top_night": [], "imeis": [], "ip_prefixes": []} for sub in subs}

    # Aggregate towers per subject and identify Top-K Day and Top-K Night
    sub_towers: dict[str, list[dict[str, Any]]] = {sub: [] for sub in subs}
    for r in tower_rows:
        t_sub, cell, place, day_n, night_n, tot_n, fid, ln = str(r[0]), str(r[1]), (str(r[2]) if r[2] else ""), int(r[3]), int(r[4]), int(r[5]), r[6], r[7]
        site_key = place.strip() if place.strip() else re.sub(r"[^0-9A-Za-z]", "", cell).upper()
        sub_towers.setdefault(t_sub, []).append({
            "cell": cell, "place": place, "site_key": site_key,
            "day_n": day_n, "night_n": night_n, "total_n": tot_n, "cite": _cite(fid, ln),
        })

    tower_matrix: dict[str, dict[str, Any]] = {}
    for sub, items in sub_towers.items():
        day_top = sorted([x for x in items if x["day_n"] > 0], key=lambda x: (-x["day_n"], x["cell"]))[:k_top]
        night_top = sorted([x for x in items if x["night_n"] > 0], key=lambda x: (-x["night_n"], x["cell"]))[:k_top]
        per_sub[sub]["top_day"] = [{"cell": x["cell"], "place": x["place"], "count": x["day_n"]} for x in day_top]
        per_sub[sub]["top_night"] = [{"cell": x["cell"], "place": x["place"], "count": x["night_n"]} for x in night_top]
        day_keys = {x["site_key"] for x in day_top}
        night_keys = {x["site_key"] for x in night_top}
        for x in items:
            tags: list[str] = []
            if x["site_key"] in night_keys:
                tags.append("night_usual")
            if x["site_key"] in day_keys:
                tags.append("day_usual")
            if not tags:
                tags.append("tower_hit")
            row_entry = tower_matrix.setdefault(x["site_key"], {
                "kind": "tower",
                "key": x["site_key"],
                "label": x["place"] or x["cell"],
                "cells_seen": set(),
                "cells": {},
            })
            row_entry["cells_seen"].add(x["cell"])
            cur = row_entry["cells"].get(sub)
            if not cur:
                row_entry["cells"][sub] = {
                    "tags": tags, "count": x["total_n"], "day_count": x["day_n"], "night_count": x["night_n"],
                    "cell": x["cell"], "cite": x["cite"],
                }
            else:
                cur["count"] += x["total_n"]
                cur["day_count"] += x["day_n"]
                cur["night_count"] += x["night_n"]
                for tg in tags:
                    if tg not in cur["tags"] and tg != "tower_hit":
                        cur["tags"].append(tg)

    # Aggregate IMEI-14s
    imei_matrix: dict[str, dict[str, Any]] = {}
    for r in imei_rows:
        t_sub, im14, n, fid, ln = str(r[0]), str(r[1]), int(r[2]), r[3], r[4]
        per_sub[t_sub]["imeis"].append(im14)
        entry = imei_matrix.setdefault(im14, {"kind": "imei", "key": im14, "label": f"IMEI {im14}", "cells": {}})
        entry["cells"][t_sub] = {"tags": ["imei_match"], "count": n, "cite": _cite(fid, ln)}

    # Aggregate non-CGNAT IP prefixes (using O(1) set lookup; lists caused O(N^2) slowdown on large IPDR sets)
    ip_matrix: dict[str, dict[str, Any]] = {}
    seen_ip_prefs: dict[str, set[str]] = {sub: set() for sub in subs}
    for r in ip_rows:
        t_sub, pub_ip, n, fid, ln = str(r[0]), str(r[1]), int(r[2]), r[3], r[4]
        if int(ip_sub_counts.get(pub_ip, 0)) >= 10:
            continue
        pref, ok = _ip_prefix(pub_ip)
        if not ok:
            continue
        pref_set = seen_ip_prefs.setdefault(t_sub, set())
        if pref not in pref_set:
            pref_set.add(pref)
            if len(per_sub[t_sub]["ip_prefixes"]) < 200:
                per_sub[t_sub]["ip_prefixes"].append(pref)
        entry = ip_matrix.setdefault(pref, {"kind": "ip_prefix", "key": pref, "label": pref, "cells": {}})
        cur = entry["cells"].get(t_sub)
        if not cur:
            entry["cells"][t_sub] = {"tags": ["ip_match"], "count": n, "ips": [pub_ip], "cite": _cite(fid, ln)}
        else:
            cur["count"] += n
            if len(cur["ips"]) < 20 and pub_ip not in cur["ips"]:
                cur["ips"].append(pub_ip)

    matrix_rows: list[dict[str, Any]] = []
    for entry in tower_matrix.values():
        if len(entry["cells"]) < 2:
            continue
        usual_subs = sum(1 for c in entry["cells"].values() if "day_usual" in c["tags"] or "night_usual" in c["tags"])
        if usual_subs == 0:
            continue
        cells_list = sorted(entry["cells_seen"])
        matrix_rows.append({
            "kind": "tower",
            "key": entry["key"],
            "label": entry["label"],
            "detail": ", ".join(cells_list[:3]) + (f" (+{len(cells_list) - 3})" if len(cells_list) > 3 else ""),
            "usual_subjects": usual_subs,
            "subject_count": len(entry["cells"]),
            "total_records": sum(int(c["count"]) for c in entry["cells"].values()),
            "cells": entry["cells"],
        })

    for entry in imei_matrix.values():
        if len(entry["cells"]) < 2:
            continue
        matrix_rows.append({
            "kind": "imei",
            "key": entry["key"],
            "label": entry["label"],
            "detail": "Hardware IMEI-14",
            "usual_subjects": len(entry["cells"]),
            "subject_count": len(entry["cells"]),
            "total_records": sum(int(c["count"]) for c in entry["cells"].values()),
            "cells": entry["cells"],
        })

    for entry in ip_matrix.values():
        if len(entry["cells"]) < 2:
            continue
        # Suppress isolated (1 vs 1) ephemeral pool birthday collisions when subjects have many dynamic IPv6 prefixes
        any_high_churn = any(len(seen_ip_prefs.get(sub, ())) >= 50 for sub in entry["cells"])
        strong_subs = sum(1 for c in entry["cells"].values() if int(c["count"]) >= 2)
        if any_high_churn and strong_subs < 2:
            continue
        matrix_rows.append({
            "kind": "ip_prefix",
            "key": entry["key"],
            "label": entry["label"],
            "detail": "Non-CGNAT subnet",
            "usual_subjects": len(entry["cells"]),
            "subject_count": len(entry["cells"]),
            "total_records": sum(int(c["count"]) for c in entry["cells"].values()),
            "cells": entry["cells"],
        })

    kind_rank = {"imei": 0, "ip_prefix": 1, "tower": 2}
    matrix_rows.sort(key=lambda r: (kind_rank.get(str(r["kind"]), 9), -int(r["usual_subjects"]), -int(r["subject_count"]), -int(r["total_records"]), r["key"]))

    n_towers = sum(1 for r in matrix_rows if r["kind"] == "tower")
    n_hw = sum(1 for r in matrix_rows if r["kind"] in ("imei", "ip_prefix"))
    top = matrix_rows[0] if matrix_rows else None
    hl = ("an.territory", {"n": len(matrix_rows), "towers": n_towers, "assets": n_hw, "top": top["label"]}) if top else ("an.territoryNone", {})
    return _out(sc, len(matrix_rows), hl, matrix=matrix_rows[:limit], per_subject=per_sub, tower_count=n_towers, asset_count=n_hw, top_k=k_top, subjects=subs, labels=labels)
