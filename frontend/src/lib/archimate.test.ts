import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { describeSourceScan } from "@/test/sourceScan";
import { makeCardType, makeSubtype } from "@/test/fixtures/metamodel";
import enCommon from "@/i18n/locales/en/common.json";
import { ARCHIMATE_LAYER_ACCENT, ARCHIMATE_LAYER_FILL } from "@/theme/tokens";
import { contrastRatio, relativeLuminance } from "@/lib/color";
import {
  ARCHIMATE_ELEMENTS,
  ARCHIMATE_ELEMENT_IDS,
  ARCHIMATE_LAYERS,
  ARCHIMATE_LIBRARY,
  ARCHIMATE_RELATIONSHIPS,
  ARCHIMATE_RELATIONSHIP_IDS,
  archimateLinePatternKey,
  archimateMarkerKey,
  archimateTargetEnds,
  buildArchimatePalette,
  buildDefaultPalette,
  elementFor,
  fillForElement,
  isReadableAccent,
  layerLabelKey,
  layerOf,
  relationshipEnds,
  relationshipLineStyle,
  styleForElement,
} from "./archimate";

const COMMON = enCommon as Record<string, string>;
const commonKey = (key: string) => key.replace(/^common:/, "");

/**
 * The backend's vocabulary, read off disk: the string literals inside each
 * `frozenset({...})` assignment of `backend/app/services/archimate.py`.
 */
function pythonSet(source: string, name: string): string[] {
  const start = source.indexOf(`${name}: frozenset[str] = frozenset(`);
  expect(start, `${name} not found in archimate.py`).toBeGreaterThanOrEqual(0);
  const body = source.slice(start, source.indexOf("\n)\n", start));
  return [...body.matchAll(/^\s*"([a-z-]+)",/gm)].map((m) => m[1]).sort();
}

describeSourceScan("vocabulary parity with backend/app/services/archimate.py", () => {
  // Read inside each test, never in the describe body: Vitest runs a skipped
  // suite's body to collect it, and in Stryker's sandbox (no backend/ beside it)
  // a read here threw at collection and dropped this whole file from the run.
  const readPy = () =>
    fs.readFileSync(path.resolve(__dirname, "../../../backend/app/services/archimate.py"), "utf8");

  it("has exactly the backend's element ids", () => {
    const backend = pythonSet(readPy(), "ARCHIMATE_ELEMENTS");
    expect(backend.length).toBeGreaterThan(50);
    expect([...ARCHIMATE_ELEMENT_IDS].sort()).toEqual(backend);
  });

  it("has exactly the backend's relationship ids", () => {
    const backend = pythonSet(readPy(), "ARCHIMATE_RELATIONSHIPS");
    expect(backend.length).toBeGreaterThan(5);
    expect([...ARCHIMATE_RELATIONSHIP_IDS].sort()).toEqual(backend);
  });
});

describe("element table", () => {
  it("names the ArchiMate 4 library", () => {
    expect(ARCHIMATE_LIBRARY).toBe("archimate4");
  });

  it.each(ARCHIMATE_ELEMENT_IDS)("%s has a layer, an archimate4 stencil and an English name", (id) => {
    const def = ARCHIMATE_ELEMENTS[id];
    expect(ARCHIMATE_LAYERS).toContain(def.layer);
    expect(def.style).toContain("shape=mxgraph.archimate4.");
    expect(def.style).toContain(`archiDomain=${def.layer};`);
    expect(def.style.endsWith(";")).toBe(true);
    // Colours belong to the cell style, never to the stencil fragment.
    expect(def.style).not.toMatch(/fillColor|strokeColor|fontColor/);
    expect(COMMON[commonKey(def.labelKey)]).toBeTruthy();
  });

  it("every layer has an English name, a fill and an accent", () => {
    for (const layer of ARCHIMATE_LAYERS) {
      expect(COMMON[commonKey(layerLabelKey(layer))]).toBeTruthy();
      expect(ARCHIMATE_LAYER_FILL[layer]).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(ARCHIMATE_LAYER_ACCENT[layer]).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
  });

  it("copies the sidebar's stencil params", () => {
    expect(styleForElement("business-actor")).toBe(
      "shape=mxgraph.archimate4.element;appType=actor;archiType=square;archiDomain=business;",
    );
    expect(styleForElement("goal")).toBe(
      "shape=mxgraph.archimate4.element;appType=goal;archiType=oct;archiDomain=motivation;",
    );
    // Device has no archiType in the library.
    expect(styleForElement("device")).toBe(
      "shape=mxgraph.archimate4.element;appType=device;archiDomain=technology;",
    );
    expect(styleForElement("grouping")).toContain("dashed=1;");
    expect(ARCHIMATE_ELEMENTS.grouping.noFill).toBe(true);
    expect(ARCHIMATE_ELEMENTS.goal.noFill).toBeUndefined();
  });

  it("answers null for an unknown id", () => {
    expect(styleForElement("interaction")).toBeNull();
    expect(styleForElement(null)).toBeNull();
    expect(layerOf("toString")).toBeNull();
    expect(layerOf(undefined)).toBeNull();
    expect(fillForElement("nope")).toBeNull();
  });

  it("resolves layer and fill", () => {
    expect(layerOf("application-component")).toBe("application");
    expect(layerOf("work-package")).toBe("implementation");
    expect(fillForElement("node")).toBe(ARCHIMATE_LAYER_FILL.technology);
  });
});

describe("relationship table", () => {
  it.each(ARCHIMATE_RELATIONSHIP_IDS)("%s has its parts and an English name", (id) => {
    const def = ARCHIMATE_RELATIONSHIPS[id];
    expect(typeof def.line.dashed).toBe("boolean");
    expect("source" in def && "target" in def).toBe(true);
    expect(COMMON[commonKey(def.labelKey)]).toBeTruthy();
    expect(relationshipLineStyle(id)).toMatch(/startArrow=.*endArrow=.*dashed=[01];/);
  });

  it("draws the markers the palette draws", () => {
    expect(relationshipLineStyle("composition")).toBe(
      "startArrow=diamondThin;startFill=1;startSize=10;endArrow=none;dashed=0;",
    );
    expect(relationshipLineStyle("aggregation")).toBe(
      "startArrow=diamondThin;startFill=0;startSize=10;endArrow=none;dashed=0;",
    );
    expect(relationshipLineStyle("assignment")).toBe(
      "startArrow=oval;startFill=1;endArrow=block;endFill=1;dashed=0;",
    );
    expect(relationshipLineStyle("realization")).toBe(
      "startArrow=none;endArrow=block;endFill=0;dashed=1;",
    );
    expect(relationshipLineStyle("access")).toBe(
      "startArrow=none;endArrow=open;endFill=0;dashed=1;dashPattern=1 4;",
    );
    expect(relationshipLineStyle("flow")).toBe(
      "startArrow=none;endArrow=block;endFill=1;dashed=1;dashPattern=6 4;",
    );
    expect(relationshipLineStyle("association")).toBe("startArrow=none;endArrow=none;dashed=0;");
    expect(relationshipLineStyle("influence")).toBe(
      "startArrow=none;endArrow=open;endFill=0;dashed=1;dashPattern=6 4;",
    );
    expect(relationshipLineStyle("serving")).toBe(
      "startArrow=none;endArrow=open;endFill=1;dashed=0;",
    );
    expect(relationshipLineStyle("association-directed")).toBe(
      "startArrow=none;endArrow=openAsync;endFill=0;dashed=0;",
    );
  });

  it("swaps the ends when reversed and keeps the line", () => {
    expect(relationshipLineStyle("serving", true)).toBe(
      "startArrow=open;startFill=1;endArrow=none;dashed=0;",
    );
    expect(relationshipLineStyle("composition", true)).toBe(
      "startArrow=none;endArrow=diamondThin;endFill=1;endSize=10;dashed=0;",
    );
  });

  it("answers null for an unknown relationship", () => {
    expect(relationshipLineStyle("composed-of")).toBeNull();
    expect(relationshipLineStyle(null)).toBeNull();
  });
});

describe("archimateTargetEnds", () => {
  it("puts the target marker at the drawn end when inverse equals incoming", () => {
    expect(archimateTargetEnds("serving")).toBe("end");
    expect(archimateTargetEnds("serving", { inverse: false, incoming: false })).toBe("end");
    expect(archimateTargetEnds("serving", { inverse: true, incoming: true })).toBe("end");
    expect(archimateTargetEnds("serving", { inverse: true })).toBe("start");
    expect(archimateTargetEnds("serving", { incoming: true })).toBe("start");
  });

  it("ignores a flow value on every relationship but flow", () => {
    for (const flow of ["forward", "reverse", "bidirectional"] as const) {
      expect(archimateTargetEnds("serving", { flow })).toBe("end");
      expect(archimateTargetEnds("triggering", { flow, incoming: true })).toBe("start");
      expect(archimateTargetEnds("composition", { flow, inverse: true })).toBe("start");
    }
  });

  it("lets the flow decide a flow relationship, inverse ignored", () => {
    expect(archimateTargetEnds("flow", { flow: "forward" })).toBe("end");
    expect(archimateTargetEnds("flow", { flow: "forward", inverse: true })).toBe("end");
    expect(archimateTargetEnds("flow", { flow: "forward", incoming: true })).toBe("start");
    expect(archimateTargetEnds("flow", { flow: "reverse" })).toBe("start");
    expect(archimateTargetEnds("flow", { flow: "reverse", inverse: true })).toBe("start");
    expect(archimateTargetEnds("flow", { flow: "reverse", incoming: true })).toBe("end");
    expect(archimateTargetEnds("flow", { flow: "bidirectional" })).toBe("both");
    expect(archimateTargetEnds("flow", { flow: "bidirectional", incoming: true, inverse: true })).toBe(
      "both",
    );
  });

  it("reads a flow relationship with no flow value like any other", () => {
    expect(archimateTargetEnds("flow")).toBe("end");
    expect(archimateTargetEnds("flow", { inverse: true })).toBe("start");
    expect(archimateTargetEnds("flow", { incoming: true })).toBe("start");
    expect(archimateTargetEnds("flow", { inverse: true, incoming: true })).toBe("end");
  });
});

describe("relationshipEnds", () => {
  const { assignment, flow, serving, composition } = ARCHIMATE_RELATIONSHIPS;

  it("gives the table's own marker objects, source at the start, target at the end", () => {
    const ends = relationshipEnds("assignment")!;
    expect(ends.atStart).toBe(assignment.source);
    expect(ends.atEnd).toBe(assignment.target);
    expect(ends.line).toBe(assignment.line);
    expect(ends.atStart).toEqual({ arrow: "oval", fill: true });
    expect(ends.atEnd).toEqual({ arrow: "block", fill: true });
  });

  it("swaps the markers, never the line, when the target belongs at the start", () => {
    expect(relationshipEnds("assignment", { inverse: true })).toEqual({
      atStart: assignment.target,
      atEnd: assignment.source,
      line: assignment.line,
    });
    expect(relationshipEnds("composition", { incoming: true })).toEqual({
      atStart: null,
      atEnd: composition.source,
      line: composition.line,
    });
    expect(relationshipEnds("serving", { incoming: true, inverse: true })).toEqual({
      atStart: null,
      atEnd: serving.target,
      line: serving.line,
    });
  });

  it("puts a bidirectional flow's target marker at both ends", () => {
    expect(relationshipEnds("flow", { flow: "bidirectional" })).toEqual({
      atStart: flow.target,
      atEnd: flow.target,
      line: { dashed: true, dashPattern: "6 4" },
    });
    expect(relationshipEnds("flow", { flow: "reverse" })).toEqual({
      atStart: flow.target,
      atEnd: null,
      line: flow.line,
    });
  });

  it("answers null for an unknown relationship", () => {
    expect(relationshipEnds("composed-of")).toBeNull();
    expect(relationshipEnds(null)).toBeNull();
    expect(relationshipEnds(undefined, { flow: "forward" })).toBeNull();
  });
});

describe("archimateMarkerKey / archimateLinePatternKey", () => {
  it("names a marker by arrow, the fill the table asks for and its size", () => {
    expect(archimateMarkerKey({ arrow: "diamondThin", fill: true, size: 10 })).toBe(
      "diamondThin-filled-10",
    );
    expect(archimateMarkerKey({ arrow: "diamondThin", fill: false, size: 10 })).toBe(
      "diamondThin-hollow-10",
    );
    expect(archimateMarkerKey({ arrow: "block", fill: false })).toBe("block-hollow");
    expect(archimateMarkerKey({ arrow: "open", fill: true })).toBe("open-filled");
    expect(archimateMarkerKey({ arrow: "block", fill: true, size: 0 })).toBe("block-filled-0");
  });

  it("names a line pattern solid, default, or by its dash pattern", () => {
    expect(archimateLinePatternKey({ dashed: false })).toBe("solid");
    expect(archimateLinePatternKey({ dashed: false, dashPattern: "6 4" })).toBe("solid");
    expect(archimateLinePatternKey({ dashed: true })).toBe("default");
    expect(archimateLinePatternKey({ dashed: true, dashPattern: "1 4" })).toBe("1 4");
    expect(archimateLinePatternKey(ARCHIMATE_RELATIONSHIPS.influence.line)).toBe("6 4");
  });
});

describe("elementFor", () => {
  const type = makeCardType({
    key: "ITComponent",
    archimate_element: "node",
    subtypes: [
      makeSubtype({ key: "software", archimate_element: "system-software" }),
      makeSubtype({ key: "hardware" }),
      makeSubtype({ key: "cleared", archimate_element: null }),
    ],
  });

  it("prefers the subtype's own element", () => {
    expect(elementFor(type, "software")).toBe("system-software");
  });

  it("inherits the type's element when the subtype has none", () => {
    expect(elementFor(type, "hardware")).toBe("node");
    expect(elementFor(type, "cleared")).toBe("node");
    expect(elementFor(type, "missing")).toBe("node");
    expect(elementFor(type)).toBe("node");
    expect(elementFor(type, null)).toBe("node");
  });

  it("is null for an unmapped type or no type", () => {
    expect(elementFor(makeCardType({ key: "X" }))).toBeNull();
    expect(elementFor(makeCardType({ key: "X", archimate_element: null }), "a")).toBeNull();
    expect(elementFor(null)).toBeNull();
    expect(
      elementFor(
        makeCardType({ key: "Y", subtypes: [makeSubtype({ key: "s", archimate_element: "goal" })] }),
        "s",
      ),
    ).toBe("goal");
  });
});

describe("an id this release does not know is unmapped, never an error", () => {
  // e.g. imported from an older bundle, or written by a newer backend.
  it("in every resolver", () => {
    expect(() => styleForElement("interaction")).not.toThrow();
    expect(styleForElement("interaction")).toBeNull();
    expect(layerOf("contract")).toBeNull();
    expect(fillForElement("gap")).toBeNull();
    expect(relationshipLineStyle("composed-of")).toBeNull();
    expect(relationshipLineStyle("__proto__")).toBeNull();
    expect(
      elementFor(makeCardType({ key: "Old", archimate_element: "interaction" })),
    ).toBeNull();
  });

  it("an unknown subtype override falls back to the type's element", () => {
    const type = makeCardType({
      key: "Mixed",
      archimate_element: "node",
      subtypes: [makeSubtype({ key: "old", archimate_element: "representation" })],
    });
    expect(elementFor(type, "old")).toBe("node");
  });

  it("in the palette preset", () => {
    expect(
      buildArchimatePalette([makeCardType({ key: "Old", color: "#123456", archimate_element: "gap" })]),
    ).toEqual([]);
  });
});

describe("buildArchimatePalette", () => {
  const app = makeCardType({ key: "Application", color: "#0f7eb5", archimate_element: "application-component" });
  const iface = makeCardType({ key: "Interface", color: "#02afa4", archimate_element: "application-interface" });
  const data = makeCardType({ key: "DataObject", color: "#774fcc", archimate_element: "data-object" });
  const goal = makeCardType({ key: "Objective", color: "#c7527d", archimate_element: "goal" });
  const unmapped = makeCardType({ key: "Custom", color: "#123456" });
  const unknown = makeCardType({ key: "Legacy", color: "#123456", archimate_element: "interaction" });
  const already = makeCardType({
    key: "Node",
    color: ARCHIMATE_LAYER_ACCENT.technology.toUpperCase(),
    archimate_element: "node",
  });

  it("gives every mapped type its layer accent", () => {
    const changes = buildArchimatePalette([app, goal]);
    expect(changes).toEqual([
      { key: "Application", type: app, from: "#0f7eb5", to: ARCHIMATE_LAYER_ACCENT.application },
      { key: "Objective", type: goal, from: "#c7527d", to: ARCHIMATE_LAYER_ACCENT.motivation },
    ]);
  });

  it("skips unmapped, unknown and unchanged types", () => {
    expect(buildArchimatePalette([unmapped, unknown, already])).toEqual([]);
  });

  it("without shading, types sharing a layer share the accent", () => {
    const to = buildArchimatePalette([app, iface, data]).map((c) => c.to);
    expect(new Set(to)).toEqual(new Set([ARCHIMATE_LAYER_ACCENT.application]));
  });

  it("with shading, types sharing a layer get distinct, deterministic steps", () => {
    const a = buildArchimatePalette([app, iface, data], { shade: true });
    const b = buildArchimatePalette([data, app, iface], { shade: true });
    const byKey = (cs: typeof a) => Object.fromEntries(cs.map((c) => [c.key, c.to]));
    expect(byKey(a)).toEqual(byKey(b));
    expect(new Set(Object.values(byKey(a))).size).toBe(3);
    // Order of the result follows the input.
    expect(b.map((c) => c.key)).toEqual(["DataObject", "Application", "Interface"]);
    // The middle key (sorted) keeps the accent itself.
    expect(byKey(a).DataObject).toBe(ARCHIMATE_LAYER_ACCENT.application);
    // A lone type in its layer is not shaded.
    expect(buildArchimatePalette([goal], { shade: true })[0].to).toBe(ARCHIMATE_LAYER_ACCENT.motivation);
  });

  it("darker shades go to the earlier keys", () => {
    const shades = Object.fromEntries(
      buildArchimatePalette([app, iface, data], { shade: true }).map((c) => [c.key, c.to]),
    );
    expect(relativeLuminance(shades.Application)).toBeLessThan(relativeLuminance(shades.DataObject));
    expect(relativeLuminance(shades.DataObject)).toBeLessThan(relativeLuminance(shades.Interface));
  });

  it("keeps every produced colour inside the readability bounds, even for a crowded layer", () => {
    for (const layer of ARCHIMATE_LAYERS) {
      const element = ARCHIMATE_ELEMENT_IDS.find((id) => ARCHIMATE_ELEMENTS[id].layer === layer)!;
      const crowd = Array.from({ length: 9 }, (_, i) =>
        makeCardType({ key: `T${i}`, color: "#000000", archimate_element: element }),
      );
      for (const change of buildArchimatePalette(crowd, { shade: true })) {
        expect(change.to).toMatch(/^#[0-9a-f]{6}$/);
        expect(relativeLuminance(change.to)).toBeLessThanOrEqual(0.6);
        expect(contrastRatio(change.to, "#ffffff")).toBeGreaterThanOrEqual(1.6);
        expect(contrastRatio(change.to, "#121212")).toBeGreaterThanOrEqual(1.6);
      }
    }
  });
});

describe("buildDefaultPalette", () => {
  it("restores each type's default colour and skips the rest", () => {
    const changed = makeCardType({ key: "Application", color: "#2f8aa6", default_color: "#0f7eb5" });
    const same = makeCardType({ key: "Interface", color: "#02AFA4", default_color: "#02afa4" });
    const custom = makeCardType({ key: "Custom", color: "#2f8aa6", default_color: null });
    const bad = makeCardType({ key: "Odd", color: "#2f8aa6", default_color: "blue" });
    expect(buildDefaultPalette([changed, same, custom, bad])).toEqual([
      { key: "Application", type: changed, from: "#2f8aa6", to: "#0f7eb5" },
    ]);
  });
});

describe("isReadableAccent", () => {
  it("accepts mid-tones and rejects pale or near-black colours", () => {
    expect(isReadableAccent(ARCHIMATE_LAYER_ACCENT.business)).toBe(true);
    expect(isReadableAccent(ARCHIMATE_LAYER_FILL.business)).toBe(false);
    expect(isReadableAccent("#0a0a0a")).toBe(false);
    expect(isReadableAccent("not-a-colour")).toBe(false);
  });
});
