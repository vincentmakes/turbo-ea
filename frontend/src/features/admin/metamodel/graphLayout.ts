import {
  ARC_CLEARANCE,
  LAYER_GAP_Y,
  NODE_H,
  PAD_Y,
  SAME_LAYER_ARC_BASE,
  SAME_LAYER_ARC_STEP,
} from "./constants";

/**
 * How far the highest of a layer's same-layer arcs rises above its node tops.
 * The arcs are stacked upward, one step each, so the room they need grows with
 * their number.
 */
export function sameLayerArcLift(arcCount: number): number {
  return arcCount <= 0 ? 0 : SAME_LAYER_ARC_BASE + (arcCount - 1) * SAME_LAYER_ARC_STEP;
}

/**
 * The Y of each layer's node tops, top to bottom, given how many same-layer arcs
 * each layer draws. The room above a layer grows with its arcs: otherwise the top
 * layer's arcs leave the drawing (#1556) and a lower layer's run into the layer
 * above. A layer whose arcs fit the default spacing keeps it.
 */
export function layerTops(arcCounts: number[]): number[] {
  const tops: number[] = [];
  arcCounts.forEach((count, i) => {
    const arcRoom = sameLayerArcLift(count) + ARC_CLEARANCE;
    tops.push(
      i === 0
        ? Math.max(PAD_Y, arcRoom)
        : tops[i - 1] + NODE_H + Math.max(LAYER_GAP_Y, arcRoom),
    );
  });
  return tops;
}

/**
 * The height of the drawing: the lowest layer plus the bottom padding. Read from
 * the tops, so any room reserved for arcs is counted exactly where it was used.
 */
export function graphHeight(tops: number[]): number {
  return tops.length === 0 ? PAD_Y * 2 : tops[tops.length - 1] + NODE_H + PAD_Y;
}
