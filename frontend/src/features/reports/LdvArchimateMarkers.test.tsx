import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ARCHIMATE_RELATIONSHIPS } from "@/lib/archimate";
import LdvArchimateMarkers from "./LdvArchimateMarkers";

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
    expect(start.getAttribute("transform")).toBe(
      "translate(10 20) rotate(-90) scale(1.4) translate(0 0)",
    );
    expect(end.getAttribute("data-archimate-marker")).toBe("block-filled");
    expect(end.getAttribute("transform")).toBe(
      "translate(110 220) rotate(90) scale(1.4) translate(0 0)",
    );
    expect(start.style.pointerEvents).toBe("none");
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
