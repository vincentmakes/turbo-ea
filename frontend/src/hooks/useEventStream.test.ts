import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import {
  STREAM_RETRY_DELAYS_MS,
  STREAM_RETRY_INTERVAL_MS,
  STREAM_RETRY_JITTER,
  getLastStreamHello,
  stopEventStream,
  streamRetryDelay,
  subscribeEventStream,
  useEventStream,
} from "./useEventStream";
import { setAuthenticated } from "@/api/client";

// ---------------------------------------------------------------------------
// Mock EventSource globally
// ---------------------------------------------------------------------------

let esInstances: Array<{
  readyState: number;
  onmessage: ((e: { data: string }) => void) | null;
  onopen: (() => void) | null;
  onerror: (() => void) | null;
  close: ReturnType<typeof vi.fn>;
}> = [];

const MockEventSource = vi.fn(function MockEventSource(this: unknown) {
  const inst = {
    // 0 CONNECTING, 1 OPEN, 2 CLOSED — the tests set it before firing onerror.
    readyState: 0,
    onmessage: null as ((e: { data: string }) => void) | null,
    // The browser fires this on the initial connection and again on every
    // silent auto-reconnect — which is what the resync tests below drive.
    onopen: null as (() => void) | null,
    onerror: null as (() => void) | null,
    close: vi.fn(() => {
      inst.readyState = 2;
    }),
  };
  esInstances.push(inst);
  return inst;
});

vi.stubGlobal("EventSource", MockEventSource);

beforeEach(() => {
  vi.clearAllMocks();
  esInstances = [];
  // Reset the module-level singleton state between tests.
  stopEventStream();
  setAuthenticated(false);
});

afterEach(() => {
  stopEventStream();
});

describe("useEventStream", () => {
  it("creates EventSource with correct URL when authenticated", () => {
    setAuthenticated(true);

    renderHook(() => useEventStream(vi.fn()));

    expect(MockEventSource).toHaveBeenCalledWith("/api/v1/events/stream?scope=self");
  });

  it("does NOT create EventSource when not authenticated", () => {
    renderHook(() => useEventStream(vi.fn()));

    expect(MockEventSource).not.toHaveBeenCalled();
  });

  it("shares a single EventSource across multiple consumers", () => {
    setAuthenticated(true);

    renderHook(() => useEventStream(vi.fn()));
    renderHook(() => useEventStream(vi.fn()));

    expect(MockEventSource).toHaveBeenCalledTimes(1);
  });

  it("dispatches incoming messages to all subscribers", () => {
    setAuthenticated(true);
    const a = vi.fn();
    const b = vi.fn();

    renderHook(() => useEventStream(a));
    renderHook(() => useEventStream(b));

    const payload = { event: "card.updated", card_id: "abc-123" };
    esInstances[0].onmessage!({ data: JSON.stringify(payload) });

    expect(a).toHaveBeenCalledWith(payload);
    expect(b).toHaveBeenCalledWith(payload);
  });

  it("ignores messages with invalid JSON", () => {
    setAuthenticated(true);
    const cb = vi.fn();

    renderHook(() => useEventStream(cb));

    esInstances[0].onmessage!({ data: "not valid json{" });

    expect(cb).not.toHaveBeenCalled();
  });

  it("does not close the shared connection when one consumer unmounts", () => {
    setAuthenticated(true);

    renderHook(() => useEventStream(vi.fn()));
    const second = renderHook(() => useEventStream(vi.fn()));

    second.unmount();

    expect(esInstances[0].close).not.toHaveBeenCalled();
  });

  it("stopEventStream closes the connection", () => {
    setAuthenticated(true);

    renderHook(() => useEventStream(vi.fn()));

    stopEventStream();

    expect(esInstances[0].close).toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // Reconnect resync
  // -------------------------------------------------------------------------
  //
  // SSE has no replay, so whatever was published while the stream was down is
  // gone. The case that surfaced this: an upgrade writes its "app updated"
  // notification during backend startup, before any browser is connected to be
  // published to, so the bell badge sat at its old count until a full reload.

  it("does NOT call onReconnect for the initial connection", () => {
    // Consumers already load their state on mount; treating the first open as
    // a reconnect would double every initial fetch.
    setAuthenticated(true);
    const onReconnect = vi.fn();

    renderHook(() => useEventStream(vi.fn(), onReconnect));
    esInstances[0].onopen!();

    expect(onReconnect).not.toHaveBeenCalled();
  });

  it("calls onReconnect each time the stream comes back after a drop", () => {
    setAuthenticated(true);
    const onReconnect = vi.fn();

    renderHook(() => useEventStream(vi.fn(), onReconnect));
    esInstances[0].onopen!(); // initial connection
    esInstances[0].onopen!(); // dropped, then reopened

    expect(onReconnect).toHaveBeenCalledTimes(1);

    esInstances[0].onopen!();
    expect(onReconnect).toHaveBeenCalledTimes(2);
  });

  it("notifies every consumer on reconnect", () => {
    setAuthenticated(true);
    const a = vi.fn();
    const b = vi.fn();

    renderHook(() => useEventStream(vi.fn(), a));
    renderHook(() => useEventStream(vi.fn(), b));
    esInstances[0].onopen!();
    esInstances[0].onopen!();

    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("one throwing reconnect listener does not stop the others", () => {
    setAuthenticated(true);
    const boom = vi.fn(() => {
      throw new Error("boom");
    });
    const ok = vi.fn();

    renderHook(() => useEventStream(vi.fn(), boom));
    renderHook(() => useEventStream(vi.fn(), ok));
    esInstances[0].onopen!();
    esInstances[0].onopen!();

    expect(boom).toHaveBeenCalled();
    expect(ok).toHaveBeenCalled();
  });

  it("stops notifying a consumer once it unmounts", () => {
    setAuthenticated(true);
    const onReconnect = vi.fn();

    const { unmount } = renderHook(() => useEventStream(vi.fn(), onReconnect));
    esInstances[0].onopen!(); // initial
    unmount();
    esInstances[0].onopen!(); // would be a reconnect

    expect(onReconnect).not.toHaveBeenCalled();
  });

  it("treats the stream opened after a logout as a fresh connection", () => {
    // stopEventStream() runs on logout. The next login opens a new stream, and
    // that first open is an initial connection — nothing was missed in between.
    setAuthenticated(true);
    const onReconnect = vi.fn();

    const { unmount } = renderHook(() => useEventStream(vi.fn(), onReconnect));
    esInstances[0].onopen!();
    unmount();
    stopEventStream();

    renderHook(() => useEventStream(vi.fn(), onReconnect));
    esInstances[1].onopen!();

    expect(onReconnect).not.toHaveBeenCalled();
  });

  // -------------------------------------------------------------------------
  // The connection's hello, kept for consumers that mount later
  // -------------------------------------------------------------------------

  describe("stream hello", () => {
    const helloMsg = (id: string, ttl?: number) => ({
      data: JSON.stringify({ event: "event.stream.hello", stream_id: id, watch_ttl_seconds: ttl }),
    });

    it("is null until a hello arrives (an older backend sends none)", () => {
      setAuthenticated(true);
      renderHook(() => useEventStream(vi.fn()));
      esInstances[0].onmessage!({ data: JSON.stringify({ event: "card.updated" }) });
      expect(getLastStreamHello()).toBeNull();
    });

    it("records the newest hello, marks later ones as reconnects, and forgets on stop", () => {
      setAuthenticated(true);
      const cb = vi.fn();
      renderHook(() => useEventStream(cb));
      esInstances[0].onmessage!(helloMsg("s-1", 600));
      const first = getLastStreamHello();
      expect(first).toMatchObject({ streamId: "s-1", watchTtlSeconds: 600, reconnect: false });
      // Still delivered to consumers as an ordinary event.
      expect(cb).toHaveBeenCalledWith(expect.objectContaining({ stream_id: "s-1" }));

      esInstances[0].onmessage!(helloMsg("s-2"));
      const second = getLastStreamHello();
      // No lifetime named: the server's own default, five minutes.
      expect(second).toMatchObject({ streamId: "s-2", watchTtlSeconds: 300, reconnect: true });
      expect(second!.seq).toBe(first!.seq + 1);

      stopEventStream();
      expect(getLastStreamHello()).toBeNull();
    });

    it("ignores a stream id on any other event, and an empty one on a hello", () => {
      setAuthenticated(true);
      renderHook(() => useEventStream(vi.fn()));
      esInstances[0].onmessage!({ data: JSON.stringify({ event: "card.updated", stream_id: "s-x" }) });
      expect(getLastStreamHello()).toBeNull();
      esInstances[0].onmessage!({ data: JSON.stringify({ event: "event.stream.hello", stream_id: "" }) });
      expect(getLastStreamHello()).toBeNull();
    });

    it.each([0, -5, "soon"])("falls back to the default lifetime for a ttl of %s", (ttl) => {
      setAuthenticated(true);
      renderHook(() => useEventStream(vi.fn()));
      esInstances[0].onmessage!({
        data: JSON.stringify({ event: "event.stream.hello", stream_id: "s-1", watch_ttl_seconds: ttl }),
      });
      expect(getLastStreamHello()).toMatchObject({ streamId: "s-1", watchTtlSeconds: 300 });
    });

    it("ignores a hello without a stream id", () => {
      setAuthenticated(true);
      renderHook(() => useEventStream(vi.fn()));
      esInstances[0].onmessage!({ data: JSON.stringify({ event: "event.stream.hello" }) });
      expect(getLastStreamHello()).toBeNull();
    });
  });

  it("subscribeEventStream hears the shared stream until it unsubscribes", () => {
    setAuthenticated(true);
    renderHook(() => useEventStream(vi.fn()));
    const listener = vi.fn();
    const off = subscribeEventStream(listener);
    esInstances[0].onmessage!({ data: JSON.stringify({ event: "x" }) });
    expect(listener).toHaveBeenCalledWith({ event: "x" });
    off();
    esInstances[0].onmessage!({ data: JSON.stringify({ event: "y" }) });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(MockEventSource).toHaveBeenCalledTimes(1);
  });

  // -------------------------------------------------------------------------
  // Reconnecting after the browser gave up
  // -------------------------------------------------------------------------
  //
  // A retry answered with anything but a 200 stream (the edge's 502 while the
  // backend restarts, a 401) leaves the EventSource CLOSED for good.

  describe("reconnect after the browser gave up", () => {
    const CONNECTING = 0;
    const OPEN = 1;
    const CLOSED = 2;
    const hello = (id: string) => ({
      data: JSON.stringify({ event: "event.stream.hello", stream_id: id }),
    });
    const alive = () => esInstances.filter((i) => i.readyState !== CLOSED);
    /** The browser gives up on the newest instance. */
    function giveUp() {
      const inst = esInstances[esInstances.length - 1];
      inst.readyState = CLOSED;
      inst.onerror!();
    }
    function setHidden(hidden: boolean) {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    }

    beforeEach(() => {
      vi.useFakeTimers();
      // No jitter: random() = 0.5 spreads by exactly 0.
      vi.spyOn(Math, "random").mockReturnValue(0.5);
      setHidden(false);
      setAuthenticated(true);
    });

    afterEach(() => {
      stopEventStream();
      vi.mocked(Math.random).mockRestore();
      vi.useRealTimers();
      setHidden(false);
    });

    it("leaves a CONNECTING stream to the browser's own retry", () => {
      renderHook(() => useEventStream(vi.fn()));
      esInstances[0].readyState = CONNECTING;
      esInstances[0].onerror!();
      vi.advanceTimersByTime(10 * STREAM_RETRY_INTERVAL_MS);
      expect(MockEventSource).toHaveBeenCalledTimes(1);
      expect(esInstances[0].close).not.toHaveBeenCalled();
    });

    it("resyncs through the browser's retry when the server ends the stream", () => {
      // The backend closes a stream that fell behind with a clean end of the
      // response: EventSource goes CONNECTING, retries by itself and opens again.
      const onReconnect = vi.fn();
      renderHook(() => useEventStream(vi.fn(), onReconnect));
      const inst = esInstances[0];
      inst.readyState = OPEN;
      inst.onopen!();
      inst.onmessage!(hello("s-1"));
      inst.readyState = CONNECTING;
      inst.onerror!();
      vi.advanceTimersByTime(10 * STREAM_RETRY_INTERVAL_MS);
      expect(MockEventSource).toHaveBeenCalledTimes(1);
      expect(onReconnect).not.toHaveBeenCalled();
      inst.readyState = OPEN;
      inst.onopen!();
      inst.onmessage!(hello("s-2"));
      expect(onReconnect).toHaveBeenCalledTimes(1);
      expect(getLastStreamHello()).toMatchObject({ streamId: "s-2", reconnect: true });
    });

    it("opens a new stream after the first backoff, never two at once", () => {
      renderHook(() => useEventStream(vi.fn()));
      esInstances[0].readyState = OPEN;
      esInstances[0].onopen!();
      giveUp();
      expect(esInstances[0].close).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(STREAM_RETRY_DELAYS_MS[0] - 1);
      expect(MockEventSource).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1);
      expect(MockEventSource).toHaveBeenCalledTimes(2);
      expect(MockEventSource).toHaveBeenLastCalledWith("/api/v1/events/stream?scope=self");
      expect(alive()).toHaveLength(1);
      // A second consumer mounting meanwhile reuses it.
      renderHook(() => useEventStream(vi.fn()));
      expect(MockEventSource).toHaveBeenCalledTimes(2);
    });

    it("ignores an error from a stream it already replaced", () => {
      renderHook(() => useEventStream(vi.fn()));
      giveUp();
      vi.advanceTimersByTime(STREAM_RETRY_DELAYS_MS[0]);
      expect(MockEventSource).toHaveBeenCalledTimes(2);
      esInstances[0].onerror!();
      vi.advanceTimersByTime(10 * STREAM_RETRY_INTERVAL_MS);
      expect(MockEventSource).toHaveBeenCalledTimes(2);
      expect(esInstances[1].close).not.toHaveBeenCalled();
    });

    it("follows the backoff ladder up to the steady interval", () => {
      renderHook(() => useEventStream(vi.fn()));
      const waits = [...STREAM_RETRY_DELAYS_MS, STREAM_RETRY_INTERVAL_MS, STREAM_RETRY_INTERVAL_MS];
      expect(waits).toEqual([1000, 2000, 5000, 10_000, 30_000, 30_000]);
      waits.forEach((wait, i) => {
        giveUp();
        vi.advanceTimersByTime(wait - 1);
        expect(MockEventSource).toHaveBeenCalledTimes(i + 1);
        vi.advanceTimersByTime(1);
        expect(MockEventSource).toHaveBeenCalledTimes(i + 2);
        expect(alive()).toHaveLength(1);
      });
    });

    it("starts the ladder again once a connection opened", () => {
      renderHook(() => useEventStream(vi.fn()));
      giveUp();
      vi.advanceTimersByTime(1000);
      giveUp();
      vi.advanceTimersByTime(2000);
      expect(MockEventSource).toHaveBeenCalledTimes(3);
      esInstances[2].onopen!();
      giveUp();
      vi.advanceTimersByTime(999);
      expect(MockEventSource).toHaveBeenCalledTimes(3);
      vi.advanceTimersByTime(1);
      expect(MockEventSource).toHaveBeenCalledTimes(4);
    });

    it("starts the ladder again once a hello arrived", () => {
      renderHook(() => useEventStream(vi.fn()));
      giveUp();
      vi.advanceTimersByTime(1000);
      giveUp();
      vi.advanceTimersByTime(2000);
      esInstances[2].onmessage!(hello("s-3"));
      giveUp();
      vi.advanceTimersByTime(1000);
      expect(MockEventSource).toHaveBeenCalledTimes(4);
    });

    it("calls onReconnect once per successful reconnection, never for a failed attempt", () => {
      const onReconnect = vi.fn();
      renderHook(() => useEventStream(vi.fn(), onReconnect));
      esInstances[0].onopen!(); // initial
      giveUp();
      vi.advanceTimersByTime(1000);
      giveUp(); // attempt failed: no open
      vi.advanceTimersByTime(2000);
      giveUp();
      expect(onReconnect).not.toHaveBeenCalled();
      vi.advanceTimersByTime(5000);
      esInstances[3].onopen!();
      expect(onReconnect).toHaveBeenCalledTimes(1);
    });

    it("flags the hello of a reopened stream as a reconnect", () => {
      renderHook(() => useEventStream(vi.fn()));
      esInstances[0].onopen!();
      esInstances[0].onmessage!(hello("s-1"));
      expect(getLastStreamHello()).toMatchObject({ streamId: "s-1", reconnect: false });
      giveUp();
      vi.advanceTimersByTime(1000);
      esInstances[1].onopen!();
      esInstances[1].onmessage!(hello("s-2"));
      expect(getLastStreamHello()).toMatchObject({ streamId: "s-2", reconnect: true });
    });

    it("stopEventStream cancels a waiting reconnect, and a later login starts cleanly", () => {
      const onReconnect = vi.fn();
      const first = renderHook(() => useEventStream(vi.fn(), onReconnect));
      esInstances[0].onopen!();
      giveUp();
      expect(vi.getTimerCount()).toBe(1);
      // Logout with the consumers still mounted (they unmount afterwards).
      stopEventStream();
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(10 * STREAM_RETRY_INTERVAL_MS);
      // Nor does the tab becoming visible bring it back.
      document.dispatchEvent(new Event("visibilitychange"));
      expect(MockEventSource).toHaveBeenCalledTimes(1);
      first.unmount();

      renderHook(() => useEventStream(vi.fn(), onReconnect));
      expect(MockEventSource).toHaveBeenCalledTimes(2);
      esInstances[1].onopen!();
      expect(onReconnect).not.toHaveBeenCalled();
      // The ladder starts from its first step again.
      giveUp();
      vi.advanceTimersByTime(999);
      expect(MockEventSource).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(1);
      expect(MockEventSource).toHaveBeenCalledTimes(3);
    });

    it("a consumer mounting while a retry waits opens the stream at once and drops the retry", () => {
      renderHook(() => useEventStream(vi.fn()));
      giveUp();
      renderHook(() => useEventStream(vi.fn()));
      expect(MockEventSource).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(10 * STREAM_RETRY_INTERVAL_MS);
      expect(MockEventSource).toHaveBeenCalledTimes(2);
      expect(alive()).toHaveLength(1);
    });

    it("stops listening for visibility once the retry it waited for has run", () => {
      renderHook(() => useEventStream(vi.fn()));
      giveUp();
      vi.advanceTimersByTime(1000);
      expect(MockEventSource).toHaveBeenCalledTimes(2);
      const remove = vi.spyOn(document, "removeEventListener");
      stopEventStream();
      expect(remove).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
      remove.mockRestore();
      // With the stream stopped, a visibility change opens nothing.
      document.dispatchEvent(new Event("visibilitychange"));
      expect(MockEventSource).toHaveBeenCalledTimes(2);
    });

    it("cancels a waiting reconnect when the last consumer unmounts", () => {
      const a = renderHook(() => useEventStream(vi.fn()));
      const b = renderHook(() => useEventStream(vi.fn()));
      giveUp();
      a.unmount();
      vi.advanceTimersByTime(1000);
      // One consumer left: still retried.
      expect(MockEventSource).toHaveBeenCalledTimes(2);
      giveUp();
      b.unmount();
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(10 * STREAM_RETRY_INTERVAL_MS);
      expect(MockEventSource).toHaveBeenCalledTimes(2);
    });

    it("does not schedule a reconnect when nobody is listening", () => {
      const a = renderHook(() => useEventStream(vi.fn()));
      a.unmount();
      giveUp();
      expect(vi.getTimerCount()).toBe(0);
      expect(MockEventSource).toHaveBeenCalledTimes(1);
    });

    it("retries at once when the tab becomes visible with the stream closed", () => {
      renderHook(() => useEventStream(vi.fn()));
      giveUp();
      vi.advanceTimersByTime(1000);
      giveUp();
      vi.advanceTimersByTime(500);
      document.dispatchEvent(new Event("visibilitychange"));
      expect(MockEventSource).toHaveBeenCalledTimes(3);
      expect(vi.getTimerCount()).toBe(0);
      // An open stream is not touched by a later visibility change.
      document.dispatchEvent(new Event("visibilitychange"));
      expect(MockEventSource).toHaveBeenCalledTimes(3);
    });

    it("keeps waiting while the tab is hidden, at the steady interval", () => {
      renderHook(() => useEventStream(vi.fn()));
      setHidden(true);
      giveUp();
      document.dispatchEvent(new Event("visibilitychange"));
      vi.advanceTimersByTime(STREAM_RETRY_INTERVAL_MS - 1);
      expect(MockEventSource).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1);
      expect(MockEventSource).toHaveBeenCalledTimes(2);
    });

    it("keeps failing at no more than one attempt per interval, silently", () => {
      const log = vi.spyOn(console, "error");
      const warn = vi.spyOn(console, "warn");
      renderHook(() => useEventStream(vi.fn()));
      // Ten minutes of 401s once the ladder is spent.
      for (let t = 0; t < 4; t += 1) {
        giveUp();
        vi.advanceTimersByTime(STREAM_RETRY_DELAYS_MS[t]);
      }
      const before = MockEventSource.mock.calls.length;
      for (let t = 0; t < 20; t += 1) {
        giveUp();
        vi.advanceTimersByTime(STREAM_RETRY_INTERVAL_MS);
      }
      expect(MockEventSource.mock.calls.length - before).toBe(20);
      expect(log).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
      log.mockRestore();
      warn.mockRestore();
    });
  });

  describe("streamRetryDelay", () => {
    afterEach(() => vi.mocked(Math.random).mockRestore?.());

    it("spreads each wait by the jitter in both directions", () => {
      expect(STREAM_RETRY_JITTER).toBe(0.25);
      vi.spyOn(Math, "random").mockReturnValue(0);
      expect(streamRetryDelay(0, false)).toBe(750);
      expect(streamRetryDelay(4, false)).toBe(22_500);
      vi.mocked(Math.random).mockReturnValue(1);
      expect(streamRetryDelay(1, false)).toBe(2500);
      vi.mocked(Math.random).mockReturnValue(0.5);
      expect(streamRetryDelay(2, false)).toBe(5000);
      expect(streamRetryDelay(3, false)).toBe(10_000);
      expect(streamRetryDelay(99, false)).toBe(30_000);
    });

    it("never goes below the steady interval for a hidden tab", () => {
      vi.spyOn(Math, "random").mockReturnValue(0.5);
      expect(streamRetryDelay(0, true)).toBe(30_000);
      expect(streamRetryDelay(9, true)).toBe(30_000);
    });
  });
});
