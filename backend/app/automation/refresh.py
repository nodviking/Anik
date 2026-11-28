"""Case refresh: after every new dataset version, run the case's playbook steps and every unit server query on that
version, keep the results as a snapshot, compare with the previous version and write "What changed".

Every line cites its query (name and version), the dataset version and the rows behind it, and passes the assistant
validator: each figure in the text must appear in the query output. A line that fails is dropped, never reworded.
"""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

from .. import state
from ..ai import assistant, registry
from ..analytics import ps03, ps03_tools
from ..auditlog import audit
from ..auth import officers
from ..jobs import runner
from . import casestore as cs
from . import items, settings

state.add_schema("""
CREATE TABLE IF NOT EXISTS refresh_snapshots (case_id TEXT NOT NULL, version INTEGER NOT NULL, created_at REAL NOT NULL, job_id TEXT, results TEXT NOT NULL,
  lines TEXT NOT NULL, rejected TEXT NOT NULL, PRIMARY KEY (case_id, version));
""")

QV = "v1"  # version of the unit server queries below; part of every citation
# The extortion playbook (M2) in unit server queries, in its order. Queries that exist only in the page are listed so
# the officer sees what was not automated (docs/automation-plan.md, known conflicts).
PLAYBOOK = ["data_quality", "top_contacts", "common_contacts", "direct_pairs", "device_changes", "dump_presence", "co_travel", "silent_handover", "dark_calls",
            "resolve_cgnat", "lead_hunter", "cross_case"]
NOT_AUTOMATED = ["patterns", "colocation of two subjects", "usual towers", "activity timeline"]


def lead_hunter() -> list[dict[str, Any]]:
    """Leads with a visible score: voice records with the subjects plus five per tower dump site where seen."""
    presence = ps03_tools.dump_presence(known_only=False)
    dumps = {r["number"]: r for r in presence}
    sites: dict[str, set[str]] = {}
    for r in presence:
        sites.setdefault(r["number"], set()).add(r["site"])
    out = []
    for n, why in ps03_tools.leads().items():
        calls = ps03_tools.calls_with_number(n)
        rec = sum(c["records"] for c in calls)
        src = [s for c in calls for s in c["sources"]][:3] or (dumps[n]["sources"] if n in dumps else [])
        out.append({"number": n, "why": why, "records": rec, "sites": len(sites.get(n, ())), "score": rec + 5 * len(sites.get(n, ())), "sources": src})
    return sorted(out, key=lambda r: -r["score"])


def cross_case(case_id: str) -> list[dict[str, Any]]:
    """Identifiers of this version that also appear in another case's latest version on this unit server."""
    mine = _identifiers(ps03.load())
    out = []
    for r in state.query("SELECT DISTINCT case_id FROM datasets WHERE case_id != ?", (case_id,)):
        other = cs.latest_version(r["case_id"])
        if not other:
            continue
        with ps03.using([Path(p) for p in other["files"]]):
            theirs = _identifiers(ps03.load())
        for ident in sorted(mine & theirs):
            out.append({"identifier": ident, "other_case": r["case_id"], "sources": []})
    return out


def _identifiers(df: Any) -> set[str]:
    nums = set(df["target"].to_list()) | set(df["other"].to_list()) | {i[:14] for i in df["imei"].to_list() if len(i) >= 14}
    return {x for x in nums if x and x.isdigit() and len(x) >= 10}


def enrichment(cur: dict[str, Any]) -> dict[str, Any]:
    """Reference list values for the identifiers the queries returned; kept beside the rows, never in them."""
    from . import reference

    imeis = {str(r.get(k)) for r in cur["device_changes"]["rows"] for k in ("from", "to", "handset") if str(r.get(k, "")).isdigit() and len(str(r.get(k))) >= 14}
    nums = {r["number"] for n in ("common_contacts", "lead_hunter", "co_travel") for r in cur[n]["rows"]}
    nums |= {r[k] for r in cur["silent_handover"]["rows"] for k in ("from", "to")} | {r["to"] for r in cur["device_changes"]["rows"] if len(str(r.get("to", ""))) == 10}
    return reference.enrich(imeis, nums)


def run_queries(officer: Any, case_id: str) -> dict[str, dict[str, Any]]:
    """Every playbook query on the current file set, through the registry where the tool is registered (role and
    membership are checked there), with timing and the row count."""
    res: dict[str, dict[str, Any]] = {}

    def keep(name: str, fn: Any) -> None:
        t0 = time.perf_counter()
        rows = fn()
        res[name] = {"query": f"{name} {QV}", "rows": rows, "ms": round((time.perf_counter() - t0) * 1000)}

    def tool(name: str, params: dict[str, Any] | None = None) -> list[Any]:
        return registry.run(officer, case_id, name, params or {}).rows

    keep("data_quality", lambda: tool("data_quality"))
    keep("top_contacts", lambda: {s: tool("top_contacts", {"subject": s, "limit": 5}) for s in ps03_tools.CORE})
    keep("common_contacts", lambda: tool("common_contacts", {"min_subjects": 2}))
    keep("direct_pairs", ps03.direct_pair_rows)
    keep("device_changes", lambda: tool("device_changes"))
    keep("dump_presence", lambda: tool("dump_presence", {"known_only": True}))
    keep("co_travel", lambda: tool("co_travel"))
    keep("silent_handover", lambda: tool("silent_handover"))
    keep("dark_calls", lambda: tool("dark_calls"))
    keep("resolve_cgnat", lambda: ps03.NEEDS_IPDR)
    keep("lead_hunter", lead_hunter)
    keep("cross_case", lambda: cross_case(case_id))
    return res


# ------------------------------------------------------------------ what changed
def _line(kind: str, text: str, q: dict[str, Any], rows: list[Any], v: int, data: dict[str, Any] | None = None) -> dict[str, Any]:
    src = [s for r in rows for s in (r.get("sources") or [])][:20]
    return {"kind": kind, "text": text, "query": q["query"], "dataset_version": v, "sources": src, "rows": rows[:20], "data": data or {}}


MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def when(v: str) -> str:
    """'2026-09-24 13:06:31' or '24-09-2026 13:06' as '24 Sep 2026, 13:06' (docs/display-principles.md, rule 2)."""
    import re

    m = re.match(r"(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})", v) or None
    if m:
        y, mo, d, h, mi = m.groups()
    else:
        m = re.match(r"(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})", v)
        if not m:
            return v
        d, mo, y, h, mi = m.groups()
    return f"{int(d)} {MON[int(mo) - 1]} {y}, {h}:{mi}"


def n_(k: int, one: str, many: str | None = None) -> str:
    return f"{k} {one if k == 1 else (many or one + 's')}"


def _key(r: dict[str, Any], *ks: str) -> str:
    return "|".join(str(r.get(k)) for k in ks)


def changes(cur: dict[str, Any], prev: dict[str, Any] | None, v: int, pv: int | None) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    P = prev or {}

    def new_rows(name: str, *ks: str) -> list[dict[str, Any]]:
        before = {_key(r, *ks) for r in P.get(name, {}).get("rows", [])}
        return [r for r in cur[name]["rows"] if _key(r, *ks) not in before]

    since = f", new since version {pv}" if pv else ""

    def nw(label: str) -> str:
        keep = len(label) > 1 and label[1].isupper()  # SIM, IMEI: acronyms keep their capitals
        return (f"New {label}" if keep else f"New {label[0].lower()}{label[1:]}") if pv else label

    q = cur["common_contacts"]
    for r in new_rows("common_contacts", "number"):
        out.append(_line("common", f"{nw('Common number')} {r['number']}: contacted by {r['subjects']} subjects ({', '.join(r['who'])}), {n_(r['records'], 'record')}{since}.", q, [r], v,
                         {"number": r["number"]}))
    q = cur["device_changes"]
    for r in new_rows("device_changes", "kind", "subject", "from", "to", "at"):
        if r["kind"] == "handset change":
            t = f"{nw('Handset change')} for {r['subject']}: IMEI {r['from']} to {r['to']} on {when(r['at'])}."
        else:
            t = f"{nw('SIM')} {r['to']} in the handset of {r['from_code']} ({r['handset']}) from {when(r['at'])}, {n_(r['rows'], 'record')}."
        out.append(_line("device", t, q, [r], v, {"number": r.get("to")}))
    q = cur["dump_presence"]
    for r in new_rows("dump_presence", "number", "site"):
        span = when(r["first"]) if r["first"] == r["last"] else f"{when(r['first'])} to {when(r['last'])[-5:]}" if r["first"][:10] == r["last"][:10] else f"{when(r['first'])} to {when(r['last'])}"
        out.append(_line("colocation", f"{r['code']} in the tower dumps at {r['site']}, {span}, {n_(r['rows'], 'record')}{since}.", q, [r], v, {"number": r["number"]}))
    q = cur["co_travel"]
    for r in new_rows("co_travel", "subject", "number"):
        out.append(_line("cotravel", f"{r['number']} was at {r['sites']} of the same tower dump sites as {r['subject']}, each time within 15 minutes{since}.", q, [r], v, {"number": r["number"]}))
    q = cur["silent_handover"]
    for r in new_rows("silent_handover", "from", "to"):
        out.append(_line("handover", f"{r['from']} stopped on {when(r['stopped'])} and {r['to']} started on the same handset on {when(r['started'])}{since}.", q, [r], v, {"number": r["to"]}))
    q = cur["direct_pairs"]
    before = {r["pair"]: r["records"] for r in P.get("direct_pairs", {}).get("rows", [])}
    for r in q["rows"]:
        pair = r["pair"].replace("-", " and ")
        if r["pair"] not in before:
            out.append(_line("direct", f"{nw('Direct contact')} between {pair}: {n_(r['records'], 'call')}.", q, [r], v))
        elif before[r["pair"]] != r["records"]:
            out.append(_line("direct", f"Direct calls between {pair} went from {before[r['pair']]} to {r['records']}.", q, [r, {"records": before[r["pair"]], "sources": []}], v))
    q = cur["lead_hunter"]
    bs = {r["number"]: r["score"] for r in P.get("lead_hunter", {}).get("rows", [])}
    for r in q["rows"]:
        if r["number"] not in bs:
            out.append(_line("lead", f"{nw('Lead')} {r['number']}, score {r['score']}: {r['why']}.", q, [r], v, {"number": r["number"]}))
        elif bs[r["number"]] != r["score"]:
            out.append(_line("lead", f"Lead {r['number']} moved from score {bs[r['number']]} to {r['score']}.", q, [r, {"score": bs[r["number"]], "sources": []}], v, {"number": r["number"]}))
    q = cur["data_quality"]
    pq = {_key(r, "problem", "file", "detail"): r["rows"] for r in P.get("data_quality", {}).get("rows", [])}
    for r in q["rows"]:
        k = _key(r, "problem", "file", "detail")
        if r["problem"] == "records not received" or k in pq:
            continue
        kind = "tower" if r["problem"].startswith("cell missing") else "quality"
        out.append(_line(kind, f"{nw('Unknown tower' if kind == 'tower' else 'Quality problem')}: {r['detail']}, {n_(r['rows'], 'record')} in {r['file']}.", q, [r], v))
    for r in cur["cross_case"]["rows"]:
        out.append(_line("crosscase", f"{r['identifier']} also appears in another case on this unit server.", cur["cross_case"], [r], v))
    return out


def validate_lines(lines: list[dict[str, Any]], v: int, pv: int | None) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """The assistant validator on every line: figures from its rows only, a citation where rows have sources."""
    ok: list[dict[str, Any]] = []
    bad: list[dict[str, Any]] = []
    for ln in lines:
        allowed = assistant.numbers_in(ln["rows"]) | {str(v), str(pv or ""), "15"} | assistant.numbers_in(ln["query"])
        errs = assistant.validate(ln["text"], [{"text": ln["text"], "sources": ln["sources"] or (["cross-case index"] if ln["kind"] == "crosscase" else [])}], allowed)
        (bad if errs else ok).append({**ln, **({"errors": errs} if errs else {})})
    return ok, bad


def snapshot(case_id: str, v: int) -> dict[str, Any] | None:
    r = state.one("SELECT * FROM refresh_snapshots WHERE case_id = ? AND version = ?", (case_id, v))
    if r:
        for k in ("results", "lines", "rejected"):
            r[k] = json.loads(r[k])
    return r


def latest(case_id: str) -> dict[str, Any] | None:
    r = state.one("SELECT version FROM refresh_snapshots WHERE case_id = ? ORDER BY version DESC LIMIT 1", (case_id,))
    return snapshot(case_id, r["version"]) if r else None


AFTER_REFRESH: list[str] = []  # job types queued after each refresh (briefing, watchlists, drafts), registered by their modules


@runner.register("case.refresh", "Run the analyses on a new dataset version", timeout_s=300, max_attempts=2)
def case_refresh(ctx: runner.JobCtx) -> dict[str, Any]:
    case_id, v = ctx.case_id or "", int(ctx.inputs["version"])
    if not settings.enabled(case_id, "refresh"):
        raise runner.Skip("Automatic refresh is off or paused for this case.")
    if case_id not in registry.REGISTRY:
        raise runner.Skip("This case has no unit server queries yet.")
    if not cs.version(case_id, v):
        raise runner.Skip(f"Dataset version {v} does not exist.")
    newest = cs.latest_version(case_id)
    if newest and newest["version"] > v:  # many files dropped at once: refresh only the newest version
        raise runner.Skip(f"Dataset version {newest['version']} is newer; its refresh covers version {v}.")
    with cs.using_version(case_id, v):
        cur = run_queries(ctx.officer, case_id)
    if settings.enabled(case_id, "enrichment"):
        cur["enrichment"] = {"query": f"enrichment {QV}", "rows": [enrichment(cur)], "ms": 0}
    prev_row = state.one("SELECT version FROM refresh_snapshots WHERE case_id = ? AND version < ? ORDER BY version DESC LIMIT 1", (case_id, v))
    pv = prev_row["version"] if prev_row else None
    prev = snapshot(case_id, pv)["results"] if pv else None  # type: ignore[index]
    lines, rejected = validate_lines(changes(cur, prev, v, pv), v, pv)
    state.execute("INSERT OR REPLACE INTO refresh_snapshots (case_id, version, created_at, job_id, results, lines, rejected) VALUES (?,?,?,?,?,?,?)",
                  (case_id, v, time.time(), ctx.job["id"], json.dumps(cur, default=str), json.dumps(lines, default=str), json.dumps(rejected, default=str)))
    audit(ctx.actor(), "case.refreshed", None, case=case_id, job=ctx.job["id"], dataset_version=v, previous=pv, lines=len(lines), rejected=len(rejected),
          queries=[f"{k} {QV}" for k in cur])
    title = (f"What changed in dataset version {v}: {len(lines)} new {'item' if len(lines) == 1 else 'items'}" if pv
             else f"First analysis of dataset version {v}: {len(lines)} {'item' if len(lines) == 1 else 'items'} to review")
    if not lines:
        title = f"Dataset version {v} analysed: nothing changed since version {pv}" if pv else f"Dataset version {v} analysed"
    for o in officers.members(case_id):
        items.deliver(o, kind="refresh.changed", case_id=case_id, title=title, href=f"/cases/{case_id}#what-changed", action="Open What changed", job_id=ctx.job["id"],
                      body={"version": v, "previous": pv, "lines": len(lines)}, dedupe=f"refresh:{case_id}:v{v}:{o}")
    queued = [runner.enqueue(t, on_behalf=ctx.officer.id, trigger=f"refresh of dataset version {v}", case_id=case_id, inputs={"version": v}, key=f"{t}:{case_id}:v{v}")["id"]
              for t in AFTER_REFRESH if t in runner.TYPES]
    return {"dataset_version": v, "previous": pv, "lines": len(lines), "rejected": len(rejected), "queries": {k: len(x["rows"]) if isinstance(x["rows"], list) else len(x["rows"]) for k, x in cur.items()},
            "queued": queued}


def queue_missing(trigger: str = "dataset version with no refresh yet") -> list[str]:
    """Queues a refresh for every case whose latest dataset version has no snapshot (after a restart, or a stale case)."""
    from . import intake

    out = []
    for r in state.query("SELECT case_id, MAX(version) AS v FROM datasets GROUP BY case_id"):
        if not snapshot(r["case_id"], r["v"]) and r["case_id"] in officers.LEAD_IO:
            out += intake.after_new_version(r["case_id"], r["v"], officers.LEAD_IO[r["case_id"]], trigger)
    return out
