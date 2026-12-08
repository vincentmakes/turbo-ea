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

/** The x coordinates a primitive reaches, read from its geometry: its box for
 *  the shapes with one, every other number of a path or point list (the
 *  generated data writes absolute coordinate pairs only). */
function primitiveXs(prim: ArchimateShapePrimitive): number[] {
  const n = (k: keyof ArchimateShapePrimitive["attrs"]) => Number(prim.attrs[k] ?? 0);
  switch (prim.tag) {
    case "ellipse":
      return [n("cx") - n("rx"), n("cx") + n("rx")];
    case "circle":
      return [n("cx") - n("r"), n("cx") + n("r")];
    case "rect":
      return [n("x"), n("x") + n("width")];
    case "line":
      return [n("x1"), n("x2")];
    default: {
      const nums = String(prim.attrs.d ?? prim.attrs.points ?? "").match(/-?\d+(?:\.\d+)?/g) ?? [];
      return nums.filter((_, i) => i % 2 === 0).map(Number);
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
