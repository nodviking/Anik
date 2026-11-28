"""Small job types used by the runner itself and its tests."""

from __future__ import annotations

import time
from typing import Any

from ..jobs.runner import JobCtx, register


@register("noop", "Check that the runner works", timeout_s=10, max_attempts=1)
def noop(ctx: JobCtx) -> dict[str, Any]:
    return {"ok": True, "echo": ctx.inputs.get("echo")}


@register("sleep", "Wait (test job)", timeout_s=5, max_attempts=1)
def sleep(ctx: JobCtx) -> dict[str, Any]:
    end = time.time() + float(ctx.inputs.get("s", 1))
    while time.time() < end:
        if ctx.cancelled():
            return {"stopped": True}
        time.sleep(0.02)
    return {"slept": ctx.inputs.get("s", 1)}
