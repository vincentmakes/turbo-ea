import { memo } from "react";
import type { ArchimateElementId } from "@/lib/archimate";
import { ARCHIMATE_NODE_SHAPES, ARCHIMATE_NODE_SIZE } from "@/lib/archimateNodeShapes";
import { archimatePrimitive as primitive } from "./archimateSvg";
import {
  archimateOutlineFill,
  archimatePaint,
  crispOffset,
  type ArchimateOutline,
} from "./ldvViewModel";

/** DrawIO drew the glyphs a half-pixel off the grid; they keep that offset. */
const GLYPH_OFFSET = 0.5;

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
        // Behind the card's content; the card root isolates, so not behind the card.
        zIndex: -1,
        overflow: "visible",
        pointerEvents: "none",
      }}
    >
      {primitive(
        o,
        // Stryker disable next-line StringLiteral: a React key, which reaches neither the DOM nor any output
        "outline",
        {
          fill: archimateOutlineFill(o.fill, element),
          // Every outline is inked (archimateNodeShapes.test.ts), so its stroke is the card's state.
          stroke: outline.stroke,
          strokeWidth: outline.strokeWidth,
          dash: outlineDash,
        },
        crispOffset(outline.strokeWidth),
      )}
      {shape.glyph.map((g, i) =>
        primitive(
          g,
          // Stryker disable next-line StringLiteral: a React key, which reaches neither the DOM nor any output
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
