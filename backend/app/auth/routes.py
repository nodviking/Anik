"""Which pages each role may open: the route access list of the route inventory (web/src/routeTable.ts, PDF chapter
7). It lives on the unit server only; the page receives just the route IDs the signed-in officer may open (GET
/api/me), never this table."""

from __future__ import annotations

ROUTES: dict[str, dict[str, object]] = {
    "A1": {"path": "/login", "roles": "public"},
    "A2": {"path": "/login/verify", "roles": "public"},
    "A3": {"path": "/login/unit", "roles": "all"},
    "A4": {"path": "/session/locked", "roles": "all"},
    "A5": {"path": "/access-help", "roles": "public"},
    "A6": {"path": "/logout", "roles": "public"},
    "B1": {"path": "/home", "roles": "all"},
    "B4": {"path": "/search", "roles": "all"},
    "B5": {"path": "/account/profile", "roles": "all"},
    "B6": {"path": "/account/security", "roles": "all"},
    "B7": {"path": "/account/preferences", "roles": "all"},
    "B8": {"path": "/help", "roles": "all"},
    "B10": {"path": "/help/shortcuts", "roles": "all"},
    "B9": {"path": "/help/:articleId", "roles": "all"},
    "C1": {"path": "/cases", "roles": ["IO", "AN", "SV", "RV", "AU"]},
    "C2": {"path": "/cases/new", "roles": ["IO", "SV"]},
    "C3": {"path": "/cases/:caseId", "roles": ["IO", "AN", "SV", "RV", "AU"]},
    "D1": {"path": "/cases/:caseId/evidence", "roles": ["IO", "AN", "SV", "RV", "AU"]},
    "D2": {"path": "/cases/:caseId/evidence/upload", "roles": ["IO", "AN"]},
    "D3": {"path": "/cases/:caseId/evidence/:fileId", "roles": ["IO", "AN", "SV", "RV", "AU"]},
    "D4": {"path": "/cases/:caseId/evidence/:fileId/mapping", "roles": ["IO", "AN"]},
    "D7": {"path": "/cases/:caseId/evidence/:fileId/certificate", "roles": ["IO", "SV", "RV"]},
    "E1": {"path": "/cases/:caseId/records", "roles": ["IO", "AN", "SV", "RV"]},
    "F1": {"path": "/cases/:caseId/analysis", "roles": ["IO", "AN", "SV", "RV"]},
    "F5": {"path": "/cases/:caseId/analysis/location", "roles": ["IO", "AN", "SV", "RV"]},
    "F11": {"path": "/cases/:caseId/network", "roles": ["IO", "AN", "SV", "RV"]},
    "F20": {"path": "/cases/:caseId/analysis/q/:tool", "roles": ["IO", "AN", "SV", "RV"]},
    "F21": {"path": "/cases/:caseId/analysis/compare", "roles": ["IO", "AN", "SV", "RV"]},
    "F22": {"path": "/cases/:caseId/analysis/relay", "roles": ["IO", "AN", "SV", "RV"]},
    "F23": {"path": "/cases/:caseId/analysis/silence", "roles": ["IO", "AN", "SV", "RV"]},
    "F24": {"path": "/cases/:caseId/analysis/overlap", "roles": ["IO", "AN", "SV", "RV"]},
    "F25": {"path": "/cases/:caseId/analysis/territory", "roles": ["IO", "AN", "SV", "RV"]},
    "G1": {"path": "/cases/:caseId/assistant", "roles": ["IO", "AN", "SV"]},
    "G2": {"path": "/cases/:caseId/pratap", "roles": ["IO", "AN", "SV"]},
    "H0": {"path": "/boards", "roles": ["IO", "AN", "SV", "RV"]},
    "H1": {"path": "/cases/:caseId/boards", "roles": ["IO", "AN", "SV", "RV"]},
    "H2": {"path": "/cases/:caseId/boards/:boardId", "roles": ["IO", "AN", "SV", "RV"]},
    "H3": {"path": "/cases/:caseId/boards/:boardId/versions", "roles": ["IO", "AN", "SV", "RV"]},
    "H4": {"path": "/cases/:caseId/boards/:boardId/print", "roles": ["IO", "AN", "SV", "RV"]},
    "I1": {"path": "/cases/:caseId/findings", "roles": ["IO", "AN", "SV", "RV"]},
    "N1": {"path": "/reference/towers", "roles": ["IO", "AN", "SV", "AD"]},
    "P1": {"path": "/admin", "roles": ["AD"]},
    "P2": {"path": "/admin/users", "roles": ["AD"]},
    "P5": {"path": "/admin/roles", "roles": ["AD", "AU"]},
    "P7": {"path": "/admin/retention", "roles": ["AD", "SV", "AU"]},
    "P8": {"path": "/admin/audit", "roles": ["AD", "AU"]},
    "P10": {"path": "/admin/system", "roles": ["AD"]},
    "P11": {"path": "/admin/backups", "roles": ["AD"]},
    "Q1": {"path": "/403", "roles": "all"},
    "Q2": {"path": "/404", "roles": "all"},
    "Q3": {"path": "/500", "roles": "all"},
    "Q4": {"path": "/maintenance", "roles": "all"},
    "Q5": {"path": "/offline", "roles": "all"},
}


# Kept pages that are being rebuilt on the v5 case store (docs/v6-report.md): not offered until their item is done.
PENDING: set[str] = set()


def allowed(roles: tuple[str, ...] | list[str]) -> list[str]:
    out = []
    for rid, r in ROUTES.items():
        if rid in PENDING:
            continue
        v = r["roles"]
        if v in ("all", "public") or (isinstance(v, list) and any(x in v for x in roles)):
            out.append(rid)
    return sorted(out)
