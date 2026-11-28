"""Synthetic benchmark files: a 5 GB Airtel CDR (AIRTEL26) and a 1 GB Airtel IPDR (AIRTEL28), fake values only.

    backend/.venv/bin/python scripts/make_big_sample.py [out_dir] [--cdr-gb 5] [--ipdr-gb 1]
Writes <out>/bench_airtel26_5gb.csv and <out>/bench_airtel28_1gb.csv. Default out: ~/Library/Caches/anik-bench, outside the
repository: a synced Desktop folder (iCloud File Provider) re-reads every new file and halves the measured speed.
"""

from __future__ import annotations

import os
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
H26 = "Target No,Call Type,TOC,B Party No,LRN No,LRN TSP-LSA,Date,Time,Dur(s),First CGI Lat/Long,First CGI,Last CGI Lat/Long,Last CGI,SMSC No,Service Type,IMEI,IMSI,Call Fow No,Roam Nw,SW & MSC ID,IN TG,OUT TG,Vowifi First UE IP,Port1,Vowifi Last UE IP,Port2"
H28 = "MSISDN_userID,IMEI,IMSI,Downlink_Vol,Uplink_Vol,Event_Start_Time,Session_Start_Time,Session_End_Time,Pre_Post,Roaming_Circle,ICR_Operator_Name,Home_Circle,Source_Public_IPv4,Source_Public_IPv6,Source_Public_Port,Destination_IP4,Destination_IP6,Destination_Port,Source_Private_IPV4,Source_Handset_Port,Duration,Charging_ID,Access_Point_Name,PACO_GW_IP,2g/4g/5g,  CGI Latitude, CGI Longitude, CGI"  # noqa: E501  (exact header text)
T0 = datetime(2026, 1, 1)
DAYS = [(T0 + timedelta(days=d)) for d in range(365)]
D26 = [d.strftime("'%d/%m/%Y'") for d in DAYS]
D28 = [d.strftime("%d-%b-%Y") for d in DAYS]
TYPES = ["IN", "OUT", "OUT", "SMT", "SMO", "IN"]


def imei(k: int) -> str:
    """One handset per number, as in real records; one number in twenty changes handset half way through the file."""
    t = k % 997
    return f"3569{t:09d}{1 if t % 20 == 0 and (k // 70000) % 365 > 180 else 0}0"


def cdr(path: Path, size: int) -> int:
    n = 0
    with open(path, "w", buffering=16 * 1024 * 1024) as f:
        f.write(f"BHARTI AIRTEL LIMITED \n\nRAJASTHAN \n\nCall Details of Mobile No '7000100001' from '01-Jan-2026' to '31-Dec-2026' \n\n{H26}\n")
        while f.tell() < size:
            buf = []
            for k in range(n, n + 50000):
                ct = TYPES[k % 6]
                sms = ct in ("SMT", "SMO")
                cell = 10000 + k % 4000
                buf.append(f"'70001{k % 997:05d}',{ct},Pre,'70009{(k * 7919) % 100000:05d}',{'' if sms else '1234'},{'-' if sms else 'AIR-RJ'},{D26[(k // 70000) % 365]},"
                           f"{(k // 3000) % 24:02d}:{(k // 50) % 60:02d}:{k % 60:02d},{0 if sms else k % 900},26.{cell:06d}/75.{cell:06d},404-70-1518-{cell},"
                           f"26.{cell:06d}/75.{cell:06d},404-70-1518-{cell + 1},'-',{'SMS' if sms else 'Voice'},'{imei(k)}','40470{k % 997:010d}',-,AIR RJ,'9800000001',,,,,,\n")
            n += len(buf)
            f.write("".join(buf))
        f.write("\nThis is System generated report and needs no signature. Report generated on: 01-Jan-2027 10:00\n")
    return n


def ipdr(path: Path, size: int) -> int:
    n = 0
    with open(path, "w", buffering=16 * 1024 * 1024) as f:
        f.write(f"BHARTI AIRTEL LTD\n\nPan India\n\nDynamic IPDR OF Mobile No : 7000100001 from 01-Jan-2026 00:00:00 to 31-Dec-2026 23:59:59\n\n{H28}\n")
        while f.tell() < size:
            buf = []
            for k in range(n, n + 50000):
                day = D28[(k // 40000) % 365]
                t1 = f"{day} {(k // 2000) % 24:02d}:{(k // 30) % 60:02d}:{k % 60:02d}"
                t2 = f"{day} {(k // 2000) % 24:02d}:{(k // 30) % 60:02d}:{59 - k % 60:02d}"
                buf.append(f"70001{k % 997:05d},{imei(k)},40470{k % 997:010d},{k % 900000},{k % 90000},{t1},{t1},{t2},Pre,RAJASTHAN,,RAJASTHAN,106.0.{k % 250}.{k % 200},,"
                           f"{20000 + k % 40000},142.250.{k % 250}.{k % 100},,{(443, 80, 5222, 3478, 53)[k % 5]},10.{k % 250}.{k % 200}.1,{50000 + k % 9000},{k % 3600},{k},airtelgprs.com,100.64.0.1,4G,"
                           f"26.{k % 9000:06d},75.{k % 9000:06d},404-70-1518-{10000 + k % 4000}\n")
            n += len(buf)
            f.write("".join(buf))
        f.write("\n This is System generated report, and needs no signature.\n\n 01-Jan-2027 10:00:00\n")
    return n


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    out = Path(args[0]) if args else Path.home() / "Library" / "Caches" / "anik-bench"
    gb = lambda flag, d: float(sys.argv[sys.argv.index(flag) + 1]) if flag in sys.argv else d  # noqa: E731
    out.mkdir(parents=True, exist_ok=True)
    for name, fn, g in (("bench_airtel28_1gb.csv", ipdr, gb("--ipdr-gb", 1.0)), ("bench_airtel26_5gb.csv", cdr, gb("--cdr-gb", 5.0))):
        p = out / name
        if p.exists() and abs(p.stat().st_size - g * 1024**3) < 64 * 1024**2:
            print(f"{p} exists")
            continue
        t = time.time()
        n = fn(p, int(g * 1024**3))
        print(f"{p}: {n:,} rows, {os.path.getsize(p) / 1024**3:.2f} GB in {time.time() - t:.0f} s")


if __name__ == "__main__":
    main()
