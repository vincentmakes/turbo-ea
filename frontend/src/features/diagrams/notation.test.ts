import { describe, expect, it } from "vitest";
import { ARCHIMATE_LAYER_FILL } from "@/theme/tokens";
import {
  archimateCellLook,
  cardArchimateLook,
  cardTypeArchimateLook,
  relationArchimate,
  readDiagramNotation,
  relationLabelHidden,
  stripNotationLib,
  withNotationLib,
} from "./notation";

describe("readDiagramNotation", () => {
  it("reads a stored ArchiMate notation", () => {
    expect(readDiagramNotation({ notation: "archimate" })).toBe("archimate");
  });

  it("reads anything else — absent, unknown, no data — as standard", () => {
    expect(readDiagramNotation({})).toBe("standard");
    expect(readDiagramNotation({ notation: "standard" })).toBe("standard");
    expect(readDiagramNotation({ notation: "uml" })).toBe("standard");
    expect(readDiagramNotation(null)).toBe("standard");
    expect(readDiagramNotation(undefined)).toBe("standard");
  });
});

describe("archimateCellLook", () => {
  it("gives the element's stencil and its layer's library fill", () => {
    const look = archimateCellLook("business-process")!;
    expect(look.style).toContain("shape=mxgraph.archimate4.element;appType=proc;");
    expect(look.fill).toBe(ARCHIMATE_LAYER_FILL.business);
  });

  it("gives Grouping no fill", () => {
    expect(archimateCellLook("grouping")!.fill).toBeNull();
  });

  it("knows nothing about an unknown or unset element", () => {
    expect(archimateCellLook("nope")).toBeUndefined();
    expect(archimateCellLook(null)).toBeUndefined();
    expect(archimateCellLook(undefined)).toBeUndefined();
  });
});

describe("withNotationLib / stripNotationLib", () => {
  it("adds the ArchiMate 4 library only on an ArchiMate diagram, once", () => {
    expect(withNotationLib("general;uml", "standard")).toBe("general;uml");
    expect(withNotationLib("general;uml", "archimate")).toBe("general;uml;archimate4");
    expect(withNotationLib("general;archimate4;uml", "archimate")).toBe("general;archimate4;uml");
    // A user with no libraries (or a stray separator) gets no empty library id.
    expect(withNotationLib("", "archimate")).toBe("archimate4");
    expect(withNotationLib("general;;uml;", "archimate")).toBe("general;uml;archimate4");
  });

  it("takes back out only the library the notation added", () => {
    const opened = withNotationLib("general;uml", "archimate");
    expect(stripNotationLib("general;uml;archimate4;c4", "general;uml", opened)).toBe("general;uml;c4");
    // The user already had it: it stays.
    expect(stripNotationLib("general;archimate4;c4", "general;archimate4", "general;archimate4")).toBe(
      "general;archimate4;c4",
    );
    // Standard diagram: nothing was added.
    expect(stripNotationLib("general;archimate4", "general", "general")).toBe("general;archimate4");
  });
});

describe("relationLabelHidden", () => {
  it("hides a mapped (ArchiMate) line's verb always, an unmapped one's only by the diagram's choice", () => {
    expect(relationLabelHidden(false, true)).toBe(true);
    expect(relationLabelHidden(true, true)).toBe(true);
    expect(relationLabelHidden(false, false)).toBe(false);
    expect(relationLabelHidden(true, false)).toBe(true);
  });
});

describe("cardArchimateLook / cardTypeArchimateLook", () => {
  const types = [
    {
      key: "Application",
      archimate_element: "application-component",
      subtypes: [
        { key: "microservice", label: "Microservice", archimate_element: "application-service" },
        { key: "plain", label: "Plain" },
      ],
    },
    { key: "Provider", archimate_element: null, subtypes: [] },
    { key: "Odd", archimate_element: "not-an-element" },
  ];

  it("draws a mapped type as its element, through the same look as archimateCellLook", () => {
    expect(cardArchimateLook(types, "Application")).toEqual(
      archimateCellLook("application-component"),
    );
    expect(cardArchimateLook(types, "Application")!.style).toContain("shape=mxgraph.archimate4.");
  });

  it("lets a subtype's own element win, and a subtype without one inherit the type's", () => {
    expect(cardArchimateLook(types, "Application", "microservice")).toEqual(
      archimateCellLook("application-service"),
    );
    expect(cardArchimateLook(types, "Application", "plain")).toEqual(
      archimateCellLook("application-component"),
    );
    expect(cardArchimateLook(types, "Application", "unknownSub")).toEqual(
      archimateCellLook("application-component"),
    );
  });

  it("knows nothing about an unmapped type, an unknown element id or an unknown key", () => {
    expect(cardArchimateLook(types, "Provider")).toBeUndefined();
    expect(cardArchimateLook(types, "Odd")).toBeUndefined();
    expect(cardArchimateLook(types, "Nope")).toBeUndefined();
    expect(cardArchimateLook(types, "")).toBeUndefined();
    expect(cardArchimateLook(types, null)).toBeUndefined();
  });

  it("resolves from the type object itself — the editor's archimateFor body", () => {
    expect(cardTypeArchimateLook(types[0], "microservice")).toEqual(
      archimateCellLook("application-service"),
    );
    expect(cardTypeArchimateLook(undefined)).toBeUndefined();
    expect(cardTypeArchimateLook(types[1])).toBeUndefined();
  });
});

describe("relationArchimate", () => {
  const rts = [
    { key: "relAppToITC", archimate_relationship: "serving" },
    { key: "relAppToBC", archimate_relationship: "realization", archimate_inverse: true },
    { key: "relNone", archimate_relationship: null },
    { key: "relOdd", archimate_relationship: "teleportation" },
  ];

  it("gives a mapped type's relationship and its inverse flag (false when unset)", () => {
    expect(relationArchimate(rts, "relAppToITC")).toEqual({ relationship: "serving", inverse: false });
    expect(relationArchimate(rts, "relAppToBC")).toEqual({ relationship: "realization", inverse: true });
  });

  it("knows nothing about an unmapped type, an unknown relationship id or an unknown key", () => {
    expect(relationArchimate(rts, "relNone")).toBeUndefined();
    expect(relationArchimate(rts, "relOdd")).toBeUndefined();
    expect(relationArchimate(rts, "relMissing")).toBeUndefined();
    expect(relationArchimate(rts, "")).toBeUndefined();
    expect(relationArchimate(rts, undefined)).toBeUndefined();
  });
});
