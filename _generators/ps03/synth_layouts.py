"""Synthetic operator files in every layout of the organisers' index (SAMPLE_INDEX.csv), with fake numbers, names,
addresses, IMEIs and cells. The layouts (banner, header text, quoting, date and number formats, footers, line
endings) follow the shapes read from the organisers' sample; no value from it is used.

One small case runs through all files, so every analysis has something to find:
  subjects SA (Airtel), SJ (Jio), SV (Vodafone Idea), SB (BSNL); C1 is called by all four, C2 by SA and SJ;
  SA calls C1 at night; SJ changes handset on 15-07-2026; the IMEI of SV's handset later carries another SIM;
  a tower dump of 20-07-2026 15:00 to 17:00 on one cell finds SA and SV; Airtel CGNAT: public IP 106.0.0.10 is
  shared by three subscribers, and port 40001 at 20-07-2026 10:15:30 belongs to SA.

    python _generators/ps03/synth_layouts.py data/synthetic_v5
Writes the files and manifest.json (expected layout, kind and row count per file).
"""

from __future__ import annotations

import json
import random
import sys
from datetime import datetime, timedelta
from pathlib import Path

R = random.Random(20261128)
SA, SJ, SV, SB = "7000100001", "7000200002", "7000300003", "7000400004"
C1, C2, C3 = "7000900001", "7000900002", "7000900003"
SV_SIM2 = "7000300099"
OTHERS = [f"70009{n:05d}" for n in range(10, 60)]
START = datetime(2026, 7, 1)
CELLS = [  # (Airtel CGI, Jio cell, Vi CGI, BSNL hex, lat, lon, place)
    ("404-70-1518-11001", "405868A1B2C01", "404601000011001", "40459C7ED1000001", 26.9124, 75.7873, "Synthetic Tower 1, MI Road, Jaipur"),
    ("404-70-1518-11002", "405868A1B2C02", "404601000011002", "40459C7ED1000002", 26.8851, 75.8060, "Synthetic Tower 2, Malviya Nagar, Jaipur"),
    ("404-70-1518-11003", "405868A1B2C03", "404601000011003", "40459C7ED1000003", 26.9530, 75.7300, "Synthetic Tower 3, Jhotwara, Jaipur"),
    ("404-70-1518-11004", "405868A1B2C04", "404601000011004", "40459C7ED1000004", 26.4499, 74.6399, "Synthetic Tower 4, Vaishali Nagar, Ajmer"),
    ("404-70-1518-11005", "405868A1B2C05", "404601000011005", "40459C7ED1000005", 26.5880, 74.8560, "Synthetic Tower 5, Kishangarh"),
    ("404-70-1518-11006", "405868A1B2C06", "404601000011006", "40459C7ED1000006", 26.9000, 75.8200, "Synthetic Tower 6, Tonk Road, Jaipur"),
]
DUMP_CELL = 3  # Vaishali Nagar


def imei(n: int) -> str:
    body = f"3569{n:010d}"
    s = 0
    for i, ch in enumerate(body):
        d = int(ch) * (2 if i % 2 else 1)
        s += d - 9 if d > 9 else d
    return body + str((10 - s % 10) % 10)


IMEI = {SA: imei(1001), SJ: imei(2001), SV: imei(3001), SB: imei(4001)}
SJ_NEW = imei(2002)
IMSI = {SA: "404700000010001", SJ: "405860000020002", SV: "404600000030003", SB: "404590000040004", SV_SIM2: "404600000030099"}


def events(subject: str, n: int, home: list[int]) -> list[dict]:
    out = []
    for _ in range(n):
        day = R.randrange(31)
        hour = R.choice([8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21])
        ts = START + timedelta(days=day, hours=hour, minutes=R.randrange(60), seconds=R.randrange(60))
        other = R.choice([C1, C2, C3, *OTHERS] if subject in (SA, SJ) else [C1, C3, *OTHERS])
        out.append(_ev(subject, other, ts, R.choice(home)))
    if subject == SA:  # night calls to C1
        for d in range(0, 31, 2):
            out.append(_ev(subject, C1, START + timedelta(days=d, hours=23, minutes=R.randrange(50)), 1, svc="VOICE"))
    if subject in (SJ, SV, SB):  # every subject talks to C1
        for d in range(3, 31, 5):
            out.append(_ev(subject, C1, START + timedelta(days=d, hours=11), home[0], svc="VOICE"))
    if subject == SA:  # the hand over afternoon: SA in Ajmer on the dump cell
        for m in (5, 25, 50, 80):
            out.append(_ev(subject, C2, datetime(2026, 7, 20, 15, 0) + timedelta(minutes=m), DUMP_CELL, svc="VOICE"))
    if subject == SV:
        for m in (10, 40, 70):
            out.append(_ev(subject, C1, datetime(2026, 7, 20, 15, 0) + timedelta(minutes=m), DUMP_CELL, svc="VOICE"))
    for e in out:
        if subject == SJ and e["ts"] >= datetime(2026, 7, 15):
            e["imei"] = SJ_NEW
    out.sort(key=lambda e: e["ts"])
    return out


def _ev(subject: str, other: str, ts: datetime, cell: int, svc: str | None = None) -> dict:
    svc = svc or R.choice(["VOICE"] * 7 + ["SMS"] * 3)
    d = "OUT" if R.random() < 0.5 else "IN"
    return {"target": subject, "other": other, "dir": d, "svc": svc, "ts": ts, "dur": 0 if svc == "SMS" else R.randrange(5, 600),
            "cell": cell, "cell_last": cell if R.random() < 0.7 else (cell + 1) % len(CELLS), "imei": IMEI.get(subject, imei(9000 + int(subject[-3:]))),
            "imsi": IMSI.get(subject, "40400000" + subject[-7:])}


def dump_events(n_extra: int) -> list[dict]:
    """Everyone on the dump cell between 15:00 and 17:00 on 20-07-2026."""
    out = []
    for k in range(n_extra):
        t = datetime(2026, 7, 20, 15, 0) + timedelta(minutes=R.randrange(120), seconds=R.randrange(60))
        who = f"70008{k:05d}"
        out.append({**_ev(who, R.choice(OTHERS), t, DUMP_CELL), "imei": imei(7000 + k), "imsi": f"4047000{k:08d}"})
    for s in (SA, SV):
        for m in (5, 25, 50, 80) if s == SA else (10, 40, 70):
            out.append(_ev(s, C2 if s == SA else C1, datetime(2026, 7, 20, 15, 0) + timedelta(minutes=m), DUMP_CELL, svc="VOICE"))
    return sorted(out, key=lambda e: e["ts"])


def w(path: Path, lines: list[str], crlf: bool = False, final_newline: bool = True) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    nl = "\r\n" if crlf else "\n"
    path.write_bytes((nl.join(lines) + (nl if final_newline else "")).encode("utf-8"))


def dmy(t: datetime, sep: str = "/") -> str:
    return t.strftime(f"%d{sep}%m{sep}%Y")


# Layout writers -----------------------------------------------------------------------------------------------------

AIRTEL26_H = "Target No,Call Type,TOC,B Party No,LRN No,LRN TSP-LSA,Date,Time,Dur(s),First CGI Lat/Long,First CGI,Last CGI Lat/Long,Last CGI,SMSC No,Service Type,IMEI,IMSI,Call Fow No,Roam Nw,SW & MSC ID,IN TG,OUT TG,Vowifi First UE IP,Port1,Vowifi Last UE IP,Port2"


def airtel26(evs: list[dict], banner: str) -> list[str]:
    out = ["BHARTI AIRTEL LIMITED ", "", "RAJASTHAN ", "", banner, "", AIRTEL26_H]
    for e in evs:
        c, cl = CELLS[e["cell"]], CELLS[e["cell_last"]]
        ct = ("SMO" if e["dir"] == "OUT" else "SMT") if e["svc"] == "SMS" else e["dir"]
        out.append(",".join([f"'{e['target']}'", ct, "Pre", f"'{e['other']}'", "" if e["svc"] == "SMS" else "1234", "-" if e["svc"] == "SMS" else "AIR-RJ",
                             f"'{dmy(e['ts'])}'", e["ts"].strftime("%H:%M:%S"), str(e["dur"]), f"{c[4]:.6f}/{c[5]:.6f}", c[0],
                             "" if e["svc"] == "SMS" else f"{cl[4]:.6f}/{cl[5]:.6f}", "---" if e["svc"] == "SMS" else cl[0], "'919800000000'" if e["svc"] == "SMS" else "'-'",
                             "SMS" if e["svc"] == "SMS" else "Voice", f"'{e['imei']}'", f"'{e['imsi']}'", "-", "AIR RJ", "'9800000001'", "", "", "", "", "", ""]))
    out += ["", "This is System generated report and needs no signature. Report generated on: 01-Aug-2026 10:00"]
    return out


AIRTEL28_H = "MSISDN_userID,IMEI,IMSI,Downlink_Vol,Uplink_Vol,Event_Start_Time,Session_Start_Time,Session_End_Time,Pre_Post,Roaming_Circle,ICR_Operator_Name,Home_Circle,Source_Public_IPv4,Source_Public_IPv6,Source_Public_Port,Destination_IP4,Destination_IP6,Destination_Port,Source_Private_IPV4,Source_Handset_Port,Duration,Charging_ID,Access_Point_Name,PACO_GW_IP,2g/4g/5g,  CGI Latitude, CGI Longitude, CGI"  # noqa: E501  (exact header text)


def ipdr_sessions() -> list[dict]:
    """Airtel sessions: SA and two others behind the same CGNAT address 106.0.0.10."""
    out = []
    subs = [(SA, 40001), ("7000500005", 40002), ("7000500006", 40003)]
    for d in range(1, 31):
        for who, base in subs:
            for k in range(6):
                st = START + timedelta(days=d - 1, hours=8 + 2 * k, minutes=R.randrange(50))
                port = base + 10 * k
                if who == SA and d == 20 and k == 1:
                    st, port = datetime(2026, 7, 20, 10, 5, 0), 40001
                out.append({"target": who, "start": st, "end": st + timedelta(minutes=20), "pub": "106.0.0.10", "port": port, "priv": f"10.{d}.{k}.{base % 255}",
                            "pport": 50000 + k, "dst": R.choice(["157.240.1.35", "142.250.1.100", "13.33.1.20"]), "dport": R.choice([443, 443, 5222, 3478, 80, 53]),
                            "up": R.randrange(1000, 90000), "down": R.randrange(5000, 900000), "cell": R.choice([0, 1, 3]), "imei": IMEI.get(who, imei(5000 + base % 100))})
    return sorted(out, key=lambda s: s["start"])


def airtel28(ss: list[dict], banner: str) -> list[str]:
    out = ["BHARTI AIRTEL LTD", "", "Pan India", "", banner, "", AIRTEL28_H]
    for s in ss:
        c = CELLS[s["cell"]]
        f = lambda t: t.strftime("%d-%b-%Y %H:%M:%S")  # noqa: E731
        out.append(",".join([s["target"], s["imei"] + "0", IMSI.get(s["target"], "404700000099999"), str(s["down"]), str(s["up"]), f(s["start"]), f(s["start"]), f(s["end"]),
                             "Pre", "RAJASTHAN", "", "RAJASTHAN", s["pub"], "", str(s["port"]), s["dst"], "", str(s["dport"]), s["priv"], str(s["pport"]),
                             str(int((s["end"] - s["start"]).total_seconds())), str(R.randrange(10**9, 10**10)), "airtelgprs.com", "100.64.0.1", "4G",
                             f"{c[4]:.6f}", f"{c[5]:.6f}", c[0]]))
    out += ["", " This is System generated report, and needs no signature.", "", " 01-Aug-2026 10:00:00"]
    return out


def airtel18(ss: list[dict]) -> list[str]:
    out = ["BHARTI AIRTEL LTD", "", "Pan India", "", "GPRS OF PRIVATE IP6 : 2401:4900:0000:0000:0000:0000:f000:0001 from 20-Jul-2026 00:00:00 to 21-Jul-2026 00:00:00", "",
           " Mobile No.,IP Address,IMEI,IMSI,Downlink Vol,Uplink Vol,Total Vol,Session Start Time,Session End Time, Pre/Post,Roaming Circle,2g/4g/5g,ICR Operator Name,Home Circle,IP,  CGI Latitude, CGI Longitude, CGI"]
    for s in ss:
        c = CELLS[s["cell"]]
        out.append(",".join([s["target"], s["pub"], s["imei"] + "0", "404700000010001", str(s["down"]), str(s["up"]), str(s["up"] + s["down"]),
                             s["start"].strftime("%d-%b-%Y %H:%M:%S"), s["end"].strftime("%d-%b-%Y %H:%M:%S"), "Pre", "RAJASTHAN", "4G", "", "RAJASTHAN",
                             "2401:4900:0000:0000:0000:0000:f000:0001", f"{c[4]:.6f}", f"{c[5]:.6f}", c[0]]))
    out += ["", " This is System generated report, and needs no signature.", "", " 01-Aug-2026 10:00:00"]
    return out


DASH = "-" * 160
VI22_H = "Target /A PARTY NUMBER,CALL_TYPE,Type of Connection,B PARTY NUMBER,LRN- B Party Number,Translation of LRN,Call date,Call Initiation Time,Call Duration,First BTS Location,First Cell Global Id,Last BTS Location,Last Cell Global Id,SMS Centre Number,Service Type,IMEI,IMSI,Call Forwarding Number,Roaming Network/Circle,MSC ID,In TG ,Out TG "  # noqa: E501  (exact header text)


def vi22(evs: list[dict], key: str, report: str = "Main CDR Report") -> list[str]:
    out = [DASH, " " * 100 + "Vodafone Idea Call Data Records", DASH, key, f"Report Type :- {report}", "From Date :- 01/07/2026 00:00:00", "Till Date :- 31/07/2026 23:59:59",
           "Report Index :- RAJ_100000001", "Report Date :- 01-Aug-2026 10:00:00 AM", "", VI22_H, "-" * 255]
    for e in evs:
        c, cl = CELLS[e["cell"]], CELLS[e["cell_last"]]
        out.append(",".join(["91" + e["target"], "Outgoing" if e["dir"] == "OUT" else "Incoming", "PREPAID", "91" + e["other"], "1234", "Reliance Jio - Mobile-Rajasthan",
                             dmy(e["ts"], "-"), e["ts"].strftime("%H:%M:%S"), str(e["dur"]), c[6].replace(",", " "), c[2], cl[6].replace(",", " "), cl[2],
                             "-", "SMS" if e["svc"] == "SMS" else "Voice", e["imei"], e["imsi"], "-", "Raj-Vodafone - INDIA", "919800000002", "-", "S10C10I"]))
    out += ["", "Note :- This is a System generated Report.", "CALL_FORWARD :- Call Forward", "LRN :-Local Routing Number"]
    return out


def vil18(ss: list[dict]) -> list[str]:
    out = [DASH, " " * 100 + "Vodafone Idea Call Data Records", DASH, f"MSISDN : - 91{SV}", "Report Type :- GPRS Report", "From Date :- 01/07/2026 00:00:00",
           "Till Date :- 31/07/2026 23:59:59", "Report Index :- RAJ_100000002", "Report Date :- 01-Aug-2026 10:00:00 AM", "",
           "Target /A PARTY NUMBER,Type of Connection,Call date,Call Initiation Time,Call Duration,First BTS Location,First Cell Global Id,Service Type,IMEI,IMSI,MAC ID,IP Address,APN,Data Uplink Volume,Data Downlink Volume,RAT,Roaming Network/Circle ,GGSN ID",
           "-" * 255]
    for s in ss:
        c = CELLS[s["cell"]]
        out.append(",".join(["91" + SV, "PREPAID", dmy(s["start"], "-"), s["start"].strftime("%H:%M:%S"), str(int((s["end"] - s["start"]).total_seconds())), c[6].replace(",", " "), c[2],
                             "GPRS", IMEI[SV], IMSI[SV], "-", "2402:3a80:0000:0000:0000:0000:0000:00" + f"{s['pport'] % 100:02d}", "www", str(s["up"]), str(s["down"]), "4G Data", "VEL RAJASTHAN", "100.64.0.2", ""]))
    out += ["", "Note :- This is a System generated Report."]
    return out


def vil27(ss: list[dict]) -> list[str]:
    out = ["VIL Call Data Records", f"MSISDN:-91{SV}", "Report Type:-IPDR Report", "From Date:-2026-07-01", "From Time:-00:00:00", "Till Date:-2026-07-31", "Till Time:-23:59:59",
           "Ticket:-100000001_100000002_INC", "Report Date:-2026-08-01 10:00:00", "", "",
           "SR.NO.,IMSI,IMEI,MSISDN,MAC ID,Source IP,Source Port,Destination IP,Destination Port,Translated IP,Translated Port,First Cell ID-Name/Location,Session Start date & time,Session End date & time,Duration in sec,Data Volume Uplink,Data Volume Downlink,PGW IP address,Charging ID,Access Point Name,PDP Address IPv4,PDP Address IPv6,CGI-ld,RAT,PDP-type,ESIM,IP_TYPE"]  # noqa: E501  (exact header text)
    for k, s in enumerate(ss, 1):
        c = CELLS[s["cell"]]
        f = lambda t: t.strftime("%d/%m/%Y %H:%M:%S")  # noqa: E731
        out.append(",".join([str(k), IMSI[SV], IMEI[SV] + "0", "91" + SV, '""', f"10.20.{k % 250}.{s['pport'] % 250}", str(s["pport"]), s["dst"], str(s["dport"]), "49.36.0.20", str(30000 + k),
                             c[2], f(s["start"]), f(s["end"]), str(int((s["end"] - s["start"]).total_seconds())), str(s["up"]), str(s["down"]), "100.64.0.3", str(10**9 + k), "www",
                             f"10.20.{k % 250}.{s['pport'] % 250}", "2402:3a80:0:0:0:0:0:1", c[2], "4G", "IPv4v6", "N", "DYNAMIC"]))
    out += ["", "Note :- This is a System generated Report."]
    return out


JIO22_H = "Target / A Party Number,Call Type (In/Out),Type of Connection,B Party Number,LRN Called No,LRN Operator Name with LSA,Call Date,Call Time,Call Duration,First BTS Location-Address,First Cell ID,Last BTS Location-Address,Last Cell ID,SMS Center Number,Service Type (Voice/SMS),IMEI,IMSI,Call Forwarding Number,Roaming Circle Name,Switch ID / MSC ID,In TG,Out TG"  # noqa: E501  (exact header text)


def jio_banner(inp: str, total: int, subscriber: bool) -> list[str]:
    out = ["Ticket Number :,LEA00000000000000000001", f"Input Value (MSISDN/B PARTY/IMEI/IMSI/CELL ID) :,'{inp}'", "Date Range :,2026-07-01 00:00:00 to 2026-07-31 23:59:59",
           f"Total Records :,{total}", "Report Generated At :,'2026-08-01 10:00:00'", ","]
    if subscriber:
        out += [f"MSISDN/IMSI:,'{IMSI[SJ]}'", "Subscriber Name:,'Test Person J'", "Father/Husband Name:,'Test Parent J'",
                "Local Address:,' Plot 1 Synthetic Nagar Jaipur RJ 302001'", "Circle:,'RAJASTHAN'", "SIM Activation Date:,'01-01-2025'", "Connection Type:,'Prepaid'", "Port in/out:,'-'", ","]
    return out + [""]


def jio22(evs: list[dict], inp: str, subscriber: bool) -> list[str]:
    out = jio_banner(inp, len(evs), subscriber) + [JIO22_H]
    for e in evs:
        c, cl = CELLS[e["cell"]], CELLS[e["cell_last"]]
        sms = e["svc"] == "SMS"
        out.append(",".join([f"'91{e['target']}'", e["dir"].lower(), "PREPAID", f"'91{e['other']}'", "", "", dmy(e["ts"]), e["ts"].strftime("%H:%M:%S"), "" if sms else str(e["dur"]),
                             f'"{c[6]}"', f"'{c[1]}'", "" if sms else f'"{cl[6]}"', "" if sms else f"'{cl[1]}'", "'919800000003'" if sms else "", "P2P" if sms else "Voice",
                             f"'{e['imei']}'", f"'{e['imsi']}'", "", "RJ", "'rjctasp01.ims.mnc000.mcc000.3gppnetwork.org'", "", ""]))
    return out


def jio15(evs: list[dict]) -> list[str]:
    out = jio_banner(SJ, len(evs), True) + ["Calling Party Telephone Number,Called Party Telephone Number,Call Forwarding,LRN Called No,Call Date,Call Time,Call Termination Time,Call Duration,First Cell ID,Last Cell ID,Call Type,SMS Center Number,IMEI,IMSI,Roaming Circle Name"]
    for e in evs:
        a, b = (e["target"], e["other"]) if e["dir"] == "OUT" else (e["other"], e["target"])
        sms = e["svc"] == "SMS"
        ct = ("P2POUT" if e["dir"] == "OUT" else "P2P_SMSIN") if sms else ("a_out" if e["dir"] == "OUT" else "a_in")
        out.append(",".join([f"'91{a}'", f"'91{b}'", "", "", dmy(e["ts"]), e["ts"].strftime("%H:%M:%S"), (e["ts"] + timedelta(seconds=e["dur"])).strftime("%H:%M:%S"),
                             "" if sms else str(e["dur"]), f"'{CELLS[e['cell']][1]}'", "" if sms else f"'{CELLS[e['cell_last']][1]}'", ct, "'919800000003'" if sms else "",
                             f"'{e['imei']}'", f"'{e['imsi']}'", "RJ"]))
    return out


JIO_IPDR_COLS = ["Landline/MSISDN/MDN/Leased Circuit ID for Internet Access", "User Id for internet Access based on authentication", "Source IP Address", "Source Port",
                 "Translated IP Address", "Translated Port", "Destination IP Address", "Destination Port", "Static/Dynamic IP Address Allocation",
                 "IST Start Time of Public IP address allocation (hh:mm:ss)", "IST End Time of Public IP address allocation (hh:mm:ss)",
                 "Start Date of Public IP Address allocation (dd/mm/yyyy)", "End Date of Public IP address allocation (dd/mm/yyyy)",
                 "Source MAC-ID Address/Other device Identification number", "IMSI", "PGW IP address", "Access Point Name", "First CELL ID", "Last CELL ID"]
SUBS5 = ["Name of Person/Organization", "Address", "Contact No.", "Alternate Contact No.", "E-mail Address"]


def jio_ipdr(ss: list[dict], variant: str) -> list[str]:
    if variant == "DOT35":
        cols = SUBS5 + JIO_IPDR_COLS + ["DATE of Destination IP transaction (dd/MM/yyyy)", "Session Duration (Seconds)", "Data Volume Up Link", "Data Volume Down Link",
                                        "Roaming Circle Indicator", "Roaming Circle", "SIM Type", "Charging ID", "Tethering/Hotspot Indicator", "Protocol", "IST Time of Destination IP transaction (hh:mm:ss)"]
    elif variant == "DOT31":
        cols = SUBS5 + JIO_IPDR_COLS + ["TIME1 (dd/MM/yyyy HH:mm:ss)", "Session Duration", "Data Volume Up Link", "Data Volume Down Link", "Roaming Circle Indicator", "Roaming Circle", "SIM Type"]
    else:
        cols = JIO_IPDR_COLS + ["DATE of Destination IP transaction (dd/MM/yyyy)", "Session Duration (Seconds)", "Data Volume Up Link", "Data Volume Down Link",
                                "Roaming Circle Indicator", "Roaming Circle", "SIM Type", "Charging ID", "Tethering/Hotspot Indicator", "Protocol", "IST Time of Destination IP transaction (hh:mm:ss)"]
    out = [",".join(cols)]
    for k, s in enumerate(ss):
        df = "%Y/%m/%d" if variant == "DOT35" else "%d/%m/%Y" if variant == "DOT31" else "%d-%m-%Y"
        base = ["91" + SJ, "91" + SJ, f"2409:4052:0:{k % 9999:x}::1", str(s["pport"]), "49.36.10.20", str(20000 + k), s["dst"], str(s["dport"]), "Dynamic",
                s["start"].strftime("%H:%M:%S"), s["end"].strftime("%H:%M:%S"), s["start"].strftime(df), s["end"].strftime(df), SJ_NEW if s["start"] >= datetime(2026, 7, 15) else IMEI[SJ],
                IMSI[SJ], "2405:200:0:0::1", "jionet", CELLS[s["cell"]][1], CELLS[s["cell"]][1]]
        dur = str(int((s["end"] - s["start"]).total_seconds()))
        if variant == "DOT31":
            row = ["", "", "", "", ""] + base + [s["start"].strftime("%d/%m/%Y %H:%M:%S"), dur, str(s["up"]), str(s["down"]), "HOME", "Rajasthan", ""]
        else:
            tail = [s["start"].strftime(df), dur, str(s["up"]), str(s["down"]), "HOME", "Rajasthan", "", str(10**8 + k), "", "TCP" if s["dport"] != 53 else "UDP", s["start"].strftime("%H:%M:%S")]
            row = (["", "", "", "", ""] + base + tail) if variant == "DOT35" else (base + tail)
        out.append(",".join(row))
    return out


BSNL_H = "Target/A-Party Number,Call_Type,Type_Of_Conn,B_Party Number,LRN_B_Party_No,LRN_DESCRIPTION,Call_Date,Call_Initiation_Time(CIT),Call_Duration,First_Cell_Desc,First_Cell_id,Last_Cell_Desc,Last_Cell_ID,SMSC_No,Service_Type,IMEI,IMSI,Call_FOW_No,Circle_NW,MSC_ID,IN_TG,OUT_TG"  # noqa: E501  (exact header text)


def bsnl(evs: list[dict], crit: str, val: str) -> list[str]:
    out = [f"Search Criteria : {crit}", f"Search Value : {val}", "Start Date : 01-JUL-2026", "End Date : 31-JUL-2026", "", BSNL_H]
    for e in evs:
        c, cl = CELLS[e["cell"]], CELLS[e["cell_last"]]
        desc = lambda x: f"{x[6].split(',')[0].replace(' ', '_')}_T2RJ00SYN;{x[4]:.6f};{x[5]:.5f}"  # noqa: E731
        q = lambda v: f'="{v}"'  # noqa: E731
        out.append(",".join([q(e["target"]), q(e["dir"]), q("PP"), q(e["other"]), q("    "), q(""), q(e["ts"].strftime("%d-%b-%Y").upper()), q(e["ts"].strftime("%H:%M:%S")), str(e["dur"]),
                             q(desc(c)), q(c[3].lower()), q(desc(cl)), q(cl[3].lower()), q(""), q("SMS" if e["svc"] == "SMS" else "VOICE"), q(e["imei"]), q(e["imsi"]), q(""), q("Rajasthan"),
                             q("9800000004"), "ims.bsnl", "ims.bsnl"]))
    return out


def main() -> None:
    root = Path(sys.argv[1] if len(sys.argv) > 1 else "data/synthetic_v5")
    root.mkdir(parents=True, exist_ok=True)
    man: list[dict] = []

    def put(name: str, lines: list[str], layout: str, operator: str, kind: str, rows: int, crlf: bool = False) -> None:
        w(root / name, lines, crlf)
        man.append({"file": name, "layout": layout, "operator": operator, "kind": kind, "rows": rows})

    a, j, v, b = events(SA, 420, [0, 1, 5]), events(SJ, 380, [1, 2]), events(SV, 360, [3, 4]), events(SB, 200, [2, 5])
    v2 = [{**e, "target": SV_SIM2, "imsi": IMSI[SV_SIM2]} for e in events(SV, 40, [3]) if e["ts"] >= datetime(2026, 7, 25)]
    dump = dump_events(140)
    ss = ipdr_sessions()
    sa_ss = [s for s in ss if s["target"] == SA]
    put(f"{SA}_1.csv", airtel26(a, f"Call Details of Mobile No '{SA}' from '01-Jul-2026' to '31-Jul-2026' "), "AIRTEL26", "Airtel", "cdr", len(a))
    put("404_70_1518_11004_01.csv", airtel26([e for e in dump], "Call Details of CELL ID '404-70-1518-11004' from '20-Jul-2026 15:00:00' to '20-Jul-2026 17:00:00' "), "AIRTEL26", "Airtel", "tower", len(dump))
    put(f"IP {SA}.csv", airtel28(sa_ss, f"Dynamic IPDR OF Mobile No : {SA} from 01-Jul-2026 00:00:00 to 31-Jul-2026 23:59:59"), "AIRTEL28", "Airtel", "ipdr", len(sa_ss))
    day20 = [s for s in ss if s["start"].date() == datetime(2026, 7, 20).date()]
    put("public_ip4_106.0.0.10_1.csv", airtel28(day20, "Dynamic IPDR OF PUBLIC IP4 : 106.0.0.10 from 20-Jul-2026 00:00:00 to 20-Jul-2026 23:59:59"), "AIRTEL28", "Airtel", "ipdr", len(day20))
    put("private_ip6_2401.4900.0000.0000.0000.0000.f000.0001_1.csv", airtel18(day20[:12]), "AIRTEL18", "Airtel", "ipdr", 12)
    vv = sorted(v + v2, key=lambda e: e["ts"])
    put(f"{SV}_100000001_INC202608011000.csv", vi22(v, f"MSISDN : - 91{SV}"), "DOT22", "Vodafone Idea", "cdr", len(v), crlf=True)
    put(f"{IMEI[SV]}_100000003_INC202608011002__Voice.csv", vi22(vv, f"IMEI : - {IMEI[SV]}", "ALLINDIA Report"), "DOT22", "Vodafone Idea", "cdr", len(vv))
    vd = [e for e in dump if e["target"] in (SV,)] + [{**e, "target": f"70007{k:05d}", "imei": imei(7500 + k), "imsi": f"4046000{k:08d}"} for k, e in enumerate(dump[:60])]
    vd.sort(key=lambda e: e["ts"])
    put(f"{CELLS[DUMP_CELL][2]}_100000004_INC202608011003_CH_1_1_H.csv", vi22(vd, f"CELLID : - {CELLS[DUMP_CELL][2]}"), "DOT22", "Vodafone Idea", "tower", len(vd))
    vs = [{**s, "target": SV} for s in ss[:200]]
    put(f"{SV}_100000005_INC202608011004.csv", vil18(vs), "VIL18_GPRS", "Vodafone Idea", "ipdr", len(vs))
    put(f"{SV}_100000006_INC202608011005.csv", vil27(vs[:150]), "VIL27", "Vodafone Idea", "ipdr", 150)
    put(f"LEA00000000000000000001_VVM_{SJ}_100.csv", jio22(j, SJ, True), "DOT22", "Jio", "cdr", len(j))
    jd = [{**e, "target": f"70005{k:05d}", "imei": imei(7700 + k), "imsi": f"4058600{k:08d}"} for k, e in enumerate(dump[:80])]
    put(f"LEA00000000000000000002_VVM_{CELLS[DUMP_CELL][1]}_101.csv", jio22(jd, CELLS[DUMP_CELL][1], False), "DOT22", "Jio", "tower", len(jd))
    put(f"{SJ}.csv", jio15(j), "DOT15", "Jio", "cdr", len(j))
    js = [{**s, "target": SJ} for s in ss[:240]]
    put("10000001_10000002_0_1.csv", jio_ipdr(js, "DOT35"), "DOT35", "Jio", "ipdr", len(js))
    put("10000003_1_10000004_CELL ID_IPDRNAT_405868A1B2C01_20260701000000_20260731235959.csv", jio_ipdr(js[:180], "DOT31"), "DOT31", "Jio", "ipdr", 180)
    put("10000005_10000006_1_1.csv", jio_ipdr(js[:160], "JIO30"), "JIO30", "Jio", "ipdr", 160)
    put(f"{SB}_cdr.csv", bsnl(b, "MSISDN", SB), "BSNL22_XLQ", "BSNL", "cdr", len(b))
    bd = [{**e, "target": f"70006{k:05d}", "imei": imei(7900 + k), "imsi": f"4045900{k:08d}"} for k, e in enumerate(dump[:50])]
    put(f"6000001_{CELLS[DUMP_CELL][3]}_20-JUL-26_20-JUL-26.csv", bsnl(bd, "FIRST_CELL_ID", CELLS[DUMP_CELL][3]), "BSNL22_XLQ", "BSNL", "tower", len(bd))
    expect = {"subjects": {"SA": SA, "SJ": SJ, "SV": SV, "SB": SB}, "common_all": C1, "common_sa_sj": C2, "sj_imeis": [IMEI[SJ][:14], SJ_NEW[:14]], "sv_imei": IMEI[SV][:14],
              "sv_sim2": SV_SIM2, "dump_cell_airtel": CELLS[DUMP_CELL][0], "cgnat_ip": "106.0.0.10", "lookup": {"ip": "106.0.0.10", "port": 40001, "at": "2026-07-20 10:15:30", "subscriber": SA}}
    (root / "manifest.json").write_text(json.dumps({"files": man, "expect": expect}, indent=1))
    print(f"{len(man)} files in {root}")


if __name__ == "__main__":
    main()
