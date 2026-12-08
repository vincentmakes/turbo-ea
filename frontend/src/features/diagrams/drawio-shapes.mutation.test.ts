/**
 * `drawio-shapes.ts` — the ArchiMate notation's edges and corners that the
 * main suites (`drawio-shapes.test.ts`, `.graph.test.ts`,
 * `.archimateLines.test.ts`) left unpinned: hand-altered arrowheads, a line
 * whose drawing changes only in a marker's value, the exact strings the edge
 * restyle writes, cells the conversion must skip, and the overlays it moves.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FakeCellOverlay,
  FakeImage,
  FakePoint,
  MX_CONSTANTS,
  attrBag,
  cardCell,
  edgeCell,
  fakeIframe,
  plainCell,
  styleTokens,
} from "@/test/mxGraphFake";
import {
  CARD_BASE_H,
  addChevronOverlay,
  applyDiagramNotation,
  buildCardCellData,
  convertShapeToContainer,
  drillDownInto,
  edgeDirectionFromMarkers,
  isArchimateStyle,
  relationEdgeStyle,
  restyleRelationEdge,
  type CardLook,
  type RelationEdgeArchimate,
} from "./drawio-shapes";
import { archimateCellLook } from "./notation";
import { isHexColor } from "@/lib/color";

const APP_COLOR = "#0f7eb5";
const COMPONENT = archimateCellLook("application-component")!;
const GROUPING = archimateCellLook("grouping")!;
const insertOpts = { cardId: "c-1", cardType: "Application", name: "CRM", color: APP_COLOR, x: 0, y: 0 };
const STENCIL = buildCardCellData({ ...insertOpts, archimate: COMPONENT }).style;
const SERVING_INV: RelationEdgeArchimate = { relationship: "serving", inverse: true };
const parts = (style: string) => style.split(";").filter(Boolean);
const keysOf = (style: string) => parts(style).map((p) => p.split("=")[0]);
const look = (): CardLook => ({ color: APP_COLOR, archimate: COMPONENT });

describe("relationEdgeStyle — a bidirectional ArchiMate flow", () => {
  it("writes each marker key once (DrawIO reads the last copy of a key, the editor the first)", () => {
    const style = relationEdgeStyle({ flow: "bidirectional", archimate: { relationship: "flow" } });
    const keys = keysOf(style).filter((k) => /^(start|end)/.test(k));
    expect(keys).toEqual([...new Set(keys)]);
    const t = styleTokens(style);
    expect([t.startArrow, t.endArrow]).toEqual(["block", "block"]);
  });
});

describe("edgeDirectionFromMarkers — an arrowhead changed by hand is not a direction", () => {
  // Each differs from the standard arrow it resembles in one marker key only.
  it.each([
    ["start arrow shape", "startArrow=diamond;startFill=1;endArrow=none"],
    ["start fill", "startArrow=block;startFill=0;endArrow=none"],
    ["start size", "startArrow=block;startFill=1;endArrow=none;startSize=14"],
    ["end arrow shape", "endArrow=oval;endFill=1;startArrow=none"],
    ["end fill", "endArrow=block;endFill=0;startArrow=none"],
    ["end size", "endArrow=block;endFill=1;startArrow=none;endSize=14"],
  ])("leaves a line whose %s was set by hand alone", (_what, markers) => {
    const style = `edgeStyle=entityRelationEdgeStyle;strokeColor=#4a4a4a;${markers};`;
    expect(edgeDirectionFromMarkers(style, { next: SERVING_INV, typeHasFlow: false })).toBeNull();
  });

  it("reads the standard arrows they resemble", () => {
    expect(
      edgeDirectionFromMarkers("startArrow=block;startFill=1;endArrow=none;", { next: SERVING_INV, typeHasFlow: false }),
    ).toEqual({ incoming: true, flow: undefined });
  });

  it("answers null, not a reading, when no drawing matches a line with its own flow stamp", () => {
    expect(
      edgeDirectionFromMarkers("endArrow=classic;startArrow=none;", { flow: "bidirectional", typeHasFlow: true }),
    ).toBeNull();
  });
});

describe("restyleRelationEdge — the exact string it writes", () => {
  it("adds no empty part for a builder key the edge never had", () => {
    const out = restyleRelationEdge("edgeStyle=entityRelationEdgeStyle;endArrow=block;", { archimate: SERVING_INV, hideLabel: true });
    expect(out.split(";").slice(0, -1)).not.toContain("");
    expect(out.endsWith(";")).toBe(true);
  });

  it("keeps a style written without a trailing separator that way", () => {
    const out = restyleRelationEdge("edgeStyle=entityRelationEdgeStyle;endArrow=block;endFill=1;startArrow=none", {
      archimate: SERVING_INV,
    });
    expect(out.endsWith(";")).toBe(false);
    expect(out.split(";")).not.toContain("");
  });
});

describe("stencil card styles", () => {
  it("labels a Grouping (no fill) in the stencil's dark stroke colour", () => {
    const t = styleTokens(buildCardCellData({ ...insertOpts, archimate: GROUPING }).style);
    expect(t.fillColor).toBe("none");
    expect(t.fontColor).toBe(t.strokeColor);
    expect(isHexColor(t.fontColor)).toBe(true);
  });

  it("draws a real colour for the stencil's stroke and label", () => {
    const t = styleTokens(STENCIL);
    expect(isHexColor(t.strokeColor)).toBe(true);
    expect(isHexColor(t.fontColor)).toBe(true);
  });

  it("isArchimateStyle answers false for a cell with no style", () => {
    expect(isArchimateStyle(undefined)).toBe(false);
    expect(isArchimateStyle(null)).toBe(false);
    expect(isArchimateStyle(STENCIL)).toBe(true);
  });
});

describe("applyDiagramNotation — what it skips and what it writes", () => {
  it("converts a card whose style ends with a separator to exactly the fresh stencil", () => {
    const cell = cardCell("c", { cardId: "A", cardType: "Application", name: "A" });
    expect(cell.style.endsWith(";")).toBe(true);
    const f = fakeIframe({ cells: [cell] });
    applyDiagramNotation(f.iframe, "archimate", look);
    expect(cell.style).toBe(STENCIL);
  });

  it("leaves a card the user reshaped (shape=cloud) as it is", () => {
    const style = "shape=cloud;whiteSpace=wrap;html=1;fillColor=#0f7eb5;";
    const cell = cardCell("c", { cardId: "A", cardType: "Application", name: "A", style });
    const f = fakeIframe({ cells: [cell] });
    expect(applyDiagramNotation(f.iframe, "archimate", look)).toMatchObject({ converted: 0, skipped: 1 });
    expect(cell.style).toBe(style);
  });

  it("counts nothing for an XML-object shape that is not a card", () => {
    const note = plainCell("n", { value: attrBag({ label: "Note" }), style: "rounded=1;" });
    const f = fakeIframe({ cells: [note] });
    expect(applyDiagramNotation(f.iframe, "archimate", look)).toEqual({
      converted: 0,
      unchanged: 0,
      skipped: 0,
      edges: 0,
      leftUnloaded: 0,
    });
  });

  it("tolerates a hole in the model's cell map and an edge with no user object", () => {
    const a = cardCell("a", { cardId: "A", cardType: "Application", name: "A" });
    const bare = edgeCell("bare", a, a, { style: "endArrow=classic;" });
    bare.value = null;
    const f = fakeIframe({ cells: [a, bare] });
    (f.model.cells as Record<string, unknown>).gone = undefined;
    const edgeStyle = vi.fn(() => "x=1;");
    expect(applyDiagramNotation(f.iframe, "archimate", look, { edgeStyle })).toMatchObject({ converted: 1, edges: 0 });
    expect(edgeStyle).not.toHaveBeenCalled();
    expect(bare.style).toBe("endArrow=classic;");
  });

  it("leaves a relation edge alone when the seam answers null", () => {
    const a = cardCell("a", { cardId: "A", cardType: "Application", name: "A" });
    const line = edgeCell("e", a, a, { relationType: "rel", style: relationEdgeStyle() });
    const before = line.style;
    const f = fakeIframe({ cells: [a, line] });
    expect(applyDiagramNotation(f.iframe, "archimate", look, { edgeStyle: () => null }).edges).toBe(0);
    expect(line.style).toBe(before);
  });

  it("counts a line whose redraw changes only a marker's value", () => {
    const a = cardCell("a", { cardId: "A", cardType: "Application", name: "A" });
    const line = edgeCell("e", a, a, { relationType: "rel", style: "endArrow=block;endFill=1;startArrow=none;" });
    const f = fakeIframe({ cells: [a, line] });
    const result = applyDiagramNotation(f.iframe, "archimate", look, {
      edgeStyle: ({ style }) => style.replace("endArrow=block", "endArrow=open"),
    });
    expect(result.edges).toBe(1);
  });

  it("draws drill-down and roll-up children at child size, both ways", () => {
    const drill = cardCell("d", { cardId: "D", cardType: "Application", name: "D", attrs: { drillDownChild: "1" } });
    const roll = cardCell("r", { cardId: "R", cardType: "Application", name: "R", attrs: { rollUpChild: "1" } });
    const f = fakeIframe({ cells: [drill, roll] });
    applyDiagramNotation(f.iframe, "archimate", look);
    expect([styleTokens(drill.style).fontSize, styleTokens(roll.style).fontSize]).toEqual(["11", "11"]);
    applyDiagramNotation(f.iframe, "standard", look);
    for (const cell of [drill, roll]) {
      expect(styleTokens(cell.style).fontSize).toBe("11");
      // A child is a plain small box: no shadow, and every part a key=value.
      expect(styleTokens(cell.style).shadow).toBeUndefined();
      expect(parts(cell.style).every((p) => p.includes("="))).toBe(true);
    }
  });

  it("moves only the right-middle overlay and refreshes only the cells it moved", () => {
    const c = cardCell("c", { cardId: "A", cardType: "Application", name: "A", geometry: { x: 0, y: 0, width: 210, height: 60 } });
    const plain = cardCell("p", { cardId: "B", cardType: "Application", name: "B" });
    const f = fakeIframe({ cells: [c, plain] });
    const img = new FakeImage("x", 24, 24);
    const add = (align: string, valign: string) =>
      f.graph.addCellOverlay(c, new FakeCellOverlay(img, null, align, valign, new FakePoint(0, -14)));
    const rightTop = add(MX_CONSTANTS.ALIGN_RIGHT, MX_CONSTANTS.ALIGN_TOP);
    const leftMiddle = add(MX_CONSTANTS.ALIGN_LEFT, MX_CONSTANTS.ALIGN_MIDDLE);
    const chevron = add(MX_CONSTANTS.ALIGN_RIGHT, MX_CONSTANTS.ALIGN_MIDDLE);
    applyDiagramNotation(f.iframe, "archimate", look);
    expect(chevron.offset).toEqual({ x: 0, y: 10 });
    expect(rightTop.offset).toEqual({ x: 0, y: -14 });
    expect(leftMiddle.offset).toEqual({ x: 0, y: -14 });
    expect(f.graph.refreshed).toEqual([c]);
  });

  it("converts on a graph that cannot list overlays", () => {
    const c = cardCell("c", { cardId: "A", cardType: "Application", name: "A" });
    const f = fakeIframe({ cells: [c] });
    (f.graph as unknown as { getCellOverlays?: unknown }).getCellOverlays = undefined;
    expect(applyDiagramNotation(f.iframe, "archimate", look).converted).toBe(1);
  });
});

describe("the right-edge overlay on a stencil", () => {
  it("stays on a very short stencil, at its bottom corner", () => {
    const c = cardCell("s", { cardId: "S", cardType: "Application", name: "S", style: STENCIL, geometry: { x: 0, y: 0, width: 210, height: 24 } });
    const f = fakeIframe({ cells: [c] });
    addChevronOverlay(f.iframe, "s", vi.fn());
    // Centred 12 px below the middle: its centre on the bottom edge, never below.
    expect(f.graph.getCellOverlays(c)![0].offset).toEqual({ x: 0, y: 12 });
  });

  it("treats a stencil without geometry as a card of the base height", () => {
    const sized = cardCell("a", { cardId: "A", cardType: "Application", name: "A", style: STENCIL, geometry: { x: 0, y: 0, width: 210, height: CARD_BASE_H } });
    const bare = cardCell("b", { cardId: "B", cardType: "Application", name: "B", style: STENCIL, geometry: null });
    const f = fakeIframe({ cells: [sized, bare] });
    addChevronOverlay(f.iframe, "a", vi.fn());
    addChevronOverlay(f.iframe, "b", vi.fn());
    expect(f.graph.getCellOverlays(bare)![0].offset).toEqual(f.graph.getCellOverlays(sized)![0].offset);
  });
});

describe("convertShapeToContainer — a shape with no user object", () => {
  it("becomes a container in a real colour", () => {
    const shape = plainCell("s", { style: "rounded=0;whiteSpace=wrap;html=1;" });
    shape.value = null;
    const f = fakeIframe({ cells: [shape] });
    expect(convertShapeToContainer(f.iframe, "s", "Group", () => APP_COLOR)).toBe(true);
    const t = styleTokens(shape.style);
    expect(t.shape).toBe("swimlane");
    expect(isHexColor(t.fillColor)).toBe(true);
    expect(isHexColor(t.strokeColor)).toBe(true);
  });
});

describe("drillDownInto — a parent shape with no user object", () => {
  it("becomes a container in its own fill and takes the child", () => {
    const shape = plainCell("s", { style: "rounded=0;whiteSpace=wrap;html=1;fillColor=#123456;" });
    shape.value = null;
    const f = fakeIframe({ cells: [shape] });
    const inserted = drillDownInto(f.iframe, "s", [{ id: "child-1", name: "C", type: "Application", color: APP_COLOR }]);
    expect(inserted.map((i) => i.cardId)).toEqual(["child-1"]);
    expect(styleTokens(shape.style)).toMatchObject({ shape: "swimlane", fillColor: "#123456" });
  });
});

/* ---------------------------------------------------------------------- */
/*  The module-level tables, read through a module loaded in the test       */
/* ---------------------------------------------------------------------- */

// The key tables (which keys the notation owns on an edge and on a card, the
// marker keys a direction is read from, the stamp keys) are built when the
// module loads, so each test loads it afresh rather than through the import above.
async function fresh() {
  vi.resetModules();
  return import("./drawio-shapes");
}
afterEach(() => {
  vi.resetModules();
});

describe("module tables — loaded fresh", () => {
  it("stamps how a line is drawn under the saved keys, and reads a saved stamp back", async () => {
    const m = await fresh();
    const style = m.relationEdgeStyle({ archimate: SERVING_INV, hideLabel: true });
    expect(parts(style)).toEqual(expect.arrayContaining(["turboArchimate=serving", "turboArchimateInverse=1"]));
    // A line saved by an earlier session.
    const saved = "edgeStyle=entityRelationEdgeStyle;startArrow=open;endArrow=none;turboArchimate=serving;turboArchimateInverse=1;noLabel=1;";
    expect(m.readEdgeArchimate(saved)).toEqual({ relationship: "serving", inverse: true });
    expect(m.readEdgeArchimate("edgeStyle=x;turboArchimate=flow;")).toEqual({ relationship: "flow" });
  });

  it("redraws every key an edge's notation owns, and keeps the rest", async () => {
    const m = await fresh();
    const style =
      "edgeStyle=x;startArrow=diamond;startFill=0;startSize=20;endArrow=oval;endFill=0;endSize=9;" +
      "opacity=30;dashed=1;dashPattern=8 8;noLabel=1;turboArchimate=serving;turboArchimateInverse=1;strokeColor=red;";
    expect(styleTokens(m.restyleRelationEdge(style, {}))).toEqual({
      edgeStyle: "x",
      strokeColor: "red",
      ...styleTokens("endArrow=block;endFill=1;startArrow=none"),
    });
  });

  it.each([
    "startArrow=diamond;startFill=1;endArrow=none",
    "startArrow=block;startFill=0;endArrow=none",
    "startArrow=block;startFill=1;endArrow=none;startSize=14",
    "endArrow=oval;endFill=1;startArrow=none",
    "endArrow=block;endFill=0;startArrow=none",
    "endArrow=block;endFill=1;startArrow=none;endSize=14",
  ])("reads no direction from the hand-set arrowhead %s", async (markers) => {
    const m = await fresh();
    expect(m.edgeDirectionFromMarkers(`edgeStyle=x;${markers};`, { next: SERVING_INV, typeHasFlow: false })).toBeNull();
  });

  it("reads a direction back from the arrowheads it draws, a two-headed flow included", async () => {
    const m = await fresh();
    expect(m.edgeDirectionFromMarkers(m.relationEdgeStyle({}), { next: SERVING_INV, typeHasFlow: false })).toEqual({
      incoming: false,
      flow: undefined,
    });
    expect(
      // No flow stamp: only the two arrowheads say it is a two-headed flow.
      m.edgeDirectionFromMarkers(m.relationEdgeStyle({ flow: "bidirectional" }), { typeHasFlow: true }),
    ).toEqual({ incoming: false, flow: "bidirectional" });
  });

  it("redraws every key a card's notation owns, keeping the user's own", async () => {
    const m = await fresh();
    const stencil = m.buildCardCellData({ ...insertOpts, archimate: COMPONENT }).style;
    const cell = cardCell("c", {
      cardId: "A",
      cardType: "Application",
      name: "A",
      style:
        "shape=label;appType=xx;archiType=yy;archiDomain=zz;outlineConnect=1;rounded=1;arcSize=30;" +
        "fillColor=#123456;strokeColor=#111111;fontColor=#222222;shadow=1;dashed=1;dashPattern=5 3;opacity=40;" +
        "fontFamily=Courier",
    });
    const f = fakeIframe({ cells: [cell] });
    m.applyDiagramNotation(f.iframe, "archimate", look);
    expect(cell.style).toBe(`${stencil};fontFamily=Courier`);
  });

  it("outlines a stencil and labels a Grouping in a real colour", async () => {
    const m = await fresh();
    const t = styleTokens(m.buildCardCellData({ ...insertOpts, archimate: GROUPING }).style);
    expect(isHexColor(t.strokeColor)).toBe(true);
    expect(t.fontColor).toBe(t.strokeColor);
  });
});
