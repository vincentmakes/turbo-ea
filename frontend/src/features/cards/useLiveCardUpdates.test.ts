/**
 * `useLiveCardUpdates` on its own: the debounce, the holds, the retry ladder,
 * the stop on 404 / 403, the host's writes (`ownWrite`, `supersede`), the
 * section writes (`trackOwnWrite`) and what carries over when the card
 * changes. The page-level wiring is in `CardDetailContent.liveUpdates.test.tsx`.
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => {
  class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  }
  return {
    api: { get: vi.fn() },
    ApiError,
    isAbortError: (e: unknown) => e instanceof Error && e.name === "AbortError",
  };
});
vi.mock("@/hooks/useCardWatch", () => ({ useCardWatch: vi.fn() }));

import { ApiError, api } from "@/api/client";
import { isLiveCardUpdate } from "@/features/cards/gamification/useScoreGain";
import { useCardWatch } from "@/hooks/useCardWatch";
import type { Card, CardWatchReason, LiveCardReread } from "@/types";
import {
  LIVE_DEBOUNCE_MS,
  LIVE_MAX_WAIT_MS,
  LIVE_RETRY_DELAYS_MS,
  OWN_WRITE_GRACE_MS,
  useLiveCardUpdates,
} from "./useLiveCardUpdates";

const get = vi.mocked(api.get);
const watch = vi.mocked(useCardWatch);

const CARD_A = "card-a";
const CARD_B = "card-b";

interface Props {
  cardId: string;
  paused: boolean;
  onCardUpdate: (card: Card, reread: LiveCardReread) => void;
  onReloaded: () => void;
  onOwnOrigin?: (anchor: string) => void;
}

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    cardId: CARD_A,
    paused: false,
    onCardUpdate: vi.fn(),
    onReloaded: vi.fn(),
    onOwnOrigin: vi.fn(),
    ...over,
  };
  const view = renderHook(
    (p: Props) => useLiveCardUpdates(p.cardId, p.onCardUpdate, p.paused, p.onReloaded, p.onOwnOrigin),
    { initialProps: props },
  );
  const rerender = (next: Partial<Props>) => {
    Object.assign(props, next);
    view.rerender({ ...props });
  };
  return { ...view, props, rerender };
}

/** The ping callback the hook handed `useCardWatch` on its latest render. */
const ping = () =>
  act(() => {
    watch.mock.calls.at(-1)![1]();
  });
/** A ping with the reason `useCardWatch` gives it. */
const pingFor = (reason: CardWatchReason) =>
  act(() => {
    watch.mock.calls.at(-1)![1](reason);
  });
const watchedId = () => watch.mock.calls.at(-1)![0];

const tick = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const flushMicrotasks = () => act(async () => {});

const paths = () => get.mock.calls.map((c) => c[0]);

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Each call answers a NEW card object for the requested id. */
function answerFresh() {
  get.mockImplementation(async (path: string) => ({ id: path.split("/").pop(), name: "fresh" }) as never);
}

let hidden = false;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-03-01T10:00:00Z"));
  get.mockReset();
  watch.mockReset();
  answerFresh();
  hidden = false;
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const setHidden = (value: boolean) =>
  act(() => {
    hidden = value;
    document.dispatchEvent(new Event("visibilitychange"));
  });

describe("debounce", () => {
  it("re-reads once, exactly LIVE_DEBOUNCE_MS after the ping, with the abort signal", async () => {
    const { props } = setup();
    expect(watchedId()).toBe(CARD_A);
    await ping();
    await tick(LIVE_DEBOUNCE_MS - 1);
    expect(get).not.toHaveBeenCalled();
    await tick(1);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(`/cards/${CARD_A}`, { signal: expect.any(AbortSignal) });
    const applied = vi.mocked(props.onCardUpdate).mock.calls;
    expect(applied).toHaveLength(1);
    expect(applied[0][0]).toEqual({ id: CARD_A, name: "fresh" });
    expect(isLiveCardUpdate(applied[0][0])).toBe(true);
    expect(props.onReloaded).toHaveBeenCalledTimes(1);
    expect(props.onOwnOrigin).not.toHaveBeenCalled();
    await tick(10_000);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("a second ping restarts the debounce", async () => {
    setup();
    await ping();
    await tick(300);
    await ping();
    await tick(LIVE_DEBOUNCE_MS - 1);
    expect(get).not.toHaveBeenCalled();
    await tick(1);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("a steady stream of pings still re-reads LIVE_MAX_WAIT_MS after the first", async () => {
    setup();
    for (let t = 0; t < LIVE_MAX_WAIT_MS - 1; t += 300) {
      await ping();
      await tick(Math.min(300, LIVE_MAX_WAIT_MS - 1 - t));
    }
    expect(get).not.toHaveBeenCalled();
    await tick(1);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("the latest callbacks are the ones called", async () => {
    const { props, rerender } = setup();
    const first = { onCardUpdate: props.onCardUpdate, onReloaded: props.onReloaded };
    const onCardUpdate = vi.fn();
    const onReloaded = vi.fn();
    rerender({ onCardUpdate, onReloaded });
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    expect(onCardUpdate).toHaveBeenCalledTimes(1);
    expect(onReloaded).toHaveBeenCalledTimes(1);
    expect(first.onCardUpdate).not.toHaveBeenCalled();
    expect(first.onReloaded).not.toHaveBeenCalled();
  });

  it("a flush after an applied re-read reads nothing more", async () => {
    setup();
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    expect(get).toHaveBeenCalledTimes(1);
    await setHidden(false);
    await tick(5_000);
    expect(get).toHaveBeenCalledTimes(1);
  });
});

describe("holds", () => {
  it("defers while paused and reads on the 0 ms timer when the pause clears", async () => {
    const { rerender } = setup({ paused: true });
    await ping();
    await tick(5_000);
    expect(get).not.toHaveBeenCalled();
    rerender({ paused: false });
    expect(get).not.toHaveBeenCalled();
    await tick(0);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("defers while the tab is hidden and reads when it shows again", async () => {
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const { unmount } = setup();
    hidden = true;
    await ping();
    await tick(5_000);
    expect(get).not.toHaveBeenCalled();
    await setHidden(false);
    await tick(0);
    expect(get).toHaveBeenCalledTimes(1);

    const listener = add.mock.calls.find((c) => c[0] === "visibilitychange")![1];
    unmount();
    expect(remove).toHaveBeenCalledWith("visibilitychange", listener);
  });

  it("holds while any section edits and flushes only when the last one stops", async () => {
    const { result } = setup();
    const description = result.current.editingCb("description");
    expect(result.current.editingCb("description")).toBe(description);
    const tags = result.current.editingCb("tags");
    act(() => {
      description(true);
      tags(true);
    });
    await ping();
    await tick(5_000);
    expect(get).not.toHaveBeenCalled();
    act(() => description(false));
    await tick(5_000);
    expect(get).not.toHaveBeenCalled();
    act(() => tags(false));
    expect(get).not.toHaveBeenCalled();
    await tick(0);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("a section reporting 'not editing' while nothing edits does not run a scheduled read early", async () => {
    const { result } = setup();
    const answer = deferred<Card>();
    get.mockImplementationOnce(() => answer.promise as never);
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    expect(get).toHaveBeenCalledTimes(1);
    act(() => result.current.supersede());
    await tick(10);
    act(() => result.current.editingCb("attribute")(false));
    await tick(LIVE_DEBOUNCE_MS - 11);
    expect(get).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("a read landing after editing began is discarded and read again when editing ends", async () => {
    const { result, props } = setup();
    const answer = deferred<Card>();
    get.mockImplementationOnce(() => answer.promise as never);
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    act(() => result.current.editingCb("description")(true));
    answer.resolve({ id: CARD_A, name: "stale" } as unknown as Card);
    await flushMicrotasks();
    expect(props.onCardUpdate).not.toHaveBeenCalled();
    expect(props.onReloaded).not.toHaveBeenCalled();
    act(() => result.current.editingCb("description")(false));
    await tick(0);
    expect(get).toHaveBeenCalledTimes(2);
    expect(props.onCardUpdate).toHaveBeenCalledTimes(1);
    expect(props.onReloaded).toHaveBeenCalledTimes(1);
  });
});

describe("failures", () => {
  it("retries after 1, 2 and 5 s, then waits for the next ping", async () => {
    get.mockRejectedValue(new Error("boom"));
    setup();
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    expect(get).toHaveBeenCalledTimes(1);
    let calls = 1;
    for (const delay of LIVE_RETRY_DELAYS_MS) {
      await tick(delay - 1);
      expect(get).toHaveBeenCalledTimes(calls);
      await tick(1);
      calls += 1;
      expect(get).toHaveBeenCalledTimes(calls);
    }
    await tick(60_000);
    expect(get).toHaveBeenCalledTimes(4);
    // The ladder starts over with the next ping.
    await ping();
    await tick(LIVE_DEBOUNCE_MS + LIVE_RETRY_DELAYS_MS[0]);
    expect(get).toHaveBeenCalledTimes(6);
  });

  it("a read started by a ping cancels the retry that was waiting", async () => {
    get.mockRejectedValueOnce(new Error("boom"));
    setup();
    await ping();
    await tick(LIVE_DEBOUNCE_MS); // fails; retry due in 1000 ms
    await tick(100);
    await ping();
    await tick(LIVE_DEBOUNCE_MS); // succeeds
    expect(get).toHaveBeenCalledTimes(2);
    await tick(10_000);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("a success resets the ladder", async () => {
    get.mockRejectedValueOnce(new Error("boom"));
    setup();
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    await tick(LIVE_RETRY_DELAYS_MS[0]); // the retry succeeds
    expect(get).toHaveBeenCalledTimes(2);
    get.mockRejectedValueOnce(new Error("boom"));
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    expect(get).toHaveBeenCalledTimes(3);
    await tick(LIVE_RETRY_DELAYS_MS[0]);
    expect(get).toHaveBeenCalledTimes(4);
  });

  it.each([404, 403])("a %i stops watching and does nothing else", async (status) => {
    get.mockRejectedValue(new ApiError("gone", status));
    const { result, props } = setup();
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    expect(get).toHaveBeenCalledTimes(1);
    expect(watchedId()).toBeUndefined();
    act(() => result.current.supersede());
    await tick(60_000);
    expect(get).toHaveBeenCalledTimes(1);
    expect(props.onCardUpdate).not.toHaveBeenCalled();
    expect(props.onReloaded).not.toHaveBeenCalled();
  });

  it("a read that fails after unmount is not retried", async () => {
    const answer = deferred<Card>();
    get.mockImplementationOnce(() => answer.promise as never);
    const { unmount } = setup();
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    unmount();
    answer.reject(new Error("boom"));
    await tick(60_000);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("unmount cancels a waiting retry and a waiting debounce", async () => {
    get.mockRejectedValueOnce(new Error("boom"));
    const first = setup();
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    first.unmount();
    await tick(60_000);
    expect(get).toHaveBeenCalledTimes(1);

    const second = setup();
    await ping();
    second.unmount();
    await tick(60_000);
    expect(get).toHaveBeenCalledTimes(1);
  });
});

describe("supersede and ownWrite", () => {
  it("supersede aborts the read in flight, ignores its answer and reads again after the debounce", async () => {
    const { result, props } = setup();
    const answer = deferred<Card>();
    get.mockImplementationOnce(() => answer.promise as never);
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    const signal = get.mock.calls[0][1]!.signal!;
    act(() => result.current.supersede());
    expect(signal.aborted).toBe(true);
    answer.resolve({ id: CARD_A, name: "stale" } as unknown as Card);
    await flushMicrotasks();
    expect(props.onCardUpdate).not.toHaveBeenCalled();
    await tick(300);
    // A second supersede with nothing in flight does not restart the debounce.
    act(() => result.current.supersede());
    await tick(LIVE_DEBOUNCE_MS - 301);
    expect(get).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(get).toHaveBeenCalledTimes(2);
    expect(props.onCardUpdate).toHaveBeenCalledTimes(1);
    expect(vi.mocked(props.onCardUpdate).mock.calls[0][0]).toMatchObject({ name: "fresh" });
  });

  it("supersede does nothing once the read has been applied", async () => {
    const { result } = setup();
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    act(() => result.current.supersede());
    await tick(10_000);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("an ownWrite with nothing pending reads nothing", async () => {
    const { result } = setup();
    let out: string | undefined;
    await act(async () => {
      out = await result.current.ownWrite(async () => "saved");
    });
    expect(out).toBe("saved");
    await tick(10_000);
    expect(get).not.toHaveBeenCalled();
  });

  it("an ownWrite supersedes the read in flight and reads again the debounce after it settles", async () => {
    const { result } = setup();
    const answer = deferred<Card>();
    get.mockImplementationOnce(() => answer.promise as never);
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    const signal = get.mock.calls[0][1]!.signal!;
    const write = deferred<string>();
    let done!: Promise<string>;
    act(() => {
      done = result.current.ownWrite(() => write.promise);
    });
    expect(signal.aborted).toBe(true);
    await tick(100);
    await act(async () => {
      write.resolve("ok");
      await done;
    });
    await tick(LIVE_DEBOUNCE_MS - 1);
    expect(get).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("holds pings while host writes are out, nested ones included, and rethrows a failure", async () => {
    const { result } = setup();
    const outer = deferred<void>();
    const inner = deferred<void>();
    let outerDone!: Promise<void>;
    let innerDone!: Promise<void>;
    act(() => {
      outerDone = result.current.ownWrite(() => outer.promise);
      innerDone = result.current.ownWrite(() => inner.promise);
    });
    await ping();
    await tick(5_000);
    expect(get).not.toHaveBeenCalled();
    await act(async () => {
      inner.reject(new Error("refused"));
      await expect(innerDone).rejects.toThrow("refused");
    });
    await tick(5_000);
    expect(get).not.toHaveBeenCalled();
    await act(async () => {
      outer.resolve();
      await outerDone;
    });
    await tick(LIVE_DEBOUNCE_MS - 1);
    expect(get).not.toHaveBeenCalled();
    await tick(1);
    expect(get).toHaveBeenCalledTimes(1);
  });
});

describe("trackOwnWrite", () => {
  it("a re-read while a section write is out is own: no silent mark, the anchor reported once", async () => {
    const { result, props } = setup();
    const write = deferred<string>();
    let done!: Promise<string>;
    act(() => {
      done = result.current.trackOwnWrite(() => write.promise, "anchor-1");
    });
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    expect(props.onOwnOrigin).toHaveBeenCalledTimes(1);
    expect(props.onOwnOrigin).toHaveBeenCalledWith("anchor-1");
    const applied = vi.mocked(props.onCardUpdate).mock.calls[0][0];
    expect(isLiveCardUpdate(applied)).toBe(false);
    expect(props.onReloaded).toHaveBeenCalledTimes(1);
    await act(async () => {
      write.resolve("written");
      expect(await done).toBe("written");
    });
  });

  it("an own re-read with no origin callback still applies the card", async () => {
    const { result, props } = setup({ onOwnOrigin: undefined });
    act(() => {
      void result.current.trackOwnWrite(() => new Promise(() => {}), "anchor-1");
    });
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    expect(props.onCardUpdate).toHaveBeenCalledTimes(1);
    expect(isLiveCardUpdate(vi.mocked(props.onCardUpdate).mock.calls[0][0])).toBe(false);
    await tick(10_000);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it.each([
    [0, true],
    [1, false],
  ])("a re-read applied grace + %i ms after the write succeeded is own: %s", async (extra, own) => {
    const { result, props } = setup();
    await act(async () => {
      await result.current.trackOwnWrite(async () => undefined, "anchor-1");
    });
    await tick(OWN_WRITE_GRACE_MS + extra - LIVE_DEBOUNCE_MS);
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    const applied = vi.mocked(props.onCardUpdate).mock.calls[0][0];
    expect(isLiveCardUpdate(applied)).toBe(!own);
    expect(props.onOwnOrigin).toHaveBeenCalledTimes(own ? 1 : 0);
  });

  it("a failed write is rethrown and counts for nothing", async () => {
    const { result, props } = setup();
    await act(async () => {
      await expect(
        result.current.trackOwnWrite(() => Promise.reject(new Error("nope")), "anchor-1"),
      ).rejects.toThrow("nope");
    });
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    expect(isLiveCardUpdate(vi.mocked(props.onCardUpdate).mock.calls[0][0])).toBe(true);
    expect(props.onOwnOrigin).not.toHaveBeenCalled();
  });

  it("the anchor is the most recently started write, whatever order they settle in", async () => {
    const { result, props } = setup();
    const a = deferred<void>();
    const b = deferred<void>();
    act(() => {
      void result.current.trackOwnWrite(() => a.promise, "anchor-a");
      void result.current.trackOwnWrite(() => b.promise, "anchor-b");
    });
    await act(async () => {
      b.resolve();
      await b.promise;
    });
    await tick(100);
    await act(async () => {
      a.resolve();
      await a.promise;
    });
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    expect(props.onOwnOrigin).toHaveBeenCalledTimes(1);
    expect(props.onOwnOrigin).toHaveBeenCalledWith("anchor-b");
  });

  it("an own write without an anchor is own but reports no origin", async () => {
    const { result, props } = setup();
    act(() => {
      void result.current.trackOwnWrite(() => new Promise(() => {}), "anchor-a");
      void result.current.trackOwnWrite(() => new Promise(() => {}));
    });
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    expect(props.onOwnOrigin).not.toHaveBeenCalled();
    expect(isLiveCardUpdate(vi.mocked(props.onCardUpdate).mock.calls[0][0])).toBe(false);
  });
});

describe("a different card", () => {
  it("watches and reads the new card, retries included", async () => {
    const { rerender } = setup();
    rerender({ cardId: CARD_B });
    expect(watchedId()).toBe(CARD_B);
    get.mockRejectedValueOnce(new Error("boom"));
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    await tick(LIVE_RETRY_DELAYS_MS[0]);
    expect(paths()).toEqual([`/cards/${CARD_B}`, `/cards/${CARD_B}`]);
  });

  it("drops the debounce of the previous card", async () => {
    const { rerender } = setup();
    await ping();
    await tick(100);
    rerender({ cardId: CARD_B });
    await tick(60_000);
    expect(get).not.toHaveBeenCalled();
  });

  it("drops the read in flight for the previous card", async () => {
    const { result, rerender, props } = setup();
    const answer = deferred<Card>();
    get.mockImplementationOnce(() => answer.promise as never);
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    rerender({ cardId: CARD_B });
    answer.resolve({ id: CARD_A, name: "old card" } as unknown as Card);
    await flushMicrotasks();
    expect(props.onCardUpdate).not.toHaveBeenCalled();
    act(() => result.current.supersede());
    await tick(60_000);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("drops a re-read held for the previous card", async () => {
    const { rerender } = setup({ paused: true });
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    rerender({ cardId: CARD_B });
    rerender({ paused: false });
    await tick(60_000);
    expect(get).not.toHaveBeenCalled();
  });

  it("drops section writes of the previous card, even one still out", async () => {
    const { result, rerender, props } = setup();
    const write = deferred<void>();
    act(() => {
      void result.current.trackOwnWrite(() => write.promise, "anchor-a");
    });
    rerender({ cardId: CARD_B });
    await act(async () => {
      write.resolve();
      await write.promise;
    });
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    expect(props.onOwnOrigin).not.toHaveBeenCalled();
    expect(isLiveCardUpdate(vi.mocked(props.onCardUpdate).mock.calls[0][0])).toBe(true);
  });

  it("a held read flushed by visibility reads the new card", async () => {
    const { rerender } = setup();
    rerender({ cardId: CARD_B });
    hidden = true;
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    await setHidden(false);
    await tick(0);
    expect(paths()).toEqual([`/cards/${CARD_B}`]);
  });

  it("a held read flushed by the end of editing reads the new card", async () => {
    const { result, rerender } = setup();
    rerender({ cardId: CARD_B });
    act(() => result.current.editingCb("tags")(true));
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    act(() => result.current.editingCb("tags")(false));
    await tick(0);
    expect(paths()).toEqual([`/cards/${CARD_B}`]);
  });

  it("a read held by a host write reads the new card once the write settles", async () => {
    const { result, rerender } = setup();
    rerender({ cardId: CARD_B });
    const write = deferred<void>();
    let done!: Promise<void>;
    act(() => {
      done = result.current.ownWrite(() => write.promise);
    });
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    await act(async () => {
      write.resolve();
      await done;
    });
    await tick(LIVE_DEBOUNCE_MS);
    expect(paths()).toEqual([`/cards/${CARD_B}`]);
  });

  it("a superseded read of the new card is read again for the new card", async () => {
    const { result, rerender } = setup();
    rerender({ cardId: CARD_B });
    get.mockImplementationOnce(() => new Promise(() => {}) as never);
    await ping();
    await tick(LIVE_DEBOUNCE_MS);
    act(() => result.current.supersede());
    await tick(LIVE_DEBOUNCE_MS);
    expect(paths()).toEqual([`/cards/${CARD_B}`, `/cards/${CARD_B}`]);
  });
});

describe("what kind of re-read it was", () => {
  /** What the last applied re-read reported. */
  const lastReread = (props: Props) => vi.mocked(props.onCardUpdate).mock.calls.at(-1)![1];

  it("a ping answered promptly with nothing held", async () => {
    const { props } = setup();
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    expect(lastReread(props)).toEqual({ trigger: "ping", held: false, own: false });
  });

  it("a catch-up, even when a ping joins it; the next re-read starts afresh", async () => {
    const { props } = setup();
    await pingFor("catchUp");
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    expect(get).toHaveBeenCalledTimes(1);
    expect(lastReread(props)).toEqual({ trigger: "catchUp", held: false, own: false });
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    expect(lastReread(props)).toEqual({ trigger: "ping", held: false, own: false });
  });

  it("a catch-up or hold still to be carried on one card does not label the next card's read", async () => {
    const { props, rerender } = setup({ paused: true });
    // On card A: the watch caught up and its read waits on the pause.
    await pingFor("catchUp");
    await tick(LIVE_DEBOUNCE_MS);
    expect(get).not.toHaveBeenCalled();
    rerender({ cardId: CARD_B, paused: false });
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    expect(paths()).toEqual([`/cards/${CARD_B}`]);
    expect(lastReread(props)).toEqual({ trigger: "ping", held: false, own: false });
  });

  it("a catch-up arriving while a read is out labels the read after it, not that one", async () => {
    const { props } = setup();
    const first = deferred<Card>();
    get.mockImplementationOnce(() => first.promise as never);
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    expect(get).toHaveBeenCalledTimes(1);
    // The watch lapsed and was re-accepted while that GET was out.
    await pingFor("catchUp");
    await act(async () => first.resolve({ id: CARD_A, name: "early" } as Card));
    // The read already out started before the catch-up: an ordinary ping.
    expect(lastReread(props)).toEqual({ trigger: "ping", held: false, own: false });
    // The read the catch-up scheduled brings the missed writes: it is the
    // catch-up, although a read was applied in between.
    await tick(LIVE_DEBOUNCE_MS);
    expect(get).toHaveBeenCalledTimes(2);
    expect(vi.mocked(props.onCardUpdate)).toHaveBeenCalledTimes(2);
    expect(lastReread(props)).toEqual({ trigger: "catchUp", held: false, own: false });
    // Carried: the next ping is an ordinary one again.
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    expect(lastReread(props)).toEqual({ trigger: "ping", held: false, own: false });
  });

  it("a catch-up raised while a read is out stays off that read after earlier ones were carried", async () => {
    const { props } = setup();
    // An earlier catch-up, carried by its read.
    await pingFor("catchUp");
    await tick(LIVE_DEBOUNCE_MS);
    expect(lastReread(props)).toEqual({ trigger: "catchUp", held: false, own: false });
    // Then a read goes out and the watch catches up again meanwhile.
    const second = deferred<Card>();
    get.mockImplementationOnce(() => second.promise as never);
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    await pingFor("catchUp");
    await act(async () => second.resolve({ id: CARD_A, name: "early" } as Card));
    expect(lastReread(props)).toEqual({ trigger: "ping", held: false, own: false });
    await tick(LIVE_DEBOUNCE_MS);
    expect(lastReread(props)).toEqual({ trigger: "catchUp", held: false, own: false });
  });

  it("a catch-up raised before a read and again while it is out labels both reads", async () => {
    const { props } = setup();
    await pingFor("catchUp");
    const first = deferred<Card>();
    get.mockImplementationOnce(() => first.promise as never);
    await tick(LIVE_DEBOUNCE_MS);
    await pingFor("catchUp");
    await act(async () => first.resolve({ id: CARD_A, name: "early" } as Card));
    expect(lastReread(props)).toEqual({ trigger: "catchUp", held: false, own: false });
    await tick(LIVE_DEBOUNCE_MS);
    expect(vi.mocked(props.onCardUpdate)).toHaveBeenCalledTimes(2);
    expect(lastReread(props)).toEqual({ trigger: "catchUp", held: false, own: false });
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    expect(lastReread(props)).toEqual({ trigger: "ping", held: false, own: false });
  });

  it("a hold raised while a read is out labels the read that runs after it, not that one", async () => {
    const { props, result } = setup();
    const first = deferred<Card>();
    get.mockImplementationOnce(() => first.promise as never);
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    // A section edits; a ping's read is held; editing ends before the GET returns.
    act(() => result.current.editingCb("description")(true));
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    expect(get).toHaveBeenCalledTimes(1);
    act(() => result.current.editingCb("description")(false));
    await act(async () => first.resolve({ id: CARD_A, name: "early" } as Card));
    expect(lastReread(props)).toEqual({ trigger: "ping", held: false, own: false });
    await tick(0);
    expect(get).toHaveBeenCalledTimes(2);
    expect(vi.mocked(props.onCardUpdate)).toHaveBeenCalledTimes(2);
    expect(lastReread(props)).toEqual({ trigger: "ping", held: true, own: false });
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    expect(lastReread(props)).toEqual({ trigger: "ping", held: false, own: false });
  });

  it("held by a pause, by editing, or by a hidden tab; the next prompt one is not", async () => {
    const { props, rerender, result } = setup({ paused: true });
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    rerender({ paused: false });
    await tick(0);
    expect(lastReread(props).held).toBe(true);

    act(() => result.current.editingCb("description")(true));
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    act(() => result.current.editingCb("description")(false));
    await tick(0);
    expect(vi.mocked(props.onCardUpdate)).toHaveBeenCalledTimes(2);
    expect(lastReread(props).held).toBe(true);

    setHidden(true);
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    setHidden(false);
    await tick(0);
    expect(lastReread(props).held).toBe(true);

    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    expect(lastReread(props).held).toBe(false);
  });

  it("held when editing begins while the read is out: the read after it says so", async () => {
    const { props, result } = setup();
    const first = deferred<Card>();
    get.mockImplementationOnce(() => first.promise as never);
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    act(() => result.current.editingCb("description")(true));
    await act(async () => first.resolve({ id: CARD_A, name: "early" } as Card));
    // Not applied over the open form.
    expect(props.onCardUpdate).not.toHaveBeenCalled();
    act(() => result.current.editingCb("description")(false));
    await tick(0);
    expect(get).toHaveBeenCalledTimes(2);
    expect(lastReread(props)).toEqual({ trigger: "ping", held: true, own: false });
  });

  it("dropped in flight by supersede", async () => {
    const { props, result } = setup();
    get.mockImplementationOnce(() => new Promise(() => {}) as never);
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    act(() => result.current.supersede());
    await tick(LIVE_DEBOUNCE_MS);
    expect(lastReread(props).held).toBe(true);
  });

  it("after a series of retries that gave up: it also brings what that one missed", async () => {
    const { props } = setup();
    get.mockRejectedValue(new Error("boom"));
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    for (const delay of LIVE_RETRY_DELAYS_MS) await tick(delay);
    answerFresh();
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    expect(vi.mocked(props.onCardUpdate)).toHaveBeenCalledTimes(1);
    expect(lastReread(props).held).toBe(true);
  });

  it("own after a host write: reported as own but still marked, and no origin", async () => {
    const { props, result } = setup();
    await act(async () => {
      await result.current.ownWrite(async () => "saved");
    });
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    const [applied, reread] = vi.mocked(props.onCardUpdate).mock.calls.at(-1)!;
    expect(reread.own).toBe(true);
    // The score still moves silently: the stored save already played it.
    expect(isLiveCardUpdate(applied)).toBe(true);
    expect(props.onOwnOrigin).not.toHaveBeenCalled();
    // Past the grace window it is somebody else's again.
    await tick(OWN_WRITE_GRACE_MS + 1);
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    expect(lastReread(props).own).toBe(false);
  });

  it("a failed host write counts for nothing", async () => {
    const { props, result } = setup();
    await act(async () => {
      await expect(
        result.current.ownWrite(async () => {
          throw new Error("refused");
        }),
      ).rejects.toThrow("refused");
    });
    expect(result.current.isOwnWriteActive()).toBe(false);
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    expect(lastReread(props).own).toBe(false);
  });

  it("own after a section write, like its score", async () => {
    const { props, result } = setup();
    await act(async () => {
      await result.current.trackOwnWrite(async () => "ok", "card-section-tags");
    });
    await pingFor("ping");
    await tick(LIVE_DEBOUNCE_MS);
    expect(lastReread(props).own).toBe(true);
  });
});

describe("isOwnWriteActive", () => {
  it("is true while a section or host write is out and for the grace window after", async () => {
    const { result } = setup();
    expect(result.current.isOwnWriteActive()).toBe(false);
    const section = deferred<void>();
    let sectionDone!: Promise<void>;
    act(() => {
      sectionDone = result.current.trackOwnWrite(() => section.promise);
    });
    expect(result.current.isOwnWriteActive()).toBe(true);
    await act(async () => {
      section.resolve();
      await sectionDone;
    });
    await tick(OWN_WRITE_GRACE_MS);
    expect(result.current.isOwnWriteActive()).toBe(true);
    await tick(1);
    expect(result.current.isOwnWriteActive()).toBe(false);

    const host = deferred<void>();
    let hostDone!: Promise<void>;
    act(() => {
      hostDone = result.current.ownWrite(() => host.promise);
    });
    expect(result.current.isOwnWriteActive()).toBe(true);
    await act(async () => {
      host.resolve();
      await hostDone;
    });
    await tick(OWN_WRITE_GRACE_MS);
    expect(result.current.isOwnWriteActive()).toBe(true);
    await tick(1);
    expect(result.current.isOwnWriteActive()).toBe(false);
  });

  it("forgets the previous card's writes", async () => {
    const { result, rerender } = setup();
    await act(async () => {
      await result.current.ownWrite(async () => "saved");
    });
    rerender({ cardId: CARD_B });
    expect(result.current.isOwnWriteActive()).toBe(false);
  });
});
