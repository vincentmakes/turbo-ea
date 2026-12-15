import { describe, expect, it } from "vitest";

import type { ResolvedRelationMeta } from "./drawio-shapes";
import { reseedSideTables, rootSwapWatcher } from "./pageSideTables";

describe("rootSwapWatcher", () => {
  it("answers true once per swap of the root object, false otherwise", () => {
    const pageOne = { id: "0" };
    const pageTwo = { id: "0" };
    let root: unknown = pageOne;
    const swapped = rootSwapWatcher(() => root);
    expect(swapped()).toBe(false);
    expect(swapped()).toBe(false);
    // Another page: a different root object, even with the same cell id.
    root = pageTwo;
    expect(swapped()).toBe(true);
    expect(swapped()).toBe(false);
    root = pageOne;
    expect(swapped()).toBe(true);
    expect(swapped()).toBe(false);
  });

  it("reads the root it starts from at creation", () => {
    let root: unknown = "a";
    const swapped = rootSwapWatcher(() => root);
    root = "b";
    expect(swapped()).toBe(true);
  });
});

describe("reseedSideTables", () => {
  const stale: ResolvedRelationMeta = {
    relationId: "r-old",
    relationType: "relOld",
    relationLabel: "old",
    sourceName: "A",
    targetName: "B",
    sourceCellId: "a",
    targetCellId: "b",
  };

  it("replaces both tables with what the page on screen holds", () => {
    const registered = new Set(["old-card"]);
    const edges = new Map([["old-edge", stale]]);
    reseedSideTables(
      registered,
      edges,
      {
        cardCellIds: ["c1", "c2"],
        edges: [
          { edgeCellId: "e1", relationId: "r1", relationType: "relAppToApp", relationLabel: "edge label" },
          { edgeCellId: "e2", relationId: "r2", relationType: "relUnknown", relationLabel: "drawn verb" },
        ],
      },
      (type) => (type === "relAppToApp" ? "feeds" : ""),
    );
    expect([...registered]).toEqual(["c1", "c2"]);
    expect([...edges.entries()]).toEqual([
      ["e1", { relationId: "r1", relationType: "relAppToApp", relationLabel: "feeds", sourceName: "", targetName: "" }],
      // No metamodel label: the edge's own label stands in.
      ["e2", { relationId: "r2", relationType: "relUnknown", relationLabel: "drawn verb", sourceName: "", targetName: "" }],
    ]);
  });

  it("empties both tables for an empty page", () => {
    const registered = new Set(["old-card"]);
    const edges = new Map([["old-edge", stale]]);
    reseedSideTables(registered, edges, { cardCellIds: [], edges: [] }, () => "x");
    expect(registered.size).toBe(0);
    expect(edges.size).toBe(0);
  });
});
