import { createElement, memo, type ReactElement } from "react";
import type { ArchimateElementId } from "@/lib/archimate";
import {
  ARCHIMATE_NODE_SHAPES,
  ARCHIMATE_NODE_SIZE,
  type ArchimateGeometryAttr,
  type ArchimatePrimitiveTag,
  type ArchimateShapePrimitive,
} from "@/lib/archimateNodeShapes";
import {
  archimateOutlineFill,
  archimatePaint,
  crispOffset,
  type ArchimateOutline,
} from "./ldvViewModel";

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

/** DrawIO drew the glyphs a half-pixel off the grid; they keep that offset. */
const GLYPH_OFFSET = 0.5;

function primitive(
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

interface Props {
  element: ArchimateElementId;
  outline: ArchimateOutline;
}

/**
 * A card drawn as its ArchiMate element: the stencil's outline and glyph, as
 * the pinned DrawIO draws them (`lib/archimateNodeShapes.ts`, generated), in
 * one inline `<svg>` laid over the whole card behind its text.
 *
 * Built from the primitive table with `createElement` over a tag and attribute
 * whitelist — never from markup — and painted from theme tokens at render
 * time: the table names paint roles, not colours. The outline takes the card's
 * state (`archimateOutline`); the glyph is always ink.
 *
 * Crispness: the outline moves half a pixel when its stroke width is odd
 * (`crispOffset`), so a 1px ink line lands on one device pixel at 100 % zoom and
 * a 2px state line on two; the glyph keeps DrawIO's own half-pixel offset.
 */
function ArchimateNodeShape({ element, outline }: Props) {
  const shape = ARCHIMATE_NODE_SHAPES[element];
  const { w, h } = ARCHIMATE_NODE_SIZE;
  const o = shape.outline;
  const outlineDash = outline.dash ?? o.dash;
  return (
    <svg
      data-archimate-element={element}
      aria-hidden
      width="100%"
      height="100%"
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        overflow: "visible",
        pointerEvents: "none",
      }}
    >
      {primitive(
        o,
        "outline",
        {
          fill: archimateOutlineFill(o.fill, element),
          stroke: o.stroke === "none" ? "none" : outline.stroke,
          strokeWidth: outline.strokeWidth,
          dash: outlineDash,
        },
        crispOffset(outline.strokeWidth),
      )}
      {shape.glyph.map((g, i) =>
        primitive(
          g,
          `glyph-${i}`,
          {
            fill: archimatePaint(g.fill, element),
            stroke: archimatePaint(g.stroke, element),
            strokeWidth: g.strokeWidth ?? 1,
            dash: g.dash,
          },
          GLYPH_OFFSET,
        ),
      )}
    </svg>
  );
}

export default memo(ArchimateNodeShape);
