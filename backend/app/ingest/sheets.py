"""Excel operator files (.xlsx and the older .xls): every sheet is written out as CSV lines, then read by the same
layout registry and engine as a CSV export. The workbook itself stays the write-once original.

Cells become text the way the operator's CSV would show them: dates as DD/MM/YYYY HH:MM:SS, whole numbers without
".0" (a phone number stored as a number keeps all its digits), empty cells empty. A later sheet that repeats the
header is joined to the first; the repeated header line is then skipped like any other.
"""

from __future__ import annotations

import csv
from datetime import date, datetime, time
from pathlib import Path
from typing import Any

XLSX_MAGIC, XLS_MAGIC = b"PK\x03\x04", b"\xd0\xcf\x11\xe0"


def kind(path: Path) -> str | None:
    """'xlsx', 'xls' or None, by content (a renamed file is still found)."""
    with open(path, "rb") as f:
        head = f.read(8)
    if head.startswith(XLS_MAGIC):
        return "xls"
    if head.startswith(XLSX_MAGIC):
        import zipfile
        try:
            with zipfile.ZipFile(path) as z:
                return "xlsx" if "xl/workbook.xml" in z.namelist() else None
        except zipfile.BadZipFile:
            return None
    return None


def _text(v: Any) -> str:
    if v is None:
        return ""
    if isinstance(v, datetime):
        return v.strftime("%d/%m/%Y %H:%M:%S") if (v.hour or v.minute or v.second) else v.strftime("%d/%m/%Y")
    if isinstance(v, date):
        return v.strftime("%d/%m/%Y")
    if isinstance(v, time):
        return v.strftime("%H:%M:%S")
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if isinstance(v, float):
        return str(int(v)) if v.is_integer() and abs(v) < 1e18 else repr(v)
    return str(v)


def _rows_xlsx(path: Path) -> Any:
    from openpyxl import load_workbook
    wb = load_workbook(path, read_only=True, data_only=True)
    try:
        for ws in wb.worksheets:
            yield ws.title, (list(r) for r in ws.iter_rows(values_only=True))
    finally:
        wb.close()


def _rows_xls(path: Path) -> Any:
    import xlrd
    book = xlrd.open_workbook(str(path), on_demand=True)
    try:
        for sh in book.sheets():
            def rows(sh: Any = sh) -> Any:
                for r in range(sh.nrows):
                    out = []
                    for c in sh.row(r):
                        if c.ctype == xlrd.XL_CELL_DATE:
                            dt = xlrd.xldate_as_datetime(c.value, book.datemode)
                            out.append(dt.time() if c.value < 1 else dt)
                        elif c.ctype == xlrd.XL_CELL_EMPTY:
                            out.append(None)
                        else:
                            out.append(c.value)
                    yield out
            yield sh.name, rows()
    finally:
        book.release_resources()


def to_csv(path: Path, dst: Path) -> dict[str, Any]:
    """Writes every sheet's rows to dst as CSV. Returns where each sheet starts (1-based line in dst)."""
    k = kind(path)
    if k is None:
        raise ValueError("Not an Excel workbook.")
    sheets = []
    line = 0
    with open(dst, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        for name, rows in (_rows_xlsx(path) if k == "xlsx" else _rows_xls(path)):
            start, n = line + 1, 0
            for r in rows:
                cells = [_text(v) for v in r]
                while cells and cells[-1] == "":
                    cells.pop()
                w.writerow(cells)
                line += 1
                n += 1
            if n:
                sheets.append({"sheet": name, "first_line": start, "lines": n})
    return {"kind": k, "sheets": sheets}
