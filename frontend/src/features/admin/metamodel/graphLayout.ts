import {
  ARC_BASE,
  ARC_CLEARANCE,
  ARC_STEP,
  DIRECT_GAP_X,
  LABEL_W,
  LAYER_GAP_Y,
  MIN_GAP_Y,
  NODE_GAP_X,
  NODE_H,
  NODE_W,
  PAD_Y,
  RUN_SEP,
  RUN_STUB,
  RUN_TOUCH,
  TOP_MARGIN,
} from "./constants";

/** A horizontal extent. */
export interface Span {
  x1: number;
  x2: number;
}

/**
 * The left edge of each node of a row, from the row's own start, and the row's
 * width. A gap listed in `directGaps` (by the index of the node before it) holds a
 * straight side-to-side line, so it is wide enough for that line's label.
 */
export function rowColumns(
  count: number,
  directGaps: ReadonlySet<number>,
): { xs: number[]; width: number } {
  const xs: number[] = [];
  let x = 0;
  for (let i = 0; i < count; i++) {
    xs.push(x);
    x += NODE_W + (directGaps.has(i) ? DIRECT_GAP_X : NODE_GAP_X);
  }
  return { xs, width: count === 0 ? 0 : xs[count - 1] + NODE_W };
}

/**
 * The level each arc of a layer is drawn at (0 = nearest the nodes): the narrowest
 * first, each on the lowest level where it runs over nothing, so arcs nest and two
 * that do not overlap share a level. Arcs that only touch may share one.
 */
export function stackLevels(spans: Span[]): number[] {
  const levels = new Array<number>(spans.length).fill(0);
  const placed: Span[][] = [];
  const order = spans
    .map((_, i) => i)
    .sort((a, b) => spans[a].x2 - spans[a].x1 - (spans[b].x2 - spans[b].x1) || a - b);
  for (const i of order) {
    const { x1, x2 } = spans[i];
    let level = placed.findIndex((row) => row.every((s) => s.x2 <= x1 || s.x1 >= x2));
    if (level === -1) level = placed.push([]) - 1;
    placed[level].push(spans[i]);
    levels[i] = level;
  }
  return levels;
}

/** How far above the node tops the arc at a level runs. */
export function arcLift(level: number): number {
  return ARC_BASE + level * ARC_STEP;
}

/** The band above a layer that its arcs (labels included) take up. */
export function arcBand(levelCount: number): number {
  return levelCount === 0 ? 0 : arcLift(levelCount - 1) + ARC_CLEARANCE;
}

/** The free height a layer needs below it for the levels of runs, given the next arc band. */
export function gapHeight(runLevels: number, band: number): number {
  const runs = runLevels === 0 ? 0 : (runLevels - 1) * RUN_SEP + 2 * RUN_STUB;
  return Math.max(LAYER_GAP_Y - band, runs, MIN_GAP_Y);
}

/** How far into a gap the runs of a level lie; the levels sit in the middle of it. */
export function runOffset(level: number, runLevels: number, gap: number): number {
  return gap / 2 + (level - (runLevels - 1) / 2) * RUN_SEP;
}

/** Two vertical pieces this close read as one line. */
const MERGED_X = 4;

/** A horizontal run between two layers: where its line comes down and goes on down. */
export interface Run {
  above: number;
  below: number;
}

const spanOf = ({ above, below }: Run): Span => ({
  x1: Math.min(above, below),
  x2: Math.max(above, below),
});

/**
 * What it costs to have one run above another: their crossings, and far more when
 * the upper line goes on down exactly where the lower one comes down, so that the
 * two would be drawn as one.
 */
function costAbove(upper: Run, lower: Run): number {
  const u = spanOf(upper);
  const l = spanOf(lower);
  return (
    Number(upper.below > l.x1 && upper.below < l.x2) +
    Number(lower.above > u.x1 && lower.above < u.x2) +
    (Math.abs(upper.below - lower.above) < MERGED_X ? 10 : 0)
  );
}

/**
 * The level of each run of one gap (0 = uppermost): runs that would lie on one
 * another get different levels, then each level in turn moves to where the levels
 * cost least together.
 */
export function stackRuns(runs: Run[]): { levels: number[]; count: number } {
  const level = stackLevels(
    runs.map((run) => {
      const { x1, x2 } = spanOf(run);
      // Never less than a label, so that parallel straight lines each have a height
      // for theirs.
      const half = Math.max(x2 - x1 + RUN_TOUCH, LABEL_W) / 2;
      return { x1: (x1 + x2) / 2 - half, x2: (x1 + x2) / 2 + half };
    }),
  );
  const rows: Run[][] = [];
  runs.forEach((run, i) => (rows[level[i]] ??= []).push(run));
  const cost = rows.map((upper) =>
    rows.map((lower) =>
      upper.reduce((n, u) => lower.reduce((m, l) => m + costAbove(u, l), n), 0),
    ),
  );
  const total = (order: number[]) =>
    order.reduce((n, a, i) => order.slice(i + 1).reduce((m, b) => m + cost[a][b], n), 0);
  let order = rows.map((_, i) => i);
  for (const row of rows.keys()) {
    const others = order.filter((r) => r !== row);
    for (let at = 0; at < rows.length; at++) {
      const moved = [...others.slice(0, at), row, ...others.slice(at)];
      if (total(moved) < total(order)) order = moved;
    }
  }
  return { levels: level.map((l) => order.indexOf(l)), count: rows.length };
}

/**
 * The Y of each layer's node tops. `bands[i]` is the arc band above layer i,
 * `gaps[i]` the free height between layer i and that of layer i + 1. The room is
 * made above the layer that needs it: too little puts the top layer's arcs outside
 * the drawing (#1556) and a lower layer's into the layer above.
 */
export function layerTops(bands: number[], gaps: number[]): number[] {
  const tops: number[] = [];
  bands.forEach((band, i) => {
    tops.push(
      i === 0
        ? Math.max(PAD_Y, band + TOP_MARGIN)
        : tops[i - 1] + NODE_H + gaps[i - 1] + band,
    );
  });
  return tops;
}

/** The height of the drawing: nothing is drawn below the lowest layer. */
export function graphHeight(tops: number[]): number {
  return tops.length === 0 ? PAD_Y * 2 : tops[tops.length - 1] + NODE_H + PAD_Y;
}
