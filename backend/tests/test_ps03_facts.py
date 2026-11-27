"""TRINETRA's Python analyses on the PS03 dataset compared with the independent oracle (tools/ps03_oracle.py)."""

import json
import subprocess
import sys
from pathlib import Path

import pytest

from app.analytics import ps03

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture(scope="module")
def oracle() -> dict:
    out = subprocess.run([sys.executable, str(ROOT / "tools" / "ps03_oracle.py"), str(ROOT / "data" / "ps03")], capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def test_row_counts_match_manifest(oracle: dict) -> None:
    df = ps03.load()
    for name, c in oracle["row_counts"].items():
        assert df.filter(df["file"] == name).height == c["manifest"], name


def test_hub_shared_by_all_six(oracle: dict) -> None:
    assert ps03.hub_counts() == oracle["hub_voice_records"]


def test_direct_pairs(oracle: dict) -> None:
    assert ps03.direct_pairs() == oracle["direct_pairs"]


def test_numbers_at_all_three_dump_sites(oracle: dict) -> None:
    sites = ps03.dump_sites_per_number()
    by = {v: k for k, v in ps03.SUBJECTS.items()}
    all3 = sorted(by.get(n, n) for n, c in sites.items() if c == 3)
    assert all3 == sorted(oracle["dump_numbers_at_all_three_sites"])
