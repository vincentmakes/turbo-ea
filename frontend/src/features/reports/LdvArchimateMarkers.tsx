import { memo } from "react";
import { archimateMarkerKey, type ArchimateMarker } from "@/lib/archimate";
import {
  ARCHIMATE_MARKERS,
  type ArchimateMarkerShape,
  type ArchimatePaintRole,
  type ArchimateShapePrimitive,
} from "@/lib/archimateNodeShapes";
import { archimatePrimitive, markerOverhang } from "./archimateSvg";

/**
 * How much larger than DrawIO's 1px-line geometry a marker is drawn. The
 * view's lines are 1.2px idle and 2px when lit, and at the geometry's own
 * size a block arrow (7 × 7) and an aggregation diamond (11 × 6.4) were hard
 * to tell apart at fit-to-screen zoom. Uniform, so every shape keeps DrawIO's
 * proportions; the stroke is divided back out so it stays the line's width.
 */
const LDV_ARCHIMATE_MARKER_SCALE = 1.4;

/** One end of a line: where the marker's tip goes and the direction (degrees)
 *  in which the line runs into that terminal (`markerAngle`). */
export interface LdvMarkerPlacement {
  x: number;
  y: number;
  angle: number;
}

interface Props {
  atStart: ArchimateMarker | null;
  atEnd: ArchimateMarker | null;
  start: LdvMarkerPlacement;
  end: LdvMarkerPlacement;
  /** The line's colour as it is drawn now (idle, lit, severed, planned, ended). */
  color: string;
  /** The opaque colour a hollow closed marker is filled with, so the line
   *  beneath it (never shortened) does not show through. */
  backdrop: string;
  /** The line's stroke width now, which the marker's own stroke matches. */
  strokeWidth: number;
  /** The line's stroke opacity, if it is faded (a planned / ended relation). */
  opacity?: number;
}

/** Whether a primitive encloses an area, so a hollow one needs the backdrop:
 *  a closed path (ending in `Z`) or a shape such as the oval. The markers'
 *  open arrows are paths left open. */
function encloses(prim: ArchimateShapePrimitive): boolean {
  return prim.tag !== "path" || String(prim.attrs.d).endsWith("Z");
}

/** The colour a paint role takes on a marker. */
function paint(role: ArchimatePaintRole, color: string): string {
  return role === "ink" ? color : "none";
}

/**
 * The marker drawn at one end. Filled shapes are filled with the line's
 * colour; closed hollow ones (Realization's and Specialization's triangle,
 * Aggregation's diamond) with the opaque backdrop; open ones (Serving, Access,
 * Influence, directed Association) are strokes only.
 */
function MarkerAt({
  marker,
  at,
  color,
  backdrop,
  strokeWidth,
  opacity,
}: {
  marker: ArchimateMarker;
  at: LdvMarkerPlacement;
} & Pick<Props, "color" | "backdrop" | "strokeWidth" | "opacity">) {
  // Every marker of the relationship table has a drawing (archimateNodeShapes.test.ts).
  const shape: ArchimateMarkerShape = ARCHIMATE_MARKERS[archimateMarkerKey(marker)];
  const [tx, ty] = shape.tip;
  const back = markerOverhang(shape);
  const s = LDV_ARCHIMATE_MARKER_SCALE;
  return (
    <g
      data-archimate-marker={archimateMarkerKey(marker)}
      transform={`translate(${at.x} ${at.y}) rotate(${at.angle}) scale(${s}) translate(${-tx - back} ${-ty})`}
      style={{ pointerEvents: "none" }}
    >
      {shape.prims.map((prim, i) => {
        const fill = paint(prim.fill, color);
        const hollow = fill === "none" && encloses(prim);
        const el = archimatePrimitive(
          prim,
          // Stryker disable next-line StringLiteral: a React key, which reaches neither the DOM nor any output
          `p${i}`,
          {
            fill: hollow ? backdrop : fill,
            stroke: paint(prim.stroke, color),
            strokeWidth: strokeWidth / s,
            dash: undefined,
          },
          0,
        );
        // The backdrop stays opaque on a faded line, or the line would show
        // through the hollow marker; only the line's own paint fades.
        return opacity === undefined ? (
          el
        ) : (
          // Stryker disable next-line StringLiteral: a React key, which reaches neither the DOM nor any output
          <g key={`p${i}`} strokeOpacity={opacity} fillOpacity={hollow ? 1 : opacity}>
            {el}
          </g>
        );
      })}
    </g>
  );
}

/**
 * The ArchiMate relationship ends of one Layered Dependency View line, painted
 * as explicit SVG at the line's live endpoints — no `<marker>` defs, so the
 * markers recolour with the line on hover and come through PNG / SVG image
 * export as drawn. The geometry is the pinned DrawIO's
 * (`ARCHIMATE_MARKERS`, drawn for a line running along +x into its terminal),
 * placed with `translate · rotate · scale · translate(-tip)`, moved back by
 * {@link markerOverhang} so no marker reaches under the card it touches.
 */
function LdvArchimateMarkers({ atStart, atEnd, start, end, ...paintProps }: Props) {
  return (
    <>
      {atStart && <MarkerAt marker={atStart} at={start} {...paintProps} />}
      {atEnd && <MarkerAt marker={atEnd} at={end} {...paintProps} />}
    </>
  );
}

export default memo(LdvArchimateMarkers);
