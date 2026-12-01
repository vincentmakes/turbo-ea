import { describe, it, expect } from "vitest";
import {
  arrayFacetBinding,
  modelsEqual,
  nonBlankFacetValue,
  pruneAction,
  type MirrorEntry,
} from "./facetColumnSync";
import type { CellMenuContext } from "./useCellContextMenu";

const MODEL = { filterType: "text", type: "equals", filter: "BROKEN" };
const entry = (over: Partial<MirrorEntry> = {}): MirrorEntry => ({
  facetValue: "BROKEN",
  model: { ...MODEL },
  ...over,
});

const ctx = (over: Partial<CellMenuContext<unknown>>): CellMenuContext<unknown> => ({
  colId: "status",
  data: {},
  displayValue: "Needs repair",
  filterValue: "Needs repair",
  rawValue: "BROKEN",
  filterKind: "text",
  ...over,
});

describe("nonBlankFacetValue", () => {
  it("is the raw cell value, never the label the filter reads", () => {
    expect(nonBlankFacetValue(ctx({}))).toBe("BROKEN");
  });

  it("turns a non-string raw value into its text", () => {
    expect(nonBlankFacetValue(ctx({ rawValue: false }))).toBe("false");
    expect(nonBlankFacetValue(ctx({ rawValue: 0 }))).toBe("0");
  });

  it("is null for a blank cell, whatever the filter text says", () => {
    expect(nonBlankFacetValue(ctx({ rawValue: null }))).toBeNull();
    expect(nonBlankFacetValue(ctx({ rawValue: undefined }))).toBeNull();
    expect(nonBlankFacetValue(ctx({ rawValue: "" }))).toBeNull();
  });
});

describe("arrayFacetBinding", () => {
  it("defaults the facet value to the raw cell value", () => {
    const binding = arrayFacetBinding<unknown>({ get: () => ["A"], set: () => {} });
    expect(binding.toFacetValue(ctx({}))).toBe("BROKEN");
    expect(binding.getValues()).toEqual(["A"]);
    expect(binding.columnFilter).toBeUndefined();
  });

  it("uses the page's own facet value and its column-filter choice", () => {
    const seen: string[][] = [];
    const binding = arrayFacetBinding<unknown>({
      get: () => [],
      set: (values) => seen.push(values),
      toFacetValue: () => "mine",
      columnFilter: false,
    });
    expect(binding.toFacetValue(ctx({}))).toBe("mine");
    expect(binding.columnFilter).toBe(false);
    binding.setValues(["x"], ctx({}));
    expect(seen).toEqual([["x"]]);
  });
});

describe("modelsEqual", () => {
  it("deep-compares plain filter models", () => {
    expect(modelsEqual(MODEL, { ...MODEL })).toBe(true);
    expect(modelsEqual(MODEL, { ...MODEL, filter: "DRAFT" })).toBe(false);
    expect(modelsEqual(MODEL, undefined)).toBe(false);
    expect(modelsEqual(null, null)).toBe(true);
    expect(
      modelsEqual(
        { filterType: "date", type: "equals", dateFrom: "2026-01-01 00:00:00", dateTo: null },
        { filterType: "date", type: "equals", dateFrom: "2026-01-01 00:00:00", dateTo: null },
      ),
    ).toBe(true);
    // Extra keys matter both ways.
    expect(modelsEqual(MODEL, { ...MODEL, extra: 1 })).toBe(false);
    expect(modelsEqual({ ...MODEL, extra: 1 }, MODEL)).toBe(false);
  });
});

describe("pruneAction", () => {
  it("keeps the mirror while the facet holds exactly the mirrored value", () => {
    expect(pruneAction(entry(), ["BROKEN"], { ...MODEL })).toBe("keep");
  });

  it("drops the column model when the facet gains extra values (panel edit wins)", () => {
    expect(pruneAction(entry(), ["BROKEN", "APPROVED"], { ...MODEL })).toBe("dropColumnModel");
  });

  it("drops the column model when the mirrored value is removed or the facet cleared", () => {
    expect(pruneAction(entry(), ["APPROVED"], { ...MODEL })).toBe("dropColumnModel");
    expect(pruneAction(entry(), [], { ...MODEL })).toBe("dropColumnModel");
  });

  it("unregisters without touching anything when the grid model diverged (popup-authored)", () => {
    expect(pruneAction(entry(), ["BROKEN"], { ...MODEL, filter: "DRAFT" })).toBe("unregister");
    expect(pruneAction(entry(), [], { ...MODEL, type: "contains" })).toBe("unregister");
  });

  it("unregisters when the grid model vanished (Clear filters / saved-view apply)", () => {
    expect(pruneAction(entry(), ["BROKEN"], undefined)).toBe("unregister");
  });

  it("never asks for a grid write on facet-only entries (model: null)", () => {
    expect(pruneAction(entry({ model: null }), ["BROKEN"], undefined)).toBe("keep");
    expect(pruneAction(entry({ model: null }), ["APPROVED"], undefined)).toBe("unregister");
    expect(pruneAction(entry({ model: null }), [], undefined)).toBe("unregister");
  });
});
