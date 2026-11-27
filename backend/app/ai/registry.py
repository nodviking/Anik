"""Tool registry. Each tool is a Python function with a Pydantic input schema, a description, a permission tag
and a row budget. Tools are read only: none writes evidence. The registry checks role and case membership
before running anything the model asks for."""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import polars as pl
from pydantic import BaseModel, Field

from ..analytics import cgnat, movement
from ..analytics.frames import CaseFrames, load_case
from ..auth.permissions import Officer, allowed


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
    subject: str = Field(pattern=r"^[A-Z]$")
    limit: int = Field(10, ge=1, le=50)


class CommonIn(BaseModel):
    min_subjects: int = Field(2, ge=2, le=5)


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
    fn: Callable[[CaseFrames, Any], Any]


TOOLS: dict[str, Tool] = {t.name: t for t in [
    Tool("resolve_cgnat", "Resolve a public IP, port and time from a reply line to a subscriber session, tower area and calls around it.", CgnatIn, "analysis.run", 200,
         lambda cf, p: cgnat.resolve(cf, p.raw_text, p.zone, p.tolerance_s, p.cdr_window_min)),
    Tool("co_travel", "Pairs of numbers whose daily tower sequences move together.", CoTravelIn, "analysis.run", 200, lambda cf, p: movement.co_travel(cf, p.window_min, p.min_run, p.near_km)),
    Tool("silent_handover", "One number goes silent and another becomes active nearby with shared contacts. A pattern to check.", HandoverIn, "analysis.run", 100, lambda cf, p: movement.silent_handover(cf, p.gap_min, p.radius_km)),
    Tool("dark_calls", "UDP bursts to a VoIP port inside gaps of the voice records; possible internet calls.", DarkIn, "analysis.run", 100, lambda cf, p: movement.dark_calls(cf, p.port, p.min_bytes)),
    Tool("top_contacts", "Numbers a subject contacted most, with counts.", SubjectIn, "analysis.run", 50, _top_contacts),
    Tool("common_contacts", "Numbers contacted by two or more subjects.", CommonIn, "analysis.run", 50, _common),
]}


class ToolResult(BaseModel):
    tool: str
    params: dict[str, Any]
    rows: list[Any]
    truncated: bool
    ms: int


def run(officer: Officer, case_id: str, name: str, params: dict[str, Any]) -> ToolResult:
    tool = TOOLS.get(name)
    if tool is None:
        raise KeyError(f"Unknown tool {name}.")
    if not allowed(officer, tool.permission, case_id):
        raise PermissionError(f"{officer.id} may not run {name} on {case_id}.")
    p = tool.schema.model_validate(params)
    t0 = time.perf_counter()
    out = tool.fn(load_case(case_id), p)
    rows = out if isinstance(out, list) else [out]
    return ToolResult(tool=name, params=p.model_dump(), rows=rows[: tool.row_budget], truncated=len(rows) > tool.row_budget, ms=round((time.perf_counter() - t0) * 1000))


def catalogue() -> list[dict[str, Any]]:
    return [{"name": t.name, "description": t.description, "permission": t.permission, "row_budget": t.row_budget, "input": t.schema.model_json_schema()} for t in TOOLS.values()]
