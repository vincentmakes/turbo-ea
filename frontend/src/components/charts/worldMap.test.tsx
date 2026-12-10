import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const registerMap = vi.fn();
vi.mock("echarts/core", () => ({ registerMap: (...args: unknown[]) => registerMap(...args) }));

import {
  ANTARCTICA_ID,
  WORLD_MAP,
  ensureWorldMap,
  isWorldMapReady,
  resetWorldMap,
  splitAtAntimeridian,
  useWorldMap,
  withoutAntarctica,
  type WorldGeoJson,
} from "./worldMap";

const feature = (id: string) => ({ type: "Feature" as const, id, properties: { name: id }, geometry: null });
const WORLD: WorldGeoJson = { type: "FeatureCollection", features: [feature("276"), feature(ANTARCTICA_ID), feature("250")] };

afterEach(() => {
  resetWorldMap();
  registerMap.mockReset();
});

describe("withoutAntarctica", () => {
  it("keeps every country but Antarctica", () => {
    expect(withoutAntarctica(WORLD).features.map((f) => f.id)).toEqual(["276", "250"]);
    // A feature without an id is kept.
    const anon = { ...feature("x"), id: undefined };
    expect(withoutAntarctica({ ...WORLD, features: [anon] }).features).toHaveLength(1);
  });
});

type Geometry = { type: string; coordinates: number[][][] | number[][][][] };
const shaped = (geometry: unknown): WorldGeoJson => ({
  type: "FeatureCollection",
  features: [{ type: "Feature", id: "1", properties: { name: "x" }, geometry }],
});
const geometryOf = (world: WorldGeoJson) => world.features[0].geometry as Geometry;

/** Rounded, so a clip point computed in floating point compares exactly. */
const round = (value: unknown) =>
  JSON.parse(JSON.stringify(value), (_k, v) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v));

describe("splitAtAntimeridian", () => {
  // A box from 170°E to 170°W: its ring jumps from 170 to -170.
  const WRAPPING = [
    [170, 60],
    [-170, 60],
    [-170, 70],
    [170, 70],
    [170, 60],
  ];

  it("cuts a polygon that wraps at ±180° into an east and a west piece", () => {
    const geometry = geometryOf(splitAtAntimeridian(shaped({ type: "Polygon", coordinates: [WRAPPING] })));
    expect(geometry.type).toBe("MultiPolygon");
    const pieces = round(geometry.coordinates) as number[][][][];
    expect(pieces).toHaveLength(2);
    const [west, east] = [...pieces].sort((a, b) => a[0][0][0] - b[0][0][0]);
    expect(Math.min(...west[0].map((pt) => pt[0]))).toBe(-180);
    expect(Math.max(...west[0].map((pt) => pt[0]))).toBe(-170);
    expect(Math.min(...east[0].map((pt) => pt[0]))).toBe(170);
    expect(Math.max(...east[0].map((pt) => pt[0]))).toBe(180);
    for (const piece of pieces) {
      for (const ring of piece) {
        ring.forEach((pt, i) => {
          if (i) expect(Math.abs(pt[0] - ring[i - 1][0])).toBeLessThanOrEqual(180);
        });
      }
    }
  });

  it("keeps each piece's corners in order round the ring", () => {
    const pieces = round(geometryOf(splitAtAntimeridian(shaped({ type: "Polygon", coordinates: [WRAPPING] }))).coordinates);
    expect(pieces).toEqual([
      [
        [
          [170, 60],
          [180, 60],
          [180, 70],
          [170, 70],
          [170, 60],
        ],
      ],
      [
        [
          [-180, 60],
          [-170, 60],
          [-170, 70],
          [-180, 70],
        ],
      ],
    ]);
  });

  it("keeps a piece, and a hole, that the cut leaves as a triangle", () => {
    const outer = [
      [170, 0],
      [-170, 5],
      [170, 10],
      [170, 0],
    ];
    const hole = [
      [175, 4],
      [-175, 5],
      [175, 6],
      [175, 4],
    ];
    const pieces = round(
      geometryOf(splitAtAntimeridian(shaped({ type: "Polygon", coordinates: [outer, hole] }))).coordinates,
    ) as number[][][][];
    expect(pieces).toHaveLength(2);
    expect(pieces[1]).toEqual([
      [
        [-180, 2.5],
        [-170, 5],
        [-180, 7.5],
      ],
      [
        [-180, 4.5],
        [-175, 5],
        [-180, 5.5],
      ],
    ]);
  });

  it("hands back a ring that does not wrap untouched, however wide or far east", () => {
    // Half the world wide (a step of exactly 180°), and far enough east that
    // two longitudes add up past 180.
    const wide = [
      [-90, 0],
      [90, 0],
      [90, 10],
      [-90, 0],
    ];
    const far = [
      [100, 0],
      [110, 0],
      [110, 10],
      [100, 0],
    ];
    for (const ring of [wide, far]) {
      const coordinates = [ring];
      const out = geometryOf(splitAtAntimeridian(shaped({ type: "Polygon", coordinates })));
      expect(out.type).toBe("Polygon");
      expect(out.coordinates).toBe(coordinates);
    }
  });

  it("puts the crossing on the right latitude", () => {
    const slanted = [
      [170, 60],
      [-170, 70],
      [-170, 80],
      [170, 80],
      [170, 60],
    ];
    const pieces = round(
      geometryOf(splitAtAntimeridian(shaped({ type: "Polygon", coordinates: [slanted] }))).coordinates,
    );
    const points = (pieces as number[][][][]).flat(2);
    expect(points).toContainEqual([180, 65]);
    expect(points).toContainEqual([-180, 65]);
  });

  it("keeps a hole with the piece it lies in", () => {
    const hole = [
      [172, 62],
      [175, 62],
      [175, 65],
      [172, 62],
    ];
    const pieces = geometryOf(splitAtAntimeridian(shaped({ type: "Polygon", coordinates: [WRAPPING, hole] })))
      .coordinates as number[][][][];
    const east = pieces.find((piece) => piece[0].some((pt) => pt[0] === 170))!;
    const west = pieces.find((piece) => piece[0].some((pt) => pt[0] === -170))!;
    expect(east).toHaveLength(2);
    expect(round(east[1])).toEqual(hole);
    expect(west).toHaveLength(1);
  });

  it("leaves a country that does not wrap as it is", () => {
    const box = [
      [5, 45],
      [15, 45],
      [15, 55],
      [5, 45],
    ];
    expect(geometryOf(splitAtAntimeridian(shaped({ type: "Polygon", coordinates: [box] })))).toEqual({
      type: "Polygon",
      coordinates: [box],
    });
    const multi = { type: "MultiPolygon", coordinates: [[box], [WRAPPING]] };
    const split = geometryOf(splitAtAntimeridian(shaped(multi)));
    expect(split.type).toBe("MultiPolygon");
    expect(split.coordinates).toHaveLength(3);
    expect(split.coordinates[0]).toEqual([box]);
    // A feature without a polygon passes through.
    expect(splitAtAntimeridian(WORLD)).toEqual(WORLD);
  });

  it("leaves no step across the map in the bundled outline (Russia, Fiji)", async () => {
    await ensureWorldMap();
    const world = registerMap.mock.calls[0][1] as WorldGeoJson;
    for (const name of ["Russia", "Fiji"]) {
      const geometry = world.features.find((f) => f.properties?.name === name)!.geometry as Geometry;
      const polygons = (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates) as number[][][][];
      for (const ring of polygons.flat()) {
        ring.forEach((pt, i) => {
          expect(Math.abs(pt[0])).toBeLessThanOrEqual(180);
          if (i) expect(Math.abs(pt[0] - ring[i - 1][0])).toBeLessThanOrEqual(180);
        });
      }
    }
  });
});

describe("ensureWorldMap", () => {
  it("registers the outline once, under its name, for concurrent and later callers", async () => {
    const load = vi.fn().mockResolvedValue(WORLD);
    expect(isWorldMapReady()).toBe(false);
    await Promise.all([ensureWorldMap(load), ensureWorldMap(load)]);
    await ensureWorldMap(load);
    expect(load).toHaveBeenCalledTimes(1);
    expect(registerMap).toHaveBeenCalledTimes(1);
    expect(registerMap.mock.calls[0][0]).toBe(WORLD_MAP);
    expect(registerMap.mock.calls[0][1].features.map((f: { id: string }) => f.id)).toEqual(["276", "250"]);
    expect(isWorldMapReady()).toBe(true);
  });

  it("loads the bundled outline by default: every country, named, without Antarctica", async () => {
    await ensureWorldMap();
    const world = registerMap.mock.calls[0][1] as WorldGeoJson;
    expect(world.type).toBe("FeatureCollection");
    expect(world.features.length).toBeGreaterThan(200);
    expect(world.features.some((f) => f.properties?.name === "Germany")).toBe(true);
    expect(world.features.some((f) => String(f.id) === ANTARCTICA_ID)).toBe(false);
  });

  it("forgets a failed load, so the next caller tries again", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(WORLD);
    await expect(ensureWorldMap(load)).rejects.toThrow("offline");
    expect(isWorldMapReady()).toBe(false);
    await ensureWorldMap(load);
    expect(load).toHaveBeenCalledTimes(2);
    expect(isWorldMapReady()).toBe(true);
  });
});

function Probe({ load }: { load: () => Promise<WorldGeoJson> }) {
  const { ready, error } = useWorldMap(load);
  return <span data-testid="state">{`${error ? "error" : "ok"}/${ready ? "ready" : "loading"}`}</span>;
}

describe("useWorldMap", () => {
  it("loads on first use and reports ready", async () => {
    const load = vi.fn().mockResolvedValue(WORLD);
    render(<Probe load={load} />);
    expect(screen.getByTestId("state")).toHaveTextContent("ok/loading");
    expect(await screen.findByText("ok/ready")).toBeInTheDocument();
  });

  it("starts ready once the outline is registered, without loading again", async () => {
    await ensureWorldMap(vi.fn().mockResolvedValue(WORLD));
    const load = vi.fn();
    render(<Probe load={load} />);
    expect(screen.getByTestId("state")).toHaveTextContent("ok/ready");
    expect(load).not.toHaveBeenCalled();
  });

  it("reports an outline that would not load", async () => {
    render(<Probe load={vi.fn().mockRejectedValue(new Error("offline"))} />);
    expect(await screen.findByText("error/loading")).toBeInTheDocument();
  });

  it("keeps a load its first asker did not wait for: the next map starts ready", async () => {
    let resolve: (w: WorldGeoJson) => void = () => {};
    const load = vi.fn(() => new Promise<WorldGeoJson>((r) => (resolve = r)));
    const { unmount } = render(<Probe load={load} />);
    unmount();
    resolve(WORLD);
    await ensureWorldMap(load);
    render(<Probe load={load} />);
    expect(screen.getByTestId("state")).toHaveTextContent("ok/ready");
    expect(load).toHaveBeenCalledTimes(1);
  });
});
