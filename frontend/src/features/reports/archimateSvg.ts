import { createElement, type ReactElement } from "react";
import type {
  ArchimateGeometryAttr,
  ArchimateMarkerShape,
  ArchimatePrimitiveTag,
  ArchimateShapePrimitive,
} from "@/lib/archimateNodeShapes";

/**
 * The one way the dependency view puts generated ArchiMate geometry on the
 * page: the card stencils (`ArchimateNodeShape`) and the line markers
 * (`LdvArchimateMarkers`).
 */

/** The only elements a stencil may draw: anything else in the data is skipped. */
const TAGS: ReadonlySet<ArchimatePrimitiveTag> = new Set([
  "rect",
  "path",
  "ellipse",
  "circle",
  "line",
  "polyline",
  "polygon",
]);

/** The only geometry attributes a primitive may carry onto the page. */
const ATTRS: ReadonlySet<ArchimateGeometryAttr> = new Set([
  "x",
  "y",
  "width",
  "height",
  "rx",
  "ry",
  "cx",
  "cy",
  "r",
  "x1",
  "y1",
  "x2",
  "y2",
  "d",
  "points",
]);

/**
 * One primitive of the generated ArchiMate geometry as an SVG element, built
 * with `createElement` over a tag and attribute whitelist (never from markup)
 * and painted with the colours given. Null for a tag outside the whitelist.
 */
export function archimatePrimitive(
  prim: ArchimateShapePrimitive,
  key: string,
  paint: { fill: string; stroke: string; strokeWidth: number; dash: string | undefined },
  offset: number,
): ReactElement | null {
  if (!TAGS.has(prim.tag)) return null;
  const props: Record<string, string | number | undefined> = { key };
  for (const [name, value] of Object.entries(prim.attrs)) {
    if (ATTRS.has(name as ArchimateGeometryAttr)) props[name] = value;
  }
  props.fill = paint.fill;
  props.stroke = paint.stroke;
  props.strokeWidth = paint.strokeWidth;
  props.strokeDasharray = paint.dash;
  props.strokeLinecap = prim.linecap;
  props.strokeLinejoin = prim.linejoin;
  if (offset) props.transform = `translate(${offset} ${offset})`;
  return createElement(prim.tag, props);
}

/** The path commands {@link markerOverhang} can read: absolute moveto, lineto
 *  and closepath, the only ones the generator writes into a marker. */
export const MARKER_PATH_COMMANDS: ReadonlySet<string> = new Set(["M", "L", "Z"]);

/** One SVG number: sign, digits with an optional fraction or a bare fraction,
 *  optional exponent ("-1", "2.", ".5", "1e-3"). */
const NUMBER = "[-+]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][-+]?\\d+)?";
const PATH_TOKEN = new RegExp(`[A-Za-z]|${NUMBER}`, "g");
const NUMBER_TOKEN = new RegExp(`^${NUMBER}$`);

/** Every token of path data or a point list (commands and numbers), or an
 *  error naming the text when anything but separators is left between them. */
function geometryTokens(text: string): string[] {
  const rest = text.replace(PATH_TOKEN, "").replace(/[\s,]/g, "");
  if (rest) throw new Error(`unreadable ArchiMate marker geometry: "${text}"`);
  return text.match(PATH_TOKEN) ?? [];
}

/** The x coordinates of a list of numbers read as (x, y) pairs. */
function pairXs(nums: readonly string[], text: string): number[] {
  if (nums.length % 2 !== 0) throw new Error(`odd coordinate count in "${text}"`);
  return nums.filter((_, i) => i % 2 === 0).map(Number);
}

/** The x coordinates path data reaches, read command by command. Only
 *  {@link MARKER_PATH_COMMANDS} are understood; any other command (relative,
 *  curve, arc, H / V) throws, so geometry this cannot measure is never
 *  measured wrong. */
function pathXs(d: string): number[] {
  const segments: { command: string; args: string[] }[] = [];
  for (const token of geometryTokens(d)) {
    if (NUMBER_TOKEN.test(token)) {
      const current = segments[segments.length - 1];
      if (!current) throw new Error(`path data must start with a command: "${d}"`);
      current.args.push(token);
      continue;
    }
    if (!MARKER_PATH_COMMANDS.has(token)) {
      throw new Error(`unsupported path command "${token}" in ArchiMate marker "${d}"`);
    }
    segments.push({ command: token, args: [] });
  }
  return segments.flatMap(({ command, args }) => {
    if (command === "Z") {
      if (args.length) throw new Error(`Z takes no coordinates in "${d}"`);
      return [];
    }
    if (args.length === 0) throw new Error(`${command} without coordinates in "${d}"`);
    return pairXs(args, d);
  });
}

/** The x coordinates a primitive reaches, for {@link markerOverhang}, which
 *  wants only the largest: the right edge of the shapes with a box (a radius
 *  or width is never negative in SVG), the x of every point of a line, path or
 *  point list. */
function primitiveXs(prim: ArchimateShapePrimitive): number[] {
  const n = (k: keyof ArchimateShapePrimitive["attrs"]) => Number(prim.attrs[k] ?? 0);
  switch (prim.tag) {
    case "ellipse":
      return [n("cx") + n("rx")];
    case "circle":
      return [n("cx") + n("r")];
    case "rect":
      return [n("x") + n("width")];
    case "line":
      return [n("x1"), n("x2")];
    case "path":
      return pathXs(String(prim.attrs.d ?? ""));
    default: {
      const points = String(prim.attrs.points ?? "");
      const tokens = geometryTokens(points);
      if (!tokens.every((t) => NUMBER_TOKEN.test(t))) {
        throw new Error(`a point list holds numbers only: "${points}"`);
      }
      return pairXs(tokens, points);
    }
  }
}

/**
 * How far a marker reaches PAST its tip, towards the card (px, in the
 * geometry's own units). Every arrow and diamond ends at its tip, so 0; a
 * marker centred on its terminal — Assignment's ball (`oval`, radius 3) — is
 * half beyond it, and React Flow paints cards over edges, so that half would
 * be hidden under the card. The marker is drawn moved back by this much, so
 * its foremost point, not its centre, touches the outline.
 */
export function markerOverhang(shape: ArchimateMarkerShape): number {
  const reach = Math.max(...shape.prims.flatMap(primitiveXs));
  return Math.max(0, reach - shape.tip[0]);
}
