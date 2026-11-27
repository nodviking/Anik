"""PS03 oracle: an independent parser of the organisers' demo dataset that prints the case facts as JSON.

It shares no code with TRINETRA. TRINETRA's analysis results are tested against it (backend/tests/test_ps03_facts.py).
Usage: python tools/ps03_oracle.py [data/ps03]
"""

from __future__ import annotations

import csv
import io
import json
import re
import sys
from collections import Counter
from pathlib import Path

import pandas as pd

ROOT = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / "data" / "ps03")
SUBJECTS = {"S1": "9001472836", "S2": "7340512998", "S3": "9784031562", "S4": "9667204418", "S5": "9799163240", "S6": "6377912045", "V": "9829563104"}
BY_NUM = {v: k for k, v in SUBJECTS.items()}


def clean(v: str | None) -> str:
    return (v or "").strip().strip("'").strip()


def msisdn(v: str) -> str:
    d = clean(v)
    if re.fullmatch(r"\d{12}", d) and d.startswith("91"):
        return d[2:]
    return d


def read_lines(p: Path) -> list[str]:
    return p.read_text(encoding="utf-8").replace("\r\n", "\n").split("\n")


def parse(p: Path) -> pd.DataFrame:
    lines = read_lines(p)
    rows: list[dict[str, str]] = []
    if lines[0].startswith("BHARTI AIRTEL"):
        op = "Airtel"
        req = "cell" if "CELL ID" in lines[4] else "number"
        hdr = 6
        reader = csv.reader(io.StringIO("\n".join(lines[hdr:])))
        cols = next(reader)
        for i, r in enumerate(reader):
            if len(r) != len(cols):
                continue
            d = dict(zip(cols, r, strict=True))
            rows.append({"line": hdr + 2 + i, "target": msisdn(d["Target No"]), "other": msisdn(d["B Party No"]), "ctype": d["Call Type"].upper(),
                         "service": d["Service Type"].upper(), "date": clean(d["Date"]), "time": d["Time"], "dur": d["Dur(s)"], "cell": clean(d["First CGI"]),
                         "imei": clean(d["IMEI"]), "imsi": clean(d["IMSI"])})
    elif lines[0].startswith("Ticket Number"):
        op = "Jio"
        hdr = next(i for i, ln in enumerate(lines) if ln.startswith("Target / A Party Number"))
        req = "number" if any(ln.startswith("Subscriber Name") for ln in lines[:hdr]) else ("imei" if re.search(r"'\d{14,15}'", lines[1]) else "cell")
        reader = csv.reader(io.StringIO("\n".join(lines[hdr:])))
        cols = next(reader)
        for i, r in enumerate(reader):
            if len(r) != len(cols):
                continue
            d = dict(zip(cols, r, strict=True))
            rows.append({"line": hdr + 2 + i, "target": msisdn(d["Target / A Party Number"]), "other": msisdn(d["B Party Number"]), "ctype": d["Call Type (In/Out)"].upper(),
                         "service": d["Service Type (Voice/SMS)"].upper(), "date": d["Call Date"], "time": d["Call Time"], "dur": d["Call Duration"], "cell": clean(d["First Cell ID"]),
                         "imei": clean(d["IMEI"]), "imsi": clean(d["IMSI"])})
    else:
        op = "Vi"
        req = "imei" if any(ln.startswith("IMEI : -") for ln in lines[:6]) else "cell" if any(ln.startswith("CELL ID : -") for ln in lines[:6]) else "number"
        hdr = next(i for i, ln in enumerate(lines) if ln.startswith("Target /A PARTY"))
        reader = csv.reader(io.StringIO("\n".join(lines[hdr:])))
        cols = [c.strip() for c in next(reader)]
        for i, r in enumerate(reader):
            r = r[: len(cols)]
            if len(r) != len(cols) or r[0].startswith("-") or not re.match(r"\d{2}-\d{2}-\d{4}$", r[6].strip()):
                continue
            d = dict(zip(cols, r, strict=True))
            rows.append({"line": hdr + 2 + i, "target": msisdn(d["Target /A PARTY NUMBER"]), "other": msisdn(d["B PARTY NUMBER"]), "ctype": d["CALL_TYPE"].upper(),
                         "service": d["Service Type"].upper(), "date": d["Call date"].replace("-", "/"), "time": d["Call Initiation Time"], "dur": d["Call Duration"], "cell": clean(d["First Cell Global Id"]),
                         "imei": clean(d["IMEI"]), "imsi": clean(d["IMSI"])})
    df = pd.DataFrame(rows)
    df["file"], df["op"], df["req"] = p.name, op, req
    df["ts"] = pd.to_datetime(df["date"] + " " + df["time"], format="%d/%m/%Y %H:%M:%S", errors="coerce")
    df["out"] = df["ctype"].isin(["OUT", "SMO", "VDO-OUT", "OUT-CC", "OUTGOING"])
    df["voice"] = df["service"].isin(["VOICE", "VIDEO"])
    df["dur"] = pd.to_numeric(df["dur"], errors="coerce")
    df["damaged"] = df[["target", "other", "imei", "imsi", "cell"]].apply(lambda r: any("E+" in str(x) for x in r), axis=1)
    return df


def main() -> None:
    files = sorted((ROOT / "02_cdr").rglob("*.csv")) + sorted((ROOT / "05_tower_dump").rglob("*.csv"))
    parsed = {f.name: parse(f) for f in files}
    man = pd.read_csv(ROOT / "MANIFEST.csv")
    rowcount = {Path(r.path).name: (len(parsed[Path(r.path).name]), int(r.records)) for r in man.itertuples() if Path(r.path).name in parsed}
    cdr = pd.concat([d for n, d in parsed.items() if d["req"].iloc[0] != "cell" and "received copy" not in n])
    dumps = pd.concat([d for d in parsed.values() if d["req"].iloc[0] == "cell"])
    cells = pd.read_csv(ROOT / "04_reference" / "cell_master.csv", dtype=str)
    site = dict(zip(cells.cell_id, cells.site_name + ", " + cells.city, strict=True))

    exact_dupes = {n: int(d.duplicated(subset=["target", "other", "ctype", "service", "date", "time", "dur", "cell", "imei"]).sum()) for n, d in parsed.items() if d["req"].iloc[0] == "number"}
    p1, p2 = parsed["9001472836_1.csv"], parsed["9001472836_2.csv"]
    k = ["target", "other", "ctype", "date", "time", "dur", "cell"]
    overlap = len(p1.merge(p2, on=k)[k].drop_duplicates())
    damaged = parsed["9784031562_404127731_INC202609301142 - received copy.csv"]

    # one row per event: target-side view, deduplicated across parts, IMEI-wise CDRs and exact duplicates
    ev = cdr.drop_duplicates(subset=["target", "other", "ctype", "date", "time", "dur"])
    voice = ev[ev.voice]
    hub = "9772650381"
    hub_counts = {s: int(((voice.target == n) & (voice.other == hub)).sum()) for s, n in SUBJECTS.items() if s != "V"}

    def pair(a: str, b: str) -> int:
        x = voice[((voice.target == a) & (voice.other == b)) | ((voice.target == b) & (voice.other == a))].copy()
        x["caller"] = x.apply(lambda r: r.target if r.out else r.other, axis=1)
        x["callee"] = x.apply(lambda r: r.other if r.out else r.target, axis=1)
        return len(x.drop_duplicates(subset=["caller", "callee", "date", "time", "dur"]))

    pairs = {f"{a}-{b}": pair(SUBJECTS[a], SUBJECTS[b]) for a in SUBJECTS for b in SUBJECTS if a < b}
    pairs = {k2: v for k2, v in pairs.items() if v}
    listed = set(SUBJECTS.values()) | {hub}
    top_other = {}
    for s, n in SUBJECTS.items():
        if s == "V":
            continue
        c = Counter(voice[(voice.target == n) & ~voice.other.isin(listed) & voice.other.str.fullmatch(r"\d{10}")].other)
        top_other[s] = c.most_common(1)[0]

    # handset changes per subject (same SIM, new IMEI)
    changes = []
    for s, n in SUBJECTS.items():
        x = ev[(ev.target == n) & (ev.imei != "")].sort_values("ts")
        prev = None
        for r in x.itertuples():
            if prev is not None and r.imei != prev.imei:
                changes.append({"who": s, "from": prev.imei, "to": r.imei, "at": str(r.ts)})
            prev = r
    # SIMs on the IMEI-wise CDRs
    sims = {}
    for n, d in parsed.items():
        if d["req"].iloc[0] == "imei":
            g = d.groupby("target").ts.agg(["min", "max", "count"]).reset_index()
            sims[n] = [{"sim": r.target, "first": str(r.min), "last": str(r.max), "rows": int(r.count)} for r in g.itertuples()]

    # tower dumps: presence by site
    dumps["site"] = dumps.cell.map(site)
    pres = dumps.groupby(["target", "site"]).ts.agg(["min", "max"]).reset_index()
    sites_per = pres.groupby("target").site.nunique()
    at_all = sorted(sites_per[sites_per == 3].index)
    va = dumps[(dumps.site == "Vaishali Nagar, Ajmer")]
    known_at_va = sorted({BY_NUM.get(t, t) for t in va.target.unique() if t in BY_NUM or t in {"7023849156", "8107354926", hub}})
    missing = sorted(set(ev.cell) - set(cells.cell_id) - {"", "404-70--", "---"})
    missing_uses = {c: int((ev.cell == c).sum()) for c in missing}
    s6_delhi = ev[(ev.target == SUBJECTS["S6"]) & ev.cell.map(lambda c: "New Delhi" in site.get(c, ""))]

    out = {
        "row_counts": {k2: {"parsed": a, "manifest": b} for k2, (a, b) in rowcount.items()},
        "exact_duplicates": {k2: v for k2, v in exact_dupes.items() if v},
        "s1_part_overlap": overlap,
        "damaged_copy": {"rows": len(damaged), "rows_with_e_plus": int(damaged.damaged.sum())},
        "hub": hub, "hub_voice_records": hub_counts,
        "direct_pairs": pairs,
        "top_other_contact": {s: {"number": v[0], "records": v[1]} for s, v in top_other.items()},
        "handset_changes": changes,
        "imei_cdr_sims": sims,
        "dump_numbers_at_all_three_sites": [BY_NUM.get(x, x) for x in at_all],
        "dump_known_at_vaishali_nagar_ajmer": known_at_va,
        "missing_cells": missing_uses,
        "s6_new_delhi": {"records": len(s6_delhi), "first": str(s6_delhi.ts.min()), "last": str(s6_delhi.ts.max())},
    }
    print(json.dumps(out, indent=1, default=str))


if __name__ == "__main__":
    main()
