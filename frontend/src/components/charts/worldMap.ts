/**
 * The world outline a map chart draws on. ECharts ships no map geometry, and
 * the CSP (`connect-src 'self'`) rules out a CDN, so the outline is bundled:
 * Natural Earth's 1:50m countries from `world-atlas` (public domain), turned
 * from TopoJSON into GeoJSON by `topojson-client` and registered with ECharts
 * once, under `WORLD_MAP`. Both are loaded on demand — the first map widget
 * pays for them, nothing else does — through one in-flight promise, so maps
 * mounting together load it once.
 */
import { useEffect, useState } from "react";
import * as echarts from "echarts/core";

/** The name a map chart's `geo` component asks ECharts for. */
export const WORLD_MAP = "turbo-ea-world";

/** Antarctica's ISO 3166-1 numeric code: left out, it holds no organization and
 *  would take a fifth of every world view. */
export const ANTARCTICA_ID = "010";

/** A GeoJSON feature collection, as far as ECharts and this module read it. */
export interface WorldGeoJson {
  type: "FeatureCollection";
  features: { type: "Feature"; id?: string | number; properties: Record<string, unknown> | null; geometry: unknown }[];
}

/** Loads the outline; the default reads the bundled atlas, a test passes its own. */
export type WorldLoader = () => Promise<WorldGeoJson>;

async function loadBundledWorld(): Promise<WorldGeoJson> {
  const [{ feature }, atlas] = await Promise.all([
    import("topojson-client"),
    import("world-atlas/countries-50m.json"),
  ]);
  const topology = (atlas.default ?? atlas) as unknown as Parameters<typeof feature>[0];
  const countries = (topology as { objects: Record<string, unknown> }).objects.countries;
  return feature(topology, countries as Parameters<typeof feature>[1]) as unknown as WorldGeoJson;
}

/** The outline without Antarctica. Pure. */
export function withoutAntarctica(world: WorldGeoJson): WorldGeoJson {
  return { ...world, features: world.features.filter((f) => String(f.id ?? "") !== ANTARCTICA_ID) };
}

let registered = false;
let inflight: Promise<void> | null = null;

/** Whether the outline is registered, so a map can be drawn now. */
export function isWorldMapReady(): boolean {
  return registered;
}

/**
 * Registers the outline once. Concurrent callers share the one load; a
 * failed load is forgotten, so the next caller tries again.
 */
export function ensureWorldMap(load: WorldLoader = loadBundledWorld): Promise<void> {
  if (registered) return Promise.resolve();
  if (inflight) return inflight;
  inflight = load()
    .then((world) => {
      echarts.registerMap(WORLD_MAP, withoutAntarctica(world) as unknown as Parameters<typeof echarts.registerMap>[1]);
      registered = true;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Test hook: forget the registration so the next `ensureWorldMap` loads again. */
export function resetWorldMap(): void {
  registered = false;
  inflight = null;
}

/** Whether the outline is ready to draw on, loading it on first use; `error` when it would not load. */
export function useWorldMap(load?: WorldLoader): { ready: boolean; error: boolean } {
  const [state, setState] = useState(() => ({ ready: isWorldMapReady(), error: false }));
  useEffect(() => {
    if (state.ready) return;
    let live = true;
    ensureWorldMap(load).then(
      () => live && setState({ ready: true, error: false }),
      () => live && setState({ ready: false, error: true }),
    );
    return () => {
      live = false;
    };
  }, [state.ready, load]);
  return state;
}
