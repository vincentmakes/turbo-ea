import { describe, it, expect, vi } from "vitest";
import type { ColDef } from "ag-grid-community";
import {
  columnDisplayText,
  compareSortKeys,
  displayColumns,
  isBlankValue,
  rawColumnValue,
  usesTextFilter,
} from "./displayColumns";

interface Row {
  owner?: string | null;
  kind?: string;
  tags?: string[];
  score?: number | null;
  when?: string;
  nested?: { key?: string };
}

const NAMES: Record<string, string> = { u1: "Zoe Adams", u2: "adam Brown", u3: "Adam brown" };
const nameOf = (p: { value?: unknown }) => NAMES[String(p.value)] ?? String(p.value);

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests call the installed callbacks the way AG Grid and the page tests do
type Loose = any;
const one = (col: ColDef<Row>, options?: Parameters<typeof displayColumns>[1]): Loose =>
  displayColumns([col], options)[0];

describe("isBlankValue", () => {
  it("counts null, undefined, the empty string and the empty array", () => {
    expect([null, undefined, "", []].map(isBlankValue)).toEqual([true, true, true, true]);
  });

  it("does not count zero, false, a space-free word or a filled array", () => {
    expect([0, false, "x", ["a"]].map(isBlankValue)).toEqual([false, false, false, false]);
  });
});

describe("usesTextFilter", () => {
  it("is true for no filter setting, a boolean and the text filter", () => {
    const filters: ColDef["filter"][] = [undefined, null, true, false, "agTextColumnFilter"];
    expect(filters.map((filter) => usesTextFilter({ filter }))).toEqual([true, true, true, true, true]);
  });

  it("is false for a typed filter and for a filter component", () => {
    const filters: ColDef["filter"][] = ["agNumberColumnFilter", "agDateColumnFilter", () => null];
    expect(filters.map((filter) => usesTextFilter({ filter }))).toEqual([false, false, false]);
  });
});

describe("rawColumnValue", () => {
  it("prefers the value getter over the field", () => {
    const col: ColDef<Row> = { field: "kind", valueGetter: (p) => `got:${p.data?.owner}` };
    expect(rawColumnValue(col, { data: { owner: "u1", kind: "k" } })).toBe("got:u1");
  });

  it("reads a plain and a dotted field, and tolerates a missing branch", () => {
    expect(rawColumnValue({ field: "kind" }, { data: { kind: "k" } })).toBe("k");
    expect(rawColumnValue({ field: "nested.key" }, { data: { nested: { key: "deep" } } })).toBe("deep");
    expect(rawColumnValue({ field: "nested.key" }, { data: {} })).toBeUndefined();
    expect(rawColumnValue({ field: "nested.key" }, { data: undefined })).toBeUndefined();
  });

  it("stops at a null in the middle of a dotted field", () => {
    expect(rawColumnValue({ field: "nested.key" }, { data: { nested: null } })).toBeUndefined();
    expect(rawColumnValue({ field: "a.b.c" }, { data: { a: { b: null } } })).toBeUndefined();
  });

  it("is undefined for a column with neither", () => {
    expect(rawColumnValue({ colId: "actions" }, { data: { kind: "k" } })).toBeUndefined();
  });
});

describe("columnDisplayText", () => {
  it("is the formatter's text for the row", () => {
    expect(columnDisplayText({ field: "owner", valueFormatter: nameOf }, { data: { owner: "u1" } })).toBe(
      "Zoe Adams",
    );
  });

  it("is the raw value as text when the column has no formatter", () => {
    expect(columnDisplayText({ field: "score" }, { data: { score: 4.5 } })).toBe("4.5");
  });

  it("is empty for a blank cell, without asking the formatter", () => {
    const valueFormatter = vi.fn(() => "never");
    expect(columnDisplayText({ field: "owner", valueFormatter }, { data: { owner: null } })).toBe("");
    expect(valueFormatter).not.toHaveBeenCalled();
  });

  it("falls back to the raw text when the formatter returns nothing", () => {
    const col: ColDef<Row> = { field: "kind", valueFormatter: () => undefined as unknown as string };
    expect(columnDisplayText(col, { data: { kind: "raw" } })).toBe("raw");
    const nullish: ColDef<Row> = { field: "kind", valueFormatter: () => null as unknown as string };
    expect(columnDisplayText(nullish, { data: { kind: "raw" } })).toBe("raw");
  });

  it("hands the formatter the row, the node and the column def", () => {
    const valueFormatter = vi.fn(() => "x");
    const col: ColDef<Row> = { field: "kind", valueFormatter };
    const node = { id: "n" };
    columnDisplayText(col, { data: { kind: "k" }, node, api: "api", context: "ctx", column: "col" });
    expect(valueFormatter).toHaveBeenCalledWith({
      value: "k",
      data: { kind: "k" },
      node,
      colDef: col,
      column: "col",
      api: "api",
      context: "ctx",
    });
    const other = { colId: "merged" };
    columnDisplayText(col, { data: { kind: "k" }, colDef: other });
    expect(valueFormatter.mock.lastCall?.[0 as never]).toMatchObject({ colDef: other });
  });
});

describe("displayColumns", () => {
  it("returns a column without a formatter as it is", () => {
    const col: ColDef<Row> = { field: "kind" };
    expect(displayColumns([col])[0]).toBe(col);
  });

  it("leaves a column whose value getter is an expression string alone", () => {
    const col: ColDef<Row> = { valueGetter: "data.kind", valueFormatter: nameOf };
    expect(displayColumns([col])[0]).toBe(col);
  });

  it("maps every column, in order", () => {
    const cols: ColDef<Row>[] = [{ field: "kind" }, { field: "owner", valueFormatter: nameOf }];
    const out = displayColumns(cols);
    expect(out).toHaveLength(2);
    expect(out[0]).toBe(cols[0]);
    expect(out[1]).not.toBe(cols[1]);
    expect(out[1].field).toBe("owner");
  });

  describe("a text-filter column with a formatter", () => {
    const col: ColDef<Row> = { field: "owner", valueFormatter: nameOf };

    it("filters on the text shown, given only the row", () => {
      expect(one(col).filterValueGetter({ data: { owner: "u1" } })).toBe("Zoe Adams");
    });

    it("keeps a blank cell blank for the filter", () => {
      const getter = one(col).filterValueGetter;
      expect(getter({ data: { owner: null } })).toBeNull();
      expect(getter({ data: {} })).toBeUndefined();
      expect(getter({ data: { owner: "" } })).toBe("");
    });

    it("reads an empty list as an empty cell", () => {
      const tags: ColDef<Row> = { field: "tags", valueFormatter: (p) => (p.value as string[]).join(" + ") };
      expect(one(tags).filterValueGetter({ data: { tags: [] } })).toBe("");
      expect(one(tags).filterValueGetter({ data: { tags: ["a", "b"] } })).toBe("a + b");
    });

    it("switches data-type inference off, unless the column chose a type", () => {
      expect(one(col).cellDataType).toBe(false);
      expect(one({ ...col, cellDataType: "text" }).cellDataType).toBe("text");
    });

    it("installs no quick-filter text: the quick filter already reads the filter text", () => {
      expect(one(col).getQuickFilterText).toBeUndefined();
    });

    it("keeps a filter value getter the column declared, and its data type", () => {
      const own = () => "own";
      const mapped = one({ ...col, filterValueGetter: own });
      expect(mapped.filterValueGetter).toBe(own);
      expect(mapped.cellDataType).toBeUndefined();
    });

    it("keeps a comparator the column declared", () => {
      const own = () => 0;
      expect(one({ ...col, comparator: own }).comparator).toBe(own);
    });

    it("installs no comparator on a server-sorted grid, but still the filter text", () => {
      const mapped = one(col, { serverSorted: true });
      expect(mapped.comparator).toBeUndefined();
      expect(mapped.filterValueGetter({ data: { owner: "u2" } })).toBe("adam Brown");
    });
  });

  describe("the installed comparator", () => {
    const cmp = (col: ColDef<Row>, options?: Parameters<typeof displayColumns>[1]) =>
      one(col, options).comparator as (a: unknown, b: unknown, x?: unknown, y?: unknown) => number;
    // Built per call, inside each test: a comparator made while the file is
    // collected would build its collator before any test runs.
    const byName = (a: unknown, b: unknown) => cmp({ field: "owner", valueFormatter: nameOf })(a, b);

    it("orders by the text shown, not by the id", () => {
      // ids ascend u1 < u2, names descend Zoe > adam.
      expect(byName("u1", "u2")).toBeGreaterThan(0);
      expect(byName("u2", "u1")).toBeLessThan(0);
    });

    it("ignores letter case", () => {
      expect(byName("u2", "u3")).toBe(0);
    });

    it("puts a blank cell first, whichever side it is on", () => {
      expect(byName(null, "u1")).toBe(-1);
      expect(byName("u1", undefined)).toBe(1);
      expect(byName("", "u1")).toBe(-1);
      expect(byName([], "u1")).toBe(-1);
      expect(byName(null, "")).toBe(0);
    });

    it("puts a blank first even when the other label sorts before the blank's text", () => {
      // "adam Brown" sorts before "null" and "undefined", so a comparator that
      // formatted the blank and compared the text would put it second.
      expect(byName(null, "u2")).toBe(-1);
      expect(byName("u2", null)).toBe(1);
      expect(byName(undefined, "u2")).toBe(-1);
      expect(byName("u2", undefined)).toBe(1);
    });

    it("compares numbers as numbers, whatever their text looks like", () => {
      const pct = cmp({ field: "score", valueFormatter: (p) => `${p.value}%` });
      expect(pct(9.5, 10.25)).toBe(-1);
      expect(pct(10.25, 9.5)).toBe(1);
      expect(pct(0.5, 0.5)).toBe(0);
      // Text order would put "100%" before "20.5%".
      expect(pct(100, 20.5)).toBe(1);
      // Collated text ignores the sign: "-5%" would sort after "-3%".
      expect(pct(-5, -3)).toBe(-1);
      expect(pct(-3, -5)).toBe(1);
      // Text order would put "2.25%" after "2.5%" (25 > 5).
      expect(pct(2.25, 2.5)).toBe(-1);
    });

    it("compares numbers by value even when their labels order the other way", () => {
      const rank = cmp({ field: "score", valueFormatter: (p) => (p.value === 1 ? "Zeta" : "Alpha") });
      expect(rank(1, 2)).toBe(-1);
      expect(rank(2, 1)).toBe(1);
    });

    it("compares booleans and ISO dates by their raw value", () => {
      const yesNo = cmp({ field: "kind", valueFormatter: (p) => (p.value ? "Aye" : "Nay") });
      expect(yesNo(false, true)).toBe(-1);
      expect(yesNo(true, false)).toBe(1);
      const day = cmp({ field: "when", valueFormatter: (p) => String(p.value).slice(8, 10) });
      // Shown as "31" and "01": text order is the reverse of the dates'.
      expect(day("2026-01-31", "2026-02-01")).toBe(-1);
      expect(day("2026-02-01", "2026-01-31")).toBe(1);
      expect(day("2026-02-01", "2026-02-01")).toBe(0);
    });

    it("falls back to the text when the two raw values are of different kinds", () => {
      const mixed = cmp({ field: "kind", valueFormatter: (p) => (p.value === 5 ? "alpha" : "beta") });
      expect(mixed(5, "x")).toBeLessThan(0);
      expect(mixed("x", 5)).toBeGreaterThan(0);
    });

    it("uses the text when only one side is ordered", () => {
      // "x" is not ordered, 5 is; the labels say "x" (alpha) < 5 (beta), while
      // comparing the raw values would say "x" < 5 is false.
      const mixed = cmp({ field: "kind", valueFormatter: (p) => (p.value === 5 ? "beta" : "alpha") });
      expect(mixed("x", 5)).toBeLessThan(0);
      expect(mixed(5, "x")).toBeGreaterThan(0);
    });

    it("uses the text for two ordered values of different kinds", () => {
      // A number against an ISO date: raw `5 < "2026-01-01"` is false.
      const numDate = cmp({ field: "kind", valueFormatter: (p) => (p.value === 5 ? "alpha" : "beta") });
      expect(numDate(5, "2026-01-01")).toBeLessThan(0);
      expect(numDate("2026-01-01", 5)).toBeGreaterThan(0);
      // A boolean against a number: raw `true < 5` is true.
      const boolNum = cmp({ field: "kind", valueFormatter: (p) => (p.value === true ? "zeta" : "alpha") });
      expect(boolNum(true, 5)).toBeGreaterThan(0);
      expect(boolNum(5, true)).toBeLessThan(0);
    });

    it("only treats a string as a date when it starts like one", () => {
      const keyed = cmp({ field: "kind", valueFormatter: (p) => (p.value === "b-key" ? "Alpha" : "Beta") });
      // Raw order is a-key < b-key; the labels say Beta > Alpha.
      expect(keyed("a-key", "b-key")).toBeGreaterThan(0);
    });

    it.each([
      ["a date later in the string", "a 2026-01-01", "b 2026-01-01"],
      ["a one-digit year", "1-01-01", "2-01-01"],
      ["a year of letters", "abcd-01-01", "abce-01-01"],
      ["a one-digit month", "2026-1-15", "2026-2-01"],
      ["a month of letters", "2026-ab-01", "2026-ac-01"],
      ["a one-digit day", "2026-01-1", "2026-01-2"],
      ["a day of letters", "2026-01-ab", "2026-01-ac"],
    ])("compares %s by its label, not as a date", (_what, first, second) => {
      // The raw strings ascend first < second; their labels run the other way.
      const keyed = cmp({ field: "when", valueFormatter: (p) => (p.value === first ? "Zeta" : "Alpha") });
      expect(keyed(first, second)).toBeGreaterThan(0);
      expect(keyed(second, first)).toBeLessThan(0);
    });

    it("gives the formatter each row's own data", () => {
      const perRow = cmp({
        field: "kind",
        valueFormatter: (p) => `${(p.data as Row | undefined)?.owner ?? "?"}-${p.value}`,
      });
      const a = { data: { owner: "b" } };
      const b = { data: { owner: "a" } };
      expect(perRow("same", "same", a, b)).toBeGreaterThan(0);
      expect(perRow("same", "same", b, a)).toBeLessThan(0);
      expect(perRow("same", "same")).toBe(0);
    });

    it("sorts digits inside text numerically", () => {
      const plain = cmp({ field: "kind", valueFormatter: (p) => `Item ${p.value}` });
      expect(plain("k10", "k9")).toBeGreaterThan(0);
    });

    it("collates numerically and ignoring case on a collator it builds for the test", () => {
      // A locale no other test in this file uses, so this test builds (and
      // covers) the collator's options rather than reading a cached one.
      const own = cmp({ field: "kind", valueFormatter: (p) => String(p.value) }, { locale: "en-GB" });
      expect(own("k9", "k10")).toBeLessThan(0);
      expect(own("k10", "k9")).toBeGreaterThan(0);
      expect(own("Abc", "aBC")).toBe(0);
    });

    const letters: ColDef<Row> = { field: "kind", valueFormatter: (p) => String(p.value) };

    it("collates for the locale it is given", () => {
      // Swedish sorts "ä" after "z"; German sorts it with "a".
      expect(cmp(letters, { locale: "sv" })("ä", "z")).toBeGreaterThan(0);
      expect(cmp(letters, { locale: "de" })("ä", "z")).toBeLessThan(0);
    });

    it("defaults to the language the page is shown in", () => {
      const before = document.documentElement.lang;
      try {
        document.documentElement.lang = "sv";
        expect(cmp(letters)("ä", "z")).toBeGreaterThan(0);
        document.documentElement.lang = "de";
        expect(cmp(letters)("ä", "z")).toBeLessThan(0);
        // An explicit locale wins over the page's.
        expect(cmp(letters, { locale: "sv" })("ä", "z")).toBeGreaterThan(0);
      } finally {
        document.documentElement.lang = before;
      }
    });

    it("still sorts when the language code is one the runtime cannot parse", () => {
      const odd = cmp(letters, { locale: "not a locale!" });
      expect(odd("a", "b")).toBeLessThan(0);
      expect(odd("b", "a")).toBeGreaterThan(0);
      // Asked again, the same fallback answers (it is kept, not rebuilt).
      expect(cmp(letters, { locale: "not a locale!" })("B", "b")).toBe(0);
    });

    it("sorts with no page language at all", () => {
      const before = document.documentElement.lang;
      try {
        document.documentElement.lang = "";
        expect(cmp(letters)("a", "b")).toBeLessThan(0);
      } finally {
        document.documentElement.lang = before;
      }
    });
  });

  describe("a column with a typed filter", () => {
    const col: ColDef<Row> = {
      field: "when",
      filter: "agDateColumnFilter",
      valueFormatter: (p) => `on ${p.value}`,
    };

    it("keeps the raw value for the filter and the sort", () => {
      const mapped = one(col);
      expect(mapped.filterValueGetter).toBeUndefined();
      expect(mapped.comparator).toBeUndefined();
      expect(mapped.cellDataType).toBeUndefined();
    });

    it("gives the quick filter the text shown, read from the row", () => {
      const quick = one(col).getQuickFilterText;
      expect(quick({ data: { when: "2026-01-02" }, value: "ignored" })).toBe("on 2026-01-02");
      expect(quick({ data: {} })).toBe("");
    });

    it("keeps a quick-filter text the column declared", () => {
      const own = () => "own";
      expect(one({ ...col, getQuickFilterText: own }).getQuickFilterText).toBe(own);
    });
  });
});

describe("compareSortKeys", () => {
  it("orders numbers numerically, in both directions", () => {
    expect(compareSortKeys(9.5, 10.25)).toBeLessThan(0);
    expect(compareSortKeys(10.25, 9.5)).toBeGreaterThan(0);
    expect(compareSortKeys(2.5, 2.5)).toBe(0);
  });

  it("orders text as text, digits inside it numerically and case ignored", () => {
    expect(compareSortKeys("b", "a")).toBeGreaterThan(0);
    expect(compareSortKeys("k9", "k10")).toBeLessThan(0);
    expect(compareSortKeys("A", "a")).toBe(0);
  });

  it("orders negative and fractional numbers by value, where their text would not", () => {
    // As text "-5" sorts after "-3" (the sign is not compared) and "2.25"
    // after "2.5" (25 > 5).
    expect(compareSortKeys(-5, -3)).toBeLessThan(0);
    expect(compareSortKeys(-3, -5)).toBeGreaterThan(0);
    expect(compareSortKeys(2.25, 2.5)).toBeLessThan(0);
    expect(compareSortKeys(-5, 3)).toBeLessThan(0);
  });

  it("compares a number with text as text", () => {
    expect(compareSortKeys(5, "a")).toBeLessThan(0);
    expect(compareSortKeys("a", 5)).toBeGreaterThan(0);
    // By value -5 < -3; as text "-5" sorts after "-3".
    expect(compareSortKeys(-5, "-3")).toBeGreaterThan(0);
    expect(compareSortKeys("-3", -5)).toBeLessThan(0);
  });

  it("puts a blank first, whichever side it is on", () => {
    expect(compareSortKeys(null, 0)).toBe(-1);
    expect(compareSortKeys("x", undefined)).toBe(1);
    expect(compareSortKeys("", null)).toBe(0);
  });
});
