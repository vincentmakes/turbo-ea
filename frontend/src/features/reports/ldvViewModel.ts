/**
 * What the Layered Dependency View decides, apart from how it draws it.
 *
 * `LayeredDependencyView.tsx` mounts React Flow, which jsdom cannot run, so
 * whatever lived inline in its node, edge and canvas components could only be
 * reached through a full render — and much of it never was. The rules are
 * here, each testable on its own; the component keeps the rendering.
 */

import type { CSSProperties } from "react";
import { alpha } from "@mui/material/styles";
import {
  ARCHIMATE_STENCIL_STROKE,
  LIFECYCLE_PHASE_COLORS,
  SCREEN_INK,
  STATUS_COLORS,
  TIMELINE_COLORS,
  brand,
  surface,
} from "@/theme/tokens";
import { MAX_CARD_LINES } from "@/lib/cardDisplayFields";
import { ARCHIMATE_ELEMENTS, fillForElement, type ArchimateElementId } from "@/lib/archimate";
import type { ArchimatePaintRole } from "@/lib/archimateNodeShapes";
import type { CardType, RelationType } from "@/types";
import type { ObstacleBounds } from "./ldvObstacles";
import type { LdvBackgroundStyle } from "./ldvDisplaySettings";
import type { TimelineChange } from "./timelineRange";
import { HIERARCHY_EDGE_TYPE } from "./layeredDependencyLayout";

/* ------------------------------------------------------------------ */
/*  Card (node)                                                        */
/* ------------------------------------------------------------------ */

/** The grey a card falls back to when its type colour is not `#rrggbb`. */
export const FALLBACK_TYPE_COLOR = STATUS_COLORS.neutral;

/** A type colour the tint maths can use: `#rrggbb`, else neutral grey. */
export function safeTypeColor(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : FALLBACK_TYPE_COLOR;
}

/**
 * The card's wash over its opaque paper: 12 % of the type colour in light
 * mode, 22 % in dark, and a faint 6 % on a proposed (not yet real) card.
 */
export function cardTint(color: string, isDark: boolean, proposed: boolean): string {
  return alpha(color, proposed ? 0.06 : isDark ? 0.22 : 0.12);
}

/** Lifecycle-phase → dot colour (hex, theme-independent), the app-wide phase palette. */
export const PHASE_DOT: Record<string, string> = LIFECYCLE_PHASE_COLORS;

/** The lifecycle dot's colour, or null when the card shows no phase. */
export function phaseDotColor(phase: string | null): string | null {
  return phase ? (PHASE_DOT[phase] ?? FALLBACK_TYPE_COLOR) : null;
}

/** Time travel: the future accent for a card arriving or planned, red for one retired. */
export function changeAccent(changeState: TimelineChange | undefined): string | null {
  if (changeState === "arriving" || changeState === "planned") return TIMELINE_COLORS.future;
  if (changeState === "retired") return STATUS_COLORS.error;
  return null;
}

/**
 * The card's border. A changing card wears its change colour, solid when it
 * is in the viewed date's landscape and dashed when it is not; a proposed card
 * is dashed in its own accent; anything else is a thin solid accent line.
 */
export function cardBorder(
  changeColor: string | null,
  present: boolean,
  proposed: boolean,
  accent: string,
): string {
  if (changeColor) return `2px ${present ? "solid" : "dashed"} ${changeColor}`;
  if (proposed) return `2px dashed ${accent}`;
  return `1.5px solid ${accent}`;
}

/**
 * The time-travel badge on a card drawn despite not being in the viewed
 * date's landscape: planned cards take the top edge (unless a NEW badge holds
 * it), retired ones the bottom-right. An arriving card is simply there.
 */
export function changeBadge(
  changeState: TimelineChange | undefined,
  present: boolean,
  proposed: boolean,
): { onTop: boolean; labelKey: string } | null {
  if (present || !changeAccent(changeState)) return null;
  return {
    onTop: changeState === "planned" && !proposed,
    labelKey:
      changeState === "planned" ? "dependency.plannedBadge" : "dependency.retiredBadge",
  };
}

/** The lifecycle dot's inset from the card's top-right corner. */
export const DOT_INSET = 6;
/** The dot's box: 9 px plus its 1.5 px border on each side. */
export const DOT_BOX = 9 + 1.5 * 2;
/**
 * The type icon's right offset when it sits on the top edge immediately left
 * of the dot, clearing it by 3 px. Computed rather than written as a literal
 * so the two can never drift apart.
 */
export const TYPE_ICON_RIGHT_BESIDE_DOT = DOT_INSET + DOT_BOX + 3;

/**
 * Where the type icon goes: top-left on a card with no logo; when a logo takes
 * that corner, top-right — beside the lifecycle dot only when one is drawn,
 * since reserving room for a missing dot would leave the icon floating.
 */
export function typeIconPlacement(
  hasLogo: boolean,
  hasDot: boolean,
): { left: number } | { right: number } {
  if (!hasLogo) return { left: 6 };
  return { right: hasDot ? TYPE_ICON_RIGHT_BESIDE_DOT : DOT_INSET };
}

// The logo tile in the card's top-left corner, and how far into that corner it
// tucks. Small and close in: the mark is an aid to recognition, not the card's
// subject — every pixel it takes is a pixel of name, since the text starts
// under it (see TEXT_TOP_WITH_LOGO).
export const LOGO_SIZE = 22;
export const LOGO_INSET = 4;

/**
 * Where the card's text starts when a logo is present: clear of the top band
 * the logo, the type icon and the lifecycle dot occupy. An ArchiMate card
 * hangs its text from the same band, which clears the element's glyph in the
 * top-right corner (drawn down to y = 20) at the card's full width.
 *
 * The alternative was the diagram's grammar — symmetric side gutters and a
 * wrapping label, keeping the name centred beside the mark. Measured on the
 * real card it makes long names WORSE: the gutters leave ~124px, which breaks
 * "Salesforce Customer Community" as "Salesforce / Customer…" — fewer
 * characters than the single cut line it replaced. A 200px card is too narrow
 * for a 14px name to share a line with anything. So the text takes the whole
 * width and starts under the band instead, which is what actually shows a long
 * name whole.
 *
 * A few pixels ABOVE the logo's bottom edge, not level with it: a line box is
 * taller than its glyphs, so half the difference sits above them as leading.
 * Offsetting by the box would push the letters visibly below the mark, where a
 * card with no logo has its name starting level with the bottom of the type
 * icon. This is the same relationship, measured in glyphs.
 *
 * 3 is the measured limit, not a guess: at 5 a full-width first line's
 * ascenders poked into the tile's bottom-left corner. The room comes out of
 * the logo instead — it is the mark that should shrink, not the name.
 */
export const TEXT_TOP_WITH_LOGO = LOGO_INSET + LOGO_SIZE - 3;

/* ------------------------------------------------------------------ */
/*  Card in ArchiMate notation                                         */
/* ------------------------------------------------------------------ */

/**
 * The one dash a changing or proposed ArchiMate card's outline wears. Long, so
 * it can never be mistaken for Grouping's own `3 3`: Grouping is dashed by
 * definition, and two built-in card types are drawn as it.
 */
export const ARCHIMATE_STATE_DASH = "8 4";

/** A stroke-dasharray that draws the outline solid, whatever the stencil says. */
export const ARCHIMATE_SOLID_DASH = "none";

/** How an ArchiMate card's outline is stroked. */
export interface ArchimateOutline {
  stroke: string;
  strokeWidth: number;
  /**
   * The outline's dash: `null` keeps the stencil's own (none on most
   * elements, `3 3` on Grouping); a string replaces it —
   * `ARCHIMATE_SOLID_DASH` or `ARCHIMATE_STATE_DASH`.
   */
  dash: string | null;
}

/**
 * The outline of a card drawn as an ArchiMate element. It mirrors
 * {@link cardBorder}: a changing card wears its change colour at 2px — solid
 * when it is in the viewed date's landscape (arriving), the long state dash
 * when it is not (planned, retired) — and a proposed card the state dash in
 * ink. Anything else is the stencil as DrawIO draws it: 1px ink, its own dash.
 */
export function archimateOutline(
  changeColor: string | null,
  present: boolean,
  proposed: boolean,
): ArchimateOutline {
  if (changeColor) {
    return {
      stroke: changeColor,
      strokeWidth: 2,
      dash: present ? ARCHIMATE_SOLID_DASH : ARCHIMATE_STATE_DASH,
    };
  }
  if (proposed) {
    return { stroke: ARCHIMATE_STENCIL_STROKE, strokeWidth: 2, dash: ARCHIMATE_STATE_DASH };
  }
  return { stroke: ARCHIMATE_STENCIL_STROKE, strokeWidth: 1, dash: null };
}

/**
 * The colour a stencil primitive's paint role stands for on `element`: its
 * layer's fill, the ink, or nothing. An element drawn without a fill
 * (Grouping) has no layer fill to give, so `layer` reads as paper there.
 */
export function archimatePaint(role: ArchimatePaintRole, element: ArchimateElementId): string {
  if (role === "ink") return ARCHIMATE_STENCIL_STROKE;
  if (role === "none") return "none";
  if (ARCHIMATE_ELEMENTS[element].noFill) return SCREEN_INK.paper;
  return fillForElement(element) ?? SCREEN_INK.paper;
}

/**
 * The outline's fill. An element drawn without a fill (Grouping) gets an
 * opaque paper backdrop instead of none: on the canvas a card is a solid
 * object — lines and the lane grid must not show through it — and its black
 * ink must stay visible on the dark theme.
 */
export function archimateOutlineFill(role: ArchimatePaintRole, element: ArchimateElementId): string {
  if (ARCHIMATE_ELEMENTS[element].noFill) return SCREEN_INK.paper;
  return archimatePaint(role, element);
}

/**
 * The offset that puts a stroke of `width` on whole device pixels at 100 %
 * zoom: an odd width centred on a whole coordinate straddles two pixels and
 * blurs, so it moves by half a pixel (DrawIO's own `translate(0.5,0.5)`); an
 * even width already covers whole pixels.
 */
export function crispOffset(width: number): number {
  return Math.round(width) % 2 === 1 ? 0.5 : 0;
}

/** Everything that differs between a house card and an ArchiMate card. */
export interface LdvCardLook {
  /** The element drawn behind the card, with its outline, or null on a house card. */
  stencil: { element: ArchimateElementId; outline: ArchimateOutline } | null;
  /** CSS `border` of the card's root. */
  border: string;
  /** Background colour (an MUI palette path or a CSS colour) and the tint over it. */
  background: string;
  backgroundImage: string;
  justifyContent: "center" | "flex-start";
  /** Where the text block starts, in px from the top; 0 centres it. */
  textTop: number;
  /** The name's colour; undefined inherits the theme's text colour. */
  nameColor: string | undefined;
  typeCaptionColor: string;
  lineLabelColor: string;
  lineValueColor: string;
  /** The hierarchy chevrons. */
  markColor: string;
  /**
   * The dots on handles a line attaches to, or null for none. A stencil card
   * draws none, as on an ArchiMate diagram: its line ends are the
   * relationship's markers, and a dot on the outline sat on every arrow's tip
   * and on Assignment's ball.
   */
  handleColor: string | null;
  /** The lifecycle dot's corner. */
  dot: { top: number; right: number } | { top: number; left: number };
  /**
   * Whether the dot's corner is physical. A house card mirrors with the page
   * (the right-to-left style cache flips its `sx`), but a stencil is fixed
   * geometry that is not mirrored — its glyph stays top-right in Arabic — so
   * its dot is placed with an inline style, which the cache never flips.
   */
  dotPhysical: boolean;
  /** The dot's ring: light on a pale card, dark on a dark-theme house card. */
  dotRing: "light" | "dark";
  showLogo: boolean;
  /** Where the card-type icon goes, or null when it is not drawn. */
  typeIcon: { left: number } | { right: number } | null;
}

/**
 * How a card is drawn. A card with no element (the standard notation, or a
 * type and subtype that map to nothing) is the house card exactly as it has
 * always been. A card with one is the ArchiMate stencil: no CSS border or
 * tint (the stencil is both), all text in the dark ink of a pale fill in both
 * themes — the layer fills stay light on the dark theme, as in DrawIO — the
 * text hanging below the top band clear of the element's glyph, the lifecycle
 * dot moved to the free top-left corner (physically: the stencil is not
 * mirrored under a right-to-left locale, so neither is the dot), and no logo or type icon (the
 * element's glyph says what the card is, as on an ArchiMate diagram).
 */
export function ldvCardLook(input: {
  archimateElement: ArchimateElementId | null | undefined;
  /** The type colour, already through {@link safeTypeColor}. */
  color: string;
  /** The readable accent of the type colour for this theme. */
  accent: string;
  isDark: boolean;
  changeColor: string | null;
  present: boolean;
  proposed: boolean;
  hasLogo: boolean;
  hasDot: boolean;
}): LdvCardLook {
  const { archimateElement: element, color, accent, isDark, changeColor, present, proposed } =
    input;
  if (element) {
    const outline = archimateOutline(changeColor, present, proposed);
    return {
      stencil: { element, outline },
      border: "none",
      background: "transparent",
      backgroundImage: "none",
      justifyContent: "flex-start",
      textTop: TEXT_TOP_WITH_LOGO,
      nameColor: SCREEN_INK.onLightFill,
      typeCaptionColor: SCREEN_INK.onLightFill,
      lineLabelColor: SCREEN_INK.onLightFill,
      lineValueColor: SCREEN_INK.onLightFill,
      markColor: outline.stroke,
      handleColor: null,
      dot: { top: DOT_INSET, left: DOT_INSET },
      dotPhysical: true,
      dotRing: "light",
      showLogo: false,
      typeIcon: null,
    };
  }
  const tint = cardTint(color, isDark, proposed);
  return {
    stencil: null,
    border: cardBorder(changeColor, present, proposed, accent),
    background: "background.paper",
    backgroundImage: `linear-gradient(${tint}, ${tint})`,
    justifyContent: input.hasLogo ? "flex-start" : "center",
    textTop: input.hasLogo ? TEXT_TOP_WITH_LOGO : 0,
    nameColor: undefined,
    typeCaptionColor: accent,
    lineLabelColor: accent,
    lineValueColor: "text.secondary",
    markColor: accent,
    handleColor: color,
    dot: { top: DOT_INSET, right: DOT_INSET },
    dotPhysical: false,
    dotRing: isDark ? "dark" : "light",
    showLogo: input.hasLogo,
    typeIcon: typeIconPlacement(input.hasLogo, input.hasDot),
  };
}

/**
 * How a card's caption lines are shared out under its name.
 *
 * The type line is the first pick in the Show on card menu, so it takes the
 * first of the card's `MAX_CARD_LINES` and the extra lines (subtype, alias,
 * attribute fields, in that order) take what is left. It used to be drawn only
 * when there was no extra line at all, so ticking Alias beside Card type made
 * the type disappear (#1377).
 */
export function cardLineBudget(
  showType: boolean,
  extraLineCount: number,
): { extraShown: number; total: number } {
  const typeLines = showType ? 1 : 0;
  const extraShown = Math.min(extraLineCount, MAX_CARD_LINES - typeLines);
  return { extraShown, total: extraShown + typeLines };
}

/** Lines the card's name may wrap to: two, or one when two caption lines are shown. */
export function nameLineClamp(captionLineCount: number): number {
  return captionLineCount > 1 ? 1 : 2;
}

/** A mirrored handle (`ts-N`, `bt-N`) shares its visibility with its base (`t-N`, `b-N`). */
export function handleBaseId(id: string): string {
  if (id.startsWith("ts-")) return "t-" + id.slice(3);
  if (id.startsWith("bt-")) return "b-" + id.slice(3);
  return id;
}

/** A handle's dot shows, in the card's colour, only where a line attaches. */
export function handleStyle(
  id: string,
  used: ReadonlySet<string>,
  color: string,
  extra?: CSSProperties,
): CSSProperties {
  const isUsed = used.has(id) || used.has(handleBaseId(id));
  return {
    background: isUsed ? color : "transparent",
    width: 5,
    height: 5,
    border: "none",
    opacity: isUsed ? 1 : 0,
    ...extra,
  };
}

/** Where a top/bottom handle sits along its edge; side handles keep their default. */
export function handleOffset(spec: {
  side: "top" | "bottom" | "left" | "right";
  frac: number;
}): { left: string } | undefined {
  return spec.side === "top" || spec.side === "bottom"
    ? { left: `${spec.frac * 100}%` }
    : undefined;
}

/** Whether a node is a card drawn as an ArchiMate stencil (no CSS border, no
 *  handle dots); false for a house card, a lane, a box or no node at all. */
export function isStencilCard(
  node: { type?: string; data: Record<string, unknown> } | undefined,
): boolean {
  return node?.type === "ldvNode" && Boolean(node.data.archimateElement);
}

/**
 * Each card's look right now, by id: `true` for a stencil, `false` for a house
 * card (lanes and aggregate boxes left out). See {@link flippedCardLooks}.
 */
export function cardLooks(
  nodes: readonly { id: string; type?: string; data: Record<string, unknown> }[],
): ReadonlyMap<string, boolean> {
  const looks = new Map<string, boolean>();
  for (const n of nodes) {
    if (n.type === "ldvNode") looks.set(n.id, isStencilCard(n));
  }
  return looks;
}

/**
 * The cards on the canvas both before and after a change whose look flipped
 * between stencil and house card, in the new order. A stencil has no CSS
 * border and a house card a 1.5–2px one, so its handles sit up to that much
 * elsewhere, while React Flow measures a card's handles only when the card
 * mounts or resizes, and a notation switch (or a mapping-driven flip) does
 * neither: the view re-measures exactly these cards, or their lines keep
 * ending where the previous look's handles were. A card that is new is
 * measured by its mount, and one whose look did not change needs nothing, so
 * navigating, expanding, filtering or aggregating re-measures no card. Nothing
 * before (the first render) flips nothing.
 */
export function flippedCardLooks(
  before: ReadonlyMap<string, boolean> | null,
  after: ReadonlyMap<string, boolean>,
): string[] {
  if (!before) return [];
  const flipped: string[] = [];
  for (const [id, stencil] of after) {
    const was = before.get(id);
    if (was !== undefined && was !== stencil) flipped.push(id);
  }
  return flipped;
}

/** Pixels a pointer may travel between down and up and still count as a click. */
export const CLICK_SLOP = 5;

/** Whether a pointer moved far enough to be a drag rather than a click. */
export function movedBeyondClick(
  from: { x: number; y: number },
  to: { x: number; y: number },
): boolean {
  return Math.abs(to.x - from.x) > CLICK_SLOP || Math.abs(to.y - from.y) > CLICK_SLOP;
}

/* ------------------------------------------------------------------ */
/*  Line (edge)                                                        */
/* ------------------------------------------------------------------ */

/**
 * Whether a line is lit: in highlight mode only by its hovered card; otherwise
 * also when the line itself is hovered.
 */
export function edgeIsActive(data: {
  highlightMode?: boolean;
  isHovered?: boolean;
  connectedToHovered?: boolean;
}): boolean {
  const connected = data.connectedToHovered ?? false;
  return data.highlightMode ? connected : data.isHovered === true || connected;
}

/**
 * A line's colours. A severed line (one end retired at the viewed date) keeps
 * the error colour even when lit, so a dependency going away never reads as a
 * healthy blue link.
 */
export function edgeColors(
  active: boolean,
  severed: boolean,
  isDark: boolean,
  /** The relation is not in effect at the viewed date by its own dates. Like
   *  severed it keeps its colour when lit — the future violet the timeline
   *  uses for what has not arrived yet, or the neutral grey of what is over —
   *  and severed (an end retired) wins over it. */
  relationState?: "planned" | "ended",
): { stroke: string; label: string; labelBorder: string; labelBackground: string } {
  const lit = isDark ? brand.primaryLight : brand.primary;
  const stateColor = severed
    ? STATUS_COLORS.error
    : relationState === "planned"
      ? TIMELINE_COLORS.future
      : relationState === "ended"
        ? STATUS_COLORS.neutral
        : null;
  const base = stateColor ?? (isDark ? STATUS_COLORS.neutral : SCREEN_INK.secondary);
  const hover = stateColor ?? lit;
  return {
    stroke: active ? hover : base,
    label: active ? lit : isDark ? STATUS_COLORS.neutral : SCREEN_INK.secondary,
    labelBorder: active ? lit : isDark ? SCREEN_INK.ruleDark : SCREEN_INK.rule,
    labelBackground: isDark ? surface.dark.default : SCREEN_INK.paper,
  };
}

/** The label box's estimated width: its longest line, the flow arrow, and the count pill. */
export function edgeLabelWidth(lines: readonly string[], hasFlow: boolean, countText: string): number {
  const longest = lines.reduce((m, l) => Math.max(m, l.length), 0);
  return (
    longest * 6.5 +
    16 +
    (hasFlow ? 17 : 0) +
    (countText ? countText.length * 7 + 14 : 0)
  );
}

/** The label box's height: one 14 px line inside 6 px of padding and border, plus 14 px a line after. */
export function edgeLabelHeight(lines: readonly string[]): number {
  return 20 + 14 * Math.max(0, lines.length - 1);
}

/**
 * The stroke of an aggregate connector standing for `count` relations: one
 * heavy line growing with the count (log2, capped), never the dotted idle style.
 */
export function connectorWidth(count: number): number {
  return 1.6 + Math.min(2.8, Math.log2(Math.max(1, count)));
}

/** A line's stroke width: a connector's own, an ordinary line's 1.2 — each 0.8 heavier when lit. */
export function edgeStrokeWidth(count: number | undefined, active: boolean): number {
  if (count !== undefined) return connectorWidth(count) + (active ? 0.8 : 0);
  return active ? 2 : 1.2;
}

/** Whether a label box centred at (x, y) overlaps any obstacle, with `margin` of air. */
export function labelHitsObstacle(
  x: number,
  y: number,
  size: { width: number; height: number; margin: number },
  obstacles: readonly ObstacleBounds[],
): boolean {
  const x1 = x - size.width / 2 - size.margin;
  const x2 = x + size.width / 2 + size.margin;
  const y1 = y - size.height / 2 - size.margin;
  const y2 = y + size.height / 2 + size.margin;
  return obstacles.some((b) => x1 < b.x2 && x2 > b.x1 && y1 < b.y2 && y2 > b.y1);
}

/**
 * Where a line's label goes: at `labelT` along the path when that spot is
 * clear; else the clear sample nearest to it among 19 between the ends,
 * skipping the first and last 8 % (which sit on the cards); else at `labelT`
 * anyway. `pointAt` maps a fraction of the path's length to a point.
 */
export function placeEdgeLabel(
  pointAt: (t: number) => { x: number; y: number },
  labelT: number,
  size: { width: number; height: number; margin: number },
  obstacles: readonly ObstacleBounds[],
): { x: number; y: number } {
  const preferred = pointAt(labelT);
  if (!labelHitsObstacle(preferred.x, preferred.y, size, obstacles)) return preferred;
  let best: { x: number; y: number } | null = null;
  let bestDist = Infinity;
  const steps = 20;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (t < 0.08 || t > 0.92) continue;
    const pt = pointAt(t);
    if (labelHitsObstacle(pt.x, pt.y, size, obstacles)) continue;
    const dist = Math.abs(t - labelT);
    if (dist < bestDist) {
      bestDist = dist;
      best = pt;
    }
  }
  return best ?? preferred;
}

/* ------------------------------------------------------------------ */
/*  Canvas                                                             */
/* ------------------------------------------------------------------ */

/** How many cards of each type are on the view (before the type filter). */
export function countByType(nodes: readonly { type: string }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const n of nodes) counts.set(n.type, (counts.get(n.type) ?? 0) + 1);
  return counts;
}

/**
 * How many lines of each relation type are on the view (before the relation
 * type filter). The synthetic `HIERARCHY_EDGE_TYPE` line is not a relation
 * type, so it is not counted and never offered in the Filter menu.
 */
export function countByRelationType(edges: readonly { type: string }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const e of edges) {
    if (e.type === HIERARCHY_EDGE_TYPE) continue;
    counts.set(e.type, (counts.get(e.type) ?? 0) + 1);
  }
  return counts;
}

/**
 * What to call a relation type the metamodel does not know (an ad-hoc edge
 * type a consumer such as TurboLens drew): the first line's own label, else
 * its type key. Known relation types never read this — they are named by
 * their verb from the metamodel.
 */
export function relationFallbackLabels(
  edges: readonly { type: string; label?: string }[],
): Map<string, string> {
  const labels = new Map<string, string>();
  for (const e of edges) {
    if (e.type === HIERARCHY_EDGE_TYPE || labels.has(e.type)) continue;
    labels.set(e.type, e.label || e.type);
  }
  return labels;
}

/** One row of the Filter menu's Relation types section. */
export interface RelationFilterRow {
  key: string;
  label: string;
  /** Lines of this relation type on the view, before the relation filter. */
  count: number;
}

/**
 * The Relation types section of the Filter menu: one row per relation type
 * drawn on the view, named by its forward verb (UI_GUIDELINES §3.13) and the
 * two card types it joins — several relation types may share a verb, or a
 * card-type pair, and the reader has to tell them apart. Ordered by
 * `(sort_order, key)`; a key the metamodel does not know (an ad-hoc edge type
 * a consumer such as TurboLens drew) goes last, by key, under its fallback
 * label, else the key itself.
 *
 * `types` may hold only the card types on the consumer's canvas, so an end
 * missing there is looked up in `metamodelTypes` before falling back to its
 * raw key. The labellers are the `useRelationLabel` / `useTypeLabel`
 * callbacks, passed in so this stays a plain function.
 */
export function relationFilterRows({
  relationTypes,
  types,
  metamodelTypes,
  relationCounts,
  fallbackLabels,
  relationLabel,
  typeLabel,
}: {
  relationTypes: readonly RelationType[];
  types: readonly CardType[];
  metamodelTypes: readonly CardType[];
  relationCounts: ReadonlyMap<string, number>;
  fallbackLabels?: ReadonlyMap<string, string>;
  relationLabel: (rt: RelationType) => string;
  typeLabel: (tp: CardType | undefined) => string;
}): RelationFilterRow[] {
  const rtByKey = new Map(relationTypes.map((rt) => [rt.key, rt]));
  const typeByKey = new Map(types.map((tp) => [tp.key, tp]));
  const metamodelTypeByKey = new Map(metamodelTypes.map((tp) => [tp.key, tp]));
  const end = (key: string) =>
    typeLabel(typeByKey.get(key) ?? metamodelTypeByKey.get(key)) || key;
  const rows = [...relationCounts].map(([key, count]) => {
    const rt = rtByKey.get(key);
    if (!rt) {
      return { key, count, label: fallbackLabels?.get(key) || key, sortOrder: 0, known: false };
    }
    return {
      key,
      count,
      label: `${relationLabel(rt)} · ${end(rt.source_type_key)} → ${end(rt.target_type_key)}`,
      sortOrder: rt.sort_order ?? 0,
      known: true,
    };
  });
  rows.sort(
    (a, b) =>
      Number(b.known) - Number(a.known) ||
      a.sortOrder - b.sortOrder ||
      a.key.localeCompare(b.key),
  );
  return rows.map(({ key, label, count }) => ({ key, label, count }));
}

/**
 * Whether a filter is what emptied the view: one of its hidden keys is on it.
 * Serves both sections of the Filter menu — card-type keys against
 * `countByType`, and relation-type keys against `countByRelationType`.
 */
export function hidesCardsOnView(
  hiddenTypes: Iterable<string>,
  typeCounts: ReadonlyMap<string, number>,
): boolean {
  for (const key of hiddenTypes) if (typeCounts.has(key)) return true;
  return false;
}

const BACKGROUND_CYCLE: LdvBackgroundStyle[] = ["dots", "lines", "none"];

/** The background the toolbar button switches to next: dots → lines → none → dots. */
export function nextBackground(current: LdvBackgroundStyle): LdvBackgroundStyle {
  return BACKGROUND_CYCLE[(BACKGROUND_CYCLE.indexOf(current) + 1) % BACKGROUND_CYCLE.length];
}

/** An image export's file name: the centre card's name made file-safe, or "dependency". */
export function exportFileName(centerName: string | undefined, format: "png" | "svg"): string {
  return `${(centerName || "dependency").replace(/[^\w.-]+/g, "_")}.${format}`;
}

export type InteractionMode = "normal" | "highlight" | "expand" | "parents" | "children";

export type CardClickAction =
  | { kind: "toggleHighlight" }
  | { kind: "expand" }
  | { kind: "reveal"; direction: "parents" | "children" }
  | { kind: "recentre" }
  | { kind: "open" };

/**
 * What clicking a card does in the current mode. A mode whose handler the
 * host did not provide falls through to the plain click, as does a shift-click
 * without a re-centre handler.
 */
export function cardClickAction(
  mode: InteractionMode,
  shiftKey: boolean,
  handlers: { expand: boolean; reveal: boolean; recentre: boolean },
): CardClickAction {
  if (mode === "highlight") return { kind: "toggleHighlight" };
  if (mode === "expand" && handlers.expand) return { kind: "expand" };
  if ((mode === "parents" || mode === "children") && handlers.reveal) {
    return { kind: "reveal", direction: mode };
  }
  if (shiftKey && handlers.recentre) return { kind: "recentre" };
  return { kind: "open" };
}

/**
 * Whether a line touches the hovered card: at either end, or — on an
 * aggregate connector — through one of the relations it merged.
 */
export function touchesHovered(
  edge: { source: string; target: string; data?: { members?: { source: string; target: string }[] } },
  hoveredNode: string | null,
): boolean {
  if (!hoveredNode) return false;
  if (edge.source === hoveredNode || edge.target === hoveredNode) return true;
  return (edge.data?.members ?? []).some(
    (m) => m.source === hoveredNode || m.target === hoveredNode,
  );
}

/**
 * Lines in paint order: the hovered line last (on top); else, while a card is
 * hovered, its lines after all the others. Order is otherwise kept.
 */
export function paintOrder<E extends { id: string; data: { connectedToHovered?: boolean } }>(
  edges: E[],
  hoveredEdge: string | null,
  hoveredNode: string | null,
): E[] {
  if (hoveredEdge) {
    const hovered = edges.find((e) => e.id === hoveredEdge);
    return hovered ? [...edges.filter((e) => e.id !== hoveredEdge), hovered] : edges;
  }
  if (hoveredNode) {
    return [
      ...edges.filter((e) => !e.data.connectedToHovered),
      ...edges.filter((e) => e.data.connectedToHovered),
    ];
  }
  return edges;
}
