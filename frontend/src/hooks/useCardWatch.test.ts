import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { StrictMode } from "react";
import { act, renderHook } from "@testing-library/react";

vi.mock("@/api/client", async () => {
  const actual = await vi.importActual<typeof import("@/api/client")>("@/api/client");
  return {
    ...actual,
    isAuthenticated: () => true,
    api: { get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  };
});

import { ApiError, api } from "@/api/client";
import { stopEventStream, useEventStream } from "./useEventStream";
import {
  MAX_WATCHED_CARDS,
  RECONNECT_JITTER_MS,
  WATCH_RENEW_AT,
  WATCH_RETRY_DELAYS_MS,
  WATCH_RETRY_INTERVAL_MS,
  resetCardWatch,
  useCardWatch,
} from "./useCardWatch";

// ---------------------------------------------------------------------------
// A fake EventSource: the real `useEventStream` singleton runs on top of it.
// ---------------------------------------------------------------------------

let sources: Array<{
  readyState: number;
  onmessage: ((e: { data: string }) => void) | null;
  onopen: (() => void) | null;
  onerror: (() => void) | null;
}> = [];
vi.stubGlobal(
  "EventSource",
  vi.fn(function FakeEventSource() {
    const inst = { readyState: 0, onmessage: null, onopen: null, onerror: null, close: vi.fn() };
    sources.push(inst);
    return inst;
  }),
);

const put = vi.mocked(api.put);

function send(event: Record<string, unknown>) {
  act(() => {
    // The newest connection: the stream may have been reopened.
    sources[sources.length - 1].onmessage!({ data: JSON.stringify(event) });
  });
}
function hello(streamId: string, ttl = 300) {
  send({ event: "event.stream.hello", stream_id: streamId, watch_ttl_seconds: ttl });
}
function ping(cardId: string) {
  send({ event: "event.stream.card_changed", card_id: cardId, timestamp: "2026-11-28T00:00:00Z" });
}
/** Run the coalescing timer and let the PUT promise settle. */
async function settle(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}
function putCalls(): Array<[string, unknown]> {
  return put.mock.calls.map((c) => [c[0], c[1]]);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  sources = [];
  stopEventStream();
  resetCardWatch();
  put.mockImplementation(async (_path: string, body?: unknown) => ({
    card_ids: (body as { card_ids: string[] }).card_ids,
    expires_in: 300,
  }));
  // The layout keeps the tab's stream open; card watches ride on it.
  renderHook(() => useEventStream(() => {}));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useCardWatch", () => {
  it("registers the watched card on the first hello", async () => {
    renderHook(() => useCardWatch("c1", vi.fn()));
    await settle();
    expect(put).not.toHaveBeenCalled();

    hello("s-1");
    await settle();
    expect(putCalls()).toEqual([["/events/stream/s-1/watch", { card_ids: ["c1"] }]]);
  });

  it("adopts a hello that arrived before the card was opened", async () => {
    // The layout opens the stream at boot; the card page mounts later.
    renderHook(() => useCardWatch(undefined, vi.fn()));
    hello("s-early");
    await settle();
    expect(put).not.toHaveBeenCalled();

    renderHook(() => useCardWatch("c1", vi.fn()));
    await settle();
    expect(putCalls()).toEqual([["/events/stream/s-early/watch", { card_ids: ["c1"] }]]);
  });

  it("does nothing at all against a backend that sends no hello", async () => {
    const onChanged = vi.fn();
    const { unmount } = renderHook(() => useCardWatch("c1", onChanged));
    send({ event: "card.updated", card_id: "c1" });
    ping("c1");
    await settle(60 * 60 * 1000);
    unmount();
    await settle();
    expect(put).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("calls the card's subscribers on a ping, and nobody for another card", async () => {
    const a = vi.fn();
    const b = vi.fn();
    renderHook(() => useCardWatch("c1", a));
    renderHook(() => useCardWatch("c2", b));
    hello("s-1");
    await settle();
    // The first registration's catch-up, one each, and said to be one.
    expect(a).toHaveBeenCalledTimes(1);
    expect(a).toHaveBeenCalledWith("catchUp");
    expect(b).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledWith("catchUp");
    a.mockClear();
    b.mockClear();

    ping("c1");
    expect(a).toHaveBeenCalledTimes(1);
    expect(a).toHaveBeenCalledWith("ping");
    expect(b).not.toHaveBeenCalled();

    ping("c-other");
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).not.toHaveBeenCalled();
  });

  it("shares one registration between two hooks on the same card", async () => {
    const a = vi.fn();
    const b = vi.fn();
    const first = renderHook(() => useCardWatch("c1", a));
    const second = renderHook(() => useCardWatch("c1", b));
    hello("s-1");
    await settle();
    expect(putCalls()).toEqual([["/events/stream/s-1/watch", { card_ids: ["c1"] }]]);
    // One catch-up for the card, which reaches both of its hooks.
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    a.mockClear();
    b.mockClear();

    ping("c1");
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);

    first.unmount();
    await settle();
    // Still watched by the second: no new registration.
    expect(put).toHaveBeenCalledTimes(1);
    ping("c1");
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);

    second.unmount();
    await settle();
    expect(putCalls()[1]).toEqual(["/events/stream/s-1/watch", { card_ids: [] }]);
  });

  it("coalesces a burst of mounts into one registration", async () => {
    hello("s-1");
    renderHook(() => useCardWatch("c1", vi.fn()));
    renderHook(() => useCardWatch("c2", vi.fn()));
    renderHook(() => useCardWatch("c3", vi.fn()));
    await settle();
    expect(putCalls()).toEqual([["/events/stream/s-1/watch", { card_ids: ["c1", "c2", "c3"] }]]);
  });

  it("re-registers a reconnect after a jitter, then catches up once the watch is back", async () => {
    const onChanged = vi.fn();
    renderHook(() => useCardWatch("c1", onChanged));
    hello("s-1");
    await settle();
    // The first registration's catch-up.
    expect(onChanged).toHaveBeenCalledTimes(1);
    onChanged.mockClear();
    expect(RECONNECT_JITTER_MS).toBe(1500);

    let release: (v: unknown) => void = () => {};
    put.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    hello("s-2");
    // Jitter: 0.5 × 1500 ms before the registration goes out.
    await settle(749);
    expect(put).toHaveBeenCalledTimes(1);
    await settle(1);
    expect(putCalls()[1]).toEqual(["/events/stream/s-2/watch", { card_ids: ["c1"] }]);
    // No read while the new watch does not exist yet: it could miss a change
    // committed before the watch.
    await settle(5000);
    expect(onChanged).not.toHaveBeenCalled();
    await act(async () => {
      release({ card_ids: ["c1"], expires_in: 300 });
    });
    // First accepted registration on the new stream: exactly one catch-up.
    expect(onChanged).toHaveBeenCalledTimes(1);
    await settle(60_000);
    expect(onChanged).toHaveBeenCalledTimes(1);
    vi.mocked(Math.random).mockRestore();
  });

  it("re-registers and catches up once after the stream reopened itself", async () => {
    const onChanged = vi.fn();
    renderHook(() => useCardWatch("c1", onChanged));
    hello("s-1");
    await settle();
    expect(onChanged).toHaveBeenCalledTimes(1);
    onChanged.mockClear();

    vi.spyOn(Math, "random").mockReturnValue(0.5);
    // The browser gave up (a 502 while the backend restarted): the stream
    // opens a new connection by itself after its first backoff.
    act(() => {
      sources[0].readyState = 2;
      sources[0].onerror!();
    });
    await settle(1000);
    expect(sources).toHaveLength(2);
    act(() => {
      sources[1].onopen!();
    });
    hello("s-2");
    await settle(RECONNECT_JITTER_MS);
    expect(putCalls()).toEqual([
      ["/events/stream/s-1/watch", { card_ids: ["c1"] }],
      ["/events/stream/s-2/watch", { card_ids: ["c1"] }],
    ]);
    expect(onChanged).toHaveBeenCalledTimes(1);
    await settle(60_000);
    expect(onChanged).toHaveBeenCalledTimes(1);
    vi.mocked(Math.random).mockRestore();
  });

  it("registers a first hello without a jitter", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle();
    expect(put).toHaveBeenCalledTimes(1);
    vi.mocked(Math.random).mockRestore();
  });

  it("refreshes the watch before it expires, while something is watched", async () => {
    const { unmount } = renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1", 100);
    await settle();
    expect(put).toHaveBeenCalledTimes(1);

    // At half of the 100 s lifetime.
    expect(WATCH_RENEW_AT).toBe(0.5);
    await settle(49_999);
    expect(put).toHaveBeenCalledTimes(1);
    await settle(1);
    expect(putCalls()[1]).toEqual(["/events/stream/s-1/watch", { card_ids: ["c1"] }]);
    await settle(50_000);
    expect(put).toHaveBeenCalledTimes(3);

    unmount();
    await settle();
    expect(putCalls()[3]).toEqual(["/events/stream/s-1/watch", { card_ids: [] }]);
    // Nothing watched: no more refreshes.
    await settle(10 * 50_000);
    expect(put).toHaveBeenCalledTimes(4);
  });

  it("drops a stale stream id on 404 and registers again on the next hello", async () => {
    put.mockRejectedValueOnce(new ApiError("Not found", 404, null));
    const onChanged = vi.fn();
    renderHook(() => useCardWatch("c1", onChanged));
    hello("s-1");
    await settle();
    expect(put).toHaveBeenCalledTimes(1);

    // The stale id is gone: a new watcher does not reuse it.
    renderHook(() => useCardWatch("c2", vi.fn()));
    await settle(60 * 60 * 1000);
    expect(put).toHaveBeenCalledTimes(1);

    hello("s-2");
    // A reconnect hello: registered within the jitter window.
    await settle(RECONNECT_JITTER_MS);
    expect(putCalls()[1]).toEqual(["/events/stream/s-2/watch", { card_ids: ["c1", "c2"] }]);
  });

  it("retries a passing failure after 1, 2 and 5 s, then every 30 s", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    put.mockRejectedValue(new ApiError("Boom", 500, null));
    const onChanged = vi.fn();
    renderHook(() => useCardWatch("c1", onChanged));
    hello("s-1", 100);
    await settle();
    expect(put).toHaveBeenCalledTimes(1);
    expect([...WATCH_RETRY_DELAYS_MS]).toEqual([1000, 2000, 5000]);
    expect(WATCH_RETRY_INTERVAL_MS).toBe(30_000);

    await settle(999);
    expect(put).toHaveBeenCalledTimes(1);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(2);
    await settle(1999);
    expect(put).toHaveBeenCalledTimes(2);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(3);
    await settle(4999);
    expect(put).toHaveBeenCalledTimes(3);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(4);
    // The series is spent: the next attempt is 30 s later, not a whole
    // renewal interval later; nothing logged, and no catch-up for a card that
    // was never registered.
    await settle(29_999);
    expect(put).toHaveBeenCalledTimes(4);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(5);
    await settle(30_000);
    expect(put).toHaveBeenCalledTimes(6);
    expect(errorSpy).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();

    // Once the server answers, the card is registered and catches up once.
    put.mockResolvedValue({ card_ids: ["c1"], expires_in: 100 });
    await settle(30_000);
    expect(put).toHaveBeenCalledTimes(7);
    expect(onChanged).toHaveBeenCalledTimes(1);
    // And the steady retry stops: the next send is the renewal at 50 s.
    await settle(49_999);
    expect(put).toHaveBeenCalledTimes(7);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(8);
    errorSpy.mockRestore();
  });

  it("stops the steady retry once nothing is watched", async () => {
    put.mockRejectedValue(new ApiError("Boom", 500, null));
    const { unmount } = renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle(1000 + 2000 + 5000);
    expect(put).toHaveBeenCalledTimes(4);
    unmount();
    await settle(10 * 30_000);
    expect(put).toHaveBeenCalledTimes(4);
  });

  it("renews in time without a catch-up", async () => {
    const onChanged = vi.fn();
    renderHook(() => useCardWatch("c1", onChanged));
    hello("s-1", 300);
    await settle();
    expect(onChanged).toHaveBeenCalledTimes(1);
    onChanged.mockClear();
    await settle(150_000);
    await settle(150_000);
    await settle(150_000);
    expect(put).toHaveBeenCalledTimes(4);
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("catches up once when a renewal is accepted only after failed retries outlast the lifetime", async () => {
    const onChanged = vi.fn();
    renderHook(() => useCardWatch("c1", onChanged));
    hello("s-1", 300);
    await settle();
    onChanged.mockClear();

    // The renewal at 150 s and everything after it fail for a while.
    put.mockRejectedValue(new TypeError("Failed to fetch"));
    await settle(150_000);
    expect(put).toHaveBeenCalledTimes(2);
    // 1 + 2 + 5 s, then 30 s steps: still failing at 150 + 8 + 4 × 30 = 278 s.
    await settle(8000 + 4 * 30_000);
    expect(put).toHaveBeenCalledTimes(2 + 3 + 4);
    expect(onChanged).not.toHaveBeenCalled();

    put.mockImplementation(async (_path: string, body?: unknown) => ({
      card_ids: (body as { card_ids: string[] }).card_ids,
      expires_in: 300,
    }));
    // Accepted at 308 s, more than 300 s after the last accepted one at 0 s:
    // the watch lapsed meanwhile, so the page re-reads once.
    await settle(30_000);
    expect(put).toHaveBeenCalledTimes(10);
    expect(onChanged).toHaveBeenCalledTimes(1);
    // The next renewal is in time again.
    await settle(150_000);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("catches up after a renewal timer a background tab fired late", async () => {
    const onChanged = vi.fn();
    renderHook(() => useCardWatch("c1", onChanged));
    hello("s-1", 300);
    await settle();
    onChanged.mockClear();

    // The tab was throttled (or the laptop slept): the clock moved 250 s on
    // while the renewal timer did not fire...
    vi.setSystemTime(Date.now() + 250_000);
    await settle();
    expect(put).toHaveBeenCalledTimes(1);
    // ...and it fires 150 s "later" by its own count, 400 s after the last
    // accepted registration.
    await settle(150_000);
    expect(put).toHaveBeenCalledTimes(2);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("renews at once when the tab becomes visible with the renewal overdue", async () => {
    const onChanged = vi.fn();
    renderHook(() => useCardWatch("c1", onChanged));
    hello("s-1", 300);
    await settle();
    onChanged.mockClear();
    const visible = () =>
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });

    // Not overdue yet: nothing happens.
    await settle(100_000);
    visible();
    await settle();
    expect(put).toHaveBeenCalledTimes(1);

    // The renewal timer was throttled while hidden; the clock went past half
    // the lifetime and past the lifetime itself.
    vi.setSystemTime(Date.now() + 260_000);
    visible();
    await settle();
    expect(put).toHaveBeenCalledTimes(2);
    expect(putCalls()[1]).toEqual(["/events/stream/s-1/watch", { card_ids: ["c1"] }]);
    // 360 s since the last accepted one: the watch had lapsed.
    expect(onChanged).toHaveBeenCalledTimes(1);
    // The renewal rearmed from now: no double send when the old timer would have run.
    await settle(149_999);
    expect(put).toHaveBeenCalledTimes(2);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(3);
  });

  it("renews early on visibility without a catch-up when the watch has not lapsed", async () => {
    const onChanged = vi.fn();
    renderHook(() => useCardWatch("c1", onChanged));
    hello("s-1", 300);
    await settle();
    onChanged.mockClear();
    vi.setSystemTime(Date.now() + 200_000);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await settle();
    expect(put).toHaveBeenCalledTimes(2);
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("recovers from one failed registration within a second", async () => {
    put.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const onChanged = vi.fn();
    renderHook(() => useCardWatch("c1", onChanged));
    hello("s-1");
    await settle();
    expect(onChanged).not.toHaveBeenCalled();
    await settle(1000);
    expect(putCalls()[1]).toEqual(["/events/stream/s-1/watch", { card_ids: ["c1"] }]);
    // Registered at last: the card catches up once.
    expect(onChanged).toHaveBeenCalledTimes(1);
    ping("c1");
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it("drops a waiting retry once nothing is watched", async () => {
    put.mockRejectedValueOnce(new ApiError("Boom", 503, null));
    const { unmount } = renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle();
    unmount();
    // Nothing was ever registered, so there is nothing to unregister either;
    // and the retry for "c1" never goes out.
    await settle(10_000);
    expect(put).toHaveBeenCalledTimes(1);
  });

  it("catches up once when the server first accepts a card, and only then", async () => {
    let release: (v: unknown) => void = () => {};
    put.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const onChanged = vi.fn();
    renderHook(() => useCardWatch("c1", onChanged));
    hello("s-1", 100);
    await settle();
    // The PUT is out: a change committed before it landed pings nobody, so
    // the page re-reads once the watch exists — not before.
    expect(onChanged).not.toHaveBeenCalled();
    await act(async () => {
      release({ card_ids: ["c1"], expires_in: 100 });
    });
    expect(onChanged).toHaveBeenCalledTimes(1);

    // A second hook on the card and the renewal bring no further catch-up.
    const other = vi.fn();
    renderHook(() => useCardWatch("c1", other));
    await settle(50_000);
    expect(put).toHaveBeenCalledTimes(2);
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
  });

  it("never gives a catch-up for a card the server did not accept", async () => {
    put.mockResolvedValue({ card_ids: [], expires_in: 300 });
    const onChanged = vi.fn();
    renderHook(() => useCardWatch("c-hidden", onChanged));
    hello("s-1");
    await settle();
    expect(put).toHaveBeenCalledTimes(1);
    // Not on renewals either, however late one lands.
    vi.setSystemTime(Date.now() + 400_000);
    await settle(150_000);
    await settle(150_000);
    expect(put).toHaveBeenCalledTimes(3);
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("catches up a card that comes back into the set after being left out", async () => {
    hello("s-1");
    const first = vi.fn();
    renderHook(() => useCardWatch("c1", first));
    await settle();
    expect(first).toHaveBeenCalledTimes(1);
    // Ten newer cards push c1 out of the registered set.
    const later = Array.from({ length: MAX_WATCHED_CARDS }, (_, i) =>
      renderHook(() => useCardWatch(`n${i}`, vi.fn())),
    );
    await settle();
    expect((putCalls()[1][1] as { card_ids: string[] }).card_ids).not.toContain("c1");
    // One closes: c1 is registered again, and catches up on what it missed.
    later[0].unmount();
    await settle();
    expect((putCalls()[2][1] as { card_ids: string[] }).card_ids).toContain("c1");
    expect(first).toHaveBeenCalledTimes(2);
  });

  it("renews once per tab, at half the lifetime the hello announced", async () => {
    renderHook(() => useCardWatch("c1", vi.fn()));
    renderHook(() => useCardWatch("c2", vi.fn()));
    renderHook(() => useCardWatch("c3", vi.fn()));
    hello("s-1", 300);
    await settle();
    expect(put).toHaveBeenCalledTimes(1);
    await settle(150_000 - 1);
    expect(put).toHaveBeenCalledTimes(1);
    await settle(1);
    expect(putCalls()[1]).toEqual(["/events/stream/s-1/watch", { card_ids: ["c1", "c2", "c3"] }]);
  });

  it(`watches the ${MAX_WATCHED_CARDS} most recently opened cards`, async () => {
    hello("s-1");
    for (let i = 1; i <= 12; i += 1) renderHook(() => useCardWatch(`c${i}`, vi.fn()));
    await settle();
    const ids = (putCalls()[0][1] as { card_ids: string[] }).card_ids;
    expect(ids).toHaveLength(MAX_WATCHED_CARDS);
    expect(ids[0]).toBe("c3");
    expect(ids[MAX_WATCHED_CARDS - 1]).toBe("c12");
  });

  it("follows a change of card id", async () => {
    hello("s-1");
    const onChanged = vi.fn();
    const { rerender } = renderHook(({ id }) => useCardWatch(id, onChanged), {
      initialProps: { id: "c1" as string | undefined },
    });
    await settle();
    rerender({ id: "c2" });
    await settle();
    expect(putCalls()[1]).toEqual(["/events/stream/s-1/watch", { card_ids: ["c2"] }]);
    // Each card's own catch-up on its first registration.
    expect(onChanged).toHaveBeenCalledTimes(2);
    onChanged.mockClear();
    ping("c1");
    expect(onChanged).not.toHaveBeenCalled();
    ping("c2");
    expect(onChanged).toHaveBeenCalledTimes(1);

    rerender({ id: undefined });
    await settle();
    expect(putCalls()[2]).toEqual(["/events/stream/s-1/watch", { card_ids: [] }]);
  });

  it("survives a StrictMode double mount with one registration and one call", async () => {
    const onChanged = vi.fn();
    hello("s-1");
    renderHook(() => useCardWatch("c1", onChanged), { wrapper: StrictMode });
    await settle();
    expect(putCalls()).toEqual([["/events/stream/s-1/watch", { card_ids: ["c1"] }]]);
    // One catch-up, not one per mount.
    expect(onChanged).toHaveBeenCalledTimes(1);
    ping("c1");
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it("holds one stream listener, however often cards open and close", async () => {
    hello("s-1");
    const first = renderHook(() => useCardWatch("c1", vi.fn()));
    first.unmount();
    renderHook(() => useCardWatch("c2", vi.fn()));
    const onChanged = vi.fn();
    renderHook(() => useCardWatch("c1", onChanged));
    ping("c1");
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("calls the newest callback", async () => {
    hello("s-1");
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ cb }) => useCardWatch("c1", cb), {
      initialProps: { cb: first },
    });
    rerender({ cb: second });
    ping("c1");
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("leaves the stream's other consumers untouched by its two message types", async () => {
    const other = vi.fn();
    renderHook(() => useEventStream(other));
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    ping("c1");
    // Delivered as plain events; the bell and the badges match on their own
    // event names and ignore these.
    expect(other.mock.calls.map((c) => (c[0] as { event: string }).event)).toEqual([
      "event.stream.hello",
      "event.stream.card_changed",
    ]);
  });
});

// ---------------------------------------------------------------------------
// Exact timings, ordering and state hand-offs — each test names what it pins.
// ---------------------------------------------------------------------------

/** Make the next PUT wait until the test settles it. */
function holdPut() {
  let resolveFn: (v: unknown) => void = () => {};
  let rejectFn: (e: unknown) => void = () => {};
  put.mockImplementationOnce(
    () =>
      new Promise((resolve, reject) => {
        resolveFn = resolve;
        rejectFn = reject;
      }),
  );
  return {
    resolve: (v: unknown) =>
      act(async () => {
        resolveFn(v);
      }),
    reject: (e: unknown) =>
      act(async () => {
        rejectFn(e);
      }),
  };
}
function visible() {
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}
function bodyIds(i: number): string[] {
  return (putCalls()[i][1] as { card_ids: string[] }).card_ids;
}
const boom = () => new ApiError("Boom", 500, null);

describe("useCardWatch — one registration at a time", () => {
  it("sends exactly one follow-up with the newest set once the request in flight lands", async () => {
    const held = holdPut();
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle();
    expect(put).toHaveBeenCalledTimes(1);
    renderHook(() => useCardWatch("c2", vi.fn()));
    await settle();
    renderHook(() => useCardWatch("c3", vi.fn()));
    await settle(5000);
    // Nothing goes out while the first request is unanswered.
    expect(put).toHaveBeenCalledTimes(1);

    await held.resolve({ card_ids: ["c1"] });
    await settle();
    expect(putCalls()).toEqual([
      ["/events/stream/s-1/watch", { card_ids: ["c1"] }],
      ["/events/stream/s-1/watch", { card_ids: ["c1", "c2", "c3"] }],
    ]);
    await settle(10_000);
    expect(put).toHaveBeenCalledTimes(2);
  });

  it("puts a failed follow-up on the retry ladder, not straight back on the wire", async () => {
    const held = holdPut();
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle();
    renderHook(() => useCardWatch("c2", vi.fn()));
    await settle();
    put.mockRejectedValueOnce(boom());
    await held.resolve({ card_ids: ["c1"] });
    await settle();
    expect(put).toHaveBeenCalledTimes(2);
    await settle(999);
    expect(put).toHaveBeenCalledTimes(2);
    await settle(1);
    expect(putCalls()[2]).toEqual(["/events/stream/s-1/watch", { card_ids: ["c1", "c2"] }]);
  });

  it("does not re-send a set the server already has", async () => {
    hello("s-1");
    const hooks = Array.from({ length: MAX_WATCHED_CARDS + 1 }, (_, i) =>
      renderHook(() => useCardWatch(`c${i + 1}`, vi.fn())),
    );
    await settle();
    expect(bodyIds(0)).toEqual(Array.from({ length: 10 }, (_, i) => `c${i + 2}`));
    // c1 was never in the set: closing it changes nothing on the server.
    hooks[0].unmount();
    await settle(10_000);
    expect(put).toHaveBeenCalledTimes(1);
  });

  it("tells sets apart that only differ in where one id ends and the next begins", async () => {
    hello("s-1");
    const ab = renderHook(() => useCardWatch("ab", vi.fn()));
    const c = renderHook(() => useCardWatch("c", vi.fn()));
    await settle();
    expect(bodyIds(0)).toEqual(["ab", "c"]);
    ab.unmount();
    c.unmount();
    renderHook(() => useCardWatch("a", vi.fn()));
    renderHook(() => useCardWatch("bc", vi.fn()));
    await settle();
    expect(putCalls()).toEqual([
      ["/events/stream/s-1/watch", { card_ids: ["ab", "c"] }],
      ["/events/stream/s-1/watch", { card_ids: ["a", "bc"] }],
    ]);
  });

  it("takes the request's own ids when the answer has no body or no id list", async () => {
    put.mockResolvedValueOnce(undefined);
    const a = vi.fn();
    renderHook(() => useCardWatch("c1", a));
    hello("s-1");
    await settle();
    expect(a).toHaveBeenCalledTimes(1);
    put.mockResolvedValueOnce({ expires_in: 300 });
    const b = vi.fn();
    renderHook(() => useCardWatch("c2", b));
    await settle();
    expect(b).toHaveBeenCalledTimes(1);
    // Both counted as accepted: no retry follows.
    await settle(10_000);
    expect(put).toHaveBeenCalledTimes(2);
  });
});

describe("useCardWatch — retries", () => {
  it("a send while a retry waits replaces it, and a new set starts the ladder over", async () => {
    put.mockRejectedValue(boom());
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle();
    expect(put).toHaveBeenCalledTimes(1);
    await settle(500);
    renderHook(() => useCardWatch("c2", vi.fn()));
    await settle();
    expect(putCalls()[1]).toEqual(["/events/stream/s-1/watch", { card_ids: ["c1", "c2"] }]);
    // The retry that was due at 1000 ms is gone; the new set waits 1 s again.
    await settle(999);
    expect(put).toHaveBeenCalledTimes(2);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(3);
    expect(putCalls()[2]).toEqual(["/events/stream/s-1/watch", { card_ids: ["c1", "c2"] }]);
    // ...and then 2 s.
    await settle(1999);
    expect(put).toHaveBeenCalledTimes(3);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(4);
  });

  it("a send that fails replaces the waiting renewal", async () => {
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1", 300);
    await settle();
    put.mockRejectedValue(boom());
    await settle(10_000);
    renderHook(() => useCardWatch("c2", vi.fn()));
    await settle();
    expect(put).toHaveBeenCalledTimes(2);
    // Retries at 11, 13, 18, 48, 78, 108 and 138 s; nothing extra at 150 s.
    await settle(150_000);
    expect(put).toHaveBeenCalledTimes(9);
    await settle(7999);
    expect(put).toHaveBeenCalledTimes(9);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(10);
  });

  it("starts the ladder over after a success", async () => {
    put.mockRejectedValueOnce(boom());
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1", 100);
    await settle();
    await settle(1000);
    expect(put).toHaveBeenCalledTimes(2);
    put.mockRejectedValue(boom());
    // The renewal at 50 s after the success fails...
    await settle(50_000);
    expect(put).toHaveBeenCalledTimes(3);
    // ...and is retried after the FIRST step again.
    await settle(999);
    expect(put).toHaveBeenCalledTimes(3);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(4);
  });

  it("retries a failed unregistration 1, 2 and 5 s later, then gives up", async () => {
    const { unmount } = renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle();
    put.mockRejectedValue(boom());
    unmount();
    await settle();
    expect(putCalls()[1]).toEqual(["/events/stream/s-1/watch", { card_ids: [] }]);
    await settle(999);
    expect(put).toHaveBeenCalledTimes(2);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(3);
    await settle(1999);
    expect(put).toHaveBeenCalledTimes(3);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(4);
    await settle(4999);
    expect(put).toHaveBeenCalledTimes(4);
    await settle(1);
    expect(putCalls()[4]).toEqual(["/events/stream/s-1/watch", { card_ids: [] }]);
    await settle(10 * WATCH_RETRY_INTERVAL_MS);
    expect(put).toHaveBeenCalledTimes(5);
  });

  it("forgets the failed attempts of a card closed with its retry waiting", async () => {
    put.mockRejectedValue(boom());
    const first = renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle();
    await settle(1000);
    expect(put).toHaveBeenCalledTimes(2);
    first.unmount();
    await settle(60_000);
    expect(put).toHaveBeenCalledTimes(2);
    // Reopened: its ladder starts at the first step, not the third.
    renderHook(() => useCardWatch("c1", vi.fn()));
    await settle();
    expect(put).toHaveBeenCalledTimes(3);
    await settle(999);
    expect(put).toHaveBeenCalledTimes(3);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(4);
  });
});

describe("useCardWatch — renewal", () => {
  it.each([
    [7, 3500],
    [60, 30_000],
    [1000, 500_000],
  ])("renews a %i s watch after %i ms", async (ttl, at) => {
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1", ttl);
    await settle();
    await settle(at - 1);
    expect(put).toHaveBeenCalledTimes(1);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(2);
    await settle(at);
    expect(put).toHaveBeenCalledTimes(3);
  });

  it("falls back to a five-minute lifetime when the hello names none", async () => {
    renderHook(() => useCardWatch("c1", vi.fn()));
    send({ event: "event.stream.hello", stream_id: "s-1" });
    await settle();
    await settle(149_999);
    expect(put).toHaveBeenCalledTimes(1);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(2);
  });

  it("drops a waiting renewal when the last card closes, even with nothing left to send", async () => {
    const c1 = renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1", 300);
    await settle();
    // c1 closes; c2 opens while the unregistration is out.
    const held = holdPut();
    c1.unmount();
    await settle();
    expect(putCalls()[1]).toEqual(["/events/stream/s-1/watch", { card_ids: [] }]);
    const c2 = renderHook(() => useCardWatch("c2", vi.fn()));
    await settle();
    // The empty set lands while c2 is open, which arms a renewal; c2 closes
    // before its follow-up runs, so the server already has the right set.
    await held.resolve({ card_ids: [] });
    c2.unmount();
    await settle();
    await settle(2 * 300_000);
    expect(put).toHaveBeenCalledTimes(2);
  });
});


describe("useCardWatch — streams and hellos", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("registers a reconnect at once when Math.random() is 0", async () => {
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle();
    vi.spyOn(Math, "random").mockReturnValue(0);
    hello("s-2");
    await settle();
    expect(putCalls()[1]).toEqual(["/events/stream/s-2/watch", { card_ids: ["c1"] }]);
  });

  it("waits just under 1.5 s when Math.random() is nearly 1", async () => {
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle();
    vi.spyOn(Math, "random").mockReturnValue(0.999);
    hello("s-2");
    // 0.999 × 1500 = 1498.5 ms.
    await settle(1497);
    expect(put).toHaveBeenCalledTimes(1);
    await settle(2);
    expect(putCalls()[1]).toEqual(["/events/stream/s-2/watch", { card_ids: ["c1"] }]);
  });

  it("a reconnect hello replaces a registration that was about to go out", async () => {
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    // c2 opens and, in the same tick, the stream comes back.
    renderHook(() => useCardWatch("c2", vi.fn()));
    hello("s-2");
    await settle(749);
    expect(put).toHaveBeenCalledTimes(1);
    await settle(1);
    expect(putCalls()).toEqual([
      ["/events/stream/s-1/watch", { card_ids: ["c1"] }],
      ["/events/stream/s-2/watch", { card_ids: ["c1", "c2"] }],
    ]);
  });

  it("does not jitter a reconnect hello that a card read from the cache on mount", async () => {
    const first = renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle();
    first.unmount();
    await settle();
    // Nothing watched: the reconnect hello is only cached...
    hello("s-2");
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    // ...and adopted when the next card opens, at once.
    renderHook(() => useCardWatch("c2", vi.fn()));
    await settle();
    expect(putCalls()[2]).toEqual(["/events/stream/s-2/watch", { card_ids: ["c2"] }]);
  });

  it("re-registers a repeated hello of the same stream without a catch-up", async () => {
    const onChanged = vi.fn();
    renderHook(() => useCardWatch("c1", onChanged));
    hello("s-1");
    await settle();
    expect(onChanged).toHaveBeenCalledTimes(1);
    vi.spyOn(Math, "random").mockReturnValue(0);
    hello("s-1");
    await settle();
    expect(putCalls()).toEqual([
      ["/events/stream/s-1/watch", { card_ids: ["c1"] }],
      ["/events/stream/s-1/watch", { card_ids: ["c1"] }],
    ]);
    // The watch never lapsed on that connection.
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("a new hello drops a waiting retry", async () => {
    put.mockRejectedValueOnce(boom());
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle();
    await settle(100);
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    hello("s-2");
    // The retry was due 900 ms later; only the jittered registration goes.
    await settle(1484);
    expect(put).toHaveBeenCalledTimes(1);
    await settle(1);
    expect(putCalls()[1]).toEqual(["/events/stream/s-2/watch", { card_ids: ["c1"] }]);
  });

  it("a new hello drops a waiting renewal", async () => {
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1", 300);
    await settle();
    await settle(149_900);
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    hello("s-2");
    // The renewal was due 100 ms later.
    await settle(1484);
    expect(put).toHaveBeenCalledTimes(1);
    await settle(1);
    expect(putCalls()[1]).toEqual(["/events/stream/s-2/watch", { card_ids: ["c1"] }]);
  });

  it("ignores the answer to a registration of a stream that has been replaced", async () => {
    const onChanged = vi.fn();
    const held = holdPut();
    renderHook(() => useCardWatch("c1", onChanged));
    hello("s-1");
    await settle();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    hello("s-2");
    await held.resolve({ card_ids: ["c1"] });
    // Accepted on the OLD connection: no catch-up, no renewal for it.
    expect(onChanged).not.toHaveBeenCalled();
    await settle(750);
    expect(putCalls()[1]).toEqual(["/events/stream/s-2/watch", { card_ids: ["c1"] }]);
    expect(onChanged).toHaveBeenCalledTimes(1);
    await settle(149_999);
    expect(put).toHaveBeenCalledTimes(2);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(3);
  });

  it("ignores a 404 for a stream that has been replaced", async () => {
    const held = holdPut();
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    hello("s-2");
    await held.reject(new ApiError("Not found", 404, null));
    await settle(750);
    expect(putCalls()[1]).toEqual(["/events/stream/s-2/watch", { card_ids: ["c1"] }]);
  });

  it("sends nothing after a 404, whatever opens or closes, until the next hello", async () => {
    put.mockRejectedValueOnce(new ApiError("Not found", 404, null));
    renderHook(() => useCardWatch("c1", vi.fn()));
    const c2 = renderHook(() => useCardWatch("c2", vi.fn()));
    hello("s-1");
    await settle();
    c2.unmount();
    vi.setSystemTime(Date.now() + 400_000);
    visible();
    await settle(60 * 60 * 1000);
    expect(put).toHaveBeenCalledTimes(1);
    vi.spyOn(Math, "random").mockReturnValue(0);
    hello("s-2");
    await settle();
    expect(putCalls()).toEqual([
      ["/events/stream/s-1/watch", { card_ids: ["c1", "c2"] }],
      ["/events/stream/s-2/watch", { card_ids: ["c1"] }],
    ]);
  });
});

describe("useCardWatch — catch-ups and pings", () => {
  it("counts a watch as lapsed only once MORE than its lifetime has passed", async () => {
    const onChanged = vi.fn();
    renderHook(() => useCardWatch("c1", onChanged));
    hello("s-1", 300);
    await settle();
    onChanged.mockClear();
    const t0 = Date.now();
    // Accepted exactly 300 s after the last one: still in time.
    vi.setSystemTime(t0 + 300_000);
    visible();
    await settle();
    expect(put).toHaveBeenCalledTimes(2);
    expect(onChanged).not.toHaveBeenCalled();
    // 300 s + 1 ms after that one: lapsed.
    vi.setSystemTime(t0 + 600_001);
    visible();
    await settle();
    expect(put).toHaveBeenCalledTimes(3);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("does not record an id the server lists but the tab does not watch", async () => {
    put.mockResolvedValueOnce({ card_ids: ["c1", "c9"] });
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle();
    const later = vi.fn();
    renderHook(() => useCardWatch("c9", later));
    await settle();
    expect(putCalls()[1]).toEqual(["/events/stream/s-1/watch", { card_ids: ["c1", "c9"] }]);
    // Its first registration by this tab: it catches up.
    expect(later).toHaveBeenCalledTimes(1);
  });

  it("catches up a card closed and reopened before the server heard it was closed", async () => {
    const a = vi.fn();
    const first = renderHook(() => useCardWatch("c1", a));
    renderHook(() => useCardWatch("c2", vi.fn()));
    hello("s-1");
    await settle();
    expect(a).toHaveBeenCalledTimes(1);
    put.mockRejectedValueOnce(boom());
    first.unmount();
    await settle();
    expect(putCalls()[1]).toEqual(["/events/stream/s-1/watch", { card_ids: ["c2"] }]);
    const again = vi.fn();
    renderHook(() => useCardWatch("c1", again));
    await settle();
    expect(putCalls()[2]).toEqual(["/events/stream/s-1/watch", { card_ids: ["c2", "c1"] }]);
    expect(again).toHaveBeenCalledTimes(1);
  });

  it("calls catch-ups in the order the server accepted the ids", async () => {
    put.mockResolvedValueOnce({ card_ids: ["c2", "c1"] });
    const order: string[] = [];
    renderHook(() => useCardWatch("c1", () => order.push("c1")));
    renderHook(() => useCardWatch("c2", () => order.push("c2")));
    hello("s-1");
    await settle();
    expect(order).toEqual(["c2", "c1"]);
  });

  it("keeps calling the other subscribers when one throws", async () => {
    hello("s-1");
    const ok = vi.fn();
    renderHook(() =>
      useCardWatch("c1", () => {
        throw new Error("subscriber failed");
      }),
    );
    renderHook(() => useCardWatch("c1", ok));
    await settle();
    expect(ok).toHaveBeenCalledTimes(1);
    ping("c1");
    expect(ok).toHaveBeenCalledTimes(2);
  });

  it("reacts to change pings only, and only to a string card id", async () => {
    const onChanged = vi.fn();
    renderHook(() => useCardWatch("c1", onChanged));
    hello("s-1");
    await settle();
    onChanged.mockClear();
    send({ event: "card.updated", card_id: "c1" });
    send({ event: "event.stream.card_changed" });
    send({ event: "event.stream.card_changed", card_id: ["c1"] });
    expect(onChanged).not.toHaveBeenCalled();
    ping("c1");
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("delivers pings to a card while another card closes", async () => {
    const a = vi.fn();
    const b = vi.fn();
    const first = renderHook(() => useCardWatch("c1", a));
    renderHook(() => useCardWatch("c2", b));
    hello("s-1");
    await settle();
    b.mockClear();
    first.unmount();
    await settle();
    expect(putCalls()[1]).toEqual(["/events/stream/s-1/watch", { card_ids: ["c2"] }]);
    ping("c2");
    expect(b).toHaveBeenCalledTimes(1);
    // c2 kept its renewal.
    await settle(150_000);
    expect(putCalls()[2]).toEqual(["/events/stream/s-1/watch", { card_ids: ["c2"] }]);
  });
});

describe("useCardWatch — visibility", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renews only once MORE than half the lifetime has passed", async () => {
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1", 300);
    await settle();
    const t0 = Date.now();
    vi.setSystemTime(t0 + 150_000);
    visible();
    await settle();
    expect(put).toHaveBeenCalledTimes(1);
    vi.setSystemTime(t0 + 150_001);
    visible();
    await settle();
    expect(put).toHaveBeenCalledTimes(2);
  });

  it("does nothing while the tab is still hidden", async () => {
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1", 300);
    await settle();
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    vi.setSystemTime(Date.now() + 200_000);
    visible();
    await settle();
    expect(put).toHaveBeenCalledTimes(1);
  });

  it("leaves a request in flight alone", async () => {
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1", 300);
    await settle();
    const held = holdPut();
    renderHook(() => useCardWatch("c2", vi.fn()));
    await settle();
    expect(put).toHaveBeenCalledTimes(2);
    vi.setSystemTime(Date.now() + 200_000);
    visible();
    await held.reject(boom());
    await settle();
    // The failed send waits for its retry; the visibility check added none.
    expect(put).toHaveBeenCalledTimes(2);
    await settle(999);
    expect(put).toHaveBeenCalledTimes(2);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(3);
  });

  it("sends a failed first registration at once instead of waiting for its retry", async () => {
    put.mockRejectedValueOnce(boom());
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle();
    await settle(500);
    visible();
    await settle();
    expect(putCalls()[1]).toEqual(["/events/stream/s-1/watch", { card_ids: ["c1"] }]);
    // That replaced the retry: nothing more until the renewal.
    await settle(149_999);
    expect(put).toHaveBeenCalledTimes(2);
    await settle(1);
    expect(put).toHaveBeenCalledTimes(3);
  });

  it("does not jump the reconnect jitter", async () => {
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle();
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    hello("s-2");
    await settle(10);
    visible();
    await settle(1474);
    expect(put).toHaveBeenCalledTimes(1);
    await settle(1);
    expect(putCalls()[1]).toEqual(["/events/stream/s-2/watch", { card_ids: ["c1"] }]);
  });

  it("listens while anything is watched, and not after", async () => {
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const ofVisibility = (spy: typeof add) =>
      spy.mock.calls.filter((c) => c[0] === "visibilitychange").map((c) => c[1]);
    const a = renderHook(() => useCardWatch("c1", vi.fn()));
    const b = renderHook(() => useCardWatch("c2", vi.fn()));
    hello("s-1");
    await settle();
    expect(ofVisibility(add)).toHaveLength(1);
    a.unmount();
    await settle();
    expect(ofVisibility(remove)).toHaveLength(0);
    b.unmount();
    await settle();
    expect(ofVisibility(remove)).toEqual(ofVisibility(add));
    // Nothing watched: a long-hidden tab coming back sends nothing.
    vi.setSystemTime(Date.now() + 400_000);
    visible();
    await settle();
    expect(putCalls()[2]).toEqual(["/events/stream/s-1/watch", { card_ids: [] }]);
    expect(put).toHaveBeenCalledTimes(3);
  });
});

describe("resetCardWatch", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("forgets every card, timer and listener", async () => {
    const base = vi.getTimerCount();
    const remove = vi.spyOn(document, "removeEventListener");
    const onChanged = vi.fn();
    const old = renderHook(() => useCardWatch("c1", onChanged));
    hello("s-1");
    await settle();
    // A renewal is armed and a registration is about to go out.
    renderHook(() => useCardWatch("c2", vi.fn()));
    expect(vi.getTimerCount()).toBe(base + 2);
    resetCardWatch();
    expect(vi.getTimerCount()).toBe(base);
    expect(remove.mock.calls.filter((c) => c[0] === "visibilitychange")).toHaveLength(1);
    // The stream listener went too.
    onChanged.mockClear();
    ping("c1");
    expect(onChanged).not.toHaveBeenCalled();
    // A hook mounted before the reset can still unmount.
    expect(() => old.unmount()).not.toThrow();
    await settle(60 * 60 * 1000);
    expect(put).toHaveBeenCalledTimes(1);

    // The stream listener is gone: this reconnect hello is only cached, and
    // the next card adopts it at once, with no jitter.
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    hello("s-2");
    renderHook(() => useCardWatch("c3", vi.fn()));
    await settle();
    expect(putCalls()[1]).toEqual(["/events/stream/s-2/watch", { card_ids: ["c3"] }]);
  });

  it("drops a waiting retry", async () => {
    const base = vi.getTimerCount();
    put.mockRejectedValueOnce(boom());
    renderHook(() => useCardWatch("c1", vi.fn()));
    hello("s-1");
    await settle();
    expect(vi.getTimerCount()).toBe(base + 1);
    resetCardWatch();
    expect(vi.getTimerCount()).toBe(base);
  });
});
