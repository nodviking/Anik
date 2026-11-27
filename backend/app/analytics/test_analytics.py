from datetime import datetime, timedelta

import pytest

from app.analytics import cgnat, movement
from app.analytics.frames import load_case

LINES = [
    ("Login from 49.36.112.12:40112 on 12-Oct-2026 at 02:45:09 UTC, device Android", "49.36.112.12", 40112, "UTC", datetime(2026, 10, 12, 8, 15, 9)),
    ("Account accessed from IP 49.36.112.12 port 40877, 2026-10-18 14:02:51 GMT", "49.36.112.12", 40877, "UTC", datetime(2026, 10, 18, 19, 32, 51)),
    ("New device login: 49.36.112.12:40455 at 21/10/2026 19:30:00 +05:30", "49.36.112.12", 40455, "+05:30", datetime(2026, 10, 21, 19, 30)),
    ("49.36.112.12:40112 2026-10-12T02:45:09Z", "49.36.112.12", 40112, "UTC", datetime(2026, 10, 12, 8, 15, 9)),
    ("IP 49.36.112.12 Port: 40112 Date 12.10.2026 Time 08:15:09 IST", "49.36.112.12", 40112, "IST", datetime(2026, 10, 12, 8, 15, 9)),
    ("Oct 12, 2026 2:45 AM UTC from 49.36.112.12:40112", "49.36.112.12", 40112, "UTC", datetime(2026, 10, 12, 8, 15)),
    ("login 49.36.112.12:40112 at 2026/10/12 03:45:09 +0100", "49.36.112.12", 40112, "+01:00", datetime(2026, 10, 12, 8, 15, 9)),
    ("login 49.36.112.12:40112 at 2026-10-11 22:45:09 -04:00", "49.36.112.12", 40112, "-04:00", datetime(2026, 10, 12, 8, 15, 9)),
    ("From [2401:4900:1c20:8a::1f]:51234 on 2026-10-12 02:45:09 UTC", "2401:4900:1c20:8a::1f", 51234, "UTC", datetime(2026, 10, 12, 8, 15, 9)),
    ("Login 49.36.112.12:40112 on 12-Oct-2026 at 2:45 PM GMT", "49.36.112.12", 40112, "UTC", datetime(2026, 10, 12, 20, 15)),
]


@pytest.mark.parametrize(("line", "ip", "port", "zone", "ist"), LINES)
def test_parser(line: str, ip: str, port: int, zone: str, ist: datetime) -> None:
    p = cgnat.parse_line(line)
    assert (p.ip, p.port, p.zone) == (ip, port, zone)
    assert cgnat.to_ist(p, zone) == ist


def test_missing_zone_is_never_guessed() -> None:
    assert cgnat.parse_line("Login 49.36.112.12:40112 12-10-2026 08:15:09").zone is None


def test_utc_to_ist_round_trip() -> None:
    t = datetime(2026, 1, 1)
    for i in range(200):
        u = t + timedelta(seconds=i * 157_301)
        p = cgnat.Parsed("x", date=(u.year, u.month, u.day), time=(u.hour, u.minute, u.second))
        assert cgnat.to_ist(p, "UTC") == u + timedelta(hours=5, minutes=30)


@pytest.mark.parametrize("line", [x[0] for x in LINES[:3]])
def test_resolver_finds_subject_b(line: str) -> None:
    r = cgnat.resolve(load_case(), line)
    assert r["status"] == "one"
    assert r["subject"] == "B"
    assert r["source"].startswith("[F-0009 : ")


def test_resolver_none_and_several() -> None:
    cf = load_case()
    assert cgnat.resolve(cf, "Login from 49.36.112.12:40112 on 30-Oct-2026 at 23:59:00 UTC")["status"] == "none"
    assert cgnat.resolve(cf, LINES[0][0], tolerance_s=40 * 86400)["status"] == "several"


def test_lcs_tolerance_edges() -> None:
    pos: dict[str, tuple[float, float]] = {}
    a = [movement.Ev(datetime(2026, 1, 1, 10), "JP-CSC-0412", "x")]
    assert len(movement.lcs_run(a, [movement.Ev(datetime(2026, 1, 1, 10, 10), "JP-CSC-0412", "y")], 10, 1.5, pos)[0]) == 1
    assert len(movement.lcs_run(a, [movement.Ev(datetime(2026, 1, 1, 10, 10, 1), "JP-CSC-0412", "y")], 10, 1.5, pos)[0]) == 0


def test_convoy_a_and_d_runs_seven() -> None:
    rows = movement.co_travel(load_case())
    top = rows[0]
    assert (top["a"], top["b"], top["day"], top["run"], top["direct"]) == ("A", "D", "2026-10-14", 7, 0)


def test_handover_c_to_e() -> None:
    h = [x for x in movement.silent_handover(load_case()) if x["from"] == "C" and x["to"] == "E"]
    assert h and h[0]["km"] == 1.2 and h[0]["gap_min"] == 8 and len(h[0]["shared"]) >= 2


def test_dark_calls_four_matched() -> None:
    d = [x for x in movement.dark_calls(load_case()) if x["subject"] == "A"]
    assert len(d) == 4 and all(x["partner"] == "B" for x in d)
