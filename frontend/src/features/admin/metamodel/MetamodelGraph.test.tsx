import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import i18n from "@/i18n";
import { mockApi } from "@/test/apiMock";
import { invalidateCardTypeCategories } from "@/hooks/useCardTypeCategories";
import { makeCardType, makeRelationType } from "@/test/fixtures/metamodel";
import type { CardTypeCategory, RelationType } from "@/types";
import MetamodelGraph from "./MetamodelGraph";
import { NODE_H } from "./constants";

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

describe("same-layer relations", () => {
  // Two layers: "Top" holds A-D, "Bottom" holds W-Z.
  const LAYERED_TYPES = [
    ...["A", "B", "C", "D"].map((key) => makeCardType({ key, category: "Top" })),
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
    invalidateCardTypeCategories([
      cat({ key: "Top", sort_order: 0 }),
      cat({ key: "Bottom", sort_order: 1 }),
    ]);
    render(
      <MetamodelGraph types={LAYERED_TYPES} relationTypes={relationTypes} onNodeClick={() => {}} />,
    );
  }

  const yOf = (el: Element) => Number(el.getAttribute("y"));
  const svgHeight = () => Number(document.querySelector("svg")!.getAttribute("height"));

  /** The Y of a type's node box. */
  const nodeY = (key: string) => yOf(screen.getByText(key).parentElement!.querySelector("rect")!);

  /** The Y of each layer's name and of its background, top to bottom. */
  const layerNameYs = () =>
    Array.from(document.querySelectorAll('svg > g > text[x="16"]')).map(yOf);
  const layerBackgroundYs = () =>
    Array.from(document.querySelectorAll('svg > g > text[x="16"]')).map((n) =>
      yOf(n.previousElementSibling!),
    );

  const labelYs = () => Array.from(document.querySelectorAll(".mm-edge-label rect")).map(yOf);

  /** The highest Y each drawn edge reaches, in relation order. */
  const edgeTopYs = () =>
    Array.from(document.querySelectorAll(".mm-edge > path[marker-end]")).map((p) =>
      Math.min(
        ...Array.from(p.getAttribute("d")!.matchAll(/-?[\d.]+,(-?[\d.]+)/g), (m) => Number(m[1])),
      ),
    );

  it("keeps every arc and label of a crowded top layer inside the drawing (#1556)", () => {
    renderGraph(relations("A-B", "B-C", "C-D", "A-C", "B-D", "A-A"));

    expect(edgeTopYs()).toHaveLength(6);
    expect(Math.min(...edgeTopYs())).toBeGreaterThanOrEqual(0);
    expect(labelYs()).toHaveLength(6);
    expect(Math.min(...labelYs())).toBeGreaterThanOrEqual(0);

    // The layers move down; the room is not left empty at the bottom.
    expect(edgeTopYs()).toEqual([130, 112, 94, 76, 58, 40]);
    expect(nodeY("A")).toBe(162);
    expect(nodeY("W")).toBe(358);
    expect(layerNameYs()).toEqual([195, 391]);
    expect(layerBackgroundYs()).toEqual([146, 342]);
    expect(svgHeight()).toBe(494);
  });

  it("keeps the arcs of a crowded lower layer clear of the layer above", () => {
    // The cross-layer relation comes first, so its label sits exactly on its track.
    renderGraph(relations("A-W", "W-X", "X-Y", "Y-Z", "W-Y", "X-Z", "W-Z", "W-W", "Z-Z"));

    expect(nodeY("A")).toBe(80);
    expect(nodeY("W")).toBe(334);
    const highestArc = Math.min(...edgeTopYs().slice(1));
    expect(highestArc).toBe(176);
    expect(highestArc).toBeGreaterThan(nodeY("A") + NODE_H);
    expect(Math.min(...labelYs())).toBeGreaterThan(nodeY("A") + NODE_H);
    // The cross-layer track runs through the middle of the widened gap: (152 + 318) / 2.
    expect(labelYs()[0]).toBe(225);
    expect(svgHeight()).toBe(470);
  });

  it("reserves no room for relations it does not draw", () => {
    renderGraph([
      // Lineage relations, one per type.
      ...["A", "B", "C", "D"].map((key) =>
        makeRelationType({ key: `rel${key}Successor`, source_type_key: key, target_type_key: key }),
      ),
      // Relations with a type that is not on the graph.
      ...relations("A-Hidden", "Hidden-A", "Hidden-Hidden"),
    ]);

    expect(document.querySelectorAll(".mm-edge")).toHaveLength(0);
    expect(nodeY("A")).toBe(80);
    expect(nodeY("W")).toBe(276);
    expect(svgHeight()).toBe(412);
  });

  it("keeps the default spacing without same-layer relations", () => {
    renderGraph(relations("A-W", "X-B"));

    expect(document.querySelectorAll(".mm-edge")).toHaveLength(2);
    expect(nodeY("A")).toBe(80);
    expect(nodeY("W")).toBe(276);
    expect(layerNameYs()).toEqual([113, 309]);
    expect(svgHeight()).toBe(412);
  });
});
