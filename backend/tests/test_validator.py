from app.ai.assistant import validate


def test_numbers_must_come_from_tool_output() -> None:
    assert validate("A called 110 times.", [], {"110"}) == []
    assert validate("A called 111 times.", [], {"110"})


def test_bullets_need_sources_and_banned_words_fail() -> None:
    assert validate("Facts only.", [{"text": "x", "sources": []}], set())
    assert validate("He is the culprit.", [], set())
    assert validate("A told B about the money.", [], set())
