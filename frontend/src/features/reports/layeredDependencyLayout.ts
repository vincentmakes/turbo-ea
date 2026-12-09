/**
 * Layout engine for the Layered Dependency View — Turbo EA's house notation
 * for showing dependencies between cards across the four EA layers
 * (see frontend/UI_GUIDELINES.md § 3.10).
 *
 * Converts GNode / GEdge data into React Flow nodes and edges.
 * Nodes are grouped by architectural-layer category using React Flow
 * group nodes. Each category group is laid out independently using dagre,
 * then groups are stacked vertically in EA layer order so they never overlap.
 */

import type { Node, Edge } from "@xyflow/react";
import { getCurrentPhase } from "@/components/LifecycleBadge";
import type { CardType, RelationType, FieldOption } from "@/types";
import type { ArchimateElementId } from "@/lib/archimate";
import type { RelationTimelineState, TimelineChange } from "./timelineRange";
import { relationAttributeSuffix } from "@/lib/relationAttributeBadges";
import type { BoxBase } from "./ldvLaneSizing";
import { LDV_NODE_W, LDV_NODE_H } from "./ldvHandles";
import {
  alignLanesX,
  DEFAULT_LDV_LAYERS,
  DRAG_ROOM,
  GROUP_GAP,
  LABEL_H,
  flowMarkers,
  PAD,
  layoutGroup,
  type PositionedNode,
  readFlowDir,
  relationSevered,
  routeEdgeData,
  typeCategory,
  typeColor,
  typeIcon,
  typeLabel,
  type LdvLayers,
} from "./ldvLayoutShared";
import type { LdvEdgeLineStyle } from "./ldvLineStyle";
import type { LdvArchimateEdge } from "./ldvArchimateEdges";
import {
  routeLdvEdges,
  type OrientedEdge,
  type NodeBounds,
  type Bounds,
} from "./ldvEdgeRouting";

export { LDV_NODE_W, LDV_NODE_H } from "./ldvHandles";

/* ------------------------------------------------------------------ */
/*  Input types (same as DependencyReport)                             */
/* ------------------------------------------------------------------ */

export interface GNode {
  id: string;
  name: string;
  type: string;
  /** Metamodel subtype key, when the card has one. */
  subtype?: string;
  /** The card's other name. Sent by `GET /reports/dependencies`; a graph
   *  built elsewhere (TurboLens) may leave it out, so the alias row is simply
   *  not offered there. */
  alias?: string | null;
  lifecycle?: Record<string, string>;
  attributes?: Record<string, unknown>;
  parent_id?: string | null;
  path?: string[];
  /** When this card's logo was last written, or null when it has none. The
   *  backend withholds it for types with logos switched off, so the view needs
   *  no rule of its own. Doubles as the image URL's cache-buster. */
  logo_updated_at?: string | null;
  proposed?: boolean;
  /** How this card's presence changes between today and the time-travelled date
   *  the consumer is showing (set by the consumer — the view has no timeline of
   *  its own). Drives the "arriving"/"retiring" badge. */
  changeState?: TimelineChange;
  /** Set by the consumer: a neighbour comes or goes at the mark being stood on
   *  while this card stays put (linked to a card retired by then). */
  gainedLink?: boolean;
  lostLink?: boolean;
  /** Whether this card has any child card in the full dataset (set by the
   *  consumer, which holds the whole graph). Drives the "has hidden children"
   *  hierarchy marker — the view only sees the visible slice, so it can't
   *  derive this on its own. */
  hasChildren?: boolean;
}

export interface GEdge {
  source: string;
  target: string;
  type: string;
  label?: string;
  reverse_label?: string;
  description?: string;
  attributes?: Record<string, unknown>;
  /** The relation's own lifecycle (the five card phases), sent by
   *  `GET /reports/dependencies` only for a relation that has dates; absent
   *  means always in effect. */
  lifecycle?: Record<string, string>;
  /** How this relation presents at the date the view is drawn as of, when it
   *  is NOT in effect there: "planned" (not started) or "ended". Set by the
   *  consumer that decided to draw it anyway (the report's "preview planned"
   *  / "keep retired" toggles) or derived by the view from `lifecycle`. Drawn
   *  in its own dimmed state, never as an ordinary line. */
  relationState?: RelationTimelineState;
}

/**
 * Resolve which card ids the "Reveal parent" / "Reveal children" toolbar tools
 * surface when `clickedId` is clicked. Hierarchy-based (uses `parent_id`):
 *  - "parents": the clicked card's single hierarchical parent (if present in the graph).
 *  - "children": every card whose `parent_id` is the clicked card.
 * Returns ids only — the consumer adds them to its visible BFS set. Pure so it
 * can be shared by every LDV consumer and unit-tested.
 */
export function resolveRevealIds(
  nodes: GNode[],
  nodeMap: Map<string, GNode>,
  clickedId: string,
  kind: "parents" | "children",
): string[] {
  if (kind === "parents") {
    const parentId = nodeMap.get(clickedId)?.parent_id;
    return parentId && nodeMap.has(parentId) ? [parentId] : [];
  }
  return nodes.filter((n) => n.parent_id === clickedId).map((n) => n.id);
}

/**
 * Drop nodes whose lifecycle phase is `endOfLife`, then drop any edge that lost
 * an endpoint. Three kinds of node are always kept, because each is something
 * the consumer put on the diagram on purpose and a generic filter has no
 * business second-guessing: the centered card (`centerId`), a proposed/NEW card,
 * and a card the consumer marked `changeState: "retired"` — which is
 * end-of-life at the viewed date *by definition*, and is precisely what a
 * time-travelled view is trying to show.
 *
 * `asOfMs` evaluates the phase at a time-travelled date instead of today. It is
 * not optional for a consumer that time-travels: judging "end of life" against
 * today would delete a card from a past-dated view that was very much alive then.
 */
export function filterEndOfLifeNodes(
  nodes: GNode[],
  edges: GEdge[],
  centerId?: string,
  asOfMs?: number,
): { nodes: GNode[]; edges: GEdge[] } {
  const visible = nodes.filter(
    (n) =>
      n.id === centerId ||
      n.proposed ||
      n.changeState === "retired" ||
      getCurrentPhase(n.lifecycle, asOfMs) !== "endOfLife",
  );
  const ids = new Set(visible.map((n) => n.id));
  return {
    nodes: visible,
    edges: edges.filter((e) => ids.has(e.source) && ids.has(e.target)),
  };
}

/**
 * Drop every card whose type the reader unticked in the Card types menu, then
 * drop any edge that lost an endpoint.
 *
 * The centred card is kept whatever its type: it is the subject of the diagram
 * rather than one of its neighbours, and hiding it would leave the view with
 * nothing to be centred on. Same carve-out `filterEndOfLifeNodes` makes, for
 * the same reason.
 *
 * With nothing hidden this returns the very arrays it was given — the view
 * feeds the result straight into layout memos, and a fresh array every render
 * would rebuild the whole graph.
 */
export function filterHiddenTypes(
  nodes: GNode[],
  edges: GEdge[],
  hidden: Set<string>,
  centerId?: string,
): { nodes: GNode[]; edges: GEdge[] } {
  if (hidden.size === 0) return { nodes, edges };
  const visible = nodes.filter((n) => n.id === centerId || !hidden.has(n.type));
  if (visible.length === nodes.length) return { nodes, edges };
  const ids = new Set(visible.map((n) => n.id));
  return {
    nodes: visible,
    edges: edges.filter((e) => ids.has(e.source) && ids.has(e.target)),
  };
}

/**
 * The edge type of the synthetic parent/child (containment) line the Reveal
 * tools draw. Not a relation type: the relation-type filter never drops it and
 * the Relation types menu never lists it. The one definition — the consumers
 * that create the line and the view-model helpers that skip it all read it.
 */
export const HIERARCHY_EDGE_TYPE = "hierarchy";

/** Every card reachable from `start` over `edges`, following them either way. */
function reachableFrom(start: string, edges: GEdge[]): Set<string> {
  const adjacency = new Map<string, string[]>();
  const link = (a: string, b: string) => {
    const list = adjacency.get(a);
    if (list) list.push(b);
    else adjacency.set(a, [b]);
  };
  for (const e of edges) {
    link(e.source, e.target);
    link(e.target, e.source);
  }
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length > 0) {
    const id = queue.shift()!;
    for (const next of adjacency.get(id) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return seen;
}

/** Every card that is an endpoint of at least one of `edges`. */
function endpointsOf(edges: GEdge[]): Set<string> {
  const ids = new Set<string>();
  for (const e of edges) {
    ids.add(e.source);
    ids.add(e.target);
  }
  return ids;
}

/**
 * Drop every line whose relation type the reader unticked in the Relation
 * types menu, then drop the cards THOSE lines disconnected — and only those.
 *
 * The filters upstream leave cards stranded by design (`filterHiddenTypes`
 * drops a line that lost an endpoint and keeps the card at its other end), so
 * "not connected" alone is not a reason to go: a card that already had no path
 * to the centre, or no line at all, before this filter stays exactly as it
 * was. Otherwise whether it showed would hinge on an unrelated toggle.
 *
 *  - With a `centerId` on the view, a card goes when it was reachable from the
 *    centre (over the lines, either direction) before the filter and is not
 *    after it. That reaches past the first hop: hide centre —X→ B and B —Y→ C
 *    goes with B, because C was only on the view through B. The centre itself
 *    is never removed.
 *  - Without one (TurboLens draws a whole proposed architecture), a card goes
 *    when it had a line before and has none now.
 *
 * Lines are keyed by relation type, never by card pair: a card linked to a
 * kept card through two relation types stays while either one is visible.
 * The synthetic `HIERARCHY_EDGE_TYPE` line is never dropped.
 *
 * With nothing hidden, or no line actually removed, this returns the very
 * arrays it was given; when lines go but no card does, `nodes` is still the
 * array it was given (see `filterHiddenTypes` — the layout memos key on it).
 */
export function filterHiddenRelationTypes(
  nodes: GNode[],
  edges: GEdge[],
  hidden: Set<string>,
  centerId?: string,
): { nodes: GNode[]; edges: GEdge[] } {
  if (hidden.size === 0) return { nodes, edges };
  const keptEdges = edges.filter((e) => e.type === HIERARCHY_EDGE_TYPE || !hidden.has(e.type));
  if (keptEdges.length === edges.length) return { nodes, edges };

  // Only ids that are cards on this view can be dropped: a line whose endpoint
  // is not among `nodes` must not make `nodes` look changed (a fresh array with
  // the same cards would rebuild every layout memo for nothing).
  const nodeIds = new Set(nodes.map((n) => n.id));
  const dropped = new Set<string>();
  const dropIfGone = (before: Iterable<string>, after: Set<string>) => {
    for (const id of before) if (!after.has(id) && nodeIds.has(id)) dropped.add(id);
  };
  if (centerId !== undefined && nodeIds.has(centerId)) {
    dropIfGone(reachableFrom(centerId, edges), reachableFrom(centerId, keptEdges));
  } else {
    dropIfGone(endpointsOf(edges), endpointsOf(keptEdges));
  }

  if (dropped.size === 0) return { nodes, edges: keptEdges };
  return {
    nodes: nodes.filter((n) => !dropped.has(n.id)),
    edges: keptEdges.filter((e) => !dropped.has(e.source) && !dropped.has(e.target)),
  };
}

/* ------------------------------------------------------------------ */
/*  Custom node data                                                   */
/* ------------------------------------------------------------------ */

export interface LdvNodeData {
  name: string;
  typeKey: string;
  typeLabel: string;
  /** Raw subtype key; the view resolves it to a label for display. */
  subtypeKey?: string;
  typeColor: string;
  typeIcon: string;
  category: string;
  nodeId?: string;
  onClick?: (id: string, shiftKey: boolean) => void;
  onLongPress?: (id: string) => void;
  dimmed?: boolean;
  usedHandles?: string[];
  proposed?: boolean;
  changeState?: TimelineChange;
  gainedLink?: boolean;
  lostLink?: boolean;
  /** The card the graph is built around — injected by the view, not the layout. */
  isCenter?: boolean;
  /** A card the reader expanded, pulling its relations onto the canvas. */
  isExpanded?: boolean;
  /** The ArchiMate element the card is drawn as — injected by the view while
   *  the reader has the ArchiMate notation on and the card's type or subtype
   *  is mapped; null (or absent) draws the house card. */
  archimateElement?: ArchimateElementId | null;
  [key: string]: unknown;
}

export interface LdvGroupData {
  label: string;
  color: string;
  /** The lane as the layout drew it, set once a drag refits it (`ldvLaneSizing.ts`). */
  fitBase?: BoxBase;
  [key: string]: unknown;
}

export interface LdvEdgeData {
  /** Relation type key this line stands for. Each line is exactly one relation
   *  type (several may connect the same card pair), so anything derived from the
   *  view — notably "Create diagram" — can stamp the real type instead of
   *  guessing one per card pair. `HIERARCHY_EDGE_TYPE` marks a synthetic parent/child line. */
  relType?: string;
  relLabel: string;
  /**
   * Relation flow direction, surfaced separately from `relLabel` so the edge
   * component can render it as a vector SVG arrow (→ / ↔ / ←) rather than a
   * Unicode glyph baked into the text — the glyph relies on a system-font
   * fallback that html-to-image can't embed, so it disappears in PNG/SVG
   * exports. Vector shapes rasterise identically live and in export.
   */
  flowDirection?: "forward" | "reverse" | "bidirectional";
  /** One endpoint is retired at the viewed date: this dependency is being
   *  severed by the transformation. Rendered in the error colour. */
  severed?: boolean;
  /** The relation is not in effect at the viewed date by its own dates:
   *  "planned" (not started yet) or "ended". A state, drawn dimmed in its own
   *  colour (`ldvEdgeStroke` / `edgeColors`). On an aggregate connector, set
   *  only when every merged relation shares it. */
  relationState?: RelationTimelineState;
  description?: string;
  /**
   * Aggregate mode: how many relations this one connector stands for. Unset on
   * an ordinary line. Rendered as its own span beside the verb rather than
   * baked into `relLabel`, so the label's length cap can never swallow it and
   * hiding the verbs still leaves the count.
   */
  count?: number;
  /**
   * The card-level endpoints behind this line — one pair on an ordinary line,
   * every merged relation on an aggregate connector. What hover reads to light
   * up exactly the cards a connector stands for, and what its tooltip lists.
   */
  members?: { source: string; target: string }[];
  connectedToHovered?: boolean;
  isHovered?: boolean;
  highlightMode?: boolean;
  /** Idle line style, injected by the view from the shared display settings. */
  lineStyle?: LdvEdgeLineStyle;
  /** Set on screen only, in ArchiMate notation, on a line drawn as its
   *  relation type's ArchiMate relationship (`decorateArchimateEdges`). */
  archimate?: LdvArchimateEdge;
  pathOffset?: number;
  minOffset?: number; // minimum offset to clear obstructing nodes
  labelT?: number;
  /** Explicit y for the horizontal run (staggered + kept clear of cards).
   *  Unset on side-handle and obstructed edges — those keep the default
   *  smoothstep shape. */
  centerY?: number;
  /** Channel route: bend points of an orthogonal polyline (endpoints
   *  excluded) for an edge that had to dodge rows of cards between its
   *  endpoints. Mutually exclusive with centerY. */
  waypoints?: { x: number; y: number }[];
  /** Layout-time handle points — lets the renderer detect a stale channel
   *  after a drag and fall back to the default shape. */
  anchors?: { sx: number; sy: number; tx: number; ty: number };
  onHover?: () => void;
  onLeave?: () => void;
  [key: string]: unknown;
}

/**
 * Clear the verb from every edge, for the "hide relationship labels" display
 * option.
 *
 * Applied AFTER layout on purpose: the layout detects colliding labels and
 * spreads them along their own paths, so building without labels would move
 * the edges — and edges must not shift when the verbs are merely hidden.
 *
 * The label the edge component renders is `data.relLabel`, NOT React Flow's
 * own `label` prop. Clearing the latter type-checks (RF's Edge declares it)
 * and does exactly nothing, which is how the option shipped inert once —
 * keeping the field name in one tested place is the point of this helper.
 */
export function stripEdgeLabels(edges: Edge[]): Edge[] {
  return edges.map((e) => {
    const d = e.data as LdvEdgeData | undefined;
    return d?.relLabel ? { ...e, data: { ...d, relLabel: "" } } : e;
  });
}


/* ------------------------------------------------------------------ */
/*  Build React Flow nodes + edges with per-group layout               */
/* ------------------------------------------------------------------ */

/**
 * Build the bracketed suffix an edge label carries when "Show relation values"
 * is on, e.g. `" [Leading]"`, `" [Owner · Leading]"` or, for the CRUD flags,
 * `" [Create · Read]"`. Every `single_select` value and every `boolean` flag
 * that is switched on contributes its label — the very values card detail shows
 * as badges (`relationAttributeBadges`), in schema order. Returns undefined when
 * the relation has no displayable value. `flowDirection` is intentionally
 * excluded — it is shown as a direction arrow, not a bracketed value.
 *
 * `resolveOptionLabel` localises an option (or, for a flag, the field) to its
 * display text; the caller binds it to the current locale. Pure (no React) so
 * it is unit-testable.
 */
export function relationValueSuffix(
  edge: GEdge,
  relTypeByKey: Map<string, RelationType>,
  resolveOptionLabel: (opt: FieldOption) => string,
): string | undefined {
  return relationAttributeSuffix(relTypeByKey.get(edge.type), edge.attributes, resolveOptionLabel);
}

export function buildLdvFlow(
  gNodes: GNode[],
  gEdges: GEdge[],
  types: CardType[],
  /**
   * Optional resolver that returns a bracketed suffix for a relation's
   * attribute values (selects and ticked yes/no flags), e.g. `" [Leading]"`.
   * Returns undefined when the relation has no displayable value. When omitted, labels render
   * exactly as before (label-only).
   */
  relValueResolver?: (edge: GEdge) => string | undefined,
  /**
   * Lane order, names and colours — `ldvLayers(categories, locale)` from the
   * category registry. Defaults to the four built-in layers.
   */
  layers: LdvLayers = DEFAULT_LDV_LAYERS,
): { nodes: Node[]; edges: Edge[] } {
  if (gNodes.length === 0) return { nodes: [], edges: [] };

  // For severing edges whose endpoint is retired at the viewed date.
  const changeStateById = new Map(gNodes.map((n) => [n.id, n.changeState]));

  // Build node ID set for edge validation
  const nodeIdSet = new Set(gNodes.map((n) => n.id));

  // Map nodeId → category
  const nodeCatMap = new Map<string, string>();
  for (const n of gNodes) {
    nodeCatMap.set(n.id, typeCategory(n.type, types));
  }

  // Group nodes by category
  const groups = new Map<string, GNode[]>();
  for (const n of gNodes) {
    const cat = nodeCatMap.get(n.id)!;
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat)!.push(n);
  }

  // Ordered categories
  const orderedCats = layers.order(groups.keys());

  // Valid edges (both endpoints exist)
  const validEdges = gEdges.filter((e) => nodeIdSet.has(e.source) && nodeIdSet.has(e.target));

  // Pass 1: compute layout for each group independently
  interface GroupLayout {
    cat: string;
    positioned: PositionedNode[];
    groupW: number;
    groupH: number;
    hGap: number;
  }
  const groupLayouts: GroupLayout[] = [];

  for (const cat of orderedCats) {
    const catNodes = groups.get(cat);
    if (!catNodes || catNodes.length === 0) continue;

    const catNodeIds = new Set(catNodes.map((n) => n.id));
    const intraEdges = validEdges.filter(
      (e) => catNodeIds.has(e.source) && catNodeIds.has(e.target),
    );

    const { positioned, width: innerW, height: innerH, hGap } = layoutGroup(catNodes, intraEdges);

    groupLayouts.push({
      cat,
      positioned,
      groupW: innerW + 2 * PAD + DRAG_ROOM,
      groupH: innerH + LABEL_H + 2 * PAD + DRAG_ROOM,
      hGap,
    });
  }

  if (groupLayouts.length === 0) return { nodes: [], edges: [] };

  // Cross-lane x-alignment: per-lane layouts are blind to edges that span
  // lanes, so connected cards land horizontally far apart and their edges run
  // as long diagonals. When cross-lane edges exist, nudge x positions so
  // linked cards line up vertically; otherwise keep the historical centred
  // placement (identical output for edge-free graphs).
  const crossEdges = validEdges.filter(
    (e) => nodeCatMap.get(e.source) !== nodeCatMap.get(e.target),
  );
  let laneGx: number[];
  if (crossEdges.length > 0) {
    const intraEdgesAll = validEdges.filter(
      (e) => nodeCatMap.get(e.source) === nodeCatMap.get(e.target),
    );
    const aligned = alignLanesX(
      groupLayouts.map((gl) => ({ positioned: gl.positioned, hGap: gl.hGap })),
      crossEdges,
      intraEdgesAll,
    );
    laneGx = aligned.map((a) => a.offsetX);
    groupLayouts.forEach((gl, i) => {
      gl.positioned = aligned[i].positioned;
      gl.groupW = aligned[i].innerW + 2 * PAD + DRAG_ROOM;
    });
  } else {
    const maxGroupW = Math.max(...groupLayouts.map((gl) => gl.groupW));
    laneGx = groupLayouts.map((gl) => Math.round((maxGroupW - gl.groupW) / 2));
  }

  // Pass 2: place groups vertically at their aligned (or centred) x
  const rfNodes: Node[] = [];
  let yOffset = 0;

  for (let gi = 0; gi < groupLayouts.length; gi++) {
    const gl = groupLayouts[gi];
    const catNodes = groups.get(gl.cat)!;
    const groupId = `group:${gl.cat}`;
    const gx = laneGx[gi];
    const gy = yOffset;

    rfNodes.push({
      id: groupId,
      type: "ldvGroup",
      position: { x: gx, y: gy },
      data: {
        label: layers.label(gl.cat),
        color: layers.color(gl.cat),
      } satisfies LdvGroupData,
      style: { width: gl.groupW, height: gl.groupH },
      selectable: false,
      draggable: false,
    });

    // Child nodes positioned relative to group
    for (const p of gl.positioned) {
      const nd = catNodes.find((n) => n.id === p.id)!;
      const relX = PAD + p.x;
      const relY = LABEL_H + PAD + p.y;

      rfNodes.push({
        id: nd.id,
        type: "ldvNode",
        position: { x: relX, y: relY },
        parentId: groupId,
        extent: "parent" as const,
        data: {
          name: nd.name,
          typeKey: nd.type,
          typeLabel: typeLabel(nd.type, types),
          subtypeKey: nd.subtype,
          typeColor: typeColor(nd.type, types),
          typeIcon: typeIcon(nd.type, types),
          category: gl.cat,
          proposed: nd.proposed,
          changeState: nd.changeState,
          gainedLink: nd.gainedLink,
          lostLink: nd.lostLink,
        } satisfies LdvNodeData,
        style: { width: LDV_NODE_W, height: LDV_NODE_H },
        draggable: false,
      });
    }

    yOffset += gl.groupH + GROUP_GAP;
  }

  // Lookup map for node-by-id, reused by the position + grouping passes below
  // (was a linear `.find()` inside each loop — O(N²)).
  const nodeById = new Map(rfNodes.map((n) => [n.id, n]));

  // Compute absolute center positions for each node (for edge routing)
  const absPos = new Map<string, { x: number; y: number }>();
  for (const n of rfNodes) {
    if (n.type === "ldvNode" && n.parentId) {
      const parent = nodeById.get(n.parentId);
      if (parent) {
        absPos.set(n.id, {
          x: parent.position.x + n.position.x + LDV_NODE_W / 2,
          y: parent.position.y + n.position.y + LDV_NODE_H / 2,
        });
      }
    }
  }

  // ONE LINE PER RELATION TYPE.
  //
  // Several relation types may connect the same two cards — an Organization that
  // *owns* an Application and one that *uses* it are different relationships — and
  // each gets its own line, with its own verb, flow direction and description.
  // Collapsing them into a single line labelled "uses / owns" hid that distinction
  // and forced an arbitrary type onto anything derived from the view (the
  // "Create diagram" action stamped only the first).
  //
  // Two rows of the SAME relation type between the same pair (either direction)
  // still collapse to one line — that is a duplicate edge, not a second
  // relationship. Mirrors `GET /reports/dependencies`, which keys on
  // `min:max:type`.
  //
  // Note the dependency TREE deliberately does the opposite (see
  // `dependencyAdjacency.ts`): it renders one child per neighbouring *card*, so
  // joining the verbs there is structural, not a stylistic choice.
  const seen = new Set<string>();
  const dedupedEdges: typeof validEdges = [];
  for (const e of validEdges) {
    const [lo, hi] = e.source < e.target ? [e.source, e.target] : [e.target, e.source];
    const key = `${lo}||${hi}||${e.type ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    dedupedEdges.push(e);
  }

  // Keep metamodel source→target direction on edges. The arrow (markerEnd) must
  // always point from the relation's semantic source to its target so that it
  // matches the metamodel definition. The label is ALWAYS the forward verb — a
  // reader follows the arrowhead, so source-verb-target reads correctly whichever
  // way the layout draws it (see CLAUDE.md on relation edge rendering). `flipped`
  // only tells handle routing to use top→bottom or bottom→top handles.
  const oriented: OrientedEdge[] = dedupedEdges.map((e) => {
    const sP = absPos.get(e.source);
    const tP = absPos.get(e.target);
    // Source→target preserved; flipped when target is above source visually
    const flipped = !!(sP && tP && tP.y < sP.y);
    // Append the relation's attribute values (e.g. " [Leading]", " [Create · Read]").
    const valueSuffix = relValueResolver?.(e) ?? "";
    // The direction is carried on `flowDirection` and rendered as a vector SVG
    // arrow next to the label by the edge component, so it survives image
    // export (a Unicode glyph baked into the text does not — see LdvEdgeData).
    return {
      source: e.source,
      target: e.target,
      relType: e.type,
      relLabel: (e.label || e.type) + valueSuffix,
      description: e.description,
      flipped,
      flowDirection: readFlowDir(e.attributes),
      ...(e.relationState ? { relationState: e.relationState } : {}),
    };
  });

  // Collect all node bounding boxes for obstruction + label overlap checks
  const allNodeBounds: NodeBounds[] = [];
  for (const [nid, pos] of absPos) {
    allNodeBounds.push({
      id: nid,
      x1: pos.x - LDV_NODE_W / 2,
      y1: pos.y - LDV_NODE_H / 2,
      x2: pos.x + LDV_NODE_W / 2,
      y2: pos.y + LDV_NODE_H / 2,
    });
  }

  // Also collect group label areas (top strip of each group box) for label overlap
  // These are not used for obstruction routing, only for label placement.
  const groupLabelBounds: Bounds[] = [];
  for (const n of rfNodes) {
    if (n.type === "ldvGroup") {
      const w = (n.style?.width as number) ?? 0;
      groupLabelBounds.push({
        x1: n.position.x,
        y1: n.position.y,
        x2: n.position.x + w,
        y2: n.position.y + LABEL_H + 8, // group label area + margin
      });
    }
  }

  // Map each node to its lane group (for gap bucketing + same-lane checks)
  const nodeGroupCat = new Map<string, string>();
  for (const n of rfNodes) {
    if (n.type === "ldvNode" && n.parentId) {
      const parent = nodeById.get(n.parentId);
      if (parent && parent.type === "ldvGroup") {
        nodeGroupCat.set(n.id, parent.id);
      }
    }
  }

  // Route every edge: ordered port assignment, obstruction clearance, offset
  // staggering, and label placement — see ldvEdgeRouting.ts.
  const { routes, usedHandles: allUsedHandles } = routeLdvEdges(
    oriented,
    absPos,
    allNodeBounds,
    groupLabelBounds,
    nodeGroupCat,
  );

  const rfEdges: Edge[] = oriented.map((e, i) => {
    // Arrowheads encode flow direction (see flowMarkers).
    const severed = relationSevered(changeStateById, e.source, e.target);
    return {
      id: `ldve-${i}`,
      source: e.source,
      target: e.target,
      sourceHandle: routes[i].sourceHandle,
      targetHandle: routes[i].targetHandle,
      type: "ldvEdge",
      label: e.relLabel,
      data: {
        relType: e.relType,
        relLabel: e.relLabel,
        flowDirection: e.flowDirection,
        description: e.description,
        severed,
        ...(e.relationState ? { relationState: e.relationState } : {}),
        ...routeEdgeData(routes[i]),
      } satisfies LdvEdgeData,
      animated: false,
      ...flowMarkers(e.flowDirection, severed),
    };
  });

  // Inject used handles into ldvNode data (handle selection happens after node creation)
  for (const n of rfNodes) {
    if (n.type === "ldvNode") {
      const used = allUsedHandles.get(n.id);
      (n.data as LdvNodeData).usedHandles = used ? [...used] : [];
    }
  }

  return { nodes: rfNodes, edges: rfEdges };
}

/* ------------------------------------------------------------------ */
/*  Aggregate mode                                                     */
/* ------------------------------------------------------------------ */

// Re-exported so every consumer — the view, its tests and the `loadDependencyView`
// module namespace extensions receive — reaches the aggregate layout through the
// same module as the plain one.
export {
  buildLdvAggregateFlow,
  LDV_AGGREGATE_LEVELS,
  CL_PAD,
  CL_HEADER_H,
  type LdvAggregateBy,
  type LdvAggregateFlow,
  type LdvClusterData,
} from "./ldvAggregate";

// Moved into `ldvLayoutShared.ts` so the aggregate builder can align its boxes
// with the very same pass; re-exported here because this module is the public
// face of the layout engine, and what `loadDependencyView` hands extensions.
export {
  alignLanesX,
  transposeRow,
  type LaneForAlign,
  type AlignedLane,
} from "./ldvLayoutShared";

// The view turns relations stored against their type the type's way before
// laying them out (#1140); exported from here so a consumer building its own
// graph from these builders can do the same.
export { orientEdgesToRelationTypes } from "./ldvLayoutShared";

// The view stamps each edge's `relationState` from its own `lifecycle` at the
// date it is drawn as of; exported for a consumer calling the builders directly.
export { withRelationStates } from "./ldvLayoutShared";

// Lane order, names and colours from the category registry; exported so an
// extension calling the builders can pass its instance's layers too.
export { ldvLayers, DEFAULT_LDV_LAYERS, type LdvLayers } from "./ldvLayoutShared";
