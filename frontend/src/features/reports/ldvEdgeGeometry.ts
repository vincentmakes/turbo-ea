import { Position } from "@xyflow/react";
import type { XY } from "./ldvEdgeRouting";

/**
 * The geometry rules a Layered Dependency View edge applies at render time,
 * between the layout-time route it was given and the live handle positions
 * React Flow reports.
 */

export interface EdgeAnchors {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
}

/** How far (px) a live handle may drift from its layout-time anchor before the
 *  stored bends are considered stale. */
export const ANCHOR_TOLERANCE = 4;

/**
 * Channel-routed edges carry an orthogonal waypoint polyline that dodges the
 * rows of cards between their endpoints. It is honoured only while the live
 * handle positions still match the layout-time anchors — a dragged endpoint
 * invalidates the stored bends, and the edge then degrades to the default
 * smoothstep shape instead of a broken polyline.
 *
 * Returns the full polyline (live source, snapped bends, live target), or
 * `null` when there are no fresh waypoints. The first and last bend are snapped
 * onto the live handle along the axis their segment runs on, so every segment
 * is exactly orthogonal despite the few px of live-vs-layout measurement drift
 * the anchor tolerance admits — that drift used to render as visibly tilted
 * "verticals".
 */
export function liveWaypointPolyline(
  waypoints: XY[] | undefined,
  anchors: EdgeAnchors | undefined,
  source: XY,
  target: XY,
): XY[] | null {
  if (!waypoints || waypoints.length === 0 || !anchors) return null;
  const fresh =
    Math.abs(anchors.sx - source.x) < ANCHOR_TOLERANCE &&
    Math.abs(anchors.sy - source.y) < ANCHOR_TOLERANCE &&
    Math.abs(anchors.tx - target.x) < ANCHOR_TOLERANCE &&
    Math.abs(anchors.ty - target.y) < ANCHOR_TOLERANCE;
  if (!fresh) return null;
  const wps = waypoints.map((p) => ({ ...p }));
  const first = wps[0];
  if (Math.abs(first.x - anchors.sx) < 1) first.x = source.x;
  else if (Math.abs(first.y - anchors.sy) < 1) first.y = source.y;
  const last = wps[wps.length - 1];
  if (Math.abs(last.x - anchors.tx) < 1) last.x = target.x;
  else if (Math.abs(last.y - anchors.ty) < 1) last.y = target.y;
  return [source, ...wps, target];
}

/** Default label anchor on a polyline: the midpoint of its longest segment. */
export function longestSegmentMidpoint(pts: XY[]): XY {
  let bi = 0;
  let bl = -1;
  for (let k = 0; k + 1 < pts.length; k++) {
    const l = Math.abs(pts[k + 1].x - pts[k].x) + Math.abs(pts[k + 1].y - pts[k].y);
    if (l > bl) {
      bl = l;
      bi = k;
    }
  }
  return { x: (pts[bi].x + pts[bi + 1].x) / 2, y: (pts[bi].y + pts[bi + 1].y) / 2 };
}

/**
 * The routing engine pins a smoothstep edge's horizontal run to an explicit
 * centerY (staggered against other runs and kept clear of cards). It is
 * honoured only while it still lies between the live handle Ys — after a drag
 * the stored value can go stale, and a centerY outside the span would make
 * the path double back on itself.
 */
export function effectiveCenterY(
  routedCenterY: number | undefined,
  sourceY: number,
  targetY: number,
): number | undefined {
  return routedCenterY !== undefined &&
    routedCenterY > Math.min(sourceY, targetY) + 8 &&
    routedCenterY < Math.max(sourceY, targetY) - 8
    ? routedCenterY
    : undefined;
}

/**
 * The smoothstep bend offset. If the edge must clear an obstruction, at least
 * `minOffset` (large offsets flip the smoothstep into its wrap-around shape,
 * which is what routes around the card); otherwise the offset is kept well
 * inside the handle span so the bend stubs never fight the pinned centerY.
 */
export function effectiveOffset(
  rawOffset: number,
  minOffset: number,
  centerY: number | undefined,
  sourceY: number,
  targetY: number,
): number {
  if (minOffset > 0) return Math.max(rawOffset, minOffset);
  if (centerY !== undefined) {
    return Math.max(
      4,
      Math.min(rawOffset, Math.abs(centerY - sourceY) - 6, Math.abs(targetY - centerY) - 6),
    );
  }
  const verticalGap = Math.abs(targetY - sourceY);
  return Math.min(rawOffset, Math.max(10, verticalGap * 0.48));
}

/**
 * The direction (degrees, SVG frame: 0 = +x, 90 = +y, i.e. down) in which a
 * line runs INTO the card it ends at, seen from outside that card. A handle on
 * the card's top is entered moving down, one on its bottom moving up, and so on.
 */
const INTO_SIDE: Record<Position, number> = {
  [Position.Top]: 90,
  [Position.Bottom]: -90,
  [Position.Left]: 0,
  [Position.Right]: 180,
};

/**
 * The angle an ArchiMate marker is drawn at, at one end of a line: the
 * direction in which the line runs INTO that end's terminal. The marker
 * geometry is drawn for a line running along +x into its terminal, so this is
 * the rotation it gets.
 *
 * From the end segment of the live waypoint polyline when there is one — its
 * last segment at the target, and at the source its first segment read
 * BACKWARDS, since the path travels away from the source. Otherwise (and for a
 * degenerate zero-length end segment) from the handle side: a smooth-step path
 * leaves and arrives along the handle's normal, so it enters the card against
 * that side's outward direction at both ends.
 */
export function markerAngle(
  end: "start" | "end",
  polyline: readonly XY[] | null,
  side: Position,
): number {
  if (polyline && polyline.length >= 2) {
    const n = polyline.length;
    const [from, to] = end === "end" ? [polyline[n - 2], polyline[n - 1]] : [polyline[1], polyline[0]];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    // `+ 0` turns atan2's -0 into 0, so a rightward segment reads exactly 0.
    if (dx !== 0 || dy !== 0) return (Math.atan2(dy, dx) * 180) / Math.PI + 0;
  }
  return INTO_SIDE[side];
}

/**
 * React Flow ends an edge on the OUTER edge of its handle, which is centred on
 * the card's outline: half a handle (`ldvViewModel.handleStyle`'s 5px) outside
 * it. An ArchiMate marker must touch the outline itself.
 */
const MARKER_HANDLE_INSET = 2.5;

/** Where a marker's tip goes: the edge's live endpoint moved `inset` px along
 *  `angle` (towards and onto the card's outline). */
function markerTip(point: XY, angle: number, inset: number): XY {
  const rad = (angle * Math.PI) / 180;
  // Rounded to 0.001 px so the axis-aligned cases are exact (cos 90° is not 0
  // in floating point), and `+ 0` keeps a -0 out of the result.
  const step = (v: number) => Math.round(v * inset * 1000) / 1000 + 0;
  return { x: point.x + step(Math.cos(rad)), y: point.y + step(Math.sin(rad)) };
}

/**
 * Where and at what angle an ArchiMate marker is drawn at one end of a line:
 * the live endpoint brought onto the card's outline, rotated by
 * {@link markerAngle}.
 */
export function markerPlacement(
  point: XY,
  end: "start" | "end",
  polyline: readonly XY[] | null,
  side: Position,
): XY & { angle: number } {
  const angle = markerAngle(end, polyline, side);
  return { ...markerTip(point, angle, MARKER_HANDLE_INSET), angle };
}

/**
 * The point on the card's outline that one end of a line reaches once it is
 * carried on past React Flow's endpoint (the handle's outer edge): the same
 * point a marker at that end puts its tip on ({@link markerPlacement}), so a
 * line and its marker always meet the outline together.
 */
export function outlinePoint(
  point: XY,
  end: "start" | "end",
  polyline: readonly XY[] | null,
  side: Position,
): XY {
  const { x, y } = markerPlacement(point, end, polyline, side);
  return { x, y };
}

/**
 * A finished edge path carried on to the card outline at the ends given: a
 * straight, collinear piece from `start` to the path's first point, and one
 * from its last point to `end` (null leaves that end as it is).
 *
 * A house card bridges React Flow's half-handle gap with its used-handle dot;
 * a stencil card draws none (the dot sat on every marker's tip), so without
 * this a line stopped 2.5 px short of a stencil's outline. Only the drawn
 * path is extended: the endpoints that route the edge and the path that
 * places its label are left alone, so nothing moves but the last 2.5 px.
 * The first moveto becomes a lineto from `start`, keeping one subpath so a
 * dash pattern runs on unbroken. A path that is empty or does not open with a
 * moveto is returned as given.
 */
export function extendPathToOutline(path: string, start: XY | null, end: XY | null): string {
  if (!path.startsWith("M")) return path;
  let d = path;
  if (start) d = `M ${start.x} ${start.y} L ${d.slice(1).trimStart()}`;
  if (end) d = `${d} L ${end.x} ${end.y}`;
  return d;
}
