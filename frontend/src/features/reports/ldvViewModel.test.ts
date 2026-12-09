/**
 * The Layered Dependency View's rules, apart from React Flow. Every
 * expectation is a literal: comparing against the module's own constants
 * would move with a mutated constant and prove nothing.
 */
import { describe, expect, it, vi } from "vitest";

import {
  ARCHIMATE_SOLID_DASH,
  ARCHIMATE_STATE_DASH,
  CLICK_SLOP,
  DOT_BOX,
  LOGO_INSET,
  LOGO_SIZE,
  TEXT_TOP_WITH_LOGO,
  archimateOutline,
  archimateOutlineFill,
  archimatePaint,
  crispOffset,
  ldvCardLook,
  DOT_INSET,
  FALLBACK_TYPE_COLOR,
  PHASE_DOT,
  TYPE_ICON_RIGHT_BESIDE_DOT,
  cardBorder,
  cardClickAction,
  cardTint,
  changeAccent,
  changeBadge,
  connectorWidth,
  countByType,
  countByRelationType,
  relationFallbackLabels,
  edgeColors,
  edgeIsActive,
  edgeLabelHeight,
  edgeLabelWidth,
  edgeStrokeWidth,
  exportFileName,
  handleBaseId,
  handleOffset,
  handleStyle,
  hidesCardsOnView,
  labelHitsObstacle,
  movedBeyondClick,
  cardLooks,
  flippedCardLooks,
  isStencilCard,
  cardLineBudget,
  nameLineClamp,
  nextBackground,
  paintOrder,
  phaseDotColor,
  placeEdgeLabel,
  relationFilterRows,
  safeTypeColor,
  touchesHovered,
  typeIconPlacement,
} from "./ldvViewModel";
import {
  LIFECYCLE_PHASE_COLORS,
  SCREEN_INK,
  STATUS_COLORS,
  brand,
  surface,
} from "@/theme/tokens";
import { makeCardType, makeRelationType } from "@/test/fixtures/metamodel";
import type { CardType, RelationType } from "@/types";

describe("card colour", () => {
  it("keeps a #rrggbb type colour and greys anything else", () => {
    expect(safeTypeColor("#0f7eb5")).toBe("#0f7eb5");
    expect(safeTypeColor("#ABCDEF")).toBe("#ABCDEF");
    expect(safeTypeColor("#abc")).toBe("#9e9e9e");
    expect(safeTypeColor("red")).toBe("#9e9e9e");
    expect(safeTypeColor("#0f7eb5ff")).toBe("#9e9e9e");
    expect(safeTypeColor("x#0f7eb5")).toBe("#9e9e9e");
    expect(safeTypeColor("#0f7eg5")).toBe("#9e9e9e");
    expect(FALLBACK_TYPE_COLOR).toBe("#9e9e9e");
  });

  it("washes 12 % in light mode, 22 % in dark, 6 % on a proposed card", () => {
    expect(cardTint("#0f7eb5", false, false)).toBe("rgba(15, 126, 181, 0.12)");
    expect(cardTint("#0f7eb5", true, false)).toBe("rgba(15, 126, 181, 0.22)");
    expect(cardTint("#0f7eb5", true, true)).toBe("rgba(15, 126, 181, 0.06)");
    expect(cardTint("#0f7eb5", false, true)).toBe("rgba(15, 126, 181, 0.06)");
  });
});

describe("lifecycle dot", () => {
  it("colours each phase with the app-wide lifecycle palette", () => {
    expect(PHASE_DOT).toEqual(LIFECYCLE_PHASE_COLORS);
    expect(phaseDotColor("active")).toBe(LIFECYCLE_PHASE_COLORS.active);
    expect(phaseDotColor("phaseOut")).toBe(LIFECYCLE_PHASE_COLORS.phaseOut);
    expect(phaseDotColor("endOfLife")).toBe(LIFECYCLE_PHASE_COLORS.endOfLife);
  });

  it("greys an unknown phase and draws no dot without one", () => {
    expect(phaseDotColor("retiring")).toBe("#9e9e9e");
    expect(phaseDotColor(null)).toBeNull();
    expect(phaseDotColor("")).toBeNull();
  });
});

describe("time-travel change", () => {
  it("accents arriving and planned cards purple, retired ones red, others not at all", () => {
    expect(changeAccent("arriving")).toBe("#7c4dff");
    expect(changeAccent("planned")).toBe("#7c4dff");
    expect(changeAccent("retired")).toBe("#f44336");
    expect(changeAccent(undefined)).toBeNull();
  });

  it("borders a changing card in its colour, dashed only when it is not there", () => {
    expect(cardBorder("#7c4dff", true, false, "#123456")).toBe("2px solid #7c4dff");
    expect(cardBorder("#f44336", false, false, "#123456")).toBe("2px dashed #f44336");
    expect(cardBorder("#7c4dff", false, true, "#123456")).toBe("2px dashed #7c4dff");
  });

  it("dashes a proposed card in its accent and draws any other card thin and solid", () => {
    expect(cardBorder(null, true, true, "#123456")).toBe("2px dashed #123456");
    expect(cardBorder(null, true, false, "#123456")).toBe("1.5px solid #123456");
    expect(cardBorder(null, false, false, "#123456")).toBe("1.5px solid #123456");
  });

  it("badges a planned card on top and a retired one at the bottom", () => {
    expect(changeBadge("planned", false, false)).toEqual({
      onTop: true,
      labelKey: "dependency.plannedBadge",
    });
    expect(changeBadge("retired", false, false)).toEqual({
      onTop: false,
      labelKey: "dependency.retiredBadge",
    });
  });

  it("moves a planned badge to the bottom when a NEW badge holds the top", () => {
    expect(changeBadge("planned", false, true)).toEqual({
      onTop: false,
      labelKey: "dependency.plannedBadge",
    });
    expect(changeBadge("retired", false, true)).toEqual({
      onTop: false,
      labelKey: "dependency.retiredBadge",
    });
  });

  it("badges nothing that is in the viewed landscape, or not changing", () => {
    expect(changeBadge("arriving", true, false)).toBeNull();
    expect(changeBadge("planned", true, false)).toBeNull();
    expect(changeBadge(undefined, true, false)).toBeNull();
    expect(changeBadge(undefined, false, false)).toBeNull();
  });
});

describe("card chrome placement", () => {
  it("measures the type icon's spot beside the dot from the dot's own box", () => {
    expect(DOT_INSET).toBe(6);
    expect(DOT_BOX).toBe(12);
    expect(TYPE_ICON_RIGHT_BESIDE_DOT).toBe(21);
  });

  it("puts the type icon top-left without a logo, top-right with one", () => {
    expect(typeIconPlacement(false, true)).toEqual({ left: 6 });
    expect(typeIconPlacement(false, false)).toEqual({ left: 6 });
    expect(typeIconPlacement(true, true)).toEqual({ right: 21 });
    expect(typeIconPlacement(true, false)).toEqual({ right: 6 });
  });

  it("gives the name two lines, one when two extra fields are shown", () => {
    expect(nameLineClamp(0)).toBe(2);
    expect(nameLineClamp(1)).toBe(2);
    expect(nameLineClamp(2)).toBe(1);
    expect(nameLineClamp(3)).toBe(1);
  });

  it("gives the type line the first of the card's two lines (#1377)", () => {
    expect(cardLineBudget(true, 0)).toEqual({ extraShown: 0, total: 1 });
    expect(cardLineBudget(true, 1)).toEqual({ extraShown: 1, total: 2 });
    expect(cardLineBudget(true, 3)).toEqual({ extraShown: 1, total: 2 });
  });

  it("leaves both lines to the extra fields when the type is off", () => {
    expect(cardLineBudget(false, 0)).toEqual({ extraShown: 0, total: 0 });
    expect(cardLineBudget(false, 1)).toEqual({ extraShown: 1, total: 1 });
    expect(cardLineBudget(false, 2)).toEqual({ extraShown: 2, total: 2 });
    expect(cardLineBudget(false, 5)).toEqual({ extraShown: 2, total: 2 });
  });
});

describe("handles", () => {
  it("maps a mirrored handle onto its base and leaves the rest alone", () => {
    expect(handleBaseId("ts-3")).toBe("t-3");
    expect(handleBaseId("bt-12")).toBe("b-12");
    expect(handleBaseId("t-3")).toBe("t-3");
    expect(handleBaseId("l-0")).toBe("l-0");
    expect(handleBaseId("xts-3")).toBe("xts-3");
  });

  it("shows a used handle's dot in the card's colour", () => {
    expect(handleStyle("t-2", new Set(["t-2"]), "#0f7eb5")).toEqual({
      background: "#0f7eb5",
      width: 5,
      height: 5,
      border: "none",
      opacity: 1,
    });
  });

  it("shows a mirrored handle when its base is used, and hides an unused one", () => {
    expect(handleStyle("ts-2", new Set(["t-2"]), "#0f7eb5").opacity).toBe(1);
    expect(handleStyle("bt-4", new Set(["b-4"]), "#0f7eb5").background).toBe("#0f7eb5");
    expect(handleStyle("t-5", new Set(["t-2"]), "#0f7eb5")).toEqual({
      background: "transparent",
      width: 5,
      height: 5,
      border: "none",
      opacity: 0,
    });
  });

  it("does not light a base handle because its mirror is used", () => {
    expect(handleStyle("t-2", new Set(["ts-2"]), "#0f7eb5").opacity).toBe(0);
  });

  it("merges the caller's position into the style", () => {
    expect(handleStyle("t-1", new Set(), "#000000", { left: "25%" })).toEqual({
      background: "transparent",
      width: 5,
      height: 5,
      border: "none",
      opacity: 0,
      left: "25%",
    });
  });

  it("places top and bottom handles along their edge, side handles nowhere", () => {
    expect(handleOffset({ side: "top", frac: 0.25 })).toEqual({ left: "25%" });
    expect(handleOffset({ side: "bottom", frac: 0.5 })).toEqual({ left: "50%" });
    expect(handleOffset({ side: "left", frac: 0.25 })).toBeUndefined();
    expect(handleOffset({ side: "right", frac: 0.75 })).toBeUndefined();
  });
});

describe("click versus drag", () => {
  it("treats up to five pixels on either axis as a click", () => {
    expect(CLICK_SLOP).toBe(5);
    const from = { x: 100, y: 100 };
    expect(movedBeyondClick(from, { x: 100, y: 100 })).toBe(false);
    expect(movedBeyondClick(from, { x: 105, y: 95 })).toBe(false);
    expect(movedBeyondClick(from, { x: 106, y: 100 })).toBe(true);
    expect(movedBeyondClick(from, { x: 94, y: 100 })).toBe(true);
    expect(movedBeyondClick(from, { x: 100, y: 106 })).toBe(true);
    expect(movedBeyondClick(from, { x: 100, y: 94 })).toBe(true);
  });
});

describe("line state", () => {
  it("lights a line by hover, or by its card, outside highlight mode", () => {
    expect(edgeIsActive({})).toBe(false);
    expect(edgeIsActive({ isHovered: true })).toBe(true);
    expect(edgeIsActive({ connectedToHovered: true })).toBe(true);
    expect(edgeIsActive({ isHovered: false, connectedToHovered: false })).toBe(false);
  });

  it("lights a line only by its card in highlight mode", () => {
    expect(edgeIsActive({ highlightMode: true, isHovered: true })).toBe(false);
    expect(edgeIsActive({ highlightMode: true, connectedToHovered: true })).toBe(true);
  });

  it("colours an idle and a lit line per theme", () => {
    expect(edgeColors(false, false, false)).toEqual({
      stroke: SCREEN_INK.secondary,
      label: SCREEN_INK.secondary,
      labelBorder: SCREEN_INK.rule,
      labelBackground: SCREEN_INK.paper,
    });
    expect(edgeColors(true, false, false)).toEqual({
      stroke: brand.primary,
      label: brand.primary,
      labelBorder: brand.primary,
      labelBackground: SCREEN_INK.paper,
    });
    expect(edgeColors(false, false, true)).toEqual({
      stroke: STATUS_COLORS.neutral,
      label: STATUS_COLORS.neutral,
      labelBorder: SCREEN_INK.ruleDark,
      labelBackground: surface.dark.default,
    });
    expect(edgeColors(true, false, true)).toEqual({
      stroke: brand.primaryLight,
      label: brand.primaryLight,
      labelBorder: brand.primaryLight,
      labelBackground: surface.dark.default,
    });
  });

  it("keeps a severed line red, lit or not, while its label still lights", () => {
    expect(edgeColors(false, true, false).stroke).toBe("#f44336");
    expect(edgeColors(true, true, false)).toEqual({
      stroke: "#f44336",
      label: "#1976d2",
      labelBorder: "#1976d2",
      labelBackground: "#ffffff",
    });
    expect(edgeColors(true, true, true).stroke).toBe("#f44336");
  });
});

describe("line label", () => {
  it("sizes the label box from its longest line, the arrow and the count", () => {
    expect(edgeLabelWidth([], false, "")).toBe(16);
    expect(edgeLabelWidth(["uses"], false, "")).toBe(42);
    expect(edgeLabelWidth(["uses"], true, "")).toBe(59);
    expect(edgeLabelWidth(["uses"], false, "12")).toBe(70);
    expect(edgeLabelWidth(["uses"], true, "3")).toBe(80);
    // Two lines are as wide as the longer one, whichever comes first.
    expect(edgeLabelWidth(["uses", "[Create · Read]"], false, "")).toBe(15 * 6.5 + 16);
    expect(edgeLabelWidth(["[Create · Read]", "uses"], false, "")).toBe(15 * 6.5 + 16);
  });

  it("makes the label box a line taller for every line after the first", () => {
    expect(edgeLabelHeight([])).toBe(20);
    expect(edgeLabelHeight(["uses"])).toBe(20);
    expect(edgeLabelHeight(["uses", "[Read]"])).toBe(34);
    expect(edgeLabelHeight(["a", "b", "c"])).toBe(48);
  });
});

describe("stroke width", () => {
  it("grows a connector with the log of its count, capped", () => {
    expect(connectorWidth(1)).toBe(1.6);
    expect(connectorWidth(0)).toBe(1.6);
    expect(connectorWidth(2)).toBe(2.6);
    expect(connectorWidth(4)).toBe(3.6);
    // log2(6) ≈ 2.585 is under the 2.8 cap; log2(7) ≈ 2.807 is over it.
    expect(connectorWidth(6)).toBeCloseTo(1.6 + Math.log2(6), 10);
    expect(connectorWidth(7)).toBeCloseTo(4.4, 10);
    expect(connectorWidth(8)).toBeCloseTo(4.4, 10);
    expect(connectorWidth(1000)).toBeCloseTo(4.4, 10);
  });

  it("draws an ordinary line 1.2 wide, 2 when lit", () => {
    expect(edgeStrokeWidth(undefined, false)).toBe(1.2);
    expect(edgeStrokeWidth(undefined, true)).toBe(2);
  });

  it("draws a connector at its width, 0.8 heavier when lit", () => {
    expect(edgeStrokeWidth(4, false)).toBe(3.6);
    expect(edgeStrokeWidth(4, true)).toBeCloseTo(4.4, 10);
    expect(edgeStrokeWidth(1, false)).toBe(1.6);
  });
});

describe("label obstacles", () => {
  const size = { width: 40, height: 20, margin: 6 };
  // The label at (100, 100) spans x 74..126 and y 84..116 with its margin.
  const box = (x1: number, y1: number, x2: number, y2: number) => ({ x1, y1, x2, y2 });

  it("finds a box the label (with its margin) overlaps", () => {
    expect(labelHitsObstacle(100, 100, size, [box(90, 90, 110, 110)])).toBe(true);
    expect(labelHitsObstacle(100, 100, size, [box(125, 90, 200, 110)])).toBe(true);
    expect(labelHitsObstacle(100, 100, size, [box(0, 115, 200, 200)])).toBe(true);
  });

  it("clears a box that only touches the margin's edge", () => {
    expect(labelHitsObstacle(100, 100, size, [box(126, 0, 200, 200)])).toBe(false);
    expect(labelHitsObstacle(100, 100, size, [box(0, 0, 74, 200)])).toBe(false);
    expect(labelHitsObstacle(100, 100, size, [box(0, 116, 200, 200)])).toBe(false);
    expect(labelHitsObstacle(100, 100, size, [box(0, 0, 200, 84)])).toBe(false);
    expect(labelHitsObstacle(100, 100, size, [])).toBe(false);
  });

  it("counts the margin on every side", () => {
    const noMargin = { width: 40, height: 20, margin: 0 };
    expect(labelHitsObstacle(100, 100, noMargin, [box(122, 0, 200, 200)])).toBe(false);
    expect(labelHitsObstacle(100, 100, size, [box(122, 0, 200, 200)])).toBe(true);
    expect(labelHitsObstacle(100, 100, noMargin, [box(0, 112, 200, 200)])).toBe(false);
    expect(labelHitsObstacle(100, 100, size, [box(0, 112, 200, 200)])).toBe(true);
    expect(labelHitsObstacle(100, 100, noMargin, [box(0, 0, 78, 200)])).toBe(false);
    expect(labelHitsObstacle(100, 100, size, [box(0, 0, 78, 200)])).toBe(true);
    expect(labelHitsObstacle(100, 100, noMargin, [box(0, 0, 200, 88)])).toBe(false);
    expect(labelHitsObstacle(100, 100, size, [box(0, 0, 200, 88)])).toBe(true);
  });
});

describe("placeEdgeLabel", () => {
  // A horizontal line from x 0 to x 1000 at y 50: t maps straight to x.
  const along = (t: number) => ({ x: t * 1000, y: 50 });
  const size = { width: 20, height: 10, margin: 0 };
  const box = (x1: number, x2: number) => ({ x1, y1: 0, x2, y2: 100 });

  it("keeps the preferred spot when it is clear", () => {
    expect(placeEdgeLabel(along, 0.5, size, [])).toEqual({ x: 500, y: 50 });
    expect(placeEdgeLabel(along, 0.3, size, [box(800, 900)])).toEqual({ x: 300, y: 50 });
  });

  it("moves to the clear sample nearest the preferred spot", () => {
    // A card over x 400..600 hides t 0.40..0.60 (the label is 20 wide).
    expect(placeEdgeLabel(along, 0.5, size, [box(400, 600)])).toEqual({ x: 350, y: 50 });
    expect(placeEdgeLabel(along, 0.55, size, [box(400, 600)])).toEqual({ x: 650, y: 50 });
  });

  it("never lands within 8 % of either end", () => {
    // Everything from x 150 on is covered: only the samples near the start are clear.
    const covered = [box(150, 1000)];
    expect(placeEdgeLabel(along, 0.5, size, covered)).toEqual({ x: 100, y: 50 });
    // Everything up to x 850: only t 0.9 is left (0.95 is too close to the end).
    expect(placeEdgeLabel(along, 0.5, size, [box(0, 850)])).toEqual({ x: 900, y: 50 });
  });

  it("falls back to the preferred spot when every sample is blocked", () => {
    expect(placeEdgeLabel(along, 0.5, size, [box(-100, 1100)])).toEqual({ x: 500, y: 50 });
  });

  it("samples every 0.05 from t 0.1 to 0.9, after the preferred spot", () => {
    const asked: number[] = [];
    placeEdgeLabel(
      (t) => {
        asked.push(Math.round(t * 100) / 100);
        return { x: t * 1000, y: 50 };
      },
      0.5,
      size,
      [box(-100, 1100)],
    );
    expect(asked).toEqual([
      0.5, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8,
      0.85, 0.9,
    ]);
  });

  it("prefers the earlier sample on a tie", () => {
    // Clear at t 0.4 and 0.6, equally far from 0.5.
    const at = (t: number) => ({ x: t * 1000, y: 50 });
    const blocked = [box(0, 385), box(415, 585), box(615, 1000)];
    expect(placeEdgeLabel(at, 0.5, size, blocked)).toEqual({ x: 400, y: 50 });
  });
});

describe("canvas", () => {
  it("counts the cards of each type", () => {
    const counts = countByType([
      { type: "Application" },
      { type: "Interface" },
      { type: "Application" },
    ]);
    expect([...counts]).toEqual([
      ["Application", 2],
      ["Interface", 1],
    ]);
    expect(countByType([]).size).toBe(0);
  });

  it("counts the lines of each relation type, leaving out the hierarchy line", () => {
    const counts = countByRelationType([
      { type: "relAppToITC" },
      { type: "hierarchy" },
      { type: "relAppToBC" },
      { type: "relAppToITC" },
    ]);
    expect([...counts]).toEqual([
      ["relAppToITC", 2],
      ["relAppToBC", 1],
    ]);
    expect(countByRelationType([]).size).toBe(0);
    expect(countByRelationType([{ type: "hierarchy" }]).size).toBe(0);
  });

  it("names an unknown relation type by its first line's label, else its key", () => {
    const labels = relationFallbackLabels([
      { type: "hierarchy", label: "parent of" },
      { type: "adHoc", label: "talks to" },
      { type: "adHoc", label: "something else" },
      { type: "bare" },
      { type: "empty", label: "" },
    ]);
    expect([...labels]).toEqual([
      ["adHoc", "talks to"],
      ["bare", "bare"],
      ["empty", "empty"],
    ]);
  });

  it("knows the relation filter emptied the view only when a hidden type has lines", () => {
    const counts = countByRelationType([{ type: "relAppToITC" }]);
    expect(hidesCardsOnView(["relAppToBC", "relAppToITC"], counts)).toBe(true);
    expect(hidesCardsOnView(["relAppToBC"], counts)).toBe(false);
  });

  it("knows the type filter emptied the view only when a hidden type has cards", () => {
    const counts = new Map([["Application", 3]]);
    expect(hidesCardsOnView(["Interface", "Application"], counts)).toBe(true);
    expect(hidesCardsOnView(["Interface"], counts)).toBe(false);
    expect(hidesCardsOnView([], counts)).toBe(false);
  });

  it("cycles the background dots → lines → none → dots", () => {
    expect(nextBackground("dots")).toBe("lines");
    expect(nextBackground("lines")).toBe("none");
    expect(nextBackground("none")).toBe("dots");
  });

  it("names an export after the centre card, made file-safe", () => {
    expect(exportFileName("SAP S/4HANA (prod)", "png")).toBe("SAP_S_4HANA_prod_.png");
    expect(exportFileName("crm-v2.1", "svg")).toBe("crm-v2.1.svg");
    expect(exportFileName("a  b", "png")).toBe("a_b.png");
    expect(exportFileName(undefined, "svg")).toBe("dependency.svg");
    expect(exportFileName("", "png")).toBe("dependency.png");
  });
});

describe("relationFilterRows", () => {
  const REL: RelationType[] = [
    makeRelationType({
      key: "relB",
      label: "uses",
      source_type_key: "App",
      target_type_key: "Itc",
      sort_order: 2,
    }),
    makeRelationType({
      key: "relA",
      label: "sends to",
      source_type_key: "App",
      target_type_key: "App",
      sort_order: 2,
    }),
    makeRelationType({
      key: "relZ",
      label: "supports",
      source_type_key: "App",
      target_type_key: "Cap",
      sort_order: 1,
    }),
  ];
  const TYPES = [makeCardType({ key: "App", label: "Application" })];
  const METAMODEL = [
    makeCardType({ key: "App", label: "Metamodel App" }),
    makeCardType({ key: "Itc", label: "IT Component" }),
  ];
  // Stand-ins for the useRelationLabel / useTypeLabel callbacks.
  const relationLabel = (rt: RelationType) => rt.label;
  const typeLabel = (tp: CardType | undefined) => tp?.label ?? "";

  const rows = (
    counts: Array<[string, number]>,
    fallbackLabels?: Map<string, string>,
  ) =>
    relationFilterRows({
      relationTypes: REL,
      types: TYPES,
      metamodelTypes: METAMODEL,
      relationCounts: new Map(counts),
      fallbackLabels,
      relationLabel,
      typeLabel,
    });

  it("names each row by verb and its two ends, ordered by (sort_order, key)", () => {
    expect(
      rows([
        ["relB", 4],
        ["relZ", 1],
        ["relA", 2],
      ]),
    ).toEqual([
      // Ends: from `types` first, then the metamodel, then the raw key.
      { key: "relZ", label: "supports · Application → Cap", count: 1 },
      { key: "relA", label: "sends to · Application → Application", count: 2 },
      { key: "relB", label: "uses · Application → IT Component", count: 4 },
    ]);
  });

  it("lists only the relation types counted on the view", () => {
    expect(rows([["relA", 3]])).toEqual([
      { key: "relA", label: "sends to · Application → Application", count: 3 },
    ]);
    expect(rows([])).toEqual([]);
  });

  it("puts unknown keys last, by key, under their fallback label else the key", () => {
    expect(
      rows(
        [
          ["adHocB", 1],
          ["adHocA", 5],
          ["adHocC", 2],
          ["relB", 4],
        ],
        new Map([
          ["adHocA", "talks to"],
          ["adHocC", ""],
        ]),
      ),
    ).toEqual([
      { key: "relB", label: "uses · Application → IT Component", count: 4 },
      { key: "adHocA", label: "talks to", count: 5 },
      { key: "adHocB", label: "adHocB", count: 1 },
      { key: "adHocC", label: "adHocC", count: 2 },
    ]);
  });

  it("names an unknown key by the key when no fallback labels are given", () => {
    expect(rows([["0adHoc", 7]])).toEqual([{ key: "0adHoc", label: "0adHoc", count: 7 }]);
  });

  it("keeps a known type ahead of an unknown key that sorts first", () => {
    expect(
      rows([
        ["0adHoc", 7],
        ["relB", 4],
      ]).map((r) => r.key),
    ).toEqual(["relB", "0adHoc"]);
  });
});

describe("cardClickAction", () => {
  const all = { expand: true, reveal: true, recentre: true };
  const none = { expand: false, reveal: false, recentre: false };

  it("toggles the highlight in highlight mode, whatever else is wired", () => {
    expect(cardClickAction("highlight", true, all)).toEqual({ kind: "toggleHighlight" });
    expect(cardClickAction("highlight", false, none)).toEqual({ kind: "toggleHighlight" });
  });

  it("expands, or reveals parents or children, in those modes", () => {
    expect(cardClickAction("expand", false, all)).toEqual({ kind: "expand" });
    expect(cardClickAction("parents", false, all)).toEqual({
      kind: "reveal",
      direction: "parents",
    });
    expect(cardClickAction("children", true, all)).toEqual({
      kind: "reveal",
      direction: "children",
    });
  });

  it("re-centres on a shift-click and opens on a plain one", () => {
    expect(cardClickAction("normal", true, all)).toEqual({ kind: "recentre" });
    expect(cardClickAction("normal", false, all)).toEqual({ kind: "open" });
  });

  it("falls through to the plain click when the mode's handler is missing", () => {
    expect(cardClickAction("expand", false, { ...all, expand: false })).toEqual({ kind: "open" });
    expect(cardClickAction("expand", true, { ...all, expand: false })).toEqual({
      kind: "recentre",
    });
    expect(cardClickAction("parents", false, { ...all, reveal: false })).toEqual({
      kind: "open",
    });
    expect(cardClickAction("children", false, { ...all, reveal: false })).toEqual({
      kind: "open",
    });
    expect(cardClickAction("normal", true, { ...all, recentre: false })).toEqual({
      kind: "open",
    });
  });
});

describe("hover", () => {
  it("touches a line at either end", () => {
    expect(touchesHovered({ source: "a", target: "b" }, "a")).toBe(true);
    expect(touchesHovered({ source: "a", target: "b" }, "b")).toBe(true);
    expect(touchesHovered({ source: "a", target: "b" }, "c")).toBe(false);
    expect(touchesHovered({ source: "a", target: "b" }, null)).toBe(false);
  });

  it("touches a connector through any relation it merged", () => {
    const connector = {
      source: "box-1",
      target: "box-2",
      data: {
        members: [
          { source: "a", target: "x" },
          { source: "b", target: "y" },
        ],
      },
    };
    expect(touchesHovered(connector, "a")).toBe(true);
    expect(touchesHovered(connector, "y")).toBe(true);
    expect(touchesHovered(connector, "z")).toBe(false);
    expect(touchesHovered({ source: "a", target: "b", data: {} }, "z")).toBe(false);
  });

  const edge = (id: string, connectedToHovered = false) => ({ id, data: { connectedToHovered } });

  it("paints the hovered line last", () => {
    const edges = [edge("e1"), edge("e2"), edge("e3")];
    expect(paintOrder(edges, "e1", null).map((e) => e.id)).toEqual(["e2", "e3", "e1"]);
    expect(paintOrder(edges, "e2", "x").map((e) => e.id)).toEqual(["e1", "e3", "e2"]);
  });

  it("keeps the order when the hovered line is not drawn", () => {
    const edges = [edge("e1"), edge("e2")];
    expect(paintOrder(edges, "gone", null)).toBe(edges);
  });

  it("paints a hovered card's lines after the others, each group in order", () => {
    const edges = [edge("e1", true), edge("e2"), edge("e3", true), edge("e4")];
    expect(paintOrder(edges, null, "card").map((e) => e.id)).toEqual(["e2", "e4", "e1", "e3"]);
  });

  it("keeps the order when nothing is hovered", () => {
    const edges = [edge("e1", true), edge("e2")];
    expect(paintOrder(edges, null, null)).toBe(edges);
  });
});

/* ------------------------------------------------------------------ */
/*  ArchiMate notation                                                 */
/* ------------------------------------------------------------------ */

describe("card text band", () => {
  it("hangs the text 23px down: a 22px logo tucked 4px in, less 3px of leading", () => {
    expect(LOGO_SIZE).toBe(22);
    expect(LOGO_INSET).toBe(4);
    expect(TEXT_TOP_WITH_LOGO).toBe(23);
  });
});

describe("archimateOutline", () => {
  it("draws a card with no state as the stencil does: 1px ink, the stencil's own dash", () => {
    expect(archimateOutline(null, true, false)).toEqual({
      stroke: "#000000",
      strokeWidth: 1,
      dash: null,
    });
    // Present or not makes no difference without a change colour.
    expect(archimateOutline(null, false, false)).toEqual({
      stroke: "#000000",
      strokeWidth: 1,
      dash: null,
    });
  });

  it("draws an arriving card solid in its change colour at 2px", () => {
    expect(archimateOutline("#7c4dff", true, false)).toEqual({
      stroke: "#7c4dff",
      strokeWidth: 2,
      dash: "none",
    });
  });

  it("draws a planned or retired card (not present) in the long state dash", () => {
    expect(archimateOutline("#7c4dff", false, false)).toEqual({
      stroke: "#7c4dff",
      strokeWidth: 2,
      dash: "8 4",
    });
    expect(archimateOutline("#f44336", false, false)).toEqual({
      stroke: "#f44336",
      strokeWidth: 2,
      dash: "8 4",
    });
  });

  it("draws a proposed card in ink with the state dash, unless a change colour wins", () => {
    expect(archimateOutline(null, true, true)).toEqual({
      stroke: "#000000",
      strokeWidth: 2,
      dash: "8 4",
    });
    expect(archimateOutline("#7c4dff", true, true)).toEqual({
      stroke: "#7c4dff",
      strokeWidth: 2,
      dash: "none",
    });
  });

  it("uses a state dash nobody can confuse with Grouping's own 3 3", () => {
    expect(ARCHIMATE_STATE_DASH).toBe("8 4");
    expect(ARCHIMATE_SOLID_DASH).toBe("none");
  });
});

describe("archimatePaint", () => {
  it("paints each role from the tokens", () => {
    expect(archimatePaint("layer", "application-component")).toBe("#B0D0D9");
    expect(archimatePaint("layer", "business-actor")).toBe("#EDD779");
    expect(archimatePaint("layer", "capability")).toBe("#EFBD5D");
    expect(archimatePaint("ink", "application-component")).toBe("#000000");
    expect(archimatePaint("none", "application-component")).toBe("none");
  });

  it("reads the layer role as paper on an element drawn without a fill", () => {
    expect(archimatePaint("layer", "grouping")).toBe("#ffffff");
    expect(archimatePaint("ink", "grouping")).toBe("#000000");
    expect(archimatePaint("none", "grouping")).toBe("none");
  });

  it("backs a no-fill element's outline with opaque paper, every other one with its role", () => {
    expect(archimateOutlineFill("none", "grouping")).toBe("#ffffff");
    expect(archimateOutlineFill("layer", "grouping")).toBe("#ffffff");
    expect(archimateOutlineFill("layer", "node")).toBe("#BCD9AE");
    expect(archimateOutlineFill("none", "node")).toBe("none");
  });
});

describe("crispOffset", () => {
  it("moves odd widths half a pixel and leaves even ones on the grid", () => {
    expect(crispOffset(1)).toBe(0.5);
    expect(crispOffset(3)).toBe(0.5);
    expect(crispOffset(2)).toBe(0);
    expect(crispOffset(0)).toBe(0);
    expect(crispOffset(1.2)).toBe(0.5);
    expect(crispOffset(1.6)).toBe(0);
  });
});

describe("ldvCardLook", () => {
  const base = {
    archimateElement: null,
    color: "#0f7eb5",
    accent: "#123456",
    isDark: false,
    changeColor: null,
    present: true,
    proposed: false,
    hasLogo: false,
    hasDot: true,
  };

  it("hangs the text under the logo band and dashes a stencil by state, in a freshly loaded module", async () => {
    // Loaded inside the test, so the module's own text offset and dashes are the
    // ones evaluated here, not copies imported before the test ran.
    vi.resetModules();
    const fresh = await import("./ldvViewModel");
    expect(fresh.ldvCardLook({ ...base, hasLogo: true }).textTop).toBe(23);
    expect(fresh.ldvCardLook({ ...base, hasLogo: false }).textTop).toBe(0);
    const stencil = { ...base, archimateElement: "application-component" as const };
    expect(fresh.ldvCardLook(stencil).textTop).toBe(23);
    const dash = (changeColor: string | null, present: boolean, proposed: boolean) =>
      fresh.ldvCardLook({ ...stencil, changeColor, present, proposed }).stencil?.outline.dash;
    expect(dash("#7c4dff", true, false)).toBe("none");
    expect(dash("#7c4dff", false, false)).toBe("8 4");
    expect(dash(null, true, true)).toBe("8 4");
    expect(dash(null, true, false)).toBeNull();
  });

  it("draws a plain house card exactly as before", () => {
    expect(ldvCardLook(base)).toEqual({
      stencil: null,
      border: "1.5px solid #123456",
      background: "background.paper",
      backgroundImage: "linear-gradient(rgba(15, 126, 181, 0.12), rgba(15, 126, 181, 0.12))",
      justifyContent: "center",
      textTop: 0,
      nameColor: undefined,
      typeCaptionColor: "#123456",
      lineLabelColor: "#123456",
      lineValueColor: "text.secondary",
      markColor: "#123456",
      handleColor: "#0f7eb5",
      dot: { top: 6, right: 6 },
      dotPhysical: false,
      dotRing: "light",
      showLogo: false,
      typeIcon: { left: 6 },
    });
  });

  it("hangs a house card's text below its logo and moves the type icon beside the dot", () => {
    const look = ldvCardLook({ ...base, hasLogo: true });
    expect(look.justifyContent).toBe("flex-start");
    expect(look.textTop).toBe(23);
    expect(look.showLogo).toBe(true);
    expect(look.typeIcon).toEqual({ right: 21 });
    expect(ldvCardLook({ ...base, hasLogo: true, hasDot: false }).typeIcon).toEqual({ right: 6 });
  });

  it("keeps the house card's dark-theme tint, ring and the state border", () => {
    const look = ldvCardLook({
      ...base,
      isDark: true,
      changeColor: "#f44336",
      present: false,
    });
    expect(look.border).toBe("2px dashed #f44336");
    expect(look.backgroundImage).toBe(
      "linear-gradient(rgba(15, 126, 181, 0.22), rgba(15, 126, 181, 0.22))",
    );
    expect(look.dotRing).toBe("dark");
    expect(ldvCardLook({ ...base, proposed: true }).backgroundImage).toBe(
      "linear-gradient(rgba(15, 126, 181, 0.06), rgba(15, 126, 181, 0.06))",
    );
  });

  it("draws a mapped card as its stencil, the same in both themes", () => {
    const expected = {
      stencil: {
        element: "application-component",
        outline: { stroke: "#000000", strokeWidth: 1, dash: null },
      },
      border: "none",
      background: "transparent",
      backgroundImage: "none",
      justifyContent: "flex-start",
      textTop: 23,
      nameColor: "#333333",
      typeCaptionColor: "#333333",
      lineLabelColor: "#333333",
      lineValueColor: "#333333",
      markColor: "#000000",
      handleColor: null,
      dot: { top: 6, left: 6 },
      dotPhysical: true,
      dotRing: "light",
      showLogo: false,
      typeIcon: null,
    };
    const stencil = { ...base, archimateElement: "application-component" as const };
    expect(ldvCardLook(stencil)).toEqual(expected);
    expect(ldvCardLook({ ...stencil, isDark: true })).toEqual(expected);
    // A logo the card has is still not drawn on a stencil.
    expect(ldvCardLook({ ...stencil, hasLogo: true })).toEqual(expected);
  });

  it("recolours a stencil's outline and chevrons with the card's state, and draws no handle dots", () => {
    const look = ldvCardLook({
      ...base,
      archimateElement: "grouping",
      changeColor: "#7c4dff",
      present: false,
    });
    expect(look.stencil).toEqual({
      element: "grouping",
      outline: { stroke: "#7c4dff", strokeWidth: 2, dash: "8 4" },
    });
    expect(look.border).toBe("none");
    expect(look.markColor).toBe("#7c4dff");
    expect(look.handleColor).toBeNull();
  });
});

describe("cardLooks / flippedCardLooks", () => {
  const nodes = [
    { id: "lane", type: "ldvGroup", data: { archimateElement: "capability" } },
    { id: "a", type: "ldvNode", data: { archimateElement: "capability" } },
    { id: "b", type: "ldvNode", data: { archimateElement: null } },
    { id: "c", type: "ldvNode", data: {} },
    { id: "d", type: "ldvNode", data: { archimateElement: "application-component" } },
    { id: "box", type: "ldvCluster", data: {} },
  ];
  const looks = (entries: [string, boolean][]) => new Map(entries);

  it("reads every card's look, stencil or house, and no lane or box", () => {
    expect([...cardLooks(nodes)]).toEqual([
      ["a", true],
      ["b", false],
      ["c", false],
      ["d", true],
    ]);
    expect(cardLooks([]).size).toBe(0);
  });

  it("calls only a card with an element a stencil", () => {
    expect(nodes.map(isStencilCard)).toEqual([false, true, false, false, true, false]);
    expect(isStencilCard(undefined)).toBe(false);
  });

  it("flips nothing on the first render", () => {
    expect(flippedCardLooks(null, cardLooks(nodes))).toEqual([]);
  });

  it("names the cards whose look flipped, both ways, in the new order", () => {
    const before = looks([["a", false], ["b", true], ["c", false], ["d", false]]);
    expect(flippedCardLooks(before, cardLooks(nodes))).toEqual(["a", "b", "d"]);
  });

  it("flips nothing for a card that arrives, leaves or keeps its look", () => {
    // Navigating, expanding or filtering in one notation: cards come and go,
    // none changes its look, so none needs re-measuring.
    const before = looks([["a", true], ["x", true], ["b", false]]);
    const after = looks([["a", true], ["b", false], ["y", true], ["z", false]]);
    expect(flippedCardLooks(before, after)).toEqual([]);
    expect(flippedCardLooks(after, after)).toEqual([]);
  });
});
