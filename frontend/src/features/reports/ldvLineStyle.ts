/**
 * Connection-line styles for the Layered Dependency View.
 *
 * The idle look of a relation line is a user preference (View options →
 * Relations), but the set is deliberately a small named list rather than a
 * free-form dash length: in ArchiMate, UML and C4 a line's style is meaningful
 * vocabulary, so a landscape stays readable only while everyone draws from the
 * same short list. Hover and "severed" keep their own fixed styles — they are
 * states, not preferences.
 *
 * Pure module (no React) so the precedence is unit-testable: `LdvEdgeComponent`
 * is not exported and React Flow cannot mount under jsdom.
 */

import {
  archimateLinePatternKey,
  type ArchimateRelationshipDef,
} from "@/lib/archimate";
import { ARCHIMATE_LINE_DASHES } from "@/lib/archimateNodeShapes";

export type LdvEdgeLineStyle = "solid" | "dotted" | "dashed" | "longDash";

export const LDV_LINE_STYLES: readonly LdvEdgeLineStyle[] = [
  "solid",
  "dotted",
  "dashed",
  "longDash",
] as const;

/** SVG stroke properties for a line style. */
export interface LdvStroke {
  /** `undefined` renders a plain line. */
  strokeDasharray?: string;
  strokeLinecap?: "butt" | "round";
  /** `undefined` renders the line at full strength. */
  strokeOpacity?: number;
}

/**
 * Idle appearance per style. The dotted preset pairs a very short dash with a
 * ROUND linecap — that is what makes it read as dots; the same array with the
 * default butt cap renders tiny rectangles. Values are tuned for the 1.2px
 * idle stroke and stay coarse enough to survive PNG rasterisation.
 */
const IDLE_STROKE: Record<LdvEdgeLineStyle, LdvStroke> = {
  solid: {},
  dotted: { strokeDasharray: "1 4", strokeLinecap: "round" },
  dashed: { strokeDasharray: "5 3" },
  longDash: { strokeDasharray: "12 5" },
};

/** One endpoint is retired at the viewed date — a state, so it keeps its own
 *  dash regardless of the chosen style (it is also drawn in the error colour). */
const SEVERED_STROKE: LdvStroke = { strokeDasharray: "3 3" };

/**
 * A relation that is not in effect at the viewed date by its own dates — a
 * state, like severed, so it keeps its own look whatever the chosen idle style
 * and on hover. Not by dashes alone: the idle style is itself a dash pattern a
 * reader may have picked, so these lines are also faded (and drawn in their
 * own colour by `edgeColors`). Planned is a dash-dot, "on its way"; ended a
 * fine round dot, fainter still, "what was".
 */
const RELATION_STATE_OPACITY = { planned: 0.7, ended: 0.5 } as const;

function relationStateStroke(state: "planned" | "ended"): LdvStroke {
  return state === "planned"
    ? { strokeDasharray: "8 3 2 3", strokeOpacity: RELATION_STATE_OPACITY.planned }
    : {
        strokeDasharray: "1 3",
        strokeLinecap: "round",
        strokeOpacity: RELATION_STATE_OPACITY.ended,
      };
}

/**
 * The ArchiMate line patterns that need a ROUND cap to read as drawn: Access's
 * `1 4` is a run of dots, and with the default butt cap a 1-unit dash on a
 * 1.2px line is a speck the eye loses. The longer dashes (`3 3`, `6 4`) read
 * as dashes with the plain cap, as DrawIO draws them.
 */
const ROUND_CAP_PATTERNS: ReadonlySet<string> = new Set(["1 4"]);

/**
 * Stroke for a line drawn as an ArchiMate relationship. Its dash is the
 * relationship's vocabulary (realization, access, influence and flow are
 * dashed by definition), so it holds in every state: severed, planned / ended
 * and hover show through the line's colour (`edgeColors`) and, for the
 * relation's own states, the same fade as an unmapped line — never through a
 * different dash.
 */
function archimateStroke(
  line: ArchimateRelationshipDef["line"],
  relationState: "planned" | "ended" | undefined,
): LdvStroke {
  const key = archimateLinePatternKey(line);
  const dash = ARCHIMATE_LINE_DASHES[key];
  return {
    ...(dash ? { strokeDasharray: dash } : {}),
    ...(ROUND_CAP_PATTERNS.has(key) ? { strokeLinecap: "round" as const } : {}),
    ...(relationState ? { strokeOpacity: RELATION_STATE_OPACITY[relationState] } : {}),
  };
}

/**
 * Stroke for one edge. Precedence — severed (one end retired: a state) beats
 * the relation's own state (planned / ended at the viewed date), which beats
 * hover, which beats the user's idle style. Hovering always renders solid, so
 * the highlight reads the same whichever idle style is in force. A line drawn
 * as an ArchiMate relationship sits above all of them: its dash is notation.
 */
export function ldvEdgeStroke(
  style: LdvEdgeLineStyle | undefined,
  opts: {
    active?: boolean;
    severed?: boolean;
    relationState?: "planned" | "ended";
    /** The line is drawn as an ArchiMate relationship with this pattern: its
     *  dash wins over everything above (see `archimateStroke`). */
    archimateLine?: ArchimateRelationshipDef["line"];
  } = {},
): LdvStroke {
  if (opts.archimateLine) return archimateStroke(opts.archimateLine, opts.relationState);
  if (opts.severed) return SEVERED_STROKE;
  if (opts.relationState) return relationStateStroke(opts.relationState);
  if (opts.active) return {};
  return IDLE_STROKE[style ?? "dashed"] ?? IDLE_STROKE.dashed;
}
