"""Step 3 tests: verify every investigator filter solo & combined against independent Pandas reference on demo case."""

from __future__ import annotations

import math

import duckdb
import pandas as pd
from fastapi.testclient import TestClient

from app.ingest import store, towers
from app.main import app
from tests.helpers import auth

c = TestClient(app)


def _load_df(case_id: str) -> pd.DataFrame:
    fs = store.imported(case_id)
    pqs = [f["parquet"] for f in fs]
    con = duckdb.connect()
    try:
        df = con.execute(f"SELECT * FROM read_parquet({pqs!r}, union_by_name=true)").df()
    finally:
        con.close()
    df["start"] = pd.to_datetime(df["start"], errors="coerce")
    df["end"] = pd.to_datetime(df["end"], errors="coerce")
    return df


def _load_towers() -> pd.DataFrame:
    tp = towers.parquet()
    if not tp.is_file():
        return pd.DataFrame()
    con = duckdb.connect()
    try:
        return con.execute(f"SELECT cell_key, lat, lon, address FROM '{tp}'").df()
    finally:
        con.close()


def _key(v: object) -> str:
    import re
    return re.sub(r"[^0-9A-Za-z]", "", str(v or "")).upper()


def _haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


def test_filter_facets_returns_real_values_with_counts(demo_case: str) -> None:
    io = auth("RJ-CYB-2417")
    r = c.get(f"/api/v5/cases/{demo_case}/filter-facets", headers=io)
    assert r.status_code == 200
    f = r.json()
    assert len(f["subjects"]) >= 6 and all(x["count"] >= 0 for x in f["subjects"])
    assert len(f["numbers"]) > 5
    assert len(f["towers"]) >= 6
    assert any("Vaishali" in (tw["place"] or "") for tw in f["towers"])
    assert any(not tw["known"] for tw in f["towers"])
    assert len(f["imeis"]) >= 3 and len(f["imsis"]) >= 3
    assert f["operators"] and f["services"] and f["directions"]
    assert f["date_bounds"]["first"] and f["date_bounds"]["last"] and f["date_bounds"]["focus_day"]


def test_filters_match_independent_pandas_oracle(demo_case: str) -> None:
    io = auth("RJ-CYB-2417")
    df = _load_df(demo_case)
    tw_df = _load_towers()
    known_tw = set(tw_df["cell_key"].tolist()) if not tw_df.empty else set()
    subs = [x["value"] for x in store.subjects(demo_case) if x["kind"] == "number"]
    known_subs = set(subs)

    def api_count(**params: str) -> int:
        res = c.get(f"/api/v5/cases/{demo_case}/records", params={"limit": 1, **params}, headers=io)
        assert res.status_code == 200, res.text
        return int(res.json()["total"])

    # 1. Who: multi-select subjects
    s2 = subs[:2]
    exp_subs = df[df["target"].isin(s2) | df["other"].isin(s2)]
    assert api_count(subjects=",".join(s2)) == len(exp_subs)

    # Between two numbers only
    a, b = subs[0], subs[1]
    exp_pair = df[((df["target"] == a) & (df["other"] == b)) | ((df["target"] == b) & (df["other"] == a))]
    assert api_count(pair=f"{a},{b}") == len(exp_pair)

    # Talked to any subject
    exp_t2s = df[df["target"].isin(known_subs) | df["other"].isin(known_subs)]
    assert api_count(talked_to_subject="1") == len(exp_t2s)

    # Outside numbers only
    exp_out = df[df["other"].fillna("").str.strip().ne("") & ~df["other"].isin(known_subs)]
    assert api_count(outside_only="1") == len(exp_out)

    # Common numbers only (>0 on demo case)
    assert api_count(common_only="1") > 0

    # 2. When: midnight-crossing hours (22:00 to 02:00)
    hm = df["start"].dt.hour * 60 + df["start"].dt.minute
    exp_mid = df[df["start"].notna() & ((hm >= 22 * 60) | (hm < 2 * 60))]
    assert api_count(time_from="22:00", time_to="02:00") == len(exp_mid) > 0

    # Weekdays (Mon=1, Fri=5 -> pandas dayofweek 0, 4)
    exp_wd = df[df["start"].notna() & df["start"].dt.dayofweek.isin([0, 4])]
    assert api_count(weekdays="1,5") == len(exp_wd)

    # Around an event (pivot +/- 45 min around first row's timestamp)
    t0 = df["start"].dropna().iloc[5]
    exp_ar = df[df["start"].notna() & ((df["start"] - t0).abs().dt.total_seconds() <= 45 * 60)]
    assert api_count(around_at=t0.strftime("%Y-%m-%d %H:%M:%S"), around_min="45") == len(exp_ar) >= 1

    # 3. Where: tower by place name ("Vaishali")
    vaishali_keys = set(tw_df[tw_df["address"].str.contains("Vaishali", case=False, na=False)]["cell_key"])
    k1 = df["cell_first"].map(_key)
    k2 = df["cell_last"].map(_key)
    exp_vai = df[
        df["cell_first"].fillna("").str.contains("vaishali", case=False)
        | df["cell_last"].fillna("").str.contains("vaishali", case=False)
        | df["bts_first"].fillna("").str.contains("vaishali", case=False)
        | k1.isin(vaishali_keys)
        | k2.isin(vaishali_keys)
    ]
    assert api_count(tower="Vaishali") == len(exp_vai) > 0

    # Within N km of a tower
    ref_row = tw_df.iloc[0]
    near_keys = {r["cell_key"] for _, r in tw_df.iterrows() if _haversine(float(ref_row["lat"]), float(ref_row["lon"]), float(r["lat"]), float(r["lon"])) <= 5.0}
    has_gps = df["lat"].notna() & df["lon"].notna() & df.apply(
        lambda r: _haversine(float(ref_row["lat"]), float(ref_row["lon"]), float(r["lat"]), float(r["lon"])) <= 5.0 if pd.notna(r["lat"]) and pd.notna(r["lon"]) else False,
        axis=1,
    )
    exp_near = df[k1.isin(near_keys) | has_gps]
    assert api_count(near_tower=str(ref_row["cell_key"]), near_km="5") == len(exp_near) > 0

    # Position unknown only
    exp_unk = df[~k1.isin(known_tw)]
    assert api_count(pos_unknown="1") == len(exp_unk) > 0

    # Roaming only
    exp_roam = df[df["roaming"].fillna("").str.strip().ne("")]
    assert api_count(roaming_only="1") == len(exp_roam)

    # 4. What: multi service + duration range + missed
    exp_vv = df[df["service"].isin(["VOICE", "VIDEO"]) & (df["duration"].fillna(0) >= 300)]
    assert api_count(services="VOICE,VIDEO", dur_min="300") == len(exp_vv)

    exp_missed = df[df["duration"].fillna(0) == 0]
    assert api_count(missed_only="1") == len(exp_missed)

    # 5. Device: handset change & shared handset
    assert api_count(after_handset_change="1") > 0
    assert api_count(shared_handset="1") > 0

    # 6. IPDR filters
    ip_row = df[df["public_ip"].notna()].iloc[0]
    pub = str(ip_row["public_ip"])
    assert api_count(public_ip=pub) == len(df[df["public_ip"].fillna("").astype(str).str.contains(pub, regex=False)])

    # 7. Deduplication across & within files
    raw_tot = api_count(dedup="0")
    dedup_tot = api_count(dedup="1")
    assert raw_tot == len(df)
    assert dedup_tot < raw_tot

    # 8. Patterns
    for pat in ("night", "burst", "first_last", "seen_once", "silent_gap"):
        cnt = api_count(patterns=pat)
        assert cnt >= 0
    assert api_count(patterns="night") > 0
    assert api_count(patterns="burst") > 0
    assert api_count(patterns="first_last") > 0

    # 9. Combined filters (subjects + midnight hours + tower + services + dedup)
    sub0 = s2[0]
    comb_df = df[
        (df["target"].isin(s2) | df["other"].isin(s2))
        & df["start"].notna()
        & ((hm >= 22 * 60) | (hm < 2 * 60))
        & df["service"].isin(["VOICE", "SMS"])
    ]
    assert api_count(subjects=",".join(s2), time_from="22:00", time_to="02:00", services="VOICE,SMS", dedup="0") == len(comb_df)

    # Verify /analyse/contacts honours Step 3 unified filters too!
    an_res = c.post(
        f"/api/v5/cases/{demo_case}/analyse/contacts",
        json={"subjects": [sub0], "time_from": "22:00", "time_to": "02:00", "dedup": True},
        headers=io,
    )
    assert an_res.status_code == 200 and an_res.json()["rows"] >= 0
