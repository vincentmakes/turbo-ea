import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import i18n from "@/i18n";
import { mockApi } from "@/test/apiMock";
import { invalidateCardTypeCategories } from "@/hooks/useCardTypeCategories";
import { makeCardType, makeRelationType } from "@/test/fixtures/metamodel";
import type { CardTypeCategory, RelationType } from "@/types";
import MetamodelGraph from "./MetamodelGraph";
import { LABEL_H, LAYER_LABEL_W, NODE_H, PAD_Y } from "./constants";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));

const cat = (over: Partial<CardTypeCategory> & { key: string }): CardTypeCategory => ({
  id: over.key,
  label: over.key,
  color: "#999999",
  sort_order: 0,
  built_in: false,
  translations: {},
  ...over,
});

const TYPES = [
  makeCardType({ key: "Application", label: "Application", category: "Application & Data" }),
  makeCardType({ key: "Firewall", label: "Firewall", category: "Security" }),
  makeCardType({ key: "Objective", label: "Objective", category: "Strategy & Transformation" }),
  makeCardType({ key: "Loose", label: "Loose", category: null }),
  makeCardType({ key: "Ghost", label: "Ghost", category: "Security", is_hidden: true }),
];

/** The layer labels, top to bottom. */
function layerLabels(): string[] {
  return Array.from(document.querySelectorAll('svg > g > text[x="16"]')).map((n) => n.textContent ?? "");
}

beforeEach(() => {
  mockApi.reset();
});

afterEach(() => {
  invalidateCardTypeCategories([]);
});

describe("MetamodelGraph layers", () => {
  it("gives a custom category its own layer, in registry order", () => {
    invalidateCardTypeCategories([
      cat({ key: "Strategy & Transformation", sort_order: 0, built_in: true }),
      cat({ key: "Security", label: "Security Layer", sort_order: 1 }),
      cat({ key: "Application & Data", sort_order: 2, built_in: true }),
    ]);
    render(<MetamodelGraph types={TYPES} relationTypes={[]} onNodeClick={() => {}} />);
    expect(layerLabels()).toEqual([
      "Strategy & Transformation",
      "Security Layer",
      "Application & Data",
      "Uncategorized",
    ]);
    // Hidden types are not drawn.
    expect(screen.queryByText("Ghost")).not.toBeInTheDocument();
  });

  it("translates the layer names", async () => {
    invalidateCardTypeCategories([
      cat({
        key: "Application & Data",
        sort_order: 0,
        built_in: true,
        translations: { fr: "Application et données" },
      }),
    ]);
    await act(async () => {
      await i18n.changeLanguage("fr");
    });
    try {
      render(
        <MetamodelGraph types={TYPES.slice(0, 1)} relationTypes={[]} onNodeClick={() => {}} />,
      );
      expect(layerLabels()).toEqual(["Application et données"]);
    } finally {
      await act(async () => {
        await i18n.changeLanguage("en");
      });
    }
  });

  it("falls back to the built-in order without a registry, keeping unknown layers", () => {
    invalidateCardTypeCategories([]);
    render(<MetamodelGraph types={TYPES} relationTypes={[]} onNodeClick={() => {}} />);
    expect(layerLabels()).toEqual([
      "Strategy & Transformation",
      "Application & Data",
      "Security",
      "Uncategorized",
    ]);
  });

  it("says so when there is nothing to draw", () => {
    render(<MetamodelGraph types={[]} relationTypes={[]} onNodeClick={() => {}} />);
    expect(screen.getByText(i18n.t("admin:metamodel.graph.noTypes"))).toBeInTheDocument();
  });
});

describe("relation lines", () => {
  // Three layers: "Top" holds A-D, "Middle" M-P, "Bottom" W-Z.
  const LAYERED_TYPES = [
    ...["A", "B", "C", "D"].map((key) => makeCardType({ key, category: "Top" })),
    ...["M", "N", "O", "P"].map((key) => makeCardType({ key, category: "Middle" })),
    ...["W", "X", "Y", "Z"].map((key) => makeCardType({ key, category: "Bottom" })),
    makeCardType({ key: "Hidden", category: "Top", is_hidden: true }),
  ];

  /** One relation type per "source-target" pair. */
  const relations = (...pairs: string[]): RelationType[] =>
    pairs.map((pair, i) => {
      const [source_type_key, target_type_key] = pair.split("-");
      return makeRelationType({ key: `rel${i}`, label: `verb${i}`, source_type_key, target_type_key });
    });

  function renderGraph(relationTypes: RelationType[]) {
    invalidateCardTypeCategories(["Top", "Middle", "Bottom"].map((key, i) => cat({ key, sort_order: i })));
    render(
      <MetamodelGraph types={LAYERED_TYPES} relationTypes={relationTypes} onNodeClick={() => {}} />,
    );
  }

  const num = (el: Element, name: string) => Number(el.getAttribute(name));
  const svg = () => document.querySelector("svg")!;
  const nodeRect = (key: string) => screen.getByText(key).parentElement!.querySelector("rect")!;
  const nodeY = (key: string) => num(nodeRect(key), "y");
  const labelRects = () => Array.from(document.querySelectorAll(".mm-edge-label rect"));

  /** The points of each drawn line, in relation order. */
  const lines = () =>
    Array.from(document.querySelectorAll(".mm-edge > path[marker-end]")).map((p) =>
      Array.from(p.getAttribute("d")!.matchAll(/(-?[\d.]+) (-?[\d.]+)/g), (m) => ({
        x: Number(m[1]),
        y: Number(m[2]),
      })),
    );

  /** Everything drawn for the relations: line points and label corners. */
  const extent = () => [
    ...lines().flat(),
    ...labelRects().flatMap((r) => [
      { x: num(r, "x"), y: num(r, "y") },
      { x: num(r, "x") + num(r, "width"), y: num(r, "y") + num(r, "height") },
    ]),
  ];

  function expectInsideDrawing() {
    const points = extent();
    expect(Math.min(...points.map((p) => p.y))).toBeGreaterThanOrEqual(0);
    expect(Math.min(...points.map((p) => p.x))).toBeGreaterThanOrEqual(LAYER_LABEL_W);
    expect(Math.max(...points.map((p) => p.x))).toBeLessThanOrEqual(num(svg(), "width"));
    // The drawing ends with the usual padding below the lowest layer, nothing under it.
    const bottom = nodeY("W") + NODE_H;
    expect(Math.max(...points.map((p) => p.y))).toBeLessThanOrEqual(bottom);
    expect(num(svg(), "height")).toBe(bottom + PAD_Y);
  }

  it("keeps every line and label of a crowded top layer inside the drawing (#1556)", () => {
    renderGraph(relations("A-B", "B-C", "C-D", "A-C", "B-D", "A-D", "A-B", "D-A", "A-A"));

    expect(lines()).toHaveLength(9);
    expect(labelRects()).toHaveLength(9);
    expectInsideDrawing();
    // The room is made above the top layer; the layers below keep their distance.
    expect(nodeY("A")).toBe(174);
    expect(nodeY("M") - nodeY("A")).toBe(196);
    const names = Array.from(document.querySelectorAll('svg > g > text[x="16"]'));
    expect(names.map((n) => num(n, "y"))).toEqual([207, 403, 599]);
    expect(names.map((n) => num(n.previousElementSibling!, "y"))).toEqual([158, 354, 550]);
  });

  it("keeps the lines of a crowded lower layer clear of the layer above", () => {
    renderGraph(
      relations("A-M", "M-O", "N-P", "M-P", "P-M", "M-N", "M-N", "M-M", "D-W", "Z-A", "B-P", "O-A"),
    );

    expect(lines()).toHaveLength(12);
    expectInsideDrawing();
    const arcs = lines().slice(1, 8).flat();
    expect(Math.min(...arcs.map((p) => p.y))).toBeGreaterThan(nodeY("A") + NODE_H);
    const labels = labelRects().map((r) => num(r, "y"));
    expect(Math.min(...labels)).toBeGreaterThan(nodeY("A") + NODE_H);
  });

  it("draws nothing and reserves no room for lineage and hidden types", () => {
    renderGraph([
      // Lineage relations, one per type.
      ...["A", "B", "C", "D"].map((key) =>
        makeRelationType({ key: `rel${key}Successor`, source_type_key: key, target_type_key: key }),
      ),
      // Relations with a type that is not on the graph.
      ...relations("A-Hidden", "Hidden-A", "Hidden-Hidden"),
    ]);

    expect(document.querySelectorAll(".mm-edge")).toHaveLength(0);
    expect(["A", "M", "W"].map(nodeY)).toEqual([80, 276, 472]);
    expect([num(svg(), "width"), num(svg(), "height")]).toEqual([1124, 608]);
  });

  it("draws one line per relation type of the same pair", () => {
    renderGraph(relations("A-M", "A-M", "A-B", "A-B"));

    expect(lines()).toHaveLength(4);
    const starts = lines().map((l) => `${l[0].x},${l[0].y}`);
    expect(new Set(starts).size).toBe(4);
    expect(["verb0", "verb1", "verb2", "verb3"].every((v) => screen.getByText(v))).toBe(true);
  });

  it("ends every line, and so its arrowhead, at the relation's target", () => {
    renderGraph(relations("B-N", "O-C", "D-D"));

    const [down, up, self] = lines();
    expect([down[0].y, down[down.length - 1].y]).toEqual([nodeY("B") + NODE_H, nodeY("N")]);
    expect([up[0].y, up[up.length - 1].y]).toEqual([nodeY("O"), nodeY("C") + NODE_H]);
    // A self-relation leaves the top of its node and comes back to it.
    const middle = num(nodeRect("D"), "x") + num(nodeRect("D"), "width") / 2;
    expect([self[0], self[self.length - 1]]).toEqual([
      { x: middle - 16, y: nodeY("D") },
      { x: middle + 16, y: nodeY("D") },
    ]);
    const label = labelRects()[2];
    expect([num(label, "x") + num(label, "width") / 2, num(label, "y") + LABEL_H / 2]).toEqual([
      middle,
      nodeY("D") - 28,
    ]);
  });

  it("highlights the lines of the hovered type only", () => {
    renderGraph(relations("B-N", "O-B", "C-D"));
    const highlighted = () =>
      Array.from(document.querySelectorAll(".mm-edge")).map((g) =>
        g.classList.contains("mm-edge-hl"),
      );

    fireEvent.mouseEnter(screen.getByText("B").parentElement!);
    expect(highlighted()).toEqual([true, true, false]);
    fireEvent.mouseLeave(screen.getByText("B").parentElement!);
    expect(highlighted()).toEqual([false, false, false]);
  });
});
