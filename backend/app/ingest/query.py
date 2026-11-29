"""Queries over a case's Parquet files: records in the normalised and the original view, row detail, exports, and
the analyses. Every query names the files it used; every fact carries a citation (file, line).

Filters are pushed down to Parquet by DuckDB; the page receives aggregates and pages of rows, never the dataset.
Values are bound as parameters; only server-made file paths are written into the SQL.
"""

from __future__ import annotations

import csv
import io
import json
import math
import re
import tempfile
from dataclasses import dataclass, field
from datetime import datetime
from functools import lru_cache
from pathlib import Path
from typing import Any

import duckdb

from . import filters, store, towers
from .engine import MACROS, SPLIT
from .layouts import CDR_FIELDS, IPDR, IPDR_FIELDS

NIGHT = (22, 6)
_T = {"line_no": "BIGINT", "start": "TIMESTAMP", "end": "TIMESTAMP", "duration": "BIGINT", "lat": "DOUBLE", "lon": "DOUBLE", "public_port": "BIGINT", "private_port": "BIGINT",
      "dest_port": "BIGINT", "bytes_up": "BIGINT", "bytes_down": "BIGINT", "damaged": "BOOLEAN"}
EMPTY = [(c, _T.get(c, "VARCHAR")) for c in ("file_id", "line_no", "target", "other", "direction", "service", "start", "end", "duration", "cell_first", "cell_last", "bts_first", "lat", "lon",
                                              "imei", "imsi", "lrn_operator", "roaming", "public_ip", "public_port", "private_ip", "private_port", "dest_ip", "dest_port", "bytes_up",
                                              "bytes_down", "apn", "rat", "connection", "protocol", "raw", "damaged")]
OPERATORS = ("Airtel", "Jio", "Vodafone Idea", "BSNL")


@dataclass
class Scope:
    case_id: str
    files: list[str] | None = None  # file IDs; None = all imported files
    operator: str | None = None
    kind: str | None = None  # cdr, tower, ipdr
    layout: str | None = None
    date_from: str | None = None
    date_to: str | None = None
    night: bool = False
    day: bool = False
    night_start: int = NIGHT[0]
    night_end: int = NIGHT[1]
    direction: str | None = None
    service: str | None = None
    services: list[str] | None = None
    types: str | None = None
    alpha: bool = False
    has_imei: bool = False
    subject: str | None = None
    subjects_filter: list[str] | None = None
    number: str | None = None
    pair: tuple[str, str] | None = None
    talked_to_subject: bool = False
    outside_only: bool = False
    common_only: bool = False
    time_from: str | None = None
    time_to: str | None = None
    weekdays: list[int] | None = None
    around_at: str | None = None
    around_min: int | None = None
    tower: str | None = None
    towers_list: list[str] | None = None
    near_tower: str | None = None
    near_km: float | None = None
    map_bounds: tuple[float, float, float, float] | None = None
    roaming: str | None = None
    roaming_only: bool = False
    pos_unknown: bool = False
    dur_min: int | None = None
    dur_max: int | None = None
    missed_only: bool = False
    imei: str | None = None
    imeis: list[str] | None = None
    imsi: str | None = None
    imsis: list[str] | None = None
    after_handset_change: bool = False
    shared_handset: bool = False
    public_ip: str | None = None
    ip_port: int | None = None
    dest_ip: str | None = None
    dest_port: int | None = None
    bytes_min: int | None = None
    bytes_max: int | None = None
    sess_min: int | None = None
    sess_max: int | None = None
    dedup: bool = False
    damaged_only: bool = False
    patterns: list[str] | None = None
    text: str | None = None
    ast: dict[str, Any] | None = None
    picked: list[dict[str, Any]] = field(default_factory=list)

    @classmethod
    def of(cls, case_id: str, p: dict[str, Any]) -> Scope:
        files = _list_str(p.get("files"), drop_all=True)
        s = cls(case_id, files or None)
        for k in ("operator", "kind", "layout", "direction", "service", "types", "subject", "number", "tower", "imei", "imsi", "roaming", "near_tower", "public_ip", "dest_ip", "text"):
            v = p.get(k)
            if v not in (None, "", "all"):
                setattr(s, k, str(v).strip())
        s.date_from, s.date_to = _opt_str(p.get("from")), _opt_str(p.get("to"))
        tod = str(p.get("tod") or "").lower()
        s.night = tod == "night" or _truthy(p.get("night"))
        s.day = tod == "day" or _truthy(p.get("day"))
        s.alpha = _truthy(p.get("alpha"))
        s.has_imei = _truthy(p.get("has_imei"))
        s.night_start, s.night_end = int(p.get("night_start") or NIGHT[0]), int(p.get("night_end") or NIGHT[1])
        s.subjects_filter = _list_str(p.get("subjects"))
        pair_vals = _list_str(p.get("pair"))
        if pair_vals and len(pair_vals) >= 2:
            s.pair = (norm_number(pair_vals[0]), norm_number(pair_vals[1]))
        s.talked_to_subject = _truthy(p.get("talked_to_subject"))
        s.outside_only = _truthy(p.get("outside_only"))
        s.common_only = _truthy(p.get("common_only"))
        s.time_from = _hhmm(p.get("time_from"))
        s.time_to = _hhmm(p.get("time_to"), allow_24=True)
        if wdays := _list_str(p.get("weekdays")):
            days = []
            for x in wdays:
                dx = int(x)
                if dx < 1 or dx > 7:
                    raise ValueError("Weekday must be 1 to 7.")
                days.append(dx)
            s.weekdays = days
        if at := _opt_str(p.get("around_at")):
            s.around_at = _ts(at, False) if len(at) <= 10 else _ts_exact(at)
            s.around_min = max(1, min(1440, int(p.get("around_min") or 30)))
        s.towers_list = _list_str(p.get("towers"))
        if (nk := _opt_str(p.get("near_km"))) and s.near_tower:
            s.near_km = max(0.1, min(500.0, float(nk)))
        if mb := _list_str(p.get("map_bounds")):
            if len(mb) == 4:
                la1, lo1, la2, lo2 = (float(x) for x in mb)
                s.map_bounds = (min(la1, la2), min(lo1, lo2), max(la1, la2), max(lo1, lo2))
        s.roaming_only = _truthy(p.get("roaming_only"))
        s.pos_unknown = _truthy(p.get("pos_unknown"))
        if svcs := _list_str(p.get("services")):
            s.services = [x.upper() for x in svcs]
        s.dur_min = _opt_int(p.get("dur_min"), 0, 864000)
        s.dur_max = _opt_int(p.get("dur_max"), 0, 864000)
        s.missed_only = _truthy(p.get("missed_only"))
        s.imeis = _list_str(p.get("imeis"))
        s.imsis = _list_str(p.get("imsis"))
        s.after_handset_change = _truthy(p.get("after_handset_change"))
        s.shared_handset = _truthy(p.get("shared_handset"))
        s.ip_port = _opt_int(p.get("ip_port"), 0, 65535)
        s.dest_port = _opt_int(p.get("dest_port"), 0, 65535)
        s.bytes_min = _opt_int(p.get("bytes_min"), 0, 10**12)
        s.bytes_max = _opt_int(p.get("bytes_max"), 0, 10**12)
        s.sess_min = _opt_int(p.get("sess_min"), 0, 864000)
        s.sess_max = _opt_int(p.get("sess_max"), 0, 864000)
        s.dedup = _truthy(p.get("dedup"))
        s.damaged_only = _truthy(p.get("damaged_only"))
        s.patterns = _list_str(p.get("patterns"))
        raw_ast = p.get("ast")
        if raw_ast not in (None, ""):
            if isinstance(raw_ast, str):
                try:
                    raw_ast = json.loads(raw_ast)
                except ValueError as e:
                    raise ValueError("Invalid custom filter expression.") from e
            if not isinstance(raw_ast, dict):
                raise ValueError("Custom filter must be a JSON object.")
            filters.validate_and_compile(raw_ast)
            s.ast = raw_ast
        return s

    def chosen(self) -> list[dict[str, Any]]:
        if not self.picked:
            fs = store.imported(self.case_id, self.files)
            if self.operator:
                fs = [f for f in fs if f["operator"] == self.operator]
            if self.kind:
                fs = [f for f in fs if (f["kind"] == self.kind) or (self.kind == "cdr" and f["family"] == "cdr" and f["kind"] != "tower" and self.kind != "tower")]
            if self.layout:
                fs = [f for f in fs if f"{f['operator']}|{f['layout']}" == self.layout or f["layout"] == self.layout]
            self.picked = fs
        return self.picked

    def source(self) -> str:
        fs = self.chosen()
        base = src(fs)
        if not self.dedup or not fs:
            return base
        return (
            f"(SELECT * FROM {base} "
            "QUALIFY row_number() OVER (PARTITION BY "
            "coalesce(target, ''), coalesce(other, ''), start, coalesce(service, ''), coalesce(direction, ''), "
            "coalesce(duration, -1), coalesce(cell_first, ''), coalesce(cast(dest_ip as varchar), ''), "
            "coalesce(cast(public_ip as varchar), '') ORDER BY file_id, line_no) = 1)"
        )

    def used(self) -> list[dict[str, str]]:
        return [{"id": f["id"], "name": f["name"], "operator": f["operator"], "layout": f["layout"]} for f in self.chosen()]

    def where(self, alias: str = "") -> tuple[str, list[Any]]:
        a = alias + "." if alias else ""
        w: list[str] = ["TRUE"]
        args: list[Any] = []
        if self.date_from:
            w.append(f"{a}start >= ?::TIMESTAMP")
            args.append(_ts(self.date_from, False))
        if self.date_to:
            w.append(f"{a}start <= ?::TIMESTAMP")
            args.append(_ts(self.date_to, True))
        if self.night:
            w.append(f"(hour({a}start) >= ? OR hour({a}start) < ?)")
            args += [self.night_start, self.night_end]
        elif self.day:
            w.append(f"(hour({a}start) >= ? AND hour({a}start) < ?)")
            args += [self.night_end, self.night_start]
        if self.time_from or self.time_to:
            m1 = _hhmm_mins(self.time_from or "00:00")
            m2 = _hhmm_mins(self.time_to or "24:00")
            hm = f"(hour({a}start) * 60 + minute({a}start))"
            if self.time_from and self.time_to:
                if m1 < m2:
                    w.append(f"({a}start IS NOT NULL AND {hm} >= ? AND {hm} < ?)")
                    args += [m1, m2]
                elif m1 > m2:
                    w.append(f"({a}start IS NOT NULL AND ({hm} >= ? OR {hm} < ?))")
                    args += [m1, m2]
                else:
                    w.append(f"({a}start IS NOT NULL AND {hm} = ?)")
                    args.append(m1)
            elif self.time_from:
                w.append(f"({a}start IS NOT NULL AND {hm} >= ?)")
                args.append(m1)
            else:
                w.append(f"({a}start IS NOT NULL AND {hm} < ?)")
                args.append(m2)
        if self.weekdays:
            marks = ", ".join("?" for _ in self.weekdays)
            w.append(f"({a}start IS NOT NULL AND isodow({a}start) IN ({marks}))")
            args.extend(self.weekdays)
        if self.around_at and self.around_min:
            w.append(f"({a}start IS NOT NULL AND abs(epoch({a}start) - epoch(?::TIMESTAMP)) <= ?)")
            args += [self.around_at, self.around_min * 60]
        if self.direction:
            w.append(f"{a}direction = ?")
            args.append(self.direction.upper())
        if self.service:
            w.append(f"{a}service = ?")
            args.append(self.service.upper())
        if self.services:
            marks = ", ".join("?" for _ in self.services)
            w.append(f"{a}service IN ({marks})")
            args.extend(self.services)
        if self.types:
            parts = [t.strip().upper() for t in self.types.split(",") if t.strip()]
            tc: list[str] = []
            for pt in parts:
                if pt == "MO":
                    tc.append(f"({a}service = 'VOICE' AND {a}direction = 'OUT')")
                elif pt == "MT":
                    tc.append(f"({a}service = 'VOICE' AND {a}direction = 'IN')")
                elif pt == "SMS-O":
                    tc.append(f"({a}service = 'SMS' AND {a}direction = 'OUT')")
                elif pt == "SMS-T":
                    tc.append(f"({a}service = 'SMS' AND {a}direction = 'IN')")
                elif pt in ("VOICE", "SMS", "DATA", "VIDEO"):
                    tc.append(f"({a}service = '{pt}')")
            if tc:
                w.append("(" + " OR ".join(tc) + ")")
        for v, cols in ((self.subject, ("target", "other", "imei")), (self.number, ("target", "other"))):
            if v:
                n = norm_number(v)
                has_ipdr = any(f.get("family") == IPDR for f in self.chosen())
                if has_ipdr and (re.fullmatch(r"\d{1,3}(\.\d{1,3}){3}", n) or (":" in n and re.fullmatch(r"[0-9a-fA-F:]+", n))):
                    w.append("(" + " OR ".join(f"{a}{c} = ?" for c in cols) + f" OR cast({a}dest_ip as varchar) = ? OR cast({a}public_ip as varchar) = ?)")
                    args += [n] * (len(cols) + 2)
                else:
                    w.append("(" + " OR ".join(f"{a}{c} = ?" for c in cols) + ")")
                    args += [n] * len(cols)
        if self.subjects_filter:
            ns = [norm_number(x) for x in self.subjects_filter if x]
            if ns:
                marks = ", ".join("?" for _ in ns)
                w.append(f"({a}target IN ({marks}) OR {a}other IN ({marks}))")
                args += [*ns, *ns]
        if self.pair:
            n1, n2 = self.pair
            w.append(f"(({a}target = ? AND {a}other = ?) OR ({a}target = ? AND {a}other = ?))")
            args += [n1, n2, n2, n1]
        known_subs = sorted({x["value"] for x in store.subjects(self.case_id) if x["kind"] == "number"})
        if self.talked_to_subject:
            if known_subs:
                marks = ", ".join("?" for _ in known_subs)
                w.append(f"({a}target IN ({marks}) OR {a}other IN ({marks}))")
                args += [*known_subs, *known_subs]
            else:
                w.append("FALSE")
        if self.outside_only:
            if known_subs:
                marks = ", ".join("?" for _ in known_subs)
                w.append(f"({a}other IS NOT NULL AND length(trim({a}other)) > 0 AND {a}other NOT IN ({marks}))")
                args.extend(known_subs)
            else:
                w.append(f"({a}other IS NOT NULL AND length(trim({a}other)) > 0)")
        if self.common_only:
            flags = _case_flags(self.case_id, store.dataset_version(self.case_id))
            cnums = sorted(flags["common"])
            if cnums:
                marks = ", ".join("?" for _ in cnums)
                w.append(f"{a}other IN ({marks})")
                args.extend(cnums)
            else:
                w.append("FALSE")
        if self.tower:
            tu = self.tower.upper()
            matched_keys = _matching_tower_keys(self.tower)
            if matched_keys:
                marks = ", ".join("?" for _ in matched_keys)
                k1 = towers.KEY.format(c=f"{a}cell_first")
                k2 = towers.KEY.format(c=f"{a}cell_last")
                w.append(
                    f"(contains(upper(coalesce({a}cell_first, '')), ?) OR contains(upper(coalesce({a}cell_last, '')), ?) "
                    f"OR contains(lower(coalesce({a}bts_first, '')), ?) OR {k1} IN ({marks}) OR {k2} IN ({marks}))"
                )
                args += [tu, tu, self.tower.lower(), *matched_keys, *matched_keys]
            else:
                w.append(f"(contains(upper(coalesce({a}cell_first, '')), ?) OR contains(upper(coalesce({a}cell_last, '')), ?) OR contains(lower(coalesce({a}bts_first, '')), ?))")
                args += [tu, tu, self.tower.lower()]
        if self.towers_list:
            tkeys = [re.sub(r"[^0-9A-Za-z]", "", x).upper() for x in self.towers_list if x]
            tkeys = [x for x in tkeys if x]
            if tkeys:
                marks = ", ".join("?" for _ in tkeys)
                k1 = towers.KEY.format(c=f"{a}cell_first")
                k2 = towers.KEY.format(c=f"{a}cell_last")
                w.append(f"({k1} IN ({marks}) OR {k2} IN ({marks}))")
                args += [*tkeys, *tkeys]
        if self.near_tower and self.near_km is not None:
            near_keys, lat0, lon0 = _towers_within_km(self.near_tower, self.near_km, self.chosen())
            conds: list[str] = []
            if near_keys:
                marks = ", ".join("?" for _ in near_keys)
                k1 = towers.KEY.format(c=f"{a}cell_first")
                conds.append(f"{k1} IN ({marks})")
                args.extend(near_keys)
            if lat0 is not None and lon0 is not None:
                conds.append(
                    f"({a}lat IS NOT NULL AND {a}lon IS NOT NULL AND "
                    f"2 * 6371 * asin(sqrt(least(1.0, power(sin(radians(({a}lat - ?) / 2)), 2) + "
                    f"cos(radians(?)) * cos(radians({a}lat)) * power(sin(radians(({a}lon - ?) / 2)), 2)))) <= ?)"
                )
                args += [lat0, lat0, lon0, self.near_km]
            w.append("(" + " OR ".join(conds) + ")" if conds else "FALSE")
        if self.map_bounds:
            la1, lo1, la2, lo2 = self.map_bounds
            bkeys = _towers_in_bounds(la1, lo1, la2, lo2)
            conds = [f"({a}lat BETWEEN ? AND ? AND {a}lon BETWEEN ? AND ?)"]
            args += [la1, la2, lo1, lo2]
            if bkeys:
                marks = ", ".join("?" for _ in bkeys)
                conds.append(f"{towers.KEY.format(c=f'{a}cell_first')} IN ({marks})")
                args.extend(bkeys)
            w.append("(" + " OR ".join(conds) + ")")
        if self.roaming:
            w.append(f"lower(trim(coalesce({a}roaming, ''))) = ?")
            args.append(self.roaming.lower())
        if self.roaming_only:
            w.append(f"({a}roaming IS NOT NULL AND length(trim({a}roaming)) > 0)")
        if self.pos_unknown:
            if towers.parquet().is_file():
                k1 = towers.KEY.format(c=f"{a}cell_first")
                w.append(f"({a}cell_first IS NULL OR length(trim({a}cell_first)) = 0 OR {k1} NOT IN (SELECT cell_key FROM '{towers.parquet()}'))")
            else:
                w.append(f"({a}lat IS NULL OR {a}lon IS NULL)")
        if self.dur_min is not None:
            w.append(f"coalesce({a}duration, 0) >= ?")
            args.append(self.dur_min)
        if self.dur_max is not None:
            w.append(f"coalesce({a}duration, 0) <= ?")
            args.append(self.dur_max)
        if self.missed_only:
            w.append(f"coalesce({a}duration, 0) = 0")
        if self.alpha:
            w.append(f"({a}other IS NOT NULL AND length(trim({a}other)) > 0 AND NOT regexp_matches({a}other, '^[6-9]\\d{{9}}$'))")
        if self.has_imei:
            w.append(f"({a}imei IS NOT NULL AND length(trim({a}imei)) >= 14)")
        if self.imei:
            w.append(f"left({a}imei, 14) = ?")
            args.append(re.sub(r"\D", "", self.imei)[:14])
        if self.imeis:
            ims = [re.sub(r"\D", "", x)[:14] for x in self.imeis if re.sub(r"\D", "", x)]
            if ims:
                marks = ", ".join("?" for _ in ims)
                w.append(f"left({a}imei, 14) IN ({marks})")
                args.extend(ims)
        if self.imsi:
            w.append(f"{a}imsi = ?")
            args.append(re.sub(r"\D", "", self.imsi))
        if self.imsis:
            isims = [re.sub(r"\D", "", x) for x in self.imsis if re.sub(r"\D", "", x)]
            if isims:
                marks = ", ".join("?" for _ in isims)
                w.append(f"{a}imsi IN ({marks})")
                args.extend(isims)
        if self.after_handset_change:
            flags = _case_flags(self.case_id, store.dataset_version(self.case_id))
            chg = flags["handset_change_from"]
            if chg:
                parts_hc = [f"({a}target = ? AND {a}start >= ?::TIMESTAMP)" for _ in chg]
                w.append("(" + " OR ".join(parts_hc) + ")")
                for tgt, ts in chg.items():
                    args += [tgt, ts]
            else:
                w.append("FALSE")
        if self.shared_handset:
            flags = _case_flags(self.case_id, store.dataset_version(self.case_id))
            sh = sorted(flags["shared_handsets"])
            if sh:
                marks = ", ".join("?" for _ in sh)
                w.append(f"left({a}imei, 14) IN ({marks})")
                args.extend(sh)
            else:
                w.append("FALSE")
        if self.public_ip:
            w.append(f"contains(cast({a}public_ip as varchar), ?)")
            args.append(self.public_ip)
        if self.dest_ip:
            w.append(f"contains(cast({a}dest_ip as varchar), ?)")
            args.append(self.dest_ip)
        if self.ip_port is not None:
            w.append(f"({a}public_port = ? OR {a}private_port = ? OR {a}dest_port = ?)")
            args += [self.ip_port, self.ip_port, self.ip_port]
        if self.dest_port is not None:
            w.append(f"{a}dest_port = ?")
            args.append(self.dest_port)
        if self.bytes_min is not None:
            w.append(f"(coalesce({a}bytes_up, 0) + coalesce({a}bytes_down, 0)) >= ?")
            args.append(self.bytes_min)
        if self.bytes_max is not None:
            w.append(f"(coalesce({a}bytes_up, 0) + coalesce({a}bytes_down, 0)) <= ?")
            args.append(self.bytes_max)
        sess_expr = f"coalesce({a}duration, CASE WHEN {a}end IS NOT NULL AND {a}start IS NOT NULL THEN greatest(0, epoch({a}end)::BIGINT - epoch({a}start)::BIGINT) ELSE 0 END)"
        if self.sess_min is not None:
            w.append(f"({sess_expr} >= ? AND ({a}end IS NOT NULL OR {a}service = 'DATA'))")
            args.append(self.sess_min)
        if self.sess_max is not None:
            w.append(f"({sess_expr} <= ? AND ({a}end IS NOT NULL OR {a}service = 'DATA'))")
            args.append(self.sess_max)
        if self.damaged_only:
            w.append(f"(coalesce({a}damaged, FALSE) = TRUE OR {a}start IS NULL OR {a}target IS NULL OR length(trim({a}target)) = 0)")
        if self.patterns:
            pconds: list[str] = []
            flags = _case_flags(self.case_id, store.dataset_version(self.case_id))
            all_src = src(store.imported(self.case_id))
            for pat in self.patterns:
                if pat == "night":
                    pconds.append(f"({a}start IS NOT NULL AND (hour({a}start) >= {self.night_start} OR hour({a}start) < {self.night_end}))")
                elif pat == "burst":
                    cites = sorted(flags["burst"])
                    if cites:
                        marks = ", ".join("?" for _ in cites)
                        pconds.append(f"(({a}file_id || '|' || cast({a}line_no as varchar)) IN ({marks}))")
                        args.extend(f"{fid}|{ln}" for fid, ln in cites)
                elif pat == "first_last":
                    pconds.append(
                        f"(({a}file_id || '|' || cast({a}line_no as varchar)) IN ("
                        f"SELECT file_id || '|' || cast(line_no as varchar) FROM {all_src} "
                        f"WHERE target IS NOT NULL AND other IS NOT NULL AND start IS NOT NULL "
                        f"QUALIFY row_number() OVER (PARTITION BY target, other ORDER BY start ASC, file_id, line_no) = 1 "
                        f"OR row_number() OVER (PARTITION BY target, other ORDER BY start DESC, file_id, line_no) = 1))"
                    )
                elif pat == "seen_once":
                    pconds.append(
                        f"({a}other IS NOT NULL AND {a}other IN ("
                        f"SELECT other FROM {all_src} WHERE other IS NOT NULL AND length(trim(other)) > 0 GROUP BY 1 HAVING count(*) = 1))"
                    )
                elif pat == "silent_gap":
                    pconds.append(
                        f"(({a}file_id || '|' || cast({a}line_no as varchar)) IN ("
                        f"SELECT file_id || '|' || cast(line_no as varchar) FROM ("
                        f"SELECT file_id, line_no, "
                        f"epoch(start) - epoch(lag(start) OVER (PARTITION BY target ORDER BY start, file_id, line_no)) AS g_prev, "
                        f"epoch(lead(start) OVER (PARTITION BY target ORDER BY start, file_id, line_no)) - epoch(start) AS g_next "
                        f"FROM {all_src} WHERE target IS NOT NULL AND start IS NOT NULL) "
                        f"WHERE coalesce(g_prev, 0) >= 86400 OR coalesce(g_next, 0) >= 86400))"
                    )
            w.append("(" + " OR ".join(pconds) + ")" if pconds else "FALSE")
        if self.text:
            w.append(f"contains(lower({a}raw), ?)")
            args.append(self.text.lower())
        if self.ast:
            ast_sql, ast_args = filters.validate_and_compile(self.ast, alias)
            w.append(ast_sql)
            args.extend(ast_args)
        return " AND ".join(w), args


def norm_number(v: str) -> str:
    s = re.sub(r"[\s+-]", "", v.strip())
    if re.fullmatch(r"91[6-9]\d{9}", s):
        return s[2:]
    if re.fullmatch(r"0[6-9]\d{9}", s):
        return s[1:]
    return s


def _opt_str(v: Any) -> str | None:
    if v in (None, "", "all"):
        return None
    s = str(v).strip()
    return s or None


def _truthy(v: Any) -> bool:
    if isinstance(v, bool):
        return v
    return str(v or "").strip().lower() in ("1", "true", "yes", "on")


def _opt_int(v: Any, lo: int, hi: int) -> int | None:
    if v in (None, ""):
        return None
    n = int(v)
    return max(lo, min(hi, n))


def _list_str(v: Any, drop_all: bool = False) -> list[str] | None:
    if v in (None, ""):
        return None
    items = list(v) if isinstance(v, list | tuple | set) else str(v).split(",")
    out = [str(x).strip() for x in items if str(x).strip() and (not drop_all or str(x).strip() != "all")]
    return out or None


def _hhmm(v: Any, allow_24: bool = False) -> str | None:
    s = _opt_str(v)
    if not s:
        return None
    m = re.fullmatch(r"([01]?\d|2[0-4]):([0-5]\d)", s)
    if not m:
        raise ValueError(f"Invalid time '{s}', expected HH:MM.")
    h, mm = int(m[1]), int(m[2])
    if (h == 24 and (not allow_24 or mm != 0)) or h > 24:
        raise ValueError(f"Invalid time '{s}'.")
    return f"{h:02d}:{mm:02d}"


def _hhmm_mins(hhmm: str) -> int:
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def _ts_exact(v: str) -> str:
    v = v.strip().replace("T", " ")
    m = re.fullmatch(r"(\d{2})-(\d{2})-(\d{4})[ T](.+)", v)
    if m:
        v = f"{m[3]}-{m[2]}-{m[1]} {m[4]}"
    datetime.fromisoformat(v)
    return v


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


@lru_cache(maxsize=256)
def _matching_tower_keys_cached(q_low: str, tp_str: str, mtime_ns: int) -> tuple[str, ...]:
    del mtime_ns
    con = duckdb.connect()
    try:
        rows = con.execute(
            f"SELECT DISTINCT cell_key FROM '{tp_str}' WHERE lower(coalesce(address, '')) LIKE ? OR cell_key LIKE ? LIMIT 500",
            [f"%{q_low}%", f"%{re.sub(r'[^0-9a-zA-Z]', '', q_low).upper()}%"],
        ).fetchall()
        return tuple(str(r[0]) for r in rows if r[0])
    finally:
        con.close()


def _matching_tower_keys(q: str) -> list[str]:
    tp = towers.parquet()
    if not tp.is_file() or not q.strip():
        return []
    return list(_matching_tower_keys_cached(q.strip().lower(), str(tp), tp.stat().st_mtime_ns))


def _towers_within_km(tower_q: str, km: float, fs: list[dict[str, Any]]) -> tuple[list[str], float | None, float | None]:
    tp = towers.parquet()
    lat0: float | None = None
    lon0: float | None = None
    all_towers: list[tuple[str, float, float]] = []
    if tp.is_file():
        con = duckdb.connect()
        try:
            all_rows = con.execute(f"SELECT cell_key, lat, lon, address FROM '{tp}' WHERE lat IS NOT NULL AND lon IS NOT NULL").fetchall()
        finally:
            con.close()
        key_q = re.sub(r"[^0-9A-Za-z]", "", tower_q).upper()
        low_q = tower_q.strip().lower()
        for ck, la, lo, addr in all_rows:
            all_towers.append((str(ck), float(la), float(lo)))
            if lat0 is None and (str(ck) == key_q or (addr and low_q in str(addr).lower())):
                lat0, lon0 = float(la), float(lo)
    if (lat0 is None or lon0 is None) and fs:
        con = connect()
        try:
            key_q = re.sub(r"[^0-9A-Za-z]", "", tower_q).upper()
            r = con.execute(
                f"SELECT lat, lon FROM {src(fs)} WHERE lat IS NOT NULL AND lon IS NOT NULL AND ({towers.KEY.format(c='cell_first')} = ? OR contains(lower(coalesce(bts_first, '')), ?)) LIMIT 1",
                [key_q, tower_q.strip().lower()],
            ).fetchone()
            if r:
                lat0, lon0 = float(r[0]), float(r[1])
        finally:
            con.close()
    if lat0 is None or lon0 is None:
        return [], None, None
    keys = [ck for ck, la, lo in all_towers if _haversine_km(lat0, lon0, la, lo) <= km]
    return keys, lat0, lon0


def _towers_in_bounds(la1: float, lo1: float, la2: float, lo2: float) -> list[str]:
    tp = towers.parquet()
    if not tp.is_file():
        return []
    con = duckdb.connect()
    try:
        rows = con.execute(
            f"SELECT DISTINCT cell_key FROM '{tp}' WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?",
            [la1, la2, lo1, lo2],
        ).fetchall()
        return [str(r[0]) for r in rows if r[0]]
    finally:
        con.close()


def _ts(v: str, end: bool) -> str:
    v = v.strip().replace("T", " ")
    m = re.fullmatch(r"(\d{2})-(\d{2})-(\d{4})(.*)", v)  # DD-MM-YYYY from the page
    if m:
        v = f"{m[3]}-{m[2]}-{m[1]}{m[4]}"
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
        v += " 23:59:59" if end else " 00:00:00"
    datetime.fromisoformat(v)  # raises on a bad date
    return v


def connect() -> duckdb.DuckDBPyConnection:
    con = duckdb.connect()
    con.execute(MACROS)
    return con


def src(files: list[dict[str, Any]]) -> str:
    if not files:
        return "(SELECT * FROM (SELECT " + ", ".join(f"NULL::{t} \"{c}\"" for c, t in EMPTY) + ") WHERE FALSE)"
    paths = ", ".join("'" + f["parquet"].replace("'", "''") + "'" for f in files)
    return f"read_parquet([{paths}], union_by_name=true)"


def _names(files: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    return {f["id"]: f for f in files}


# Records ----------------------------------------------------------------------------------------------------------

def layouts_in(case_id: str, files: list[dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    fs = files if files is not None else store.imported(case_id)
    out: dict[str, dict[str, Any]] = {}
    for f in fs:
        k = f"{f['operator']}|{f['layout']}"
        o = out.setdefault(k, {"key": k, "operator": f["operator"], "layout": f["layout"], "label": f["label"], "columns": len(f["header"] or []), "files": 0})
        o["files"] += 1
    return list(out.values())


def _pick_subjects(targets: list[str] | None, known_set: set[str]) -> tuple[list[str], int]:
    """Return case subjects present in `targets` first, falling back to up to 6 targets, plus total distinct targets."""
    vals = [x for x in (targets or []) if x]
    known = [x for x in vals if x in known_set]
    if known:
        return known[:8], len(vals)
    return vals[:6], len(vals)


_PHONE_RE = re.compile(r"^(?:\+?91)?\d{10,12}$")
_SORT_SQL: dict[str, str] = {
    "file": "r.file_id, r.line_no",
    "-file": "r.file_id DESC, r.line_no DESC",
    "line": "r.file_id, r.line_no",
    "-line": "r.file_id DESC, r.line_no DESC",
    "start": "r.start NULLS LAST, r.file_id, r.line_no",
    "-start": "r.start DESC NULLS LAST, r.file_id, r.line_no",
    "date": "r.start::DATE NULLS LAST, r.start NULLS LAST, r.file_id, r.line_no",
    "-date": "r.start::DATE DESC NULLS LAST, r.start DESC NULLS LAST, r.file_id, r.line_no",
    "time": "CAST(r.start AS TIME) NULLS LAST, r.start NULLS LAST, r.file_id, r.line_no",
    "-time": "CAST(r.start AS TIME) DESC NULLS LAST, r.start DESC NULLS LAST, r.file_id, r.line_no",
    "day": "isodow(r.start) NULLS LAST, r.start NULLS LAST, r.file_id, r.line_no",
    "-day": "isodow(r.start) DESC NULLS LAST, r.start DESC NULLS LAST, r.file_id, r.line_no",
    "target": "r.target NULLS LAST, r.start, r.file_id, r.line_no",
    "-target": "r.target DESC NULLS LAST, r.start DESC, r.file_id, r.line_no",
    "direction": "r.direction NULLS LAST, r.start, r.file_id, r.line_no",
    "-direction": "r.direction DESC NULLS LAST, r.start DESC, r.file_id, r.line_no",
    "other": "r.other NULLS LAST, r.start, r.file_id, r.line_no",
    "-other": "r.other DESC NULLS LAST, r.start DESC, r.file_id, r.line_no",
    "service": "r.service NULLS LAST, r.start, r.file_id, r.line_no",
    "-service": "r.service DESC NULLS LAST, r.start DESC, r.file_id, r.line_no",
    "duration": "coalesce(r.duration, -1), r.start, r.file_id, r.line_no",
    "-duration": "coalesce(r.duration, -1) DESC, r.start DESC, r.file_id, r.line_no",
    "cell_first": "coalesce(t1.address, r.cell_first, ''), r.start, r.file_id, r.line_no",
    "-cell_first": "coalesce(t1.address, r.cell_first, '') DESC, r.start DESC, r.file_id, r.line_no",
    "cell_last": "coalesce(t2.address, r.cell_last, ''), r.start, r.file_id, r.line_no",
    "-cell_last": "coalesce(t2.address, r.cell_last, '') DESC, r.start DESC, r.file_id, r.line_no",
    "imei": "r.imei NULLS LAST, r.start, r.file_id, r.line_no",
    "-imei": "r.imei DESC NULLS LAST, r.start DESC, r.file_id, r.line_no",
    "imsi": "r.imsi NULLS LAST, r.start, r.file_id, r.line_no",
    "-imsi": "r.imsi DESC NULLS LAST, r.start DESC, r.file_id, r.line_no",
    "roaming": "r.roaming NULLS LAST, r.start, r.file_id, r.line_no",
    "-roaming": "r.roaming DESC NULLS LAST, r.start DESC, r.file_id, r.line_no",
    "operator": "fn.operator NULLS LAST, r.file_id, r.line_no",
    "-operator": "fn.operator DESC NULLS LAST, r.file_id, r.line_no",
    "public_ip": "r.public_ip NULLS LAST, r.start, r.file_id, r.line_no",
    "-public_ip": "r.public_ip DESC NULLS LAST, r.start DESC, r.file_id, r.line_no",
    "private_ip": "r.private_ip NULLS LAST, r.start, r.file_id, r.line_no",
    "-private_ip": "r.private_ip DESC NULLS LAST, r.start DESC, r.file_id, r.line_no",
    "dest_ip": "r.dest_ip NULLS LAST, r.start, r.file_id, r.line_no",
    "-dest_ip": "r.dest_ip DESC NULLS LAST, r.start DESC, r.file_id, r.line_no",
    "bytes_up": "coalesce(r.bytes_up, -1), r.start, r.file_id, r.line_no",
    "-bytes_up": "coalesce(r.bytes_up, -1) DESC, r.start DESC, r.file_id, r.line_no",
    "bytes_down": "coalesce(r.bytes_down, -1), r.start, r.file_id, r.line_no",
    "-bytes_down": "coalesce(r.bytes_down, -1) DESC, r.start DESC, r.file_id, r.line_no",
    "session_len": "coalesce(r.duration, CASE WHEN r.end IS NOT NULL AND r.start IS NOT NULL THEN epoch(r.end)::BIGINT - epoch(r.start)::BIGINT ELSE -1 END), r.start, r.file_id, r.line_no",
    "-session_len": "coalesce(r.duration, CASE WHEN r.end IS NOT NULL AND r.start IS NOT NULL THEN epoch(r.end)::BIGINT - epoch(r.start)::BIGINT ELSE -1 END) DESC, r.start DESC, r.file_id, r.line_no",
}


def _is_phone(v: str | None) -> bool:
    return bool(v and _PHONE_RE.match(re.sub(r"[\s-]", "", v)))


@lru_cache(maxsize=64)
def _case_flags(case_id: str, ver: str) -> dict[str, Any]:
    """Precompute row-level investigative flags (common numbers, new handset/SIM transitions, bursts, co-location, shared handsets) for a case version."""
    del ver
    fs = store.imported(case_id)
    if not fs:
        return {
            "common": frozenset(),
            "new_handset": frozenset(),
            "new_sim": frozenset(),
            "burst": frozenset(),
            "coloc": frozenset(),
            "shared_handsets": frozenset(),
            "handset_change_from": {},
        }
    known = sorted({x["value"] for x in store.subjects(case_id) if x["kind"] == "number"})
    con = connect()
    try:
        table_src = src(fs)
        common: set[str] = set()
        coloc: set[tuple[str, int]] = set()
        if len(known) >= 2:
            marks = ", ".join("?" for _ in known)
            crows = con.execute(
                f"SELECT other FROM {table_src} WHERE target IN ({marks}) AND other IS NOT NULL AND length(trim(other)) > 0 GROUP BY 1 HAVING count(DISTINCT target) >= 2",
                known,
            ).fetchall()
            common = {str(r[0]) for r in crows if str(r[0]) not in known}
            w = 15 * 60
            con.execute(
                f"CREATE TEMP TABLE _cf_pts AS SELECT target, cell_first AS cell, start, epoch(start) AS t, floor(epoch(start) / {w})::BIGINT AS bk, file_id, line_no "
                f"FROM {table_src} WHERE target IN ({marks}) AND cell_first IS NOT NULL AND start IS NOT NULL",
                known,
            )
            cl_rows = con.execute(
                "SELECT DISTINCT a.file_id, a.line_no FROM "
                "(SELECT p.*, p.bk + d.d AS jb FROM _cf_pts p, (VALUES (-1), (0), (1)) d(d)) a "
                f"JOIN _cf_pts b ON a.cell = b.cell AND b.bk = a.jb AND a.target != b.target AND abs(b.t - a.t) <= {w}",
            ).fetchall()
            coloc = {(str(r[0]), int(r[1])) for r in cl_rows}
        else:
            crows = con.execute(
                f"SELECT other FROM {table_src} WHERE target IS NOT NULL AND other IS NOT NULL AND length(trim(other)) > 0 GROUP BY 1 HAVING count(DISTINCT target) >= 2",
            ).fetchall()
            common = {str(r[0]) for r in crows}

        hs_rows = con.execute(
            f"""SELECT file_id, line_no, target, start FROM (
                  SELECT file_id, line_no, target, start, left(imei, 14) AS im,
                         lag(left(imei, 14)) OVER (PARTITION BY target ORDER BY start, file_id, line_no) AS prev_im
                  FROM {table_src}
                  WHERE target IS NOT NULL AND start IS NOT NULL AND imei IS NOT NULL AND length(trim(imei)) >= 14
                ) WHERE prev_im IS NOT NULL AND prev_im != im
                ORDER BY start""",
        ).fetchall()
        new_handset = {(str(r[0]), int(r[1])) for r in hs_rows}
        handset_change_from: dict[str, str] = {}
        for r in hs_rows:
            tgt = str(r[2])
            if tgt not in handset_change_from and r[3] is not None:
                handset_change_from[tgt] = _j(r[3])

        sh_rows = con.execute(
            f"""SELECT left(imei, 14) FROM {table_src}
                WHERE imei IS NOT NULL AND length(trim(imei)) >= 14 AND target IS NOT NULL AND length(trim(target)) > 0
                GROUP BY 1 HAVING count(DISTINCT target) >= 2""",
        ).fetchall()
        shared_handsets = frozenset(str(r[0]) for r in sh_rows if r[0])

        sim_rows = con.execute(
            f"""SELECT DISTINCT file_id, line_no FROM (
                  SELECT file_id, line_no, imsi,
                         lag(imsi) OVER (PARTITION BY target ORDER BY start, file_id, line_no) AS prev_t_imsi,
                         lag(imsi) OVER (PARTITION BY left(imei, 14) ORDER BY start, file_id, line_no) AS prev_d_imsi
                  FROM {table_src}
                  WHERE start IS NOT NULL AND imsi IS NOT NULL AND length(trim(imsi)) > 0
                ) WHERE (prev_t_imsi IS NOT NULL AND prev_t_imsi != imsi)
                     OR (prev_d_imsi IS NOT NULL AND prev_d_imsi != imsi)""",
        ).fetchall()
        new_sim = {(str(r[0]), int(r[1])) for r in sim_rows}

        burst_rows = con.execute(
            f"""SELECT file_id, line_no FROM (
                  SELECT file_id, line_no,
                         count(*) OVER (PARTITION BY target ORDER BY start RANGE BETWEEN INTERVAL 30 MINUTE PRECEDING AND CURRENT ROW) AS nb,
                         count(*) OVER (PARTITION BY target ORDER BY start RANGE BETWEEN CURRENT ROW AND INTERVAL 30 MINUTE FOLLOWING) AS nf
                  FROM {table_src}
                  WHERE target IS NOT NULL AND start IS NOT NULL AND service IN ('VOICE', 'VIDEO') AND direction = 'OUT'
                ) WHERE nb >= 8 OR nf >= 8
                UNION
                SELECT file_id, line_no FROM (
                  SELECT file_id, line_no,
                         count(*) OVER (PARTITION BY target, other, start::DATE) AS sc
                  FROM {table_src}
                  WHERE target IS NOT NULL AND other IS NOT NULL AND start IS NOT NULL AND service = 'VOICE' AND duration < 10
                ) WHERE sc >= 5""",
        ).fetchall()
        burst = {(str(r[0]), int(r[1])) for r in burst_rows}
        return {
            "common": frozenset(common),
            "new_handset": frozenset(new_handset),
            "new_sim": frozenset(new_sim),
            "burst": frozenset(burst),
            "coloc": frozenset(coloc),
            "shared_handsets": shared_handsets,
            "handset_change_from": handset_change_from,
        }
    finally:
        con.close()


def records(s: Scope, view: str = "normalised", offset: int = 0, limit: int = 100, sort: str = "file") -> dict[str, Any]:
    fs = s.chosen()
    tsrc = s.source()
    limit = max(1, min(int(limit), 500))
    offset = max(0, int(offset))
    lays = layouts_in(s.case_id, fs)
    names = _names(fs)
    known_set = {x["value"] for x in store.subjects(s.case_id) if x["kind"] == "number"}
    flags = _case_flags(s.case_id, store.dataset_version(s.case_id)) if fs else _case_flags(s.case_id, "empty")
    con = connect()
    try:
        w, args = s.where()
        wr, rargs = s.where("r")
        if known_set:
            k_marks = ", ".join("?" for _ in known_set)
            k_list = sorted(known_set)
            subj_sql = f"count(DISTINCT target) FILTER (WHERE target IN ({k_marks}))"
            subj_args = [*k_list]
        else:
            subj_sql = "count(DISTINCT target) FILTER (WHERE target IS NOT NULL AND length(trim(target)) > 0)"
            subj_args = []
        sum_row = con.execute(
            f"""SELECT count(*),
                       {subj_sql},
                       count(DISTINCT coalesce(nullif(trim(other), ''), nullif(trim(cast(dest_ip as varchar)), '')))
                         FILTER (WHERE (other IS NOT NULL AND length(trim(other)) > 0) OR dest_ip IS NOT NULL),
                       min(start), max(start),
                       coalesce(sum(duration) FILTER (WHERE service IN ('VOICE', 'VIDEO')), 0),
                       count(*) FILTER (WHERE start IS NOT NULL AND (hour(start) >= {s.night_start} OR hour(start) < {s.night_end}))
                FROM {tsrc} WHERE {w}""",
            [*subj_args, *args],
        ).fetchone()
        total = int(sum_row[0]) if sum_row else 0
        night_count = int(sum_row[6]) if sum_row else 0
        if known_set:
            k_marks = ", ".join("?" for _ in known_set)
            k_list = sorted(known_set)
            sub_vals_rows = con.execute(
                f"SELECT target, count(*) c FROM {tsrc} WHERE {w} AND target IN ({k_marks}) GROUP BY 1 ORDER BY c DESC LIMIT 12",
                [*args, *k_list],
            ).fetchall()
        else:
            sub_vals_rows = con.execute(
                f"SELECT target, count(*) c FROM {tsrc} WHERE {w} AND target IS NOT NULL AND length(trim(target)) > 0 GROUP BY 1 ORDER BY c DESC LIMIT 12",
                args,
            ).fetchall()
        summary = {
            "records": total,
            "subjects": int(sum_row[1]) if sum_row else 0,
            "subject_values": [str(r[0]) for r in sub_vals_rows],
            "distinct_others": int(sum_row[2]) if sum_row else 0,
            "first": _j(sum_row[3]) if sum_row else None,
            "last": _j(sum_row[4]) if sum_row else None,
            "talk_seconds": int(sum_row[5]) if sum_row else 0,
            "night_count": night_count,
            "night_share": round(100.0 * night_count / total, 1) if total else 0.0,
        }
        single_file: dict[str, Any] | None = None
        if len(fs) == 1 and s.files and len(s.files) == 1:
            f0 = fs[0]
            q0 = f0.get("quality") or {}
            single_file = {
                "id": f0["id"],
                "name": f0["name"],
                "operator": f0.get("operator"),
                "kind": f0.get("kind"),
                "family": f0.get("family"),
                "rows": int(q0.get("rows") or total),
                "from": _j(q0.get("from")) or summary["first"],
                "to": _j(q0.get("to")) or summary["last"],
                "quality": q0,
                "sha256": f0.get("sha256"),
            }
        fams = {f["family"] for f in fs}
        kinds = {f.get("kind") for f in fs}
        scope_kind = "ipdr" if fams == {IPDR} else "tower" if kinds == {"tower"} else "cdr" if kinds <= {"cdr"} else "mixed"

        if view == "contacts":
            has_ipdr = any(f.get("family") == IPDR for f in fs)
            ipdr_only = has_ipdr and (s.kind == IPDR or (s.service or "").upper() == "DATA" or (bool(fs) and all(f.get("family") == IPDR for f in fs)))

            def _run_contacts(party_expr: str, extra_cond: str) -> tuple[list[Any], int, int]:
                cq = f"""SELECT target, {party_expr} AS party,
                      count(*) FILTER (WHERE service IN ('VOICE', 'VIDEO')) AS c_cnt,
                      count(*) FILTER (WHERE service = 'SMS') AS s_cnt,
                      coalesce(sum(duration), 0) AS secs,
                      count(*) FILTER (WHERE hour(start) >= {s.night_start} OR hour(start) < {s.night_end}) AS n_cnt,
                      count(DISTINCT start::DATE) AS d_cnt,
                      min(start), max(start), arg_min(file_id, start), arg_min(line_no, start), count(*) AS tot_cnt
                      FROM {tsrc} WHERE {w} AND {extra_cond}
                      GROUP BY 1, 2 ORDER BY tot_cnt DESC, secs DESC LIMIT {limit} OFFSET {offset}"""
                crows = con.execute(cq, args).fetchall()
                cagg = con.execute(
                    f"SELECT count(*), coalesce(max(cnt), 0) FROM (SELECT count(*) cnt FROM {tsrc} WHERE {w} AND {extra_cond} GROUP BY target, {party_expr})",
                    args,
                ).fetchone()
                return crows, *((int(cagg[0]), int(cagg[1])) if cagg else (0, 0))

            ipdr_expr = "coalesce(nullif(trim(other), ''), nullif(trim(cast(dest_ip as varchar)), ''), nullif(trim(cast(public_ip as varchar)), ''))"
            if ipdr_only:
                rows, gtot, max_ev = _run_contacts(ipdr_expr, f"{ipdr_expr} IS NOT NULL")
            else:
                rows, gtot, max_ev = _run_contacts("other", "other IS NOT NULL AND length(trim(other)) > 0 AND service != 'DATA'")
                if gtot == 0 and total > 0 and has_ipdr:
                    rows, gtot, max_ev = _run_contacts(ipdr_expr, f"{ipdr_expr} IS NOT NULL")
            shared_nums: set[str] = set()
            if rows and len(known_set) >= 2 and not ipdr_only:
                shared_nums = set(flags["common"])
            elif rows and not ipdr_only:
                nums = list({r[1] for r in rows})
                n_marks = ", ".join("?" for _ in nums)
                shared_rows = con.execute(
                    f"SELECT other FROM {tsrc} WHERE {w} AND other IN ({n_marks}) GROUP BY 1 HAVING count(DISTINCT target) >= 2",
                    [*args, *nums],
                ).fetchall()
                shared_nums = {sr[0] for sr in shared_rows}
            return {"view": "contacts", "total": total, "group_total": gtot, "max_events": max_ev, "offset": offset, "files_used": s.used(), "layouts": lays,
                    "summary": summary, "single_file": single_file, "scope_kind": scope_kind,
                    "groups": [{"subject": r[0] or "", "number": r[1], "calls": int(r[2]), "sms": int(r[3]), "seconds": int(r[4]),
                                "night": int(r[5]), "days": int(r[6]), "first": _j(r[7]), "last": _j(r[8]),
                                "file_id": r[9], "file": names[r[9]]["name"] if r[9] in names else r[9], "line": r[10], "events": int(r[11]),
                                "shared": r[1] in shared_nums} for r in rows]}
        if view == "towers":
            q = f"""SELECT r.cell_first,
                  any_value(coalesce(nullif(trim(t.address), ''), nullif(nullif(trim(r.bts_first), ''), trim(r.cell_first)), '')),
                  coalesce(any_value(t.lat), any_value(r.lat)),
                  coalesce(any_value(t.lon), any_value(r.lon)),
                  list(DISTINCT r.target) FILTER (WHERE r.target IS NOT NULL),
                  min(r.start), max(r.start), count(*) n,
                  coalesce(sum(r.duration) FILTER (WHERE r.service IN ('VOICE', 'VIDEO')), 0) secs,
                  count(*) FILTER (WHERE r.start IS NOT NULL AND (hour(r.start) >= {s.night_start} OR hour(r.start) < {s.night_end})) n_cnt
                  FROM {tsrc} r {towers.join_sql('t', 'r.cell_first')}
                  WHERE {wr} AND r.cell_first IS NOT NULL AND length(trim(r.cell_first)) > 0
                  GROUP BY 1 ORDER BY n DESC LIMIT {limit} OFFSET {offset}"""
            rows = con.execute(q, rargs).fetchall()
            agg = con.execute(f"SELECT count(*), coalesce(max(cnt), 0) FROM (SELECT count(*) cnt FROM {tsrc} WHERE {w} AND cell_first IS NOT NULL AND length(trim(cell_first)) > 0 GROUP BY cell_first)", args).fetchone()
            gtot, max_ev = (int(agg[0]), int(agg[1])) if agg else (0, 0)
            groups = []
            for r in rows:
                subs, uniq = _pick_subjects(r[4], known_set)
                groups.append({"cell": r[0], "area": r[1] or "", "lat": r[2], "lon": r[3], "subjects": subs, "unique_numbers": uniq,
                               "first": _j(r[5]), "last": _j(r[6]), "events": int(r[7]), "seconds": int(r[8]), "night": int(r[9])})
            return {"view": "towers", "total": total, "group_total": gtot, "max_events": max_ev, "offset": offset, "files_used": s.used(), "layouts": lays,
                    "summary": summary, "single_file": single_file, "scope_kind": scope_kind, "groups": groups}
        if view == "days":
            q = f"""SELECT start::DATE d, count(*) n,
                  count(*) FILTER (WHERE service IN ('VOICE', 'VIDEO')) c_cnt,
                  count(*) FILTER (WHERE service = 'SMS') s_cnt,
                  count(*) FILTER (WHERE hour(start) >= {s.night_start} OR hour(start) < {s.night_end}) n_cnt,
                  list(DISTINCT target) FILTER (WHERE target IS NOT NULL),
                  coalesce(sum(duration) FILTER (WHERE service IN ('VOICE', 'VIDEO')), 0) secs
                  FROM {tsrc} WHERE {w} AND start IS NOT NULL GROUP BY 1 ORDER BY d DESC LIMIT {limit} OFFSET {offset}"""
            rows = con.execute(q, args).fetchall()
            agg = con.execute(f"SELECT count(*), coalesce(max(cnt), 0) FROM (SELECT count(*) cnt FROM {tsrc} WHERE {w} AND start IS NOT NULL GROUP BY start::DATE)", args).fetchone()
            gtot, max_ev = (int(agg[0]), int(agg[1])) if agg else (0, 0)
            groups = []
            for r in rows:
                subs, uniq = _pick_subjects(r[5], known_set)
                groups.append({"day": str(r[0]), "events": int(r[1]), "calls": int(r[2]), "sms": int(r[3]), "night": int(r[4]), "subjects": subs, "unique_numbers": uniq, "seconds": int(r[6])})
            return {"view": "days", "total": total, "group_total": gtot, "max_events": max_ev, "offset": offset, "files_used": s.used(), "layouts": lays,
                    "summary": summary, "single_file": single_file, "scope_kind": scope_kind, "groups": groups}
        if view == "handsets":
            q = f"""SELECT left(imei, 14) im, any_value(imei) full_im, count(*) n,
                  count(*) FILTER (WHERE service IN ('VOICE', 'VIDEO')) c_cnt,
                  count(*) FILTER (WHERE service = 'SMS') s_cnt,
                  coalesce(sum(duration) FILTER (WHERE service IN ('VOICE', 'VIDEO')), 0) secs,
                  count(*) FILTER (WHERE hour(start) >= {s.night_start} OR hour(start) < {s.night_end}) n_cnt,
                  list(DISTINCT target) FILTER (WHERE target IS NOT NULL),
                  min(start), max(start)
                  FROM {tsrc} WHERE {w} AND imei IS NOT NULL AND length(trim(imei)) >= 14
                  GROUP BY 1 ORDER BY n DESC LIMIT {limit} OFFSET {offset}"""
            rows = con.execute(q, args).fetchall()
            agg = con.execute(f"SELECT count(*), coalesce(max(cnt), 0) FROM (SELECT count(*) cnt FROM {tsrc} WHERE {w} AND imei IS NOT NULL AND length(trim(imei)) >= 14 GROUP BY left(imei, 14))", args).fetchone()
            gtot, max_ev = (int(agg[0]), int(agg[1])) if agg else (0, 0)
            groups = []
            for r in rows:
                subs, uniq = _pick_subjects(r[7], known_set)
                groups.append({"imei": r[1] or r[0], "tac": str(r[0])[:8], "events": int(r[2]), "calls": int(r[3]), "sms": int(r[4]),
                               "seconds": int(r[5]), "night": int(r[6]), "subjects": subs, "unique_numbers": uniq, "first": _j(r[8]), "last": _j(r[9])})
            return {"view": "handsets", "total": total, "group_total": gtot, "max_events": max_ev, "offset": offset, "files_used": s.used(), "layouts": lays,
                    "summary": summary, "single_file": single_file, "scope_kind": scope_kind, "groups": groups}

        order = _SORT_SQL.get(sort, "r.file_id, r.line_no")
        con.execute("CREATE TEMP TABLE fn (id VARCHAR, name VARCHAR, operator VARCHAR, kind VARCHAR)")
        if fs:
            con.executemany("INSERT INTO fn VALUES (?, ?, ?, ?)", [(f["id"], f["name"], f.get("operator") or "", f.get("kind") or "cdr") for f in fs])
        if view == "original":
            if len(lays) != 1:
                return {"view": "original", "needs_layout": True, "layouts": lays, "total": total, "rows": [], "columns": [],
                        "files_used": s.used(), "summary": summary, "single_file": single_file, "scope_kind": scope_kind}
            header = fs[0]["header"] or []
            rows = con.execute(f"SELECT file_id, line_no, list_transform({SPLIT}, x -> unq(x)) cells FROM (SELECT r.file_id, r.line_no, r.raw AS line FROM {tsrc} r LEFT JOIN fn ON fn.id = r.file_id WHERE {wr} ORDER BY {order} LIMIT {limit} OFFSET {offset})", rargs).fetchall()
            return {"view": "original", "layout": lays[0], "columns": header, "total": total, "offset": offset, "files_used": s.used(),
                    "summary": summary, "single_file": single_file, "scope_kind": scope_kind,
                    "rows": [{"file_id": r[0], "file": names[r[0]]["name"], "line": r[1], "cells": list(r[2])[: max(len(header), len(r[2]))]} for r in rows]}
        cols = list(CDR_FIELDS if fams <= {"cdr"} else IPDR_FIELDS if fams == {IPDR} else (*CDR_FIELDS, *[c for c in IPDR_FIELDS if c not in CDR_FIELDS]))
        sel_cols = ", ".join(f"r.{_q(c)}" for c in cols)
        q = (f"SELECT r.file_id, r.line_no, {sel_cols}, r.damaged, "
             f"t1.address AS first_tw, (t1.cell_key IS NOT NULL) AS first_tw_ok, "
             f"t2.address AS last_tw, (t2.cell_key IS NOT NULL) AS last_tw_ok, "
             f"coalesce(fn.operator, '') AS op_name, coalesce(fn.kind, 'cdr') AS f_kind, "
             f"(r.start IS NOT NULL AND (hour(r.start) >= {s.night_start} OR hour(r.start) < {s.night_end})) AS is_night, "
             f"CASE WHEN r.end IS NOT NULL AND r.start IS NOT NULL THEN greatest(0, epoch(r.end)::BIGINT - epoch(r.start)::BIGINT) ELSE r.duration END AS sess_secs "
             f"FROM {tsrc} r LEFT JOIN fn ON fn.id = r.file_id "
             f"{towers.join_sql('t1', 'r.cell_first')} {towers.join_sql('t2', 'r.cell_last')} "
             f"WHERE {wr} ORDER BY {order} LIMIT {limit} OFFSET {offset}")
        rows = con.execute(q, rargs).fetchall()
        n_cols = len(cols)
        out_rows = []
        for r in rows:
            vals = dict(zip(cols, [_j(v) for v in r[2 : 2 + n_cols]], strict=True))
            tail = r[2 + n_cols :]
            damaged = bool(tail[0])
            first_tw, first_tw_ok, last_tw, last_tw_ok, op_name, f_kind, is_night, sess_secs = (
                tail[1], bool(tail[2]), tail[3], bool(tail[4]), str(tail[5] or ""), str(tail[6] or "cdr"), bool(tail[7]), tail[8],
            )
            cite = (str(r[0]), int(r[1]))
            row_flags: list[str] = []
            if is_night:
                row_flags.append("night")
            if cite in flags["burst"]:
                row_flags.append("burst")
            if cite in flags["new_handset"]:
                row_flags.append("new_handset")
            if cite in flags["new_sim"]:
                row_flags.append("new_sim")
            if cite in flags["coloc"]:
                row_flags.append("coloc")
            other_val = str(vals.get("other") or "")
            other_tag = ""
            if other_val and other_val not in known_set:
                if other_val in flags["common"]:
                    other_tag = "common"
                elif _is_phone(other_val):
                    other_tag = "outside"
            out_rows.append({
                "file_id": r[0],
                "file": names[r[0]]["name"],
                "line": r[1],
                "values": vals,
                "damaged": damaged,
                "first_tower_name": str(first_tw or ""),
                "first_tower_known": first_tw_ok,
                "last_tower_name": str(last_tw or ""),
                "last_tower_known": last_tw_ok,
                "operator": op_name,
                "file_kind": f_kind,
                "flags": row_flags,
                "other_tag": other_tag,
                "session_seconds": int(sess_secs) if sess_secs is not None else None,
            })
        return {"view": "normalised", "columns": cols, "total": total, "offset": offset, "layouts": lays, "files_used": s.used(),
                "summary": summary, "single_file": single_file, "scope_kind": scope_kind, "rows": out_rows}
    finally:
        con.close()


def _q(c: str) -> str:
    return f'"{c}"'


def _j(v: Any) -> Any:
    return v.isoformat(sep=" ") if isinstance(v, datetime) else v


def row(case_id: str, file_id: str, line: int) -> dict[str, Any]:
    f = store.file(file_id)
    if not f or f["case_id"] != case_id or not f["parquet"]:
        raise KeyError("No such file in this case.")
    con = connect()
    try:
        cur = con.execute(
            f"""SELECT r.*, list_transform({SPLIT}, x -> unq(x)) cells,
                       t1.address AS _tw1_name, (t1.cell_key IS NOT NULL) AS _tw1_ok,
                       t2.address AS _tw2_name, (t2.cell_key IS NOT NULL) AS _tw2_ok
                FROM (SELECT *, raw AS line FROM '{f['parquet']}' WHERE line_no = ?) r
                {towers.join_sql('t1', 'r.cell_first')}
                {towers.join_sql('t2', 'r.cell_last')}""",
            [int(line)],
        )
        r = cur.fetchone()
        if not r:
            raise KeyError("No such row.")
        names = [d[0] for d in (cur.description or [])]
        d = dict(zip(names, r, strict=True))
    finally:
        con.close()
    tw1_name = str(d.pop("_tw1_name", None) or "")
    tw1_ok = bool(d.pop("_tw1_ok", False))
    tw2_name = str(d.pop("_tw2_name", None) or "")
    tw2_ok = bool(d.pop("_tw2_ok", False))
    header = f["header"] or []
    cells = list(d.pop("cells"))
    raw = d.pop("raw")
    d.pop("line", None)
    original = [{"column": header[i] if i < len(header) else f"(column {i + 1})", "value": v} for i, v in enumerate(cells)]
    return {"file": {"id": f["id"], "name": f["name"], "operator": f["operator"], "layout": f["layout"], "label": f["label"], "kind": f.get("kind"), "family": f.get("family")},
            "line": int(line), "original": original, "normalised": {k: _j(v) for k, v in d.items() if k not in ("file_id", "line_no")}, "raw": raw,
            "towers": {"first_name": tw1_name, "first_known": tw1_ok, "last_name": tw2_name, "last_known": tw2_ok}}


def export(s: Scope, view: str, fmt: str, sort: str = "file") -> tuple[Path, str]:
    """The rows as shown (same view, same columns, same filters) to a CSV or Excel file. Excel stops at its sheet limit."""
    fs = s.chosen()
    tsrc = s.source()
    w, args = s.where()
    con = connect()
    tmp = Path(tempfile.mkdtemp(prefix="anik-export-"))
    names = {f["id"]: f["name"] for f in fs}
    order = {"start": "start", "-start": "start DESC"}.get(sort, "file_id, line_no")
    try:
        con.execute("CREATE TEMP TABLE fn (id VARCHAR, name VARCHAR)")
        con.executemany("INSERT INTO fn VALUES (?, ?)", list(names.items()))
        if view == "original":
            lays = layouts_in(s.case_id, fs)
            if len(lays) != 1:
                raise ValueError("Choose one layout for the original view.")
            header = fs[0]["header"] or []
            sel = ", ".join(f"cells[{i + 1}] AS \"{h.replace(chr(34), '')}\"" for i, h in enumerate(header))
            q = f"SELECT fn.name AS \"File\", line_no AS \"Line\", {sel} FROM (SELECT file_id, line_no, start, list_transform({SPLIT}, x -> unq(x)) cells FROM (SELECT file_id, line_no, start, raw AS line FROM {tsrc} WHERE {w})) r JOIN fn ON fn.id = r.file_id ORDER BY {order}"
        else:
            fams = {f["family"] for f in fs}
            cols = list(CDR_FIELDS if fams <= {"cdr"} else IPDR_FIELDS if fams == {IPDR} else (*CDR_FIELDS, *[c for c in IPDR_FIELDS if c not in CDR_FIELDS]))
            q = f"SELECT fn.name AS \"File\", line_no AS \"Line\", {', '.join(_q(c) for c in cols)} FROM {tsrc} r JOIN fn ON fn.id = r.file_id WHERE {s.where('r')[0]} ORDER BY {order}"
        if fmt == "csv":
            out = tmp / "records.csv"
            con.execute(f"COPY ({q}) TO '{out}' (HEADER, DELIMITER ',')", args)
            return out, "text/csv"
        from openpyxl import Workbook
        out = tmp / "records.xlsx"
        wb = Workbook(write_only=True)
        ws = wb.create_sheet("Records")
        cur = con.execute(q, args)
        ws.append([d[0] for d in (cur.description or [])])
        n = 0
        while True:
            batch = cur.fetchmany(10000)
            if not batch:
                break
            for r in batch:
                ws.append([_j(v) for v in r])
                n += 1
                if n >= 1_048_570:
                    break
            if n >= 1_048_570:
                break
        wb.save(out)
        return out, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    finally:
        con.close()


def csv_cells(line: str) -> list[str]:
    return next(csv.reader(io.StringIO(line)))


def search(case_ids: list[str], text: str) -> dict[str, Any]:
    """One search across the cases the officer may read: a phone number however written, an IMEI, an IP address or a
    cell ID, found in every imported file; anything else is matched to case numbers, titles and FIR numbers. Each hit
    gives the count, the first and last record and the first row as a citation."""
    q = text.strip()
    digits = re.sub(r"[\s+-]", "", q)
    kind, value, cond = "text", q, ""
    if re.fullmatch(r"\d{3}-\d{2,3}-[0-9A-Fa-f]+-[0-9A-Fa-f]+", q):  # a CGI with dashes: 404-70-1402-21007
        kind, value, cond = "cell", q.upper(), "upper(cell_first) = ? OR upper(cell_last) = ? OR upper(cell_first) = ?"
    elif re.fullmatch(r"\d{1,3}(\.\d{1,3}){3}", q) or (":" in q and re.fullmatch(r"[0-9a-fA-F:]+", q)):
        kind, value, cond = "ip", q.lower(), "lower(public_ip) = ? OR lower(private_ip) = ? OR lower(dest_ip) = ?"
    elif re.fullmatch(r"\d{14,16}", digits):
        kind, value, cond = "imei", digits[:14], "left(imei, 14) = ? OR left(imei, 14) = ? OR left(imei, 14) = ?"
    elif re.fullmatch(r"(91|0)?[6-9]\d{9}", digits):
        kind, value, cond = "number", norm_number(digits), "target = ? OR other = ? OR target = ?"
    elif re.fullmatch(r"[0-9A-Fa-f-]{10,24}", q) and any(c in q for c in "-ABCDEFabcdef") and not q.upper().startswith("CR-"):
        kind, value, cond = "cell", q.upper(), "upper(cell_first) = ? OR upper(cell_last) = ? OR upper(cell_first) = ?"
    hits: list[dict[str, Any]] = []
    if cond:
        con = connect()
        try:
            for cid in case_ids:
                fs = store.imported(cid)
                if not fs:
                    continue
                r = con.execute(f"SELECT count(*), min(start), max(start), arg_min(file_id, start), arg_min(line_no, start) FROM {src(fs)} WHERE {cond}", [value] * 3).fetchone()
                if r and r[0]:
                    subj = next((x for x in store.subjects(cid) if x["value"] == value), None)
                    hits.append({"case": cid, "count": int(r[0]), "first": _j(r[1]), "last": _j(r[2]), "cite": {"file_id": r[3], "line": r[4]},
                                 "subject": (subj or {}).get("label")})
        finally:
            con.close()
    else:
        low = q.lower()
        for c in store.cases():
            if c["id"] in case_ids and (low in c["id"].lower() or low in c["title"].lower() or low in str(c["body"].get("fir") or "").lower()):
                hits.append({"case": c["id"], "count": 0, "title": c["title"]})
    return {"kind": kind, "value": value, "hits": hits}


@lru_cache(maxsize=64)
def _facets_cached(case_id: str, files_key: str, dedup: bool, ver: str) -> dict[str, Any]:
    del ver
    files = [x for x in files_key.split(",") if x] if files_key else None
    s = Scope(case_id=case_id, files=files, dedup=dedup)
    fs = s.chosen()
    tsrc = s.source()
    subs_meta = store.subjects(case_id)
    known_num_set = {x["value"] for x in subs_meta if x["kind"] == "number"}
    flags = _case_flags(case_id, store.dataset_version(case_id)) if fs else {"common": frozenset()}
    common_set = set(flags.get("common", ()))
    file_ops: dict[str, str] = {f["id"]: str(f.get("operator") or "") for f in fs}

    con = connect()
    try:
        num_counts = dict(con.execute(
            f"SELECT v, count(*) FROM (SELECT target AS v FROM {tsrc} WHERE target IS NOT NULL UNION ALL SELECT other AS v FROM {tsrc} WHERE other IS NOT NULL) GROUP BY 1",
        ).fetchall())
        subjects_out = [
            {"value": x["value"], "label": x.get("label") or "", "kind": x["kind"], "count": int(num_counts.get(x["value"], 0))}
            for x in subs_meta
        ]
        top_numbers = [
            {
                "value": str(r[0]),
                "count": int(r[1]),
                "is_subject": str(r[0]) in known_num_set,
                "shared": str(r[0]) in common_set,
            }
            for r in con.execute(
                f"SELECT other, count(*) n FROM {tsrc} WHERE other IS NOT NULL AND length(trim(other)) > 0 GROUP BY 1 ORDER BY n DESC LIMIT 120",
            ).fetchall()
        ]
        tower_rows = con.execute(
            f"""SELECT r.cell_first,
                       any_value(coalesce(nullif(trim(t.address), ''), nullif(nullif(trim(r.bts_first), ''), trim(r.cell_first)), '')),
                       coalesce(any_value(t.lat), any_value(r.lat)),
                       coalesce(any_value(t.lon), any_value(r.lon)),
                       count(*) n,
                       bool_or(t.cell_key IS NOT NULL)
                FROM {tsrc} r {towers.join_sql('t', 'r.cell_first')}
                WHERE r.cell_first IS NOT NULL AND length(trim(r.cell_first)) > 0
                GROUP BY 1 ORDER BY n DESC LIMIT 200""",
        ).fetchall()
        towers_out = [
            {
                "cell": str(r[0]),
                "place": str(r[1] or ""),
                "lat": float(r[2]) if r[2] is not None else None,
                "lon": float(r[3]) if r[3] is not None else None,
                "count": int(r[4]),
                "known": bool(r[5]),
            }
            for r in tower_rows
        ]
        imei_rows = con.execute(
            f"""SELECT left(imei, 14) im14, any_value(imei) full_im, count(*) n, count(DISTINCT target) tgts
                FROM {tsrc} WHERE imei IS NOT NULL AND length(trim(imei)) >= 14 GROUP BY 1 ORDER BY n DESC LIMIT 100""",
        ).fetchall()
        imeis_out = [{"value": str(r[1] or r[0]), "imei14": str(r[0]), "count": int(r[2]), "shared": int(r[3]) >= 2} for r in imei_rows]
        imsi_rows = con.execute(
            f"SELECT imsi, count(*) n FROM {tsrc} WHERE imsi IS NOT NULL AND length(trim(imsi)) > 0 GROUP BY 1 ORDER BY n DESC LIMIT 100",
        ).fetchall()
        imsis_out = [{"value": str(r[0]), "count": int(r[1])} for r in imsi_rows]
        roaming_rows = con.execute(
            f"SELECT trim(roaming), count(*) n FROM {tsrc} WHERE roaming IS NOT NULL AND length(trim(roaming)) > 0 GROUP BY 1 ORDER BY n DESC LIMIT 100",
        ).fetchall()
        roaming_out = [{"value": str(r[0]), "count": int(r[1])} for r in roaming_rows]
        svc_rows = con.execute(
            f"SELECT service, count(*) n FROM {tsrc} WHERE service IS NOT NULL GROUP BY 1 ORDER BY n DESC",
        ).fetchall()
        dir_rows = con.execute(
            f"SELECT direction, count(*) n FROM {tsrc} WHERE direction IS NOT NULL GROUP BY 1 ORDER BY n DESC",
        ).fetchall()
        op_counts: dict[str, int] = {}
        for r in con.execute(f"SELECT file_id, count(*) FROM {tsrc} GROUP BY 1").fetchall():
            op = file_ops.get(str(r[0])) or "Other"
            op_counts[op] = op_counts.get(op, 0) + int(r[1])
        pub_ips = [
            {"value": str(r[0]), "count": int(r[1])}
            for r in con.execute(f"SELECT cast(public_ip as varchar), count(*) n FROM {tsrc} WHERE public_ip IS NOT NULL GROUP BY 1 ORDER BY n DESC LIMIT 40").fetchall()
        ]
        dest_ips = [
            {"value": str(r[0]), "count": int(r[1])}
            for r in con.execute(f"SELECT cast(dest_ip as varchar), count(*) n FROM {tsrc} WHERE dest_ip IS NOT NULL GROUP BY 1 ORDER BY n DESC LIMIT 40").fetchall()
        ]
        ports = [
            {"value": int(r[0]), "count": int(r[1])}
            for r in con.execute(
                f"SELECT p, count(*) n FROM (SELECT dest_port AS p FROM {tsrc} WHERE dest_port IS NOT NULL UNION ALL SELECT public_port AS p FROM {tsrc} WHERE public_port IS NOT NULL) GROUP BY 1 ORDER BY n DESC LIMIT 40",
            ).fetchall()
        ]
        b_row = con.execute(f"SELECT min(start)::DATE, max(start)::DATE FROM {tsrc} WHERE start IS NOT NULL").fetchone()
        first_day = str(b_row[0]) if b_row and b_row[0] else None
        last_day = str(b_row[1]) if b_row and b_row[1] else None
        tower_files = [f for f in fs if f.get("kind") == "tower"]
        focus_day = last_day
        if tower_files:
            td = con.execute(f"SELECT start::DATE, count(*) n FROM {src(tower_files)} WHERE start IS NOT NULL GROUP BY 1 ORDER BY n DESC LIMIT 1").fetchone()
            if td and td[0]:
                focus_day = str(td[0])
        elif first_day:
            bd = con.execute(f"SELECT start::DATE, count(*) n FROM {tsrc} WHERE start IS NOT NULL GROUP BY 1 ORDER BY n DESC LIMIT 1").fetchone()
            if bd and bd[0]:
                focus_day = str(bd[0])
        files_out = [
            {
                "id": f["id"],
                "name": f["name"],
                "operator": f.get("operator"),
                "kind": f.get("kind"),
                "family": f.get("family"),
                "rows": int((f.get("quality") or {}).get("rows") or 0),
                "damaged": int((f.get("quality") or {}).get("damaged") or 0),
            }
            for f in store.imported(case_id)
        ]
        return {
            "subjects": subjects_out,
            "numbers": top_numbers,
            "towers": towers_out,
            "imeis": imeis_out,
            "imsis": imsis_out,
            "roaming": roaming_out,
            "operators": [{"value": k, "count": v} for k, v in sorted(op_counts.items(), key=lambda x: -x[1])],
            "services": [{"value": str(r[0]), "count": int(r[1])} for r in svc_rows],
            "directions": [{"value": str(r[0]), "count": int(r[1])} for r in dir_rows],
            "public_ips": pub_ips,
            "dest_ips": dest_ips,
            "ports": ports,
            "date_bounds": {"first": first_day, "last": last_day, "today_in_case": last_day, "focus_day": focus_day},
            "files": files_out,
        }
    finally:
        con.close()


def filter_facets(case_id: str, files: list[str] | None = None, dedup: bool = False) -> dict[str, Any]:
    fkey = ",".join(sorted(files)) if files else ""
    return _facets_cached(case_id, fkey, dedup, store.dataset_version(case_id))
