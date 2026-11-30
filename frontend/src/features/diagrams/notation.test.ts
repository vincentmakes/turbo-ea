import { describe, expect, it } from "vitest";
import { ARCHIMATE_LAYER_FILL } from "@/theme/tokens";
import {
  archimateCellLook,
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
