/**
 * The generated ArchiMate geometry (`archimateNodeShapes.ts`, `npm run gen:archimate-icons`):
 * one shape per element of the table at the dependency view's card size, one marker per
 * line end and one dash per line pattern the relationship table uses — geometry and paint
 * ROLES only, never a colour, and outlines whose corners do not grow with the cell, so every
 * connection handle of a card sits on a straight stretch of its outline.
 */
import { createHash } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import { handleAnchor, LDV_HANDLE_SPECS, LDV_NODE_H, LDV_NODE_W } from "@/features/reports/ldvHandles";
import { MARKER_PATH_COMMANDS, markerOverhang } from "@/features/reports/archimateSvg";
import {
  ARCHIMATE_ELEMENT_IDS,
  ARCHIMATE_ELEMENTS,
  ARCHIMATE_RELATIONSHIPS,
  archimateLinePatternKey,
  archimateMarkerKey,
  type ArchimateMarker,
} from "./archimate";
import { ARCHIMATE_ICONS } from "./archimateIcons";
import {
  ARCHIMATE_LINE_DASHES,
  ARCHIMATE_MARKERS,
  ARCHIMATE_NODE_SHAPES,
  ARCHIMATE_NODE_SIZE,
  type ArchimateShapePrimitive,
} from "./archimateNodeShapes";

/** The digest's canonical form, as the generated file's comment states it: `JSON.stringify`
 *  with the keys of every object (not array) sorted. */
function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, (v as Record<string, unknown>)[k]]),
        )
      : v,
  );
}

const W = LDV_NODE_W;
const H = LDV_NODE_H;

/** Geometry attributes each tag may carry; the first group is required. */
const GEOMETRY: Record<string, { required: string[]; optional: string[] }> = {
  rect: { required: ["x", "y", "width", "height"], optional: ["rx", "ry"] },
  ellipse: { required: ["cx", "cy", "rx", "ry"], optional: [] },
  circle: { required: ["cx", "cy", "r"], optional: [] },
  path: { required: ["d"], optional: [] },
  line: { required: ["x1", "y1", "x2", "y2"], optional: [] },
  polyline: { required: ["points"], optional: [] },
  polygon: { required: ["points"], optional: [] },
};
const PRIMITIVE_KEYS = ["tag", "attrs", "fill", "stroke", "strokeWidth", "dash", "linecap", "linejoin"];
const ROLES = ["layer", "ink", "none"];
const NUMBER = String.raw`-?\d+(?:\.\d)?`;
const PATH_DATA = new RegExp(String.raw`^(?:[MLCZ]|${NUMBER})(?: (?:[MLCZ]|${NUMBER}))*$`);

const num = (p: ArchimateShapePrimitive, key: string) => p.attrs[key as never] as unknown as number;

/** [minX, minY, maxX, maxY] of a primitive (path control points included). */
function bbox(p: ArchimateShapePrimitive): [number, number, number, number] {
  let xs: number[];
  let ys: number[];
  if (p.tag === "rect") {
    xs = [num(p, "x"), num(p, "x") + num(p, "width")];
    ys = [num(p, "y"), num(p, "y") + num(p, "height")];
  } else if (p.tag === "ellipse") {
    xs = [num(p, "cx") - num(p, "rx"), num(p, "cx") + num(p, "rx")];
    ys = [num(p, "cy") - num(p, "ry"), num(p, "cy") + num(p, "ry")];
  } else if (p.tag === "path") {
    const n = String(p.attrs.d)
      .split(" ")
      .filter((t) => !/[A-Z]/.test(t))
      .map(Number);
    xs = n.filter((_, i) => i % 2 === 0);
    ys = n.filter((_, i) => i % 2 === 1);
  } else {
    throw new Error(`bbox: ${p.tag} not expected in this data`);
  }
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function expectWhitelisted(p: ArchimateShapePrimitive, where: string) {
  for (const key of Object.keys(p)) expect(PRIMITIVE_KEYS, `${where}: key ${key}`).toContain(key);
  expect(Object.keys(GEOMETRY), where).toContain(p.tag);
  const { required, optional } = GEOMETRY[p.tag];
  for (const attr of required) expect(p.attrs, `${where}: ${attr}`).toHaveProperty(attr);
  for (const [attr, value] of Object.entries(p.attrs)) {
    expect([...required, ...optional], `${where}: attribute ${attr}`).toContain(attr);
    if (attr === "d") expect(value, `${where}: path data`).toMatch(PATH_DATA);
    else if (attr === "points") expect(value, where).toMatch(new RegExp(`^${NUMBER}(?: ${NUMBER})+$`));
    else expect(Number.isFinite(value), `${where}: ${attr}=${value}`).toBe(true);
  }
  expect(ROLES, `${where}: fill`).toContain(p.fill);
  expect(ROLES, `${where}: stroke`).toContain(p.stroke);
  if (p.strokeWidth !== undefined) expect(p.strokeWidth).toBeGreaterThan(0);
  if (p.dash !== undefined) expect(p.dash, where).toMatch(/^\d+(?:\.\d)?(?: \d+(?:\.\d)?)+$/);
  if (p.linecap !== undefined) expect(["round", "square", "butt"]).toContain(p.linecap);
  if (p.linejoin !== undefined) expect(["round", "bevel", "miter"]).toContain(p.linejoin);
}

/** The archiType the element's stencil style names, or null (a plain box). */
function archiType(id: string): string | null {
  return /archiType=([a-z]+);/.exec(ARCHIMATE_ELEMENTS[id as never].style)?.[1] ?? null;
}

/** The corner the 36×24 preview's outline is drawn with: a rect's radius or an octagon's cut. */
function iconCorner(id: string): number {
  const svg = decodeURIComponent(ARCHIMATE_ICONS[id].slice("data:image/svg+xml,".length));
  const first = /<g transform='translate\(0.5,0.5\)'><(rect|path) ([^>]*)\/>/.exec(svg);
  expect(first, id).not.toBeNull();
  if (first![1] === "rect") return Number(/ rx='([\d.]+)'/.exec(first![2])?.[1] ?? 0);
  return Number(/d='M 0 ([\d.]+) /.exec(first![2])![1]);
}

/** Axis-aligned straight stretches of an outline, as [x1, y1, x2, y2]. */
function straightRuns(p: ArchimateShapePrimitive): Array<[number, number, number, number]> {
  if (p.tag === "rect") {
    const r = p.attrs.rx === undefined ? 0 : num(p, "rx");
    return [
      [r, 0, W - r, 0],
      [r, H, W - r, H],
      [0, r, 0, H - r],
      [W, r, W, H - r],
    ];
  }
  expect(p.tag).toBe("path");
  const d = String(p.attrs.d);
  expect(d, "an outline path is straight lines only").toMatch(/^M [^A-Z]+(?: L [^A-Z]+)+ Z$/);
  const pts = d
    .replace(/[MLZ]/g, " ")
    .trim()
    .split(/\s+/)
    .map(Number);
  const corners = pts.map((_, i) => i).filter((i) => i % 2 === 0).map((i) => [pts[i], pts[i + 1]]);
  return corners
    .map((c, i) => {
      const n = corners[(i + 1) % corners.length];
      return [c[0], c[1], n[0], n[1]] as [number, number, number, number];
    })
    .filter(([x1, y1, x2, y2]) => x1 === x2 || y1 === y2);
}

function onRun([x, y]: [number, number], [x1, y1, x2, y2]: [number, number, number, number]) {
  const within = (v: number, a: number, b: number) => v >= Math.min(a, b) && v <= Math.max(a, b);
  return (x1 === x2 ? x === x1 : y === y1) && within(x, x1, x2) && within(y, y1, y2);
}

describe("ArchiMate node shapes", () => {
  it("has a shape for exactly the elements of the table, in the table's order", () => {
    expect(Object.keys(ARCHIMATE_NODE_SHAPES)).toEqual([...ARCHIMATE_ELEMENT_IDS]);
  });

  it("is drawn at the dependency view's card size", () => {
    expect(ARCHIMATE_NODE_SIZE).toEqual({ w: 200, h: 80 });
    expect(ARCHIMATE_NODE_SIZE).toEqual({ w: LDV_NODE_W, h: LDV_NODE_H });
  });

  it.each(ARCHIMATE_ELEMENT_IDS)("%s holds only whitelisted primitives, attributes and roles", (id) => {
    const { outline, glyph } = ARCHIMATE_NODE_SHAPES[id];
    expectWhitelisted(outline, `${id} outline`);
    expect(glyph.length, id).toBeGreaterThan(0);
    glyph.forEach((p, i) => expectWhitelisted(p, `${id} glyph ${i}`));
  });

  it.each(ARCHIMATE_ELEMENT_IDS)("%s: the outline spans the whole cell, inked", (id) => {
    const { outline } = ARCHIMATE_NODE_SHAPES[id];
    expect(bbox(outline)).toEqual([0, 0, W, H]);
    expect(outline.stroke).toBe("ink");
  });

  it.each(ARCHIMATE_ELEMENT_IDS)("%s: the outline is filled with its layer, Grouping with nothing", (id) => {
    const { outline, glyph } = ARCHIMATE_NODE_SHAPES[id];
    if (ARCHIMATE_ELEMENTS[id].noFill) {
      expect(outline.fill).toBe("none");
      // Dashed by definition, and nothing of it is painted with a layer fill it has not got.
      expect(outline.dash).toBeDefined();
      expect(glyph.every((p) => p.fill !== "layer")).toBe(true);
    } else {
      expect(outline.fill).toBe("layer");
      expect(outline.dash).toBeUndefined();
    }
  });

  it.each(ARCHIMATE_ELEMENT_IDS)("%s: the outline is the stencil's shape, its corners the fixed size", (id) => {
    const { outline } = ARCHIMATE_NODE_SHAPES[id];
    const type = archiType(id);
    if (type === "oct") {
      expect(outline.tag).toBe("path");
      expect(outline.attrs.d).toBe("M 0 10 L 10 0 L 190 0 L 200 10 L 200 70 L 190 80 L 10 80 L 0 70 Z");
    } else if (type === "rounded") {
      expect(outline).toMatchObject({ tag: "rect", attrs: { x: 0, y: 0, width: W, height: H, rx: 10, ry: 10 } });
    } else {
      expect(outline.tag).toBe("rect");
      expect(outline.attrs).toEqual({ x: 0, y: 0, width: W, height: H });
    }
    // The stencil's corner does not scale with the cell: the 36×24 preview has the same one.
    const corner =
      outline.tag === "rect"
        ? (outline.attrs.rx ?? 0)
        : Number(/^M 0 ([\d.]+) /.exec(String(outline.attrs.d))![1]);
    expect(corner).toBe(iconCorner(id));
  });

  it.each(ARCHIMATE_ELEMENT_IDS)("%s: every connection handle lies on a straight stretch of the outline", (id) => {
    const runs = straightRuns(ARCHIMATE_NODE_SHAPES[id].outline);
    for (const spec of LDV_HANDLE_SPECS) {
      const a = handleAnchor(spec.id)!;
      const point: [number, number] = [a.x * W, a.y * H];
      expect(
        runs.some((run) => onRun(point, run)),
        `${id}: handle ${spec.id} at ${point}`,
      ).toBe(true);
    }
  });

  it.each(ARCHIMATE_ELEMENT_IDS)("%s: the glyph sits in the cell's top-right corner", (id) => {
    for (const p of ARCHIMATE_NODE_SHAPES[id].glyph) {
      const [x0, y0, x1, y1] = bbox(p);
      expect(x0, id).toBeGreaterThanOrEqual(W - 25);
      expect(x1, id).toBeLessThanOrEqual(W - 4);
      expect(y0, id).toBeGreaterThanOrEqual(4);
      expect(y1, id).toBeLessThanOrEqual(21);
    }
  });

  it("an icon drawn with a heavier pen keeps DrawIO's width", () => {
    // Outcome's arrow is drawn at 3px with round caps; flattening it to 1px would change the icon.
    const heavy = ARCHIMATE_NODE_SHAPES.outcome.glyph.filter((p) => p.strokeWidth === 3);
    expect(heavy.length).toBeGreaterThan(0);
    expect(heavy.every((p) => p.linecap === "round")).toBe(true);
    // Plateau's bars are ink with no stroke.
    expect(ARCHIMATE_NODE_SHAPES.plateau.glyph.map((p) => [p.fill, p.stroke])).toEqual([
      ["ink", "none"],
      ["ink", "none"],
      ["ink", "none"],
    ]);
  });
});

describe("the generated file is what the generator wrote", () => {
  // A hand edit or a bad merge of the generated file changes the tables without changing
  // the digest the generator wrote beside them, and fails here. The module is loaded
  // fresh inside the test, so what is hashed is the module as it evaluates now, not a
  // copy imported before the test ran.
  it("its tables hash to the digest the generator wrote", async () => {
    vi.resetModules();
    const fresh = await import("./archimateNodeShapes");
    const digest = createHash("sha256")
      .update(
        canonicalJson({
          ARCHIMATE_NODE_SIZE: fresh.ARCHIMATE_NODE_SIZE,
          ARCHIMATE_NODE_SHAPES: fresh.ARCHIMATE_NODE_SHAPES,
          ARCHIMATE_MARKERS: fresh.ARCHIMATE_MARKERS,
          ARCHIMATE_LINE_DASHES: fresh.ARCHIMATE_LINE_DASHES,
        }),
      )
      .digest("hex");
    expect(fresh.ARCHIMATE_NODE_SHAPES_DIGEST).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).toBe(fresh.ARCHIMATE_NODE_SHAPES_DIGEST);
    // The canonical form keeps no key order, so the table's order is checked on its own.
    expect(Object.keys(fresh.ARCHIMATE_NODE_SHAPES)).toEqual([...ARCHIMATE_ELEMENT_IDS]);
    expect(fresh.ARCHIMATE_NODE_SIZE).toEqual({ w: LDV_NODE_W, h: LDV_NODE_H });
  });

  it("the canonical form sorts object keys and keeps array order", () => {
    expect(canonicalJson({ b: [2, { d: 1, c: null }], a: "x" })).toBe('{"a":"x","b":[2,{"c":null,"d":1}]}');
  });
});

describe("the module holds no colour", () => {
  // Every value the module exports, as JSON: what a renderer can ever paint from it.
  const data = JSON.stringify({
    ARCHIMATE_NODE_SIZE,
    ARCHIMATE_NODE_SHAPES,
    ARCHIMATE_MARKERS,
    ARCHIMATE_LINE_DASHES,
  });

  it("serialises to the shapes it holds", () => {
    // A vacuous `data` (an empty export) would pass every pattern below.
    expect(data).toContain('"outline"');
    expect(data).toContain('"prims"');
    expect(data).toContain('"3 3"');
  });

  it.each([
    ["a hex colour", /#[0-9a-f]{3,8}\b/i],
    ["an encoded hash", /%23/i],
    ["an rgb() colour", /rgba?\(/i],
    ["a named colour", /"(?:black|white|currentColor)"/i],
  ])("has no %s in its data", (_, pattern) => {
    expect(data).not.toMatch(pattern);
  });
});

/** Every marker of the relationship table, at either end. */
const TABLE_MARKERS: ArchimateMarker[] = Object.values(ARCHIMATE_RELATIONSHIPS).flatMap((def) =>
  [def.source, def.target].filter((m): m is ArchimateMarker => m !== null),
);

/** What DrawIO paints, by marker: an `open` arrow is never filled, whatever `endFill` says. */
const EXPECTED_FILLED: Record<string, boolean> = {
  "diamondThin-filled-10": true,
  "diamondThin-hollow-10": false,
  "oval-filled": true,
  "block-filled": true,
  "block-hollow": false,
  "open-filled": false,
  "open-hollow": false,
  "openAsync-hollow": false,
};

describe("ArchiMate line markers", () => {
  it("has a drawing for exactly the markers the relationship table uses", () => {
    expect(Object.keys(ARCHIMATE_MARKERS).sort()).toEqual(
      [...new Set(TABLE_MARKERS.map(archimateMarkerKey))].sort(),
    );
    expect(Object.keys(ARCHIMATE_MARKERS).sort()).toEqual(Object.keys(EXPECTED_FILLED).sort());
  });

  it.each(Object.keys(EXPECTED_FILLED))("%s is painted as DrawIO paints it", (key) => {
    const marker = ARCHIMATE_MARKERS[key];
    expect(marker.filled).toBe(EXPECTED_FILLED[key]);
    for (const p of marker.prims) {
      expectWhitelisted(p, key);
      expect(p.fill).toBe(marker.filled ? "ink" : "none");
      expect(p.stroke).toBe("ink");
    }
  });

  it.each(Object.keys(EXPECTED_FILLED))("%s is drawn in the terminal's frame, pointing along +x", (key) => {
    const marker = ARCHIMATE_MARKERS[key];
    expect(marker.tip).toEqual([0, 0]);
    expect(marker.lineEnd[1]).toBe(0);
    expect(marker.lineEnd[0]).toBeLessThanOrEqual(0);
    const boxes = marker.prims.map(bbox);
    const [minX, minY, maxX, maxY] = [
      Math.min(...boxes.map((b) => b[0])),
      Math.min(...boxes.map((b) => b[1])),
      Math.max(...boxes.map((b) => b[2])),
      Math.max(...boxes.map((b) => b[3])),
    ];
    // It reaches the terminal (an oval is centred on it) and lies behind it, on the line.
    expect(maxX).toBeGreaterThan(-1.5);
    expect(maxX).toBeLessThanOrEqual(3);
    expect(minX).toBeLessThan(0);
    expect(minY).toBeLessThan(0);
    if (key !== "openAsync-hollow") expect(maxY).toBe(-minY);
    // DrawIO stops the line where the marker begins, never in front of the terminal.
    expect(marker.lineEnd[0]).toBeGreaterThanOrEqual(minX);
  });

  it("is as long as its size says: 10 for the diamonds, DrawIO's default 6 for the rest", () => {
    const length = (key: string) => {
      const boxes = ARCHIMATE_MARKERS[key].prims.map(bbox);
      return Math.max(...boxes.map((b) => b[2])) - Math.min(...boxes.map((b) => b[0]));
    };
    for (const key of ["diamondThin-filled-10", "diamondThin-hollow-10"]) {
      expect(length(key)).toBeGreaterThanOrEqual(10);
      expect(length(key)).toBeLessThanOrEqual(12);
    }
    for (const key of ["block-filled", "block-hollow", "open-filled", "open-hollow", "openAsync-hollow", "oval-filled"]) {
      expect(length(key)).toBeGreaterThanOrEqual(6);
      expect(length(key)).toBeLessThanOrEqual(8);
    }
  });

  it("draws a hollow and a filled marker of one arrow with the same geometry", () => {
    for (const [a, b] of [
      ["diamondThin-filled-10", "diamondThin-hollow-10"],
      ["block-filled", "block-hollow"],
      ["open-filled", "open-hollow"],
    ]) {
      expect(ARCHIMATE_MARKERS[a].prims.map((p) => p.attrs)).toEqual(ARCHIMATE_MARKERS[b].prims.map((p) => p.attrs));
    }
    // ...and the arrows differ from each other.
    expect(ARCHIMATE_MARKERS["block-filled"].prims[0].attrs).not.toEqual(ARCHIMATE_MARKERS["open-filled"].prims[0].attrs);
    expect(ARCHIMATE_MARKERS["oval-filled"].prims[0].tag).toBe("ellipse");
  });

  it.each(Object.keys(EXPECTED_FILLED))(
    "%s is written in path commands the dependency view can measure",
    (key) => {
      // `markerOverhang` (archimateSvg.ts) reads absolute M / L / Z only and throws
      // on anything else; a regenerated marker in other commands must fail here,
      // not draw a marker shifted on every line.
      for (const p of ARCHIMATE_MARKERS[key].prims) {
        const d = p.attrs.d;
        if (d === undefined) continue;
        const commands = String(d).match(/[A-Za-z]/g) ?? [];
        expect(commands.length).toBeGreaterThan(0);
        for (const c of commands) expect([key, c, MARKER_PATH_COMMANDS.has(c)]).toEqual([key, c, true]);
      }
      expect(() => markerOverhang(ARCHIMATE_MARKERS[key])).not.toThrow();
    },
  );
});

describe("ArchiMate line dashes", () => {
  const lines = Object.values(ARCHIMATE_RELATIONSHIPS).map((def) => def.line);

  it("has a dash for exactly the line patterns the relationship table uses", () => {
    expect(Object.keys(ARCHIMATE_LINE_DASHES).sort()).toEqual(
      [...new Set(lines.map(archimateLinePatternKey))].sort(),
    );
    expect(Object.keys(ARCHIMATE_LINE_DASHES).sort()).toEqual(["1 4", "6 4", "default", "solid"]);
  });

  it("is DrawIO's own array: none when solid, the pattern itself when one is named", () => {
    expect(ARCHIMATE_LINE_DASHES.solid).toBeNull();
    for (const line of lines.filter((l) => l.dashPattern)) {
      expect(ARCHIMATE_LINE_DASHES[archimateLinePatternKey(line)]).toBe(line.dashPattern);
    }
    // Realization's plain `dashed=1` is DrawIO's default dash.
    expect(ARCHIMATE_LINE_DASHES.default).toBe("3 3");
    expect(ARCHIMATE_LINE_DASHES[archimateLinePatternKey(ARCHIMATE_RELATIONSHIPS.realization.line)]).toBe("3 3");
  });
});
