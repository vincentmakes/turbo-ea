/**
 * React state around the "Update all" queue (`updateAllRunner.ts`).
 *
 * The run belongs to the page: leaving it stops the queue after the extension
 * in flight, and nothing is written to state from then on.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import type { StoreItem } from "./types";
import { runUpdateQueue, type UpdateState } from "./updateAllRunner";

export const UPDATE_POLL_MS = 2000;

export interface UpdateAllRun {
  status: "idle" | "running" | "done";
  /**
   * The items as they were at the start. The catalogue is re-read when the run
   * ends, and an updated extension is then no longer a pending update.
   */
  items: StoreItem[];
  states: Record<string, UpdateState>;
  /** Stop was pressed; the extension in flight is still finishing. */
  stopping: boolean;
}

export interface UpdateAll extends UpdateAllRun {
  start: (items: readonly StoreItem[]) => void;
  stop: () => void;
  /** Forget a finished run, so the dialog opens on its review again. */
  reset: () => void;
}

const IDLE: UpdateAllRun = { status: "idle", items: [], states: {}, stopping: false };

export function useUpdateAll(onFinished: () => void, pollMs = UPDATE_POLL_MS): UpdateAll {
  const [run, setRun] = useState<UpdateAllRun>(IDLE);
  const runningRef = useRef(false);
  const stopRef = useRef(false);
  const aliveRef = useRef(true);
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      stopRef.current = true;
    };
  }, []);

  const start = useCallback(
    (items: readonly StoreItem[]) => {
      if (runningRef.current || items.length === 0) return;
      runningRef.current = true;
      stopRef.current = false;
      setRun({
        status: "running",
        items: [...items],
        states: Object.fromEntries(items.map((item) => [item.key, { phase: "queued" as const }])),
        stopping: false,
      });
      void runUpdateQueue(items, {
        pollMs,
        shouldStop: () => stopRef.current,
        onProgress: (key, state) => {
          if (!aliveRef.current) return;
          setRun((prev) => ({ ...prev, states: { ...prev.states, [key]: state } }));
        },
      }).then(() => {
        runningRef.current = false;
        if (!aliveRef.current) return;
        setRun((prev) => ({ ...prev, status: "done", stopping: false }));
        onFinishedRef.current();
      });
    },
    [pollMs],
  );

  const stop = useCallback(() => {
    if (!runningRef.current) return;
    stopRef.current = true;
    setRun((prev) => ({ ...prev, stopping: true }));
  }, []);

  const reset = useCallback(() => {
    if (!runningRef.current) setRun(IDLE);
  }, []);

  return { ...run, start, stop, reset };
}
