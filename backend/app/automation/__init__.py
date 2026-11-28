"""v4 automation: intake, case refresh, briefing, watchlists, enrichment, drafted requisitions, report recheck,
scheduled jobs. Each module registers its job types and hooks when imported."""


def load_all() -> None:
    import importlib

    for m in ("jobs_basic", "intake", "refresh", "briefing", "watchlist", "reference", "drafts", "reports", "schedule"):
        importlib.import_module(f"{__name__}.{m}")
