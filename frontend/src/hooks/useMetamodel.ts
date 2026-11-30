import { useState, useEffect } from "react";
import { api } from "@/api/client";
import type { CardType, RelationType } from "@/types";

type Snapshot = { types: CardType[]; relationTypes: RelationType[] };
type Subscriber = (snap: Snapshot) => void;

let _cache: Snapshot | null = null;
let _inflight: Promise<Snapshot> | null = null;
const _subscribers: Set<Subscriber> = new Set();
/** The last fetch failed: the next one that succeeds is broadcast, so a
 *  consumer left with the error hears about it whoever started the fetch. */
let _lastFailed = false;
/** Bumped by every fetch: a fetch `invalidateCache` superseded may still
 *  settle, and must then touch neither the cache nor the failure flag. */
let _generation = 0;

async function _fetch(): Promise<Snapshot> {
  const [t, r] = await Promise.all([
    api.get<CardType[]>("/metamodel/types"),
    api.get<RelationType[]>("/metamodel/relation-types"),
  ]);
  return { types: t, relationTypes: r };
}

function _fetchOnce(): Promise<Snapshot> {
  if (_cache) return Promise.resolve(_cache);
  if (_inflight) return _inflight;
  const gen = ++_generation;
  _inflight = _fetch()
    .then((snap) => {
      if (gen !== _generation) return _cache ?? snap;
      _cache = snap;
      if (_lastFailed) {
        _lastFailed = false;
        for (const sub of _subscribers) sub(snap);
      }
      return snap;
    })
    .catch((err) => {
      if (gen === _generation) _lastFailed = true;
      throw err;
    })
    .finally(() => {
      if (gen === _generation) _inflight = null;
    });
  return _inflight;
}

export function useMetamodel() {
  const [types, setTypes] = useState<CardType[]>(_cache?.types || []);
  const [relationTypes, setRelationTypes] = useState<RelationType[]>(_cache?.relationTypes || []);
  const [loading, setLoading] = useState(!_cache);
  // The fetch failed: empty lists then mean "unknown", not "none configured".
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const sub: Subscriber = (snap) => {
      if (cancelled) return;
      setTypes(snap.types);
      setRelationTypes(snap.relationTypes);
      setError(false);
    };
    _subscribers.add(sub);
    // Always ask, even on a warm cache (which answers without a request): the
    // cache can fill between this component's render and this effect, when
    // another consumer's fetch lands first, and the state seeded empty at
    // render would otherwise never be filled.
    _fetchOnce()
      .then(sub)
      .catch(() => {
        // A failure is news only while nothing is cached (a superseded fetch
        // can fail after a newer one already filled the cache).
        if (!cancelled && !_cache) setError(true);
      })
      .finally(() => setLoading(false));
    return () => {
      cancelled = true;
      _subscribers.delete(sub);
    };
  }, []);

  const getType = (key: string) => types.find((t) => t.key === key);

  const getRelationsForType = (typeKey: string) =>
    relationTypes.filter(
      (r) => r.source_type_key === typeKey || r.target_type_key === typeKey,
    );

  return { types, relationTypes, loading, error, getType, getRelationsForType, invalidateCache };
}

/**
 * Drop the cached metamodel snapshot, re-fetch immediately, and broadcast the
 * fresh snapshot to every mounted `useMetamodel` consumer.
 *
 * Without the broadcast, callers that mutate the metamodel from another tab —
 * MetamodelAdmin saving a new type, MigrationAdmin applying a snapshot that
 * lands custom card / relation types — would only refresh components that
 * remount after the call. Sidebars and dialogs already mounted (Inventory's
 * filter panel was the bug report) would silently keep showing the stale
 * built-in list until a hard refresh.
 *
 * Module-level export (not a hook method) so non-React callers and one-off
 * post-mutation hooks can reach it without first calling `useMetamodel()` in
 * a render-only context.
 */
export async function invalidateCache(): Promise<void> {
  _cache = null;
  _inflight = null;
  const snap = await _fetchOnce();
  for (const sub of _subscribers) sub(snap);
}
