/**
 * Screen and diagram draw one ArchiMate line the same way round: for every relationship and
 * every (inverse, incoming, flow), the markers `relationshipEnds` (`lib/archimate.ts`, read by
 * the dependency view) places at each drawn end are exactly the markers `relationEdgeStyle`
 * writes into the DrawIO style for the same inputs, and so is the line pattern.
 */
import { describe, expect, it } from "vitest";

import {
  ARCHIMATE_RELATIONSHIP_IDS,
  relationshipEnds,
  type ArchimateMarker,
} from "@/lib/archimate";
import { relationEdgeStyle, type RelationFlowDirection } from "./drawio-shapes";

/** The marker a DrawIO style draws at one end, or null for `none`. */
function markerAt(style: string, end: "start" | "end"): ArchimateMarker | null {
  const parts = new Map(
    style
      .split(";")
      .filter(Boolean)
      .map((p) => p.split("=") as [string, string]),
  );
  const arrow = parts.get(`${end}Arrow`);
  expect(arrow, `${end}Arrow written`).toBeDefined();
  if (arrow === "none") return null;
  const size = parts.get(`${end}Size`);
  return {
    arrow: arrow!,
    fill: parts.get(`${end}Fill`) === "1",
    ...(size !== undefined ? { size: Number(size) } : {}),
  };
}

function lineOf(style: string): { dashed: boolean; dashPattern?: string } {
  const dashed = /(?:^|;)dashed=1;/.test(style);
  const pattern = /(?:^|;)dashPattern=([^;]+);/.exec(style)?.[1];
  return pattern ? { dashed, dashPattern: pattern } : { dashed };
}

const FLOWS: Array<RelationFlowDirection | undefined> = [undefined, "forward", "reverse", "bidirectional"];
const CASES = ARCHIMATE_RELATIONSHIP_IDS.flatMap((relationship) =>
  [false, true].flatMap((inverse) =>
    [false, true].flatMap((incoming) => FLOWS.map((flow) => ({ relationship, inverse, incoming, flow }))),
  ),
);

describe("relationshipEnds agrees with relationEdgeStyle", () => {
  it("covers every relationship × inverse × incoming × flow", () => {
    expect(CASES).toHaveLength(ARCHIMATE_RELATIONSHIP_IDS.length * 2 * 2 * 4);
  });

  it.each(CASES)("$relationship inverse=$inverse incoming=$incoming flow=$flow", (c) => {
    const style = relationEdgeStyle({
      archimate: { relationship: c.relationship, inverse: c.inverse },
      incoming: c.incoming,
      flow: c.flow,
    });
    const ends = relationshipEnds(c.relationship, {
      inverse: c.inverse,
      incoming: c.incoming,
      flow: c.flow,
    })!;
    expect(ends).not.toBeNull();
    expect(ends.atStart).toEqual(markerAt(style, "start"));
    expect(ends.atEnd).toEqual(markerAt(style, "end"));
    expect(lineOf(style)).toEqual(
      ends.line.dashPattern ? { dashed: true, dashPattern: ends.line.dashPattern } : { dashed: ends.line.dashed },
    );
  });

  it("is not vacuous: the two ends differ for an asymmetric relationship, and move with incoming", () => {
    const style = relationEdgeStyle({ archimate: { relationship: "serving" } });
    expect(markerAt(style, "end")).toEqual({ arrow: "open", fill: true });
    expect(markerAt(style, "start")).toBeNull();
    const back = relationEdgeStyle({ archimate: { relationship: "serving" }, incoming: true });
    expect(markerAt(back, "start")).toEqual({ arrow: "open", fill: true });
    expect(relationshipEnds("serving", { incoming: true })!.atStart).toEqual({ arrow: "open", fill: true });
  });
});
