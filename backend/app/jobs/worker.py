"""The automation worker started in the FastAPI lifespan: runs due jobs every second and calls the periodic hooks
(intake polling every 5 seconds, the scheduler every 30 seconds). Plain asyncio, no scheduler library."""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Callable

from . import runner

log = logging.getLogger("anik.worker")
# (name, every_s, fn): registered by the automation modules at import time
HOOKS: list[tuple[str, float, Callable[[], object]]] = []


def hook(name: str, every_s: float) -> Callable[[Callable[[], object]], Callable[[], object]]:
    def deco(fn: Callable[[], object]) -> Callable[[], object]:
        HOOKS.append((name, every_s, fn))
        return fn
    return deco


def tick(now: float, last: dict[str, float]) -> None:
    """One pass: periodic hooks that are due, then every due job. Synchronous so tests can drive it."""
    for name, every, fn in HOOKS:
        if now - last.get(name, 0) >= every:
            last[name] = now
            try:
                fn()
            except Exception:  # a failing hook is logged and retried on its next turn
                log.exception("hook %s failed", name)
    runner.run_due()


async def loop() -> None:
    import os

    from ..automation import intake, load_all

    load_all()
    hold = tuple(x for x in os.environ.get("ANIK_DEMO_HOLDBACK", "").split(",") if x)
    from .. import legacy
    if os.environ.get("ANIK_SEED", "1") != "0" and legacy.on():
        intake.seed_training(hold_back=hold)

    runner.recover()
    from ..automation import refresh

    refresh.queue_missing()
    last: dict[str, float] = {}
    while True:
        await asyncio.to_thread(tick, time.time(), last)
        await asyncio.sleep(1.0)
