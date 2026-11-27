"""Loads the operator files of a case into normalised Polars frames.

Every row keeps file_id and row_no so any figure can be traced to the row as received.
Times are stored as naive IST wall-clock datetimes; operator files given in UTC are converted on load.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from datetime import datetime, timedelta
from functools import lru_cache
from pathlib import Path

import polars as pl

DATA = Path(os.environ.get("TRINETRA_FIXTURE_DIR") or Path(__file__).resolve().parents[2] / "data")
IST = timedelta(hours=5, minutes=30)
FILES = {
    "F-0001": "cell_tower_list.csv",
    "F-0002": "suspectA_operatorX.csv",
    "F-0003": "suspectB_operatorY.xlsx",
    "F-0004": "suspectC_operatorX.csv",
    "F-0005": "ipdr_sessions.csv",
    "F-0009": "ipdr_operatorY_cgnat_49.36.112.12.csv",
    "F-0010": "ipdrA_operatorX.csv",
    "F-0011": "numberD_operatorX.csv",
    "F-0012": "numberE_operatorX.csv",
}
CDR_X = {"F-0002": "A", "F-0004": "C", "F-0011": "D", "F-0012": "E"}
TYPE_X = {"MOC": "MO", "MTC": "MT", "SMSMO": "SMS-O", "SMSMT": "SMS-T"}
TYPE_Y = {"Outgoing": "MO", "Incoming": "MT", "SMS Out": "SMS-O", "SMS In": "SMS-T"}
PERIOD = (datetime(2026, 9, 1), datetime(2026, 10, 31, 23, 59, 59))


def e164(raw: str) -> str:
    d = "".join(ch for ch in str(raw) if ch.isdigit())
    if len(d) == 12 and d.startswith("91"):
        d = d[2:]
    if len(d) == 11 and d.startswith("0"):
        d = d[1:]
    return "+91" + d if len(d) == 10 else ""


@dataclass(frozen=True)
class CaseFrames:
    cdr: pl.DataFrame
    ipdr: pl.DataFrame
    towers: pl.DataFrame
    subjects: dict[str, str]


def _cdr_x(file_id: str, letter: str, target: str) -> pl.DataFrame:
    df = pl.read_csv(DATA / FILES[file_id], infer_schema_length=0).with_row_index("i")
    out = df.select(
        pl.lit(file_id).alias("file_id"),
        (pl.col("i") + 2).cast(pl.Int32).alias("row_no"),
        pl.lit(letter).alias("subject"),
        pl.col("CALL_TYPE").replace_strict(TYPE_X, default="MO").alias("call_type"),
        pl.col("CALLING_NO"), pl.col("CALLED_NO"),
        pl.col("CALL_DATE_TIME").str.strptime(pl.Datetime, "%d-%m-%Y %H:%M:%S", strict=False).alias("start"),
        pl.col("DURATION").cast(pl.Int32).alias("duration_s"),
        pl.col("FIRST_CELL_ID").fill_null("").alias("cell"),
        pl.col("IMEI").alias("imei"), pl.col("IMSI").alias("imsi"),
    )
    tgt = target.lstrip("+")
    out = out.with_columns(
        pl.when(pl.col("CALLING_NO") == tgt).then(pl.col("CALLED_NO")).otherwise(pl.col("CALLING_NO")).map_elements(e164, return_dtype=pl.String).alias("b_party"),
        pl.lit(target).alias("a_party"),
    ).drop("CALLING_NO", "CALLED_NO")
    return out


def _cdr_y(file_id: str, letter: str, target: str) -> pl.DataFrame:
    df = pl.read_excel(DATA / FILES[file_id], engine="openpyxl", infer_schema_length=0).with_row_index("i")
    out = df.select(
        pl.lit(file_id).alias("file_id"),
        (pl.col("i") + 2).cast(pl.Int32).alias("row_no"),
        pl.lit(letter).alias("subject"),
        pl.col("Call Type").replace_strict(TYPE_Y, default="MO").alias("call_type"),
        (pl.col("Call Date") + " " + pl.col("Call Time")).str.strptime(pl.Datetime, "%d/%m/%y %H:%M:%S", strict=False).alias("start"),
        pl.col("Dur(s)").cast(pl.Float64).cast(pl.Int32).alias("duration_s"),
        pl.col("First Cell ID").fill_null("").alias("cell"),
        pl.col("IMEI").alias("imei"), pl.col("IMSI").alias("imsi"),
        pl.col("Other Party").map_elements(e164, return_dtype=pl.String).alias("b_party"),
        pl.lit(target).alias("a_party"),
    )
    # invalid dates are flagged by the importer; exact duplicates are kept once
    return out.filter(pl.col("start").is_not_null()).unique(subset=["start", "b_party", "duration_s", "call_type"], keep="first", maintain_order=True)


def _ipdr(file_id: str) -> pl.DataFrame:
    df = pl.read_csv(DATA / FILES[file_id], infer_schema_length=0).with_row_index("i")
    cols = set(df.columns)
    utc = "SESSION_START_UTC" in cols or "START_UTC" in cols
    st = "SESSION_START_UTC" if "SESSION_START_UTC" in cols else "START_UTC" if "START_UTC" in cols else "START_TIME"
    en = "SESSION_END_UTC" if "SESSION_END_UTC" in cols else "END_UTC" if "END_UTC" in cols else "END_TIME"
    shift = IST if utc else timedelta(0)
    port = pl.col("PUBLIC_PORT_START") if "PUBLIC_PORT_START" in cols else pl.col("PUBLIC_PORT")
    out = df.select(
        pl.lit(file_id).alias("file_id"),
        (pl.col("i") + 2).cast(pl.Int32).alias("row_no"),
        pl.col("MSISDN").map_elements(e164, return_dtype=pl.String).alias("msisdn"),
        pl.col("PUBLIC_IP").alias("public_ip"),
        port.cast(pl.Int32).alias("port_start"),
        (pl.col("PUBLIC_PORT_END") if "PUBLIC_PORT_END" in cols else port).cast(pl.Int32).alias("port_end"),
        (pl.col(st).str.strptime(pl.Datetime, "%Y-%m-%d %H:%M:%S") + shift).alias("start"),
        (pl.col(en).str.strptime(pl.Datetime, "%Y-%m-%d %H:%M:%S") + shift).alias("end"),
        pl.col("CELL_ID" if "CELL_ID" in cols else "CELL").alias("cell"),
        pl.col("DEST_IP").alias("dest_ip"), pl.col("DEST_PORT").cast(pl.Int32).alias("dest_port"),
        (pl.col("PROTOCOL") if "PROTOCOL" in cols else pl.lit("TCP")).alias("proto"),
        (pl.col("BYTES_UP" if "BYTES_UP" in cols else "UPLINK_BYTES").cast(pl.Int64) + pl.col("BYTES_DOWN" if "BYTES_DOWN" in cols else "DOWNLINK_BYTES").cast(pl.Int64)).alias("bytes"),
        (pl.col("IMEI") if "IMEI" in cols else pl.lit(None, dtype=pl.String)).alias("imei"),
        pl.lit(utc).alias("utc"),
    )
    return out


@lru_cache(maxsize=4)
def load_case(case_id: str = "CR-2026-0142") -> CaseFrames:
    man = json.loads((DATA / "manifest.json").read_text())
    subjects: dict[str, str] = man["subjects"]
    parts = [_cdr_x(fid, letter, subjects[letter]) for fid, letter in CDR_X.items()] + [_cdr_y("F-0003", "B", subjects["B"])]
    cdr = pl.concat([p.select(sorted(p.columns)) for p in parts]).filter(pl.col("start").is_between(*PERIOD)).sort("start")
    ipdr = pl.concat([_ipdr(f) for f in ("F-0005", "F-0009", "F-0010")])
    rev = {v: k for k, v in subjects.items()}
    ipdr = ipdr.with_columns(pl.col("msisdn").replace_strict(rev, default=None).alias("subject"))
    towers = pl.read_csv(DATA / FILES["F-0001"]).rename(str.lower)
    return CaseFrames(cdr=cdr, ipdr=ipdr, towers=towers, subjects=subjects)
