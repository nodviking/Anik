"""The old demo (case CR-2026-0214 and the pages built for it) runs only with ANIK_LEGACY_DEMO=1. Without it the
unit server lists only cases opened on it (v5), refuses the old cases, and offers only the v5 pages."""

from __future__ import annotations

import os

CASES = frozenset({"CR-2026-0214", "CR-2025-0877", "CR-2026-0098", "CR-2026-0142", "CR-2026-0131", "CR-2026-0160"})
# Pages of the v5 path (ids of web/src/routeTable.ts). Everything else is part of the old demo.
V5_ROUTES = frozenset({
    "A1", "A2", "A3", "A4", "A5", "A6",
    "B1", "B1d", "B5", "B6", "B7", "B8", "B9", "B10", "C1", "C2", "Q1", "Q2", "Q3", "Q4", "Q5",
    "C3", "D1", "D2", "D4", "D5", "E1", "F1", "F20", "F21", "G1", "I1",
    "P1", "P8", "P10",
})


def on() -> bool:
    return os.environ.get("ANIK_LEGACY_DEMO") == "1"
