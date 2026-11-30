/**
 * useDiagramNotation — module-level singleton caching the admin's default
 * notation for NEW diagrams (`"standard"` or `"archimate"`, Admin → Settings →
 * General). Only the create-diagram dialog stamps it onto a diagram; an
 * existing diagram reads its own `data.notation`, never this value.
 *
 * Primed by `primeBootstrap()` (`diagram_notation`); the GET below is the
 * fallback. Same inflight-promise pattern as `useGamificationEnabled`.
 */
import { useEffect, useState } from "react";
import { api } from "@/api/client";
import type { DiagramNotation } from "@/types";

export const DEFAULT_DIAGRAM_NOTATION: DiagramNotation = "standard";

/** `value` when it is a notation this release knows, else the default. */
export function toDiagramNotation(value: unknown): DiagramNotation {
  return value === "archimate" || value === "standard" ? value : DEFAULT_DIAGRAM_NOTATION;
}

let _cached: DiagramNotation | null = null;
let _inflight: Promise<void> | null = null;
let _listeners: Array<(v: DiagramNotation) => void> = [];

function _notify(v: DiagramNotation) {
  _cached = v;
  _listeners.forEach((fn) => fn(v));
}

/**
 * Prime or update the cache from outside the hook (`/settings/bootstrap` on
 * boot, the admin select after a save) so every mounted consumer follows.
 */
export function invalidateDiagramNotation(v: DiagramNotation) {
  _notify(toDiagramNotation(v));
}

function _fetch(): Promise<void> {
  if (_inflight) return _inflight;
  _inflight = (async () => {
    try {
      const res = await api.get<{ notation: string }>("/settings/diagram-notation");
      _notify(toDiagramNotation(res?.notation));
    } catch {
      // The house style is the safe default when the read fails.
      if (_cached === null) _notify(DEFAULT_DIAGRAM_NOTATION);
    }
  })().finally(() => {
    _inflight = null;
  });
  return _inflight;
}

/** The admin's default notation for new diagrams. */
export function useDiagramNotation(): DiagramNotation {
  const [notation, setNotation] = useState<DiagramNotation>(
    _cached ?? DEFAULT_DIAGRAM_NOTATION,
  );

  useEffect(() => {
    const listener = (v: DiagramNotation) => setNotation(v);
    _listeners.push(listener);
    if (_cached === null) {
      _fetch();
    } else {
      setNotation(_cached);
    }
    return () => {
      _listeners = _listeners.filter((fn) => fn !== listener);
    };
  }, []);

  return notation;
}
