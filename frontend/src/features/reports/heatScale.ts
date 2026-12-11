/**
 * The continuous heat scales the Capability Map and Process Map paint a cell
 * with: each runs from a pale end (no value) to a deep end (the largest value)
 * and a cell's shade is the straight mix of the two at its share of the range.
 * The ends are design tokens, so a scale re-tunes with the palette rather than
 * carrying its own colour arithmetic.
 *
 * A scale is a pair, one per theme (UI_GUIDELINES.md §3.18). A heat cell carries
 * text, so the dark scales stay dark from end to end and white ink holds on
 * every step: they start at the dark paper (or the chart ramp's navy) and stop
 * at the brand blue, not at the pale blue a chart with no text on it ends on.
 */
import { alpha, type PaletteMode, type Theme } from "@mui/material/styles";
import { WASH_UNDER_DARK_INK, inkOn, washOn } from "@/lib/color";
import {
  CHART_SEQUENTIAL,
  RAG_COLORS,
  SEVERITY_COLORS,
  STATUS_COLORS,
  brand,
  surface,
} from "@/theme/tokens";

export const HEAT_SCALES = {
  light: {
    /** A count or an amount, where more is simply more — the sequential blue. */
    amount: CHART_SEQUENTIAL.light,
    /** Risk, where more is worse: paper to the critical red. */
    risk: [surface.light.paper, SEVERITY_COLORS.critical],
    /** Maturity or automation, where more is better: paper to the healthy green. */
    better: [surface.light.paper, RAG_COLORS.green],
  },
  dark: {
    amount: [CHART_SEQUENTIAL.dark[0], brand.primary],
    risk: [surface.dark.paper, SEVERITY_COLORS.critical],
    better: [surface.dark.paper, RAG_COLORS.green],
  },
} as const;

export type HeatScale = keyof (typeof HEAT_SCALES)["light"];

/** A cell with nothing to measure (every value equal, or none at all). */
export const HEAT_EMPTY = alpha(STATUS_COLORS.neutral, 0.1);

/** `#rgb` or `#rrggbb` as its three channels. */
function channels(hex: string): [number, number, number] {
  const digits =
    hex.length === 4
      ? hex
          .slice(1)
          .split("")
          .map((d) => d + d)
          .join("")
      : hex.slice(1, 7);
  return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16)) as [number, number, number];
}

/** The colour `ratio` (0 → `from`, 1 → `to`) of the way between two hex colours, as `#rrggbb`. */
export function mixHex(from: string, to: string, ratio: number): string {
  const a = channels(from);
  const b = channels(to);
  return `#${a
    .map((v, i) =>
      Math.round(v + (b[i] - v) * ratio)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** A cell's shade on `scale` at `ratio` (0 palest … 1 deepest), in the theme's `mode`. */
export function heatShade(scale: HeatScale, ratio: number, mode: PaletteMode): string {
  const [from, to] = HEAT_SCALES[mode][scale];
  return mixHex(from, to, ratio);
}

/**
 * What sits on a heat cell painted `fill`: the `ink` of its text and the `chip`
 * background of a chip or badge on it, whose text is that same ink.
 *
 * A shade is an opaque fill and decides both itself (`inkOn`, `washOn`).
 * `HEAT_EMPTY` is a wash: the card's paper shows through it, so the theme owns
 * the text and the chip is a wash of that paper. A fixed dark ink there was
 * dark on dark in the dark theme (#1522).
 */
export function heatInk(fill: string, theme: Theme): { ink: string; chip: string } {
  const chip = washOn(fill);
  if (chip) return { ink: inkOn(fill), chip };
  return {
    ink: theme.palette.text.primary,
    chip: alpha(theme.palette.background.paper, WASH_UNDER_DARK_INK),
  };
}
