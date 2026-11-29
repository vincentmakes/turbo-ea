"""Unit tests for the in-memory event bus (pub/sub + SSE streaming).

These tests do NOT require a database — they test the pure EventBus
class directly using asyncio tasks for concurrent subscribe/publish.
"""

from __future__ import annotations

import asyncio
import logging

import pytest

from app.services.event_bus import EventBus

# ---------------------------------------------------------------------------
# Publish
# ---------------------------------------------------------------------------


class TestPublish:
    async def test_publish_adds_to_subscriber_queues(self):
        """Published messages should appear in all subscriber queues."""
        bus = EventBus()
        q: asyncio.Queue = asyncio.Queue(maxsize=256)
        bus._attach(q)

        await bus.publish(
            event_type="card.created",
            data={"name": "Test Card"},
        )

        assert not q.empty()
        msg = q.get_nowait()
        assert msg["event"] == "card.created"
        assert msg["data"]["name"] == "Test Card"
        assert "timestamp" in msg

    async def test_publish_to_multiple_subscribers(self):
        """All subscribers should receive the same message."""
        bus = EventBus()
        q1: asyncio.Queue = asyncio.Queue(maxsize=256)
        q2: asyncio.Queue = asyncio.Queue(maxsize=256)
        bus._attach(q1)
        bus._attach(q2)

        await bus.publish(
            event_type="card.updated",
            data={"id": "abc"},
        )

        assert not q1.empty()
        assert not q2.empty()
        assert q1.get_nowait()["event"] == "card.updated"
        assert q2.get_nowait()["event"] == "card.updated"

    async def test_publish_with_card_id(self):
        """card_id should be stringified in the message."""
        import uuid

        bus = EventBus()
        q: asyncio.Queue = asyncio.Queue(maxsize=256)
        bus._attach(q)

        card_id = uuid.uuid4()
        await bus.publish(
            event_type="card.deleted",
            data={},
            card_id=card_id,
        )

        msg = q.get_nowait()
        assert msg["card_id"] == str(card_id)

    async def test_publish_without_card_id(self):
        """card_id should be None when not provided."""
        bus = EventBus()
        q: asyncio.Queue = asyncio.Queue(maxsize=256)
        bus._attach(q)

        await bus.publish(
            event_type="notification.created",
            data={"title": "Hello"},
        )

        msg = q.get_nowait()
        assert msg["card_id"] is None

    async def test_full_queue_removes_subscriber(self):
        """Subscribers with full queues should be removed."""
        bus = EventBus()
        q: asyncio.Queue = asyncio.Queue(maxsize=1)
        bus._attach(q)

        # Fill the queue
        await bus.publish(event_type="first", data={})
        # This should overflow and remove the subscriber
        await bus.publish(event_type="second", data={})

        assert q not in bus._queues()


# ---------------------------------------------------------------------------
# Subscribe
# ---------------------------------------------------------------------------


class TestSubscribe:
    async def test_subscribe_yields_raw_message_dicts(self):
        """subscribe() yields raw message dicts; SSE formatting + per-subscriber
        filtering happen in the /events/stream endpoint, not the bus."""
        bus = EventBus()
        received: list[dict] = []

        async def subscriber():
            async for msg in bus.subscribe():
                received.append(msg)
                if len(received) >= 1:
                    break

        task = asyncio.create_task(subscriber())
        # Give the subscriber a moment to register
        await asyncio.sleep(0.05)

        await bus.publish(
            event_type="test.event",
            data={"key": "value"},
        )

        await asyncio.wait_for(task, timeout=2.0)

        assert len(received) == 1
        msg = received[0]
        assert isinstance(msg, dict)
        assert msg["event"] == "test.event"
        assert msg["data"]["key"] == "value"

    async def test_subscribe_cleans_up_on_cancel(self):
        """Cancelling a subscriber should remove its queue."""
        bus = EventBus()

        async def subscriber():
            async for _ in bus.subscribe():
                pass  # pragma: no cover

        task = asyncio.create_task(subscriber())
        await asyncio.sleep(0.05)

        assert len(bus._subscribers) == 1
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass

        assert len(bus._subscribers) == 0


# ---------------------------------------------------------------------------
# Filtering before queuing (``accepts``)
# ---------------------------------------------------------------------------


async def _registered(bus: EventBus, gen) -> asyncio.Task:
    """Start consuming ``gen`` and return the pending ``__anext__`` task once
    the generator has attached its subscriber to the bus."""
    before = len(bus._subscribers)
    task = asyncio.ensure_future(gen.__anext__())
    for _ in range(50):
        await asyncio.sleep(0)
        if len(bus._subscribers) > before:
            return task
    raise AssertionError("the subscriber never attached")


async def _ends(task_or_awaitable) -> None:
    """The generator finishes (StopAsyncIteration) well within a second."""
    with pytest.raises(StopAsyncIteration):
        await asyncio.wait_for(task_or_awaitable, timeout=1.0)


class TestAccepts:
    async def test_predicate_decides_what_is_queued(self):
        bus = EventBus()
        q: asyncio.Queue = asyncio.Queue(maxsize=8)
        seen: list[str] = []

        def accepts(message):
            seen.append(message["event"])
            return message["event"].startswith("keep.")

        bus._attach(q, accepts)
        await bus.publish("drop.me", {})
        await bus.publish("keep.me", {"x": 1})

        assert seen == ["drop.me", "keep.me"]
        assert q.qsize() == 1
        assert q.get_nowait()["event"] == "keep.me"

    async def test_a_subscriber_without_predicate_gets_everything(self):
        bus = EventBus()
        narrow: asyncio.Queue = asyncio.Queue(maxsize=8)
        wide: asyncio.Queue = asyncio.Queue(maxsize=8)
        bus._attach(narrow, lambda m: False)
        bus._attach(wide)
        await bus.publish("a", {})
        await bus.publish("b", {})
        assert narrow.qsize() == 0
        assert [wide.get_nowait()["event"] for _ in range(2)] == ["a", "b"]

    async def test_a_refused_message_never_fills_the_queue(self):
        """A filtered-out flood cannot drop the subscriber."""
        bus = EventBus()
        q: asyncio.Queue = asyncio.Queue(maxsize=1)
        sub = bus._attach(q, lambda m: False)
        for _ in range(5):
            await bus.publish("noise", {})
        assert not sub.dropped
        assert bus._queues() == [q]

    async def test_a_raising_predicate_does_not_fail_publish(self, caplog):
        bus = EventBus()
        broken: asyncio.Queue = asyncio.Queue(maxsize=8)
        healthy: asyncio.Queue = asyncio.Queue(maxsize=8)

        def explode(message):
            raise RuntimeError("filter boom")

        sub = bus._attach(broken, explode)
        bus._attach(healthy)
        with caplog.at_level(logging.ERROR, logger="app.services.event_bus"):
            await bus.publish("one", {})
            await bus.publish("two", {})

        # Withheld from the broken subscriber, which stays subscribed…
        assert broken.qsize() == 0
        assert not sub.dropped
        assert broken in bus._queues()
        # …delivered to the others…
        assert [healthy.get_nowait()["event"] for _ in range(2)] == ["one", "two"]
        # …and logged once, not per event, naming the event it failed on.
        failures = [r for r in caplog.records if r.name == "app.services.event_bus"]
        assert [r.getMessage() for r in failures] == [
            "Event bus subscriber filter raised on 'one'; such messages are withheld"
        ]
        assert failures[0].levelno == logging.ERROR
        assert failures[0].exc_info is not None

    async def test_subscribe_passes_accepts_to_the_bus(self):
        bus = EventBus()
        gen = bus.subscribe(accepts=lambda m: m["event"] == "wanted")
        task = await _registered(bus, gen)
        await bus.publish("unwanted", {})
        await bus.publish("wanted", {"n": 1})
        msg = await asyncio.wait_for(task, timeout=1.0)
        assert msg["event"] == "wanted"
        await gen.aclose()
        assert bus._subscribers == []


# ---------------------------------------------------------------------------
# A dropped subscriber is told
# ---------------------------------------------------------------------------


class TestDroppedSubscriber:
    async def test_a_full_queue_marks_the_subscriber_dropped_and_removes_it(self, caplog):
        bus = EventBus()
        q: asyncio.Queue = asyncio.Queue(maxsize=2)
        sub = bus._attach(q)
        with caplog.at_level(logging.WARNING, logger="app.services.event_bus"):
            for i in range(6):
                await bus.publish(f"e{i}", {})
        assert sub.dropped
        assert bus._subscribers == []
        # One warning for the drop, not one per overflowing event, with the
        # backlog it was disconnected at.
        drops = [r for r in caplog.records if r.name == "app.services.event_bus"]
        assert [r.getMessage() for r in drops] == [
            "Event bus subscriber fell 2 messages behind and was disconnected"
        ]
        assert drops[0].levelno == logging.WARNING

    async def test_the_generator_ends_when_dropped_while_suspended_at_yield(self):
        """The consumer holds a message (generator parked at ``yield``) while
        the queue fills: its next step ends the iteration, backlog unseen."""
        bus = EventBus()
        inbox: asyncio.Queue = asyncio.Queue(maxsize=3)
        gen = bus.subscribe(inbox=inbox)
        task = await _registered(bus, gen)
        await bus.publish("first", {})
        first = await asyncio.wait_for(task, timeout=1.0)
        assert first["event"] == "first"
        # Generator is now suspended at ``yield``; nobody drains the queue.
        for i in range(4):
            await bus.publish(f"backlog{i}", {})
        assert bus._subscribers == []
        await _ends(gen.__anext__())

    async def test_the_generator_ends_when_dropped_while_woken_in_get(self):
        """The consumer is parked in ``q.get()``; a burst fills the queue
        before it runs (it was woken by the first put but not scheduled)."""
        bus = EventBus()
        inbox: asyncio.Queue = asyncio.Queue(maxsize=2)
        gen = bus.subscribe(inbox=inbox)
        task = await _registered(bus, gen)
        # publish without a session never yields to the loop, so all three run
        # before the waiting ``get()`` resumes.
        for i in range(3):
            await bus.publish(f"burst{i}", {})
        assert bus._subscribers == []
        await _ends(task)

    async def test_an_async_for_over_a_dropped_subscription_finishes(self):
        bus = EventBus()
        received: list[str] = []
        gate = asyncio.Event()

        async def consume():
            async for msg in bus.subscribe(inbox=asyncio.Queue(maxsize=2)):
                received.append(msg["event"])
                await gate.wait()  # a slow consumer
            return "finished"

        task = asyncio.create_task(consume())
        for _ in range(50):
            await asyncio.sleep(0)
            if bus._subscribers:
                break
        await bus.publish("seen", {})
        await asyncio.sleep(0)
        for i in range(5):
            await bus.publish(f"missed{i}", {})
        gate.set()
        assert await asyncio.wait_for(task, timeout=1.0) == "finished"
        assert received == ["seen"]

    async def test_the_bus_made_queue_behaves_the_same(self):
        bus = EventBus()
        gen = bus.subscribe()
        task = await _registered(bus, gen)
        (queue,) = bus._queues()
        for i in range(queue.maxsize + 1):
            await bus.publish(f"e{i}", {})
        assert bus._subscribers == []
        await _ends(task)

    async def test_a_dropped_subscriber_receives_nothing_more(self):
        bus = EventBus()
        q: asyncio.Queue = asyncio.Queue(maxsize=1)
        bus._attach(q)
        await bus.publish("fills", {})
        await bus.publish("overflows", {})
        q.get_nowait()
        await bus.publish("later", {})
        assert q.qsize() == 0

    async def test_other_subscribers_are_unaffected_by_a_drop(self):
        bus = EventBus()
        small: asyncio.Queue = asyncio.Queue(maxsize=1)
        large: asyncio.Queue = asyncio.Queue(maxsize=16)
        bus._attach(small)
        healthy = bus._attach(large)
        for i in range(3):
            await bus.publish(f"e{i}", {})
        assert bus._queues() == [large]
        assert not healthy.dropped
        assert large.qsize() == 3


# ---------------------------------------------------------------------------
# Message format
# ---------------------------------------------------------------------------


class TestMessageFormat:
    async def test_message_contains_required_fields(self):
        """Each message should have event, data, card_id, timestamp."""
        bus = EventBus()
        q: asyncio.Queue = asyncio.Queue(maxsize=256)
        bus._attach(q)

        await bus.publish(
            event_type="relation.created",
            data={"source": "a", "target": "b"},
        )

        msg = q.get_nowait()
        assert "event" in msg
        assert "data" in msg
        assert "card_id" in msg
        assert "timestamp" in msg

    async def test_timestamp_is_iso_format(self):
        """Timestamp should be a valid ISO 8601 string."""
        from datetime import datetime

        bus = EventBus()
        q: asyncio.Queue = asyncio.Queue(maxsize=256)
        bus._attach(q)

        await bus.publish(event_type="test", data={})

        msg = q.get_nowait()
        # Should not raise
        parsed = datetime.fromisoformat(msg["timestamp"])
        assert parsed is not None
