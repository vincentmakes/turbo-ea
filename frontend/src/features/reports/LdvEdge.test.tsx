import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { getSmoothStepPath, Position, type EdgeProps } from "@xyflow/react";
import { ARCHIMATE_RELATIONSHIPS } from "@/lib/archimate";
import { LdvEdgeComponent } from "./LayeredDependencyView";

/**
 * One Layered Dependency View line, rendered for real. The only tie to React
 * Flow's store is the yes / no "is this end's card a stencil", read through
 * `useStore` — stubbed below over a node lookup each test fills.
 */
const nodeLookup = vi.hoisted(
  () => new Map<string, { type?: string; data: Record<string, unknown> }>(),
);

vi.mock("@xyflow/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@xyflow/react")>()),
  useStore: <T,>(selector: (s: { nodeLookup: typeof nodeLookup }) => T) =>
    selector({ nodeLookup }),
}));

const R = ARCHIMATE_RELATIONSHIPS;
const HOUSE = { type: "ldvNode", data: { archimateElement: null } };
const STENCIL = { type: "ldvNode", data: { archimateElement: "application-component" } };

// A line leaving the source's bottom at (100, 50) for the target's top at
// (100, 200): React Flow's endpoints, 2.5 px outside each card's outline.
const GEOMETRY = {
  sourceX: 100,
  sourceY: 50,
  targetX: 100,
  targetY: 200,
  sourcePosition: Position.Bottom,
  targetPosition: Position.Top,
};

function draw(
  ends: { source: typeof HOUSE; target: typeof HOUSE },
  data: Record<string, unknown> = {},
  markerEnd?: string,
) {
  nodeLookup.clear();
  nodeLookup.set("s", ends.source);
  nodeLookup.set("t", ends.target);
  const props = {
    id: "e1",
    source: "s",
    target: "t",
    ...GEOMETRY,
    data,
    markerEnd,
  } as unknown as EdgeProps;
  const { container } = render(
    <svg>
      <LdvEdgeComponent {...props} />
    </svg>,
  );
  const visible = container.querySelector("path.react-flow__edge-path")!;
  // The wide transparent hover target, with the line's title.
  const hover = [...container.querySelectorAll("path")].find(
    (p) => p.getAttribute("stroke-width") === "14",
  )!;
  return { container, visible, hover };
}

/** The path the routing builds for GEOMETRY, before any extension. */
const [ROUTED] = getSmoothStepPath({ ...GEOMETRY, borderRadius: 8, offset: 20 });

describe("LdvEdgeComponent line ends", () => {
  it("draws the routed path unchanged between two house cards (Standard)", () => {
    const { visible, hover } = draw({ source: HOUSE, target: HOUSE });
    expect(visible.getAttribute("d")).toBe(ROUTED);
    expect(hover.getAttribute("d")).toBe(ROUTED);
  });

  it("treats a node that is not a card, or is missing, as no stencil", () => {
    const lane = { type: "ldvGroup", data: { archimateElement: "capability" } };
    const { visible } = draw({ source: lane, target: HOUSE });
    expect(visible.getAttribute("d")).toBe(ROUTED);
  });

  it("carries the line on to a stencil source's outline, and only there", () => {
    const { visible, hover } = draw({ source: STENCIL, target: HOUSE });
    const d = `M 100 47.5 L ${ROUTED.slice(1)}`;
    expect(visible.getAttribute("d")).toBe(d);
    expect(hover.getAttribute("d")).toBe(d);
  });

  it("carries a built-in arrowhead's end on to a stencil target's outline", () => {
    const { visible } = draw({ source: HOUSE, target: STENCIL }, {}, "url(#arrow)");
    expect(visible.getAttribute("d")).toBe(`${ROUTED} L 100 202.5`);
    expect(visible.getAttribute("marker-end")).toBe("url(#arrow)");
  });

  it("extends both ends of a line between two stencils (an Association)", () => {
    const { visible } = draw(
      { source: STENCIL, target: STENCIL },
      { archimate: { atStart: null, atEnd: null, line: R.association.line, verb: "uses" } },
    );
    expect(visible.getAttribute("d")).toBe(`M 100 47.5 L ${ROUTED.slice(1)} L 100 202.5`);
  });

  it("puts the line's end and its ArchiMate marker's tip on the same outline point", () => {
    const { container, visible } = draw(
      { source: STENCIL, target: STENCIL },
      {
        archimate: {
          atStart: R.serving.source,
          atEnd: R.serving.target,
          line: R.serving.line,
          verb: "serves",
        },
      },
    );
    const d = visible.getAttribute("d")!;
    expect(d.endsWith(" L 100 202.5")).toBe(true);
    const [marker] = container.querySelectorAll("g[data-archimate-marker]");
    expect(marker.getAttribute("transform")).toMatch(/^translate\(100 202\.5\) rotate\(90\)/);
  });
});
