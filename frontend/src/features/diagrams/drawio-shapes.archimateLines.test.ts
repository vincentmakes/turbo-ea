/**
 * ArchiMate relation lines: `relationEdgeStyle`'s `archimate` input, the
 * callers that thread it through, and `restyleRelationEdge` (the edge half of
 * the notation conversion). The standard notation's own assertions live in
 * `drawio-shapes.test.ts` and are untouched; every block here is about the new
 * input.
 */
import { describe, expect, it } from "vitest";
import {
  ARCHIMATE_RELATIONSHIP_IDS,
  relationshipLineStyle,
  type ArchimateRelationshipId,
} from "@/lib/archimate";
import {
  applyDiagramNotation,
  edgeDirectionFromMarkers,
  setRelationLabelsHidden,
  applyEdgeFlowDirection,
  expandCardGroupAt,
  markEdgeSynced,
  readEdgeArchimate,
  readFlowDirection,
  relationEdgeStyle,
  restyleRelationEdge,
  RELATION_EDGE_COLOR,
  stampEdgeAsRelation,
  type ExpandChildData,
  type RelationEdgeArchimate,
  type RelationEdgeStyleOptions,
  type RelationFlowDirection,
  withRelationLabelHidden,
} from "./drawio-shapes";
import {
  cardCell,
  edgeCell,
  fakeIframe,
  MX_EVENT,
  plainCell,
  styleTokens,
  type FakeCell,
} from "@/test/mxGraphFake";

const MARKER_KEYS = ["startArrow", "startFill", "startSize", "endArrow", "endFill", "endSize"];
const DASH_KEYS = ["dashed", "dashPattern"];
/** The stamp saying how the line is drawn (`turboArchimate*`) is the notation's too. */
const STAMP_KEYS = ["turboArchimate", "turboArchimateInverse"];
const OWNED = new Set([...MARKER_KEYS, ...DASH_KEYS, ...STAMP_KEYS, "opacity", "noLabel"]);

const parts = (style: string) => style.split(";").filter(Boolean);
const keyOf = (part: string) => part.split("=")[0];
const pick = (style: string, keys: string[]) => parts(style).filter((p) => keys.includes(keyOf(p)));
/** Every part a notation does not own, in order. */
const rest = (style: string) => parts(style).filter((p) => !OWNED.has(keyOf(p)));

/** What `lib/archimate.ts` says the two slots are, for one orientation. */
const expectedMarkers = (id: ArchimateRelationshipId, reversed: boolean) =>
  pick(relationshipLineStyle(id, reversed)!, MARKER_KEYS);
const expectedDash = (id: ArchimateRelationshipId) => pick(relationshipLineStyle(id)!, DASH_KEYS);

const am = (relationship: ArchimateRelationshipId, inverse = false): RelationEdgeArchimate => ({
  relationship,
  inverse,
});

describe("relationEdgeStyle — ArchiMate relationships", () => {
  it.each(ARCHIMATE_RELATIONSHIP_IDS)(
    "%s: markers and dashes are relationshipLineStyle's, oriented by inverse × incoming",
    (id) => {
      for (const inverse of [false, true]) {
        for (const incoming of [false, true]) {
          const style = relationEdgeStyle({ incoming, archimate: am(id, inverse) });
          // The ArchiMate target marker sits at the drawn END when inverse === incoming.
          expect(pick(style, MARKER_KEYS)).toEqual(expectedMarkers(id, inverse !== incoming));
          expect(pick(style, DASH_KEYS)).toEqual(expectedDash(id));
          expect(styleTokens(style).strokeColor).toBe(RELATION_EDGE_COLOR);
        }
      }
    },
  );

  it("orients an asymmetric relationship (assignment) through all four combinations", () => {
    const ends = (inverse: boolean, incoming: boolean) => {
      const t = styleTokens(relationEdgeStyle({ incoming, archimate: am("assignment", inverse) }));
      return [t.startArrow, t.endArrow];
    };
    // Relation runs as drawn, ArchiMate source = relation source → dot at start.
    expect(ends(false, false)).toEqual(["oval", "block"]);
    // Relation runs against the drawn edge → the relation's source is the drawn end.
    expect(ends(false, true)).toEqual(["block", "oval"]);
    // ArchiMate source is the relation's target, which sits at the drawn end.
    expect(ends(true, false)).toEqual(["block", "oval"]);
    // Both flips cancel.
    expect(ends(true, true)).toEqual(["oval", "block"]);
  });

  it("draws a relationship id the table does not know with no ArchiMate marker or dash, at either end", () => {
    // A stamp written by a newer table, or a hand-edited diagram: the line must
    // still draw, as the plain line its other parts make.
    const unknown = "not-in-the-table" as ArchimateRelationshipId;
    for (const inverse of [false, true]) {
      for (const incoming of [false, true]) {
        for (const flow of [undefined, "bidirectional"] as const) {
          const style = relationEdgeStyle({ incoming, flow, archimate: am(unknown, inverse) });
          expect(pick(style, [...MARKER_KEYS, ...DASH_KEYS])).toEqual([]);
          expect(rest(style)).toEqual(rest(relationEdgeStyle({ incoming })));
          expect(pick(style, STAMP_KEYS)).toEqual(
            inverse ? [`turboArchimate=${unknown}`, "turboArchimateInverse=1"] : [`turboArchimate=${unknown}`],
          );
        }
      }
    }
  });

  describe("flowDirection", () => {
    const flowEnds = (flow: RelationFlowDirection, incoming: boolean, inverse = false) => {
      const t = styleTokens(relationEdgeStyle({ flow, incoming, archimate: am("flow", inverse) }));
      return [t.startArrow, t.endArrow];
    };

    it("decides a flow relationship's arrow exactly as the standard arrow does", () => {
      expect(flowEnds("forward", false)).toEqual(["none", "block"]);
      expect(flowEnds("forward", true)).toEqual(["block", "none"]);
      expect(flowEnds("reverse", false)).toEqual(["block", "none"]);
      expect(flowEnds("reverse", true)).toEqual(["none", "block"]);
      for (const incoming of [false, true]) {
        const t = styleTokens(
          relationEdgeStyle({ flow: "bidirectional", incoming, archimate: am("flow") }),
        );
        expect([t.startArrow, t.startFill, t.endArrow, t.endFill]).toEqual(["block", "1", "block", "1"]);
      }
      // And it is the standard arrow's end, marker for marker.
      for (const flow of ["forward", "reverse"] as const) {
        for (const incoming of [false, true]) {
          const std = styleTokens(relationEdgeStyle({ flow, incoming }));
          const ami = styleTokens(relationEdgeStyle({ flow, incoming, archimate: am("flow") }));
          expect([ami.startArrow, ami.endArrow]).toEqual([std.startArrow, std.endArrow]);
        }
      }
    });

    it("ignores inverse on a flow relationship that carries a flow", () => {
      for (const flow of ["forward", "reverse", "bidirectional"] as const) {
        for (const incoming of [false, true]) {
          expect(flowEnds(flow, incoming, true)).toEqual(flowEnds(flow, incoming, false));
        }
      }
    });

    it("keeps the flow relationship's dash in every direction", () => {
      for (const flow of ["forward", "reverse", "bidirectional"] as const) {
        expect(pick(relationEdgeStyle({ flow, archimate: am("flow") }), DASH_KEYS)).toEqual(
          expectedDash("flow"),
        );
      }
    });

    it("falls back to inverse × incoming for a flow relationship without a flow value", () => {
      expect(pick(relationEdgeStyle({ incoming: true, archimate: am("flow") }), MARKER_KEYS)).toEqual(
        expectedMarkers("flow", true),
      );
    });

    it("does not move a non-flow relationship's markers", () => {
      for (const id of ARCHIMATE_RELATIONSHIP_IDS.filter((x) => x !== "flow")) {
        for (const flow of ["forward", "reverse", "bidirectional"] as const) {
          for (const incoming of [false, true]) {
            expect(relationEdgeStyle({ flow, incoming, archimate: am(id, true) })).toBe(
              relationEdgeStyle({ incoming, archimate: am(id, true) }),
            );
          }
        }
      }
    });
  });

  describe("pending", () => {
    it("is opacity=50, never the standard pending dash", () => {
      for (const id of ARCHIMATE_RELATIONSHIP_IDS) {
        const t = styleTokens(relationEdgeStyle({ pending: true, archimate: am(id) }));
        expect(t.opacity).toBe("50");
        expect(t.dashPattern).not.toBe("5 3");
      }
    });

    it("keeps a dashed relationship's own dash and a solid one solid", () => {
      expect(pick(relationEdgeStyle({ pending: true, archimate: am("realization") }), DASH_KEYS)).toEqual([
        "dashed=1",
      ]);
      expect(pick(relationEdgeStyle({ pending: true, archimate: am("access") }), DASH_KEYS)).toEqual([
        "dashed=1",
        "dashPattern=1 4",
      ]);
      expect(pick(relationEdgeStyle({ pending: true, archimate: am("serving") }), DASH_KEYS)).toEqual([
        "dashed=0",
      ]);
    });

    it("draws a synced ArchiMate line fully opaque", () => {
      expect(styleTokens(relationEdgeStyle({ archimate: am("serving") })).opacity).toBeUndefined();
    });
  });

  it("stamps the relationship and inverse flag it drew, and a standard line carries no stamp", () => {
    for (const id of ARCHIMATE_RELATIONSHIP_IDS) {
      for (const inverse of [false, true]) {
        const style = relationEdgeStyle({ archimate: am(id, inverse) });
        expect(pick(style, STAMP_KEYS)).toEqual(
          inverse ? [`turboArchimate=${id}`, "turboArchimateInverse=1"] : [`turboArchimate=${id}`],
        );
        expect(readEdgeArchimate(style)).toEqual(inverse ? { relationship: id, inverse: true } : { relationship: id });
      }
    }
    for (const opts of [{}, { incoming: true }, { flow: "bidirectional" as const, pending: true }]) {
      expect(pick(relationEdgeStyle(opts), STAMP_KEYS)).toEqual([]);
      expect(readEdgeArchimate(relationEdgeStyle(opts))).toBeUndefined();
    }
    expect(readEdgeArchimate("turboArchimate=not-a-relationship;")).toBeUndefined();
    expect(readEdgeArchimate("")).toBeUndefined();
    // Redrawn standard, the stamp goes; redrawn as another relationship, it is replaced.
    const served = relationEdgeStyle({ archimate: am("serving", true) });
    expect(readEdgeArchimate(restyleRelationEdge(served, {}))).toBeUndefined();
    expect(readEdgeArchimate(restyleRelationEdge(served, { archimate: am("flow") }))).toEqual({ relationship: "flow" });
  });

  it("leaves router, anchors, stroke width, weight chip, font and label visibility untouched", () => {
    const variants: RelationEdgeStyleOptions[] = [
      {},
      { hideLabel: true },
      { orthogonal: true },
      { exit: { x: 1, y: 0.5 }, entry: { x: 0, y: 0.25 } },
      { weight: 5 },
      { pending: true, hideLabel: true, orthogonal: true },
    ];
    for (const opts of variants) {
      for (const id of ARCHIMATE_RELATIONSHIP_IDS) {
        const withAm = relationEdgeStyle({ ...opts, archimate: am(id) });
        const without = relationEdgeStyle(opts);
        expect(rest(withAm)).toEqual(rest(without));
        expect(parts(withAm).includes("noLabel=1")).toBe(Boolean(opts.hideLabel));
      }
    }
  });

  it("is byte-identical to the standard notation without the input", () => {
    const variants: RelationEdgeStyleOptions[] = [
      {},
      { incoming: true },
      { pending: true },
      { hideLabel: true },
      { flow: "bidirectional", incoming: true, pending: true },
      { weight: 3, orthogonal: true, exit: { x: 1, y: 0 }, entry: { x: 0, y: 1 } },
    ];
    for (const opts of variants) {
      expect(relationEdgeStyle({ ...opts, archimate: undefined })).toBe(relationEdgeStyle(opts));
    }
    expect(relationEdgeStyle()).toBe(
      `edgeStyle=entityRelationEdgeStyle;strokeColor=${RELATION_EDGE_COLOR};strokeWidth=1.5;` +
        "endArrow=block;endFill=1;startArrow=none;fontSize=10;fontColor=#666;",
    );
  });
});

/* ------------------------------------------------------------------ */
/*  Callers delegate                                                  */
/* ------------------------------------------------------------------ */

function edgeFrame(attrs: Record<string, string> = {}, style = "") {
  const a = cardCell("a", { cardId: "A", cardType: "Application", name: "A" });
  const b = cardCell("b", { cardId: "B", cardType: "ITComponent", name: "B" });
  const e = edgeCell("e", a, b, { attrs, style });
  const f = fakeIframe({ cells: [a, b, e] });
  return { ...f, edge: f.cells.e };
}

describe("edge builders delegate to relationEdgeStyle with the ArchiMate mapping", () => {
  const SERVING = am("serving", true);
  /** What the stamp on a line drawn with `m` reads back as. */
  const drawnAs = (m?: RelationEdgeArchimate) =>
    m && (m.inverse ? { relationship: m.relationship, inverse: true } : { relationship: m.relationship });

  it("stampEdgeAsRelation", () => {
    for (const mapping of [undefined, SERVING]) {
      const f = edgeFrame();
      stampEdgeAsRelation(f.iframe, "e", "relAppToITC", "uses", true, true, true, "reverse", mapping);
      expect(f.edge.style).toBe(
        relationEdgeStyle({ incoming: true, pending: true, hideLabel: true, flow: "reverse", archimate: mapping }),
      );
      expect(readEdgeArchimate(f.edge.style)).toEqual(drawnAs(mapping));
    }
  });

  it("stampEdgeAsRelation keeps today's call shape working", () => {
    const f = edgeFrame();
    stampEdgeAsRelation(f.iframe, "e", "relAppToITC", "uses", false, true);
    expect(f.edge.style).toBe(relationEdgeStyle({ pending: true }));
  });

  it("markEdgeSynced", () => {
    for (const mapping of [undefined, SERVING]) {
      const f = edgeFrame(
        { relationType: "relAppToITC", pending: "1", flowDirection: "forward" },
        relationEdgeStyle({ pending: true, archimate: mapping }),
      );
      markEdgeSynced(f.iframe, "e", true, "rel-1", true, mapping);
      expect(f.edge.style).toBe(
        relationEdgeStyle({ incoming: true, flow: "forward", hideLabel: true, archimate: mapping }),
      );
      expect(styleTokens(f.edge.style).opacity).toBeUndefined();
      expect(readEdgeArchimate(f.edge.style)).toEqual(drawnAs(mapping));
    }
  });

  it("applyEdgeFlowDirection", () => {
    for (const mapping of [undefined, am("flow"), SERVING]) {
      const f = edgeFrame({ relationType: "relAppToInterface", relationId: "r1" });
      applyEdgeFlowDirection(f.iframe, "e", "bidirectional", false, true, mapping);
      expect(f.edge.style).toBe(
        relationEdgeStyle({ flow: "bidirectional", hideLabel: true, archimate: mapping }),
      );
      expect(readEdgeArchimate(f.edge.style)).toEqual(drawnAs(mapping));
    }
  });

  it.each([true, false])("expansion edges, the primary relation and every extra one (diagram hides verbs: %s)", (hide) => {
    const parent = cardCell("p", {
      cardId: "org",
      cardType: "Organization",
      name: "Org",
      geometry: { x: 0, y: 0, width: 180, height: 50 },
    });
    const child: ExpandChildData = {
      id: "app",
      name: "App",
      type: "Application",
      color: "#0f7eb5",
      relationType: "relOrgToApp",
      relationId: "r1",
      relationLabel: "uses",
      incoming: true,
      relationArchimate: SERVING,
      extraRelations: [
        { relationType: "relOther", relationId: "r2", incoming: false, relationArchimate: am("association") },
        { relationType: "relUnmapped", relationId: "r3", incoming: false },
      ],
    };
    const f = fakeIframe({ cells: [parent] });
    expandCardGroupAt(f.iframe, "p", [child], "right", hide);
    const edges = Object.values(f.cells).filter((c: FakeCell) => c.edge);
    const byRel = new Map(edges.map((e) => [e.value.getAttribute("relationId"), e.style]));
    // Several relations to one card fan out orthogonally — unchanged by the mapping.
    // A mapped line never shows its verb …
    expect(byRel.get("r1")).toBe(
      relationEdgeStyle({ incoming: true, hideLabel: true, orthogonal: true, archimate: SERVING }),
    );
    expect(byRel.get("r2")).toBe(
      relationEdgeStyle({ hideLabel: true, orthogonal: true, archimate: am("association") }),
    );
    // … an unmapped relation type keeps the standard line and the diagram's choice.
    expect(byRel.get("r3")).toBe(relationEdgeStyle({ hideLabel: hide, orthogonal: true }));
    expect(readEdgeArchimate(byRel.get("r1")!)).toEqual(drawnAs(SERVING));
    expect(readEdgeArchimate(byRel.get("r2")!)).toEqual({ relationship: "association" });
    expect(readEdgeArchimate(byRel.get("r3")!)).toBeUndefined();
  });
});

/* ------------------------------------------------------------------ */
/*  restyleRelationEdge — the edge half of the notation conversion    */
/* ------------------------------------------------------------------ */

describe("restyleRelationEdge", () => {
  const SERVING = am("serving", true);

  it("turns a standard line into the ArchiMate line and back, byte for byte", () => {
    const cases: RelationEdgeStyleOptions[] = [
      {},
      { incoming: true },
      { pending: true },
      { pending: true, incoming: true },
      { flow: "reverse" },
      { flow: "bidirectional", incoming: true },
      { hideLabel: true },
    ];
    for (const opts of cases) {
      const standard = relationEdgeStyle(opts);
      const archimate = restyleRelationEdge(standard, { ...opts, hideLabel: true, archimate: SERVING });
      expect(archimate).toBe(relationEdgeStyle({ ...opts, hideLabel: true, archimate: SERVING }));
      expect(restyleRelationEdge(archimate, opts)).toBe(standard);
    }
  });

  it("keeps the router, anchors, stroke width and every key set by hand", () => {
    const handStyle =
      `${relationEdgeStyle({ orthogonal: true, incoming: true })}`.replace("strokeWidth=1.5;", "strokeWidth=3;") +
      "exitX=1;exitY=0.5;exitDx=0;exitDy=0;entryX=0;entryY=0.5;jumpStyle=arc;";
    const nonOwned = (style: string) =>
      Object.fromEntries(Object.entries(styleTokens(style)).filter(([k]) => !OWNED.has(k)));
    const out = restyleRelationEdge(handStyle, { incoming: true, archimate: am("realization"), hideLabel: true });
    expect(nonOwned(out)).toEqual(nonOwned(handStyle));
    expect(nonOwned(out)).toMatchObject({ edgeStyle: "orthogonalEdgeStyle", rounded: "1", strokeWidth: "3", exitX: "1" });
    expect(pick(out, MARKER_KEYS)).toEqual(expectedMarkers("realization", true));
    expect(pick(out, DASH_KEYS)).toEqual(["dashed=1"]);
    // Back to standard: the same tokens the edge had.
    expect(styleTokens(restyleRelationEdge(out, { incoming: true }))).toEqual(styleTokens(handStyle));
  });

  it("strips exactly the keys the notation owns", () => {
    const style = "edgeStyle=x;startArrow=diamond;startSize=20;endSize=9;opacity=30;dashed=1;dashPattern=8 8;noLabel=1;strokeColor=red;";
    const out = restyleRelationEdge(style, {});
    expect(styleTokens(out)).toEqual({
      edgeStyle: "x",
      strokeColor: "red",
      ...styleTokens(pick(relationEdgeStyle(), MARKER_KEYS).join(";")),
    });
  });

  it("never adds a key the notation does not own", () => {
    // An old edge without a font key does not gain one from the builder.
    const out = restyleRelationEdge("edgeStyle=entityRelationEdgeStyle;", { archimate: SERVING });
    expect(Object.keys(styleTokens(out)).filter((k) => !OWNED.has(k))).toEqual(["edgeStyle"]);
  });

  it("is idempotent", () => {
    const once = restyleRelationEdge(relationEdgeStyle({ pending: true }), { pending: true, archimate: SERVING });
    expect(restyleRelationEdge(once, { pending: true, archimate: SERVING })).toBe(once);
  });
});

describe("applyDiagramNotation with restyleRelationEdge as the edge seam", () => {
  function canvas() {
    const a = cardCell("a", { cardId: "A", cardType: "Application", name: "A" });
    const b = cardCell("b", { cardId: "B", cardType: "ITComponent", name: "B" });
    const synced = edgeCell("synced", a, b, {
      relationType: "relAppToITC",
      relationId: "r1",
      style: relationEdgeStyle(),
    });
    const pending = edgeCell("pending", a, b, {
      relationType: "relAppToITC",
      pending: true,
      reversed: true,
      style: relationEdgeStyle({ pending: true, incoming: true }),
    });
    const connector = edgeCell("connector", a, b, { style: "endArrow=classic;dashed=1;" });
    const note = plainCell("note", { label: "n", style: "rounded=1;" });
    return fakeIframe({ cells: [a, b, synced, pending, connector, note] });
  }
  const seam =
    (archimate: boolean) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ({ cell, style }: { cell: any; style: string }) =>
      restyleRelationEdge(style, {
        incoming: cell.value.getAttribute("reversed") === "1",
        pending: cell.value.getAttribute("pending") === "1",
        flow: readFlowDirection(cell.value.getAttribute("flowDirection")),
        hideLabel: archimate,
        archimate: archimate ? am("serving", true) : undefined,
      });
  const look = () => ({ color: "#0f7eb5" });

  it("counts a line only when it was redrawn, not when only its verb was shown or hidden", () => {
    const f = canvas();
    const before = f.cells.synced.style;
    const result = applyDiagramNotation(f.iframe, "archimate", look, {
      edgeStyle: ({ cell, style }) =>
        cell.id === "synced" ? withRelationLabelHidden(style, true) : seam(true)({ cell, style }),
    });
    // The verb change is applied …
    expect(f.cells.synced.style).toBe(withRelationLabelHidden(before, true));
    // … but only the pending line, actually redrawn, is counted.
    expect(result.edges).toBe(1);
  });

  it("converts relation edges only, in one model update, and counts them", () => {
    const f = canvas();
    let changes = 0;
    f.model.addListener(MX_EVENT.CHANGE, () => {
      changes += 1;
    });
    const before = { connector: f.cells.connector.style, note: f.cells.note.style };
    const result = applyDiagramNotation(f.iframe, "archimate", look, { edgeStyle: seam(true) });
    expect(changes).toBe(1);
    expect(result.edges).toBe(2);
    expect(f.cells.synced.style).toBe(relationEdgeStyle({ hideLabel: true, archimate: am("serving", true) }));
    expect(f.cells.pending.style).toBe(
      relationEdgeStyle({ pending: true, incoming: true, hideLabel: true, archimate: am("serving", true) }),
    );
    expect(f.cells.connector.style).toBe(before.connector);
    expect(f.cells.note.style).toBe(before.note);
  });

  it("is idempotent and converts back", () => {
    const f = canvas();
    const original = { synced: f.cells.synced.style, pending: f.cells.pending.style };
    applyDiagramNotation(f.iframe, "archimate", look, { edgeStyle: seam(true) });
    expect(applyDiagramNotation(f.iframe, "archimate", look, { edgeStyle: seam(true) }).edges).toBe(0);
    expect(applyDiagramNotation(f.iframe, "standard", look, { edgeStyle: seam(false) }).edges).toBe(2);
    expect(f.cells.synced.style).toBe(original.synced);
    expect(f.cells.pending.style).toBe(original.pending);
  });
});

describe("setRelationLabelsHidden decided per edge", () => {
  it("flips only the edges the predicate leaves to the diagram's choice", () => {
    const a = cardCell("a", { cardId: "A", cardType: "Application", name: "A" });
    const b = cardCell("b", { cardId: "B", cardType: "ITComponent", name: "B" });
    const mapped = edgeCell("mapped", a, b, {
      relationType: "relMapped",
      style: relationEdgeStyle({ hideLabel: true, archimate: am("serving") }),
    });
    const unmapped = edgeCell("unmapped", a, b, { relationType: "relUnmapped", style: relationEdgeStyle() });
    const note = edgeCell("note", a, b, { label: "hand-written", style: "endArrow=classic;" });
    const f = fakeIframe({ cells: [a, b, mapped, unmapped, note] });
    const mappedBefore = f.cells.mapped.style;
    const hiddenFor = (next: boolean) => (type: string) => next || type === "relMapped";

    // Hide: only the unmapped edge changes; the mapped one already is.
    expect(setRelationLabelsHidden(f.iframe, hiddenFor(true))).toBe(1);
    expect(f.cells.unmapped.style.split(";")).toContain("noLabel=1");
    expect(f.cells.mapped.style).toBe(mappedBefore);
    // Show: the mapped edge keeps its verb hidden.
    expect(setRelationLabelsHidden(f.iframe, hiddenFor(false))).toBe(1);
    expect(styleTokens(f.cells.unmapped.style)).toEqual(styleTokens(relationEdgeStyle()));
    expect(f.cells.mapped.style).toBe(mappedBefore);
    expect(f.cells.note.style).toBe("endArrow=classic;");
  });

  it("still takes a plain boolean for every relation edge", () => {
    const a = cardCell("a", { cardId: "A", cardType: "Application", name: "A" });
    const b = cardCell("b", { cardId: "B", cardType: "ITComponent", name: "B" });
    const e1 = edgeCell("e1", a, b, { relationType: "relMapped", style: relationEdgeStyle() });
    const e2 = edgeCell("e2", a, b, { relationType: "relUnmapped", style: relationEdgeStyle() });
    const f = fakeIframe({ cells: [a, b, e1, e2] });
    expect(setRelationLabelsHidden(f.iframe, true)).toBe(2);
  });
});

describe("edgeDirectionFromMarkers — an edge nothing but its arrowheads describes", () => {
  const FLOW_AM: RelationEdgeArchimate = { relationship: "flow" };
  const SERVING_INV: RelationEdgeArchimate = { relationship: "serving", inverse: true };
  const ASSOCIATION: RelationEdgeArchimate = { relationship: "association" };
  /** What the Dependencies report's "Create diagram" writes: source → target, flow in the markers only. */
  const ldv = (flow?: RelationFlowDirection) => `${relationEdgeStyle({ flow, orthogonal: true })}html=1;`;
  const convert = (style: string, from: RelationEdgeArchimate | undefined, to: RelationEdgeArchimate | undefined, typeHasFlow: boolean) => {
    const dir = edgeDirectionFromMarkers(style, { drawnAs: from, next: to, typeHasFlow });
    return dir ? restyleRelationEdge(style, { ...dir, archimate: to, hideLabel: !!to }) : null;
  };
  const markers = (style: string) => {
    const t = styleTokens(style);
    return Object.fromEntries(MARKER_KEYS.filter((k) => t[k] !== undefined).map((k) => [k, t[k]]));
  };

  it("forward: an arrowhead at the end is the relation's own direction", () => {
    expect(edgeDirectionFromMarkers(relationEdgeStyle({}), { next: SERVING_INV, typeHasFlow: false })).toEqual({ incoming: false, flow: undefined });
  });

  it("incoming: an arrowhead at the start is a relation drawn against the edge", () => {
    expect(edgeDirectionFromMarkers(relationEdgeStyle({ incoming: true }), { next: SERVING_INV, typeHasFlow: false })).toEqual({ incoming: true, flow: undefined });
  });

  it("reverse flow: a consumer's arrowhead stays at the provider end when drawn as ArchiMate flow, and comes back", () => {
    const before = ldv("reverse");
    const am = convert(before, undefined, FLOW_AM, true)!;
    expect(markers(am)).toEqual(markers(relationEdgeStyle({ flow: "reverse", archimate: FLOW_AM })));
    expect(styleTokens(am).startArrow).toBe("block");
    expect(styleTokens(am).endArrow).toBe("none");
    // Same keys and values; the orthogonal router's `rounded` may move.
    expect(styleTokens(convert(am, FLOW_AM, undefined, true)!)).toEqual(styleTokens(before));
  });

  it("bidirectional: both heads survive the conversion and the way back", () => {
    const before = ldv("bidirectional");
    const am = convert(before, undefined, FLOW_AM, true)!;
    expect(markers(am)).toEqual(markers(relationEdgeStyle({ flow: "bidirectional", archimate: FLOW_AM })));
    expect(styleTokens(convert(am, FLOW_AM, undefined, true)!)).toEqual(styleTokens(before));
  });

  it("a flow-typed lone arrowhead is left alone where the relationship needs the relation's own direction", () => {
    // Could be a consumer drawn forward, or a relation drawn against the edge.
    expect(edgeDirectionFromMarkers(ldv("reverse"), { next: SERVING_INV, typeHasFlow: true })).toBeNull();
  });

  it("uses the edge's own flow stamp to tell those apart", () => {
    expect(edgeDirectionFromMarkers(relationEdgeStyle({ flow: "reverse", incoming: true }), { next: SERVING_INV, typeHasFlow: true, flow: "reverse" })).toEqual({ incoming: true, flow: "reverse" });
  });

  it("no marker (or a marker we never draw) is left alone", () => {
    expect(edgeDirectionFromMarkers("edgeStyle=entityRelationEdgeStyle;", { next: SERVING_INV, typeHasFlow: false })).toBeNull();
    expect(edgeDirectionFromMarkers("startArrow=none;endArrow=none;", { next: SERVING_INV, typeHasFlow: false })).toBeNull();
    expect(edgeDirectionFromMarkers("endArrow=classic;startArrow=none;", { typeHasFlow: false })).toBeNull();
  });

  it("never turns a direction known only from its arrowhead into an association, which could not give it back", () => {
    expect(edgeDirectionFromMarkers(relationEdgeStyle({}), { next: ASSOCIATION, typeHasFlow: false })).toBeNull();
    // …and an association line cannot say which end its arrowhead belongs on.
    expect(edgeDirectionFromMarkers(relationEdgeStyle({ archimate: ASSOCIATION }), { drawnAs: ASSOCIATION, typeHasFlow: false })).toBeNull();
  });

  it("reads an inverse-mapped ArchiMate line back to the arrowhead it came from", () => {
    for (const incoming of [false, true]) {
      const before = relationEdgeStyle({ incoming });
      const am = convert(before, undefined, SERVING_INV, false)!;
      expect(am).toBe(restyleRelationEdge(before, { incoming, archimate: SERVING_INV, hideLabel: true }));
      expect(convert(am, SERVING_INV, undefined, false)).toBe(before);
    }
  });
});

describe("withRelationLabelHidden", () => {
  it("toggles only the verb", () => {
    const style = relationEdgeStyle({ incoming: true });
    expect(withRelationLabelHidden(style, false)).toBe(style);
    const hidden = withRelationLabelHidden(style, true);
    expect(hidden.split(";")).toContain("noLabel=1");
    expect(withRelationLabelHidden(hidden, true)).toBe(hidden);
    expect(withRelationLabelHidden(hidden, false)).toBe(style.replace(/;$/, ""));
  });
});
