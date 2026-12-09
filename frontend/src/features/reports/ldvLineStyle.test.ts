import { describe, it, expect, vi } from "vitest";
import { LDV_LINE_STYLES, ldvEdgeStroke } from "./ldvLineStyle";

describe("ldvEdgeStroke", () => {
  it("draws the chosen style when the edge is idle", () => {
    expect(ldvEdgeStroke("solid")).toEqual({});
    expect(ldvEdgeStroke("dashed").strokeDasharray).toBe("5 3");
    expect(ldvEdgeStroke("longDash").strokeDasharray).toBe("12 5");
  });

  it("gives the dotted style a round linecap", () => {
    // A short dash with the default butt cap renders tiny rectangles; the
    // round cap is what makes dots read as dots.
    const dotted = ldvEdgeStroke("dotted");
    expect(dotted.strokeDasharray).toBe("1 4");
    expect(dotted.strokeLinecap).toBe("round");
  });

  it("draws a hovered edge solid whichever style is chosen", () => {
    // Hover keeps one consistent highlight; the colour and width carry it
    // when the idle style is already solid.
    for (const style of LDV_LINE_STYLES) {
      expect(ldvEdgeStroke(style, { active: true })).toEqual({});
    }
  });

  it("keeps a severed dependency's own dashes, over both hover and the style", () => {
    // Severed is a state — "this dependency is going away" must not be
    // silenced by a display preference.
    for (const style of LDV_LINE_STYLES) {
      expect(ldvEdgeStroke(style, { severed: true }).strokeDasharray).toBe("3 3");
      expect(ldvEdgeStroke(style, { severed: true, active: true }).strokeDasharray).toBe("3 3");
    }
  });

  it("draws a planned or ended relation in its own faded state, over hover and the style", () => {
    // Not by dashes alone — the idle style is itself a dash a reader picked —
    // so the state also fades the line.
    for (const style of LDV_LINE_STYLES) {
      for (const active of [false, true]) {
        expect(ldvEdgeStroke(style, { active, relationState: "planned" })).toEqual({
          strokeDasharray: "8 3 2 3",
          strokeOpacity: 0.7,
        });
        expect(ldvEdgeStroke(style, { active, relationState: "ended" })).toEqual({
          strokeDasharray: "1 3",
          strokeLinecap: "round",
          strokeOpacity: 0.5,
        });
      }
    }
  });

  it("lets severed win over a relation's own state", () => {
    expect(ldvEdgeStroke("solid", { severed: true, relationState: "planned" })).toEqual({
      strokeDasharray: "3 3",
    });
    expect(ldvEdgeStroke("solid", { severed: true, relationState: "ended" })).toEqual({
      strokeDasharray: "3 3",
    });
  });

  it("falls back to dashed for a missing or unknown style", () => {
    expect(ldvEdgeStroke(undefined).strokeDasharray).toBe("5 3");
    // A value from a hand-edited localStorage blob must not blank the lines.
    expect(ldvEdgeStroke("bogus" as never).strokeDasharray).toBe("5 3");
  });
});

describe("ldvEdgeStroke — a line drawn as an ArchiMate relationship", () => {
  const SOLID = { dashed: false };
  const DEFAULT_DASH = { dashed: true };
  const ACCESS = { dashed: true, dashPattern: "1 4" };
  const FLOW = { dashed: true, dashPattern: "6 4" };
  const STATES = [
    {},
    { active: true },
    { severed: true },
    { severed: true, active: true },
  ] as const;

  it("draws each relationship's own pattern, whatever the idle style, hover or severed", () => {
    for (const style of [...LDV_LINE_STYLES, undefined]) {
      for (const state of STATES) {
        expect(ldvEdgeStroke(style, { ...state, archimateLine: SOLID })).toEqual({});
        expect(ldvEdgeStroke(style, { ...state, archimateLine: DEFAULT_DASH })).toEqual({
          strokeDasharray: "3 3",
        });
        expect(ldvEdgeStroke(style, { ...state, archimateLine: ACCESS })).toEqual({
          strokeDasharray: "1 4",
          strokeLinecap: "round",
        });
        expect(ldvEdgeStroke(style, { ...state, archimateLine: FLOW })).toEqual({
          strokeDasharray: "6 4",
        });
      }
    }
  });

  it("gives only Access's dotted 1 4 a round cap, in a freshly loaded module", async () => {
    // Loaded inside the test, so the module's own set of round-capped patterns
    // is the one evaluated here, not a copy imported before the test ran.
    vi.resetModules();
    const fresh = await import("./ldvLineStyle");
    const cap = (line: { dashed: boolean; dashPattern?: string }) =>
      fresh.ldvEdgeStroke("solid", { archimateLine: line }).strokeLinecap;
    expect([SOLID, DEFAULT_DASH, ACCESS, FLOW].map(cap)).toEqual([
      undefined,
      undefined,
      "round",
      undefined,
    ]);
  });

  it("shows a relation's own state by the fade alone, never a different dash", () => {
    for (const state of STATES) {
      expect(
        ldvEdgeStroke("dotted", { ...state, relationState: "planned", archimateLine: SOLID }),
      ).toEqual({ strokeOpacity: 0.7 });
      expect(
        ldvEdgeStroke("dotted", { ...state, relationState: "ended", archimateLine: FLOW }),
      ).toEqual({ strokeDasharray: "6 4", strokeOpacity: 0.5 });
      expect(
        ldvEdgeStroke("solid", { ...state, relationState: "ended", archimateLine: ACCESS }),
      ).toEqual({ strokeDasharray: "1 4", strokeLinecap: "round", strokeOpacity: 0.5 });
    }
  });
});
