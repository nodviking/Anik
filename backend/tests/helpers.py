"""Authentication for tests: a real signed session issued by the unit server (the same token sign-in returns),
in the state folder the test is using. Headers a client can set no longer identify anyone."""

from app.auth import sessions


def auth(officer: str) -> dict[str, str]:
    from app.main import SESSION_TOKEN

    return {"Authorization": f"Bearer {sessions.issue(officer)}", "X-Anik-Token": SESSION_TOKEN}
