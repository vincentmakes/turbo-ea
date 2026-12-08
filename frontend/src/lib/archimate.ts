/**
 * The ArchiMate® 4 standard as Turbo EA draws it — a pure leaf module (no API
 * client, no hooks, no feature imports), so the admin pickers, the palette
 * preset and the diagram editor all read one table.
 *
 * The mapping itself is metamodel data (`CardType.archimate_element`,
 * `SubtypeDef.archimate_element`, `RelationType.archimate_relationship` /
 * `archimate_inverse`); this module only describes the vocabulary and how each
 * id is drawn.
 *
 * **Source.** Every element style and relationship marker below is copied from
 * the DrawIO release the image self-hosts (v32.7.10,
 * `js/diagramly/sidebar/Sidebar-ArchiMate4.js`), never written from memory:
 * - an element's `style` is the full-size labelled entry (the 150×75 box with a
 *   title) of its palette, reduced to the stencil and its params — no
 *   `fillColor` / `strokeColor` / `fontColor`, and none of the generic
 *   `html=1;outlineConnect=0;whiteSpace=wrap;` the card cell already carries;
 * - a relationship's markers and dashes are the edge entry of the
 *   "Relationships and Junctions" palette, without its router
 *   (`edgeStyle`, `elbow`) or `html`.
 *
 * The id sets equal `ARCHIMATE_ELEMENTS` / `ARCHIMATE_RELATIONSHIPS` in
 * `backend/app/services/archimate.py` (pinned by `archimate.test.ts`). When the
 * pinned DrawIO version changes, re-derive both from the new sidebar file.
 */
import {
  ARCHIMATE_LAYER_ACCENT,
  ARCHIMATE_LAYER_FILL,
  TYPE_COLOR_CONTRAST_BACKGROUNDS,
} from "@/theme/tokens";
import { contrastRatio, isHexColor, relativeLuminance } from "@/lib/color";
import type { CardType } from "@/types";

/** DrawIO's library id for the ArchiMate 4 stencils (the `libs=` entry). */
export const ARCHIMATE_LIBRARY = "archimate4";

/** The prefix every ArchiMate 4 stencil's `shape=` carries. */
export const ARCHIMATE_SHAPE_PREFIX = "mxgraph.archimate4.";

/** ArchiMate 4 layers, in the order the DrawIO library lists its palettes. */
export const ARCHIMATE_LAYERS = [
  "motivation",
  "strategy",
  "business",
  "application",
  "technology",
  "implementation",
  "common",
] as const;

/** A layer id: the `archiDomain` value the stencil takes. */
export type ArchimateLayer = (typeof ARCHIMATE_LAYERS)[number];

/** How one ArchiMate element is drawn. */
export interface ArchimateElementDef {
  layer: ArchimateLayer;
  /** DrawIO style fragment identifying the stencil, `;`-terminated, no colours. */
  style: string;
  /** True for an element the library draws with no fill (Grouping): a cell
   *  style must then say `fillColor=none` rather than the layer fill. */
  noFill?: boolean;
  /** Translation key (`common` namespace) of the standard's English name. */
  labelKey: string;
}

/** The style fragment of a labelled element box, as the sidebar writes it. */
function box(
  layer: ArchimateLayer,
  appType: string,
  archiType: "square" | "rounded" | "oct" | null,
  extra = "",
): Omit<ArchimateElementDef, "labelKey"> {
  const type = archiType ? `archiType=${archiType};` : "";
  return {
    layer,
    style: `shape=${ARCHIMATE_SHAPE_PREFIX}element;appType=${appType};${type}${extra}archiDomain=${layer};`,
  };
}

const ELEMENT_STYLES = {
  // Common
  role: box("common", "role", "square"),
  collaboration: box("common", "collab", "square"),
  path: box("common", "path", "square"),
  service: box("common", "serv", "rounded"),
  process: box("common", "proc", "rounded"),
  function: box("common", "func", "rounded"),
  event: box("common", "event", "rounded"),
  grouping: { ...box("common", "grouping", "square", "dashed=1;"), noFill: true },
  location: box("common", "location", "square"),
  // Motivation
  stakeholder: box("motivation", "role", "oct"),
  driver: box("motivation", "driver", "oct"),
  assessment: box("motivation", "assess", "oct"),
  goal: box("motivation", "goal", "oct"),
  outcome: box("motivation", "outcome", "oct"),
  principle: box("motivation", "principle", "oct"),
  requirement: box("motivation", "requirement", "oct"),
  meaning: box("motivation", "meaning", "oct"),
  value: box("motivation", "amValue", "oct"),
  // Strategy
  resource: box("strategy", "resource", "square"),
  capability: box("strategy", "capability", "rounded"),
  "value-stream": box("strategy", "valueStream", "rounded"),
  "course-of-action": box("strategy", "course", "rounded"),
  // Business
  "business-actor": box("business", "actor", "square"),
  "business-role": box("business", "role", "square"),
  "business-collaboration": box("business", "collab", "square"),
  "business-interface": box("business", "interface", "square"),
  "business-service": box("business", "serv", "rounded"),
  "business-process": box("business", "proc", "rounded"),
  "business-function": box("business", "func", "rounded"),
  "business-event": box("business", "event", "rounded"),
  "business-object": box("business", "passive", "square"),
  product: box("business", "product", "square"),
  // Application
  "application-component": box("application", "comp", "square"),
  "application-collaboration": box("application", "collab", "square"),
  "application-interface": box("application", "interface", "square"),
  "application-service": box("application", "serv", "rounded"),
  "application-process": box("application", "proc", "rounded"),
  "application-function": box("application", "func", "rounded"),
  "application-event": box("application", "event", "rounded"),
  "data-object": box("application", "passive", "square"),
  // Technology
  node: box("technology", "node", "square"),
  "technology-interface": box("technology", "interface", "square"),
  device: box("technology", "device", null),
  "system-software": box("technology", "sysSw", "square"),
  "technology-collaboration": box("technology", "collab", "square"),
  "technology-service": box("technology", "serv", "rounded"),
  "technology-process": box("technology", "proc", "rounded"),
  "technology-function": box("technology", "func", "rounded"),
  "technology-event": box("technology", "event", "rounded"),
  equipment: box("technology", "equipment", "square"),
  facility: box("technology", "facility", "square"),
  "communication-network": box("technology", "netw", "square"),
  "distribution-network": box("technology", "distribution", "square"),
  artifact: box("technology", "artifact", "square"),
  material: box("technology", "material", "square"),
  // Implementation and Migration
  "work-package": box("implementation", "workPackage", "rounded"),
  deliverable: box("implementation", "deliverable", null),
  plateau: box("implementation", "plateau", null),
} satisfies Record<string, Omit<ArchimateElementDef, "labelKey">>;

/** An ArchiMate element id (kebab-case, as stored on the metamodel). */
export type ArchimateElementId = keyof typeof ELEMENT_STYLES;

/** Every element: id → layer, stencil style and name key. */
export const ARCHIMATE_ELEMENTS: Readonly<Record<ArchimateElementId, ArchimateElementDef>> =
  Object.fromEntries(
    Object.entries(ELEMENT_STYLES).map(([id, def]) => [
      id,
      { ...def, labelKey: `common:archimate.elements.${id}` },
    ]),
  ) as Record<ArchimateElementId, ArchimateElementDef>;

/** Element ids in table order (grouped by layer). */
export const ARCHIMATE_ELEMENT_IDS = Object.keys(ELEMENT_STYLES) as ArchimateElementId[];

/** Translation key (`common` namespace) of a layer's name. */
export function layerLabelKey(layer: ArchimateLayer): string {
  return `common:archimate.layers.${layer}`;
}

export function isArchimateElement(id: unknown): id is ArchimateElementId {
  return typeof id === "string" && Object.prototype.hasOwnProperty.call(ELEMENT_STYLES, id);
}

/** The stencil style fragment of an element, or null for an unknown id. */
export function styleForElement(id: string | null | undefined): string | null {
  return isArchimateElement(id) ? ARCHIMATE_ELEMENTS[id].style : null;
}

/** The layer of an element, or null for an unknown id. */
export function layerOf(id: string | null | undefined): ArchimateLayer | null {
  return isArchimateElement(id) ? ARCHIMATE_ELEMENTS[id].layer : null;
}

/** The library fill of an element's layer (ArchiMate diagrams only), or null. */
export function fillForElement(id: string | null | undefined): string | null {
  const layer = layerOf(id);
  return layer ? ARCHIMATE_LAYER_FILL[layer] : null;
}

/**
 * The element a card is drawn as: its subtype's own `archimate_element` when
 * set, else its type's, else null (unmapped — draw the house box). An id this
 * release does not know (from an older or newer bundle) counts as unset, never
 * an error: an unknown subtype override falls back to the type's element.
 */
export function elementFor(
  cardType: Pick<CardType, "archimate_element" | "subtypes"> | null | undefined,
  subtypeKey?: string | null,
): ArchimateElementId | null {
  if (!cardType) return null;
  if (subtypeKey) {
    const sub = cardType.subtypes?.find((s) => s.key === subtypeKey);
    if (isArchimateElement(sub?.archimate_element)) return sub.archimate_element;
  }
  return isArchimateElement(cardType.archimate_element) ? cardType.archimate_element : null;
}

// ---------------------------------------------------------------------------
// Relationships
// ---------------------------------------------------------------------------

/** One end's marker, in DrawIO terms (`startArrow` / `endArrow` and friends). */
export interface ArchimateMarker {
  arrow: string;
  fill: boolean;
  size?: number;
}

/**
 * How one ArchiMate relationship is drawn, on the ArchiMate source → target
 * axis. `null` marker = no marker at that end. A later caller orients it: the
 * `source` marker goes on whichever drawn end the ArchiMate source sits at.
 */
export interface ArchimateRelationshipDef {
  source: ArchimateMarker | null;
  target: ArchimateMarker | null;
  line: { dashed: boolean; dashPattern?: string };
  /** Translation key (`common` namespace) of the standard's English name. */
  labelKey: string;
}

const RELATIONSHIP_PARTS = {
  composition: {
    source: { arrow: "diamondThin", fill: true, size: 10 },
    target: null,
    line: { dashed: false },
  },
  aggregation: {
    source: { arrow: "diamondThin", fill: false, size: 10 },
    target: null,
    line: { dashed: false },
  },
  assignment: {
    source: { arrow: "oval", fill: true },
    target: { arrow: "block", fill: true },
    line: { dashed: false },
  },
  realization: {
    source: null,
    target: { arrow: "block", fill: false },
    line: { dashed: true },
  },
  serving: {
    source: null,
    // `endFill=1` on an open arrow is exactly what the palette's Serving entry says.
    target: { arrow: "open", fill: true },
    line: { dashed: false },
  },
  // The palette's one-directional Access entry (of its three); the
  // undirected and read-write ones are the same relationship drawn otherwise.
  access: {
    source: null,
    target: { arrow: "open", fill: false },
    line: { dashed: true, dashPattern: "1 4" },
  },
  // The palette's `+/-` label is sample text for a strength, not part of the line.
  influence: {
    source: null,
    target: { arrow: "open", fill: false },
    line: { dashed: true, dashPattern: "6 4" },
  },
  association: {
    source: null,
    target: null,
    line: { dashed: false },
  },
  // The palette's "Association (Directed)" entry.
  "association-directed": {
    source: null,
    target: { arrow: "openAsync", fill: false },
    line: { dashed: false },
  },
  triggering: {
    source: null,
    target: { arrow: "block", fill: true },
    line: { dashed: false },
  },
  flow: {
    source: null,
    target: { arrow: "block", fill: true },
    line: { dashed: true, dashPattern: "6 4" },
  },
  specialization: {
    source: null,
    target: { arrow: "block", fill: false },
    line: { dashed: false },
  },
} satisfies Record<string, Omit<ArchimateRelationshipDef, "labelKey">>;

/** An ArchiMate relationship id, as stored on a relation type. */
export type ArchimateRelationshipId = keyof typeof RELATIONSHIP_PARTS;

/** Every relationship: id → markers, line pattern and name key. */
export const ARCHIMATE_RELATIONSHIPS: Readonly<
  Record<ArchimateRelationshipId, ArchimateRelationshipDef>
> = Object.fromEntries(
  Object.entries(RELATIONSHIP_PARTS).map(([id, def]) => [
    id,
    { ...def, labelKey: `common:archimate.relationships.${id}` },
  ]),
) as Record<ArchimateRelationshipId, ArchimateRelationshipDef>;

export const ARCHIMATE_RELATIONSHIP_IDS = Object.keys(
  RELATIONSHIP_PARTS,
) as ArchimateRelationshipId[];

export function isArchimateRelationship(id: unknown): id is ArchimateRelationshipId {
  return typeof id === "string" && Object.prototype.hasOwnProperty.call(RELATIONSHIP_PARTS, id);
}

function markerTokens(end: "start" | "end", marker: ArchimateMarker | null): string {
  if (!marker) return `${end}Arrow=none;`;
  const size = marker.size !== undefined ? `${end}Size=${marker.size};` : "";
  return `${end}Arrow=${marker.arrow};${end}Fill=${marker.fill ? 1 : 0};${size}`;
}

/**
 * The marker and dash tokens of a relationship as a DrawIO style fragment
 * (`startArrow…endArrow…dashed…`). `reversed` puts the ArchiMate source's
 * marker at the drawn edge's END (the edge runs ArchiMate target → source).
 * Null for an unknown id. Both ends and `dashed` are always written, so the
 * fragment overrides whatever the edge carried before.
 */
export function relationshipLineStyle(id: string | null | undefined, reversed = false): string | null {
  if (!isArchimateRelationship(id)) return null;
  const def = ARCHIMATE_RELATIONSHIPS[id];
  const [atStart, atEnd] = reversed ? [def.target, def.source] : [def.source, def.target];
  const dash = def.line.dashed
    ? `dashed=1;${def.line.dashPattern ? `dashPattern=${def.line.dashPattern};` : ""}`
    : "dashed=0;";
  return `${markerTokens("start", atStart)}${markerTokens("end", atEnd)}${dash}`;
}

/**
 * A relation's `flowDirection` value, on the relation TYPE's source → target
 * axis. The same three values as `RelationFlowDirection` in
 * `features/diagrams/drawio-shapes.ts`, spelled out so this module stays a leaf.
 */
export type ArchimateFlowDirection = "forward" | "reverse" | "bidirectional";

/** What orients a relationship on a drawn line (see {@link archimateTargetEnds}). */
export interface ArchimateEndsOptions {
  /** The relation type runs against the ArchiMate relationship
   *  (`RelationType.archimate_inverse`). */
  inverse?: boolean;
  /** The relation's target sits at the drawn line's START. */
  incoming?: boolean;
  /** The relation's `flowDirection`, when its type declares one and it is set. */
  flow?: ArchimateFlowDirection;
}

/** Where a relationship's ArchiMate TARGET marker goes on a drawn line. */
export type ArchimateTargetEnd = "end" | "start" | "both";

/**
 * Which drawn end carries the ArchiMate TARGET marker — the one orientation
 * decision behind every ArchiMate line, on a diagram (`relationEdgeStyle`) and
 * on screen alike.
 *
 * The `flow` relationship with a `flow` value is decided by the flow, exactly as
 * the standard arrow reads it (`inverse` ignored): `forward` puts the target
 * marker at the relation's target, `reverse` at its source, `bidirectional` at
 * both ends. Every other relationship ignores `flow`: the target marker sits at
 * the drawn END when `inverse === incoming` (inverse puts the ArchiMate source
 * on the relation's target, incoming puts the relation's target at the drawn
 * start, and the two cancel).
 */
export function archimateTargetEnds(
  relationship: string,
  { inverse, incoming, flow }: ArchimateEndsOptions = {},
): ArchimateTargetEnd {
  if (relationship === "flow" && flow) {
    if (flow === "bidirectional") return "both";
    return (flow === "forward") !== !!incoming ? "end" : "start";
  }
  return !!inverse === !!incoming ? "end" : "start";
}

/** A relationship's markers placed on a drawn line, plus its line pattern. */
export interface ArchimateLineEnds {
  /** The marker at the drawn line's START, or null for none. */
  atStart: ArchimateMarker | null;
  /** The marker at the drawn line's END, or null for none. */
  atEnd: ArchimateMarker | null;
  line: ArchimateRelationshipDef["line"];
}

/**
 * The markers (objects of {@link ARCHIMATE_RELATIONSHIPS}) at each drawn end of
 * a line drawn as `relationship`, oriented by {@link archimateTargetEnds}; a
 * bidirectional flow carries the target marker at both ends. Null for an
 * unknown id, like {@link relationshipLineStyle}.
 */
export function relationshipEnds(
  relationship: string | null | undefined,
  opts: ArchimateEndsOptions = {},
): ArchimateLineEnds | null {
  if (!isArchimateRelationship(relationship)) return null;
  const def = ARCHIMATE_RELATIONSHIPS[relationship];
  const ends = archimateTargetEnds(relationship, opts);
  if (ends === "both") return { atStart: def.target, atEnd: def.target, line: def.line };
  return ends === "end"
    ? { atStart: def.source, atEnd: def.target, line: def.line }
    : { atStart: def.target, atEnd: def.source, line: def.line };
}

/**
 * The key of a marker's drawing in `ARCHIMATE_MARKERS` (`archimateNodeShapes.ts`):
 * its DrawIO arrow, fill flag and size, e.g. `diamondThin-filled-10`,
 * `block-hollow`. The fill named is the table's `endFill`, not what DrawIO paints
 * (an `open` arrow is never filled, whatever `endFill` says).
 */
export function archimateMarkerKey(marker: ArchimateMarker): string {
  const size = marker.size !== undefined ? `-${marker.size}` : "";
  return `${marker.arrow}-${marker.fill ? "filled" : "hollow"}${size}`;
}

/**
 * The key of a line pattern in `ARCHIMATE_LINE_DASHES` (`archimateNodeShapes.ts`):
 * `solid`, `default` (dashed with DrawIO's own dash), or the `dashPattern` itself.
 */
export function archimateLinePatternKey(line: ArchimateRelationshipDef["line"]): string {
  if (!line.dashed) return "solid";
  return line.dashPattern ?? "default";
}

// ---------------------------------------------------------------------------
// Palette preset
// ---------------------------------------------------------------------------

/** Bounds every preset colour keeps (the colour picker's own warning). */
export const ACCENT_MAX_LUMINANCE = 0.6;
export const ACCENT_MIN_CONTRAST = 1.6;

/** True when `hex` is a readable accent: luminance ≤ 0.6 and no low-contrast warning. */
export function isReadableAccent(hex: string): boolean {
  return (
    isHexColor(hex) &&
    relativeLuminance(hex) <= ACCENT_MAX_LUMINANCE &&
    contrastRatio(hex, TYPE_COLOR_CONTRAST_BACKGROUNDS.light) >= ACCENT_MIN_CONTRAST &&
    contrastRatio(hex, TYPE_COLOR_CONTRAST_BACKGROUNDS.dark) >= ACCENT_MIN_CONTRAST
  );
}

/** One colour change a palette preset would make. */
export interface PaletteChange {
  key: string;
  /** The type itself, for resolving its display label. */
  type: CardType;
  from: string;
  to: string;
}

function hexToHsl(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === r ? ((g - b) / d + (g < b ? 6 : 0)) / 6 : max === g ? ((b - r) / d + 2) / 6 : ((r - g) / d + 4) / 6;
  return [h, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = (p: number, q: number, t: number) => {
    const tt = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  let r = l;
  let g = l;
  let b = l;
  if (s !== 0) {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue(p, q, h + 1 / 3);
    g = hue(p, q, h);
    b = hue(p, q, h - 1 / 3);
  }
  const to = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v)) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}

/** Largest HSL lightness step between two neighbouring shades. */
const SHADE_STEP = 0.08;
/** The whole spread of one layer's shades, darkest to lightest. */
const SHADE_SPREAD = 0.32;

/**
 * `base` moved by `offset` in HSL lightness, pulled back toward `base` until it
 * is a readable accent again (the base itself always is).
 */
function shade(base: string, offset: number): string {
  const [h, s, l] = hexToHsl(base);
  for (let f = 1; f > 0.01; f /= 2) {
    const candidate = hslToHex(h, s, Math.min(1, Math.max(0, l + offset * f)));
    if (isReadableAccent(candidate)) return candidate;
  }
  return base;
}

/**
 * The colour changes "Apply ArchiMate colours" makes: every card type with a
 * mapped (known) element gets its layer's accent, and the ones already that
 * colour are left out. With `shade`, types sharing a layer get evenly spaced
 * lightness steps of the accent instead, assigned by sorted type key — the same
 * types give the same colours whatever order they arrive in.
 */
export function buildArchimatePalette(
  types: CardType[],
  { shade: shadeLayers = false }: { shade?: boolean } = {},
): PaletteChange[] {
  const byLayer = new Map<ArchimateLayer, CardType[]>();
  for (const type of types) {
    const layer = layerOf(type.archimate_element);
    if (!layer) continue;
    byLayer.set(layer, [...(byLayer.get(layer) ?? []), type]);
  }
  const target = new Map<string, string>();
  for (const [layer, members] of byLayer) {
    const accent = ARCHIMATE_LAYER_ACCENT[layer];
    const sorted = [...members].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const n = sorted.length;
    const step = n > 1 ? Math.min(SHADE_STEP, SHADE_SPREAD / (n - 1)) : 0;
    sorted.forEach((type, i) => {
      const offset = shadeLayers ? (i - (n - 1) / 2) * step : 0;
      target.set(type.key, offset === 0 ? accent : shade(accent, offset));
    });
  }
  return changesFor(types, (type) => target.get(type.key) ?? null);
}

/**
 * The colour changes "Restore default colours" makes: every type with a
 * `default_color` (the built-ins) that is not already that colour.
 */
export function buildDefaultPalette(types: CardType[]): PaletteChange[] {
  return changesFor(types, (type) => (isHexColor(type.default_color) ? type.default_color : null));
}

function changesFor(
  types: CardType[],
  colourOf: (type: CardType) => string | null,
): PaletteChange[] {
  const out: PaletteChange[] = [];
  for (const type of types) {
    const to = colourOf(type);
    if (!to || (type.color || "").toLowerCase() === to.toLowerCase()) continue;
    out.push({ key: type.key, type, from: type.color, to });
  }
  return out;
}
