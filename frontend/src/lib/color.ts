/**
 * Small pure color helpers — hex validation, WCAG contrast, and the two
 * readability helpers every card-type/tag color consumer must use
 * (`readableTextColor` for text painted ON the color, `readableTypeColor`
 * for the color used AS an accent against the theme paper). Card-type and
 * tag colors are admin-editable, so no hardcoded `#fff` text or raw accent
 * can be assumed readable.
 *
 * Translucent tints (hover/active/divider alphas) are derived with MUI's
 * `alpha()` from `@mui/material/styles`; do not reimplement that here.
 */

import { alpha, darken, lighten, type Theme } from "@mui/material/styles";

import { CATEGORICAL_COLORS, SCREEN_INK } from "@/theme/tokens";

export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * Colour for a value the metamodel left uncoloured, by its position within the
 * ordered set it belongs to.
 *
 * Assigning by position rather than by hashing the key is deliberate: the
 * values of one set are read side by side — in a matrix legend, or as a column
 * of group headers — so what matters is that NEIGHBOURS look different. A hash
 * gives two of four values near-identical reds often enough to matter.
 */
export function categoricalColor(index: number): string {
  return CATEGORICAL_COLORS[index % CATEGORICAL_COLORS.length];
}

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOR_RE.test(value);
}

/** sRGB channel (0-255) → linearized value per WCAG 2.x. */
function linearize(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance of a #rrggbb color. */
export function relativeLuminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

/**
 * WCAG contrast ratio between two #rrggbb colors (1..21).
 * Returns 1 for invalid input so callers never divide by garbage.
 */
export function contrastRatio(hexA: string, hexB: string): number {
  if (!isHexColor(hexA) || !isHexColor(hexB)) return 1;
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  const [lighter, darker] = la >= lb ? [la, lb] : [lb, la];
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Black or white text for a given (admin-editable) background color.
 *
 * Deliberately biased toward white rather than picking the mathematically
 * higher contrast: the default card-type palette is mid-toned (Application
 * `#0f7eb5` has ~4.5:1 vs white but ~4.7:1 vs black) and has always rendered
 * white text, so a pure max-contrast pick would flip half the defaults to
 * black for no legibility gain. The 0.6 luminance cutoff keeps EVERY seed
 * color — including Provider orange `#ffa31f` (~0.48) — on white text, and
 * flips to black only for genuinely light colors (pale ArchiMate yellows,
 * light greens/greys, ~0.7+) where white text is unreadable. Invalid input
 * falls back to white — the historical hardcoded default — so legacy non-hex
 * values render as before.
 */
export function readableTextColor(bg: string): "#ffffff" | "#000000" {
  if (!isHexColor(bg)) return "#ffffff";
  return relativeLuminance(bg) <= 0.6 ? "#ffffff" : "#000000";
}

/** The contrast body text must reach on what it sits on (WCAG AA). */
export const TEXT_CONTRAST_MIN = 4.5;

const WHITE = "#ffffff";
const BLACK = "#000000";

/**
 * The ink for text on a fill the component paints itself (a heat step, a token
 * hue): the fill decides it, never the theme and never the value behind the
 * fill. UI_GUIDELINES.md §3.18.
 *
 * The first of the soft dark ink (`SCREEN_INK.onLightFill`) and white to reach
 * `TEXT_CONTRAST_MIN`, so a pale fill reads as it always has and a deep one
 * takes white. A mid-tone neither clears (the middle of a ramp) takes whichever
 * of black and white contrasts more: one of the two is always above 4.5:1.
 *
 * Only an opaque `#rrggbb` fill has an ink of its own. A translucent wash shows
 * the surface under it, so its text belongs to that surface: anything else
 * answers `"inherit"`, the text colour of the theme surface it is drawn on.
 */
export function inkOn(fill: string): string {
  if (!isHexColor(fill)) return "inherit";
  if (contrastRatio(SCREEN_INK.onLightFill, fill) >= TEXT_CONTRAST_MIN) {
    return SCREEN_INK.onLightFill;
  }
  if (contrastRatio(WHITE, fill) >= TEXT_CONTRAST_MIN) return WHITE;
  return contrastRatio(WHITE, fill) >= contrastRatio(BLACK, fill) ? WHITE : BLACK;
}

/** How strongly `washOn` lightens a fill under dark ink, and darkens one under white ink. */
export const WASH_UNDER_DARK_INK = 0.7;
export const WASH_UNDER_WHITE_INK = 0.3;

/**
 * The background of a chip or badge sitting on a painted fill, whose text is
 * that fill's `inkOn`: a wash that moves the fill AWAY from its ink (white
 * under a dark ink, black under white), so the chip's text always contrasts at
 * least as much as the text beside it. Never `alpha(white, …)` with inherited
 * text: that is white on white in the dark theme (#1522).
 *
 * A fill with no ink of its own (see `inkOn`) has no wash either: `undefined`,
 * and the caller washes with the theme surface instead.
 */
export function washOn(fill: string): string | undefined {
  if (!isHexColor(fill)) return undefined;
  return inkOn(fill) === WHITE
    ? alpha(BLACK, WASH_UNDER_WHITE_INK)
    : alpha(WHITE, WASH_UNDER_DARK_INK);
}

/**
 * Returns a card-type color that reads cleanly as an ACCENT (border, caption,
 * icon) against the active theme's paper. The seed palette is tuned for
 * white-ish backgrounds, and admins can now pick arbitrary colors, so both
 * directions need a luminance-gated adjustment:
 *
 * - dark theme: dark colors (navy, purple) fall below 4.5:1 on dark paper and
 *   are lightened; already-light colors pass through — blanket lightening
 *   washed pale admin colors out to near-white.
 * - light theme: near-white colors (e.g. ArchiMate pale yellows) vanish on
 *   white paper and are darkened slightly; everything else passes through
 *   untouched, so the default palette renders exactly as before.
 */
export function readableTypeColor(hex: string, isDark: boolean): string {
  if (!isHexColor(hex)) return hex;
  const lum = relativeLuminance(hex);
  if (isDark) return lum < 0.35 ? lighten(hex, 0.45) : hex;
  return lum > 0.8 ? darken(hex, 0.25) : hex;
}

/** The palette colours that carry `light` / `main` / `dark` steps. */
export type PaletteInkColor = "primary" | "secondary" | "success" | "error" | "warning" | "info";

/**
 * The step of a theme palette colour that reads as TEXT on the paper, or on a
 * faint tint of that colour over the paper: the `dark` step on the light
 * paper, the `light` step on the dark one. Use it as an `sx` value
 * (`color: paletteInk("success")`) wherever a caption was written in
 * `"success.dark"`: that step is darker than `main`, so on the dark paper it
 * sinks further (the dark theme's `primary.dark` sits at 3.2:1 on its own tint).
 */
export function paletteInk(color: PaletteInkColor): (theme: Theme) => string {
  return (theme) => theme.palette[color][theme.palette.mode === "dark" ? "light" : "dark"];
}

/**
 * Mix a hex colour toward white by a factor (0-1), for a faint background
 * tint of something that already has a colour of its own.
 *
 * Lives here rather than in the diagram shapes module that first needed it,
 * because a second caller — the plate behind a card logo — wanted exactly the
 * same wash and a private copy would have been free to drift from it.
 */
export function tint(hex: string, factor = 0.88): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const t = (v: number) =>
    Math.round(v + (255 - v) * factor)
      .toString(16)
      .padStart(2, "0");
  return `#${t(r)}${t(g)}${t(b)}`;
}
