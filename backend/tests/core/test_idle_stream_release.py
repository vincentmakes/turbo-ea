"""A closed browser tab's idle event stream is released by the server stack.

What this protects: ``GET /events/stream`` (``app/api/v1/events.py``) subscribes
to the event bus with a filter, so a ``scope=self`` stream is woken only for
events addressed to its user — it may sit idle for hours. Before the filter,
every published event woke every stream, and the loop's
``request.is_disconnected()`` check released the stream of a tab that had been
closed. Now nothing wakes an idle stream, so it is released **only** because
the server stack notices the disconnect and cancels the response body: uvicorn
announces ASGI spec 2.3 and Starlette's ``StreamingResponse`` then runs
``listen_for_disconnect`` beside the body. Under ASGI spec >= 2.4 Starlette
relies on ``send`` raising instead — which never happens on a stream that sends
nothing. If that happened, every closed tab would leak one bus subscriber and its
queue for the life of the process, silently.

The test serves an app of the same shape as ours (a ``app.middleware("http")``
function middleware, so the response goes through ``BaseHTTPMiddleware`` like
``capture_request_origin`` in ``app/main.py``, and a ``StreamingResponse`` that
yields once and then waits forever) on a real ``uvicorn.Server``, over both of
uvicorn's HTTP implementations (the image runs ``uvicorn[standard]``, i.e.
``httptools``), closes the client after the first chunk and requires the body's
``finally`` to run although nothing more is ever sent.

**If this fails after a dependency bump** (uvicorn, Starlette, FastAPI): do not
skip it. Give ``generate()`` in ``app/api/v1/events.py`` a periodic keep-alive —
wait on the queue with a timeout and, on each timeout, check
``request.is_disconnected()`` (and/or send an SSE comment line so a dead socket
makes ``send`` raise) — so an idle stream is released without any event.
"""

from __future__ import annotations

import asyncio

import pytest
import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import StreamingResponse

RELEASE_TIMEOUT_S = 10.0


def _build_app(released: asyncio.Event, started: asyncio.Event) -> FastAPI:
    app = FastAPI()

    @app.middleware("http")
    async def passthrough(request: Request, call_next):
        # Same shape as ``capture_request_origin``: a BaseHTTPMiddleware.
        return await call_next(request)

    @app.get("/stream")
    async def stream():
        async def generate():
            try:
                yield "data: hello\n\n"
                started.set()
                # An idle stream: nothing is ever published to it.
                await asyncio.Queue().get()
            finally:
                released.set()

        return StreamingResponse(generate(), media_type="text/event-stream")

    return app


async def _wait_until(predicate, timeout: float) -> bool:
    loop = asyncio.get_running_loop()
    deadline = loop.time() + timeout
    while loop.time() < deadline:
        if predicate():
            return True
        await asyncio.sleep(0.02)
    return predicate()


@pytest.mark.parametrize("http_impl", ["httptools", "h11"])
async def test_a_closed_idle_stream_is_released_without_any_event(http_impl):
    released = asyncio.Event()
    started = asyncio.Event()
    config = uvicorn.Config(
        _build_app(released, started),
        host="127.0.0.1",
        port=0,
        http=http_impl,
        lifespan="off",
        log_level="warning",
        access_log=False,
    )
    server = uvicorn.Server(config)
    # Keep uvicorn's signal handlers out of the test process.
    server.install_signal_handlers = lambda: None  # type: ignore[method-assign]
    serving = asyncio.create_task(server.serve())
    try:
        assert await _wait_until(lambda: server.started, RELEASE_TIMEOUT_S), "server never started"
        port = server.servers[0].sockets[0].getsockname()[1]

        reader, writer = await asyncio.open_connection("127.0.0.1", port)
        writer.write(
            b"GET /stream HTTP/1.1\r\nHost: 127.0.0.1\r\nAccept: text/event-stream\r\n\r\n"
        )
        await writer.drain()
        received = b""
        while b"data: hello" not in received:
            chunk = await asyncio.wait_for(reader.read(4096), timeout=RELEASE_TIMEOUT_S)
            assert chunk, "server closed the stream before the first event"
            received += chunk
        assert b"200 OK" in received
        await asyncio.wait_for(started.wait(), timeout=RELEASE_TIMEOUT_S)
        assert not released.is_set()

        # The tab closes. Nothing is ever sent to the stream again.
        writer.close()
        await writer.wait_closed()

        assert await _wait_until(released.is_set, RELEASE_TIMEOUT_S), (
            f"[{http_impl}] an idle stream whose client went away was never released: "
            "the server stack no longer cancels a streaming body on disconnect. "
            "Add a keep-alive that checks request.is_disconnected() to generate() "
            "in app/api/v1/events.py (see this module's docstring)."
        )
    finally:
        server.should_exit = True
        try:
            await asyncio.wait_for(serving, timeout=RELEASE_TIMEOUT_S)
        except (asyncio.TimeoutError, asyncio.CancelledError):
            serving.cancel()
