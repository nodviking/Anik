"""Tool registry. Each tool is a Python function with a Pydantic input schema, a description, a permission tag
and a row budget. Tools are read only: none writes evidence. The registry checks role and case membership
before running anything the model asks for.

Tools are registered per case dataset: the training fixture (CR-2026-0142, subjects A to E, with IPDR) and the
PS03 dataset (CR-2026-0214, subjects S1 to S6 and the complainant V, CDRs and tower dumps, no IPDR). A tool with
no Python function (``fn is None``) is selectable by the model but composed by the web client from the same rows.
"""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import polars as pl
from pydantic import BaseModel, Field

from ..analytics import cgnat, movement, ps03, ps03_tools
from ..analytics.frames import CaseFrames, load_case
from ..auth.permissions import Officer, allowed

FIXTURE = "CR-2026-0142"
PS03 = ps03_tools.CASE_ID


class CgnatIn(BaseModel):
    raw_text: str
    tolerance_s: int = Field(60, ge=0, le=86400)
    cdr_window_min: int = Field(15, ge=1, le=240)
    zone: str | None = None


class CoTravelIn(BaseModel):
    window_min: int = Field(10, ge=1, le=120)
    min_run: int = Field(4, ge=2, le=50)
    near_km: float = Field(1.5, ge=0, le=20)


class HandoverIn(BaseModel):
    gap_min: int = Field(15, ge=1, le=240)
    radius_km: float = Field(2.0, ge=0, le=50)


class DarkIn(BaseModel):
    port: int = Field(3478, ge=1, le=65535)
    min_bytes: int = Field(20000, ge=0)


class SubjectIn(BaseModel):
    subject: str = Field(pattern=r"^[A-E]$")
    limit: int = Field(10, ge=1, le=50)


class CommonIn(BaseModel):
    min_subjects: int = Field(2, ge=2, le=6)


class Ps03SubjectIn(BaseModel):
    subject: str = Field(pattern=r"^(S[1-6]|V)$")
    limit: int = Field(10, ge=1, le=50)


class NumberIn(BaseModel):
    number: str = Field(pattern=r"^\+?(91)?\d{10}$")


class DumpIn(BaseModel):
    site: str | None = None
    date: str | None = Field(None, pattern=r"^\d{2}[-/]\d{2}[-/]\d{4}$")
    from_hour: int | None = Field(None, ge=0, le=23)
    to_hour: int | None = Field(None, ge=0, le=24)
    known_only: bool = True


class NoIn(BaseModel):
    pass


def _top_contacts(cf: CaseFrames, p: SubjectIn) -> list[dict[str, Any]]:
    df = cf.cdr.filter(pl.col("subject") == p.subject).group_by("b_party").agg(pl.len().alias("records"), pl.col("file_id").first(), pl.col("row_no").first())
    return df.sort("records", descending=True).head(p.limit).to_dicts()


def _common(cf: CaseFrames, p: CommonIn) -> list[dict[str, Any]]:
    df = cf.cdr.group_by("b_party").agg(pl.col("subject").n_unique().alias("subjects"), pl.len().alias("records"), pl.col("subject").unique().sort().alias("who"))
    return df.filter(pl.col("subjects") >= p.min_subjects).sort("records", descending=True).head(20).to_dicts()


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    schema: type[BaseModel]
    permission: str
    row_budget: int
    fn: Callable[[Any], Any] | None
    params_hint: str = ""


def _fx(f: Callable[[CaseFrames, Any], Any]) -> Callable[[Any], Any]:
    return lambda p: f(load_case(FIXTURE), p)


FIXTURE_TOOLS = [
    Tool("resolve_cgnat", "Resolve a public IP, port and time from a platform reply line to a subscriber session, tower area and calls around it.", CgnatIn, "analysis.run", 200,
         _fx(lambda cf, p: cgnat.resolve(cf, p.raw_text, p.zone, p.tolerance_s, p.cdr_window_min)), "raw_text: the question text with the IP, port and time"),
    Tool("co_travel", "Pairs of numbers whose tower sequences move together over a day: were two subjects together, travelling together, convoy (saath, साथ).", CoTravelIn, "analysis.run", 200, _fx(lambda cf, p: movement.co_travel(cf, p.window_min, p.min_run, p.near_km))),
    Tool("silent_handover", "One number goes silent or is switched off (band, chup, बंद) and another becomes active nearby with shared contacts: what happened after a phone went off, a SIM or number handover, burner switch. A pattern to check.", HandoverIn, "analysis.run", 100,
         _fx(lambda cf, p: movement.silent_handover(cf, p.gap_min, p.radius_km))),
    Tool("dark_calls", "UDP bursts to a VoIP port inside gaps of the voice records: possible internet calls (WhatsApp, VoIP).", DarkIn, "analysis.run", 100, _fx(lambda cf, p: movement.dark_calls(cf, p.port, p.min_bytes))),
    Tool("top_contacts", "Numbers one subject contacted most, with counts.", SubjectIn, "analysis.run", 50, _fx(_top_contacts), "subject: one letter A to E"),
    Tool("common_contacts", "Numbers contacted by two or more subjects (shared or common contacts; both, all, dono, saare, दोनों).", CommonIn, "analysis.run", 50, _fx(_common)),
]

PS03_TOOLS = [
    Tool("top_contacts", "Numbers one subject contacted most, with counts.", Ps03SubjectIn, "analysis.run", 50, lambda p: ps03_tools.top_contacts(p.subject, p.limit), "subject: S1 to S6"),
    Tool("common_contacts", "Numbers contacted by two or more subjects (shared or common contacts, main contacts of each subject; both, all, dono, saare, दोनों).", CommonIn, "analysis.run", 50, lambda p: ps03_tools.common_contacts(p.min_subjects)),
    Tool("calls_with_number", "Which subjects called or were called by one given 10 digit number, how often, first and last. Use it for any question that starts from a number, including who talked to that number most.", NumberIn, "analysis.run", 50,
         lambda p: ps03_tools.calls_with_number(p.number), "number: the 10 digit number"),
    Tool("dump_presence", "Who appears in the tower dumps at a site and time (who was at a place, the hand over spot).", DumpIn, "analysis.run", 200,
         lambda p: ps03_tools.dump_presence(p.site, p.date, p.from_hour, p.to_hour, p.known_only), "site, date, from_hour and to_hour (24 hour clock) when the question gives them"),
    Tool("device_changes", "Handset (IMEI) changes of a subject and new SIMs in a subject's handset.", NoIn, "analysis.run", 50, lambda p: ps03_tools.device_changes()),
    Tool("numbers_outside", "Numbers outside the subject list that matter to the case, each with the reason.", NoIn, "analysis.run", 50, lambda p: ps03_tools.numbers_outside()),
    Tool("data_quality", "Unreliable, duplicated, damaged or incomplete records and records not received.", NoIn, "records.read", 50, lambda p: ps03_tools.data_quality()),
    Tool("whereabouts", "Tower areas of every subject over one day or time window (where was each subject).", NoIn, "analysis.run", 0, None, "date when the question gives one"),
    Tool("tower_sequence", "The towers one subject used over a period, in order (movement, route of one subject).", NoIn, "analysis.run", 0, None, "subject: S1 to S6"),
    Tool("colocation", "Occasions when two subjects were served by the same tower close in time.", NoIn, "analysis.run", 0, None, "subjects: two of S1 to S6"),
    Tool("direct_links", "Calls between subjects themselves (who called whom among the subjects).", NoIn, "analysis.run", 0, None),
    Tool("case_summary", "Summary of the case data: files, records, period and subjects.", NoIn, "case.read", 0, None),
    Tool("co_travel", "Numbers seen at two or more of the same tower dump sites as a subject, each time within 15 minutes (travelling together, same route, saath).", NoIn, "analysis.run", 100, lambda p: ps03.co_travel()),
    Tool("silent_handover", "A number stops and a new number starts on the same handset (phone switched, new SIM, band).", NoIn, "analysis.run", 50, lambda p: ps03.silent_handover()),
    Tool("dark_calls", "Possible internet calls in voice gaps. Needs IPDR; none was received for this case.", NoIn, "analysis.run", 10, lambda p: ps03.NEEDS_IPDR),
    Tool("resolve_cgnat", "Resolve a platform login line to a subscriber. Needs IPDR; none was received for this case.", CgnatIn, "analysis.run", 10, lambda p: ps03.NEEDS_IPDR, "raw_text: the question text"),
    Tool("case_briefing", "The latest automatic case briefing: key findings after the last refresh, what changed, a summary to brief the officer (brief me, ब्रीफिंग, kya badla).",
         NoIn, "analysis.run", 20, lambda p: _briefing_rows()),
]


def _briefing_rows() -> list[dict[str, Any]]:
    from ..automation import briefing  # late import: briefing uses the assistant, which uses this registry

    b = briefing.latest(PS03)
    return [{"text": k["text"], "sources": k["sources"], "query": k["query"]} for k in b["key_findings"]] if b else [{"text": "No briefing yet.", "sources": []}]

REGISTRY: dict[str, dict[str, Tool]] = {FIXTURE: {t.name: t for t in FIXTURE_TOOLS}, PS03: {t.name: t for t in PS03_TOOLS}}
TOOLS = REGISTRY[FIXTURE]  # kept for callers that predate per-case registration
SUBJECTS: dict[str, list[str]] = {FIXTURE: ["A", "B", "C", "D", "E"], PS03: ["S1", "S2", "S3", "S4", "S5", "S6", "V"]}
SITES: dict[str, list[str]] = {PS03: ps03_tools.dump_sites()}


def tools_for(case_id: str) -> dict[str, Tool]:
    if case_id not in REGISTRY:
        raise KeyError(f"Case {case_id} has no dataset on this server.")
    return REGISTRY[case_id]


class ToolResult(BaseModel):
    tool: str
    params: dict[str, Any]
    rows: list[Any]
    truncated: bool
    ms: int
    computed: bool = True


def run(officer: Officer, case_id: str, name: str, params: dict[str, Any]) -> ToolResult:
    tool = tools_for(case_id).get(name)
    if tool is None:
        raise KeyError(f"Unknown tool {name}.")
    if not allowed(officer, tool.permission, case_id):
        raise PermissionError(f"{officer.id} may not run {name} on {case_id}.")
    if tool.fn is None:
        return ToolResult(tool=name, params=params, rows=[], truncated=False, ms=0, computed=False)
    p = tool.schema.model_validate(params)
    t0 = time.perf_counter()
    out = tool.fn(p)
    rows = out if isinstance(out, list) else [out]
    return ToolResult(tool=name, params=p.model_dump(), rows=rows[: tool.row_budget], truncated=len(rows) > tool.row_budget, ms=round((time.perf_counter() - t0) * 1000))


def catalogue(case_id: str = FIXTURE) -> list[dict[str, Any]]:
    return [{"name": t.name, "description": t.description, "permission": t.permission, "row_budget": t.row_budget, "computed_here": t.fn is not None, "input": t.schema.model_json_schema()}
            for t in tools_for(case_id).values()]
