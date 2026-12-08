import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ARCHIMATE_RELATIONSHIPS } from "@/lib/archimate";
import { ARCHIMATE_MARKERS, type ArchimateMarkerShape } from "@/lib/archimateNodeShapes";
import LdvArchimateMarkers from "./LdvArchimateMarkers";
import { markerOverhang } from "./archimateSvg";

const R = ARCHIMATE_RELATIONSHIPS;
const START = { x: 10, y: 20, angle: -90 };
const END = { x: 110, y: 220, angle: 90 };

function draw(props: Partial<Parameters<typeof LdvArchimateMarkers>[0]> = {}) {
  const { container } = render(
    <svg>
      <LdvArchimateMarkers
        atStart={null}
        atEnd={null}
        start={START}
        end={END}
        color="red"
        backdrop="white"
        strokeWidth={1.2}
        {...props}
      />
    </svg>,
  );
  return [...container.querySelectorAll("g[data-archimate-marker]")] as SVGGElement[];
}

/** The drawn primitive inside a marker group (its only shape). */
const shapeOf = (g: Element) => g.querySelector("path, ellipse")!;

describe("LdvArchimateMarkers", () => {
  it("draws nothing for a line with no marker at either end (Association)", () => {
    expect(draw({ atStart: R.association.source, atEnd: R.association.target })).toEqual([]);
  });

  it("places each end at its live point, rotated into the terminal, scaled 1.4", () => {
    const [start, end] = draw({ atStart: R.assignment.source, atEnd: R.assignment.target });
    expect(start.getAttribute("data-archimate-marker")).toBe("oval-filled");
    // The ball is centred on its terminal, so it is drawn its radius back:
    // its foremost point, not its centre, touches the card.
    expect(start.getAttribute("transform")).toBe(
      "translate(10 20) rotate(-90) scale(1.4) translate(-3 0)",
    );
    expect(end.getAttribute("data-archimate-marker")).toBe("block-filled");
    expect(end.getAttribute("transform")).toBe(
      "translate(110 220) rotate(90) scale(1.4) translate(0 0)",
    );
    expect(start.style.pointerEvents).toBe("none");
  });

  it("keeps Assignment's whole ball outside the card it touches", () => {
    // A line entering a card's left side at (100, 50), running rightwards.
    const [ball] = draw({ atStart: null, atEnd: R.assignment.source, end: { x: 100, y: 50, angle: 0 } });
    expect(ball.getAttribute("transform")).toBe(
      "translate(100 50) rotate(0) scale(1.4) translate(-3 0)",
    );
    // So, on the page: centre at 100 - 3 × 1.4 = 95.8, radius 4.2 — from
    // 91.6 to exactly 100, the outline, and no further.
    const disc = ball.querySelector("ellipse")!;
    expect([disc.getAttribute("cx"), disc.getAttribute("rx")]).toEqual(["0", "3"]);
  });

  it("draws only the end that has a marker", () => {
    const [only] = draw({ atStart: null, atEnd: R.triggering.target });
    expect(only.getAttribute("transform")).toBe(
      "translate(110 220) rotate(90) scale(1.4) translate(0 0)",
    );
    const [first] = draw({ atStart: R.composition.source, atEnd: null });
    expect(first.getAttribute("data-archimate-marker")).toBe("diamondThin-filled-10");
    expect(first.getAttribute("transform")).toBe(
      "translate(10 20) rotate(-90) scale(1.4) translate(0 0)",
    );
  });

  it("fills a filled marker with the line colour, stroked at the line's width", () => {
    const [g] = draw({ atEnd: R.triggering.target });
    const p = shapeOf(g);
    expect(p.getAttribute("d")).toBe("M -1.1 0 L -8.1 3.5 L -8.1 -3.5 Z");
    expect(p.getAttribute("fill")).toBe("red");
    expect(p.getAttribute("stroke")).toBe("red");
    expect(Number(p.getAttribute("stroke-width"))).toBeCloseTo(1.2 / 1.4, 10);
    expect(p.getAttribute("stroke-dasharray")).toBeNull();
  });

  it("fills a closed hollow marker with the opaque backdrop, so the line beneath is hidden", () => {
    for (const marker of [R.realization.target, R.specialization.target, R.aggregation.source]) {
      const [g] = draw({ atEnd: marker });
      const p = shapeOf(g);
      expect(p.getAttribute("fill")).toBe("white");
      expect(p.getAttribute("stroke")).toBe("red");
    }
  });

  it("leaves an open marker unfilled (Serving, Access, Influence, directed Association)", () => {
    for (const marker of [
      R.serving.target,
      R.access.target,
      R.influence.target,
      R["association-directed"].target,
    ]) {
      const [g] = draw({ atEnd: marker });
      const p = shapeOf(g);
      expect(p.getAttribute("fill")).toBe("none");
      expect(p.getAttribute("stroke")).toBe("red");
    }
  });

  it("paints in whatever colour and width the line has now", () => {
    const [g] = draw({ atEnd: R.triggering.target, color: "blue", strokeWidth: 2.8 });
    const p = shapeOf(g);
    expect(p.getAttribute("fill")).toBe("blue");
    expect(p.getAttribute("stroke")).toBe("blue");
    expect(Number(p.getAttribute("stroke-width"))).toBeCloseTo(2, 10);
  });

  it("fades with a faded line, keeping a hollow marker's backdrop opaque", () => {
    const [filled] = draw({ atEnd: R.triggering.target, opacity: 0.5 });
    const fade = shapeOf(filled).parentElement!;
    expect(fade.getAttribute("stroke-opacity")).toBe("0.5");
    expect(fade.getAttribute("fill-opacity")).toBe("0.5");
    const [hollow] = draw({ atEnd: R.realization.target, opacity: 0.7 });
    const keep = shapeOf(hollow).parentElement!;
    expect(keep.getAttribute("stroke-opacity")).toBe("0.7");
    expect(keep.getAttribute("fill-opacity")).toBe("1");
    const [open] = draw({ atEnd: R.serving.target, opacity: 0.7 });
    expect(shapeOf(open).parentElement!.getAttribute("fill-opacity")).toBe("0.7");
  });

  it("adds no fade wrapper on a line at full strength", () => {
    const [g] = draw({ atEnd: R.triggering.target });
    expect(shapeOf(g).parentElement).toBe(g);
  });
});

describe("markerOverhang", () => {
  const shape = (prims: ArchimateMarkerShape["prims"], tip: [number, number] = [0, 0]) =>
    ({ prims, tip, lineEnd: [0, 0], filled: true }) as ArchimateMarkerShape;
  const prim = (tag: string, attrs: Record<string, number | string>) =>
    ({ tag, attrs, fill: "ink", stroke: "ink" }) as ArchimateMarkerShape["prims"][number];

  it("is the oval's radius and nothing for every marker that ends at its tip", () => {
    expect(markerOverhang(ARCHIMATE_MARKERS["oval-filled"])).toBe(3);
    for (const [key, m] of Object.entries(ARCHIMATE_MARKERS)) {
      if (key !== "oval-filled") expect([key, markerOverhang(m)]).toEqual([key, 0]);
    }
  });

  it("reads how far each kind of primitive reaches past the tip", () => {
    expect(markerOverhang(shape([prim("ellipse", { cx: 1, cy: 0, rx: 2.5, ry: 9 })]))).toBe(3.5);
    expect(markerOverhang(shape([prim("circle", { cx: -1, cy: 0, r: 4 })]))).toBe(3);
    expect(markerOverhang(shape([prim("rect", { x: -6, y: -2, width: 8, height: 4 })]))).toBe(2);
    expect(markerOverhang(shape([prim("line", { x1: -5, y1: 9, x2: 1.5, y2: -9 })]))).toBe(1.5);
    expect(markerOverhang(shape([prim("line", { x1: 2.5, y1: 9, x2: -5, y2: -9 })]))).toBe(2.5);
    // A path's x is every other number: the y of 7 is not a reach.
    expect(markerOverhang(shape([prim("path", { d: "M -4 7 L 2.25 -7 L -4 0 Z" })]))).toBe(2.25);
    expect(markerOverhang(shape([prim("polyline", { points: "-8 3 1 9 -8 -3" })]))).toBe(1);
    expect(markerOverhang(shape([prim("polygon", { points: "-8,3 -1,9 -8,-3" })]))).toBe(0);
  });

  it("takes the farthest of several primitives, measured from the tip", () => {
    const two = [prim("path", { d: "M -9 0 L -2 0" }), prim("ellipse", { cx: 0, cy: 0, rx: 3, ry: 3 })];
    expect(markerOverhang(shape(two))).toBe(3);
    expect(markerOverhang(shape(two, [1, 0]))).toBe(2);
    expect(markerOverhang(shape(two, [5, 0]))).toBe(0);
  });

  it("reads every SVG number form, exponents and bare fractions included", () => {
    const path = (d: string) => markerOverhang(shape([prim("path", { d })]));
    expect(path("M -1e1 0 L .5 0")).toBe(0.5);
    expect(path("M-4-7L2.5e-1,9Z")).toBe(0.25);
    expect(path("M -4 0 L +1.5 0")).toBe(1.5);
    expect(path("M -4 0 L 2. 0")).toBe(2);
    expect(path("M -4 0 L 1E0 0")).toBe(1);
    // An implicit lineto after the moveto's pair is still x, y pairs.
    expect(path("M -9 0 -4 2 1.75 -2")).toBe(1.75);
    expect(markerOverhang(shape([prim("polyline", { points: "-8,3 .5e1,9" })]))).toBe(5);
  });

  it("refuses geometry it cannot measure rather than measuring it wrong", () => {
    const path = (d: string) => () => markerOverhang(shape([prim("path", { d })]));
    expect(path("M 0 0 l 5 0")).toThrow(/unsupported path command "l"/);
    expect(path("M 0 0 C 1 2 3 4 5 6")).toThrow(/unsupported path command "C"/);
    expect(path("M 0 0 H 5")).toThrow(/unsupported path command "H"/);
    expect(path("M 0 0 A 1 1 0 0 1 2 2")).toThrow(/unsupported path command "A"/);
    expect(path("0 0 L 5 0")).toThrow(/must start with a command/);
    expect(path("M 0 0 L 5")).toThrow(/odd coordinate count/);
    expect(path("M 0 0 L")).toThrow(/L without coordinates/);
    expect(path("M 0 0 Z 4 4")).toThrow(/Z takes no coordinates/);
    expect(path("M 0 0 L 5 0 #")).toThrow(/unreadable ArchiMate marker geometry/);
    const points = (p: string) => () => markerOverhang(shape([prim("polygon", { points: p })]));
    expect(points("-8 3 1")).toThrow(/odd coordinate count/);
    expect(points("-8 3 L 1 9")).toThrow(/numbers only/);
    expect(points("-8 3; 1 9")).toThrow(/unreadable/);
  });

  it("measures a path without a d, and a shape without points, as reaching nothing", () => {
    expect(markerOverhang(shape([prim("path", {})]))).toBe(0);
    expect(markerOverhang(shape([prim("polygon", {})]))).toBe(0);
  });
});
