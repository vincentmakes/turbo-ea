/**
 * `archimateSvg.ts`: the one way the dependency view puts generated ArchiMate
 * geometry on the page (`archimatePrimitive`) and measures a marker
 * (`markerOverhang`).
 *
 * Every test loads the module fresh (`vi.resetModules()` + `import()`), so its
 * module-level whitelists and number patterns are the ones evaluated inside the
 * test, not a copy imported before it ran.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { ARCHIMATE_MARKERS, type ArchimateMarkerShape } from "@/lib/archimateNodeShapes";

let svg: typeof import("./archimateSvg");

beforeEach(async () => {
  vi.resetModules();
  svg = await import("./archimateSvg");
});

const PAINT = { fill: "layerFill", stroke: "ink", strokeWidth: 1.5, dash: "8 4" };

const prim = (tag: string, attrs: Record<string, number | string>) =>
  ({ tag, attrs, fill: "ink", stroke: "ink" }) as ArchimateMarkerShape["prims"][number];

const shape = (prims: ArchimateMarkerShape["prims"], tip: [number, number] = [0, 0]) =>
  ({ prims, tip, lineEnd: [0, 0], filled: true }) as ArchimateMarkerShape;

describe("archimatePrimitive", () => {
  it.each(["rect", "path", "ellipse", "circle", "line", "polyline", "polygon"])(
    "draws a <%s> under the key it is given",
    (tag) => {
      const el = svg.archimatePrimitive(prim(tag, {}), "k1", PAINT, 0) as ReactElement;
      expect(el.type).toBe(tag);
      expect(el.key).toBe("k1");
    },
  );

  it.each(["text", "image", "foreignObject", "script", "use", ""])(
    "draws nothing for a <%s>, a tag outside the whitelist",
    (tag) => {
      expect(svg.archimatePrimitive(prim(tag, { x: 1 }), "k", PAINT, 0)).toBeNull();
    },
  );

  it("carries every geometry attribute onto the element", () => {
    const attrs = {
      x: 1,
      y: 2,
      width: 3,
      height: 4,
      rx: 5,
      ry: 6,
      cx: 7,
      cy: 8,
      r: 9,
      x1: 10,
      y1: 11,
      x2: 12,
      y2: 13,
      d: "M 0 0 L 1 1",
      points: "0 0 1 1",
    };
    const el = svg.archimatePrimitive(prim("rect", attrs), "k", PAINT, 0) as ReactElement<
      Record<string, unknown>
    >;
    expect(el.props).toMatchObject(attrs);
  });

  it("drops every attribute outside the whitelist and paints with the colours given", () => {
    const el = svg.archimatePrimitive(
      prim("rect", { x: 1, style: "fill:red", onClick: "x()", href: "#", fill: "red", class: "c" }),
      "k",
      PAINT,
      0,
    ) as ReactElement<Record<string, unknown>>;
    expect(el.props).toEqual({
      x: 1,
      fill: "layerFill",
      stroke: "ink",
      strokeWidth: 1.5,
      strokeDasharray: "8 4",
      strokeLinecap: undefined,
      strokeLinejoin: undefined,
    });
  });

  it("moves the primitive by the offset only when there is one", () => {
    const moved = svg.archimatePrimitive(prim("rect", {}), "k", PAINT, 2) as ReactElement<
      Record<string, unknown>
    >;
    expect(moved.props.transform).toBe("translate(2 2)");
    const still = svg.archimatePrimitive(prim("rect", {}), "k", PAINT, 0) as ReactElement<
      Record<string, unknown>
    >;
    expect(still.props).not.toHaveProperty("transform");
  });
});

describe("MARKER_PATH_COMMANDS", () => {
  it("is absolute moveto, lineto and closepath", () => {
    expect([...svg.MARKER_PATH_COMMANDS].sort()).toEqual(["L", "M", "Z"]);
  });
});

describe("markerOverhang", () => {
  it("is the oval's radius and nothing for every marker that ends at its tip", () => {
    expect(svg.markerOverhang(ARCHIMATE_MARKERS["oval-filled"])).toBe(3);
    for (const [key, m] of Object.entries(ARCHIMATE_MARKERS)) {
      if (key !== "oval-filled") expect([key, svg.markerOverhang(m)]).toEqual([key, 0]);
    }
  });

  it("reads how far each kind of primitive reaches past the tip", () => {
    expect(svg.markerOverhang(shape([prim("ellipse", { cx: 1, cy: 0, rx: 2.5, ry: 9 })]))).toBe(3.5);
    expect(svg.markerOverhang(shape([prim("circle", { cx: -1, cy: 0, r: 4 })]))).toBe(3);
    expect(svg.markerOverhang(shape([prim("rect", { x: -6, y: -2, width: 8, height: 4 })]))).toBe(2);
    expect(svg.markerOverhang(shape([prim("line", { x1: -5, y1: 9, x2: 1.5, y2: -9 })]))).toBe(1.5);
    expect(svg.markerOverhang(shape([prim("line", { x1: 2.5, y1: 9, x2: -5, y2: -9 })]))).toBe(2.5);
    // A path's x is every other number: the y of 7 is not a reach.
    expect(svg.markerOverhang(shape([prim("path", { d: "M -4 7 L 2.25 -7 L -4 0 Z" })]))).toBe(2.25);
    expect(svg.markerOverhang(shape([prim("polyline", { points: "-8 3 1 9 -8 -3" })]))).toBe(1);
    expect(svg.markerOverhang(shape([prim("polygon", { points: "-8,3 -1,9 -8,-3" })]))).toBe(0);
  });

  it("takes the farthest of several primitives, measured from the tip", () => {
    const two = [prim("path", { d: "M -9 0 L -2 0" }), prim("ellipse", { cx: 0, cy: 0, rx: 3, ry: 3 })];
    expect(svg.markerOverhang(shape(two))).toBe(3);
    expect(svg.markerOverhang(shape(two, [1, 0]))).toBe(2);
    expect(svg.markerOverhang(shape(two, [5, 0]))).toBe(0);
  });

  it("reads every SVG number form, exponents and bare fractions included", () => {
    const path = (d: string) => svg.markerOverhang(shape([prim("path", { d })]));
    expect(path("M -1e1 0 L .5 0")).toBe(0.5);
    expect(path("M-4-7L2.5e-1,9Z")).toBe(0.25);
    expect(path("M -4 0 L +1.5 0")).toBe(1.5);
    expect(path("M -4 0 L 2. 0")).toBe(2);
    expect(path("M -4 0 L 1E0 0")).toBe(1);
    // An implicit lineto after the moveto's pair is still x, y pairs.
    expect(path("M -9 0 -4 2 1.75 -2")).toBe(1.75);
    expect(svg.markerOverhang(shape([prim("polyline", { points: "-8,3 .5e1,9" })]))).toBe(5);
  });

  it("refuses geometry it cannot measure rather than measuring it wrong", () => {
    const path = (d: string) => () => svg.markerOverhang(shape([prim("path", { d })]));
    expect(path("M 0 0 l 5 0")).toThrow(/unsupported path command "l"/);
    expect(path("M 0 0 C 1 2 3 4 5 6")).toThrow(/unsupported path command "C"/);
    expect(path("M 0 0 H 5")).toThrow(/unsupported path command "H"/);
    expect(path("M 0 0 A 1 1 0 0 1 2 2")).toThrow(/unsupported path command "A"/);
    expect(path("0 0 L 5 0")).toThrow(/must start with a command/);
    expect(path("M 0 0 L 5")).toThrow(/odd coordinate count/);
    expect(path("M 0 0 L")).toThrow(/L without coordinates/);
    expect(path("M 0 0 Z 4 4")).toThrow(/Z takes no coordinates/);
    expect(path("M 0 0 L 5 0 #")).toThrow(/unreadable ArchiMate marker geometry/);
    const points = (p: string) => () => svg.markerOverhang(shape([prim("polygon", { points: p })]));
    expect(points("-8 3 1")).toThrow(/odd coordinate count/);
    expect(points("-8 3 L 1 9")).toThrow(/numbers only/);
    expect(points("-8 3; 1 9")).toThrow(/unreadable/);
  });

  it("measures a path without a d, and a shape without points, as reaching nothing", () => {
    expect(svg.markerOverhang(shape([prim("path", {})]))).toBe(0);
    expect(svg.markerOverhang(shape([prim("polygon", {})]))).toBe(0);
  });
});
