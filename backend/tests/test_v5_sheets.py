"""Excel operator files read through the same layout registry as CSV (one layout of each operator), provenance kept in
the chain of custody, and files damaged by a spreadsheet (numbers in E+ form, IMEIs without their leading zero) found."""

from __future__ import annotations

import csv
import hashlib
import io
import json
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
            v = v[2:-1] if v.startswith('="') and v.endswith('"') else v  # a ="..." formula cell holds its value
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


# one layout of each operator: Airtel CDR, Jio CDR, Vodafone Idea CDR, BSNL CDR
LAYOUTS = ["7000100001_1.csv", "LEA00000000000000000001_VVM_7000200002_100.csv", "356900000030016_100000003_INC202608011002__Voice.csv", "7000400004_cdr.csv"]


@pytest.mark.parametrize("src", LAYOUTS)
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


def _luhn_digit(d14: str) -> str:
    t = 0
    for i, ch in enumerate(d14, start=1):
        v = int(ch) * (2 if i % 2 == 0 else 1)
        t += v // 10 + v % 10
    return str((10 - t % 10) % 10)


def test_resaved_spreadsheet_is_found_and_never_used_as_identifiers(fresh_state: Path, tmp_path: Path) -> None:
    """A CDR opened in a spreadsheet and saved again: B party numbers in E+ form, IMEIs that lost their leading zero."""
    src = (SYN / "7000100001_1.csv").read_text().splitlines()
    hdr_i = next(i for i, ln in enumerate(src) if "B Party No" in ln)
    cols = next(csv.reader([src[hdr_i]]))
    b, imei = cols.index("B Party No"), cols.index("IMEI")
    out, n = src[: hdr_i + 1], 0
    for line in src[hdr_i + 1:]:
        r = next(csv.reader([line]))
        if len(r) != len(cols) or not r[b].strip("'").isdigit():
            out.append(line)
            continue
        n += 1
        d14 = f"1{n:013d}"  # an IMEI that starts with 0, as the operator wrote it: 0 + 13 digits + check digit
        real = "0" + d14[1:] + _luhn_digit("0" + d14[1:])
        r[imei] = real[1:]  # the spreadsheet drops the zero: 14 digits left
        if n % 10 == 0:
            r[b] = f"{int(r[b].strip(chr(39))) / 1e9:.4f}E+09"  # and a narrow column shows numbers as 7.0011E+09
        w = io.StringIO()
        csv.writer(w, lineterminator="").writerow(r)
        out.append(w.getvalue())
    bad = tmp_path / "7000100001_resaved.csv"
    bad.write_text("\n".join(out) + "\n")
    f = _import(tmp_path, "XL-0003", bad, bad.name)
    q = f["quality"]
    assert f["status"] == "imported"
    assert q["damage"]["number in E+ form"] == n // 10
    assert q["damage"]["IMEI lost its leading zero"] == n
    assert q["damaged"] == n and q["rows"] == n  # every row kept and counted, none dropped
    con = duckdb.connect()
    assert con.execute(f"SELECT count(*) FROM '{f['parquet']}' WHERE contains(upper(coalesce(other, '')), 'E+') OR length(imei) = 14").fetchone()[0] == 0
    from app.ingest import analyses, query
    r = analyses.run("contacts", query.Scope.of("XL-0003", {}), {})
    assert not any("E+" in json.dumps(x) for x in r.get("contacts", r.get("rows", [])) if isinstance(x, dict))


def test_real_14_digit_imeis_are_not_called_damaged(fresh_state: Path, tmp_path: Path) -> None:
    """Some operators write 14 digit IMEIs (no check digit): only one in ten passes the zero test, so nothing is flagged."""
    f = _import(tmp_path, "XL-0004", SYN / "7000100001_1.csv", "7000100001_1.csv")
    assert not f["quality"].get("damage") and f["quality"]["damaged"] == 0
