import { useEffect, useRef } from "react";
import { isAuthenticated } from "@/api/client";
import type { StreamHello } from "@/types";

// ---------------------------------------------------------------------------
// Per-tab SSE singleton
// ---------------------------------------------------------------------------
//
// Every consumer of this hook used to open its own EventSource. With two
// always-mounted consumers (AppLayout + NotificationBell) that meant two
// long-lived SSE connections per tab. Over HTTP/1.1 browsers cap ~6
// connections per host and SSE connections never close, so 3 tabs × 2 = 6
// saturated the pool and all further XHR/fetch requests stalled until a tab
// was closed (issue #654).
//
// This module now keeps a single EventSource per tab, shared by every
// consumer, halving the per-tab connection footprint (and the backend
// event_bus subscriber count).

type Listener = (event: Record<string, unknown>) => void;

// `scope=self`: the web app needs only the events addressed to the signed-in
// user (the bell, the badges) plus this stream's own card pings, which the
// server sends whatever the scope. An `admin.events` holder would otherwise be
// sent — and woken for — every event of the instance.
const STREAM_URL = "/api/v1/events/stream?scope=self";
const listeners = new Set<Listener>();
const reconnectListeners = new Set<() => void>();
let es: EventSource | null = null;
//: Whether this tab's stream has ever been open. The first `onopen` is the
//: initial connection; every later one means it dropped and came back.
let hasConnected = false;

//: The newest `event.stream.hello`, kept here because it is the first message
//: of a connection: a consumer that mounts later (a card page opened after the
//: layout started the stream) would otherwise never learn the stream's id. An
//: older backend sends no hello, and this stays `null`.
let lastHello: StreamHello | null = null;
/** Used only when a hello names no lifetime: the server's own default. */
const DEFAULT_WATCH_TTL_SECONDS = 300;
let helloSeq = 0;
let hellosThisStream = 0;

function noteHello(event: Record<string, unknown>): void {
  if (event.event !== "event.stream.hello") return;
  const streamId = event.stream_id;
  if (typeof streamId !== "string" || streamId === "") return;
  const ttl = Number(event.watch_ttl_seconds);
  hellosThisStream += 1;
  helloSeq += 1;
  lastHello = {
    streamId,
    watchTtlSeconds: Number.isFinite(ttl) && ttl > 0 ? ttl : DEFAULT_WATCH_TTL_SECONDS,
    seq: helloSeq,
    reconnect: hellosThisStream > 1,
  };
}

/** The current connection's hello, or `null` (none yet, or an older backend). */
export function getLastStreamHello(): StreamHello | null {
  return lastHello;
}

function dispatch(event: Record<string, unknown>): void {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      // a misbehaving listener must not break the others
    }
  }
}

// ---------------------------------------------------------------------------
// Reconnecting a stream the browser gave up on
// ---------------------------------------------------------------------------
//
// EventSource retries a dropped connection by itself, but only while each
// retry is answered with a 200 `text/event-stream`. Any other answer — the
// edge's 502/503/504 while the backend restarts, a 401 once a session has
// expired — makes the browser set `readyState` to CLOSED and never try again.
// Every upgrade restarts the backend for longer than one retry interval, so
// without this the tab's stream (bell, badges, open cards) stayed dead until
// a reload. When the browser gives up, this module opens a new EventSource
// after a backoff; while the browser is still retrying (CONNECTING) it does
// nothing, so there is never more than one connection per tab.

/** Waits before the first reconnect attempts; then every `STREAM_RETRY_INTERVAL_MS`. */
export const STREAM_RETRY_DELAYS_MS = [1000, 2000, 5000, 10_000] as const;
/** The steady wait once the ladder is spent — and the fastest a hidden tab tries. */
export const STREAM_RETRY_INTERVAL_MS = 30_000;
/** Each wait is spread by up to ±25 % so tabs do not reconnect in step. */
export const STREAM_RETRY_JITTER = 0.25;

/** `EventSource.CLOSED`, spelled out so a stand-in without the static works too. */
const READY_STATE_CLOSED = 2;

let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retryAttempt = 0;

/** The wait before reconnect attempt `attempt` (0-based), jitter included. */
export function streamRetryDelay(attempt: number, hidden: boolean): number {
  const step =
    attempt < STREAM_RETRY_DELAYS_MS.length ? STREAM_RETRY_DELAYS_MS[attempt] : STREAM_RETRY_INTERVAL_MS;
  const base = hidden ? Math.max(step, STREAM_RETRY_INTERVAL_MS) : step;
  return Math.round(base * (1 + (Math.random() * 2 - 1) * STREAM_RETRY_JITTER));
}

/** Drop a waiting reconnect. The visibility listener lives exactly as long as it. */
function clearRetry(): void {
  // A stale id (the timer already fired) is ignored by clearTimeout.
  clearTimeout(retryTimer);
  document.removeEventListener("visibilitychange", onVisibilityChange);
}

/** A closed stream on a tab that becomes visible again is retried at once. */
function onVisibilityChange(): void {
  if (!document.hidden) startStream();
}

/** Called only once the stream is closed, so no other retry is waiting. */
function scheduleRetry(): void {
  // Nobody listening (the last consumer unmounted): stay closed. The next
  // consumer to mount opens a fresh stream.
  if (reconnectListeners.size === 0) return;
  const delay = streamRetryDelay(retryAttempt, document.hidden);
  retryAttempt += 1;
  retryTimer = setTimeout(startStream, delay);
  document.addEventListener("visibilitychange", onVisibilityChange);
}

function startStream(): void {
  if (es) return;
  // Opening now — whoever asked (a consumer mounting, the timer, the tab
  // becoming visible) — supersedes a waiting retry.
  clearRetry();
  // Cookie is sent automatically for same-origin EventSource requests.
  const source = new EventSource(STREAM_URL);
  es = source;
  source.onmessage = (e) => {
    try {
      const event = JSON.parse(e.data) as Record<string, unknown>;
      // Recorded before the fan-out, so a listener reacting to the hello reads
      // it through `getLastStreamHello()` already.
      noteHello(event);
      // A connection that delivers is a healthy one: the next drop starts the
      // backoff from its first step again.
      retryAttempt = 0;
      dispatch(event);
    } catch {
      // ignore parse errors
    }
  };
  source.onopen = () => {
    retryAttempt = 0;
    // SSE has no replay: anything published while the stream was down is gone
    // for good. A reconnect therefore means "you may have missed events" —
    // consumers resync from the API rather than drifting until the next full
    // page load. The common cause is not a network blip but an upgrade: the
    // announcement is written during backend startup, before the app serves,
    // so there is no subscriber to publish to and the bell badge would
    // otherwise sit at its old count until the user reloaded (#1002). A
    // connection this module reopened after the browser gave up counts the
    // same as one the browser restored by itself.
    if (hasConnected) {
      for (const listener of reconnectListeners) {
        try {
          listener();
        } catch {
          // a misbehaving listener must not break the others
        }
      }
    }
    hasConnected = true;
  };
  source.onerror = () => {
    // CONNECTING: the browser is retrying by itself — leave it to it. That
    // includes a response the server ended cleanly (it closes a stream that
    // fell too far behind): the browser reconnects, and `onopen` resyncs. CLOSED:
    // it has given up for good (a non-200 answer), so reopen after a backoff.
    if (es !== source || source.readyState !== READY_STATE_CLOSED) return;
    source.close();
    es = null;
    scheduleRetry();
  };
}

/**
 * Listen to the shared stream from outside React (a module that keeps its own
 * state across components). Returns the unsubscribe. It does not open the
 * stream: the always-mounted layout consumers own that, and a listener added
 * before the stream opens simply hears it from the first message.
 */
export function subscribeEventStream(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Close the shared connection (e.g. on logout). A later login re-arms it on
 * the next mounted consumer. Listeners are owned by mounted hooks and are not
 * touched here.
 */
export function stopEventStream(): void {
  clearRetry();
  retryAttempt = 0;
  if (es) {
    es.close();
    es = null;
  }
  // A later login opens a fresh stream, and that open is an initial
  // connection, not a reconnect — nothing was missed in between.
  hasConnected = false;
  lastHello = null;
  hellosThisStream = 0;
}

/**
 * Subscribe to the shared per-tab event stream.
 *
 * `onReconnect` fires when the stream comes back after a drop — never on the
 * initial connection. Give it to anything whose state is built up from events
 * (an unread count, a badge) so it re-reads the truth from the API instead of
 * silently missing whatever was published while the tab was disconnected.
 */
export function useEventStream(
  onEvent: (event: Record<string, unknown>) => void,
  onReconnect?: () => void,
) {
  const cbRef = useRef(onEvent);
  cbRef.current = onEvent;
  const reconnectRef = useRef(onReconnect);
  reconnectRef.current = onReconnect;

  useEffect(() => {
    if (!isAuthenticated()) return;

    const listener: Listener = (event) => cbRef.current(event);
    listeners.add(listener);
    const onReconnected = () => reconnectRef.current?.();
    reconnectListeners.add(onReconnected);
    startStream();

    return () => {
      listeners.delete(listener);
      reconnectListeners.delete(onReconnected);
      // A closed stream waiting for its next attempt is not retried for nobody.
      if (reconnectListeners.size === 0) clearRetry();
      // An open connection is intentionally left open for the tab's lifetime —
      // the two consumers (AppLayout, NotificationBell) are always mounted,
      // and logout tears it down explicitly via stopEventStream().
    };
  }, []);
}
