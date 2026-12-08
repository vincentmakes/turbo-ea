import { createElement, type ReactElement } from "react";
import type {
  ArchimateGeometryAttr,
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
