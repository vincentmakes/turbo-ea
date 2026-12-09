import { describe, expect, it, vi } from "vitest";
import type { Edge } from "@xyflow/react";
import { ARCHIMATE_RELATIONSHIPS } from "@/lib/archimate";
import type { ArchimateRelationTypeInput } from "@/features/diagrams/notation";
import { HIERARCHY_EDGE_TYPE, type LdvEdgeData } from "./layeredDependencyLayout";
import {
  decorateArchimateEdges,
  flowDirectionOptionLabel,
  ldvEdgeTitle,
} from "./ldvArchimateEdges";

const ARROW = { type: "arrowclosed", color: "grey" } as const;

const RELATION_TYPES: ArchimateRelationTypeInput[] = [
  { key: "relServes", archimate_relationship: "serving", archimate_inverse: false },
  { key: "relRealizes", archimate_relationship: "realization", archimate_inverse: true },
  { key: "relComposes", archimate_relationship: "composition", archimate_inverse: false },
  { key: "relFlow", archimate_relationship: "flow", archimate_inverse: true },
  { key: "relPlain", archimate_relationship: null, archimate_inverse: false },
];

function edge(id: string, data: Partial<LdvEdgeData> | undefined, ends = { markerEnd: ARROW }): Edge {
  return {
    id,
    source: "a",
    target: "b",
    type: "ldvEdge",
    sourceHandle: "b-1",
    targetHandle: "t-1",
    ...ends,
    ...(data ? { data: { relLabel: "verb", ...data } } : {}),
  } as Edge;
}

const decorate = (edges: Edge[]) =>
  decorateArchimateEdges(edges, RELATION_TYPES, { notation: "archimate" });
const archimateOf = (e: Edge) => (e.data as LdvEdgeData).archimate;

describe("decorateArchimateEdges", () => {
  it("draws a mapped line as its relationship: ends, pattern, no verb, no built-in arrowheads", () => {
    const input = edge("e1", { relType: "relServes", relLabel: "serves [Leading]", description: "d" });
    const [out] = decorate([input]);
    expect(out).toStrictEqual({
      id: "e1",
      source: "a",
      target: "b",
      type: "ldvEdge",
      sourceHandle: "b-1",
      targetHandle: "t-1",
      data: {
        relType: "relServes",
        relLabel: "",
        description: "d",
        archimate: {
          atStart: null,
          atEnd: ARCHIMATE_RELATIONSHIPS.serving.target,
          line: ARCHIMATE_RELATIONSHIPS.serving.line,
          verb: "serves [Leading]",
        },
      },
    });
    expect("markerEnd" in out).toBe(false);
    expect("markerStart" in out).toBe(false);
    // The input is left as it was.
    expect(input.markerEnd).toBe(ARROW);
    expect((input.data as LdvEdgeData).relLabel).toBe("serves [Leading]");
  });

  it("drops both built-in arrowheads of a two-headed line", () => {
    const [out] = decorate([
      edge("e1", { relType: "relServes" }, { markerEnd: ARROW, markerStart: ARROW } as never),
    ]);
    expect(Object.keys(out)).not.toContain("markerStart");
    expect(Object.keys(out)).not.toContain("markerEnd");
  });

  it("puts the source marker at the drawn start of a forward relationship", () => {
    const [out] = decorate([edge("e1", { relType: "relComposes" })]);
    expect(archimateOf(out)).toEqual({
      atStart: ARCHIMATE_RELATIONSHIPS.composition.source,
      atEnd: null,
      line: { dashed: false },
      verb: "verb",
    });
  });

  it("turns an inverse-mapped relationship: its target marker at the drawn start", () => {
    const [out] = decorate([edge("e1", { relType: "relRealizes" })]);
    expect(archimateOf(out)).toEqual({
      atStart: { arrow: "block", fill: false },
      atEnd: null,
      line: { dashed: true },
      verb: "verb",
    });
  });

  it("lets a Flow relationship's flowDirection decide its ends, inverse ignored", () => {
    const block = ARCHIMATE_RELATIONSHIPS.flow.target;
    const line = { dashed: true, dashPattern: "6 4" };
    const [fwd, rev, both, none] = decorate([
      edge("f", { relType: "relFlow", flowDirection: "forward" }),
      edge("r", { relType: "relFlow", flowDirection: "reverse" }),
      edge("b", { relType: "relFlow", flowDirection: "bidirectional" }),
      edge("n", { relType: "relFlow" }),
    ]);
    expect(archimateOf(fwd)).toEqual({ atStart: null, atEnd: block, line, verb: "verb" });
    expect(archimateOf(rev)).toEqual({ atStart: block, atEnd: null, line, verb: "verb" });
    expect(archimateOf(both)).toEqual({ atStart: block, atEnd: block, line, verb: "verb" });
    // No flow value: the inverse mapping decides, as for any relationship.
    expect(archimateOf(none)).toEqual({ atStart: block, atEnd: null, line, verb: "verb" });
  });

  it("ignores flowDirection on a relationship that is not Flow", () => {
    const [out] = decorate([edge("e1", { relType: "relServes", flowDirection: "reverse" })]);
    expect(archimateOf(out)?.atEnd).toBe(ARCHIMATE_RELATIONSHIPS.serving.target);
    expect(archimateOf(out)?.atStart).toBeNull();
  });

  it("keeps a non-Flow line's flow direction for its hover title, in the metamodel's words", () => {
    const flowLabel = (relType: string, flow: string) => `${relType}:${flow}`;
    const [serves, plain] = decorateArchimateEdges(
      [
        edge("s", { relType: "relServes", flowDirection: "reverse" }),
        edge("p", { relType: "relServes" }),
      ],
      RELATION_TYPES,
      { notation: "archimate", flowLabel },
    );
    expect(archimateOf(serves)).toEqual({
      atStart: null,
      atEnd: ARCHIMATE_RELATIONSHIPS.serving.target,
      line: ARCHIMATE_RELATIONSHIPS.serving.line,
      verb: "verb",
      flow: "relServes:reverse",
    });
    // No flow value, no line for it — the key is not even there.
    expect(archimateOf(plain) && "flow" in archimateOf(plain)!).toBe(false);
  });

  it("leaves the flow out of a Flow line's title: its markers already show it", () => {
    const flowLabel = (relType: string, flow: string) => `${relType}:${flow}`;
    const [out] = decorateArchimateEdges(
      [edge("f", { relType: "relFlow", flowDirection: "forward" })],
      RELATION_TYPES,
      { notation: "archimate", flowLabel },
    );
    expect("flow" in archimateOf(out)!).toBe(false);
  });

  it("adds no flow line when the metamodel has no words for the value", () => {
    const [out] = decorateArchimateEdges(
      [edge("s", { relType: "relServes", flowDirection: "forward" })],
      RELATION_TYPES,
      { notation: "archimate", flowLabel: () => undefined },
    );
    expect("flow" in archimateOf(out)!).toBe(false);
  });

  it("returns unmapped, unknown, hierarchy, connector and data-less edges as the same objects", () => {
    const inputs = [
      edge("plain", { relType: "relPlain", relLabel: "uses" }),
      edge("unknown", { relType: "relNotLoaded", relLabel: "uses" }),
      edge("untyped", { relLabel: "uses" }),
      edge("hier", { relType: HIERARCHY_EDGE_TYPE, relLabel: "" }),
      // A connector whose merged relations share a mapped type is still a connector.
      edge("conn", { relType: "relServes", relLabel: "serves", count: 3 }),
      edge("conn0", { relType: "relServes", relLabel: "serves", count: 0 }),
      edge("nodata", undefined),
    ];
    const copies = structuredClone(inputs);
    const out = decorate(inputs);
    expect(out).toHaveLength(inputs.length);
    out.forEach((e, i) => {
      expect(e).toBe(inputs[i]);
      expect(e).toStrictEqual(copies[i]);
    });
  });

  it("never draws a hierarchy line as ArchiMate, even when a relation type shares its key", () => {
    const types = [
      ...RELATION_TYPES,
      { key: HIERARCHY_EDGE_TYPE, archimate_relationship: "composition", archimate_inverse: false },
    ];
    const hier = edge("hier", { relType: HIERARCHY_EDGE_TYPE, relLabel: "" });
    const [out] = decorateArchimateEdges([hier], types, { notation: "archimate" });
    expect(out).toBe(hier);
  });

  it("drops exactly the built-in arrowheads, from a freshly loaded module", async () => {
    // Loaded inside the test, so the module's own list of marker keys is the one
    // evaluated here, not a copy imported before the test ran.
    vi.resetModules();
    const fresh = await import("./ldvArchimateEdges");
    const input = {
      ...edge("e1", { relType: "relServes" }, { markerEnd: ARROW, markerStart: ARROW } as never),
      style: { strokeWidth: 2 },
    } as Edge;
    const [out] = fresh.decorateArchimateEdges([input], RELATION_TYPES, { notation: "archimate" });
    expect(Object.keys(out).sort()).toEqual(
      ["data", "id", "source", "sourceHandle", "style", "target", "targetHandle", "type"].sort(),
    );
    expect(out.style).toBe(input.style);
  });

  it("leaves the edges untouched in the standard notation", () => {
    const inputs = [edge("e1", { relType: "relServes" }), edge("e2", { relType: "relPlain" })];
    const copies = structuredClone(inputs);
    const out = decorateArchimateEdges(inputs, RELATION_TYPES, { notation: "standard" });
    expect(out).toBe(inputs);
    expect(out).toStrictEqual(copies);
  });

  it("decorates only the mapped lines of a mixed list, keeping the order", () => {
    const inputs = [edge("m", { relType: "relServes" }), edge("u", { relType: "relPlain" })];
    const out = decorate(inputs);
    expect(out.map((e) => e.id)).toEqual(["m", "u"]);
    expect(out[0]).not.toBe(inputs[0]);
    expect(out[1]).toBe(inputs[1]);
  });
});

describe("ldvEdgeTitle", () => {
  const archimate = {
    atStart: null,
    atEnd: null,
    line: { dashed: false },
    verb: "serves",
  };

  it("is an unmapped line's description, exactly as before", () => {
    expect(ldvEdgeTitle({ relLabel: "uses", description: "Nightly batch" })).toBe("Nightly batch");
    expect(ldvEdgeTitle({ relLabel: "uses" })).toBeUndefined();
    expect(ldvEdgeTitle({ relLabel: "uses", description: "" })).toBeUndefined();
    expect(ldvEdgeTitle(undefined)).toBeUndefined();
  });

  it("adds a non-Flow line's flow direction on its own line, between verb and description", () => {
    expect(
      ldvEdgeTitle({
        relLabel: "",
        archimate: { ...archimate, flow: "Target → Source" },
        description: "Nightly batch",
      }),
    ).toBe("serves\nTarget → Source\nNightly batch");
    expect(ldvEdgeTitle({ relLabel: "", archimate: { ...archimate, flow: "Bidirectional" } })).toBe(
      "serves\nBidirectional",
    );
  });

  it("names the verb a line drawn as ArchiMate no longer shows, above its description", () => {
    expect(ldvEdgeTitle({ relLabel: "", archimate })).toBe("serves");
    expect(ldvEdgeTitle({ relLabel: "", archimate, description: "Nightly batch" })).toBe(
      "serves\nNightly batch",
    );
  });
});

describe("flowDirectionOptionLabel", () => {
  const rt = {
    attributes_schema: [
      { key: "usageType", type: "single_select", options: [{ key: "forward", label: "Wrong field" }] },
      {
        key: "flowDirection",
        type: "single_select",
        options: [
          { key: "bidirectional", label: "Bidirectional" },
          { key: "forward", label: "Source → Target" },
          { key: "reverse", label: "Target → Source" },
        ],
      },
    ],
  };
  const resolve = (opt: { label: string }) => `«${opt.label}»`;

  it("is the flowDirection field's own option, through the label resolver", () => {
    expect(flowDirectionOptionLabel(rt, "forward", resolve)).toBe("«Source → Target»");
    expect(flowDirectionOptionLabel(rt, "reverse", resolve)).toBe("«Target → Source»");
    expect(flowDirectionOptionLabel(rt, "bidirectional", resolve)).toBe("«Bidirectional»");
  });

  it("is undefined for a type, a field or an option the metamodel does not have", () => {
    expect(flowDirectionOptionLabel(undefined, "forward", resolve)).toBeUndefined();
    expect(flowDirectionOptionLabel({}, "forward", resolve)).toBeUndefined();
    expect(
      flowDirectionOptionLabel({ attributes_schema: [rt.attributes_schema[0]] }, "forward", resolve),
    ).toBeUndefined();
    expect(
      flowDirectionOptionLabel(
        { attributes_schema: [{ key: "flowDirection", type: "single_select" }] },
        "forward",
        resolve,
      ),
    ).toBeUndefined();
  });
});
