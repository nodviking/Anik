"""Layout detection on the first 64 KB of a file: header row, layout score, request kind and banner metadata.

Nothing here depends on exact banner text. The header row is the first row whose cells look like column names; each
layout is scored on its header columns, its column count, banner keywords and the file name. A file with no layout
above the threshold goes to the column-mapping screen with a proposed mapping (by alias and by value shape).
"""

from __future__ import annotations

import csv
import hashlib
import re
from pathlib import Path
from typing import Any

from .layouts import ALIASES, BY_CODE, CDR, IPDR, LAYOUTS, TOWER, Detected, Layout, norm

HEAD_BYTES = 64 * 1024
TAIL_BYTES = 4 * 1024
THRESHOLD = 10.0  # a full signature match is worth 10; below it the officer maps the columns

_KNOWN = {norm(c) for lay in LAYOUTS for cols in lay.fields.values() for c in cols} | {norm(c) for lay in LAYOUTS for c in lay.signature}


def read_head(path: Path) -> tuple[str, str, str]:
    """First 64 KB and last 4 KB as text, and the encoding used (utf-8, utf-8-sig, utf-16, cp1252)."""
    with open(path, "rb") as f:
        head = f.read(HEAD_BYTES)
        f.seek(0, 2)
        size = f.tell()
        f.seek(max(0, size - TAIL_BYTES))
        tail = f.read()
    enc = sniff_encoding(head)
    return _dec(head, enc), _dec(tail, enc), enc


def sniff_encoding(b: bytes) -> str:
    if b.startswith(b"\xef\xbb\xbf"):
        return "utf-8-sig"
    if b.startswith((b"\xff\xfe", b"\xfe\xff")):
        return "utf-16"
    try:
        b.decode("utf-8")
        return "utf-8"
    except UnicodeDecodeError as e:
        if e.start > len(b) - 4:  # a character cut at the 64 KB boundary
            return "utf-8"
        return "cp1252"


def _dec(b: bytes, enc: str) -> str:
    return b.decode(enc, errors="replace").lstrip("﻿")


def cells(line: str) -> list[str]:
    try:
        return next(csv.reader([line]))
    except (csv.Error, StopIteration):
        return line.split(",")


def _looks_like_name(c: str) -> bool:
    c = c.strip().strip("'\"=")
    return bool(re.search(r"[A-Za-z]{2}", c)) and not re.search(r"\d{4,}|\d+[/:.-]\d+[/:.-]\d+", c) and len(c) < 90


def find_header(lines: list[str]) -> int | None:
    """0-based index of the header row: the first row with several known column names, or failing that the first
    row of mostly name-like cells that is followed by a row of the same width with digits in it."""
    for i, ln in enumerate(lines[:300]):
        cs = cells(ln)
        known = sum(norm(c) in _KNOWN for c in cs if c.strip())
        if len(cs) >= 4 and known >= 3 and known >= 0.3 * len([c for c in cs if c.strip()]):
            return i
    for i, ln in enumerate(lines[:300]):
        cs = [c for c in cells(ln)]
        filled = [c for c in cs if c.strip()]
        if len(filled) < 4 or sum(_looks_like_name(c) for c in filled) < 0.8 * len(filled):
            continue
        for nxt in lines[i + 1:i + 4]:
            n = cells(nxt)
            if abs(len(n) - len(cs)) <= 2 and sum(bool(re.search(r"\d", c)) for c in n) >= 2:
                return i
    return None


def header_key(header: list[str]) -> str:
    """Stable key of a header row, for saved mappings."""
    return hashlib.sha256("|".join(norm(h) for h in header).encode()).hexdigest()[:16]


def score(lay: Layout, header: list[str], banner: str, name: str) -> float:
    names = {norm(h) for h in header if h.strip()}
    sig = sum(norm(s) in names for s in lay.signature) / len(lay.signature)
    if sig < 1:
        return 6 * sig
    wanted = {norm(c) for cols in lay.fields.values() for c in cols}
    cover = len(wanted & names) / max(1, len({k for k, cols in lay.fields.items()}))
    width = len([h for h in header if h.strip()])
    s = 10 + 3 * min(1.0, cover) + (2 if lay.columns and width == lay.columns else 0)
    s += sum(0.5 for b in lay.banner if re.search(b, banner, re.I))
    if lay.filename and re.search(lay.filename, name, re.I):
        s += 0.5
    return s


_META_RE = re.compile(r"^\s*([A-Za-z][A-Za-z0-9 /().&_-]{1,60}?)\s*:\s*-?\s*,?\s*(.*?)\s*,*\s*$")


def banner_meta(banner_lines: list[str], tail: str) -> dict[str, str]:
    meta: dict[str, str] = {}
    for ln in banner_lines + tail.splitlines()[-8:]:
        m = _META_RE.match(ln.replace("\t", " "))
        if m and m[2] and not re.fullmatch(r"[-=_ ]*", m[2]):
            meta.setdefault(m[1].strip(), m[2].strip().strip("'").strip())
    return meta


def declared_total(meta: dict[str, str]) -> int | None:
    for k, v in meta.items():
        if re.search(r"total records|cdr count|record count|no of records", k, re.I):
            m = re.search(r"\d+", v.replace(",", ""))
            if m:
                return int(m[0])
    return None


def period(banner: str, meta: dict[str, str]) -> tuple[str, str] | None:
    m = re.search(r"from\s+'?([0-9A-Za-z/:\- ]+?)'?\s+to\s+'?([0-9A-Za-z/:\- ]+?)'?\s*$", banner, re.I | re.M)
    if m:
        return m[1].strip(), m[2].strip()
    for a, b in (("Date Range", None), ("From Date", "Till Date"), ("Start Date", "End Date")):
        if a in meta and b is None:
            p = re.split(r"\s+to\s+", meta[a])
            if len(p) == 2:
                return p[0].strip(), p[1].strip()
        elif a in meta and b and b in meta:
            fa, fb = meta[a], meta[b]
            if "From Time" in meta and "Till Time" in meta:
                fa, fb = f"{fa} {meta['From Time']}", f"{fb} {meta['Till Time']}"
            return fa, fb
    return None


def request_kind(lay: Layout | None, banner: str, meta: dict[str, str], name: str) -> tuple[str, str]:
    """(kind, request): kind is cdr, tower or ipdr; request is what the operator was asked for."""
    if lay and lay.family == IPDR:
        if re.search(r"PUBLIC IP|public_ip", banner + " " + name, re.I):
            return IPDR, "ip"
        if re.search(r"PRIVATE IP|private_ip", banner + " " + name, re.I):
            return IPDR, "ip"
        return IPDR, "number"
    if re.search(r"Call Details of CELL ID|CELL ?ID\s*:\s*-|Search Criteria\s*:\s*FIRST_CELL_ID|^404_\d+_\d+_", banner + "\n" + name, re.I | re.M):
        return TOWER, "cell"
    if re.search(r"IMEI\s*:\s*-|Call Details of IMEI", banner, re.I):
        return CDR, "imei"
    inp = next((v for k, v in meta.items() if k.lower().startswith("input value")), "")
    if inp and "Subscriber Name" not in meta:
        if re.search(r"[A-Za-z]", inp):
            return TOWER, "cell"
        if re.fullmatch(r"\d{14,16}", inp):
            return CDR, "imei"
    return CDR, "number"


def detect(path: Path, name: str | None = None, saved: dict[str, dict[str, Any]] | None = None) -> Detected:
    head, tail, enc = read_head(path)
    lines = head.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    if path.stat().st_size > HEAD_BYTES:
        lines = lines[:-1]  # the last line may be cut at 64 KB
    name = name or path.name
    hi = find_header(lines)
    if hi is None:
        return Detected(None, 0, 0, [], CDR, "number", encoding=enc)
    header = [h.strip() for h in cells(lines[hi])]
    while header and not header[-1]:
        header.pop()
    banner_lines = [ln for ln in lines[:hi] if ln.strip()]
    banner = "\n".join(banner_lines)
    meta = banner_meta(banner_lines, tail)
    ranked = sorted(((score(lay, header, banner, name), lay) for lay in LAYOUTS), key=lambda x: -x[0])
    best_s, best = ranked[0]
    lay: Layout | None = best if best_s >= THRESHOLD else None
    key = header_key(header)
    if lay is None and saved and key in saved:
        lay = mapped_layout(saved[key])
        best_s = THRESHOLD
    kind, req = request_kind(lay, banner, meta, name)
    return Detected(lay, best_s, hi + 1, header, kind, req, meta, declared_total(meta), period(banner, meta), enc,
                    [(f"{x.code}/{x.operator}", round(s, 2)) for s, x in ranked[:4]])


def mapped_layout(m: dict[str, Any]) -> Layout:
    """A layout from an officer's saved mapping (normalised field -> original column name)."""
    from .layouts import DMY, MDY
    fields: dict[str, tuple[str, ...]] = {k: (v,) for k, v in m["fields"].items() if v}
    return Layout(m.get("code") or f"MAPPED-{m['key'][:6]}", m.get("operator") or "Other", m.get("family") or CDR, m.get("label") or "Mapped by an officer",
                  tuple(v for v in fields.get("target", ())), fields, formats=MDY if m.get("date_order") == "MDY" else DMY, tz=m.get("tz") or "IST")


def propose(header: list[str], sample: list[list[str]]) -> dict[str, str | None]:
    """Proposed mapping for an unknown layout: by alias first, then by the shape of the values."""
    used: set[int] = set()
    out: dict[str, str | None] = {}
    names = [norm(h) for h in header]
    for fld, al in ALIASES.items():
        hit = next((j for a in al for j, n in enumerate(names) if j not in used and (n == a or (len(a) > 3 and a in n))), None)
        if hit is not None:
            used.add(hit)
        out[fld] = header[hit] if hit is not None else None

    def shape(j: int, rx: str) -> bool:
        vals = [r[j].strip().strip("'\"=") for r in sample if j < len(r) and r[j].strip()]
        return bool(vals) and sum(bool(re.fullmatch(rx, v)) for v in vals) >= 0.8 * len(vals)

    for fld, rx in (("imei", r"\d{14,16}"), ("target", r"(91)?[6-9]\d{9}"), ("date", r"\d{1,4}[/-][0-9A-Za-z]{2,3}[/-]\d{2,4}"), ("time", r"\d{2}:\d{2}(:\d{2})?"),
                    ("public_ip", r"\d+\.\d+\.\d+\.\d+|[0-9a-fA-F:]{6,}")):
        if out.get(fld) is None:
            j = next((j for j in range(len(header)) if j not in used and shape(j, rx)), None)
            if j is not None:
                used.add(j)
                out[fld] = header[j]
    return out


def describe(d: Detected) -> str:
    if not d.layout:
        return "Layout not recognised"
    what = {"tower": "tower dump", "cdr": "call records", "ipdr": "internet sessions (IPDR)"}[d.kind]
    return f"{d.layout.operator} {what}, layout {d.layout.code}"


def layout_of(code: str, operator: str) -> Layout | None:
    return BY_CODE.get((code, operator))
