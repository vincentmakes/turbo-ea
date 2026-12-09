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
  return { ...world, features: world.features.filter((f) => String(f.id) !== ANTARCTICA_ID) };
}

type Point = number[];
type Ring = Point[];

/** Whether a ring steps more than half the world between two points — its
 *  coordinates wrap at ±180°, as Russia's Chukotka and Fiji's do. */
function wraps(ring: Ring): boolean {
  return ring.some((pt, i) => i > 0 && Math.abs(pt[0] - ring[i - 1][0]) > 180);
}

/** The ring with every step under 180° of longitude: a point past the
 *  antimeridian keeps going (190° rather than -170°). */
function unwrap(ring: Ring): Ring {
  const out: Ring = [];
  for (const [x, y] of ring) {
    let lng = x;
    const prev = out.length ? out[out.length - 1][0] : lng;
    // Stryker disable next-line EqualityOperator: a step of exactly 180° is as short one way round as the other
    while (lng - prev > 180) lng -= 360;
    // Stryker disable next-line EqualityOperator: a step of exactly 180° is as short one way round as the other
    while (prev - lng > 180) lng += 360;
    out.push([lng, y]);
  }
  return out;
}

/** The part of `ring` on one side of the meridian `edge` (Sutherland–Hodgman):
 *  `east` keeps longitudes at or above it, else at or below. */
function clipAt(ring: Ring, edge: number, east: boolean): Ring {
  // Stryker disable next-line EqualityOperator: a point on the meridian is on both sides, and its crossing is the point itself
  const inside = (pt: Point) => (east ? pt[0] >= edge : pt[0] <= edge);
  const cross = (a: Point, b: Point): Point => [edge, a[1] + ((edge - a[0]) / (b[0] - a[0])) * (b[1] - a[1])];
  const out: Ring = [];
  ring.forEach((cur, i) => {
    const prev = ring[(i + ring.length - 1) % ring.length];
    if (inside(cur)) {
      if (!inside(prev)) out.push(cross(prev, cur));
      out.push(cur);
    } else if (inside(prev)) {
      out.push(cross(prev, cur));
    }
  });
  return out;
}

/** A polygon whose rings wrap at ±180° as one polygon per world copy it
 *  covers, each clipped to [-180°, 180°] — drawn as it is, ECharts joins the
 *  two sides with a line straight across the map. */
function splitPolygon(polygon: Ring[]): Ring[][] {
  if (!polygon.some(wraps)) return [polygon];
  const rings = polygon.map(unwrap);
  const pieces: Ring[][] = [];
  for (const shift of [-360, 0, 360]) {
    const west = -180 + shift;
    const east = 180 + shift;
    const [outer, ...holes] = rings.map((ring) =>
      clipAt(clipAt(ring, west, true), east, false).map(([x, y]) => [x - shift, y]),
    );
    if (outer.length >= 3) pieces.push([outer, ...holes.filter((hole) => hole.length >= 3)]);
  }
  return pieces;
}

/** The outline with every country that wraps at the antimeridian (Russia,
 *  Fiji) cut there into pieces that stay on the map. Pure. */
export function splitAtAntimeridian(world: WorldGeoJson): WorldGeoJson {
  return {
    ...world,
    features: world.features.map((f) => {
      const geometry = f.geometry as {
        type?: string;
        coordinates?: unknown;
      } | null;
      if (geometry?.type === "Polygon") {
        const pieces = splitPolygon(geometry.coordinates as Ring[]);
        if (pieces.length === 1)
          return {
            ...f,
            geometry: { type: "Polygon", coordinates: pieces[0] },
          };
        return {
          ...f,
          geometry: { type: "MultiPolygon", coordinates: pieces },
        };
      }
      if (geometry?.type === "MultiPolygon") {
        const pieces = (geometry.coordinates as Ring[][]).flatMap(splitPolygon);
        return {
          ...f,
          geometry: { type: "MultiPolygon", coordinates: pieces },
        };
      }
      return f;
    }),
  };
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
      echarts.registerMap(
        WORLD_MAP,
        splitAtAntimeridian(withoutAntarctica(world)) as unknown as Parameters<typeof echarts.registerMap>[1],
      );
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
    // No unmount guard: a state update on an unmounted component is a no-op.
    // Asked again once registered, the outline answers at once.
    ensureWorldMap(load).then(
      () => setState({ ready: true, error: false }),
      () => setState({ ready: false, error: true }),
    );
  }, [load]);
  return state;
}
