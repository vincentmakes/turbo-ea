import { describe, it, expect } from "vitest";
import type { ColDef } from "ag-grid-community";
import {
  applyWidths,
  defaultWidthIds,
  isOwnDefaultWidth,
  isStorableWidth,
  layoutWithExplicitWidths,
  sanitizeWidths,
  widthsFromLayout,
} from "./columnWidths";

describe("applyWidths", () => {
  const name: ColDef = { colId: "core_name", flex: 1, minWidth: 220 };
  const owner: ColDef = { colId: "owner", width: 120 };
  const fieldOnly: ColDef = { field: "cost", width: 90 };

  it("stamps a stored width and clears flex with null", () => {
    const [out] = applyWidths([owner], { owner: 333 });
    expect(out).toEqual({ colId: "owner", width: 333, flex: null });
    expect(out).not.toBe(owner);
  });

  it("stops a flex column flexing", () => {
    const [out] = applyWidths([name], { core_name: 400 });
    expect(out.width).toBe(400);
    expect(out.flex).toBeNull();
    expect(out.minWidth).toBe(220);
  });

  it("raises a stored width to the colDef's minWidth, and keeps one at it", () => {
    expect(applyWidths([name], { core_name: 100 })[0].width).toBe(220);
    expect(applyWidths([name], { core_name: 220 })[0].width).toBe(220);
    expect(applyWidths([name], { core_name: 221 })[0].width).toBe(221);
  });

  it("does not clamp a column without minWidth", () => {
    expect(applyWidths([owner], { owner: 10 })[0].width).toBe(10);
  });

  it("keys a field-only column by its field", () => {
    expect(applyWidths([fieldOnly], { cost: 150 })[0].width).toBe(150);
  });

  it("returns columns without a stored width as the same object", () => {
    const cols = [name, owner, { headerName: "no id" } as ColDef];
    const out = applyWidths(cols, { owner: 300 });
    expect(out[0]).toBe(name);
    expect(out[2]).toBe(cols[2]);
    expect(out[1].width).toBe(300);
  });

  it("leaves a column whose stored width is only its own default untouched", () => {
    const out = applyWidths([owner, name], { owner: 120, core_name: 400 });
    expect(out[0]).toBe(owner);
    expect(out[1].width).toBe(400);
  });

  it("never reads a width off the object prototype", () => {
    const out = applyWidths([{ colId: "constructor", width: 80 }], {});
    expect(out[0].width).toBe(80);
    expect(out[0].flex).toBeUndefined();
  });
});

describe("isOwnDefaultWidth", () => {
  it("is true for a non-flex column stored at its own colDef width", () => {
    expect(isOwnDefaultWidth({ colId: "a", width: 120 }, 120)).toBe(true);
    expect(isOwnDefaultWidth({ colId: "a", width: 120, flex: null }, 120)).toBe(true);
    expect(isOwnDefaultWidth({ colId: "a", width: 120, flex: 0 }, 120)).toBe(true);
  });

  it("is false for any other width", () => {
    expect(isOwnDefaultWidth({ colId: "a", width: 120 }, 121)).toBe(false);
    expect(isOwnDefaultWidth({ colId: "a", width: 120 }, 119)).toBe(false);
  });

  it("is false for a column with no width of its own", () => {
    expect(isOwnDefaultWidth({ colId: "a" }, 200)).toBe(false);
    expect(isOwnDefaultWidth({ colId: "a", minWidth: 200 }, 200)).toBe(false);
  });

  it("compares with the width the grid renders: the colDef width clamped to min / max", () => {
    // A legacy snapshot holds the clamped number AG Grid rendered.
    expect(isOwnDefaultWidth({ colId: "a", width: 100, minWidth: 140 }, 140)).toBe(true);
    expect(isOwnDefaultWidth({ colId: "a", width: 300, maxWidth: 240 }, 240)).toBe(true);
    // The unclamped number renders clamped too, so it is the default as well.
    expect(isOwnDefaultWidth({ colId: "a", width: 100, minWidth: 140 }, 100)).toBe(true);
    // Inside the bounds nothing is clamped; any other number is custom.
    expect(isOwnDefaultWidth({ colId: "a", width: 160, minWidth: 140, maxWidth: 240 }, 140)).toBe(false);
    expect(isOwnDefaultWidth({ colId: "a", width: 160, minWidth: 140, maxWidth: 240 }, 240)).toBe(false);
    expect(isOwnDefaultWidth({ colId: "a", width: 100, minWidth: 140 }, 141)).toBe(false);
    expect(isOwnDefaultWidth({ colId: "a", width: 300, maxWidth: 240 }, 239)).toBe(false);
  });

  it("prunes a clamped legacy width and leaves ids the grid does not know in the map", () => {
    const cols = [{ colId: "a", width: 100, minWidth: 140 }, { colId: "b", width: 120 }];
    const widths = { a: 140, b: 180, "ext.gone": 220 };
    expect(defaultWidthIds(cols, widths)).toEqual(["a"]);
    expect(applyWidths(cols, widths)[0]).toBe(cols[0]);
  });

  it("is false for a flex column, whatever its width", () => {
    expect(isOwnDefaultWidth({ colId: "a", width: 200, flex: 1 }, 200)).toBe(false);
    expect(isOwnDefaultWidth({ colId: "a", width: 200, flex: 0.5 }, 200)).toBe(false);
  });
});

describe("defaultWidthIds", () => {
  it("names only present columns stored at their own default", () => {
    const cols = [
      { colId: "a", width: 120 },
      { colId: "b", width: 90 },
      { colId: "c", width: 200, flex: 1 },
      { field: "d", width: 70 },
      { colId: "e", width: 50 },
      // No width of its own and nothing stored: not a default to prune.
      { colId: "f" },
    ];
    expect(
      defaultWidthIds(cols, { a: 120, b: 150, c: 200, d: 70, offscreen: 300 }),
    ).toEqual(["a", "d"]);
  });

  it("never names a column without an id, whatever the map holds", () => {
    expect(defaultWidthIds([{ width: 70 }], { "": 70 })).toEqual([]);
  });

  it("is empty with nothing stored", () => {
    expect(defaultWidthIds([{ colId: "a", width: 120 }], {})).toEqual([]);
  });
});

describe("isStorableWidth", () => {
  it.each([
    [120, true],
    [0.5, true],
    [0, false],
    [-5, false],
    [Number.NaN, false],
    [Number.POSITIVE_INFINITY, false],
    ["120", false],
    [null, false],
    [undefined, false],
  ])("%s → %s", (value, expected) => {
    expect(isStorableWidth(value)).toBe(expected);
  });
});

describe("sanitizeWidths", () => {
  it("keeps valid entries and drops the rest", () => {
    expect(
      sanitizeWidths({
        owner: 300,
        bad: "300",
        neg: -1,
        "ag-Grid-SelectionColumn": 50,
        "": 40,
      }),
    ).toEqual({ owner: 300 });
  });

  it("is undefined for anything that is not a plain object", () => {
    expect(sanitizeWidths(undefined)).toBeUndefined();
    expect(sanitizeWidths(null)).toBeUndefined();
    expect(sanitizeWidths([1, 2])).toBeUndefined();
    expect(sanitizeWidths("x")).toBeUndefined();
  });

  it("is an empty map for an empty object", () => {
    expect(sanitizeWidths({})).toEqual({});
  });
});

describe("widthsFromLayout", () => {
  it("takes items with a width and no positive flex", () => {
    expect(
      widthsFromLayout([
        { colId: "owner", width: 150 },
        { colId: "cost", width: 90, flex: null },
        { colId: "zero_flex", width: 70, flex: 0 },
        { colId: "core_name", width: 600, flex: 1 },
        { colId: "no_width" },
        { colId: "bad", width: Number.NaN },
        { colId: "ag-Grid-SelectionColumn", width: 50 },
      ]),
    ).toEqual({ owner: 150, cost: 90, zero_flex: 70 });
  });

  it("is empty for no layout", () => {
    expect(widthsFromLayout(undefined)).toEqual({});
    expect(widthsFromLayout(null)).toEqual({});
  });
});

describe("layoutWithExplicitWidths", () => {
  it("keeps only the widths the user set, and their values", () => {
    expect(
      layoutWithExplicitWidths(
        [
          { colId: "core_name", width: 600, flex: 1, sort: "asc" },
          { colId: "owner", width: 120 },
          { colId: "cost", width: 90, pinned: "left" },
        ],
        { core_name: 400, cost: 95 },
      ),
    ).toEqual([
      { colId: "core_name", width: 400, sort: "asc" },
      { colId: "owner" },
      { colId: "cost", width: 95, pinned: "left" },
    ]);
  });

  it("keeps a flex on a column with no explicit width", () => {
    expect(layoutWithExplicitWidths([{ colId: "core_name", width: 600, flex: 1 }], {})).toEqual([
      { colId: "core_name", flex: 1 },
    ]);
  });

  it("passes no layout through", () => {
    expect(layoutWithExplicitWidths(undefined, { a: 1 })).toBeUndefined();
  });
});
