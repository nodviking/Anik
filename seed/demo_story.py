"""The demo case: online extortion with morphed photos, Ajmer. Synthetic from end to end; no value is taken from any
real record. Files are written in the operators' own layouts (the 12 layouts of the organisers' index) and then
imported through the v5 pipeline exactly as an officer would (scripts/seed_demo_case.py).

Story. From June 2026 a caller (Suspect 1, Airtel) sends the complainant morphed photos and demands money. A handler
number every suspect calls (the hub) coordinates; Suspect 1 and Suspect 2 (Jio, the money mule) talk late at night;
Suspect 2 changes handset on 01-08-2026; Suspect 3's handset (Vodafone Idea) carries a new SIM from 15-08-2026;
Suspect 1 and Suspect 4 meet at one tower on 05-08-2026; Suspect 1's internet session behind a shared carrier
address sends the extortion message's link; just before the extortion message of 12-08-2026 21:40 Suspect 1 makes
a burst of calls. Every one of these is listed in seed/demo_facts.json and tested.

    python seed/demo_story.py <out_dir> [--scale 1.0]
Writes the files and story.json. --scale shrinks the background traffic (tests use 0.1); the planted patterns stay.
"""

from __future__ import annotations

import csv
import json
import random
import sys
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import synth_layouts as L  # noqa: E402  (header texts of the layouts)

CASE, TITLE = "CR-2026-0301", "Online extortion with morphed photos, Ajmer"
S = {"S1": "7001100001", "S2": "7001200002", "S3": "7001300003", "S4": "7001400004", "S5": "7001500005", "S6": "7001600006"}
V, HUB, S3_NEW_SIM, SHARED_COURIER = "7001900009", "7001800008", "7001300099", "7001700077"
OPERATOR = {"S1": "Airtel", "S2": "Jio", "S3": "Vodafone Idea", "S4": "Airtel", "S5": "Vodafone Idea", "S6": "BSNL", "V": "Jio"}
ROLES = {"S1": "Suspect 1, sends the threats", "S2": "Suspect 2, receives the money", "S3": "Suspect 3, handler", "S4": "Suspect 4, accomplice",
         "S5": "Suspect 5, accomplice", "S6": "Suspect 6, local contact", "V": "Complainant"}
START, END = datetime(2026, 6, 1), datetime(2026, 8, 31, 23, 59, 59)
DAYS = (END - START).days + 1
EXTORTION = datetime(2026, 8, 12, 21, 40, 0)
MEET = datetime(2026, 8, 5, 18, 20, 0)
SILENCE_START, SILENCE_END = datetime(2026, 8, 10, 13, 0, 0), datetime(2026, 8, 10, 18, 30, 0)
SWAP_S2, SWAP_S3 = datetime(2026, 8, 1), datetime(2026, 8, 15)
IP_AT, IP, PORT = datetime(2026, 8, 12, 21, 38, 10), "106.0.5.20", 41234
# Ajmer sites: (Airtel CGI, Jio cell, Vi CGI, BSNL hex, lat, lon, place). Synthetic positions and names.
CELLS = [("404-70-1402-21001", "405868B1C2D01", "404601000021001", "40459C7ED2000001", 26.4499, 74.6399, "Synthetic site 1, Vaishali Nagar, Ajmer"),
         ("404-70-1402-21002", "405868B1C2D02", "404601000021002", "40459C7ED2000002", 26.4691, 74.6378, "Synthetic site 2, Dargah Bazaar, Ajmer"),
         ("404-70-1402-21003", "405868B1C2D03", "404601000021003", "40459C7ED2000003", 26.4370, 74.6650, "Synthetic site 3, Adarsh Nagar, Ajmer"),
         ("404-70-1402-21004", "405868B1C2D04", "404601000021004", "40459C7ED2000004", 26.4900, 74.6200, "Synthetic site 4, Pushkar Road, Ajmer"),
         ("404-70-1402-21005", "405868B1C2D05", "404601000021005", "40459C7ED2000005", 26.4560, 74.6280, "Synthetic site 5, Panchsheel Nagar, Ajmer"),
         ("404-70-1402-21006", "405868B1C2D06", "404601000021006", "40459C7ED2000006", 26.5880, 74.8560, "Synthetic site 6, Kishangarh"),
         ("404-70-1402-21007", "405868B1C2D07", "404601000021007", "40459C7ED2000007", 26.4620, 74.6460, "Synthetic site 7, Ana Sagar Circular Road, Ajmer")]
MEET_CELL = 6
HOME = {"S1": [0, 4], "S2": [1, 2], "S3": [2, 3], "S4": [3, 5], "S5": [4, 5], "S6": [5, 0], "V": [1, 2]}  # nobody lives on the meeting site (6)
HOURS = [0.3, 0.15, 0.08, 0.05, 0.05, 0.1, 0.4, 1.0, 2, 3, 3.5, 3.5, 3.2, 3.2, 3, 3, 3.2, 3.5, 3.8, 3.5, 3, 2.2, 1.2, 0.6]

R = random.Random(20260412)


def imei(n: int) -> str:
    body = f"3570{n:010d}"
    total = 0
    for i, ch in enumerate(body):
        d = int(ch) * (2 if i % 2 else 1)
        total += d - 9 if d > 9 else d
    return body + str((10 - total % 10) % 10)


IMEI = {k: imei(100 + i) for i, k in enumerate([*S, "V"])}
S2_NEW_IMEI = imei(900)
SHARED_BACKUP_IMEI = imei(888)
IMSI = {k: f"40{40 + i}0000{i + 1:08d}" for i, k in enumerate([*S, "V"])}
NUM = {**S, "V": V}
POOL = [f"7{R.randrange(10**8, 10**9)}" for _ in range(6000)]  # everyday contacts of the whole town
# each person has their own contacts (family, shops, friends), with a little overlap with the next person's
MINE = {k: POOL[i * 700:i * 700 + 900] for i, k in enumerate(["S1", "S2", "S3", "S4", "S5", "S6", "V"])}
WEIGHTS = [1 / (i + 1) ** 0.9 for i in range(900)]


def ev(who: str, other: str, ts: datetime, cell: int, svc: str | None = None, direction: str | None = None, dur: int | None = None, imei_override: str | None = None) -> dict:
    """One call or SMS from the point of view of `who` (a key of NUM or a plain number for crowd rows)."""
    num = NUM.get(who, who)
    svc = svc or R.choice(["VOICE"] * 7 + ["SMS"] * 3)
    im = imei_override or IMEI.get(who, imei(5000 + int(num[-4:])))
    if not imei_override and who == "S2" and ts >= SWAP_S2:
        im = S2_NEW_IMEI
    return {"target": num, "other": other, "dir": direction or ("OUT" if R.random() < 0.5 else "IN"), "svc": svc, "ts": ts,
            "dur": dur if dur is not None else (0 if svc == "SMS" else R.randrange(8, 600)),
            "cell": cell, "cell_last": cell if R.random() < 0.7 else (cell + 1) % len(CELLS), "imei": im, "imsi": IMSI.get(who, "40470" + num[-10:])}


def background(who: str, per_day: float) -> list[dict]:
    out = []
    for d in range(DAYS):
        for _ in range(max(0, int(R.gauss(per_day, per_day * 0.25)))):
            ts = START + timedelta(days=d, hours=R.choices(range(24), HOURS)[0], minutes=R.randrange(60), seconds=R.randrange(60))
            out.append(ev(who, R.choices(MINE.get(who, POOL[:900]), WEIGHTS)[0], ts, R.choice(HOME[who])))
    return out


def plot(who: str) -> list[dict]:
    """The planted patterns, from `who`'s side."""
    out = []
    if who in S:  # 1. the hub: every suspect calls it, every week
        for d in range(2, DAYS, 7):
            out.append(ev(who, HUB, START + timedelta(days=d, hours=12, minutes=int(who[1]) * 5), HOME[who][0], svc="VOICE", direction="OUT"))
    if who in ("S1", "S2"):  # 2. night calls between Suspect 1 and Suspect 2
        other = S["S2"] if who == "S1" else S["S1"]
        for d in range(DAYS):
            t = START + timedelta(days=d, hours=23, minutes=10 + d % 40)
            out.append(ev(who, other, t, HOME[who][0], svc="VOICE", direction="OUT" if who == "S1" else "IN"))
    if who in ("S1", "S4"):  # 5. Suspect 1 and Suspect 4 on the same tower within 15 minutes
        out.append(ev(who, HUB if who == "S1" else POOL[3], MEET + timedelta(minutes=0 if who == "S1" else 9), MEET_CELL, svc="VOICE", direction="OUT"))
    if who == "S1":  # 7. a burst of calls in the half hour before the extortion message, then the message
        for k in range(15):
            out.append(ev(who, [HUB, S["S5"]][k % 2], EXTORTION - timedelta(minutes=29 - 2 * k), 0, svc="VOICE", direction="OUT"))
        out.append(ev(who, V, EXTORTION, 0, svc="SMS", direction="OUT"))
    if who == "V":
        out.append(ev(who, S["S1"], EXTORTION, 1, svc="SMS", direction="IN"))
    # F20: Sequential relay S1 -> S3 -> S2 within 45s on 4 August days, with S3 shifting cell on 2 days
    for d in (64, 71, 78, 85):
        t1 = START + timedelta(days=d, hours=10, minutes=15)
        t2 = t1 + timedelta(seconds=70)  # 25s e1 + 45s gap
        if who == "S1":
            out.append(ev("S1", S["S3"], t1, 0, svc="VOICE", direction="OUT", dur=25))
        elif who == "S3":
            out.append(ev("S3", S["S1"], t1, 2, svc="VOICE", direction="IN", dur=25))
            out.append(ev("S3", S["S2"], t2, 3 if d in (64, 71) else 2, svc="VOICE", direction="OUT", dur=35))
        elif who == "S2":
            out.append(ev("S2", S["S3"], t2, 1, svc="VOICE", direction="IN", dur=35))
    # F21: Boundary events framing the collective silence window (10 Aug 13:00-18:30 IST) for S1..S4
    if who in ("S1", "S2", "S3", "S4"):
        idx = int(who[1])
        out.append(ev(who, POOL[10 + idx], SILENCE_START - timedelta(minutes=8 - idx), HOME[who][0], svc="VOICE", direction="OUT", dur=20))
        out.append(ev(who, POOL[20 + idx], SILENCE_END + timedelta(minutes=4 + idx), HOME[who][0], svc="VOICE", direction="OUT", dur=20))
    # F22: Synchronized shared contact (S1, S2, S3 -> SHARED_COURIER within 4 min)
    if who in ("S1", "S2", "S3"):
        off = (int(who[1]) - 1) * 2
        for d in (65, 72, 79, 86):
            out.append(ev(who, SHARED_COURIER, START + timedelta(days=d, hours=16, minutes=off), HOME[who][0], svc="VOICE", direction="OUT", dur=30))
    # F23: Shared day/night Airtel cell (S4 on site 4 alongside S1) and shared backup IMEI (S4, S5)
    if who == "S4":
        for d in range(62, 90, 2):
            out.append(ev("S4", POOL[50 + d], START + timedelta(days=d, hours=11, minutes=20), 4, svc="VOICE", direction="OUT", dur=40))
    if who in ("S4", "S5"):
        for k in range(3):
            out.append(ev(who, POOL[100 + k], START + timedelta(days=80, hours=19, minutes=10 * k + int(who[1])), HOME[who][0], svc="VOICE", direction="OUT", dur=25, imei_override=SHARED_BACKUP_IMEI))
    return out


def cdr(who: str, per_day: float) -> list[dict]:
    evs = background(who, per_day) + plot(who)
    if who in ("S1", "S2", "S3", "S4"):
        evs = [e for e in evs if not (e["ts"] <= SILENCE_END and e["ts"] + timedelta(seconds=e["dur"]) >= SILENCE_START)]
    return sorted(evs, key=lambda e: e["ts"])


# ---------------------------------------------------------------------------------------------------- writers

def w(path: Path, lines: list[str], crlf: bool = False) -> None:
    path.write_bytes(("\r\n" if crlf else "\n").join(lines).encode() + (b"\r\n" if crlf else b"\n"))


d_ = lambda t, sep="/": t.strftime(f"%d{sep}%m{sep}%Y")  # noqa: E731


def airtel26(evs: list[dict], banner: str) -> list[str]:
    out = ["BHARTI AIRTEL LIMITED ", "", "RAJASTHAN ", "", banner, "", L.AIRTEL26_H]
    for e in evs:
        c, cl = CELLS[e["cell"]], CELLS[e["cell_last"]]
        sms = e["svc"] == "SMS"
        ct = ("SMO" if e["dir"] == "OUT" else "SMT") if sms else e["dir"]
        out.append(",".join([f"'{e['target']}'", ct, "Pre", f"'{e['other']}'", "" if sms else "1234", "-" if sms else "AIR-RJ", f"'{d_(e['ts'])}'", e["ts"].strftime("%H:%M:%S"),
                             str(e["dur"]), f"{c[4]:.6f}/{c[5]:.6f}", c[0], "" if sms else f"{cl[4]:.6f}/{cl[5]:.6f}", "---" if sms else cl[0], "'919800000000'" if sms else "'-'",
                             "SMS" if sms else "Voice", f"'{e['imei']}'", f"'{e['imsi']}'", "-", "AIR RJ", "'9800000001'", "", "", "", "", "", ""]))
    return out + ["", "This is System generated report and needs no signature. Report generated on: 01-Sep-2026 10:00"]


def airtel28(ss: list[dict], banner: str) -> list[str]:
    out = ["BHARTI AIRTEL LTD", "", "Pan India", "", banner, "", L.AIRTEL28_H]
    for s in ss:
        c = CELLS[s["cell"]]
        f = lambda t: t.strftime("%d-%b-%Y %H:%M:%S")  # noqa: E731
        v6 = ":" in s["pub"]
        out.append(",".join([s["target"], s["imei"] + "0", s["imsi"], str(s["down"]), str(s["up"]), f(s["start"]), f(s["start"]), f(s["end"]), "Pre", "RAJASTHAN", "", "RAJASTHAN",
                             "" if v6 else s["pub"], s["pub"] if v6 else "", str(s["port"]), "" if v6 else s["dst"], s["dst6"] if v6 else "", str(s["dport"]), "" if v6 else s["priv"],
                             str(s["pport"]), str(int((s["end"] - s["start"]).total_seconds())), str(R.randrange(10**9, 10**10)), "airtelgprs.com", "100.64.0.1", "4G",
                             f"{c[4]:.6f}", f"{c[5]:.6f}", c[0]]))
    return out + ["", " This is System generated report, and needs no signature.", "", " 01-Sep-2026 10:00:00"]


def airtel18(ss: list[dict], ip6: str) -> list[str]:
    out = ["BHARTI AIRTEL LTD", "", "Pan India", "", f"GPRS OF PRIVATE IP6 : {ip6} from 01-Aug-2026 00:00:00 to 31-Aug-2026 23:59:59", "",
           " Mobile No.,IP Address,IMEI,IMSI,Downlink Vol,Uplink Vol,Total Vol,Session Start Time,Session End Time, Pre/Post,Roaming Circle,2g/4g/5g,ICR Operator Name,Home Circle,IP,  CGI Latitude, CGI Longitude, CGI"]
    for s in ss:
        c = CELLS[s["cell"]]
        out.append(",".join([s["target"], "", s["imei"] + "0", s["imsi"], str(s["down"]), str(s["up"]), str(s["up"] + s["down"]), s["start"].strftime("%d-%b-%Y %H:%M:%S"),
                             s["end"].strftime("%d-%b-%Y %H:%M:%S"), "Pre", "RAJASTHAN", "4G", "", "RAJASTHAN", ip6, f"{c[4]:.6f}", f"{c[5]:.6f}", c[0]]))
    return out + ["", " This is System generated report, and needs no signature.", "", " 01-Sep-2026 10:00:00"]


DASH = "-" * 160


def vi_banner(key: str, report: str, frm: datetime, to: datetime, idx: int) -> list[str]:
    return [DASH, " " * 100 + "Vodafone Idea Call Data Records", DASH, key, f"Report Type :- {report}", f"From Date :- {frm:%d/%m/%Y %H:%M:%S}", f"Till Date :- {to:%d/%m/%Y %H:%M:%S}",
            f"Report Index :- RAJ_{idx:09d}", "Report Date :- 01-Sep-2026 10:00:00 AM", ""]


def vi22(evs: list[dict], key: str, report: str = "Main CDR Report", idx: int = 1) -> list[str]:
    out = vi_banner(key, report, START, END, idx) + [L.VI22_H, "-" * 255]
    for e in evs:
        c, cl = CELLS[e["cell"]], CELLS[e["cell_last"]]
        out.append(",".join(["91" + e["target"], "Outgoing" if e["dir"] == "OUT" else "Incoming", "PREPAID", "91" + e["other"], "1234", "Reliance Jio - Mobile-Rajasthan",
                             d_(e["ts"], "-"), e["ts"].strftime("%H:%M:%S"), str(e["dur"]), c[6].replace(",", " "), c[2], cl[6].replace(",", " "), cl[2], "-",
                             "SMS" if e["svc"] == "SMS" else "Voice", e["imei"], e["imsi"], "-", "Raj-Vodafone - INDIA", "919800000002", "-", "S10C10I"]))
    return out + ["", "Note :- This is a System generated Report.", "CALL_FORWARD :- Call Forward", "LRN :-Local Routing Number"]


def vil18(ss: list[dict], who: str) -> list[str]:
    out = vi_banner(f"MSISDN : - 91{NUM[who]}", "GPRS Report", datetime(2026, 8, 1), END, 7) + [
        "Target /A PARTY NUMBER,Type of Connection,Call date,Call Initiation Time,Call Duration,First BTS Location,First Cell Global Id,Service Type,IMEI,IMSI,MAC ID,IP Address,APN,Data Uplink Volume,Data Downlink Volume,RAT,Roaming Network/Circle ,GGSN ID",  # noqa: E501
        "-" * 255]
    for s in ss:
        c = CELLS[s["cell"]]
        out.append(",".join(["91" + NUM[who], "PREPAID", d_(s["start"], "-"), s["start"].strftime("%H:%M:%S"), str(int((s["end"] - s["start"]).total_seconds())), c[6].replace(",", " "), c[2],
                             "GPRS", s["imei"], s["imsi"], "-", s["pub"], "www", str(s["up"]), str(s["down"]), "4G Data", "VEL RAJASTHAN", "100.64.0.2", ""]))
    return out + ["", "Note :- This is a System generated Report."]


def vil27(ss: list[dict], who: str) -> list[str]:
    out = ["VIL Call Data Records", f"MSISDN:-91{NUM[who]}", "Report Type:-IPDR Report", "From Date:-2026-08-01", "From Time:-00:00:00", "Till Date:-2026-08-31", "Till Time:-23:59:59",
           "Ticket:-300000001_300000002_INC", "Report Date:-2026-09-01 10:00:00", "", "",
           "SR.NO.,IMSI,IMEI,MSISDN,MAC ID,Source IP,Source Port,Destination IP,Destination Port,Translated IP,Translated Port,First Cell ID-Name/Location,Session Start date & time,Session End date & time,Duration in sec,Data Volume Uplink,Data Volume Downlink,PGW IP address,Charging ID,Access Point Name,PDP Address IPv4,PDP Address IPv6,CGI-ld,RAT,PDP-type,ESIM,IP_TYPE"]  # noqa: E501
    f = lambda t: t.strftime("%d/%m/%Y %H:%M:%S")  # noqa: E731
    for k, s in enumerate(ss, 1):
        c = CELLS[s["cell"]]
        out.append(",".join([str(k), s["imsi"], s["imei"] + "0", "91" + NUM[who], '""', s["priv"], str(s["pport"]), s["dst"], str(s["dport"]), s["pub"], str(s["port"]), c[2], f(s["start"]),
                             f(s["end"]), str(int((s["end"] - s["start"]).total_seconds())), str(s["up"]), str(s["down"]), "100.64.0.3", str(10**9 + k), "www", s["priv"], "2402:3a80:0:0:0:0:0:1",
                             c[2], "4G", "IPv4v6", "N", "DYNAMIC"]))
    return out + ["", "Note :- This is a System generated Report."]


def jio_banner(inp: str, total: int, who: str | None, frm: datetime, to: datetime, ticket: int) -> list[str]:
    out = [f"Ticket Number :,LEA{ticket:020d}", f"Input Value (MSISDN/B PARTY/IMEI/IMSI/CELL ID) :,'{inp}'", f"Date Range :,{frm:%Y-%m-%d %H:%M:%S} to {to:%Y-%m-%d %H:%M:%S}",
           f"Total Records :,{total}", "Report Generated At :,'2026-09-01 10:00:00'", ","]
    if who:
        out += [f"MSISDN/IMSI:,'{IMSI[who]}'", f"Subscriber Name:,'Test Subscriber {who}'", "Father/Husband Name:,'Test Parent'",
                "Local Address:,' Plot 1 Synthetic Colony Ajmer RJ 305001'", "Circle:,'RAJASTHAN'", "SIM Activation Date:,'01-01-2025'", "Connection Type:,'Prepaid'", "Port in/out:,'-'", ","]
    return out + [""]


def jio22(evs: list[dict], inp: str, who: str | None, frm: datetime = START, to: datetime = END, ticket: int = 1) -> list[str]:
    out = jio_banner(inp, len(evs), who, frm, to, ticket) + [L.JIO22_H]
    for e in evs:
        c, cl = CELLS[e["cell"]], CELLS[e["cell_last"]]
        sms = e["svc"] == "SMS"
        out.append(",".join([f"'91{e['target']}'", e["dir"].lower(), "PREPAID", f"'91{e['other']}'", "", "", d_(e["ts"]), e["ts"].strftime("%H:%M:%S"), "" if sms else str(e["dur"]),
                             f'"{c[6]}"', f"'{c[1]}'", "" if sms else f'"{cl[6]}"', "" if sms else f"'{cl[1]}'", "'919800000003'" if sms else "", "P2P" if sms else "Voice",
                             f"'{e['imei']}'", f"'{e['imsi']}'", "", "RJ", "'rjctasp01.ims.mnc000.mcc000.3gppnetwork.org'", "", ""]))
    return out


def jio15(evs: list[dict], who: str) -> list[str]:
    out = jio_banner(NUM[who], len(evs), who, START, END, 2) + ["Calling Party Telephone Number,Called Party Telephone Number,Call Forwarding,LRN Called No,Call Date,Call Time,Call Termination Time,Call Duration,First Cell ID,Last Cell ID,Call Type,SMS Center Number,IMEI,IMSI,Roaming Circle Name"]  # noqa: E501
    for e in evs:
        a, b = (e["target"], e["other"]) if e["dir"] == "OUT" else (e["other"], e["target"])
        sms = e["svc"] == "SMS"
        ct = ("P2POUT" if e["dir"] == "OUT" else "P2P_SMSIN") if sms else ("a_out" if e["dir"] == "OUT" else "a_in")
        out.append(",".join([f"'91{a}'", f"'91{b}'", "", "", d_(e["ts"]), e["ts"].strftime("%H:%M:%S"), (e["ts"] + timedelta(seconds=e["dur"])).strftime("%H:%M:%S"),
                             "" if sms else str(e["dur"]), f"'{CELLS[e['cell']][1]}'", "" if sms else f"'{CELLS[e['cell_last']][1]}'", ct, "'919800000003'" if sms else "",
                             f"'{e['imei']}'", f"'{e['imsi']}'", "RJ"]))
    return out


def jio_ipdr(ss: list[dict], variant: str, who: str) -> list[str]:
    tail35 = ["DATE of Destination IP transaction (dd/MM/yyyy)", "Session Duration (Seconds)", "Data Volume Up Link", "Data Volume Down Link", "Roaming Circle Indicator", "Roaming Circle",
              "SIM Type", "Charging ID", "Tethering/Hotspot Indicator", "Protocol", "IST Time of Destination IP transaction (hh:mm:ss)"]
    cols = {"DOT35": L.SUBS5 + L.JIO_IPDR_COLS + tail35, "JIO30": L.JIO_IPDR_COLS + tail35,
            "DOT31": L.SUBS5 + L.JIO_IPDR_COLS + ["TIME1 (dd/MM/yyyy HH:mm:ss)", "Session Duration", "Data Volume Up Link", "Data Volume Down Link", "Roaming Circle Indicator", "Roaming Circle", "SIM Type"]}[variant]
    out = [",".join(cols)]
    df = {"DOT35": "%Y/%m/%d", "DOT31": "%d/%m/%Y", "JIO30": "%d-%m-%Y"}[variant]
    for k, s in enumerate(ss):
        v6 = ":" in s["pub"]
        base = ["91" + NUM[who], "91" + NUM[who], s["pub"] if v6 else s["priv"], "" if v6 else str(s["pport"]), "" if v6 else s["pub"], "" if v6 else str(s["port"]),
                s["dst6"] if v6 else s["dst"], str(s["dport"]), "Dynamic", s["start"].strftime("%H:%M:%S"), s["end"].strftime("%H:%M:%S"), s["start"].strftime(df), s["end"].strftime(df),
                s["imei"], s["imsi"], "2405:200:0:0::1", "jionet", CELLS[s["cell"]][1], CELLS[s["cell"]][1]]
        dur = str(int((s["end"] - s["start"]).total_seconds()))
        if variant == "DOT31":
            row = ["", "", "", "", ""] + base + [s["start"].strftime("%d/%m/%Y %H:%M:%S"), dur, str(s["up"]), str(s["down"]), "HOME", "Rajasthan", ""]
        else:
            tail = [s["start"].strftime(df), dur, str(s["up"]), str(s["down"]), "HOME", "Rajasthan", "", str(10**8 + k), "", "TCP" if s["dport"] != 53 else "UDP", s["start"].strftime("%H:%M:%S")]
            row = (["", "", "", "", ""] + base + tail) if variant == "DOT35" else (base + tail)
        out.append(",".join(row))
    return out


def bsnl(evs: list[dict], crit: str, val: str) -> list[str]:
    out = [f"Search Criteria : {crit}", f"Search Value : {val}", f"Start Date : {START:%d-%b-%Y}".upper().replace("START DATE", "Start Date"), f"End Date : {END:%d-%b-%Y}".upper().replace("END DATE", "End Date"), "", L.BSNL_H]
    q = lambda v: f'="{v}"'  # noqa: E731
    for e in evs:
        c, cl = CELLS[e["cell"]], CELLS[e["cell_last"]]
        desc = lambda x: f"{x[6].split(',')[0].replace(' ', '_')}_T2RJ00SYN;{x[4]:.6f};{x[5]:.5f}"  # noqa: E731
        out.append(",".join([q(e["target"]), q(e["dir"]), q("PP"), q(e["other"]), q("    "), q(""), q(e["ts"].strftime("%d-%b-%Y").upper()), q(e["ts"].strftime("%H:%M:%S")), str(e["dur"]),
                             q(desc(c)), q(c[3].lower()), q(desc(cl)), q(cl[3].lower()), q(""), q("SMS" if e["svc"] == "SMS" else "VOICE"), q(e["imei"]), q(e["imsi"]), q(""), q("Rajasthan"),
                             q("9800000004"), "ims.bsnl", "ims.bsnl"]))
    return out


# ---------------------------------------------------------------------------------------------------- traffic

def sessions(who_num: str, imei_: str, imsi_: str, days: range, per_day: float, pub: str, cells: list[int], v6: bool = False) -> list[dict]:
    out = []
    for d in days:
        for _ in range(max(1, int(R.gauss(per_day, per_day * 0.2)))):
            st = START + timedelta(days=d, hours=R.choices(range(24), HOURS)[0], minutes=R.randrange(60), seconds=R.randrange(60))
            out.append({"target": who_num, "imei": imei_, "imsi": imsi_, "start": st, "end": st + timedelta(seconds=R.randrange(20, 1800)),
                        "pub": (f"2401:4900:{R.randrange(1, 9999):x}:{R.randrange(1, 9999):x}::1" if v6 else pub), "port": R.randrange(20000, 60000),
                        "priv": f"10.{R.randrange(256)}.{R.randrange(256)}.{R.randrange(1, 255)}", "pport": R.randrange(30000, 60000),
                        "dst": R.choice(["157.240.1.35", "142.250.1.100", "13.33.1.20", "31.13.79.53"]), "dst6": "2a03:2880:f12f:83:face:b00c:0:25de",
                        "dport": R.choices([443, 80, 5222, 3478, 53, 4244], [60, 8, 10, 6, 12, 4])[0], "up": R.randrange(500, 200000), "down": R.randrange(2000, 4000000), "cell": R.choice(cells)})
    return sorted(out, key=lambda s: s["start"])


def dump(n: int, at: datetime, minutes: int, base: int, prefix: str, cell: int, include: list[tuple[str, datetime]]) -> list[dict]:
    out = []
    for k in range(n):
        e = ev(f"{prefix}{k:05d}", R.choice(POOL), at + timedelta(seconds=R.randrange(minutes * 60)), cell)
        e["imei"], e["imsi"] = imei(base + k), f"40{base % 97:02d}000{k:08d}"
        out.append(e)
    for who, t in include:
        out.append(ev(who, HUB if who == "S1" else POOL[3], t, cell, svc="VOICE", direction="OUT"))
    return sorted(out, key=lambda e: e["ts"])


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    scale = float(sys.argv[sys.argv.index("--scale") + 1]) if "--scale" in sys.argv else 1.0
    root = Path(args[0] if args else "seed/out")
    root.mkdir(parents=True, exist_ok=True)
    files: list[dict] = []

    def put(name: str, lines: list[str], layout: str, operator: str, kind: str, rows: int, crlf: bool = False) -> None:
        w(root / name, lines, crlf)
        files.append({"file": name, "layout": layout, "operator": operator, "kind": kind, "rows": rows})

    per = {"S1": 85, "S2": 60, "S3": 55, "S4": 45, "S5": 40, "S6": 30, "V": 25}
    ev_ = {k: cdr(k, per[k] * scale) for k in per}
    # S3's handset carries a new SIM from 15-08-2026: the IMEI-wise CDR shows both numbers
    sim2 = [{**e, "target": S3_NEW_SIM, "imsi": "404600000039999"} for e in background("S3", 20 * scale) if e["ts"] >= SWAP_S3]
    s3_until = [e for e in ev_["S3"] if e["ts"] < SWAP_S3]
    imei_s3 = sorted(s3_until + sim2, key=lambda e: e["ts"])
    put(f"{S['S1']}_1.csv", airtel26(ev_["S1"], f"Call Details of Mobile No '{S['S1']}' from '01-Jun-2026' to '31-Aug-2026' "), "AIRTEL26", "Airtel", "cdr", len(ev_["S1"]))
    put(f"{S['S4']}_1.csv", airtel26(ev_["S4"], f"Call Details of Mobile No '{S['S4']}' from '01-Jun-2026' to '31-Aug-2026' "), "AIRTEL26", "Airtel", "cdr", len(ev_["S4"]))
    put(f"LEA{3:020d}_VVM_{S['S2']}_301.csv", jio22(ev_["S2"], S["S2"], "S2", ticket=3), "DOT22", "Jio", "cdr", len(ev_["S2"]))
    put(f"LEA{4:020d}_VVM_{V}_302.csv", jio22(ev_["V"], V, "V", ticket=4), "DOT22", "Jio", "cdr", len(ev_["V"]))
    put(f"{S['S2']}.csv", jio15(ev_["S2"], "S2"), "DOT15", "Jio", "cdr", len(ev_["S2"]))
    put(f"{S['S3']}_300000001_INC202609011000.csv", vi22(ev_["S3"], f"MSISDN : - 91{S['S3']}", idx=1), "DOT22", "Vodafone Idea", "cdr", len(ev_["S3"]), crlf=True)
    put(f"{IMEI['S3']}_300000002_INC202609011001__Voice.csv", vi22(imei_s3, f"IMEI : - {IMEI['S3']}", "ALLINDIA Report", 2), "DOT22", "Vodafone Idea", "cdr", len(imei_s3))
    put(f"{S['S5']}_300000003_INC202609011002.csv", vi22(ev_["S5"], f"MSISDN : - 91{S['S5']}", idx=3), "DOT22", "Vodafone Idea", "cdr", len(ev_["S5"]))
    put(f"{S['S6']}_cdr.csv", bsnl(ev_["S6"], "MSISDN", S["S6"]), "BSNL22_XLQ", "BSNL", "cdr", len(ev_["S6"]))
    # tower dumps: the meeting hour at the site on Ana Sagar Circular Road (Airtel, Jio), the extortion hour at Vaishali Nagar (Vi, BSNL)
    da = dump(int(15000 * scale), MEET - timedelta(minutes=20), 60, 100000, "71100", MEET_CELL, [("S1", MEET), ("S4", MEET + timedelta(minutes=9))])
    put("404_70_1402_21007_20260805.csv", airtel26(da, f"Call Details of CELL ID '{CELLS[MEET_CELL][0]}' from '05-Aug-2026 18:00:00' to '05-Aug-2026 19:00:00' "), "AIRTEL26", "Airtel", "tower", len(da))
    dj = dump(int(12000 * scale), MEET - timedelta(minutes=20), 60, 200000, "72200", MEET_CELL, [])
    put(f"LEA{5:020d}_VVM_{CELLS[MEET_CELL][1]}_303.csv", jio22(dj, CELLS[MEET_CELL][1], None, MEET - timedelta(minutes=20), MEET + timedelta(minutes=40), 5), "DOT22", "Jio", "tower", len(dj))
    dv = dump(int(10000 * scale), EXTORTION - timedelta(minutes=40), 60, 300000, "73300", 0, [])
    put(f"{CELLS[0][2]}_300000004_INC202609011003_CH_1_1_H.csv", vi22(dv, f"CELLID : - {CELLS[0][2]}", idx=4), "DOT22", "Vodafone Idea", "tower", len(dv))
    db = dump(int(4000 * scale), EXTORTION - timedelta(minutes=40), 60, 400000, "74400", 0, [])
    put(f"6000401_{CELLS[0][3]}_12-AUG-26_12-AUG-26.csv", bsnl(db, "FIRST_CELL_ID", CELLS[0][3]), "BSNL22_XLQ", "BSNL", "tower", len(db))
    # internet sessions: August
    aug = range(61, 92)
    no_dark = lambda xs: [x for x in xs if not (x["start"] <= SILENCE_END and x["end"] >= SILENCE_START)]  # noqa: E731
    s1 = no_dark(sessions(S["S1"], IMEI["S1"], IMSI["S1"], aug, 1700 * scale, IP, HOME["S1"]))
    s1.append({**s1[0], "start": IP_AT - timedelta(minutes=8), "end": IP_AT + timedelta(minutes=5), "pub": IP, "port": PORT})  # the session the platform reported
    s1.sort(key=lambda s: s["start"])
    put(f"IP {S['S1']}.csv", airtel28(s1, f"Dynamic IPDR OF Mobile No : {S['S1']} from 01-Aug-2026 00:00:00 to 31-Aug-2026 23:59:59"), "AIRTEL28", "Airtel", "ipdr", len(s1))
    crowd = [x for k in range(int(650 * scale) or 1) for x in sessions(f"71{R.randrange(10**7, 10**8)}", imei(600000 + k), f"4047000{k:08d}", range(72, 73), 150, IP, [0, 1, 4])]
    pub = sorted([x for x in s1 if x["start"].date() == IP_AT.date()] + crowd, key=lambda s: s["start"])
    put(f"public_ip4_{IP}_20260812.csv", airtel28(pub, f"Dynamic IPDR OF PUBLIC IP4 : {IP} from 12-Aug-2026 00:00:00 to 12-Aug-2026 23:59:59"), "AIRTEL28", "Airtel", "ipdr", len(pub))
    s4 = no_dark(sessions(S["S4"], IMEI["S4"], IMSI["S4"], aug, 1200 * scale, "", HOME["S4"], v6=True))
    put(f"IP {S['S4']}.csv", airtel28(s4, f"Dynamic IPDR OF Mobile No : {S['S4']} from 01-Aug-2026 00:00:00 to 31-Aug-2026 23:59:59"), "AIRTEL28", "Airtel", "ipdr", len(s4))
    s4p = s4[:40]
    put("private_ip6_2401.4900.0021.0007.0000.0000.0000.0001_1.csv", airtel18(s4p, "2401:4900:0021:0007:0000:0000:0000:0001"), "AIRTEL18", "Airtel", "ipdr", len(s4p))
    s2 = no_dark(sessions(S["S2"], IMEI["S2"], IMSI["S2"], aug, 1900 * scale, "49.36.21.20", [1, 2]))
    for x in s2:
        x["imei"] = S2_NEW_IMEI
    put("10000401_10000402_0_1.csv", jio_ipdr(s2, "DOT35", "S2"), "DOT35", "Jio", "ipdr", len(s2))
    s2v6 = no_dark(sessions(S["S2"], S2_NEW_IMEI, IMSI["S2"], aug, 900 * scale, "", [1, 2], v6=True))
    put(f"10000403_1_10000404_CELL ID_IPDRNAT_{CELLS[1][1]}_20260801000000_20260831235959.csv", jio_ipdr(s2v6, "DOT31", "S2"), "DOT31", "Jio", "ipdr", len(s2v6))
    vv = sessions(V, IMEI["V"], IMSI["V"], aug, 700 * scale, "49.36.21.30", [1, 2])
    put("10000405_10000406_1_1.csv", jio_ipdr(vv, "JIO30", "V"), "JIO30", "Jio", "ipdr", len(vv))
    s3 = no_dark(sessions(S["S3"], IMEI["S3"], IMSI["S3"], aug, 900 * scale, "", [2, 3], v6=True))
    # Shared non-CGNAT /24 IP prefix (49.36.21.0/24) between S2 and S3
    s3_v4 = no_dark(sessions(S["S3"], IMEI["S3"], IMSI["S3"], range(62, 68), 2, "49.36.21.40", [2, 3]))
    s3 = sorted(s3 + s3_v4, key=lambda x: x["start"])
    put(f"{S['S3']}_300000005_INC202609011004.csv", vil18(s3, "S3"), "VIL18_GPRS", "Vodafone Idea", "ipdr", len(s3))
    s5 = sessions(S["S5"], IMEI["S5"], IMSI["S5"], aug, 2200 * scale, "49.36.0.40", HOME["S5"])
    put(f"{S['S5']}_300000006_INC202609011005.csv", vil27(s5, "S5"), "VIL27", "Vodafone Idea", "ipdr", len(s5))
    story = {"case": CASE, "title": TITLE, "period": ["01-06-2026", "31-08-2026"],
             "subjects": [{"key": k, "value": NUM[k], "label": ROLES[k], "operator": OPERATOR[k]} for k in [*S, "V"]],
             "files": files, "rows": sum(f["rows"] for f in files)}
    # the unit's tower list, as a DoT style CSV: every site except the last, so that one shows "position unknown"
    with open(root / "tower_list.csv", "w", newline="") as fh:
        tw = csv.writer(fh)
        tw.writerow(["Operator", "CGI", "Latitude", "Longitude", "Azimuth", "Site Address"])
        for i, site in enumerate(CELLS[:-1]):
            for op, cell in zip(("Airtel", "Jio", "Vodafone Idea", "BSNL"), site[:4], strict=True):
                tw.writerow([op, cell, site[4], site[5], (i * 60) % 360, site[6]])
    story["tower_list"] = "tower_list.csv"
    (root / "story.json").write_text(json.dumps(story, indent=1))
    print(f"{len(files)} files, {story['rows']:,} rows in {root}")


if __name__ == "__main__":
    main()
