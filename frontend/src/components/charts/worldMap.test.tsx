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
  return <span data-testid="state">{error ? "error" : ready ? "ready" : "loading"}</span>;
}

describe("useWorldMap", () => {
  it("loads on first use and reports ready", async () => {
    const load = vi.fn().mockResolvedValue(WORLD);
    render(<Probe load={load} />);
    expect(screen.getByTestId("state")).toHaveTextContent("loading");
    expect(await screen.findByText("ready")).toBeInTheDocument();
  });

  it("starts ready once the outline is registered, without loading again", async () => {
    await ensureWorldMap(vi.fn().mockResolvedValue(WORLD));
    const load = vi.fn();
    render(<Probe load={load} />);
    expect(screen.getByTestId("state")).toHaveTextContent("ready");
    expect(load).not.toHaveBeenCalled();
  });

  it("reports an outline that would not load", async () => {
    render(<Probe load={vi.fn().mockRejectedValue(new Error("offline"))} />);
    expect(await screen.findByText("error")).toBeInTheDocument();
  });

  it("drops an answer that lands after unmount", async () => {
    let resolve: (w: WorldGeoJson) => void = () => {};
    const load = vi.fn(() => new Promise<WorldGeoJson>((r) => (resolve = r)));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { unmount } = render(<Probe load={load} />);
    unmount();
    resolve(WORLD);
    await ensureWorldMap(load);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
