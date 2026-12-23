"""Guard: every public portal route states which portal view it serves.

A portal publishes one board (``web_portals.view``), and each route under
``/web-portals/public/{slug}`` belongs to one of them. ``require_portal_access``
only proves the visitor may open the portal; ``_require_portal_view`` is what
answers 404 for another view's portal or a board whose module is switched off.
A handler that depends on the first must therefore open with the second.

There is no exemption list: a route that serves every view passes ``*_VIEWS``.

Reads ``app/`` as source, so it is a ``source_scan`` and is deselected under
mutmut (``tests/mutation_plugin.py``).
"""

from __future__ import annotations

import ast

import pytest

from tests.app_source import api_modules, dotted_name, handlers_in

pytestmark = pytest.mark.source_scan

MODULE = "web_portals.py"
KNOWN_HANDLERS = {
    "get_public_portal",
    "get_public_portal_cards",
    "get_public_portal_relation_options",
    "get_public_portal_ppm_portfolio",
    "get_public_portal_process_map",
    "get_public_portal_process_flow",
}


def _gated_handlers(text: str) -> set[str]:
    return {
        handler.func_name
        for handler in handlers_in(MODULE, text)
        if "require_portal_access" in handler.dependency_names
    }


def _opens_with_view_check(func: ast.AsyncFunctionDef | ast.FunctionDef) -> bool:
    """Whether the first statement after the docstring awaits ``_require_portal_view``."""
    body = func.body[1:] if ast.get_docstring(func) is not None else func.body
    if not body or not isinstance(body[0], ast.Expr):
        return False
    awaited = body[0].value
    return (
        isinstance(awaited, ast.Await)
        and isinstance(awaited.value, ast.Call)
        and dotted_name(awaited.value.func) == "_require_portal_view"
    )


def _unchecked(text: str) -> list[str]:
    gated = _gated_handlers(text)
    return sorted(
        node.name
        for node in ast.walk(ast.parse(text))
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
        and node.name in gated
        and not _opens_with_view_check(node)
    )


def test_the_scan_finds_the_portal_routes():
    # A broken matcher would find nothing and pass everything.
    assert KNOWN_HANDLERS <= _gated_handlers(api_modules()[MODULE])


def test_every_portal_route_checks_the_view_first():
    unchecked = _unchecked(api_modules()[MODULE])
    assert not unchecked, (
        "These public portal routes do not say which portal view they serve; make "
        f"`await _require_portal_view(portal, db, ...)` their first statement: {unchecked}"
    )


_SNIPPET = '''
@router.get("/public/{slug}/checked")
async def checked(portal=Depends(require_portal_access)):
    """Docstring."""
    await _require_portal_view(portal, db, "cards")
    return 1

@router.get("/public/{slug}/missing")
async def missing(portal=Depends(require_portal_access)):
    return 1

@router.get("/public/{slug}/not-awaited")
async def not_awaited(portal=Depends(require_portal_access)):
    _require_portal_view(portal, db, "cards")
    return 1

@router.get("/public/{slug}/late")
async def late(portal=Depends(require_portal_access)):
    data = await load(db)
    await _require_portal_view(portal, db, "cards")
    return data

@router.get("/public/{slug}/gate")
async def gate(db=Depends(get_db)):
    return 1
'''


def test_scanner_flags_a_missing_late_or_unawaited_check():
    assert _unchecked(_SNIPPET) == ["late", "missing", "not_awaited"]
