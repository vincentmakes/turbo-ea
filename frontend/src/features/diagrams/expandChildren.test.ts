import { describe, it, expect } from "vitest";
import {
  drawnEdgeIncoming,
  edgeIncoming,
  groupRelationsByOtherCard,
  pruneDeletedRelations,
  relationsInEffect,
} from "./expandChildren";
import type { ExpandChildData } from "./drawio-shapes";
import type { Relation } from "@/types";

const ORG = "org-1";
const CRM = { id: "app-crm", name: "CRM", type: "Application" };
const ERP = { id: "app-erp", name: "ERP", type: "Application" };

function rel(over: Partial<Relation> & { id: string; type: string }): Relation {
  return {
    source_id: ORG,
    target_id: CRM.id,
    source: { id: ORG, name: "Finance", type: "Organization" },
    target: CRM,
    attributes: {},
    ...over,
  } as Relation;
}

describe("groupRelationsByOtherCard", () => {
  it("yields one group per related card", () => {
    const groups = groupRelationsByOtherCard(
      [
        rel({ id: "r1", type: "relOrgToApp" }),
        rel({ id: "r2", type: "relOrgToApp", target_id: ERP.id, target: ERP }),
      ],
      ORG,
    );
    expect(groups.map((g) => g.other.id)).toEqual([CRM.id, ERP.id]);
    expect(groups.every((g) => g.extras.length === 0)).toBe(true);
  });

  it("folds several relation types to one card into extras, keeping order", () => {
    // The card is drawn once (a second vertex with the same cardId would trip
    // the canvas dedup); the extra relation becomes an extra edge.
    const groups = groupRelationsByOtherCard(
      [
        rel({ id: "r-uses", type: "relOrgToApp" }),
        rel({ id: "r-owns", type: "relOrgToAppOwns" }),
      ],
      ORG,
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].primary.id).toBe("r-uses");
    expect(groups[0].extras.map((r) => r.id)).toEqual(["r-owns"]);
  });

  it("resolves the other end for an incoming relation", () => {
    const groups = groupRelationsByOtherCard(
      [
        rel({
          id: "r-in",
          type: "relAppToOrg",
          source_id: CRM.id,
          target_id: ORG,
          source: CRM,
          target: { id: ORG, name: "Finance", type: "Organization" },
        }),
      ],
      ORG,
    );
    expect(groups[0].other.id).toBe(CRM.id);
  });

  it("skips relations whose other end is missing", () => {
    const groups = groupRelationsByOtherCard(
      [rel({ id: "r-bad", type: "relOrgToApp", target: undefined })],
      ORG,
    );
    expect(groups).toEqual([]);
  });

  it("skips a card the caller rejects, and does not resurrect it via a later relation", () => {
    // "Already on the canvas" must stay skipped even when a second relation
    // type reaches it — otherwise the extras would attach to nothing.
    const groups = groupRelationsByOtherCard(
      [
        rel({ id: "r-uses", type: "relOrgToApp" }),
        rel({ id: "r-owns", type: "relOrgToAppOwns" }),
        rel({ id: "r-erp", type: "relOrgToApp", target_id: ERP.id, target: ERP }),
      ],
      ORG,
      (id) => id === CRM.id,
    );
    expect(groups.map((g) => g.other.id)).toEqual([ERP.id]);
  });

  it("returns an empty list for no relations", () => {
    expect(groupRelationsByOtherCard([], ORG)).toEqual([]);
  });
});

describe("pruneDeletedRelations", () => {
  const child = (over: Partial<ExpandChildData> = {}): ExpandChildData => ({
    id: "app-crm",
    name: "CRM",
    type: "Application",
    color: "#0f7eb5",
    relationType: "relOrgToApp",
    relationId: "rel-uses",
    relationLabel: "uses",
    ...over,
  });

  it("returns the input untouched when nothing was deleted", () => {
    const children = [child()];
    expect(pruneDeletedRelations(children, new Set())).toBe(children);
  });

  it("drops a child whose only relation was deleted", () => {
    expect(pruneDeletedRelations([child()], new Set(["rel-uses"]))).toEqual([]);
  });

  it("keeps the child and promotes a surviving extra when the primary went", () => {
    // The bug this guards: deleting one of two edges left the card still
    // "connected", so nothing was recorded and re-expanding redrew the deleted
    // relation with a relationId the server no longer has.
    const out = pruneDeletedRelations(
      [
        child({
          extraRelations: [
            { relationType: "relOrgToAppOwns", relationId: "rel-owns", relationLabel: "owns" },
          ],
        }),
      ],
      new Set(["rel-uses"]),
    );
    expect(out).toHaveLength(1);
    expect(out[0].relationId).toBe("rel-owns");
    expect(out[0].relationLabel).toBe("owns");
    expect(out[0].extraRelations ?? []).toEqual([]);
  });

  it("keeps the primary and drops only the deleted extra", () => {
    const out = pruneDeletedRelations(
      [
        child({
          extraRelations: [
            { relationType: "relOrgToAppOwns", relationId: "rel-owns", relationLabel: "owns" },
          ],
        }),
      ],
      new Set(["rel-owns"]),
    );
    expect(out).toHaveLength(1);
    expect(out[0].relationId).toBe("rel-uses");
    expect(out[0].extraRelations ?? []).toEqual([]);
  });

  it("never drops a relation that was never persisted", () => {
    // No relation id means it cannot have been deleted server-side.
    const out = pruneDeletedRelations([child({ relationId: undefined })], new Set(["rel-uses"]));
    expect(out).toHaveLength(1);
  });
});

describe("edgeIncoming", () => {
  const APP_TO_IF = { source_type_key: "Application", target_type_key: "Interface" };
  const APP = { id: "app-1", name: "Multicash", type: "Application" };
  const IF = { id: "if-1", name: "MultiCash | SAP", type: "Interface" };
  const stored = (source: typeof APP, target: typeof APP): Relation => ({
    id: "r1",
    type: "relAppToInterface",
    source_id: source.id,
    target_id: target.id,
    source,
    target,
    attributes: { flowDirection: "forward" },
  });

  it("follows the stored row when it runs the type's way", () => {
    const r = stored(APP, IF);
    expect(edgeIncoming(r, IF.id, APP_TO_IF)).toBe(true);
    expect(edgeIncoming(r, APP.id, APP_TO_IF)).toBe(false);
  });

  it("reads a row stored the other way round on the type's axis (#1140)", () => {
    // Interface → Application in storage; Application → Interface by type.
    const r = stored(IF, APP);
    expect(edgeIncoming(r, IF.id, APP_TO_IF)).toBe(true);
    expect(edgeIncoming(r, APP.id, APP_TO_IF)).toBe(false);
  });

  it("falls back to the stored row when the relation type is unknown", () => {
    const r = stored(IF, APP);
    expect(edgeIncoming(r, APP.id, undefined)).toBe(true);
  });
});

describe("relationsInEffect", () => {
  const at = Date.parse("2027-06-01");

  it("keeps undated relations and those in effect on the day, in order", () => {
    const rels = [
      rel({ id: "a", type: "t" }),
      rel({ id: "b", type: "t", lifecycle: { active: "2027-06-01" } }),
      rel({ id: "c", type: "t", lifecycle: { active: "2020-01-01", endOfLife: "2027-06-02" } }),
    ];
    expect(relationsInEffect(rels, at).map((r) => r.id)).toEqual(["a", "b", "c"]);
  });

  it("drops a planned relation and one whose end date has arrived", () => {
    const rels = [
      rel({ id: "planned", type: "t", lifecycle: { active: "2027-06-02" } }),
      rel({ id: "onlyPlan", type: "t", lifecycle: { plan: "2020-01-01" } }),
      rel({ id: "ended", type: "t", lifecycle: { endOfLife: "2027-06-01" } }),
      rel({ id: "kept", type: "t" }),
    ];
    expect(relationsInEffect(rels, at).map((r) => r.id)).toEqual(["kept"]);
  });

  it("reads today when no day is given", () => {
    const rels = [
      rel({ id: "past", type: "t", lifecycle: { endOfLife: "2000-01-01" } }),
      rel({ id: "now", type: "t", lifecycle: { active: "2000-01-01", endOfLife: "2999-01-01" } }),
    ];
    expect(relationsInEffect(rels).map((r) => r.id)).toEqual(["now"]);
  });
});

describe("drawnEdgeIncoming — the stale check's and the notation conversion's formula", () => {
  const relation = { source_id: "a", target_id: "b" };

  it("is false for an edge drawn the relation's way, true for one drawn against it", () => {
    expect(drawnEdgeIncoming({ sourceCardId: "a", targetCardId: "b" }, relation, false)).toBe(false);
    expect(drawnEdgeIncoming({ sourceCardId: "b", targetCardId: "a" }, relation, false)).toBe(true);
  });

  it("reads a row stored against its type on the type's axis", () => {
    expect(drawnEdgeIncoming({ sourceCardId: "a", targetCardId: "b" }, relation, true)).toBe(true);
    expect(drawnEdgeIncoming({ sourceCardId: "b", targetCardId: "a" }, relation, true)).toBe(false);
  });

  it("does not read an edge between other cards as reversed", () => {
    expect(drawnEdgeIncoming({ sourceCardId: "b", targetCardId: "c" }, relation, false)).toBe(false);
    // Into the relation's source from a third card: not the relation drawn backwards.
    expect(drawnEdgeIncoming({ sourceCardId: "c", targetCardId: "a" }, relation, false)).toBe(false);
  });
});

describe("pruneDeletedRelations keeps each relation's ArchiMate line", () => {
  it("promotes a surviving extra relation with its own mapping", () => {
    const child: ExpandChildData = {
      id: "x",
      name: "X",
      type: "Application",
      color: "#0f7eb5",
      relationType: "relA",
      relationId: "r1",
      relationArchimate: { relationship: "serving", inverse: true },
      extraRelations: [
        { relationType: "relB", relationId: "r2", relationArchimate: { relationship: "flow" } },
        { relationType: "relC", relationId: "r3" },
      ],
    };
    const [out] = pruneDeletedRelations([child], new Set(["r1"]));
    expect(out.relationId).toBe("r2");
    expect(out.relationArchimate).toEqual({ relationship: "flow" });
    expect(out.extraRelations).toEqual([{ relationType: "relC", relationId: "r3" }]);
  });
});
