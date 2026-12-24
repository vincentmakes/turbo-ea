"""Guards against holding a pooled DB connection across non-database work.

A session checks a connection out of the pool on its first ``execute()`` and
keeps it — in an open transaction — until it commits or closes. The pool is
small (``DB_POOL_SIZE + DB_MAX_OVERFLOW``, 30 by default) on a *single* uvicorn
process, so anything that holds a session across slow non-DB work starves it.

This bit the product twice:

* ``GET /events/stream`` held one connection per open browser tab
  (discussion #901, fixed in 2.38.0 — guarded in ``tests/api/test_events.py``).
* The background jobs held one across LLM round-trips and whole-file parses.
  Unlike the stream, those transactions *write*, so they also held back the
  vacuum horizon for the entire job.

These are source-level guards, in the same style as the store-URL constant guard
in ``test_startup.py``. They need no database, so they run everywhere.
"""

from __future__ import annotations

import ast
import inspect
import pathlib
import re

import pytest

BACKEND = pathlib.Path(__file__).resolve().parents[2]


def _source(relative: str) -> str:
    return (BACKEND / relative).read_text(encoding="utf-8")


def _function_source(module_relative: str, func_name: str) -> str:
    """Return the source of one top-level function, without importing anything."""
    tree = ast.parse(_source(module_relative))
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == func_name:
            segment = ast.get_source_segment(_source(module_relative), node)
            assert segment, f"could not read source of {func_name}"
            return segment
    raise AssertionError(f"{func_name} not found in {module_relative}")


# ---------------------------------------------------------------------------
# call_ai must not borrow the caller's session
# ---------------------------------------------------------------------------


class TestCallAiTakesNoSession:
    """``call_ai`` used to read the AI config on the caller's session and then
    make the HTTP round-trip, so the caller's connection stayed checked out for
    the whole LLM call — once per batch, for the length of an entire analysis.

    It also must not commit or roll back a session it was handed: a helper
    cannot know what the caller has pending.
    """

    def test_signature_has_no_session_parameter(self):
        from sqlalchemy.ext.asyncio import AsyncSession

        from app.services.turbolens_ai import call_ai

        params = inspect.signature(call_ai).parameters
        assert "db" not in params
        assert not any(p.annotation is AsyncSession for p in params.values())

    def test_opens_its_own_short_lived_session(self):
        body = _function_source("app/services/turbolens_ai.py", "call_ai")
        assert "async with async_session()" in body

    def test_no_call_site_still_passes_a_session(self):
        for module in (
            "app/services/turbolens_architect.py",
            "app/services/turbolens_vendors.py",
            "app/services/turbolens_duplicates.py",
            "app/services/compliance_scanner.py",
        ):
            src = _source(module)
            assert "call_ai(db" not in src, f"{module} still passes a session to call_ai"
            assert not re.search(r"call_ai\(\n\s*db,", src), f"{module} still passes a session"


# ---------------------------------------------------------------------------
# Background jobs must not parse inside an open transaction
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("module", "func", "slow_call"),
    [
        ("app/api/v1/migration.py", "_parse_and_stage_job", "source.parse("),
        ("app/api/v1/workspace.py", "_preview_job", "_parse_bundle_file("),
        ("app/api/v1/workspace.py", "_apply_job", "_parse_bundle_file("),
        # The update check's network round-trip is bounded by a 10s timeout, but
        # a connection held for 10s of every daily run is still a connection
        # held for no reason.
        ("app/services/update_check.py", "run_update_check", "fetch_latest_release("),
        # Same reasoning for the store catalogue probe: a 6s timeout is short,
        # but a connection pinned for 6s of every daily run is pinned for no
        # reason at all.
        (
            "app/services/extension_store_check.py",
            "run_extension_store_check",
            "fetch_store_catalog_safe(",
        ),
        # Delivering the digests ends in an SMTP connect/TLS/auth handshake per
        # emailed administrator. It used to run inside ``record_result`` with
        # the settings transaction open, which is a write transaction holding
        # one of DB_POOL_SIZE + DB_MAX_OVERFLOW for the length of the send.
        (
            "app/services/extension_store_check.py",
            "run_extension_store_check",
            "deliver_digests(",
        ),
        # The community catalogue: the index download and the revocation
        # notices' SMTP handshakes run with no session open.
        pytest.param(
            "app/services/extension_store_check.py",
            "check_community_revocations",
            "refresh_cache(",
            id="community-revocations-refresh-cache",
        ),
        pytest.param(
            "app/services/extension_store_check.py",
            "check_community_revocations",
            "deliver_notification_batch(",
            id="community-revocations-notify",
        ),
        pytest.param(
            "app/services/extensions/community_catalog.py",
            "catalogue",
            "fetch_index(",
            id="community-catalogue-fetch-index",
        ),
        pytest.param(
            "app/services/extensions/community_catalog.py",
            "fresh_entry",
            "fetch_index(",
            id="community-fresh-entry-fetch-index",
        ),
        pytest.param(
            "app/services/extensions/community_catalog.py",
            "download",
            "fetch_limited(",
            id="community-download-fetch-bundle",
        ),
    ],
)
def test_parse_happens_outside_any_session_block(module: str, func: str, slow_call: str):
    """The parse must sit at function level, not nested inside ``async with
    async_session()``.

    Reading a whole LeanIX export or workspace bundle is minutes of synchronous
    work; doing it with a session open pinned a connection for the duration.
    """
    body = _function_source(module, func)
    lines = body.split("\n")

    session_indent: int | None = None
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        indent = len(line) - len(line.lstrip())

        if session_indent is not None and indent <= session_indent:
            session_indent = None  # the `async with` block ended
        if "async with async_session()" in stripped:
            session_indent = indent
            continue
        if slow_call in stripped:
            assert session_indent is None, (
                f"{func} calls {slow_call} inside an `async with async_session()` block — "
                "parse with no connection held, then reopen a session for the writes."
            )


def test_manual_store_check_releases_the_request_session_first():
    """``POST /settings/extension-store-check`` runs the daily probe on demand.

    The probe opens its own short sessions, but the *request* has one too — the
    permission check has already used it, so without an explicit close FastAPI's
    yield-dependency keeps that connection checked out for the whole outbound
    round-trip to the store. One admin clicking a button is cheap; the rule is
    not conditional on how often the path is hit.
    """
    body = _function_source("app/api/v1/settings.py", "run_extension_store_check_now")
    fetch_at = body.find("await fetch_store_catalog_safe(")
    assert fetch_at != -1, "the endpoint must be the one making the fetch"
    commit_at = body.rfind("await db.commit()", 0, fetch_at)
    assert commit_at != -1, (
        "run_extension_store_check_now must `await db.commit()` before the fetch — "
        "the commit is what hands the connection back, and get_db is a "
        "yield-dependency that would otherwise pin it for the whole round-trip."
    )
    write_at = body.find("await record_result(")
    assert fetch_at < write_at, "the writes must come after the fetch, on a fresh transaction"

    # Same rule one step later: the digests are delivered over SMTP, so the
    # request's connection must be handed back again before the send.
    deliver_at = body.find("await deliver_digests(")
    assert deliver_at != -1, "the endpoint must deliver the digests it recorded"
    assert body.rfind("await db.commit()", 0, deliver_at) > write_at, (
        "run_extension_store_check_now must `await db.commit()` between recording "
        "and delivering — delivery is an SMTP round-trip per emailed admin and "
        "must not sit on this request's pooled connection."
    )


@pytest.mark.source_scan
@pytest.mark.parametrize(
    ("func", "slow_call"),
    [
        ("community_catalog_list", "community_catalog.catalogue("),
        ("install_from_community", "community_catalog.download("),
        ("trust_community_publisher", "publisher_trust.trust("),
    ],
    ids=["community-catalogue-list", "install-from-community", "trust-publisher"],
)
def test_community_routes_release_the_request_session_first(func: str, slow_call: str):
    """The community routes download (the index, a bundle) through the service,
    which opens its own short sessions; the request's connection is handed back
    first, after the permission check."""
    body = _function_source("app/api/v1/extensions.py", func)
    fetch_at = body.find(slow_call)
    assert fetch_at != -1, f"{func} must call {slow_call}"
    assert body.rfind("await db.commit()", 0, fetch_at) != -1, (
        f"{func} must `await db.commit()` before {slow_call} — get_db would otherwise "
        "pin the connection for the whole download."
    )


def test_workspace_upload_releases_the_request_session_before_spooling():
    """``POST /admin/workspace/import`` writes up to 2 GB to disk.

    The permission check has already used the request's session, so without an
    explicit commit FastAPI's yield-dependency keeps that connection checked
    out for however long the copy takes — which for a bundle this size is not
    a moment.
    """
    body = _function_source("app/api/v1/workspace.py", "upload_workspace")
    spool_at = body.find("_spool_upload_to_disk")
    assert spool_at != -1, "the endpoint must be the one spooling the upload"
    commit_at = body.rfind("await db.commit()", 0, spool_at)
    assert commit_at != -1, (
        "upload_workspace must `await db.commit()` before _spool_upload_to_disk — "
        "the commit hands the connection back, and get_db would otherwise pin it "
        "for the whole write."
    )


def test_eol_card_status_releases_the_request_session_first():
    """``GET /eol/card-status`` resolves EOL data from endoflife.date.

    Unlike the store probe this is hit on every inventory type change, so a
    connection pinned for the whole outbound round-trip is one of thirty gone
    for as long as an upstream that is not ours takes to answer.
    """
    body = _function_source("app/api/v1/eol.py", "eol_card_status")
    fetch_at = body.find("await resolve_eol_statuses(")
    assert fetch_at != -1, "the endpoint must be the one resolving the statuses"
    commit_at = body.rfind("await db.commit()", 0, fetch_at)
    assert commit_at != -1, (
        "eol_card_status must `await db.commit()` before resolve_eol_statuses — "
        "the commit hands the connection back, and get_db is a yield-dependency "
        "that would otherwise pin it for the whole endoflife.date round-trip."
    )


@pytest.mark.source_scan
@pytest.mark.parametrize(
    ("module", "func"),
    [("app/api/v1/cards.py", "list_cards"), ("app/api/v1/bookmarks.py", "bookmark_odata_feed")],
)
def test_an_eol_card_query_releases_the_request_session_first(module, func):
    """``GET /cards?query=`` and the OData feed evaluate a card query, and a
    ``where.eol_status`` condition fetches cycles from endoflife.date while
    compiling (``PreparedCardQuery.compile``). Every database read it needs
    happens in ``prepare_card_query``; the route must commit between the two,
    or the inventory would pin a connection per open view for an upstream
    round-trip. ``tests/api/test_cards.py::TestQueryParam::test_eol_status``
    checks the same at runtime."""
    body = _function_source(module, func)
    prepare_at = body.find("await prepare_card_query(")
    compile_at = body.find("await prepared.compile(")
    assert -1 < prepare_at < compile_at, f"{func} must prepare, then compile the query"
    commit_at = body.rfind("await db.commit()", 0, compile_at)
    assert commit_at > prepare_at, (
        f"{func} must `await db.commit()` between prepare_card_query and "
        "prepared.compile — the compile fetches from endoflife.date, and get_db "
        "would otherwise pin the connection for the whole round-trip."
    )


@pytest.mark.source_scan
def test_the_query_matches_route_releases_the_request_session_before_the_fetch():
    """``POST /cards/query/matches`` evaluates the same card query, and its
    EOL pair statuses are fetched from endoflife.date by
    ``prepared.pair_statuses()`` — the route must commit after preparing and
    before that fetch, exactly like ``GET /cards?query=``."""
    body = _function_source("app/api/v1/cards.py", "card_query_matches_route")
    prepare_at = body.find("await prepare_card_query(")
    fetch_at = body.find("await prepared.pair_statuses(")
    assert -1 < prepare_at < fetch_at, "the route must prepare, then fetch the statuses"
    commit_at = body.rfind("await db.commit()", 0, fetch_at)
    assert commit_at > prepare_at, (
        "card_query_matches_route must `await db.commit()` between "
        "prepare_card_query and prepared.pair_statuses."
    )


@pytest.mark.source_scan
@pytest.mark.parametrize(
    "module",
    [
        "app/services/card_query.py",
        "app/services/eol_query.py",
        "app/services/card_query_matches.py",
    ],
)
def test_the_card_query_helpers_never_commit(module):
    """``prepare_card_query`` and the EOL helpers are handed the route's
    session: the route commits, they never do."""
    assert "commit()" not in _source(module)
    assert "rollback()" not in _source(module)


@pytest.mark.source_scan
def test_audit_log_export_builds_the_csv_off_the_loop_after_the_commit():
    """``GET /admin/audit-log/export`` renders up to 50k rows as CSV.

    That is seconds of CPU on the single uvicorn event loop, so it runs in a
    worker thread — and only once the export row is committed, so the request
    session is not left idle in transaction while the thread works.
    """
    body = _function_source("app/api/v1/audit_log.py", "export_audit_log")
    build_at = body.find("await asyncio.to_thread(build_csv, entries)")
    assert build_at != -1, "the CSV must be built with asyncio.to_thread, off the event loop"
    assert "build_csv(entries)" not in body.replace("asyncio.to_thread(build_csv, entries)", ""), (
        "build_csv must not also be called inline on the event loop"
    )
    commit_at = body.rfind("await db.commit()", 0, build_at)
    assert commit_at != -1, (
        "export_audit_log must `await db.commit()` before building the CSV — the "
        "commit records the export and hands the connection back."
    )


# ---------------------------------------------------------------------------
# AI batch loops must not keep the transaction open across the LLM calls
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("module", "func"),
    [
        ("app/services/turbolens_vendors.py", "analyse_vendors"),
        ("app/services/turbolens_vendors.py", "resolve_vendors"),
        ("app/services/turbolens_duplicates.py", "detect_duplicates"),
        ("app/services/turbolens_duplicates.py", "assess_modernization"),
    ],
)
def test_transaction_is_closed_before_the_first_ai_call(module: str, func: str):
    """There must be a ``commit()`` between the initial reads and the LLM loop.

    Without it the transaction opened by those reads stays open for every
    round-trip of the analysis.
    """
    body = _function_source(module, func)
    first_ai = body.find("call_ai(")
    assert first_ai != -1, f"{func} no longer calls call_ai — update this guard"
    assert "await db.commit()" in body[:first_ai], (
        f"{func} reaches its first call_ai without committing — the reads above it "
        "hold a connection for the whole LLM loop."
    )


# ---------------------------------------------------------------------------
# Extension notification channels must be enqueue-only
# ---------------------------------------------------------------------------


class TestNotificationChannelDispatch:
    """``create_notification`` calls ``dispatch`` with its transaction open.

    Every other channel in this file is a background job that can be told to
    close its session first. This one cannot: the dispatch happens mid-request,
    right after the notification row is flushed, so the *only* thing keeping it
    safe is that ``dispatch`` neither awaits nor touches the network. Making it
    a coroutine would put an extension's delivery path inside every notification
    sender's transaction.
    """

    def test_dispatch_is_a_plain_function(self):
        tree = ast.parse(_source("app/services/extensions/notification_channels.py"))
        for node in tree.body:
            if isinstance(node, ast.AsyncFunctionDef) and node.name == "dispatch":
                raise AssertionError("dispatch must stay synchronous — enqueue only")
            if isinstance(node, ast.FunctionDef) and node.name == "dispatch":
                return
        raise AssertionError("dispatch not found in notification_channels.py")

    def test_dispatch_body_never_awaits(self):
        # AST, not a text search: the docstring names ``await`` on purpose.
        tree = ast.parse(_source("app/services/extensions/notification_channels.py"))
        target = next(
            n
            for n in tree.body
            if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)) and n.name == "dispatch"
        )
        awaits = [n for n in ast.walk(target) if isinstance(n, ast.Await)]
        assert not awaits, "dispatch must not await — it runs inside an open transaction"

    def test_create_notification_does_not_await_the_dispatch(self):
        """The call must be a bare expression statement, never an await."""
        module = "app/services/notification_service.py"
        tree = ast.parse(_source(module))
        target = None
        for node in ast.walk(tree):
            if isinstance(node, ast.AsyncFunctionDef) and node.name == "create_notification":
                target = node
                break
        assert target is not None, "create_notification not found"

        found = False
        for node in ast.walk(target):
            if not isinstance(node, ast.Call):
                continue
            func = node.func
            if isinstance(func, ast.Attribute) and func.attr == "dispatch":
                found = True
                parents = [
                    p for p in ast.walk(target) if isinstance(p, ast.Await) and p.value is node
                ]
                assert not parents, "dispatch must not be awaited in create_notification"
        assert found, "create_notification no longer dispatches to extension channels"


# ---------------------------------------------------------------------------
# The surveys bridge must deliver after its session closed
# ---------------------------------------------------------------------------


def test_surveys_bridge_delivers_after_the_write_session_closed():
    """``ExtensionSurveys.send`` fans notifications out through
    ``deliver_notification_batch`` — each emailed one an SMTP round-trip —
    so the call must sit AFTER the audited write returned, outside any
    ``async with async_session()`` block (the notify bridge's posture)."""
    source = _source("app/services/extensions/surveys_bridge.py")
    tree = ast.parse(source)
    send = None
    for node in ast.walk(tree):
        if isinstance(node, ast.ClassDef) and node.name == "ExtensionSurveys":
            for item in node.body:
                if isinstance(item, ast.AsyncFunctionDef) and item.name == "send":
                    send = item
    assert send is not None, "ExtensionSurveys.send not found"
    body = ast.get_source_segment(source, send)
    assert "async with async_session()" not in body, (
        "send must not open a session of its own — the write goes through _write"
    )
    deliver_at = body.find("deliver_notification_batch(")
    write_at = body.find("await self._write(")
    assert deliver_at != -1 and write_at != -1
    assert deliver_at > write_at, "delivery must follow the committed write, never precede it"


# ---------------------------------------------------------------------------
# The reference catalogues' PyPI probe and download
# ---------------------------------------------------------------------------

_CATALOGUE_ROUTES = [
    "app/api/v1/capability_catalogue.py",
    "app/api/v1/process_catalogue.py",
    "app/api/v1/value_stream_catalogue.py",
]


@pytest.mark.parametrize("module", _CATALOGUE_ROUTES)
def test_update_status_releases_the_request_session_before_the_probe(module):
    """``GET …/update-status`` probes PyPI with a 30 s timeout.

    The permission check has already used the request's session, so without a
    commit before the call ``get_db`` keeps that connection checked out for the
    whole probe.
    """
    body = _function_source(module, "update_status")
    call_at = body.find("await svc.check_remote_version(")
    assert call_at != -1, "the endpoint must be the one asking for the remote version"
    assert body.rfind("await db.commit()", 0, call_at) != -1, (
        f"{module}: update_status must `await db.commit()` before "
        "svc.check_remote_version — the commit hands the connection back."
    )


@pytest.mark.parametrize("module", _CATALOGUE_ROUTES)
def test_update_fetch_releases_the_session_and_commits_the_cache_itself(module):
    """``POST …/update-fetch`` downloads a multi-megabyte wheel from PyPI.

    Same rule before the download, and the write after it is the route's to
    commit: the helper stages the cache rows in the session it was handed and
    must not commit it (CLAUDE.md, *A helper must never commit or roll back a
    session it was handed*).
    """
    body = _function_source(module, "update_fetch")
    call_at = body.find("await svc.fetch_remote_catalogue(")
    assert call_at != -1, "the endpoint must be the one fetching the catalogue"
    assert body.rfind("await db.commit()", 0, call_at) != -1, (
        f"{module}: update_fetch must `await db.commit()` before svc.fetch_remote_catalogue."
    )
    assert body.find("await db.commit()", call_at) != -1, (
        f"{module}: update_fetch must `await db.commit()` after the fetch — "
        "the helper no longer commits the cache rows it staged."
    )


def test_the_version_probe_asks_pypi_before_it_reads_the_cache():
    """``check_remote_version_for`` is called on a session whose connection the
    route has just handed back; a cache read ahead of the probe would take it
    out again for the whole round-trip."""
    body = _function_source("app/services/catalogue_common.py", "check_remote_version_for")
    probe_at = body.find("client.get(PYPI_INDEX_URL")
    read_at = body.find("await get_cached_remote(")
    assert probe_at != -1 and read_at != -1
    assert probe_at < read_at, (
        "check_remote_version_for must probe PyPI before reading the cache — "
        "the read re-acquires the connection the route just released."
    )


def test_the_catalogue_fetch_helper_never_commits():
    body = _function_source("app/services/catalogue_common.py", "fetch_and_cache_all")
    assert "db.commit()" not in body, (
        "fetch_and_cache_all must leave the commit to the route: it was handed the session."
    )


@pytest.mark.parametrize(
    ("module", "func", "call"),
    [
        (
            "app/api/v1/capability_catalogue.py",
            "import_capabilities",
            "await svc.import_capabilities(",
        ),
        ("app/api/v1/process_catalogue.py", "import_processes", "await svc.import_processes("),
        (
            "app/api/v1/value_stream_catalogue.py",
            "import_value_streams",
            "await svc.import_value_streams(",
        ),
    ],
)
def test_the_import_routes_commit_what_their_service_staged(module, func, call):
    body = _function_source(module, func)
    call_at = body.find(call)
    assert call_at != -1, "the route must be the one running the import"
    assert body.find("await db.commit()", call_at) != -1, (
        f"{module}: {func} must `await db.commit()` after the import — the service "
        "stages its cards and never commits a session it was handed."
    )


@pytest.mark.parametrize(
    ("module", "func"),
    [
        ("app/services/capability_catalogue_service.py", "import_capabilities"),
        ("app/services/process_catalogue_service.py", "import_processes"),
        ("app/services/value_stream_catalogue_service.py", "import_value_streams"),
    ],
)
def test_the_catalogue_imports_never_commit(module, func):
    assert "db.commit()" not in _function_source(module, func), (
        f"{func} was handed its session by the route; the route commits."
    )


# ---------------------------------------------------------------------------
# The custom-language AI job never holds a session across an LLM call
# ---------------------------------------------------------------------------


@pytest.mark.source_scan
def test_the_translate_route_commits_before_the_job_starts():
    body = _function_source("app/api/v1/custom_locales.py", "translate_custom_locale")
    launch_at = body.find("translate.launch(")
    assert launch_at != -1, "the route no longer launches the job — update this guard"
    assert "await db.commit()" in body[:launch_at]


@pytest.mark.source_scan
def test_the_translation_job_calls_the_llm_outside_any_session():
    module = "app/services/custom_locale_translate.py"
    for caller in ("run_job", "translate_chunk", "_ask"):
        body = _function_source(module, caller)
        assert "_session()" not in body and "async_session" not in body, caller
    assert "await _call(" in _function_source(module, "_ask"), (
        "_ask no longer calls the LLM through _call — update this guard"
    )
    for helper in ("_update_job", "_references", "_merge"):
        source = _function_source(module, helper)
        assert "async with _session() as db:" in source, helper
        assert "call_llm" not in source and "_call(" not in source, helper
