/**
 * Lays out and routes the metamodel graph: card types in one row per layer, one
 * line per relation type.
 *
 * The routing engine of the Layered Dependency View (`routeLdvEdges`) decides where
 * every line attaches, which neighbours are joined side to side, and the column in
 * which a line passes the layers it skips. Its heights are not used: that view gives
 * lines a fixed space, and with every relation type drawn at once its runs pile up
 * on the edge of a gap. Here each gap is made as high as its runs need. Also drawn
 * here, because that view never has them in a single row of nodes:
 * - a relation between two types of a layer that are not neighbours (or a second
 *   one between neighbours): an arc above the row, attached where the engine says;
 * - a self-relation: a small loop above its node;
 * - more lines than a side has slots: fanned out around the shared slot.
 *
 * Pure: no React, no measuring.
 */

import type { RelationType } from "@/types";
import { buildRoundedOrthPath } from "@/features/reports/ldvChannels";
import {
  routeLdvEdges,
  type NodeBounds,
  type OrientedEdge,
  type XY,
} from "@/features/reports/ldvEdgeRouting";
import { handleOffset } from "@/features/reports/ldvHandles";
import {
  CORNER_R,
  FAN_MAX,
  FAN_STEP,
  LABEL_H,
  LABEL_W,
  LAYER_GAP_Y,
  LAYER_LABEL_W,
  LOOP_HALF_W,
  NODE_H,
  NODE_W,
  PAD_X,
} from "./constants";
import {
  arcBand,
  arcLift,
  gapHeight,
  graphHeight,
  layerTops,
  rowColumns,
  runOffset,
  stackLevels,
  stackRuns,
  type Run,
  type Span,
} from "./graphLayout";

export type GraphRelation = Pick<
  RelationType,
  "key" | "label" | "source_type_key" | "target_type_key"
>;

export interface GraphEdge {
  key: string;
  d: string;
  label: string;
  /** The centre of the label. */
  labelX: number;
  labelY: number;
  srcType: string;
  tgtType: string;
}

export interface MetamodelGraphLayout {
  /** The top-left corner of each card type's node. */
  nodes: Record<string, XY>;
  /** The Y of each layer's node tops. */
  tops: number[];
  width: number;
  height: number;
  edges: GraphEdge[];
}

interface Rect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface Link {
  rel: GraphRelation;
  /** `side`: straight between two neighbours. `cross`: between two layers. */
  kind: "loop" | "arc" | "side" | "cross";
  srcLayer: number;
  tgtLayer: number;
  /** The level of a loop or arc above its layer. */
  level: number;
}

interface Cell {
  layer: number;
  col: number;
  x: number;
}

const NODE_SIZE = { w: NODE_W, h: NODE_H };
/** A column stays this far from the nodes it passes; the engine's keep 12. */
const COLUMN_CLEARANCE = FAN_MAX + 1;
/** Below the straight line that already leaves the middle of that side. */
const SIDE_SHIFT = 14;
/** Keeps arrowheads visible: a label stays this far from every node. */
const LABEL_NODE_GAP = 10;

function segmentsOf(line: XY[]): Rect[] {
  return line.slice(1).map((b, i) => {
    const a = line[i];
    return {
      x1: Math.min(a.x, b.x),
      y1: Math.min(a.y, b.y),
      x2: Math.max(a.x, b.x),
      y2: Math.max(a.y, b.y),
    };
  });
}

/** Whether two boxes share an area, not merely a border. */
function overlaps(a: Rect, b: Rect): boolean {
  return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
}

/* ------------------------------------------------------------------ */
/*  Attachment slots shared by several lines                           */
/* ------------------------------------------------------------------ */

/**
 * The engine has five slots on the top and bottom of a node; with more lines they
 * share. Lines ending on one point are moved a few pixels apart, ordered so that
 * the line that turns off first is on the outside and crosses none of the others.
 * Only an end and the bend beside it move, so every line stays orthogonal.
 */
export function fanSharedSlots(lines: XY[][]): XY[][] {
  const moved = lines.map((line) => line.map((p) => ({ ...p })));
  const groups = new Map<string, { end: XY; bend: XY; rank: number }[]>();
  for (const line of moved) {
    for (const [end, bend, next] of [line.slice(0, 3), line.slice(-3).reverse()]) {
      if (end.x !== bend.x) continue; // leaves through the side of the node
      const reach = 1 / (1 + Math.abs(bend.y - end.y));
      const key = `${end.x}|${end.y}`;
      const group = groups.get(key) ?? [];
      group.push({ end, bend, rank: Math.sign(next.x - end.x) * reach });
      groups.set(key, group);
    }
  }
  for (const group of groups.values()) {
    if (group.length === 1) continue;
    const middle = (group.length - 1) / 2;
    const step = Math.min(FAN_STEP, FAN_MAX / middle);
    group.sort((a, b) => a.rank - b.rank);
    group.forEach(({ end, bend }, i) => {
      end.x += (i - middle) * step;
      bend.x = end.x;
    });
  }
  return moved;
}

/** The line without the points it passes straight through. */
function withoutStraightPoints(line: XY[]): XY[] {
  return line.filter((p, i) => {
    const before = line[i - 1];
    const after = line[i + 1];
    if (!before || !after) return true;
    return !(before.x === p.x && p.x === after.x) && !(before.y === p.y && p.y === after.y);
  });
}

/* ------------------------------------------------------------------ */
/*  Labels                                                             */
/* ------------------------------------------------------------------ */

/** The points of a line a label may be centred on, its preferred one first. */
function labelSpots(line: XY[]): XY[] {
  const spots: XY[] = [];
  let best = -1;
  let preferred: XY = line[0];
  line.slice(1).forEach((b, i) => {
    const a = line[i];
    const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    // A horizontal run carries a label best: only its own line is under it.
    const weight = a.y === b.y ? length * 4 : length;
    if (weight > best) {
      best = weight;
      preferred = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
    const steps = Math.ceil(length / 8);
    for (let k = 0; k <= steps; k++) {
      spots.push({ x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps });
    }
  });
  return [preferred, ...spots];
}

const pillAt = ({ x, y }: XY): Rect => ({
  x1: x - LABEL_W / 2,
  y1: y - LABEL_H / 2,
  x2: x + LABEL_W / 2,
  y2: y + LABEL_H / 2,
});

/**
 * Puts each line's label on the line itself: clear of the nodes and of the labels
 * already placed, then over as few other lines as possible, then near the middle of
 * its longest run.
 */
export function placeLabels(lines: XY[][], nodes: Rect[]): XY[] {
  const keepOff = nodes.map((n) => ({
    x1: n.x1 - LABEL_NODE_GAP,
    y1: n.y1 - LABEL_NODE_GAP,
    x2: n.x2 + LABEL_NODE_GAP,
    y2: n.y2 + LABEL_NODE_GAP,
  }));
  const segments = lines.map(segmentsOf);
  const pills: Rect[] = [];
  return lines.map((line, i) => {
    const spots = labelSpots(line);
    let best = spots[0];
    let bestCost = Infinity;
    for (const spot of spots) {
      const pill = pillAt(spot);
      const onNodes = keepOff.filter((n) => overlaps(pill, n)).length;
      const onLabels = pills.filter((p) => overlaps(pill, p)).length;
      const covered = segments.filter(
        (segs, j) => j !== i && segs.some((s) => overlaps(pill, s)),
      ).length;
      const distance = Math.abs(spot.x - spots[0].x) + Math.abs(spot.y - spots[0].y);
      const cost = onNodes * 1_000_000 + onLabels * 100_000 + covered * 50 + distance;
      if (cost < bestCost) {
        bestCost = cost;
        best = spot;
      }
    }
    pills.push(pillAt(best));
    return best;
  });
}

/* ------------------------------------------------------------------ */
/*  Main entry point                                                   */
/* ------------------------------------------------------------------ */

/**
 * @param layers the card types of each layer, top to bottom and left to right
 * @param relations the relation types to draw; both ends must be in `layers`
 */
export function routeMetamodelGraph(
  layers: string[][],
  relations: GraphRelation[],
): MetamodelGraphLayout {
  const cells = new Map<string, Cell>();
  layers.forEach((keys, layer) => keys.forEach((key, col) => cells.set(key, { layer, col, x: 0 })));

  /* ---- Classify the relations ---- */
  const directGaps = layers.map(() => new Set<number>());
  const links = relations.map((rel): Link => {
    const src = cells.get(rel.source_type_key)!;
    const tgt = cells.get(rel.target_type_key)!;
    const link = { rel, srcLayer: src.layer, tgtLayer: tgt.layer, level: 0 };
    if (src.layer !== tgt.layer) return { ...link, kind: "cross" };
    if (src === tgt) return { ...link, kind: "loop" };
    const gap = Math.min(src.col, tgt.col);
    if (Math.abs(src.col - tgt.col) > 1 || directGaps[src.layer].has(gap)) {
      return { ...link, kind: "arc" };
    }
    directGaps[src.layer].add(gap);
    return { ...link, kind: "side" };
  });

  /* ---- Columns ---- */
  const rows = layers.map((keys, li) => rowColumns(keys.length, directGaps[li]));
  const contentW = Math.max(NODE_W, ...rows.map((r) => r.width));
  layers.forEach((keys, li) => {
    const start = LAYER_LABEL_W + PAD_X + (contentW - rows[li].width) / 2;
    keys.forEach((key, col) => {
      cells.get(key)!.x = start + rows[li].xs[col];
    });
  });
  const centreX = (key: string) => cells.get(key)!.x + NODE_W / 2;

  /* ---- Arc bands ---- */
  const bands = layers.map((_, li) => {
    const own = links.filter((l) => l.srcLayer === li && (l.kind === "loop" || l.kind === "arc"));
    const levels = stackLevels(
      own.map(({ kind, rel }): Span => {
        const a = centreX(rel.source_type_key);
        const b = centreX(rel.target_type_key);
        return kind === "loop"
          ? { x1: a - LABEL_W / 2, x2: a + LABEL_W / 2 }
          : { x1: Math.min(a, b), x2: Math.max(a, b) };
      }),
    );
    own.forEach((link, i) => {
      link.level = levels[i];
    });
    return arcBand(Math.max(-1, ...levels) + 1);
  });

  /* ---- Route, then make each gap as high as its runs need ---- */
  const routed = routeLinks(cells, links, layerTops(bands, bands.map(() => LAYER_GAP_Y)), bands);
  const gapOf = layers.map((_, gap) => {
    const runs = routed.flat().filter((stop) => stop.run?.gap === gap).map((stop) => stop.run!);
    const unique = [...new Set(runs)];
    const { levels, count } = stackRuns(unique);
    const height = gapHeight(count, bands[gap + 1] ?? 0);
    const offsets = new Map(unique.map((run, i) => [run, runOffset(levels[i], count, height)]));
    return { height, offsets };
  });
  const tops = layerTops(bands, gapOf.map((g) => g.height));
  const lines = fanSharedSlots(
    routed.map((stops) =>
      stops.map(({ x, layer, dy, run }) => ({
        x,
        y: run ? tops[run.gap] + NODE_H + gapOf[run.gap].offsets.get(run)! : tops[layer] + dy,
      })),
    ),
  ).map(withoutStraightPoints);
  const boxes = [...cells.values()].map(({ x, layer }) => ({
    x1: x,
    y1: tops[layer],
    x2: x + NODE_W,
    y2: tops[layer] + NODE_H,
  }));
  const labels = placeLabels(lines, boxes);

  /* ---- Fit the drawing around lines that pass outside the rows ---- */
  const xs = [
    ...lines.flatMap((line) => line.map((p) => p.x)),
    ...labels.flatMap((l) => [l.x - LABEL_W / 2, l.x + LABEL_W / 2]),
  ];
  const shift = Math.max(0, LAYER_LABEL_W + 8 - Math.min(Infinity, ...xs));
  const right = Math.max(LAYER_LABEL_W + PAD_X + contentW, ...xs);

  const nodes: Record<string, XY> = {};
  for (const [key, cell] of cells) nodes[key] = { x: cell.x + shift, y: tops[cell.layer] };
  return {
    nodes,
    tops,
    width: right + shift + PAD_X,
    height: graphHeight(tops),
    edges: links.map(({ rel }, i) => ({
      key: rel.key,
      d: buildRoundedOrthPath(
        lines[i].map((p) => ({ x: p.x + shift, y: p.y })),
        CORNER_R,
      ),
      label: rel.label,
      labelX: labels[i].x + shift,
      labelY: labels[i].y,
      srcType: rel.source_type_key,
      tgtType: rel.target_type_key,
    })),
  };
}

const onSideHandle = (handle: string) => handleOffset(handle, NODE_SIZE).dy === 0;

/** A run in the gap below layer `gap`. */
interface GapRun extends Run {
  gap: number;
}

/** A point of a line before the heights are known: on a run, or beside a layer. */
interface Stop {
  x: number;
  layer: number;
  /** From the layer's node tops; unused on a run. */
  dy: number;
  run?: GapRun;
}

/** Asks the engine where the lines go, for layers at `tops`. One line per link. */
function routeLinks(
  cells: Map<string, Cell>,
  links: Link[],
  tops: number[],
  bands: number[],
): Stop[][] {
  /* ---- The nodes as the engine sees them: each with its layer's arc band on top ---- */
  const centres = new Map<string, XY>();
  const lanes = new Map<string, string>();
  const bounds: NodeBounds[] = [];
  for (const [id, { x, layer }] of cells) {
    const y1 = tops[layer] - bands[layer];
    const y2 = tops[layer] + NODE_H;
    centres.set(id, { x: x + NODE_W / 2, y: (y1 + y2) / 2 });
    lanes.set(id, String(layer));
    bounds.push({ id, x1: x, y1, x2: x + NODE_W, y2 });
  }
  const sizeOf = (id: string) => {
    const cell = cells.get(id);
    return cell ? { w: NODE_W, h: NODE_H + bands[cell.layer] } : { w: 0, h: 0 };
  };

  /* ---- The lines the engine routes ---- */
  const oriented: OrientedEdge[] = [];
  const firstRoute = links.map(({ rel, kind, srcLayer, tgtLayer, level }) => {
    const { source_type_key: source, target_type_key: target } = rel;
    const first = oriented.length;
    if (kind === "arc") {
      // An arc is two short lines, each to a point above its own end, so that the
      // engine orders both ends among the node's other lines. A higher arc attaches
      // further in: arcs from one node do not cross.
      const dir = Math.sign(cells.get(target)!.x - cells.get(source)!.x);
      for (const [end, side] of [[source, dir], [target, -dir]] as const) {
        const point = `arc end ${oriented.length}`;
        const x = centres.get(end)!.x + side * (10_000 - level);
        centres.set(point, { x, y: tops[srcLayer] - bands[srcLayer] - 10 });
        oriented.push({ source: end, target: point, relLabel: "", flipped: true });
      }
    } else if (kind !== "loop") {
      oriented.push({ source, target, relLabel: "", flipped: srcLayer > tgtLayer });
    }
    return first;
  });
  const { routes } = routeLdvEdges(oriented, centres, bounds, [], lanes, sizeOf);

  /* ---- Back to the real nodes ---- */
  const at = (key: string, handle: string): Stop => {
    const { x, layer } = cells.get(key)!;
    const { dx, dy } = handleOffset(handle, NODE_SIZE);
    return { x: x + NODE_W / 2 + dx, layer, dy: NODE_H / 2 + dy };
  };
  // The sides that already hold a straight line to the neighbour.
  const taken = new Set<string>();
  links.forEach(({ kind, rel }, i) => {
    if (kind !== "side") return;
    taken.add(`${rel.source_type_key}|${routes[firstRoute[i]].sourceHandle.split("-")[0]}`);
    taken.add(`${rel.target_type_key}|${routes[firstRoute[i]].targetHandle.split("-")[0]}`);
  });
  const attach = (key: string, handle: string): Stop => {
    const stop = at(key, handle);
    if (taken.has(`${key}|${handle.split("-")[0]}`)) stop.dy += SIDE_SHIFT;
    return stop;
  };

  return links.map(({ rel, kind, srcLayer: layer, tgtLayer, level }, i): Stop[] => {
    const { source_type_key: source, target_type_key: target } = rel;
    const over = (a: Stop, b: Stop): Stop[] => {
      const dy = -arcLift(level);
      return [a, { ...a, dy }, { ...b, dy }, b];
    };
    if (kind === "loop") {
      const x = cells.get(source)!.x + NODE_W / 2;
      return over({ x: x - LOOP_HALF_W, layer, dy: 0 }, { x: x + LOOP_HALF_W, layer, dy: 0 });
    }
    const route = routes[firstRoute[i]];
    if (kind === "arc") {
      return over(
        at(source, route.sourceHandle),
        at(target, routes[firstRoute[i] + 1].sourceHandle),
      );
    }
    if (kind === "side") return [at(source, route.sourceHandle), at(target, route.targetHandle)];

    const s = attach(source, route.sourceHandle);
    const t = attach(target, route.targetHandle);
    const down = layer < tgtLayer;
    const runBetween = (gap: number, from: number, to: number): Stop[] => {
      const run = { gap, above: down ? from : to, below: down ? to : from };
      return [{ x: from, layer, dy: 0, run }, { x: to, layer, dy: 0, run }];
    };
    const srcGap = down ? layer : layer - 1;
    const tgtGap = down ? tgtLayer - 1 : tgtLayer;
    if (srcGap === tgtGap) return [s, ...runBetween(srcGap, s.x, t.x), t];

    // The column passing the skipped layers. The engine may have moved an attachment
    // to the next slot since it chose one, pushing the column into a node.
    const skipped = [...cells.values()].filter(
      (c) => c.layer > Math.min(layer, tgtLayer) && c.layer < Math.max(layer, tgtLayer),
    );
    const free = (x: number) =>
      skipped.every((c) => x <= c.x - COLUMN_CLEARANCE || x >= c.x + NODE_W + COLUMN_CLEARANCE);
    const detour = (x: number) => Math.abs(x - s.x) + Math.abs(x - t.x);
    const midY = tops[down ? layer + 1 : layer - 1] + NODE_H / 2;
    const path = [
      { x: s.x, y: tops[layer] },
      ...(route.waypoints ?? []),
      { x: t.x, y: tops[tgtLayer] },
    ];
    const chosen = path.find(
      (p, k) => k > 0 && p.x === path[k - 1].x && p.y > midY !== path[k - 1].y > midY,
    );
    const column = [
      chosen?.x ?? t.x,
      t.x,
      ...skipped
        .flatMap((c) => [c.x - COLUMN_CLEARANCE, c.x + NODE_W + COLUMN_CLEARANCE])
        .sort((a, b) => detour(a) - detour(b) || a - b),
    ].find(free)!;

    // Out through the side only when no neighbour stands before the column.
    const clear = (end: Stop) =>
      ![...cells.values()].some(
        (c) =>
          c.layer === end.layer &&
          c.x < Math.max(end.x, column) &&
          c.x + NODE_W > Math.min(end.x, column),
      );
    const srcSide = onSideHandle(route.sourceHandle);
    const tgtSide = onSideHandle(route.targetHandle);
    const srcOut = srcSide && clear(s);
    const tgtOut = tgtSide && clear(t);
    const from = srcSide && !srcOut ? at(source, down ? "b-3" : "ts-3") : s;
    const to = tgtSide && !tgtOut ? at(target, down ? "t-3" : "bt-3") : t;

    const middle: Stop[] = [];
    if (srcOut) middle.push({ ...from, x: column });
    else if (from.x !== column) middle.push(...runBetween(srcGap, from.x, column));
    if (tgtOut) middle.push({ ...to, x: column });
    else if (to.x !== column || middle.length === 0) {
      middle.push(...runBetween(tgtGap, column, to.x));
    }
    return [from, ...middle, to];
  });
}
