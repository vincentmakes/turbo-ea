import type { ReactNode } from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { getSmoothStepPath, Position, type EdgeProps } from "@xyflow/react";
import { ARCHIMATE_RELATIONSHIPS } from "@/lib/archimate";
import { LdvEdgeComponent } from "./LayeredDependencyView";

/**
 * One Layered Dependency View line, rendered for real. The only tie to React
 * Flow's store is the yes / no "is this end's card a stencil", read through
 * `useStore` — stubbed below over a node lookup each test fills — and the
 * label layer a connector's count is portalled into.
 */
const nodeLookup = vi.hoisted(
  () => new Map<string, { type?: string; data: Record<string, unknown> }>(),
);

vi.mock("@xyflow/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@xyflow/react")>()),
  useStore: <T,>(selector: (s: { nodeLookup: typeof nodeLookup }) => T) =>
    selector({ nodeLookup }),
  // A line's label (an aggregate connector's count) is portalled into React
  // Flow's label layer; here it simply renders where it is.
  EdgeLabelRenderer: ({ children }: { children?: ReactNode }) => <>{children}</>,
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

describe("LdvEdgeComponent line ends on a waypoint route", () => {
  // The layout's channel route: down from the source, right, down, then back
  // left INTO the target, so the target end runs leftwards (180°), not along
  // the target handle's normal (90°).
  const ROUTE = {
    waypoints: [
      { x: 100, y: 120 },
      { x: 160, y: 120 },
      { x: 160, y: 200 },
    ],
    anchors: { sx: 100, sy: 50, tx: 100, ty: 200 },
  };

  it("reads the target end from the route's last segment, for the line and its marker", () => {
    const { container, visible } = draw(
      { source: HOUSE, target: STENCIL },
      {
        ...ROUTE,
        archimate: { atStart: null, atEnd: R.serving.target, line: R.serving.line, verb: "serves" },
      },
    );
    expect(visible.getAttribute("d")!.endsWith(" L 97.5 200")).toBe(true);
    const [marker] = container.querySelectorAll("g[data-archimate-marker]");
    expect(marker.getAttribute("transform")).toMatch(/^translate\(97\.5 200\) rotate\(180\)/);
  });
});

describe("LdvEdgeComponent markers, stroke and title", () => {
  const styleOf = (el: Element) => el.getAttribute("style") ?? "";

  it("puts a start marker at the source end, an end marker at the target end", () => {
    const { container } = draw(
      { source: HOUSE, target: HOUSE },
      {
        archimate: {
          atStart: R.assignment.source,
          atEnd: R.assignment.target,
          line: R.assignment.line,
          verb: "is assigned to",
        },
      },
    );
    const [start, end] = container.querySelectorAll("g[data-archimate-marker]");
    expect(start.getAttribute("transform")).toMatch(/^translate\(100 47\.5\) rotate\(-90\)/);
    expect(end.getAttribute("transform")).toMatch(/^translate\(100 202\.5\) rotate\(90\)/);
  });

  it("dashes a mapped line by its relationship, whatever the idle style", () => {
    const { visible } = draw(
      { source: HOUSE, target: HOUSE },
      {
        lineStyle: "solid",
        archimate: { atStart: null, atEnd: R.flow.target, line: R.flow.line, verb: "flows to" },
      },
    );
    expect(styleOf(visible)).toContain("stroke-dasharray: 6 4");
  });

  it("dashes an unmapped line by the reader's idle style, and a severed one as severed", () => {
    expect(styleOf(draw({ source: HOUSE, target: HOUSE }, { lineStyle: "longDash" }).visible)).toContain(
      "stroke-dasharray: 12 5",
    );
    expect(
      styleOf(draw({ source: HOUSE, target: HOUSE }, { lineStyle: "longDash", severed: true }).visible),
    ).toContain("stroke-dasharray: 3 3");
  });

  it("draws an aggregate connector solid whatever the idle style, but still shows it severed", () => {
    // A connector carries a count label, which is placed by measuring the path;
    // jsdom cannot measure, so the path reports a length of 0 at the origin.
    const proto = SVGElement.prototype as unknown as Record<string, unknown>;
    proto.getTotalLength = () => 0;
    proto.getPointAtLength = () => ({ x: 0, y: 0 });
    onTestFinished(() => {
      delete proto.getTotalLength;
      delete proto.getPointAtLength;
    });
    expect(
      styleOf(draw({ source: HOUSE, target: HOUSE }, { count: 3, lineStyle: "dotted" }).visible),
    ).not.toContain("stroke-dasharray");
    expect(
      styleOf(draw({ source: HOUSE, target: HOUSE }, { count: 3, severed: true }).visible),
    ).toContain("stroke-dasharray: 3 3");
  });

  it("draws a line that carries no data at all, in the default style", () => {
    nodeLookup.clear();
    const props = { id: "e1", source: "s", target: "t", ...GEOMETRY } as unknown as EdgeProps;
    const { container } = render(
      <svg>
        <LdvEdgeComponent {...props} />
      </svg>,
    );
    const visible = container.querySelector("path.react-flow__edge-path")!;
    expect(visible.getAttribute("d")).toBe(ROUTED);
    expect(styleOf(visible)).toContain("stroke-dasharray: 5 3");
    expect(container.querySelector("g[data-archimate-marker]")).toBeNull();
  });

  it("titles the hover target with what the line says, and gives it no title when it says nothing", () => {
    const { hover } = draw({ source: HOUSE, target: HOUSE }, { description: "Nightly batch" });
    expect(hover.querySelector("title")?.textContent).toBe("Nightly batch");
    const bare = draw({ source: HOUSE, target: HOUSE }, {});
    expect(bare.hover.querySelector("title")).toBeNull();
  });
});

