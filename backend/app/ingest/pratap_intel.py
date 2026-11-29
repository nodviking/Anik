"""Forensic intelligence helpers for AI Inspector Pratap.

Provides:
1. Offline telecom & network decoders (IMEI with RBI/TAC/SNR/Luhn, IPv4 & IPv6 with RFC scope/subnet/ASN range
   indicators, and CGI Cell IDs) enriched with live DuckDB lookups across the case's imported files.
2. "Keeper of the files" evidence inventory, file-level dossiers (hashes, custody, headers/mappings, quality/skipped/
   damaged rows, date span, top numbers), and filename / F-XXXX / path matching for scoped queries.
3. Unified resolver for circled / marked UI items across all tabs (`file:`, `imei:`, `ip:`, `num:`, `tower:`,
   `finding:`, `day:`, `hour:`, `tool:`, and free `text:` / `node:` / `link:` / `bar:`).
"""

from __future__ import annotations

import ipaddress
import re
from datetime import datetime
from typing import Any

from . import analyses, assist, glossary, store, towers
from .query import connect, norm_number, src

# GSMA Reporting Body Identifiers (RBI: first two digits of a TAC / IMEI)
RBI_BODIES: dict[str, str] = {
    "00": "Test / Synthetic TAC (PTCRB / GSMA Test Allocation)",
    "01": "PTCRB (North America)",
    "10": "DECT Forum",
    "30": "Iridium / Satellite",
    "33": "DGT (France)",
    "35": "BABT / TUV SUD (Global GSM/LTE/5G)",
    "44": "BABT (UK)",
    "45": "NTA (Denmark)",
    "49": "BZT / CETECOM (Germany)",
    "50": "BT / CETECOM",
    "51": "Cetecom ICT",
    "52": "CETECOM / Global",
    "53": "TUV Rheinland",
    "54": "Phoenix Testlab",
    "86": "TAF / China Academy of Telecommunication Research",
    "91": "MSAI (India Mobile Standards Alliance)",
    "98": "BABT / GSM",
    "99": "CDMA / Dual-mode Global",
}

# Offline netblock indicators (coarse routing/operator hints only: not live WHOIS subscriber attribution)
IP_RANGE_HINTS: list[tuple[ipaddress.IPv4Network | ipaddress.IPv6Network, str]] = [
    (ipaddress.ip_network("2a03:2880::/32"), "Meta / WhatsApp / Instagram infrastructure (AS32934 range indicator)"),
    (ipaddress.ip_network("2409:4000::/24"), "Reliance Jio 4G/5G subscriber range (AS55836 indicator)"),
    (ipaddress.ip_network("2405:200::/28"), "Reliance Jio network range (AS55836 indicator)"),
    (ipaddress.ip_network("2405:2000::/24"), "Reliance Jio mobile broadband pool (AS55836 indicator)"),
    (ipaddress.ip_network("2401:4900::/28"), "Bharti Airtel mobile/broadband pool (AS24560/AS9498 indicator)"),
    (ipaddress.ip_network("2402:3a80::/28"), "Vodafone Idea subscriber pool (AS55410 indicator)"),
    (ipaddress.ip_network("2400:1a00::/28"), "BSNL broadband/mobile indicator (AS9829)"),
    (ipaddress.ip_network("2001:4860::/32"), "Google / YouTube / Google Cloud (AS15169 range indicator)"),
    (ipaddress.ip_network("2606:4700::/32"), "Cloudflare edge / 1.1.1.1 DNS (AS13335 indicator)"),
    (ipaddress.ip_network("2001:df0::/29"), "APNIC infrastructure allocation (Asia-Pacific)"),
    (ipaddress.ip_network("100.64.0.0/10"), "Carrier-Grade NAT (CGNAT, RFC 6598: shared across multiple subscribers)"),
    (ipaddress.ip_network("49.32.0.0/11"), "Reliance Jio subscriber IPv4 pool (AS55836 indicator)"),
    (ipaddress.ip_network("106.192.0.0/11"), "Bharti Airtel subscriber IPv4 pool (AS24560 indicator)"),
    (ipaddress.ip_network("8.8.8.0/24"), "Google Public DNS (AS15169)"),
    (ipaddress.ip_network("8.8.4.0/24"), "Google Public DNS (AS15169)"),
    (ipaddress.ip_network("1.1.1.0/24"), "Cloudflare Public DNS (AS13335)"),
    (ipaddress.ip_network("157.240.0.0/16"), "Meta / WhatsApp / Facebook infrastructure (AS32934 indicator)"),
    (ipaddress.ip_network("31.13.64.0/18"), "Meta / WhatsApp infrastructure (AS32934 indicator)"),
    (ipaddress.ip_network("142.250.0.0/15"), "Google services / Android push / Meet (AS15169 indicator)"),
    (ipaddress.ip_network("172.217.0.0/16"), "Google services infrastructure (AS15169 indicator)"),
]

INDIA_MNCS: dict[str, str] = {
    "70": "Airtel Rajasthan", "10": "Airtel Delhi", "49": "Airtel Andhra Pradesh", "40": "Airtel Chennai",
    "90": "Airtel Maharashtra", "98": "Airtel Gujarat", "93": "Airtel Madhya Pradesh", "94": "Airtel Tamil Nadu",
    "840": "Reliance Jio", "854": "Reliance Jio", "861": "Reliance Jio", "868": "Reliance Jio Rajasthan",
    "869": "Reliance Jio", "872": "Reliance Jio", "874": "Reliance Jio",
    "20": "Vodafone Idea", "27": "Vodafone Idea Maharashtra", "05": "Vodafone Idea Gujarat", "11": "Vodafone Idea Delhi",
    "60": "Vodafone Idea Rajasthan", "59": "BSNL Rajasthan", "51": "BSNL", "66": "BSNL UP",
}

DECODE_TRIGGER = re.compile(
    r"\b(decode|parse|break\s*down|analyse|analyze|inspect|explain|what\s+is|check|luhn|tac|snr|rbi|subnet|cidr|asn|operator|details?|lookup)\b|"
    r"डिकोड|समझाओ|विश्लेषण|जाँच",
    re.I,
)
FILES_TRIGGER = re.compile(
    r"\b(files?|evidences?|uploads?|sha-?256|hash(?:es)?|custod(?:y|ial)|provenance|nodal|manifest|"
    r"skipped|damaged|corrupt(?:ed)?|unimported|excluded|quality|headers?|columns?|mappings?|invent(?:or|o)y)\b|"
    r"फ़ाइल|फाइलों|सबूत|हैश|ख़राब|छूटी",
    re.I,
)

IMEI_RX = re.compile(r"(?<!\d)\d{14,16}(?!\d)")
IPV4_RX = re.compile(r"(?<![.\d])\b(\d{1,3}(?:\.\d{1,3}){3})(?:/\d{1,2})?\b(?![.\d])")
IPV6_RX = re.compile(r"(?<![A-Za-z0-9:])([0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f]{0,4}){2,7})(?:/\d{1,3})?(?![A-Za-z0-9:])")
CGI_RX = re.compile(r"\b(\d{3})-(\d{2,3})-(\d{1,6})-(\d{1,6})\b")
FILE_CODE_RX = re.compile(r"\bF-(\d{1,4})\b", re.I)


def _inr(n: int | float) -> str:
    n = int(round(n))
    s = str(abs(n))
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        head = re.sub(r"(\d)(?=(\d\d)+$)", r"\1,", head)
        s = head + "," + tail
    return ("-" if n < 0 else "") + s


def _dur(secs: int, lang: str) -> str:
    h, m, s = secs // 3600, secs % 3600 // 60, secs % 60
    if lang == "hi":
        return " ".join(x for x in (f"{h} घंटे" if h else "", f"{m} मिनट" if m else "", f"{s} सेकंड" if s or not (h or m) else "") if x)
    return " ".join(x for x in (f"{h} hr" if h else "", f"{m} min" if m else "", f"{s} sec" if s or not (h or m) else "") if x)


def _bytes_txt(b: int) -> str:
    if b >= 1024 ** 3:
        return f"{b / (1024 ** 3):.2f} GB"
    if b >= 1024 ** 2:
        return f"{b / (1024 ** 2):.2f} MB"
    if b >= 1024:
        return f"{b / 1024:.1f} KB"
    return f"{b} B"


def _when(v: Any, lang: str) -> str:
    if v is None:
        return ""
    x = v if isinstance(v, datetime) else datetime.fromisoformat(str(v).replace("T", " ")[:19])
    ampm = "AM" if x.hour < 12 else "PM"
    h12 = x.hour % 12 or 12
    hm = f"{h12}:{x.minute:02d} {ampm}" if lang == "en" else f"{h12}:{x.minute:02d}"
    return f"{x:%d-%m-%Y}, {hm}"


def _who(subjects: list[dict[str, Any]], lang: str) -> Any:
    lab = {x["value"]: assist.short(x.get("label")) for x in subjects if x.get("label")}

    def fn(n: str | None) -> str:
        if not n:
            return "सब्जेक्ट" if lang == "hi" else "the subjects"
        sl = lab.get(n)
        if sl and lang == "hi":
            sl = re.sub(r"^Suspect", "संदिग्ध", re.sub(r"^Complainant", "शिकायतकर्ता", sl))
        return f"{n} ({sl})" if sl else n

    return fn


def _cite(names: dict[str, str], version: int, fid: Any, line: Any, **extra: Any) -> dict[str, Any] | None:
    if not fid:
        return None
    return {"file_id": fid, "file": names.get(fid, fid), "line": int(line) if line is not None else None, "version": version, **extra}


def _file_cites(fs: list[dict[str, Any]], version: int, note: str = "Case evidence file") -> list[dict[str, Any]]:
    return [{"file_id": f["id"], "file": f["name"], "line": None, "version": version, "text": note} for f in fs[:5]]


def _register_figs(figs: Any, ans: dict[str, Any]) -> None:
    """Register every number inside structured dossier fields computed by code so validate_answer passes cleanly."""
    for s in ans.get("sections") or []:
        figs.add(s.get("title"), s.get("badge"))
        for k, v in s.get("rows") or []:
            figs.add(k, v)
    t = ans.get("table") or {}
    for row in t.get("rows") or []:
        for cell in row:
            figs.add(cell.get("value") if isinstance(cell, dict) else cell)
    for sen in ans.get("sentences") or []:
        figs.add(sen)
    figs.add(ans.get("answer"))


# ------------------------------------------------------------------------------------------------ extractors

def extract_ips(text: str) -> list[str]:
    """Return unique valid IPv4/IPv6 strings found in text, preserving order."""
    out: list[str] = []
    seen: set[str] = set()
    for m in IPV4_RX.finditer(text):
        try:
            ip = str(ipaddress.ip_address(m.group(1)))
            if ip not in seen:
                seen.add(ip)
                out.append(ip)
        except ValueError:
            continue
    for m in IPV6_RX.finditer(text):
        cand = m.group(1)
        if cand.count(":") < 2:
            continue
        try:
            ip = str(ipaddress.ip_address(cand))
            if ip not in seen:
                seen.add(ip)
                out.append(ip)
        except ValueError:
            continue
    return out


def extract_entities(q: str, ctx: dict[str, Any] | None = None) -> dict[str, Any]:
    """Pull IMEIs, IPs, and CGIs from the question and any circled text/items."""
    parts = [q]
    for it in (ctx or {}).get("items") or []:
        if it.get("kind") in ("imei", "ip", "tower", "text", "node", "link", "bar", "note"):
            parts.append(str(it.get("value") or ""))
        if it.get("label"):
            parts.append(str(it["label"]))
    blob = " \n ".join(parts)
    imeis = list(dict.fromkeys(IMEI_RX.findall(blob)))
    ips = extract_ips(blob)
    cells = list(dict.fromkeys(m.group(0) for m in CGI_RX.finditer(blob)))
    return {"imeis": imeis, "ips": ips, "cells": cells}


# ------------------------------------------------------------------------------------------------ Luhn & Decoders

def luhn_check_digit(base14: str) -> int:
    """Compute GSMA Luhn check digit for the 14-digit TAC+SNR base."""
    total = 0
    for idx, ch in enumerate(base14[:14]):
        d = int(ch)
        if idx % 2 == 1:
            d *= 2
            if d > 9:
                d = d // 10 + d % 10
        total += d
    return (10 - (total % 10)) % 10


def decode_imei_spec(raw: str) -> dict[str, Any]:
    """Parse structural IMEI fields (RBI, TAC, SNR, Luhn / SVN) offline."""
    d = re.sub(r"\D", "", raw)
    base14 = d[:14]
    tac = d[:8]
    rbi = d[:2]
    snr = d[8:14]
    expected_cd = luhn_check_digit(base14)
    full15 = f"{base14}{expected_cd}"
    rbi_desc = RBI_BODIES.get(rbi, f"GSMA Reporting Body {rbi}")
    synthetic = tac.startswith("35700000") or rbi == "00"
    if len(d) == 15:
        actual_cd = int(d[14])
        luhn_valid = actual_cd == expected_cd
        luhn_note = f"Valid ({actual_cd} matches computed check digit {expected_cd})" if luhn_valid else f"Invalid ({actual_cd} given, expected {expected_cd})"
        kind = "IMEI (15-digit standard)"
        svn = None
    elif len(d) == 16:
        luhn_valid = None
        svn = d[14:16]
        luhn_note = f"IMEISV format (SVN {svn}; computed Luhn check digit for 14-digit base is {expected_cd})"
        kind = "IMEISV (16-digit software version)"
    else:
        luhn_valid = None
        svn = None
        luhn_note = f"14-digit base (TAC+SNR); full 15-digit IMEI is {full15}"
        kind = "IMEI Base (14-digit TAC+SNR)"
    return {
        "raw": d, "base14": base14, "tac": tac, "rbi": rbi, "rbi_desc": rbi_desc, "snr": snr,
        "expected_cd": expected_cd, "full15": full15, "luhn_valid": luhn_valid, "luhn_note": luhn_note,
        "svn": svn, "kind": kind, "synthetic": synthetic,
    }


def decode_ip_spec(raw: str) -> dict[str, Any]:
    """Decode an IPv4 or IPv6 address (RFC scope, compression, prefix, offline netblock indicator)."""
    ip = ipaddress.ip_address(raw.strip())
    hints: list[str] = []
    for net, label in IP_RANGE_HINTS:
        if ip.version == net.version and ip in net:
            hints.append(label)
    flags: list[str] = []
    if ip.is_loopback:
        flags.append("Loopback")
    elif ip.is_link_local:
        flags.append("Link-local")
    elif ip.is_multicast:
        flags.append("Multicast")
    elif ip.is_private:
        flags.append("CGNAT Shared (RFC 6598)" if (ip.version == 4 and ip in ipaddress.ip_network("100.64.0.0/10")) else "Private (RFC 1918 / ULA)")
    elif ip.is_global:
        flags.append("Public / Global Unicast")
    else:
        flags.append("Reserved / Special")
    if ip.version == 4:
        subnet24 = str(ipaddress.ip_network(f"{ip}/24", strict=False))
        subnet16 = str(ipaddress.ip_network(f"{ip}/16", strict=False))
        extra = [("Class / /24 block", subnet24), ("/16 block", subnet16)]
    else:
        subnet64 = str(ipaddress.ip_network(f"{ip}/64", strict=False))
        subnet48 = str(ipaddress.ip_network(f"{ip}/48", strict=False))
        iid = ip.exploded.split(":")[4:]
        iid_str = ":".join(iid)
        extra = [("/64 LAN / mobile prefix", subnet64), ("/48 ISP routing prefix", subnet48), ("Interface ID (low 64 bits)", iid_str)]
    return {
        "raw": raw, "compressed": ip.compressed, "exploded": ip.exploded, "version": f"IPv{ip.version}",
        "scope": ", ".join(flags), "hint": hints[0] if hints else "No special carrier/service indicator in offline prefix table (confirm with WHOIS / ISP).",
        "extra": extra, "is_cgnat": ip.version == 4 and ip in ipaddress.ip_network("100.64.0.0/10"),
    }


def decode_cell_spec(raw: str) -> dict[str, Any]:
    """Parse MCC-MNC-LAC-CI from CGI or raw cell string."""
    m = CGI_RX.search(raw)
    if not m:
        return {"raw": raw, "cgi": raw, "country": "Unknown", "operator_hint": None, "mcc": None, "mnc": None, "lac": None, "ci": None}
    mcc, mnc, lac, ci = m.group(1), m.group(2), m.group(3), m.group(4)
    country = "India (MCC 404/405)" if mcc in ("404", "405") else f"MCC {mcc}"
    op = INDIA_MNCS.get(mnc) or f"MNC {mnc}"
    return {"raw": raw, "cgi": m.group(0), "country": country, "operator_hint": op, "mcc": mcc, "mnc": mnc, "lac": lac, "ci": ci}


# ------------------------------------------------------------------------------------------------ decode composer

def wants_decode(q: str, ents: dict[str, Any], ctx: dict[str, Any]) -> bool:
    has_tech = bool(ents["imeis"] or ents["ips"] or ents["cells"])
    if not has_tech:
        return False
    if DECODE_TRIGGER.search(q):
        return True
    if ctx.get("items") and any(i.get("kind") in ("imei", "ip") for i in ctx["items"]):
        return True
    # Direct bare IMEI or IP question ("what is 357000000001023?" or "100.64.12.5")
    if ents["ips"] and len(q.split()) <= 10 and not re.search(r"\b(who used|sessions? at|at \d{2}[-/]\d{2})\b", q, re.I):
        return True
    if ents["imeis"] and re.search(r"\b(decode|tac|luhn|snr|handset|device|model|details?|info|check|validate|is this)\b", q, re.I):
        return True
    return False


def compose_decode(case_id: str, q: str, ents: dict[str, Any], lang: str, subjects: list[dict[str, Any]], figs: Any) -> dict[str, Any]:
    """Decode IMEIs, IPs, and CGIs structurally and cross-reference all case records."""
    H = lang == "hi"  # noqa: N806
    who = _who(subjects, lang)
    version = store.dataset_version(case_id)
    fs = store.imported(case_id)
    names = {f["id"]: f["name"] for f in fs}
    sections: list[dict[str, Any]] = []
    proof: list[dict[str, Any]] = []
    sentences: list[str] = []
    table_rows: list[list[Any]] = []
    table_cols = [
        {"key": "item", "label": "आइटम" if H else "Entity"},
        {"key": "detail", "label": "विवरण" if H else "Details"},
        {"key": "records", "label": "रिकॉर्ड" if H else "Records"},
        {"key": "span", "label": "अवधि" if H else "Date span"},
    ]
    files_seen: list[dict[str, str]] = []
    con = connect()
    try:
        # 1. Decode IMEIs
        for imei_raw in ents["imeis"][:4]:
            spec = decode_imei_spec(imei_raw)
            kv: list[list[str]] = [
                ["Format" if not H else "प्रारूप", spec["kind"]],
                ["RBI" if not H else "RBI", f"{spec['rbi']} - {spec['rbi_desc']}"],
                ["TAC (8 digits)" if not H else "TAC (8 अंक)", spec["tac"]],
                ["SNR (6 digits)" if not H else "SNR (6 अंक)", spec["snr"]],
                ["Luhn check" if not H else "Luhn जाँच", spec["luhn_note"]],
            ]
            if spec["synthetic"]:
                kv.append(["Range note" if not H else "नोट", "Training/synthetic TAC (not an OEM commercial batch)" if not H else "प्रशिक्षण/सिंथेटिक TAC"])
            case_hits = 0
            sims_rows: list[Any] = []
            if fs:
                sims_rows = con.execute(
                    f"SELECT target, imei, count(*) n, min(start) a, max(start) b FROM {src(fs)} "
                    f"WHERE left(imei, 14) = ? AND NOT coalesce(damaged, false) GROUP BY 1, 2 ORDER BY 3 DESC",
                    [spec["base14"]],
                ).fetchall()
                case_hits = sum(int(r[2]) for r in sims_rows)
                cites = con.execute(
                    f"SELECT file_id, line_no, start, target, other, service, cell_first FROM {src(fs)} "
                    f"WHERE left(imei, 14) = ? AND NOT coalesce(damaged, false) ORDER BY start, file_id, line_no LIMIT 8",
                    [spec["base14"]],
                ).fetchall()
                for c in cites:
                    txt = f"IMEI {spec['raw']}: {who(c[3])} with {c[4] or '-'} ({c[5]}) at {_when(c[2], lang)}"
                    proof.append({**(_cite(names, version, c[0], c[1]) or {}), "time": str(c[2]), "text": txt})
                    if not any(x["id"] == c[0] for x in files_seen):
                        fobj = next((x for x in fs if x["id"] == c[0]), None)
                        if fobj:
                            files_seen.append({"id": fobj["id"], "name": fobj["name"], "operator": fobj["operator"], "layout": fobj["layout"]})
            sim_txt = ", ".join(f"{who(r[0])} ({_inr(r[2])})" for r in sims_rows[:5] if r[0]) or ("None in case files" if not H else "केस फ़ाइलों में नहीं")
            kv.append(["Records in case" if not H else "केस में रिकॉर्ड", _inr(case_hits)])
            kv.append(["SIMs / Targets seen" if not H else "देखे गए SIM / नंबर", sim_txt])
            span_txt = f"{_when(min(r[3] for r in sims_rows), lang)} to {_when(max(r[4] for r in sims_rows), lang)}" if sims_rows else "-"
            kv.append(["Active span" if not H else "सक्रिय अवधि", span_txt])
            sections.append({
                "title": f"IMEI {spec['raw']}",
                "badge": "Valid Luhn" if spec["luhn_valid"] is True else ("Check digit fail" if spec["luhn_valid"] is False else spec["kind"]),
                "rows": kv,
            })
            table_rows.append([f"IMEI {spec['raw']}", f"TAC {spec['tac']} / SNR {spec['snr']}", _inr(case_hits), span_txt])
            sline = (
                f"IMEI {spec['raw']} uses TAC {spec['tac']} ({spec['rbi_desc']}) and serial {spec['snr']}; {spec['luhn_note']}. "
                + (f"In this case it appears in {_inr(case_hits)} records on {sim_txt}." if case_hits else "It does not appear in the imported case records.")
                if not H else
                f"IMEI {spec['raw']} में TAC {spec['tac']} ({spec['rbi_desc']}) और सीरियल {spec['snr']} है; {spec['luhn_note']}। "
                + (f"इस केस में इसके {_inr(case_hits)} रिकॉर्ड हैं ({sim_txt})।" if case_hits else "यह इस केस की फ़ाइलों में नहीं मिला।")
            )
            sentences.append(sline)

        # 2. Decode IPs
        ipdr_fs = [f for f in fs if f.get("family") == "ipdr"] or fs
        for ip_raw in ents["ips"][:4]:
            spec = decode_ip_spec(ip_raw)
            kv = [
                ["Version / Scope" if not H else "प्रकार / स्कोप", f"{spec['version']} - {spec['scope']}"],
                ["Compressed form" if not H else "संक्षिप्त रूप", spec["compressed"]],
                ["Expanded form" if not H else "पूरा रूप", spec["exploded"]],
                *spec["extra"],
                ["Network indicator" if not H else "नेटवर्क संकेत", spec["hint"]],
            ]
            ip_rows: list[Any] = []
            if fs:
                ip_rows = con.execute(
                    f"""SELECT CASE WHEN public_ip = ? THEN 'Public IP' WHEN private_ip = ? THEN 'Private IP' ELSE 'Destination IP' END AS role,
                               target, COALESCE(dest_port, public_port) AS port, count(*) n,
                               sum(coalesce(bytes_up, 0)) up_b, sum(coalesce(bytes_down, 0)) down_b, min(start) a, max(start) b
                        FROM {src(ipdr_fs)}
                        WHERE (public_ip = ? OR private_ip = ? OR dest_ip = ?) AND NOT coalesce(damaged, false)
                        GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT 20""",
                    [spec["compressed"], spec["compressed"], spec["compressed"], spec["compressed"], spec["compressed"]],
                ).fetchall()
                cites = con.execute(
                    f"""SELECT file_id, line_no, start, target, public_ip, dest_ip, COALESCE(dest_port, public_port), bytes_up, bytes_down
                        FROM {src(ipdr_fs)}
                        WHERE (public_ip = ? OR private_ip = ? OR dest_ip = ?) AND NOT coalesce(damaged, false)
                        ORDER BY start, file_id, line_no LIMIT 8""",
                    [spec["compressed"], spec["compressed"], spec["compressed"]],
                ).fetchall()
                for c in cites:
                    txt = f"IP {spec['compressed']}: {who(c[3])} -> {c[5] or c[4]} port {c[6] or '-'} at {_when(c[2], lang)}"
                    proof.append({**(_cite(names, version, c[0], c[1]) or {}), "time": str(c[2]), "text": txt})
            hits = sum(int(r[3]) for r in ip_rows)
            ports_used = sorted({int(r[2]) for r in ip_rows if r[2] is not None})
            port_desc = ", ".join(f"{p} ({analyses.PORTS[p]})" if p in analyses.PORTS else str(p) for p in ports_used[:5]) or "-"
            subs_used = ", ".join(who(r[1]) for r in dict.fromkeys((r[1], r[1]) for r in ip_rows if r[1])) or ("None in case" if not H else "कोई नहीं")
            up_total = sum(int(r[4] or 0) for r in ip_rows)
            down_total = sum(int(r[5] or 0) for r in ip_rows)
            span_txt = f"{_when(min(r[6] for r in ip_rows), lang)} to {_when(max(r[7] for r in ip_rows), lang)}" if ip_rows else "-"
            kv.append(["Sessions in case" if not H else "केस में सेशन", _inr(hits)])
            kv.append(["Subscribers seen" if not H else "देखे गए नंबर", subs_used])
            kv.append(["Ports (indicator only)" if not H else "पोर्ट", port_desc])
            if hits:
                kv.append(["Traffic (Up / Down)" if not H else "डेटा (Up / Down)", f"{_bytes_txt(up_total)} / {_bytes_txt(down_total)}"])
            sections.append({
                "title": f"{spec['version']} {spec['compressed']}",
                "badge": spec["scope"].split(",")[0],
                "rows": kv,
            })
            table_rows.append([spec["compressed"], spec["hint"], _inr(hits), span_txt])
            sline = (
                f"{spec['compressed']} is a {spec['version']} {spec['scope']} address ({spec['hint']}). "
                + (f"In the case IPDR it appears in {_inr(hits)} sessions involving {subs_used} on ports {port_desc}." if hits
                   else "It does not appear in the case IPDR files.")
                if not H else
                f"{spec['compressed']} एक {spec['version']} ({spec['scope']}) पता है; {spec['hint']}। "
                + (f"केस के IPDR में इसके {_inr(hits)} सेशन मिले ({subs_used})।" if hits else "यह केस के IPDR रिकॉर्ड में नहीं मिला।")
            )
            sentences.append(sline)

        # 3. Decode CGIs / Cells (when no IP/IMEI took priority or cell explicitly asked)
        for cell_raw in ents["cells"][:4]:
            spec = decode_cell_spec(cell_raw)
            tinfo = None
            if towers.parquet().is_file():
                trows = con.execute(f"SELECT address, lat, lon, operator, azimuth FROM '{towers.parquet()}' WHERE cell = ? OR cell_key = ? LIMIT 1", [spec["cgi"], spec["cgi"].upper()]).fetchone()
                if trows:
                    tinfo = {"address": trows[0], "lat": trows[1], "lon": trows[2], "op": trows[3], "az": trows[4]}
            c_rows = con.execute(
                f"SELECT target, count(*) n, min(start) a, max(start) b FROM {src(fs)} "
                f"WHERE (upper(coalesce(cell_first, '')) = ? OR upper(coalesce(cell_last, '')) = ?) AND NOT coalesce(damaged, false) "
                f"GROUP BY 1 ORDER BY 2 DESC LIMIT 10",
                [spec["cgi"].upper(), spec["cgi"].upper()],
            ).fetchall() if fs else []
            hits = sum(int(r[1]) for r in c_rows)
            if not proof and fs and hits:
                cites = con.execute(
                    f"SELECT file_id, line_no, start, target, other, service FROM {src(fs)} "
                    f"WHERE (upper(coalesce(cell_first, '')) = ? OR upper(coalesce(cell_last, '')) = ?) AND NOT coalesce(damaged, false) "
                    f"ORDER BY start, file_id, line_no LIMIT 6",
                    [spec["cgi"].upper(), spec["cgi"].upper()],
                ).fetchall()
                for c in cites:
                    proof.append({**(_cite(names, version, c[0], c[1]) or {}), "time": str(c[2]), "text": f"Tower {spec['cgi']}: {who(c[3])} ({c[5]})"})
            kv = [
                ["MCC / Country" if not H else "MCC / देश", f"{spec['mcc'] or '-'} ({spec['country']})"],
                ["MNC / Operator" if not H else "MNC / ऑपरेटर", f"{spec['mnc'] or '-'} ({(tinfo or {}).get('op') or spec['operator_hint'] or '-'})"],
                ["LAC / Cell ID" if not H else "LAC / Cell ID", f"LAC {spec['lac'] or '-'}, Cell {spec['ci'] or '-'}"],
                ["Tower location" if not H else "टावर स्थान", (tinfo or {}).get("address") or ("Not in tower database" if not H else "टावर सूची में नहीं")],
                ["Records on tower" if not H else "इस टावर पर रिकॉर्ड", _inr(hits)],
            ]
            if tinfo and tinfo.get("lat") is not None:
                kv.append(["Coordinates", f"{tinfo['lat']:.4f}, {tinfo['lon']:.4f}" + (f" (azimuth {tinfo['az']} deg)" if tinfo.get("az") is not None else "")])
            span_txt = f"{_when(min(r[2] for r in c_rows), lang)} to {_when(max(r[3] for r in c_rows), lang)}" if c_rows else "-"
            sections.append({"title": f"Cell {spec['cgi']}", "badge": (tinfo or {}).get("address") or spec["operator_hint"] or "CGI", "rows": kv})
            table_rows.append([spec["cgi"], (tinfo or {}).get("address") or spec["operator_hint"] or "CGI", _inr(hits), span_txt])
            sentences.append(
                f"Cell {spec['cgi']} resolves to {spec['operator_hint']} ({spec['country']}), LAC {spec['lac']}, Cell {spec['ci']}"
                + (f" at {tinfo['address']}" if tinfo and tinfo.get("address") else "")
                + f", with {_inr(hits)} case records."
            )
    finally:
        con.close()

    if not proof:
        proof = _file_cites(fs, version, "Checked all imported case files for this technical identifier")

    ans: dict[str, Any] = {
        "lang": lang,
        "layout": "dossier",
        "answer": sentences[0] if sentences else ("Decoded technical parameters." if not H else "तकनीकी विवरण डिकोड किया गया।"),
        "sentences": sentences,
        "sections": sections,
        "table": {"cols": table_cols, "rows": table_rows} if len(table_rows) > 1 else None,
        "proof": {"rows": proof[:30], "count": len(proof), "records": None},
        "files_used": files_seen or [{"id": f["id"], "name": f["name"], "operator": f["operator"], "layout": f["layout"]} for f in fs[:6]],
        "limits": [
            "TAC/RBI and offline ASN prefixes identify structure and carrier ranges; confirm live attribution via nodal/WHOIS requests."
            if not H else "TAC/RBI और IP रेंज केवल संरचना व नेटवर्क संकेत देते हैं; आधिकारिक पुष्टि नोडल अनुरोध से करें।",
        ],
        "next": [
            "Show records for these files",
            "Which subjects used this handset or IP?",
            "List all uploaded evidence files",
        ] if not H else ["इस हैंडसेट या IP के सभी रिकॉर्ड दिखाओ", "सभी अपलोड की गई फ़ाइलें दिखाओ"],
        "how": {"by": "decoder"},
    }
    _register_figs(figs, ans)
    return ans


# ------------------------------------------------------------------------------------------------ file keeper

def match_files(case_id: str, q: str, ctx: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Find evidence files explicitly named by filename, F-0001 display code, URL path, or marked file ref."""
    all_files = store.files(case_id)
    matched: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    def add(f: dict[str, Any] | None) -> None:
        if f and f["id"] not in seen_ids:
            seen_ids.add(f["id"])
            matched.append(f)

    # 1. URL path /cases/<id>/evidence/<fid>
    path = str((ctx or {}).get("path") or "")
    m_path = re.search(r"/evidence/([A-Za-z0-9._-]+)", path)
    if m_path:
        add(next((f for f in all_files if f["id"] == m_path.group(1)), None))

    # 2. Marked file: refs or filters.files
    for it in (ctx or {}).get("items") or []:
        if it.get("kind") == "file":
            add(next((f for f in all_files if f["id"] == it.get("value")), None))
    f_filter = str(((ctx or {}).get("filters") or {}).get("files") or "")
    if f_filter:
        for fid in f_filter.split(","):
            add(next((f for f in all_files if f["id"] == fid.strip()), None))

    # 3. Display code F-0001 .. F-NNNN (1-based index in Evidence view)
    for m_code in FILE_CODE_RX.finditer(q):
        idx = int(m_code.group(1)) - 1
        if 0 <= idx < len(all_files):
            add(all_files[idx])

    # 4. File IDs or filenames/stems mentioned directly in question
    low = q.lower()
    for f in all_files:
        fid_low = f["id"].lower()
        name_low = f["name"].lower()
        stem = re.sub(r"\.(csv|xlsx|xls|tsv|txt)$", "", name_low)
        if fid_low in low or name_low in low or (len(stem) >= 5 and re.search(r"(?<![A-Za-z0-9_])" + re.escape(stem) + r"(?![A-Za-z0-9_])", low)):
            add(f)

    # 5. "this file" when on /evidence/:fid or single marked file
    if not matched and re.search(r"\bthis file\b|is file|इस फ़ाइल", q, re.I) and m_path:
        add(next((f for f in all_files if f["id"] == m_path.group(1)), None))

    return matched


def wants_file_keeper(q: str, matched_files: list[dict[str, Any]], ctx: dict[str, Any]) -> bool:
    if any(i.get("kind") == "file" for i in ctx.get("items") or []):
        return True
    if FILES_TRIGGER.search(q) and not re.search(r"\b(how many (calls|sms|messages|contacts)|between|night|tower)\b", q, re.I):
        return True
    # Direct question about named file(s) without asking for specific CDR metric inside it
    if matched_files and not re.search(r"\b(how many calls|top contacts|night|who called|silence|colocation|between \d)\b", q, re.I):
        return True
    return False


def _file_badge(f: dict[str, Any]) -> str:
    if f.get("excluded"):
        return "Excluded"
    if f["status"] == "imported":
        q = f.get("quality") or {}
        return f"Imported ({_inr(q.get('rows') or 0)} rows)"
    return str(f.get("status") or "Unknown").capitalize()


def _cnt(v: Any) -> int:
    if isinstance(v, dict):
        return sum(int(x or 0) for x in v.values())
    return int(v or 0)


def _qual_reasons(qual: dict[str, Any]) -> dict[str, int]:
    out: dict[str, int] = {}
    for key in ("reasons", "damage", "skipped"):
        val = qual.get(key)
        if isinstance(val, dict):
            for k, n in val.items():
                if n:
                    out[str(k)] = out.get(str(k), 0) + int(n)
    return out


def compose_files(case_id: str, q: str, target_files: list[dict[str, Any]], lang: str, subjects: list[dict[str, Any]], figs: Any) -> dict[str, Any]:
    """Complete file-keeper dossier for specific evidence file(s) or full case file inventory."""
    H = lang == "hi"  # noqa: N806
    who = _who(subjects, lang)
    all_files = store.files(case_id)
    version = store.dataset_version(case_id)
    if not all_files:
        return {
            "lang": lang, "layout": "nothing",
            "answer": "इस केस में अभी कोई फ़ाइल अपलोड नहीं हुई है।" if H else "No evidence files have been uploaded to this case yet.",
            "proof": {"rows": [], "count": 0, "records": None},
        }

    code_of = {f["id"]: f"F-{i + 1:04d}" for i, f in enumerate(all_files)}
    names = {f["id"]: f["name"] for f in all_files}
    chosen = target_files or all_files
    # If user asked specifically about skipped/damaged/excluded/quality issues across case
    only_issues = not target_files and bool(re.search(r"\b(skipped|damaged|bad|error|failed|excluded|issue|problem|warning|unimported|missing)\b|ख़राब|छूटी", q, re.I))
    sections: list[dict[str, Any]] = []
    proof: list[dict[str, Any]] = []
    t_rows: list[list[Any]] = []
    con = connect()
    try:
        if len(chosen) <= 3:
            # Detailed per-file dossier cards
            summaries: list[str] = []
            for f in chosen:
                qual = f.get("quality") or {}
                prov = f.get("provenance") or {}
                code = code_of[f["id"]]
                imp_rows = _cnt(qual.get("rows"))
                dmg = _cnt(qual.get("damaged"))
                skp = _cnt(qual.get("skipped"))
                dl = _cnt(qual.get("data_lines")) or imp_rows
                reasons = _qual_reasons(qual)
                reason_txt = ", ".join(f"{k}: {_inr(v)}" for k, v in reasons.items() if v) or ("None" if not H else "कोई नहीं")

                stats_kv: list[list[str]] = []
                if f["status"] == "imported" and f.get("parquet") and not f.get("excluded"):
                    r = con.execute(
                        f"SELECT count(*), min(start), max(start), count(DISTINCT target), count(DISTINCT other), count(DISTINCT left(imei, 14)), count(DISTINCT cell_first) "
                        f"FROM {src([f])} WHERE NOT coalesce(damaged, false)"
                    ).fetchone()
                    top_num = con.execute(
                        f"SELECT target, count(*) n FROM {src([f])} WHERE target IS NOT NULL AND NOT coalesce(damaged, false) GROUP BY 1 ORDER BY 2 DESC LIMIT 3"
                    ).fetchall()
                    cites = con.execute(
                        f"SELECT line_no, start, target, other, service, cell_first FROM {src([f])} WHERE NOT coalesce(damaged, false) ORDER BY line_no LIMIT 5"
                    ).fetchall()
                    for c in cites:
                        proof.append({**(_cite(names, version, f["id"], c[0]) or {}), "time": str(c[1]),
                                      "text": f"{code} {f['name']} line {c[0]}: {who(c[2])} ({c[4]})"})
                    span = f"{_when(r[1], lang)} to {_when(r[2], lang)}" if r and r[1] else "-"
                    stats_kv = [
                        ["Date span" if not H else "दिनांक अवधि", span],
                        ["Clean rows / Distinct contacts" if not H else "सही पंक्तियाँ / अलग संपर्क", f"{_inr(r[0] if r else 0)} / {_inr(r[4] if r else 0)}"],
                        ["Distinct IMEIs / Towers" if not H else "अलग IMEI / टावर", f"{_inr(r[5] if r else 0)} / {_inr(r[6] if r else 0)}"],
                        ["Main subject / number" if not H else "मुख्य नंबर", ", ".join(f"{who(x[0])} ({_inr(x[1])})" for x in top_num) or "-"],
                    ]
                else:
                    proof.append({"file_id": f["id"], "file": f["name"], "line": None, "version": version, "text": f"{code} {f['name']} ({f['status']})"})

                hdr = f.get("header") or []
                hdr_preview = ", ".join(str(x) for x in hdr[:12]) + (f" (+{len(hdr) - 12} more)" if len(hdr) > 12 else "")
                prov_parts = [f"{k}: {v}" for k, v in (("Sender", prov.get("sender")), ("Nodal", prov.get("nodal_officer")),
                                                        ("Received", prov.get("received_on")), ("Ref", prov.get("reference"))) if v]
                kv: list[list[str]] = [
                    ["Evidence code / ID" if not H else "फ़ाइल कोड", f"{code} ({f['id']})"],
                    ["Type / Operator" if not H else "प्रकार / ऑपरेटर", f"{(f.get('family') or f.get('kind') or '-').upper()} ({f.get('operator') or 'Unknown'})"],
                    ["Detected layout" if not H else "लेआउट", f"{f.get('label') or f.get('layout') or '-'} (header line {f.get('header_line') or 1})"],
                    ["SHA-256 hash", f"{f['sha256'][:16]}...{f['sha256'][-8:]}" if f.get("sha256") else "-"],
                    ["File size" if not H else "आकार", _bytes_txt(int(f.get("size") or 0))],
                    ["Rows (imported / data / damaged / skipped)", f"{_inr(imp_rows)} imported of {_inr(dl)} lines ({_inr(dmg)} damaged, {_inr(skp)} skipped)"],
                    ["Damage / skip reasons" if not H else "ख़राब कारण", reason_txt],
                    ["Chain of custody" if not H else "हिरासत श्रृंखला", "; ".join(prov_parts) or (f"Uploaded by {f.get('created_by') or 'IO'}")],
                    ["Columns detected" if not H else "कॉलम", hdr_preview or "-"],
                    *stats_kv,
                ]
                sections.append({"title": f"{code} · {f['name']}", "badge": _file_badge(f), "rows": kv})
                t_rows.append([code, f["name"], (f.get("kind") or f.get("family") or "-").upper(), f.get("operator") or "-", _inr(imp_rows), _inr(dmg + skp), _file_badge(f)])
                summaries.append(
                    f"{code} ({f['name']}) is a {f.get('operator') or ''} {(f.get('label') or f.get('kind') or 'evidence')} file with {_inr(imp_rows)} imported rows"
                    + (f", {_inr(dmg)} damaged" if dmg else "")
                    + (f", {_inr(skp)} skipped" if skp else "")
                    + f", SHA-256 starting {str(f.get('sha256') or '')[:12]}."
                )
            headline = summaries[0] if len(summaries) == 1 else " ".join(summaries)
        else:
            # Full case inventory or issue audit
            total_rows = 0
            total_dmg = 0
            total_skip = 0
            ops: dict[str, int] = {}
            kinds: dict[str, int] = {}
            for f in all_files:
                qual = f.get("quality") or {}
                r_n = _cnt(qual.get("rows"))
                d_n = _cnt(qual.get("damaged"))
                s_n = _cnt(qual.get("skipped"))
                total_rows += r_n
                total_dmg += d_n
                total_skip += s_n
                op = f.get("operator") or "Unclassified"
                ops[op] = ops.get(op, 0) + 1
                kd = f.get("kind") or f.get("family") or "other"
                kinds[kd] = kinds.get(kd, 0) + 1
                if only_issues and not (d_n or s_n or f["status"] != "imported" or f.get("excluded")):
                    continue
                t_rows.append([code_of[f["id"]], f["name"], kd.upper(), op, _inr(r_n), _inr(d_n + s_n), _file_badge(f)])
                if len(proof) < 12:
                    if f["status"] == "imported" and f.get("parquet") and not f.get("excluded"):
                        row1 = con.execute(f"SELECT line_no, start, target FROM {src([f])} ORDER BY line_no LIMIT 1").fetchone()
                        line_no = row1[0] if row1 else None
                    else:
                        line_no = None
                    reason_txt = ", ".join(f"{k}:{v}" for k, v in _qual_reasons(qual).items() if v)
                    proof.append({"file_id": f["id"], "file": f["name"], "line": line_no, "version": version,
                                  "text": f"{code_of[f['id']]} {f['name']}: {_inr(r_n)} rows" + (f" ({reason_txt})" if reason_txt else "")})
            imp_cnt = sum(1 for f in all_files if f["status"] == "imported" and not f.get("excluded"))
            sections.append({
                "title": "Case Evidence Keeper Summary" if not H else "केस साक्ष्य सारांश",
                "badge": f"{len(all_files)} files",
                "rows": [
                    ["Total files / Imported active", f"{len(all_files)} uploaded ({imp_cnt} imported active)"],
                    ["Total rows / Damaged / Skipped", f"{_inr(total_rows)} rows ({_inr(total_dmg)} damaged, {_inr(total_skip)} skipped)"],
                    ["Operators", ", ".join(f"{k}: {v}" for k, v in sorted(ops.items(), key=lambda kv: -kv[1]))],
                    ["Record types", ", ".join(f"{k.upper()}: {v}" for k, v in sorted(kinds.items(), key=lambda kv: -kv[1]))],
                ],
            })
            if only_issues:
                headline = (
                    f"{len(t_rows)} of {len(all_files)} files have skipped, damaged, or non-imported rows ({_inr(total_dmg)} damaged, {_inr(total_skip)} skipped total)."
                    if t_rows else f"All {len(all_files)} uploaded files imported cleanly with 0 skipped or damaged rows."
                )
            else:
                headline = f"This case holds {len(all_files)} uploaded evidence files ({imp_cnt} active) covering {_inr(total_rows)} records across {', '.join(ops)}."
            summaries = [headline]
    finally:
        con.close()

    if not proof:
        proof = _file_cites(chosen, version, "Evidence file metadata")

    ans: dict[str, Any] = {
        "lang": lang,
        "layout": "dossier",
        "answer": headline,
        "sentences": summaries[:4],
        "sections": sections,
        "table": {
            "cols": [
                {"key": "code", "label": "कोड" if H else "Code"},
                {"key": "name", "label": "फ़ाइल" if H else "File"},
                {"key": "kind", "label": "प्रकार" if H else "Type"},
                {"key": "op", "label": "ऑपरेटर" if H else "Operator"},
                {"key": "rows", "label": "पंक्तियाँ" if H else "Rows"},
                {"key": "issues", "label": "ख़राब" if H else "Issues"},
                {"key": "status", "label": "स्थिति" if H else "Status"},
            ],
            "rows": t_rows[:40],
        } if t_rows else None,
        "proof": {"rows": proof[:30], "count": len(proof), "records": None},
        "files_used": [{"id": f["id"], "name": f["name"], "operator": f.get("operator") or "", "layout": f.get("layout") or ""} for f in chosen[:20]],
        "limits": ["Original evidence files are stored write-once with SHA-256 hashes verified at upload." if not H
                   else "मूल फ़ाइलें SHA-256 हैश के साथ सुरक्षित रखी गई हैं।"],
        "next": [
            "Which files have skipped or damaged rows?",
            "Show records from this file" if len(chosen) == 1 else "Who stands out in these records?",
            "Show the timeline of events",
        ] if not H else ["किन फ़ाइलों में ख़राब पंक्तियाँ हैं?", "इन रिकॉर्ड में मुख्य संपर्क कौन हैं?"],
        "how": {"by": "file_keeper"},
    }
    _register_figs(figs, ans)
    return ans


# ------------------------------------------------------------------------------------------------ marked / circled items

def compose_marked_entities(case_id: str, q: str, ctx: dict[str, Any], lang: str, subjects: list[dict[str, Any]], params: dict[str, Any], figs: Any) -> dict[str, Any] | None:
    """Resolve non-row circled items (`file:`, `imei:`, `ip:`, `num:`, `tower:`, `finding:`, `day:`, `hour:`, `tool:`, `text:`)."""
    items = ctx.get("items") or []
    if not items:
        return None
    H = lang == "hi"  # noqa: N806
    who = _who(subjects, lang)
    version = store.dataset_version(case_id)
    fs = store.imported(case_id)
    names = {f["id"]: f["name"] for f in fs}

    # Priority 1: circled file(s)
    file_ids = [i["value"] for i in items if i["kind"] == "file"]
    if file_ids:
        picked = [f for f in store.files(case_id) if f["id"] in file_ids]
        if picked:
            return compose_files(case_id, q, picked, lang, subjects, figs)

    # Priority 2: circled IMEIs, IPs, or text/nodes/links containing technical IDs
    ents = extract_entities("", ctx)
    if ents["imeis"] or ents["ips"] or (ents["cells"] and not any(i["kind"] == "tower" for i in items)):
        return compose_decode(case_id, q or "decode", ents, lang, subjects, figs)

    # Priority 3: circled findings
    findings = [i for i in items if i["kind"] == "finding"]
    if findings:
        from . import outcome
        sections = []
        proof: list[dict[str, Any]] = []
        summaries: list[str] = []
        for it in findings[:4]:
            fnd = outcome.get(it["value"])
            if not fnd:
                continue
            facts = fnd.get("facts") or []
            kv = [
                ["Finding ID", fnd["id"]],
                ["Status", str(fnd.get("status") or "-")],
                ["Note", str(fnd.get("note") or "-")],
                ["Linked facts", _inr(len(facts))],
            ]
            for fc in facts[:6]:
                cite = fc.get("cite") or {}
                if cite.get("file_id"):
                    proof.append({**cite, "file": names.get(cite["file_id"], cite["file_id"]), "version": version, "text": fc.get("text") or fnd.get("title")})
                kv.append(["Evidence point", str(fc.get("text") or "-")[:120]])
            sections.append({"title": fnd.get("title") or fnd["id"], "badge": str(fnd.get("status") or "Finding"), "rows": kv})
            summaries.append(f"Finding {fnd['id']} ({fnd.get('title')}): {_inr(len(facts))} linked evidence points, status {fnd.get('status')}.")
        if sections:
            if not proof:
                proof = _file_cites(fs, version, "Case finding")
            ans = {
                "lang": lang, "layout": "dossier", "answer": summaries[0], "sentences": summaries,
                "sections": sections, "proof": {"rows": proof[:20], "count": len(proof), "records": None},
                "files_used": [{"id": f["id"], "name": f["name"], "operator": f["operator"], "layout": f["layout"]} for f in fs[:5]],
                "limits": [], "next": ["Why?", "Show records for this finding"], "how": {"by": "marked"},
            }
            _register_figs(figs, ans)
            return ans

    # Priority 4: circled number(s) (`num:`)
    nums = [norm_number(i["value"]) for i in items if i["kind"] == "num"]
    if nums and fs:
        con = connect()
        try:
            sections = []
            proof = []
            summaries = []
            for num in nums[:3]:
                r = con.execute(
                    f"""SELECT count(*),
                               count(*) FILTER (WHERE service IN ('VOICE', 'VIDEO')),
                               count(*) FILTER (WHERE service = 'SMS'),
                               sum(coalesce(duration, 0)) FILTER (WHERE service IN ('VOICE', 'VIDEO')),
                               count(*) FILTER (WHERE hour(start) >= 22 OR hour(start) < 6),
                               count(DISTINCT CASE WHEN target = ? THEN other ELSE target END),
                               count(DISTINCT left(imei, 14)),
                               min(start), max(start)
                        FROM {src(fs)} WHERE (target = ? OR other = ?) AND NOT coalesce(damaged, false)""",
                    [num, num, num],
                ).fetchone()
                top_c = con.execute(
                    f"SELECT CASE WHEN target = ? THEN other ELSE target END AS cp, count(*) n FROM {src(fs)} "
                    f"WHERE (target = ? OR other = ?) AND NOT coalesce(damaged, false) AND other IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 4",
                    [num, num, num],
                ).fetchall()
                top_t = con.execute(
                    f"SELECT cell_first, max(bts_first), count(*) n FROM {src(fs)} "
                    f"WHERE target = ? AND cell_first IS NOT NULL AND NOT coalesce(damaged, false) GROUP BY 1 ORDER BY 3 DESC LIMIT 3",
                    [num],
                ).fetchall()
                cites = con.execute(
                    f"SELECT file_id, line_no, start, target, other, service, duration FROM {src(fs)} "
                    f"WHERE (target = ? OR other = ?) AND NOT coalesce(damaged, false) ORDER BY start, file_id, line_no LIMIT 8",
                    [num, num],
                ).fetchall()
                for c in cites:
                    proof.append({**(_cite(names, version, c[0], c[1]) or {}), "time": str(c[2]),
                                  "text": f"{who(c[3])} -> {who(c[4])} ({c[5]}) at {_when(c[2], lang)}"})
                tot = int(r[0] or 0) if r else 0
                span = f"{_when(r[7], lang)} to {_when(r[8], lang)}" if r and r[7] else "-"
                sections.append({
                    "title": who(num),
                    "badge": f"{_inr(tot)} records",
                    "rows": [
                        ["Total records / Talk time", f"{_inr(tot)} records ({_inr((r[1] if r else 0) or 0)} calls, {_inr((r[2] if r else 0) or 0)} SMS), {_dur(int((r[3] if r else 0) or 0), lang)}"],
                        ["Night records / Contacts", f"{_inr((r[4] if r else 0) or 0)} night records, {_inr((r[5] if r else 0) or 0)} distinct contacts"],
                        ["Handsets (IMEIs) / Span", f"{_inr((r[6] if r else 0) or 0)} IMEIs, {span}"],
                        ["Top contacts", ", ".join(f"{who(x[0])} ({_inr(x[1])})" for x in top_c if x[0]) or "-"],
                        ["Frequent towers", ", ".join(f"{x[0]}" + (f" ({x[1]})" if x[1] else "") + f" ({_inr(x[2])})" for x in top_t) or "-"],
                    ],
                })
                summaries.append(
                    f"{who(num)} appears in {_inr(tot)} records ({_inr((r[1] if r else 0) or 0)} calls, {_inr((r[2] if r else 0) or 0)} SMS, {_dur(int((r[3] if r else 0) or 0), lang)} talk time) across {_inr((r[5] if r else 0) or 0)} contacts."
                )
        finally:
            con.close()
        if not proof:
            proof = _file_cites(fs, version, "Checked case records for circled number")
        ans = {
            "lang": lang, "layout": "dossier", "answer": summaries[0], "sentences": summaries, "sections": sections,
            "proof": {"rows": proof[:30], "count": len(proof), "records": {"number": nums[0]}},
            "files_used": [{"id": f["id"], "name": f["name"], "operator": f["operator"], "layout": f["layout"]} for f in fs[:6]],
            "limits": ["Call records show the phone used, not the person holding it."],
            "next": [f"Top contacts of {nums[0]}", f"Where was {nums[0]} at night?", "Show night calls"],
            "how": {"by": "marked"},
        }
        _register_figs(figs, ans)
        return ans

    # Priority 5: circled tower(s)
    tws = [i["value"] for i in items if i["kind"] == "tower"]
    if tws:
        return compose_decode(case_id, q, {"imeis": [], "ips": [], "cells": tws}, lang, subjects, figs)

    # Priority 6: circled analysis tool (`tool:`)
    tools = [i["value"] for i in items if i["kind"] == "tool"]
    if tools:
        tool_map = {
            "common": "common", "devices": "devices", "colocation": "colocation", "night": "night",
            "ipdr": "cgnat", "ipdr_lookup": "ipdr_lookup", "cgnat": "cgnat", "relay": "relay",
            "silence": "silence", "overlap": "overlap", "territory": "territory", "contacts": "contacts", "patterns": "patterns",
        }
        intent = tool_map.get(tools[0])
        if intent:
            out = analyses.analysis_result_for_pratap if hasattr(analyses, "analysis_result_for_pratap") else None
            del out
            # Hand back to pratap.run_analysis via synthetic plan marker handled by caller
            return {"_run_analysis": intent}

    # Priority 7: circled free text (`text:`, `node:`, `link:`, `bar:`, `note:`): match text/numbers/filenames inside case
    raw_texts = [str(i.get("value") or i.get("label") or "").strip() for i in items if i.get("kind") in ("text", "node", "link", "bar", "note")]
    joined = " | ".join(x for x in raw_texts if x)
    if joined:
        # Check phones / subjects / glossary terms / files inside the circled text
        e_sub = assist.entities(joined, subjects)
        matched_f = match_files(case_id, joined, {})
        if matched_f:
            return compose_files(case_id, q, matched_f, lang, subjects, figs)
        if e_sub["numbers"]:
            fake_ctx = {"items": [{"kind": "num", "value": n, "label": n} for n in e_sub["numbers"][:3]]}
            return compose_marked_entities(case_id, q, fake_ctx, lang, subjects, params, figs)
        tid = glossary.term_in(joined)
        if tid:
            c = glossary.card(tid, "hi" if H else "en")
            if c:
                return {
                    "lang": lang, "layout": "explain",
                    "answer": f"{c['short']}: {c['full']}. {c['meaning']}",
                    "explain": {"title": c["short"], "full": c["full"], "example": c["example"]},
                    "source": {"kind": "glossary", "id": tid, "label": f"Glossary: {c['short']}"},
                    "proof": {"rows": [], "count": 0, "records": None}, "how": {"by": "marked"},
                }
        # Text search across imported CDR/IPDR/Tower rows (bts_first, raw, target, other, imei)
        tokens = [t for t in re.findall(r"[A-Za-z0-9.:_-]{3,40}", joined) if len(t) >= 3][:3]
        if tokens and fs:
            tok = tokens[0]
            con = connect()
            try:
                hits = con.execute(
                    f"SELECT file_id, line_no, start, target, other, service, cell_first, bts_first FROM {src(fs)} "
                    f"WHERE (contains(lower(coalesce(bts_first, '')), lower(?)) OR contains(lower(coalesce(raw, '')), lower(?)) "
                    f"OR target = ? OR other = ?) AND NOT coalesce(damaged, false) ORDER BY start DESC, file_id, line_no LIMIT 12",
                    [tok, tok, norm_number(tok), norm_number(tok)],
                ).fetchall()
            finally:
                con.close()
            if hits:
                proof = [{**(_cite(names, version, h[0], h[1]) or {}), "time": str(h[2]),
                          "text": f"{who(h[3])} -> {who(h[4])} ({h[5]}) at {h[7] or h[6] or '-'}"} for h in hits]
                ans = {
                    "lang": lang, "layout": "dossier",
                    "answer": f"Found {_inr(len(hits))} matching records for '{tok}' from your marked selection.",
                    "sentences": [f"Matched '{tok}' across {_inr(len(hits))} records in the case files."],
                    "sections": [{"title": f"Selection: {tok}", "badge": f"{_inr(len(hits))} matches",
                                  "rows": [["Circled text", joined[:120]], ["Search token", tok], ["Top match time", _when(hits[0][2], lang)],
                                           ["Location / Tower", str(hits[0][7] or hits[0][6] or "-")]]}],
                    "proof": {"rows": proof, "count": len(proof), "records": None},
                    "files_used": [{"id": f["id"], "name": f["name"], "operator": f["operator"], "layout": f["layout"]} for f in fs[:5]],
                    "limits": [], "next": ["Who stands out?", "Show night records"], "how": {"by": "marked"},
                }
                _register_figs(figs, ans)
                return ans
        # Clean fallback summary of circled UI item so it never gives a blank dead-end when an officer asks what they circled
        return {
            "lang": lang, "layout": "explain",
            "answer": (f"You marked: {joined[:180]}. Ask a question about a number, IMEI, IP, tower, or evidence file in this selection." if not H
                       else f"आपने चिह्नित किया: {joined[:180]}। इसमें मौजूद नंबर, IMEI, IP, टावर या फ़ाइल के बारे में पूछें।"),
            "explain": {"title": "Marked selection" if not H else "चिह्नित चयन", "parts": [[x[:80], "From current view"] for x in raw_texts[:5]]},
            "proof": {"rows": [], "count": 0, "records": None}, "how": {"by": "marked"},
        }

    return None
