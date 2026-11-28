"""Edge cases from the PS03 review, as tests on the shared parser (backend/app/analytics/ps03.py)."""

import polars as pl

from app.ai import registry
from app.analytics import ps03


def test_dump_intersection_is_exactly_three_numbers_at_two_or_more_sites() -> None:
    # Cells missing from the tower list have no site and never count as one.
    at2 = sorted(n for n, c in ps03.dump_sites_per_number().items() if c >= 2)
    assert at2 == ["7023849156", "8107354926", "9001472836"]


def test_no_lrn_prefix_on_numbers() -> None:
    # The LRN is its own column in Jio and Vodafone Idea exports; the B party number is read without it.
    df = ps03.load().filter(~pl.col("damaged"))
    long_digits = df.filter(pl.col("other").str.contains(r"^\d{11,}$"))
    assert long_digits.height == 0


def test_cell_ids_match_exactly() -> None:
    cells = set(pl.read_csv(ps03.DATA / "04_reference" / "cell_master.csv", infer_schema_length=0)["cell_id"].to_list())
    missing = "404-70-1305-150418939"
    assert missing not in cells
    uses = ps03.events().filter(pl.col("cell") == missing).height
    assert uses == 11


def test_call_pairing_exact_first_then_tolerant_with_duration() -> None:
    pairs = ps03.pair_both_ends()
    at = [p for p in pairs if p["ts"].startswith("28-09-2026 10:56")]
    assert [(p["dur"], p["exact"]) for p in at] == [("24", True), ("361", True)]
    assert all(p["gap_s"] <= 60 for p in pairs)
    assert len({tuple(p["sources"]) for p in pairs}) == len(pairs)


def test_coverage_shows_requested_against_actual() -> None:
    c = {r["file"]: r for r in ps03.coverage()}
    s1a, s1b = c["9001472836_1.csv"], c["9001472836_2.csv"]
    assert (s1a["requested_from"], s1a["requested_to"]) == ("01-09-2026", "20-09-2026")
    assert (s1b["requested_from"], s1b["requested_to"]) == ("15-09-2026", "10-10-2026")
    assert s1a["actual_from"].startswith("01-09-2026") and s1b["actual_to"].startswith("10-10-2026")


def test_python_tools_read_ps03() -> None:
    tools = registry.tools_for(registry.PS03)
    ct = tools["co_travel"].fn(None)
    assert {"subject": "S1", "number": "8107354926", "sites": 3, "site_names": ["Gegal", "NH-48 Toll Plaza", "Vaishali Nagar"]} in [{k: v for k, v in r.items() if k != "sources"} for r in ct]
    assert all(r["sources"] for r in ct)  # every co-travel row cites its tower dump rows
    ho = tools["silent_handover"].fn(None)
    assert {(h["from"], h["to"]) for h in ho} == {("6377912045", "7023849156"), ("9784031562", "9785517093")}


def test_ipdr_tools_say_needs_ipdr() -> None:
    tools = registry.tools_for(registry.PS03)
    for name in ("dark_calls", "resolve_cgnat"):
        r = tools[name].fn(None)
        assert r == [{"needs": "IPDR", "message": "Needs IPDR. None received for this case."}]


def test_numbers_outside_unmasks_8107354926() -> None:
    from app.analytics import ps03_tools
    assert any(r.get("number", "").endswith("8107354926") for r in ps03_tools.numbers_outside())
