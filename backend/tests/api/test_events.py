"""Integration tests for the /events endpoints.

These tests require a PostgreSQL test database and an HTTP test client.
"""

from __future__ import annotations

import asyncio
import json

import pytest

from app.core.permissions import VIEWER_PERMISSIONS
from app.core.security import create_access_token
from app.models.event import Event
from app.services import card_watch
from app.services.event_bus import event_bus
from tests.conftest import (
    auth_headers,
    create_card,
    create_card_type,
    create_role,
    create_user,
)


@pytest.fixture
async def events_env(db):
    """Prerequisite data for event tests."""
    await create_role(db, key="admin", label="Admin", permissions={"*": True})
    await create_role(
        db,
        key="viewer",
        label="Viewer",
        permissions=VIEWER_PERMISSIONS,
    )
    await create_card_type(db, key="Application", label="Application")
    admin = await create_user(db, email="admin@test.com", role="admin")
    viewer = await create_user(db, email="viewer@test.com", role="viewer")
    card = await create_card(
        db,
        card_type="Application",
        name="Event App",
        user_id=admin.id,
    )
    return {
        "admin": admin,
        "viewer": viewer,
        "card": card,
    }


async def _insert_event(
    db,
    *,
    event_type="card.updated",
    card_id=None,
    user_id=None,
):
    """Insert an event directly into the DB."""
    ev = Event(
        event_type=event_type,
        card_id=card_id,
        user_id=user_id,
        data={"detail": "test event"},
    )
    db.add(ev)
    await db.flush()
    return ev


# ---------------------------------------------------------------
# GET /events  (list — requires admin.events permission)
# ---------------------------------------------------------------


class TestListEvents:
    async def test_admin_can_list_events(self, client, db, events_env):
        admin = events_env["admin"]
        card = events_env["card"]
        await _insert_event(db, card_id=card.id, user_id=admin.id)
        await _insert_event(
            db,
            event_type="card.created",
            card_id=card.id,
            user_id=admin.id,
        )

        resp = await client.get(
            "/api/v1/events",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert isinstance(data, list)
        assert len(data) >= 2

    async def test_viewer_cannot_list_events(self, client, db, events_env):
        viewer = events_env["viewer"]
        resp = await client.get(
            "/api/v1/events",
            headers=auth_headers(viewer),
        )
        assert resp.status_code == 403

    async def test_filter_by_card_id(self, client, db, events_env):
        admin = events_env["admin"]
        card = events_env["card"]
        await _insert_event(db, card_id=card.id, user_id=admin.id)

        resp = await client.get(
            f"/api/v1/events?card_id={card.id}",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data) >= 1
        for ev in data:
            assert ev["card_id"] == str(card.id)

    async def test_event_includes_user_info(self, client, db, events_env):
        admin = events_env["admin"]
        card = events_env["card"]
        await _insert_event(db, card_id=card.id, user_id=admin.id)

        resp = await client.get(
            "/api/v1/events",
            headers=auth_headers(admin),
        )
        assert resp.status_code == 200
        data = resp.json()
        assert len(data) >= 1
        assert data[0]["user_id"] == str(admin.id)

    async def test_unauthenticated_returns_401(self, client, db, events_env):
        resp = await client.get("/api/v1/events")
        assert resp.status_code == 401


# ---------------------------------------------------------------
# GET /events/stream — per-subscriber visibility filter
# ---------------------------------------------------------------


class TestEventStreamVisibility:
    """Unit tests for the pure `_event_visible_to` predicate that gates which
    bus messages each SSE subscriber receives. No live connection needed."""

    def test_admin_sees_everything(self):
        from app.api.v1.events import _event_visible_to

        # An audit / ops-sensitive event (break-glass operator email in payload).
        ops_msg = {
            "event": "ops.rescue_access_granted",
            "data": {"operator_email": "op@vendor.example", "reason": "incident"},
        }
        assert _event_visible_to(True, ops_msg, "any-user-id") is True

    def test_non_admin_does_not_see_ops_event(self):
        from app.api.v1.events import _event_visible_to

        ops_msg = {
            "event": "ops.rescue_access_granted",
            "data": {"operator_email": "op@vendor.example"},
        }
        assert _event_visible_to(False, ops_msg, "user-123") is False

    def test_non_admin_does_not_see_card_event(self):
        from app.api.v1.events import _event_visible_to

        card_msg = {"event": "card.updated", "data": {"detail": "x"}, "card_id": "c1"}
        assert _event_visible_to(False, card_msg, "user-123") is False

    def test_non_admin_sees_own_notification(self):
        from app.api.v1.events import _event_visible_to

        msg = {"event": "notification.created", "data": {"user_id": "user-123"}}
        assert _event_visible_to(False, msg, "user-123") is True

    def test_non_admin_does_not_see_others_notification(self):
        from app.api.v1.events import _event_visible_to

        msg = {"event": "notification.created", "data": {"user_id": "someone-else"}}
        assert _event_visible_to(False, msg, "user-123") is False

    def test_non_admin_missing_data_is_withheld(self):
        from app.api.v1.events import _event_visible_to

        assert _event_visible_to(False, {"event": "x"}, "user-123") is False
        assert _event_visible_to(False, {"event": "x", "data": None}, "user-123") is False


# ---------------------------------------------------------------
# GET /events/stream — ``scope`` and the filter applied at publish
# ---------------------------------------------------------------


class _FakeRequest:
    def __init__(self) -> None:
        self.cookies: dict[str, str] = {}

    async def is_disconnected(self) -> bool:
        return False


async def _open(db, monkeypatch, user, **kwargs):
    """Open the real stream for ``user`` (route called directly — the ASGI test
    transport buffers a response until it ends, and a stream never ends).
    Returns (body iterator, hello)."""
    from app.api.v1 import events
    from tests.seams import session_factory_for

    monkeypatch.setattr(events, "async_session", session_factory_for(db))
    response = await events.event_stream(
        _FakeRequest(), token=create_access_token(user.id, user.role), **kwargs
    )
    body = response.body_iterator
    hello = await _read(body)
    assert hello["event"] == "event.stream.hello"
    return body, hello


async def _read(body) -> dict:
    chunk = await asyncio.wait_for(body.__anext__(), timeout=5)
    text = chunk if isinstance(chunk, str) else chunk.decode()
    return json.loads(text[len("data: ") : -2])


async def _first_after(body, user) -> dict:
    """Publish a notification addressed to ``user`` and return the first
    message the stream sends: it is the notification unless something
    published before it got through."""
    await event_bus.publish("notification.created", {"user_id": str(user.id), "title": "Hi"})
    return await _read(body)


@pytest.fixture
def _registry():
    card_watch._reset_for_tests()
    yield
    card_watch._reset_for_tests()


@pytest.mark.usefixtures("_registry")
class TestEventStreamScope:
    async def test_scope_self_withholds_card_events_from_an_events_admin(
        self, db, monkeypatch, events_env
    ):
        admin = events_env["admin"]
        body, _hello = await _open(db, monkeypatch, admin, scope="self")
        try:
            await event_bus.publish("card.updated", {"name": "x"}, card_id=events_env["card"].id)
            first = await _first_after(body, admin)
            assert first["event"] == "notification.created"
            assert first["data"]["user_id"] == str(admin.id)
        finally:
            await body.aclose()

    async def test_scope_self_withholds_another_users_notification(
        self, db, monkeypatch, events_env
    ):
        admin = events_env["admin"]
        body, _hello = await _open(db, monkeypatch, admin, scope="self")
        try:
            await event_bus.publish(
                "notification.created", {"user_id": str(events_env["viewer"].id)}
            )
            first = await _first_after(body, admin)
            assert first["data"]["user_id"] == str(admin.id)
        finally:
            await body.aclose()

    async def test_scope_all_is_the_default_and_unchanged_for_an_admin(
        self, db, monkeypatch, events_env
    ):
        admin = events_env["admin"]
        body, _hello = await _open(db, monkeypatch, admin)
        try:
            await event_bus.publish("card.updated", {"name": "x"}, card_id=events_env["card"].id)
            first = await _first_after(body, admin)
            assert first["event"] == "card.updated"
            assert first["card_id"] == str(events_env["card"].id)
        finally:
            await body.aclose()

    @pytest.mark.parametrize("scope", ["all", "self"])
    async def test_a_non_admin_gets_only_their_own_events_either_way(
        self, db, monkeypatch, events_env, scope
    ):
        viewer = events_env["viewer"]
        body, _hello = await _open(db, monkeypatch, viewer, scope=scope)
        try:
            await event_bus.publish("card.updated", {"name": "x"}, card_id=events_env["card"].id)
            await event_bus.publish("ops.rescue_access_granted", {"operator_email": "o@x.example"})
            await event_bus.publish(
                "notification.created", {"user_id": str(events_env["admin"].id)}
            )
            first = await _first_after(body, viewer)
            assert first["event"] == "notification.created"
            assert first["data"]["user_id"] == str(viewer.id)
        finally:
            await body.aclose()

    async def test_withheld_events_are_never_queued(self, db, monkeypatch, events_env):
        """More withheld events than the stream's queue holds: filtered at
        publish, they neither wake nor drop the stream."""
        admin = events_env["admin"]
        body, hello = await _open(db, monkeypatch, admin, scope="self")
        try:
            for i in range(300):
                await event_bus.publish("card.updated", {"n": i})
            first = await _first_after(body, admin)
            assert first["event"] == "notification.created"
            assert card_watch.owns_stream(hello["stream_id"], admin.id)
        finally:
            await body.aclose()

    async def test_an_invalid_scope_is_422(self, client, events_env):
        resp = await client.get(
            "/api/v1/events/stream?scope=everything", headers=auth_headers(events_env["admin"])
        )
        assert resp.status_code == 422

    async def test_the_scope_parameter_is_documented(self):
        from app.main import app

        params = app.openapi()["paths"]["/api/v1/events/stream"]["get"]["parameters"]
        (scope,) = [p for p in params if p["name"] == "scope"]
        assert scope["in"] == "query"
        assert scope["schema"]["default"] == "all"
        assert sorted(scope["schema"]["enum"]) == ["all", "self"]

    async def test_a_stream_that_falls_behind_ends(self, db, monkeypatch, events_env):
        admin = events_env["admin"]
        body, hello = await _open(db, monkeypatch, admin, scope="all")
        # Nobody reads: the stream's 256-deep queue fills and the bus drops it.
        for i in range(257):
            await event_bus.publish("card.updated", {"n": i})
        with pytest.raises(StopAsyncIteration):
            await asyncio.wait_for(body.__anext__(), timeout=5)
        # The response ended through the stream's ``finally``: its watch
        # registration is gone, so a reconnect starts clean.
        assert not card_watch.owns_stream(hello["stream_id"], admin.id)


# ---------------------------------------------------------------
# GET /events/stream — a client that stops reading is given up on
# ---------------------------------------------------------------

_SEND_TIMEOUT_LOGGER = "app.api.v1.events"
_START = {"type": "http.response.start", "status": 200}
_FINAL = {"type": "http.response.body", "body": b"", "more_body": False}


def _body_frame(body: bytes) -> dict:
    return {"type": "http.response.body", "body": body, "more_body": True}


class _RecordingSend:
    """An ASGI ``send`` that records every message. ``hang_on_body`` makes every
    body send block forever (a client that stopped reading); ``delay`` makes it
    slow; ``raise_on_body`` makes it raise."""

    def __init__(self, *, hang_on_body=False, delay=0.0, raise_on_body=None) -> None:
        self.messages: list[dict] = []
        self.hang_on_body = hang_on_body
        self.delay = delay
        self.raise_on_body = raise_on_body

    async def __call__(self, message) -> None:
        if message["type"] == "http.response.body" and message["more_body"]:
            if self.hang_on_body:
                await asyncio.Event().wait()
            if self.raise_on_body is not None:
                raise self.raise_on_body
            if self.delay:
                await asyncio.sleep(self.delay)
        self.messages.append(
            {k: v for k, v in message.items() if k != "headers"}
            if message["type"] == "http.response.start"
            else message
        )


def _tracked(chunks, *, then_raise=None):
    """An async generator over ``chunks`` that records whether its ``finally``
    ran (``state["closed"]``)."""
    state = {"closed": False}

    async def gen():
        try:
            for chunk in chunks:
                yield chunk
            if then_raise is not None:
                raise then_raise
        finally:
            state["closed"] = True

    return gen(), state


def _timeout_warnings(caplog) -> list[str]:
    return [
        r.getMessage()
        for r in caplog.records
        if r.name == _SEND_TIMEOUT_LOGGER and r.levelname == "WARNING"
    ]


class TestEventStreamSendTimeout:
    async def test_the_default_bound_is_sixty_seconds(self):
        from app.api.v1 import events

        assert events.STREAM_SEND_TIMEOUT_SECONDS == 60

    async def test_a_reading_client_gets_every_frame_then_the_end(self, monkeypatch, caplog):
        from app.api.v1 import events

        monkeypatch.setattr(events, "STREAM_SEND_TIMEOUT_SECONDS", 1)
        body, state = _tracked(["data: one\n\n", b"data: two\n\n", "data: é\n\n"])
        response = events.EventStreamResponse(body, media_type="text/event-stream")
        send = _RecordingSend()

        await response.stream_response(send)

        assert send.messages == [
            _START,
            _body_frame(b"data: one\n\n"),
            _body_frame(b"data: two\n\n"),
            _body_frame("data: é\n\n".encode()),
            _FINAL,
        ]
        assert state["closed"] is True
        assert _timeout_warnings(caplog) == []

    async def test_the_start_message_carries_status_and_headers(self):
        from app.api.v1 import events

        body, _state = _tracked([])
        response = events.EventStreamResponse(
            body, status_code=200, media_type="text/event-stream", headers={"X-A": "b"}
        )
        seen: list[dict] = []

        async def send(message):
            seen.append(message)

        await response.stream_response(send)

        assert seen[0] == {
            "type": "http.response.start",
            "status": 200,
            "headers": response.raw_headers,
        }
        assert (b"x-a", b"b") in response.raw_headers
        assert seen[1:] == [_FINAL]

    async def test_a_client_that_stops_reading_is_given_up_on(self, monkeypatch, caplog):
        from app.api.v1 import events

        monkeypatch.setattr(events, "STREAM_SEND_TIMEOUT_SECONDS", 0.05)
        body, state = _tracked(["data: one\n\n", "data: two\n\n"])
        response = events.EventStreamResponse(body, media_type="text/event-stream")
        send = _RecordingSend(hang_on_body=True)

        await asyncio.wait_for(response.stream_response(send), timeout=5)

        # No body frame got through, and no final frame was attempted.
        assert send.messages == [_START]
        assert state["closed"] is True
        assert _timeout_warnings(caplog) == [
            "Event stream closed: the client accepted no data for 0.05 seconds"
        ]

    async def test_a_slow_but_reading_client_is_not_cut(self, monkeypatch, caplog):
        from app.api.v1 import events

        monkeypatch.setattr(events, "STREAM_SEND_TIMEOUT_SECONDS", 1)
        body, state = _tracked(["data: one\n\n", "data: two\n\n"])
        response = events.EventStreamResponse(body, media_type="text/event-stream")
        send = _RecordingSend(delay=0.05)

        await response.stream_response(send)

        assert send.messages == [
            _START,
            _body_frame(b"data: one\n\n"),
            _body_frame(b"data: two\n\n"),
            _FINAL,
        ]
        assert state["closed"] is True
        assert _timeout_warnings(caplog) == []

    async def test_a_timeout_inside_the_body_is_not_a_send_timeout(self, monkeypatch, caplog):
        """The bound wraps ``send`` only: a TimeoutError the generator raises
        propagates like any other error from it."""
        from app.api.v1 import events

        monkeypatch.setattr(events, "STREAM_SEND_TIMEOUT_SECONDS", 1)
        body, state = _tracked(["data: one\n\n"], then_raise=TimeoutError("upstream"))
        response = events.EventStreamResponse(body, media_type="text/event-stream")
        send = _RecordingSend()

        with pytest.raises(TimeoutError, match="^upstream$"):
            await response.stream_response(send)

        assert send.messages == [_START, _body_frame(b"data: one\n\n")]
        assert state["closed"] is True
        assert _timeout_warnings(caplog) == []

    async def test_a_timeout_raised_by_send_itself_propagates(self, monkeypatch, caplog):
        """Only the bound's own expiry is a send timeout."""
        from app.api.v1 import events

        monkeypatch.setattr(events, "STREAM_SEND_TIMEOUT_SECONDS", 1)
        body, state = _tracked(["data: one\n\n", "data: two\n\n"])
        response = events.EventStreamResponse(body, media_type="text/event-stream")
        send = _RecordingSend(raise_on_body=TimeoutError("server"))

        with pytest.raises(TimeoutError, match="^server$"):
            await response.stream_response(send)

        assert send.messages == [_START]
        assert state["closed"] is True
        assert _timeout_warnings(caplog) == []

    async def test_an_iterator_without_aclose_is_streamed(self, monkeypatch):
        from app.api.v1 import events

        monkeypatch.setattr(events, "STREAM_SEND_TIMEOUT_SECONDS", 1)

        class _Plain:
            def __init__(self) -> None:
                self.items = [b"data: one\n\n"]

            def __aiter__(self):
                return self

            async def __anext__(self):
                if not self.items:
                    raise StopAsyncIteration
                return self.items.pop(0)

        response = events.EventStreamResponse(_Plain(), media_type="text/event-stream")
        assert not hasattr(response.body_iterator, "aclose")
        send = _RecordingSend()

        await response.stream_response(send)

        assert send.messages == [_START, _body_frame(b"data: one\n\n"), _FINAL]


@pytest.mark.usefixtures("_registry")
class TestEventStreamRouteSendTimeout:
    async def test_the_route_returns_the_bounded_response(self, db, monkeypatch, events_env):
        from app.api.v1 import events
        from tests.seams import session_factory_for

        monkeypatch.setattr(events, "async_session", session_factory_for(db))
        admin = events_env["admin"]
        response = await events.event_stream(
            _FakeRequest(), token=create_access_token(admin.id, admin.role)
        )
        try:
            assert type(response) is events.EventStreamResponse
            assert response.media_type == "text/event-stream"
            assert response.headers["content-type"] == "text/event-stream; charset=utf-8"
            assert response.headers["cache-control"] == "no-cache"
            assert response.headers["connection"] == "keep-alive"
            assert response.headers["x-accel-buffering"] == "no"
        finally:
            await response.body_iterator.aclose()

    async def test_a_stalled_stream_releases_its_watch_and_its_subscription(
        self, db, monkeypatch, events_env, caplog
    ):
        from app.api.v1 import events
        from tests.seams import session_factory_for

        monkeypatch.setattr(events, "async_session", session_factory_for(db))
        monkeypatch.setattr(events, "STREAM_SEND_TIMEOUT_SECONDS", 0.05)
        admin = events_env["admin"]
        before = len(event_bus._subscribers)
        response = await events.event_stream(
            _FakeRequest(), token=create_access_token(admin.id, admin.role)
        )
        stream_ids: list[str] = []

        async def send(message):
            if message["type"] == "http.response.body" and message["more_body"]:
                # The hello is built: the stream is registered and subscribed.
                hello = json.loads(message["body"].decode()[len("data: ") : -2])
                stream_ids.append(hello["stream_id"])
                assert card_watch.owns_stream(hello["stream_id"], admin.id)
                assert len(event_bus._subscribers) == before + 1
                await asyncio.Event().wait()

        await asyncio.wait_for(response.stream_response(send), timeout=5)

        (stream_id,) = stream_ids
        assert not card_watch.owns_stream(stream_id, admin.id)
        assert len(event_bus._subscribers) == before
        assert _timeout_warnings(caplog) == [
            "Event stream closed: the client accepted no data for 0.05 seconds"
        ]


# ---------------------------------------------------------------
# GET /events/stream — must not hold a pooled DB connection open
# ---------------------------------------------------------------


class TestEventStreamHoldsNoSession:
    """Guard tests for the connection-per-open-tab regression (discussion #901).

    ``get_db`` is a yield-dependency: FastAPI only unwinds it once the response
    completes, and an SSE response completes when the browser tab closes. When
    ``event_stream`` took ``db: AsyncSession = Depends(get_db)`` and queried it,
    the session's pooled connection stayed checked out — ``idle in transaction``
    — for the tab's whole lifetime, so every open tab permanently consumed one
    connection and a few dozen tabs exhausted the pool (and, on a managed
    Postgres with a low ``datconnlimit``, the database's own cap).

    The auth/permission lookups must therefore run in an explicit short-lived
    session that is closed before the ``StreamingResponse`` is returned.
    """

    def test_stream_takes_no_session_dependency(self):
        """No parameter may carry a session — that is what pins the connection."""
        import inspect

        from sqlalchemy.ext.asyncio import AsyncSession

        from app.api.v1.events import event_stream

        params = inspect.signature(event_stream).parameters
        assert not any(p.annotation is AsyncSession for p in params.values()), (
            "event_stream must not receive an AsyncSession — a streaming endpoint "
            "holds its request-scoped session for the life of the stream."
        )
        assert "db" not in params

    def test_stream_does_not_depend_on_get_db(self):
        """Belt and braces: `get_db` must not appear as a dependency default."""
        import inspect

        from app.api.v1.events import event_stream
        from app.database import get_db

        for param in inspect.signature(event_stream).parameters.values():
            dependency = getattr(param.default, "dependency", None)
            assert dependency is not get_db, (
                "event_stream must not use Depends(get_db); open a short-lived "
                "session instead and close it before streaming starts."
            )

    def test_stream_uses_a_short_lived_session(self):
        """The handler opens its own session and closes it before streaming."""
        import inspect

        from app.api.v1.events import _authorise_stream, event_stream

        assert "async with async_session()" in inspect.getsource(_authorise_stream)
        source = inspect.getsource(event_stream)
        assert "await _authorise_stream(effective_token)" in source
        # The stream body itself must stay free of database access.
        generate_body = source.split("async def generate()", 1)[1]
        assert "db" not in generate_body

    async def test_stream_rejects_missing_token(self, client):
        """Auth still rejected before any session is opened."""
        resp = await client.get("/api/v1/events/stream")
        assert resp.status_code == 401

    async def test_stream_rejects_invalid_token(self, client):
        resp = await client.get("/api/v1/events/stream?token=not-a-real-jwt")
        assert resp.status_code == 401


# ---------------------------------------------------------------
# Connection-pool sizing is operator-tunable
# ---------------------------------------------------------------


class TestPoolSettings:
    """The pool must be configurable so an instance on a capped managed
    Postgres can fit under its connection limit without patching source."""

    def test_pool_settings_exist_with_documented_defaults(self):
        from app.config import settings

        assert settings.DB_POOL_SIZE == 20
        assert settings.DB_MAX_OVERFLOW == 10
        assert settings.DB_POOL_TIMEOUT == 30

    def test_engine_uses_the_configured_pool_size(self):
        from app.config import settings
        from app.database import engine

        assert engine.pool.size() == settings.DB_POOL_SIZE


# ---------------------------------------------------------------
# GET /events/stream — an open stream is checked again
# ---------------------------------------------------------------


async def _ended(body) -> bool:
    """Whether the stream closes instead of sending a message."""
    try:
        await asyncio.wait_for(body.__anext__(), timeout=5)
    except StopAsyncIteration:
        return True
    return False


@pytest.mark.usefixtures("_registry")
class TestAnOpenStreamIsCheckedAgain:
    @pytest.fixture(autouse=True)
    def _soon(self, monkeypatch):
        from app.api.v1 import events

        assert events.STREAM_RECHECK_SECONDS == 180
        monkeypatch.setattr(events, "STREAM_RECHECK_SECONDS", 0.05)

    async def test_an_idle_stream_ends_when_the_account_is_deactivated(
        self, db, monkeypatch, events_env
    ):
        admin = events_env["admin"]
        subscribers = len(event_bus._subscribers)
        body, hello = await _open(db, monkeypatch, admin)
        admin.is_active = False
        await db.flush()
        assert await _ended(body)
        assert len(event_bus._subscribers) == subscribers
        assert not card_watch.owns_stream(hello["stream_id"], admin.id)

    async def test_a_due_check_comes_before_the_message(self, db, monkeypatch, events_env):
        from app.api.v1 import events

        monkeypatch.setattr(events, "_wake_for_recheck", lambda inbox: None)
        admin = events_env["admin"]
        body, _hello = await _open(db, monkeypatch, admin)
        admin.is_active = False
        await db.flush()
        await asyncio.sleep(0.1)
        await event_bus.publish("card.updated", {"name": "x"}, card_id=events_env["card"].id)
        assert await _ended(body)

    async def test_the_full_stream_ends_with_the_permission_and_the_own_one_stays(
        self, db, monkeypatch, events_env
    ):
        admin = events_env["admin"]
        full, _hello = await _open(db, monkeypatch, admin)
        own, _hello = await _open(db, monkeypatch, admin, scope="self")
        try:
            admin.role = "viewer"
            await db.flush()
            assert await _ended(full)
            await asyncio.sleep(0.2)  # several checks of the other one
            assert (await _first_after(own, admin))["event"] == "notification.created"
        finally:
            await own.aclose()

    async def test_a_stream_whose_checks_pass_goes_on(self, db, monkeypatch, events_env):
        from app.api.v1 import events

        checks = []
        real = events._authorise_stream

        async def counted(token):
            checks.append(token)
            return await real(token)

        monkeypatch.setattr(events, "_authorise_stream", counted)
        admin = events_env["admin"]
        body, _hello = await _open(db, monkeypatch, admin)
        try:
            waiting = asyncio.ensure_future(_read(body))
            await asyncio.sleep(0.3)
            assert len(checks) >= 3  # the one at connect, then again and again
            await event_bus.publish("card.updated", {"n": 1}, card_id=events_env["card"].id)
            assert (await waiting)["event"] == "card.updated"
        finally:
            await body.aclose()

    async def test_no_session_is_open_while_the_stream_waits(self, db, monkeypatch, events_env):
        from contextlib import asynccontextmanager

        from app.api.v1 import events

        state = {"open": 0, "opened": 0}

        @asynccontextmanager
        async def counted():
            state["open"] += 1
            state["opened"] += 1
            try:
                yield db
            finally:
                state["open"] -= 1

        admin = events_env["admin"]
        body, _hello = await _open(db, monkeypatch, admin)
        monkeypatch.setattr(events, "async_session", counted)
        try:
            waiting = asyncio.ensure_future(_read(body))
            while state["opened"] < 2:
                await asyncio.sleep(0.01)
            await asyncio.sleep(0.01)
            assert state["open"] == 0
            await event_bus.publish("card.updated", {"n": 1}, card_id=events_env["card"].id)
            await waiting
        finally:
            await body.aclose()


class TestAuthoriseStream:
    @pytest.fixture(autouse=True)
    def _session(self, db, monkeypatch):
        from app.api.v1 import events
        from tests.seams import session_factory_for

        monkeypatch.setattr(events, "async_session", session_factory_for(db))

    async def _refused(self, token) -> str:
        from fastapi import HTTPException

        from app.api.v1 import events

        with pytest.raises(HTTPException) as exc:
            await events._authorise_stream(token)
        assert exc.value.status_code == 401
        assert await events._stream_may_continue(token, False) is False
        return exc.value.detail

    async def test_who_gets_the_full_stream(self, db, events_env):
        from app.api.v1 import events

        await create_role(db, key="auditor", permissions={"admin.events": True})
        auditor = await create_user(db, email="auditor@test.com", role="auditor")
        for user, full in ((events_env["admin"], True), (events_env["viewer"], False)):
            token = create_access_token(user.id, user.role)
            assert await events._authorise_stream(token) == (str(user.id), full)
            assert await events._stream_may_continue(token, True) is full
            assert await events._stream_may_continue(token, False) is True
        token = create_access_token(auditor.id, auditor.role)
        assert await events._authorise_stream(token) == (str(auditor.id), True)

    async def test_viewing_as_a_role_streams_as_that_role(self, events_env):
        from app.api.v1 import events

        admin = events_env["admin"]
        token = create_access_token(admin.id, admin.role, impersonated_role="viewer")
        assert await events._authorise_stream(token) == (str(admin.id), False)

    async def test_an_account_whose_role_is_gone_streams_only_its_own(self, db, events_env):
        from app.api.v1 import events

        orphan = await create_user(db, email="orphan@test.com", role="gone")
        token = create_access_token(orphan.id, orphan.role)
        assert await events._authorise_stream(token) == (str(orphan.id), False)

    async def test_an_expired_token(self, events_env):
        from datetime import timedelta

        admin = events_env["admin"]
        token = create_access_token(admin.id, admin.role, expires=timedelta(seconds=-1))
        assert await self._refused(token) == "Invalid or expired token"

    async def test_a_session_ended_by_a_password_change(self, db, events_env):
        from datetime import datetime, timezone

        admin = events_env["admin"]
        token = create_access_token(admin.id, admin.role)
        admin.sessions_valid_after = datetime.now(timezone.utc)
        await db.flush()
        assert await self._refused(token) == "Session ended. Sign in again."

    def test_a_full_queue_is_left_alone(self):
        from app.api.v1 import events

        inbox: asyncio.Queue = asyncio.Queue(maxsize=1)
        events._wake_for_recheck(inbox)
        events._wake_for_recheck(inbox)
        assert inbox.get_nowait() is events._RECHECK
        assert inbox.empty()
