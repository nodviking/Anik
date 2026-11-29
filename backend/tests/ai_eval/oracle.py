"""Independent check for Pratap's counts. It reads the raw operator files written by seed/demo_story.py with pandas and
shares no code with the engine (no layout registry, no Parquet, no DuckDB). Only the Airtel (AIRTEL26) and Jio (DOT22)
call record files are read: enough to check every hard filter on Suspect 1, Suspect 2 and Suspect 4."""

from __future__ import annotations

import importlib.util
import io
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[3]
S = {"S1": "7001100001", "S2": "7001200002", "S3": "7001300003", "S4": "7001400004", "S5": "7001500005", "S6": "7001600006", "V": "7001900009"}


def generate(out: Path, scale: float) -> Path:
    spec = importlib.util.spec_from_file_location("demo_story_oracle", ROOT / "seed" / "demo_story.py")
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    argv, sys.argv = sys.argv, ["demo_story", str(out), "--scale", str(scale)]
    try:
        mod.main()
    finally:
        sys.argv = argv
    return out


def _block(path: Path, starts: str) -> pd.DataFrame:
    lines = path.read_text().splitlines()
    i = next(k for k, x in enumerate(lines) if x.startswith(starts))
    body = [lines[i]]
    for x in lines[i + 1:]:
        if not x.strip():
            break
        body.append(x)
    return pd.read_csv(io.StringIO("\n".join(body)), dtype=str, keep_default_na=False)


def _q(v: str) -> str:
    v = str(v).strip().strip("'")
    return v[2:] if len(v) == 12 and v.startswith("91") else v


def airtel(path: Path) -> pd.DataFrame:
    d = _block(path, "Target No,")
    return pd.DataFrame({
        "target": d["Target No"].map(_q), "other": d["B Party No"].map(_q),
        "start": pd.to_datetime(d["Date"].str.strip("'") + " " + d["Time"], format="%d/%m/%Y %H:%M:%S"),
        "duration": pd.to_numeric(d["Dur(s)"], errors="coerce").fillna(0).astype(int),
        "service": d["Service Type"].str.upper().map(lambda x: "VOICE" if x == "VOICE" else "SMS"),
        "direction": d["Call Type"].str.upper().map(lambda x: "IN" if x in ("IN", "SMT") else "OUT"),
        "place": "Ajmer"})


def jio(path: Path) -> pd.DataFrame:
    d = _block(path, "Target / A Party Number,")
    return pd.DataFrame({
        "target": d["Target / A Party Number"].map(_q), "other": d["B Party Number"].map(_q),
        "start": pd.to_datetime(d["Call Date"] + " " + d["Call Time"], format="%d/%m/%Y %H:%M:%S"),
        "duration": pd.to_numeric(d["Call Duration"], errors="coerce").fillna(0).astype(int),
        "service": d["Service Type (Voice/SMS)"].str.upper().map(lambda x: "VOICE" if x == "VOICE" else "SMS"),
        "direction": d["Call Type (In/Out)"].str.upper(), "place": d["First BTS Location-Address"]})


def records(src: Path) -> dict[str, pd.DataFrame]:
    """Each subject's own call records, one row per call."""
    return {"S1": airtel(src / f"{S['S1']}_1.csv"), "S4": airtel(src / f"{S['S4']}_1.csv"),
            "S2": jio(next(src.glob(f"LEA*_VVM_{S['S2']}_301.csv")))}


def tod(df: pd.DataFrame) -> pd.Series:
    return df["start"].dt.hour * 3600 + df["start"].dt.minute * 60 + df["start"].dt.second


def window(df: pd.DataFrame, a: str, b: str) -> pd.DataFrame:
    sa = int(a[:2]) * 3600 + int(a[3:]) * 60
    sb = int(b[:2]) * 3600 + int(b[3:]) * 60
    t = tod(df)
    return df[(t >= sa) & (t < sb)] if sa < sb else df[(t >= sa) | (t < sb)]


def day(df: pd.DataFrame, a: str, b: str | None = None) -> pd.DataFrame:
    x = pd.to_datetime(a, format="%d-%m-%Y")
    y = pd.to_datetime(b or a, format="%d-%m-%Y") + pd.Timedelta(days=1)
    return df[(df["start"] >= x) & (df["start"] < y)]
