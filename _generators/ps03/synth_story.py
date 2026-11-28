"""The demo case's story at a believable size: synthetic, a few hundred thousand rows, written in the operators' own
layouts by the writers of synth_layouts.py. No value comes from any real record.

Story (CR-2026-0301, "Sextortion calls and money mules, Jaipur"): from February 2026 a caller on Airtel (SA) rings
victims and a handler (C1) at night; a Jio number (SJ) receives the money and changes handset on 15-07-2026; a
Vodafone Idea number (SV) coordinates and its handset later carries another SIM; a BSNL number (SB) is the local
contact in Ajmer. On 20-07-2026 between 15:00 and 17:00 the money is handed over near Vaishali Nagar, Ajmer: SA and
SV are on the cell the four operators dumped. The caller's internet sessions go out behind a carrier NAT address
shared with thousands of other subscribers; port 40001 at 20-07-2026 10:15:30 is his.

    python _generators/ps03/synth_story.py <out_dir>
Writes the files and story.json (subjects with their roles, files, row counts). Deterministic.
"""

from __future__ import annotations

import json
import random
import sys
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import synth_layouts as L  # noqa: E402

R = random.Random(20260301)
L.R.seed(20260302)
START, DAYS = datetime(2026, 2, 1), 181  # 01-02-2026 to 31-07-2026
POOL = [f"7{R.randrange(10**8, 10**9)}" for _ in range(1600)]  # everyday contacts: family, shops, banks' numbers
WEIGHTS = [1 / (i + 1) ** 0.9 for i in range(len(POOL))]  # a few people called often, most rarely
HOURS = [0.2, 0.1, 0.05, 0.05, 0.05, 0.1, 0.4, 1.0, 2, 3, 3.5, 3.5, 3.2, 3.2, 3, 3, 3.2, 3.5, 3.8, 3.5, 3, 2.2, 1.2, 0.6]
ROLES = {L.SA: ("Airtel", "Caller who threatened the victims", [0, 1, 5], 90), L.SJ: ("Jio", "Receives the money (money mule)", [1, 2], 60),
         L.SV: ("Vodafone Idea", "Coordinates the others", [3, 4], 50), L.SB: ("BSNL", "Local contact in Ajmer", [2, 5], 25)}


def day_events(subject: str, per_day: int, home: list[int]) -> list[dict]:
    out = []
    for d in range(DAYS):
        n = max(0, int(R.gauss(per_day, per_day * 0.25)))
        for _ in range(n):
            h = R.choices(range(24), HOURS)[0]
            ts = START + timedelta(days=d, hours=h, minutes=R.randrange(60), seconds=R.randrange(60))
            out.append(L._ev(subject, R.choices(POOL, WEIGHTS)[0], ts, R.choice(home)))
        # the plot: the handler at night, and the two money numbers in touch with each other's contact C2
        if subject == L.SA and d % 2 == 0:
            out.append(L._ev(subject, L.C1, START + timedelta(days=d, hours=23, minutes=R.randrange(50)), 1, svc="VOICE"))
        if subject in (L.SJ, L.SV, L.SB) and d % 5 == 3:
            out.append(L._ev(subject, L.C1, START + timedelta(days=d, hours=11, minutes=R.randrange(30)), home[0], svc="VOICE"))
        if subject in (L.SA, L.SJ) and d % 4 == 1:
            out.append(L._ev(subject, L.C2, START + timedelta(days=d, hours=R.randrange(10, 20)), home[0]))
    hand = datetime(2026, 7, 20, 15, 0)
    if subject == L.SA:
        out += [L._ev(subject, L.C2, hand + timedelta(minutes=m), L.DUMP_CELL, svc="VOICE") for m in (5, 25, 50, 80)]
    if subject == L.SV:
        out += [L._ev(subject, L.C1, hand + timedelta(minutes=m), L.DUMP_CELL, svc="VOICE") for m in (10, 40, 70)]
    for e in out:
        if subject == L.SJ and e["ts"] >= datetime(2026, 7, 15):
            e["imei"] = L.SJ_NEW
    return sorted(out, key=lambda e: e["ts"])


def dump(n: int, base: int, prefix: str, mark: list[str]) -> list[dict]:
    """A busy cell for two hours: everyone else nearby, plus the subjects that were there."""
    hand = datetime(2026, 7, 20, 15, 0)
    out = [{**L._ev(f"{prefix}{k:05d}", R.choices(POOL, WEIGHTS)[0], hand + timedelta(seconds=R.randrange(7200)), L.DUMP_CELL),
            "imei": L.imei(base + k), "imsi": f"40{base % 100:02d}000{k:08d}"} for k in range(n)]
    for s in mark:
        out += [L._ev(s, L.C2 if s == L.SA else L.C1, hand + timedelta(minutes=m), L.DUMP_CELL, svc="VOICE") for m in ((5, 25, 50, 80) if s == L.SA else (10, 40, 70))]
    return sorted(out, key=lambda e: e["ts"])


def sessions(target: str, days: range, per_day: int, pub: str, port0: int, cell_choices: list[int]) -> list[dict]:
    out = []
    for d in days:
        for k in range(max(1, int(R.gauss(per_day, per_day * 0.2)))):
            st = datetime(2026, 7, 1) + timedelta(days=d, hours=R.choices(range(24), HOURS)[0], minutes=R.randrange(60), seconds=R.randrange(60))
            out.append({"target": target, "start": st, "end": st + timedelta(seconds=R.randrange(20, 1800)), "pub": pub, "port": port0 + R.randrange(0, 20000),
                        "priv": f"10.{R.randrange(256)}.{R.randrange(256)}.{R.randrange(1, 255)}", "pport": R.randrange(30000, 60000),
                        "dst": R.choice(["157.240.1.35", "142.250.1.100", "13.33.1.20", "31.13.79.53", "172.217.24.46"]), "dport": R.choices([443, 80, 5222, 3478, 53, 4244], [60, 8, 10, 6, 12, 4])[0],
                        "up": R.randrange(500, 200000), "down": R.randrange(2000, 4000000), "cell": R.choice(cell_choices), "imei": L.IMEI.get(target, L.imei(6000 + int(target[-3:])))})
    return out


def main() -> None:
    root = Path(sys.argv[1] if len(sys.argv) > 1 else "data/story_v5")
    root.mkdir(parents=True, exist_ok=True)
    files: list[dict] = []

    def put(name: str, lines: list[str], rows: int, crlf: bool = False) -> None:
        L.w(root / name, lines, crlf)
        files.append({"file": name, "rows": rows})

    ev = {s: day_events(s, r[3], r[2]) for s, r in ROLES.items()}
    sim2 = [{**e, "target": L.SV_SIM2, "imsi": L.IMSI[L.SV_SIM2]} for e in day_events(L.SV, 20, [3]) if e["ts"] >= datetime(2026, 7, 25)]
    put(f"{L.SA}_1.csv", L.airtel26(ev[L.SA], f"Call Details of Mobile No '{L.SA}' from '01-Feb-2026' to '31-Jul-2026' "), len(ev[L.SA]))
    put(f"LEA00000000000000000301_VVM_{L.SJ}_300.csv", L.jio22(ev[L.SJ], L.SJ, True), len(ev[L.SJ]))
    put(f"{L.SV}_300000001_INC202608011000.csv", L.vi22(ev[L.SV], f"MSISDN : - 91{L.SV}"), len(ev[L.SV]), crlf=True)
    vv = sorted(ev[L.SV] + sim2, key=lambda e: e["ts"])
    put(f"{L.IMEI[L.SV]}_300000002_INC202608011001__Voice.csv", L.vi22(vv, f"IMEI : - {L.IMEI[L.SV]}", "ALLINDIA Report"), len(vv))
    put(f"{L.SB}_cdr.csv", L.bsnl(ev[L.SB], "MSISDN", L.SB), len(ev[L.SB]))
    da = dump(12000, 100000, "71100", [L.SA])
    put("404_70_1518_11004_20260720.csv", L.airtel26(da, "Call Details of CELL ID '404-70-1518-11004' from '20-Jul-2026 15:00:00' to '20-Jul-2026 17:00:00' "), len(da))
    dv = dump(8000, 200000, "72200", [L.SV])
    put(f"{L.CELLS[L.DUMP_CELL][2]}_300000003_INC202608011002_CH_1_1_H.csv", L.vi22(dv, f"CELLID : - {L.CELLS[L.DUMP_CELL][2]}"), len(dv))
    dj = dump(9000, 300000, "73300", [])
    put(f"LEA00000000000000000302_VVM_{L.CELLS[L.DUMP_CELL][1]}_301.csv", L.jio22(dj, L.CELLS[L.DUMP_CELL][1], False), len(dj))
    db = dump(3000, 400000, "74400", [])
    put(f"6000301_{L.CELLS[L.DUMP_CELL][3]}_20-JUL-26_20-JUL-26.csv", L.bsnl(db, "FIRST_CELL_ID", L.CELLS[L.DUMP_CELL][3]), len(db))
    sa = sessions(L.SA, range(31), 900, "106.0.0.10", 30000, [0, 1, 3])
    sa.append({**sa[0], "start": datetime(2026, 7, 20, 10, 5, 0), "end": datetime(2026, 7, 20, 10, 25, 0), "port": 40001})  # the session the platform reported
    sa.sort(key=lambda s: s["start"])
    put(f"IP {L.SA}.csv", L.airtel28(sa, f"Dynamic IPDR OF Mobile No : {L.SA} from 01-Jul-2026 00:00:00 to 31-Jul-2026 23:59:59"), len(sa))
    crowd = [x for k in range(400) for x in sessions(f"71{R.randrange(10**7, 10**8)}", range(19, 20), 120, "106.0.0.10", 20000, [0, 1, 3])]
    pub = sorted([x for x in sa if x["start"].date() == datetime(2026, 7, 20).date()] + crowd, key=lambda s: s["start"])
    put("public_ip4_106.0.0.10_20260720.csv", L.airtel28(pub, "Dynamic IPDR OF PUBLIC IP4 : 106.0.0.10 from 20-Jul-2026 00:00:00 to 20-Jul-2026 23:59:59"), len(pub))
    sj = sorted(sessions(L.SJ, range(31), 1800, "49.36.10.20", 20000, [1, 2]), key=lambda s: s["start"])
    put("10000301_10000302_0_1.csv", L.jio_ipdr(sj, "DOT35"), len(sj))
    sv = sorted(sessions(L.SV, range(31), 1200, "49.36.0.20", 30000, [3, 4]), key=lambda s: s["start"])
    put(f"{L.SV}_300000004_INC202608011003.csv", L.vil27(sv), len(sv))
    story = {"case": "CR-2026-0301", "title": "Sextortion calls and money mules, Jaipur", "period": ["01-02-2026", "31-07-2026"],
             "subjects": [{"value": s, "label": r[1], "operator": r[0]} for s, r in ROLES.items()],
             "handler": L.C1, "go_between": L.C2, "hand_over": {"at": "20-07-2026 15:00 to 17:00", "place": L.CELLS[L.DUMP_CELL][6]},
             "lookup": {"ip": "106.0.0.10", "port": 40001, "at": "20-07-2026 10:15:30", "subscriber": L.SA}, "files": files, "rows": sum(f["rows"] for f in files)}
    (root / "story.json").write_text(json.dumps(story, indent=1, ensure_ascii=False))
    print(f"{len(files)} files, {story['rows']:,} rows in {root}")


if __name__ == "__main__":
    main()
