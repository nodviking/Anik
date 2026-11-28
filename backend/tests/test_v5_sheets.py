"""Excel operator files read through the same layout registry as CSV, and provenance kept in the chain of custody."""

from __future__ import annotations

import csv
import hashlib
from datetime import datetime
from pathlib import Path

import duckdb
import pytest

ROOT = Path(__file__).resolve().parents[2]
SYN = ROOT / "data" / "synthetic_v5"


def _cells(path: Path) -> list[list[object]]:
    """The CSV's cells as a spreadsheet program would store them: dates as dates, whole numbers as numbers."""
    out: list[list[object]] = []
    for row in csv.reader(path.read_text().splitlines()):
        r: list[object] = []
        for v in row:
            s = v.strip("'")
            if s.isdigit() and 6 <= len(s) <= 15:
                r.append(int(s))
            elif len(s) == 10 and s[2] == "/" and s[5] == "/":
                r.append(datetime.strptime(s, "%d/%m/%Y"))
            else:
                r.append(v)
        out.append(r)
    return out


def _import(tmp: Path, case: str, path: Path, name: str, prov: dict[str, str] | None = None) -> dict:
    from app.ingest import store
    if not any(c["id"] == case for c in store.cases()):
        store.create_case(case, "Sheets", "RJ-CYB-2231", {})
    fid = store.new_file(case, name, path, hashlib.sha256(path.read_bytes()).hexdigest(), "RJ-CYB-2231", wait=True, provenance=prov)
    return store.file(fid) or {}


@pytest.mark.parametrize("src", ["7000100001_1.csv", "LEA00000000000000000001_VVM_7000200002_100.csv"])
def test_xlsx_reads_like_the_csv(fresh_state: Path, tmp_path: Path, src: str) -> None:
    from openpyxl import Workbook
    wb = Workbook()
    ws = wb.active
    for r in _cells(SYN / src):
        ws.append(r)
    x = tmp_path / (Path(src).stem + ".xlsx")
    wb.save(x)
    a = _import(tmp_path, "XL-0001", SYN / src, src)
    b = _import(tmp_path, "XL-0001", x, x.name, {"sender": "Nodal officer, operator", "received_on": "02-08-2026 11:00", "medium": "Email"})
    assert b["status"] == "imported", b["reason"]
    assert (b["layout"], b["operator"], b["quality"]["rows"]) == (a["layout"], a["operator"], a["quality"]["rows"])
    assert b["meta"]["workbook"]["kind"] == "xlsx"
    con = duckdb.connect()
    q = "SELECT target, other, strftime(start, '%Y-%m-%d'), imei FROM '{}' ORDER BY line_no LIMIT 50"
    assert con.execute(q.format(a["parquet"])).fetchall() == con.execute(q.format(b["parquet"])).fetchall()  # numbers keep every digit
    assert b["provenance"] == {"sender": "Nodal officer, operator", "received_on": "02-08-2026 11:00", "medium": "Email"}


def test_xls_reads(fresh_state: Path, tmp_path: Path) -> None:
    import xlwt
    src = "7000100001_1.csv"
    book = xlwt.Workbook()
    sh = book.add_sheet("CDR")
    date = xlwt.easyxf(num_format_str="DD/MM/YYYY")
    for i, r in enumerate(_cells(SYN / src)):
        for j, v in enumerate(r):
            sh.write(i, j, v, date) if isinstance(v, datetime) else sh.write(i, j, v)
    x = tmp_path / "cdr.xls"
    book.save(str(x))
    a = _import(tmp_path, "XL-0002", SYN / src, src)
    b = _import(tmp_path, "XL-0002", x, x.name)
    assert b["status"] == "imported" and b["meta"]["workbook"]["kind"] == "xls"
    assert b["quality"]["rows"] == a["quality"]["rows"]
