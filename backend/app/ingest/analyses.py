"""Analyses on any case: nothing here knows a demo number. Subjects come from the case (targets of the imported
files plus any an officer added); every result names the files it used and cites file and line for its facts.

Each analysis returns {"files_used", "rows", "headline", ...}: the headline is one sentence for the analysis home,
given as a message key with values so the page can say it in the officer's language.
"""

from __future__ import annotations

import statistics
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Any

from . import store, towers
from .query import Scope, _j, connect, norm_number, src

# Destination ports that indicate a kind of service. Indicators only: a port says what a connection looks like, not
# which app made it.
PORTS = {53: "DNS lookups", 80: "Web (HTTP)", 443: "Web or app traffic (HTTPS)", 853: "Encrypted DNS", 3478: "Voice or video call relay (STUN/TURN)",
         3479: "Voice or video call relay (STUN/TURN)", 5222: "Chat messaging (XMPP, used by some messengers)", 5223: "Push notifications (Apple)",
         5228: "Push notifications (Google)", 4244: "Messenger media or calls", 1935: "Live video streaming (RTMP)", 8080: "Web proxy", 993: "E-mail (IMAP)",
         587: "E-mail sending (SMTP)", 123: "Time sync (NTP)", 19302: "Voice or video call relay (STUN)"}


def _base(s: Scope, extra: str = "TRUE", alias: str = "") -> tuple[str, list[Any]]:
    w, args = s.where(alias)
    return f"{src(s.chosen())} {alias} WHERE {w} AND ({extra})", args


def _subjects(s: Scope, given: list[str] | None) -> list[str]:
    if given:
        return [norm_number(x) for x in given if x]
    return [x["value"] for x in store.subjects(s.case_id) if x["kind"] == "number"]


def _out(s: Scope, rows: int, headline: tuple[str, dict[str, Any]], **body: Any) -> dict[str, Any]:
    return {"files_used": s.used(), "rows": int(rows), "headline": {"key": headline[0], "values": headline[1]}, **body}


def _cite(fid: Any, line: Any) -> dict[str, Any] | None:
    return {"file_id": fid, "line": int(line)} if fid is not None and line is not None else None


def count(s: Scope) -> int:
    con = connect()
    try:
        q, a = _base(s)
        return int(con.execute(f"SELECT count(*) FROM {q}", a).fetchone()[0])  # type: ignore[index]
    finally:
        con.close()


def _detail(con: Any, q: str, a: list[Any], key: str, keys: list[Any]) -> dict[Any, tuple[Any, ...]]:
    """First and last time with their citations, for the shown keys only (a second, filtered pass: the heavy
    arg_min/arg_max never runs on the whole case)."""
    if not keys:
        return {}
    marks = ", ".join("?" for _ in keys)
    rows = con.execute(f"""SELECT {key}, min(start), max(start), arg_min(file_id, start), arg_min(line_no, start), arg_max(file_id, start), arg_max(line_no, start)
          FROM {q} AND {key} IN ({marks}) GROUP BY 1""", [*a, *keys]).fetchall()
    return {r[0]: r[1:] for r in rows}


def contacts(s: Scope, subject: str | None = None, limit: int = 50) -> dict[str, Any]:
    con = connect()
    try:
        extra = "other IS NOT NULL AND service != 'DATA'"
        q, a = _base(s, extra)
        if subject:
            q, a = _base(s, f"{extra} AND target = ?")
            a = [*a, norm_number(subject)]
        n = con.execute(f"SELECT count(*) FROM {q}", a).fetchone()[0]  # type: ignore[index]
        rows = con.execute(f"""SELECT other, count(*) events, count(*) FILTER (WHERE service IN ('VOICE','VIDEO')) calls, count(*) FILTER (WHERE service = 'SMS') sms,
              coalesce(sum(duration) FILTER (WHERE service IN ('VOICE','VIDEO')), 0) secs, count(*) FILTER (WHERE direction = 'IN') inn, count(*) FILTER (WHERE direction = 'OUT') outn,
              count(*) FILTER (WHERE hour(start) >= {s.night_start} OR hour(start) < {s.night_end}) night
              FROM {q} GROUP BY other ORDER BY events DESC, secs DESC, other LIMIT {int(limit)}""", a).fetchall()
        det = _detail(con, q, a, "other", [r[0] for r in rows])
        subs = dict(con.execute(f"SELECT other, count(DISTINCT target) FROM {q} AND other IN ({', '.join('?' for _ in rows) or 'NULL'}) GROUP BY 1", [*a, *[r[0] for r in rows]]).fetchall()) if rows else {}
        out = []
        for r in rows:
            d = det.get(r[0], (None,) * 6)
            out.append({"number": r[0], "events": r[1], "calls": r[2], "sms": r[3], "seconds": int(r[4]), "in": r[5], "out": r[6], "night": r[7], "first": _j(d[0]), "last": _j(d[1]),
                        "cite_first": _cite(d[2], d[3]), "cite_last": _cite(d[4], d[5]), "subjects": subs.get(r[0], 0)})
        top = out[0] if out else None
        return _out(s, n, ("an.contacts", {"top": top["number"], "events": top["events"]} if top else {}), contacts=out)
    finally:
        con.close()


def common(s: Scope, subjects: list[str] | None = None, limit: int = 100) -> dict[str, Any]:
    subs = _subjects(s, subjects)
    con = connect()
    try:
        if len(subs) < 2:
            return _out(s, 0, ("an.common.needTwo", {}), numbers=[], subjects=subs)
        marks = ", ".join("?" for _ in subs)
        q, a = _base(s, f"target IN ({marks}) AND other IS NOT NULL AND other NOT IN ({marks})")
        a = [*a, *subs, *subs]
        # one pass: events per (number, subject); the rest is arithmetic on that small table
        con.execute(f"CREATE TEMP TABLE pair AS SELECT other, target, count(*) n FROM {q} GROUP BY 1, 2", a)
        rows = con.execute(f"""SELECT other, count(*) k, list(target ORDER BY target) who, sum(n) events, map(list(target), list(n)) per FROM pair
              GROUP BY other HAVING count(*) >= 2 ORDER BY k DESC, events DESC, other LIMIT {int(limit)}""").fetchall()
        det = _detail(con, q, a, "other", [r[0] for r in rows])
        out = []
        for r in rows:
            d = det.get(r[0], (None,) * 6)
            out.append({"number": r[0], "subjects": r[1], "who": list(r[2]), "events": int(r[3]), "per_subject": dict(r[4]), "first": _j(d[0]), "last": _j(d[1]), "cite": _cite(d[2], d[3])})
        return _out(s, sum(x["events"] for x in out), ("an.common", {"n": len(out), "subjects": len(subs)}), numbers=out, subjects=subs)
    finally:
        con.close()


def network(s: Scope, subjects: list[str] | None = None, limit: int = 150) -> dict[str, Any]:
    subs = set(_subjects(s, subjects))
    con = connect()
    try:
        q, a = _base(s, "other IS NOT NULL AND target IS NOT NULL AND service != 'DATA'")
        edges = con.execute(f"SELECT target, other, count(*) w, coalesce(sum(duration), 0) sec FROM {q} GROUP BY 1, 2 ORDER BY w DESC, 1, 2 LIMIT {int(limit)}", a).fetchall()
        cites = {}
        if edges:
            pairs = [f"{e[0]}|{e[1]}" for e in edges]
            cites = {r[0]: r[1:] for r in con.execute(f"""SELECT target || '|' || other k, arg_min(file_id, start), arg_min(line_no, start) FROM {q}
                     AND target || '|' || other IN ({', '.join('?' for _ in pairs)}) GROUP BY 1""", [*a, *pairs]).fetchall()}
        nodes: dict[str, dict[str, Any]] = {}
        for e in edges:
            for v in e[:2]:
                nodes.setdefault(v, {"id": v, "subject": v in subs, "degree": 0})["degree"] += 1
        return _out(s, sum(e[2] for e in edges), ("an.network", {"nodes": len(nodes), "edges": len(edges)}), nodes=list(nodes.values()),
                    edges=[{"from": e[0], "to": e[1], "events": e[2], "seconds": int(e[3]), "cite": _cite(*cites.get(f"{e[0]}|{e[1]}", (None, None)))} for e in edges])
    finally:
        con.close()


def night(s: Scope, subject: str | None = None) -> dict[str, Any]:
    con = connect()
    try:
        ns, ne = s.night_start, s.night_end
        cond = f"(hour(start) >= {ns} OR hour(start) < {ne}) AND service != 'DATA'"
        q, a = _base(s, cond + (" AND target = ?" if subject else ""))
        a = [*a, norm_number(subject)] if subject else a
        qa, aa = _base(s, "service != 'DATA'" + (" AND target = ?" if subject else ""))
        aa = [*aa, norm_number(subject)] if subject else aa
        total = con.execute(f"SELECT count(*) FROM {qa}", aa).fetchone()[0]  # type: ignore[index]
        n = con.execute(f"SELECT count(*) FROM {q}", a).fetchone()[0]  # type: ignore[index]
        hours = dict(con.execute(f"SELECT hour(start) h, count(*) FROM {qa} GROUP BY 1", aa).fetchall())
        per = con.execute(f"SELECT target, count(*) FROM {q} GROUP BY 1 ORDER BY 2 DESC LIMIT 20", a).fetchall()
        top = con.execute(f"SELECT target, other, count(*) n, arg_min(file_id, start), arg_min(line_no, start) FROM {q} AND other IS NOT NULL GROUP BY 1, 2 ORDER BY n DESC LIMIT 25", a).fetchall()
        return _out(s, n, ("an.night", {"n": n, "share": round(100 * n / total) if total else 0, "from": f"{ns:02d}:00", "to": f"{ne:02d}:00"}),
                    window={"from": ns, "to": ne}, total=total, by_hour=[{"hour": h, "events": hours.get(h, 0)} for h in range(24)],
                    by_subject=[{"number": r[0], "events": r[1]} for r in per], pairs=[{"subject": r[0], "number": r[1], "events": r[2], "cite": _cite(r[3], r[4])} for r in top])
    finally:
        con.close()


def ratio(s: Scope) -> dict[str, Any]:
    con = connect()
    try:
        q, a = _base(s, "target IS NOT NULL AND direction IS NOT NULL")
        rows = con.execute(f"""SELECT target, count(*) FILTER (WHERE direction = 'IN') i, count(*) FILTER (WHERE direction = 'OUT') o, count(*) n FROM {q}
              GROUP BY 1 ORDER BY n DESC LIMIT 50""", a).fetchall()
        out = [{"number": r[0], "in": r[1], "out": r[2], "total": r[3], "out_share": round(r[2] / r[3], 3) if r[3] else None} for r in rows]
        return _out(s, sum(r["total"] for r in out), ("an.ratio", {"n": len(out)}), numbers=out)
    finally:
        con.close()


def devices(s: Scope, limit: int = 200) -> dict[str, Any]:
    """Handset and SIM changes: a number seen with more than one IMEI, and an IMEI seen with more than one number."""
    con = connect()
    try:
        q, a = _base(s, "imei IS NOT NULL AND target IS NOT NULL AND length(imei) >= 14")
        con.execute(f"CREATE TEMP TABLE dv AS SELECT target, left(imei, 14) im, count(*) n, min(start) t1, max(start) t2 FROM {q} GROUP BY 1, 2", a)
        total = con.execute("SELECT coalesce(sum(n), 0) FROM dv").fetchone()[0]  # type: ignore[index]
        con.execute(f"""CREATE TEMP TABLE want AS SELECT * FROM dv WHERE target IN (SELECT target FROM dv GROUP BY 1 HAVING count(*) > 1 ORDER BY count(*) DESC, 1 LIMIT {int(limit)})
                        OR im IN (SELECT im FROM dv GROUP BY 1 HAVING count(*) > 1 ORDER BY count(*) DESC, 1 LIMIT {int(limit)})""")
        n_hand = con.execute("SELECT count(*) FROM (SELECT target FROM dv GROUP BY 1 HAVING count(*) > 1)").fetchone()[0]  # type: ignore[index]
        n_sim = con.execute("SELECT count(*) FROM (SELECT im FROM dv GROUP BY 1 HAVING count(*) > 1)").fetchone()[0]  # type: ignore[index]
        rows = con.execute(f"""SELECT w.target, w.im, w.n, w.t1, w.t2, arg_min(r.file_id, r.start), arg_min(r.line_no, r.start), arg_max(r.file_id, r.start), arg_max(r.line_no, r.start)
              FROM (SELECT target, imei, start, file_id, line_no FROM {q}) r JOIN want w ON r.target = w.target AND left(r.imei, 14) = w.im
              GROUP BY 1, 2, 3, 4, 5 ORDER BY 1, 4""", a).fetchall()
        by_num: dict[str, list[dict[str, Any]]] = {}
        by_imei: dict[str, list[dict[str, Any]]] = {}
        for r in rows:
            e = {"number": r[0], "imei": r[1], "events": r[2], "first": _j(r[3]), "last": _j(r[4]), "cite_first": _cite(r[5], r[6]), "cite_last": _cite(r[7], r[8])}
            by_num.setdefault(r[0], []).append(e)
            by_imei.setdefault(r[1], []).append(e)
        handset = sorted(({"number": k, "imeis": v[:20], "count": len(v)} for k, v in by_num.items() if len(v) > 1), key=lambda x: (-int(str(x["count"])), str(x["number"])))[:limit]
        sim = sorted(({"imei": k, "numbers": v[:20], "count": len(v)} for k, v in by_imei.items() if len(v) > 1), key=lambda x: (-int(str(x["count"])), str(x["imei"])))[:limit]
        return _out(s, int(total), ("an.devices", {"handset": int(n_hand), "sim": int(n_sim)}), handset_changes=handset, sim_changes=sim, handset_total=int(n_hand), sim_total=int(n_sim))
    finally:
        con.close()


def locations(s: Scope, subject: str | None = None, limit: int = 2000) -> dict[str, Any]:
    """Where was this phone: cells in time order, with a position where any row of the case gives one for that cell."""
    con = connect()
    try:
        cond = "cell_first IS NOT NULL" + (" AND (target = ? OR imei = ?)" if subject else "")
        q, a = _base(s, cond)
        a = [*a, norm_number(subject), norm_number(subject)] if subject else a
        allsrc = src(store.imported(s.case_id))
        con.execute(f"CREATE TEMP TABLE pos AS SELECT cell_first cell, avg(lat) lat, avg(lon) lon, any_value(bts_first) bts FROM {allsrc} WHERE cell_first IS NOT NULL AND lat IS NOT NULL AND lat BETWEEN 5 AND 40 GROUP BY 1")
        # position: the row itself, then any row of the case for that cell, then the unit's tower list; else unknown
        rows = con.execute(f"""SELECT r.start, r.cell_first, coalesce(r.lat, p.lat, t.lat), coalesce(r.lon, p.lon, t.lon), coalesce(r.bts_first, p.bts, t.address), r.target, r.file_id, r.line_no,
              r.service, r.other, t.azimuth FROM (SELECT * FROM {q}) r LEFT JOIN pos p ON p.cell = r.cell_first {towers.join_sql('t', 'r.cell_first')} ORDER BY r.start LIMIT {int(limit)}""", a).fetchall()
        points = [{"at": _j(r[0]), "cell": r[1], "lat": r[2], "lon": r[3], "place": r[4], "number": r[5], "cite": _cite(r[6], r[7]), "service": r[8], "other": r[9], "azimuth": r[10]} for r in rows]
        seq: list[dict[str, Any]] = []
        for p in points:
            if seq and seq[-1]["cell"] == p["cell"]:
                seq[-1]["last"] = p["at"]
                seq[-1]["events"] += 1
            else:
                seq.append({"cell": p["cell"], "first": p["at"], "last": p["at"], "events": 1, "lat": p["lat"], "lon": p["lon"], "place": p["place"], "cite": p["cite"]})
        n_towers = len({p["cell"] for p in points})
        placed = sum(1 for p in points if p["lat"] is not None)
        unknown = sorted({p["cell"] for p in points if p["lat"] is None})
        return _out(s, len(points), ("an.locations", {"towers": n_towers, "moves": max(0, len(seq) - 1)}), points=points, sequence=seq, placed=placed, unknown_towers=unknown[:200],
                    unknown_count=len(unknown))
    finally:
        con.close()


def patterns(s: Scope, subject: str | None = None) -> dict[str, Any]:
    """Unusual patterns, each with its rule written out: silent gaps, busy days, night-only contacts, bursts of very short calls."""
    con = connect()
    try:
        cond = "service != 'DATA' AND target IS NOT NULL" + (" AND target = ?" if subject else "")
        q, a = _base(s, cond)
        a = [*a, norm_number(subject)] if subject else a
        found: list[dict[str, Any]] = []
        for t, starts in con.execute(f"SELECT target, list(start ORDER BY start) FROM {q} GROUP BY 1 HAVING count(*) >= 10 ORDER BY count(*) DESC LIMIT 30", a).fetchall():
            for x, y in zip(starts, starts[1:], strict=False):
                if y - x > timedelta(hours=48):
                    found.append({"rule": "gap", "number": t, "from": _j(x), "to": _j(y), "hours": round((y - x).total_seconds() / 3600)})
        for t, days in con.execute(f"SELECT target, list(struct_pack(d := d, n := n)) FROM (SELECT target, start::DATE d, count(*) n FROM {q} GROUP BY 1, 2) GROUP BY 1", a).fetchall():
            ns = [d["n"] for d in days]
            if len(ns) >= 5:
                med = statistics.median(ns)
                for d in days:
                    if d["n"] >= max(10, 3 * med):
                        found.append({"rule": "busy_day", "number": t, "day": str(d["d"]), "events": d["n"], "median": med})
        for r in con.execute(f"""SELECT target, other, count(*) n, arg_min(file_id, start), arg_min(line_no, start) FROM {q} AND other IS NOT NULL GROUP BY 1, 2
              HAVING count(*) >= 3 AND count(*) FILTER (WHERE hour(start) >= {s.night_start} OR hour(start) < {s.night_end}) = count(*) ORDER BY n DESC LIMIT 20""", a).fetchall():
            found.append({"rule": "night_only", "number": r[0], "other": r[1], "events": r[2], "cite": _cite(r[3], r[4])})
        for r in con.execute(f"""SELECT target, other, start::DATE d, count(*) n, arg_min(file_id, start), arg_min(line_no, start) FROM {q} AND other IS NOT NULL AND service = 'VOICE' AND duration < 10
              GROUP BY 1, 2, 3 HAVING count(*) >= 5 ORDER BY n DESC LIMIT 20""", a).fetchall():
            found.append({"rule": "short_burst", "number": r[0], "other": r[1], "day": str(r[2]), "events": r[3], "cite": _cite(r[4], r[5])})
        # call bursts: 8 or more outgoing calls by one number within 30 minutes (each burst once, at its busiest point)
        for r in con.execute(f"""SELECT target, start, n, file_id, line_no FROM (SELECT target, start, file_id, line_no,
              count(*) OVER (PARTITION BY target ORDER BY start RANGE BETWEEN INTERVAL 30 MINUTE PRECEDING AND CURRENT ROW) AS n
              FROM {q} AND service IN ('VOICE', 'VIDEO') AND direction = 'OUT') WHERE n >= 8
              QUALIFY row_number() OVER (PARTITION BY target, date_trunc('hour', start) ORDER BY n DESC, start DESC) = 1 ORDER BY n DESC LIMIT 20""", a).fetchall():
            found.append({"rule": "burst", "number": r[0], "to": _j(r[1]), "events": r[2], "cite": _cite(r[3], r[4])})
        found.sort(key=lambda x: {"burst": 0, "night_only": 1, "short_burst": 2, "busy_day": 3, "gap": 4}.get(str(x["rule"]), 9))
        return _out(s, len(found), ("an.patterns", {"n": len(found)}), patterns=found[:200])
    finally:
        con.close()



def colocation(s: Scope, subjects: list[str] | None = None, window_min: int = 15, limit: int = 60) -> dict[str, Any]:
    """Two subjects served by the same cell within window_min minutes of each other: each moment with both rows cited."""
    subs = _subjects(s, subjects)
    con = connect()
    try:
        if len(subs) < 2:
            return _out(s, 0, ("an.common.needTwo", {}), moments=[], pairs=[])
        marks = ", ".join("?" for _ in subs)
        q, a = _base(s, f"target IN ({marks}) AND cell_first IS NOT NULL")
        w = int(window_min) * 60
        con.execute(f"CREATE TEMP TABLE pts AS SELECT target, cell_first AS cell, start, epoch(start) AS t, floor(epoch(start) / {w})::BIGINT AS bk, file_id, line_no FROM {q}", [*a, *subs])
        # an equi-join on cell and time bucket (this one and its neighbours), not a range join: a few busy cells would
        # otherwise pair every row of one subject with every row of another
        rows = con.execute(f"""SELECT a.target, b.target, a.cell, a.start, b.start, abs(a.t - b.t) / 60.0 AS gap, a.file_id, a.line_no, b.file_id, b.line_no
              FROM (SELECT p.*, p.bk + d.d AS jb FROM pts p, (VALUES (-1), (0), (1)) d(d)) a JOIN pts b ON a.cell = b.cell AND b.bk = a.jb AND a.target < b.target AND abs(b.t - a.t) <= {w}
              QUALIFY row_number() OVER (PARTITION BY a.target, b.target, a.cell, date_trunc('hour', a.start) ORDER BY abs(a.t - b.t)) = 1
              ORDER BY a.start LIMIT 5000""").fetchall()
        pairs: dict[tuple[str, str], int] = {}
        for r in rows:
            pairs[(r[0], r[1])] = pairs.get((r[0], r[1]), 0) + 1
        moments = [{"a": r[0], "b": r[1], "cell": r[2], "at_a": _j(r[3]), "at_b": _j(r[4]), "minutes": round(r[5], 1), "cite_a": _cite(r[6], r[7]), "cite_b": _cite(r[8], r[9])} for r in rows]
        top = sorted(pairs.items(), key=lambda x: -x[1])
        return _out(s, len(rows), ("an.colocation", {"n": len(rows), "pairs": len(pairs), "w": window_min}), window_min=window_min,
                    pairs=[{"a": k[0], "b": k[1], "moments": n} for k, n in top], moments=moments[:limit] if len(moments) > limit else moments)
    finally:
        con.close()

def ipdr_lookup(s: Scope, ip: str, port: int | None, at: str, tolerance_s: int = 60) -> dict[str, Any]:
    """Given a public IP, port and time: the subscriber sessions that held them."""
    from .query import _ts
    t = datetime.fromisoformat(_ts(at, False))
    con = connect()
    try:
        cond = "public_ip = ? AND start <= ?::TIMESTAMP + to_seconds(?) AND coalesce(\"end\", start) >= ?::TIMESTAMP - to_seconds(?)"
        args: list[Any] = [ip.strip(), t, tolerance_s, t, tolerance_s]
        if port is not None:
            cond += " AND (public_port = ? OR public_port IS NULL)"
            args.append(int(port))
        q, a = _base(s, cond)
        rows = con.execute(f"""SELECT target, imei, private_ip, private_port, public_port, start, "end", dest_ip, dest_port, file_id, line_no, public_port IS NULL AND contains(public_ip, '.')
              FROM {q} ORDER BY abs(epoch(start) - epoch(?::TIMESTAMP)) LIMIT 50""", [*a, *args, t]).fetchall()
        hits = [{"subscriber": r[0], "imei": r[1], "private_ip": r[2], "private_port": r[3], "public_port": r[4], "start": _j(r[5]), "end": _j(r[6]),
                 "dest_ip": r[7], "dest_port": r[8], "cite": _cite(r[9], r[10]), "port_unknown": bool(r[11])} for r in rows]
        exact = sorted({h["subscriber"] for h in hits if h["subscriber"] and not h["port_unknown"]})
        # a session with no port in the file cannot be ruled out, but it is not a match either: listed apart
        possible = sorted({h["subscriber"] for h in hits if h["subscriber"] and h["port_unknown"]} - set(exact))
        return _out(s, len(hits), ("an.ipdr.lookup", {"n": len(exact)}), sessions=hits, subscribers=exact, possible=possible,
                    query={"ip": ip, "port": port, "at": _j(t), "tolerance_s": tolerance_s})
    finally:
        con.close()


def cgnat(s: Scope, limit: int = 50) -> dict[str, Any]:
    """Public addresses shared by several subscribers (carrier-grade NAT): who shared each address, and when."""
    con = connect()
    try:
        q, a = _base(s, "public_ip IS NOT NULL AND target IS NOT NULL")
        rows = con.execute(f"""SELECT public_ip, count(DISTINCT target) k, list(DISTINCT target)[:20] who, count(*) n, min(start), max(coalesce("end", start)), arg_min(file_id, start), arg_min(line_no, start)
              FROM {q} GROUP BY 1 HAVING count(DISTINCT target) >= 2 ORDER BY k DESC, n DESC LIMIT {int(limit)}""", a).fetchall()
        out = [{"ip": r[0], "subscribers": r[1], "who": list(r[2]), "sessions": r[3], "first": _j(r[4]), "last": _j(r[5]), "cite": _cite(r[6], r[7])} for r in rows]
        return _out(s, sum(x["sessions"] for x in out), ("an.cgnat", {"n": len(out)}), shared=out)
    finally:
        con.close()


def services(s: Scope) -> dict[str, Any]:
    """Service indicators from destination ports and APNs, only where the data has them. Indicators, not proof of an app."""
    con = connect()
    try:
        q, a = _base(s, "service = 'DATA' OR public_ip IS NOT NULL")
        ports = con.execute(f"SELECT dest_port, count(*) n, count(DISTINCT target), coalesce(sum(bytes_up), 0) + coalesce(sum(bytes_down), 0) FROM {q} AND dest_port IS NOT NULL GROUP BY 1 ORDER BY n DESC LIMIT 40", a).fetchall()
        apns = con.execute(f"SELECT apn, count(*) n FROM {q} AND apn IS NOT NULL GROUP BY 1 ORDER BY n DESC LIMIT 20", a).fetchall()
        has_dest = bool(ports)
        out = [{"port": p, "indicator": PORTS.get(int(p), "Other"), "sessions": n, "subscribers": k, "bytes": int(b)} for p, n, k, b in ports]
        return _out(s, sum(x["sessions"] for x in out), ("an.services", {"n": len(out)} if has_dest else {}), ports=out, apns=[{"apn": x, "sessions": n} for x, n in apns],
                    note="Indicators only: a destination port or APN shows the kind of connection, not which app made it.")
    finally:
        con.close()


def summary(s: Scope) -> dict[str, Any]:
    con = connect()
    try:
        q, a = _base(s)
        tot = con.execute(f"SELECT count(*), min(start), max(start), count(DISTINCT target), count(*) FILTER (WHERE public_ip IS NOT NULL) FROM {q}", a).fetchone()
        per_file = con.execute(f"SELECT file_id, count(*), min(start), max(start) FROM {q} GROUP BY 1", a).fetchall()
    finally:
        con.close()
    names = {f["id"]: f for f in s.chosen()}
    return _out(s, tot[0] if tot else 0, ("an.summary", {"rows": tot[0] if tot else 0, "files": len(names)}),
                first=_j(tot[1]) if tot else None, last=_j(tot[2]) if tot else None, numbers=tot[3] if tot else 0, ipdr_rows=tot[4] if tot else 0,
                per_file=[{"file_id": r[0], "file": names[r[0]]["name"], "operator": names[r[0]]["operator"], "kind": names[r[0]]["kind"], "rows": r[1], "first": _j(r[2]), "last": _j(r[3])} for r in per_file])


def side(s: Scope) -> dict[str, Any]:
    """One side of a comparison."""
    con = connect()
    try:
        q, a = _base(s)
        t = con.execute(f"""SELECT count(*), min(start), max(start), count(*) FILTER (WHERE direction = 'IN'), count(*) FILTER (WHERE direction = 'OUT'),
              count(*) FILTER (WHERE (hour(start) >= {s.night_start} OR hour(start) < {s.night_end}) AND service != 'DATA') FROM {q}""", a).fetchone()
        nums = {r[0]: r[1] for r in con.execute(f"SELECT other, count(*) FROM {q} AND other IS NOT NULL GROUP BY 1", a).fetchall()}
        nums.update({k: nums.get(k, 0) + v for k, v in con.execute(f"SELECT target, count(*) FROM {q} AND target IS NOT NULL GROUP BY 1", a).fetchall()})
        towers = {r[0]: r[1] for r in con.execute(f"SELECT cell_first, count(*) FROM {q} AND cell_first IS NOT NULL GROUP BY 1", a).fetchall()}
        imeis = {r[0]: r[1] for r in con.execute(f"SELECT left(imei, 14), count(*) FROM {q} AND imei IS NOT NULL AND length(imei) >= 14 GROUP BY 1", a).fetchall()}
        top = con.execute(f"SELECT other, count(*) n FROM {q} AND other IS NOT NULL GROUP BY 1 ORDER BY n DESC LIMIT 10", a).fetchall()
    finally:
        con.close()
    assert t is not None
    return {"files_used": s.used(), "rows": t[0], "first": _j(t[1]), "last": _j(t[2]), "in": t[3], "out": t[4], "night": t[5],
            "in_out": f"{t[3]}:{t[4]}", "top": [{"number": r[0], "events": r[1]} for r in top], "_nums": nums, "_towers": towers, "_imeis": imeis}


def compare(case_id: str, sides: list[dict[str, Any]]) -> dict[str, Any]:
    """Two or more files, subjects or date ranges side by side. Differences first, then what they share."""
    if len(sides) < 2:
        raise ValueError("Pick at least two files, subjects or date ranges to compare.")
    got = [side(Scope.of(case_id, p)) for p in sides]
    sets = [set(g["_nums"]) for g in got]
    common_n = set.intersection(*sets)
    common_t = set.intersection(*[set(g["_towers"]) for g in got])
    common_i = set.intersection(*[set(g["_imeis"]) for g in got])
    diffs = []
    for k in ("rows", "night", "in", "out"):
        vals = [g[k] for g in got]
        if max(vals) and (min(vals) == 0 or max(vals) / max(1, min(vals)) >= 1.5):
            diffs.append({"metric": k, "values": vals})
    only = [sorted(sets[i] - set.union(*(sets[:i] + sets[i + 1:])), key=lambda x: -got[i]["_nums"][x])[:10] for i in range(len(got))]
    for g in got:
        g.pop("_nums"), g.pop("_towers"), g.pop("_imeis")
    return {"sides": got, "differences": diffs, "only_in": only,
            "common_numbers": sorted(common_n)[:200], "common_towers": sorted(common_t)[:200], "common_imeis": sorted(common_i)[:200],
            "headline": {"key": "an.compare", "values": {"numbers": len(common_n), "towers": len(common_t), "imeis": len(common_i)}}}


ANALYSES: dict[str, Callable[..., dict[str, Any]]] = {"contacts": contacts, "common": common, "network": network, "night": night, "ratio": ratio, "devices": devices, "locations": locations,
            "patterns": patterns, "cgnat": cgnat, "services": services, "summary": summary, "colocation": colocation}


def run(name: str, s: Scope, p: dict[str, Any]) -> dict[str, Any]:
    if name == "ipdr_lookup":
        return ipdr_lookup(s, str(p.get("ip", "")), int(p["port"]) if p.get("port") not in (None, "") else None, str(p.get("at", "")), int(p.get("tolerance_s") or 60))
    fn = ANALYSES.get(name)
    if not fn:
        raise KeyError(f"No analysis called {name}.")
    kw: dict[str, Any] = {}
    if name in ("contacts", "night", "locations", "patterns") and p.get("subject"):
        kw["subject"] = str(p["subject"])
        s.subject = None  # the analysis applies the subject itself (as target), not as any party
    if name == "colocation" and p.get("window_min"):
        kw["window_min"] = int(p["window_min"])
    if name in ("common", "network", "colocation") and p.get("subjects"):
        kw["subjects"] = [str(x) for x in p["subjects"]]
    return fn(s, **kw)


def _spark(k: str, r: dict[str, Any]) -> list[float]:
    """A few numbers for the card's small chart, from the same result as its sentence."""
    try:
        if k == "contacts":
            return [float(x["events"]) for x in r["contacts"][:8]]
        if k == "common":
            return [float(x["subjects"]) for x in r["numbers"][:8]]
        if k == "night":
            return [float(x["events"]) for x in r["by_hour"]]
        if k == "devices":
            return [float(r["handset_total"]), float(r["sim_total"])]
        if k == "colocation":
            return [float(x["moments"]) for x in r["pairs"][:8]]
        if k == "patterns":
            counts: dict[str, int] = {}
            for x in r["patterns"]:
                counts[x["rule"]] = counts.get(x["rule"], 0) + 1
            return [float(v) for v in counts.values()]
        if k == "cgnat":
            return [float(x["subscribers"]) for x in r["shared"][:8]]
        if k == "locations":
            return [float(x["events"]) for x in r["sequence"][:12]]
    except (KeyError, TypeError):
        pass
    return []


def home(s: Scope) -> dict[str, Any]:
    """The analysis home: one sentence per question, on the same Files and Subjects selection."""
    out: dict[str, Any] = {}
    for k, fn in (("contacts", contacts), ("common", common), ("locations", locations), ("devices", devices), ("night", night), ("colocation", colocation),
                  ("patterns", patterns), ("cgnat", cgnat)):
        if k == "locations" and not s.subject:
            out[k] = {"headline": {"key": "an.locations.pick", "values": {}}, "rows": None}  # a map of everyone's towers answers no question
            continue
        try:
            if k == "locations":
                r = locations(Scope(**{**s.__dict__, "subject": None, "picked": s.picked}), subject=s.subject)
            else:
                r = fn(Scope(**{**s.__dict__, "picked": s.picked}))
            out[k] = {"headline": r["headline"], "rows": r["rows"], "spark": _spark(k, r)}
        except Exception as e:  # noqa: BLE001  one card failing does not hide the others
            out[k] = {"error": str(e)[:200]}
    return {"files_used": s.used(), "cards": out, "at": datetime.now().isoformat(timespec="seconds")}


def timeline(s: Scope, limit_events: int = 24) -> dict[str, Any]:
    """The case on one line: records per day (for the date scrubber) and the events worth a look, each cited: handset
    and SIM changes, the rarest co-locations of two subjects (a pair seen together once matters more than neighbours
    seen together daily), and call bursts. Facts only; the officer decides what they mean."""
    con = connect()
    try:
        q, a = _base(s, "TRUE")
        days = [{"day": str(r[0]), "events": int(r[1])} for r in con.execute(f"SELECT start::DATE d, count(*) FROM {q} GROUP BY 1 ORDER BY 1", a).fetchall()]
    finally:
        con.close()
    ev: list[dict[str, Any]] = []
    try:
        d = devices(s)
        for h in d["handset_changes"][:6]:
            for i in h["imeis"][1:3]:
                ev.append({"at": i["first"], "kind": "handset", "number": h["number"], "value": i["imei"], "cite": i["cite_first"]})
        for sm in d["sim_changes"][:4]:
            for n in sm["numbers"][1:3]:
                ev.append({"at": n["first"], "kind": "sim", "number": n["number"], "value": sm["imei"], "cite": n["cite_first"]})
    except (ValueError, KeyError):
        pass
    try:
        co = colocation(s, limit=5000)
        rare = sorted([p for p in co["pairs"] if p["moments"] <= 5], key=lambda p: p["moments"])[:3]
        for p in rare:
            m = next(x for x in co["moments"] if (x["a"], x["b"]) == (p["a"], p["b"]))
            ev.append({"at": m["at_a"], "kind": "colocation", "number": m["a"], "other": m["b"], "value": m["cell"], "minutes": m["minutes"], "times": p["moments"], "cite": m["cite_a"]})
    except (ValueError, KeyError):
        pass
    try:
        for x in sorted([p for p in patterns(s)["patterns"] if p["rule"] == "burst"], key=lambda p: -int(p.get("events") or 0))[:3]:
            ev.append({"at": x["to"], "kind": "burst", "number": x["number"], "events": x["events"], "cite": x.get("cite")})
    except (ValueError, KeyError):
        pass
    ev = [e for e in ev if e.get("at") and e.get("cite")]
    ev.sort(key=lambda e: str(e["at"]))
    return {"files_used": s.used(), "days": days, "first": days[0]["day"] if days else None, "last": days[-1]["day"] if days else None, "events": ev[:limit_events]}
