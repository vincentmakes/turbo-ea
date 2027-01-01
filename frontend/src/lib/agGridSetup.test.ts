import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import type { GridApi } from "ag-grid-community";
import i18n from "@/i18n";
import { focusFilterValueInput, gridLocaleText, keepSelectionColumnPinned } from "./agGridSetup";

const col = (id: string) => ({ getColId: () => id });

describe("keepSelectionColumnPinned", () => {
  it("never lets the viewport guard unpin the auto selection column", () => {
    // AG Grid 33+ auto-unpins columns when the pinned region crowds the
    // centre viewport, and once the selection column is stripped nothing can
    // re-pin it — the checkboxes end up after the frozen columns. The guard
    // may relieve pressure with data columns, never with the checkboxes.
    const suggested = [col("ag-Grid-SelectionColumn"), col("name"), col("core_type")];
    expect(keepSelectionColumnPinned({ columns: suggested }).map((c) => c.getColId())).toEqual([
      "name",
      "core_type",
    ]);
  });

  it("also covers the pre-v33 controls column id and other ag-Grid internals", () => {
    const suggested = [col("ag-Grid-ControlsColumn"), col("ag-Grid-AutoColumn")];
    expect(keepSelectionColumnPinned({ columns: suggested })).toEqual([]);
  });

  it("passes an all-data-column suggestion through untouched", () => {
    const suggested = [col("a"), col("b")];
    expect(keepSelectionColumnPinned({ columns: suggested }).map((c) => c.getColId())).toEqual([
      "a",
      "b",
    ]);
  });
});

describe("gridLocaleText", () => {
  // A language of the test's own: what a translator writes is not under test.
  beforeEach(async () => {
    i18n.addResources("xx", "common", {
      "agGrid.contains": "[contains]",
      "agGrid.ariaFilterMenuOpenForColumn": "[menu of {{value}}]",
      "agGrid.ariaSortPriority": "[{{count}} sorts, this is {{priority}}]",
      "agGrid.paginationPageSummary": "[{{total}} pages, page {{page}}]",
    });
    await i18n.changeLanguage("xx");
  });
  afterEach(async () => {
    await i18n.changeLanguage("en");
    i18n.removeResourceBundle("xx", "common");
  });

  it("answers in the interface language, and follows a switch", async () => {
    expect(gridLocaleText({ key: "contains", defaultValue: "Contains" })).toBe("[contains]");
    await i18n.changeLanguage("en");
    expect(gridLocaleText({ key: "contains", defaultValue: "Contains" })).toBe("Contains");
  });

  it("falls back to our English for a text the language lacks", () => {
    expect(gridLocaleText({ key: "notContains", defaultValue: "AG Grid's own" })).toBe(
      "Does not contain",
    );
  });

  it("returns AG Grid's own text for a key we do not carry", () => {
    expect(gridLocaleText({ key: "pivotMode", defaultValue: "Pivot ${x}" })).toBe("Pivot ${x}");
    // A custom filter operator hands its own label over as the key.
    expect(gridLocaleText({ key: "a.b:c", defaultValue: "Mine" })).toBe("Mine");
  });

  it("puts in a value AG Grid has already put into its default", () => {
    expect(
      gridLocaleText({
        key: "ariaFilterMenuOpenForColumn",
        defaultValue: "Open Cost {{x}} $& Filter Menu",
        variableValues: ["Cost {{x}} $&"],
      }),
    ).toBe("[menu of Cost {{x}} $&]");
  });

  it("leaves AG Grid its tokens in a template it fills in itself", () => {
    expect(
      gridLocaleText({
        key: "ariaSortPriority",
        defaultValue: "Sort priority ${priority} of ${count}",
        variableValues: ["1", "2"],
      }),
    ).toBe("[${count} sorts, this is ${priority}]");
    // Some templates are asked for before there is a value.
    expect(
      gridLocaleText({
        key: "paginationPageSummary",
        defaultValue: "Page ${page} of ${total}",
      }),
    ).toBe("[${total} pages, page ${page}]");
  });
});

describe("focusFilterValueInput", () => {
  it("does not scroll the page to the popup it puts the caret in", async () => {
    const eGui = document.createElement("div");
    eGui.innerHTML = '<div class="ag-filter-from"><input /></div>';
    const focus = vi.spyOn(eGui.querySelector("input")!, "focus");
    focusFilterValueInput({ eGui });
    await vi.waitFor(() => expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]));
  });
});

// What the module sets up while it loads. The copy imported above did that
// outside any test, and the tests below load it again: the mutation run then
// tries a change to one of these against the tests that load it, and no other.
describe("loading the module", () => {
  afterEach(() => {
    vi.doUnmock("ag-grid-community");
    vi.resetModules();
  });

  it("recognises the tokens of a template AG Grid fills in itself", async () => {
    vi.resetModules();
    const { default: freshI18n } = await import("@/i18n");
    const fresh = await import("./agGridSetup");
    freshI18n.addResources("en", "common", {
      "agGrid.paginationPageSummary": "[{{total}} pages, page {{page}}]",
    });
    expect(
      fresh.gridLocaleText({
        key: "paginationPageSummary",
        defaultValue: "Page ${page} of ${total}",
      }),
    ).toBe("[${total} pages, page ${page}]");
  });

  it("labels the live grids again on a language switch, one without columns too", async () => {
    vi.resetModules();
    const { default: freshI18n } = await import("@/i18n");
    const { labelledGrids } = await import("./agGridSetup");
    const redrawRows = vi.fn();
    labelledGrids.add({
      isDestroyed: () => false,
      getFilterModel: () => ({}),
      getColumns: () => null, // what AG Grid answers before it has any
      getDisplayedRowCount: () => 1,
      redrawRows,
    } as unknown as GridApi);
    await freshI18n.changeLanguage("xx");
    expect(redrawRows).toHaveBeenCalledTimes(1);
  });

  it("gives both themes tooltips of a readable width that keep their line breaks", async () => {
    const createPart = vi.fn((part: { css?: string }) => part);
    const withPart = vi.fn((_part: unknown) => ({ withPart }));
    vi.resetModules();
    vi.doMock("ag-grid-community", async (original) => ({
      ...(await original<typeof import("ag-grid-community")>()),
      createPart,
      themeQuartz: { withPart },
    }));
    await import("./agGridSetup");
    const css = createPart.mock.calls[0][0].css;
    expect(css).toMatch(/^\.ag-tooltip\.ag-tooltip \{/);
    expect(css).toMatch(/max-width: min\(300px,/);
    expect(css).toMatch(/white-space: pre-line;/);
    // The light theme, which the dark one is made from, starts with it.
    expect(withPart.mock.calls[0][0]).toBe(createPart.mock.results[0].value);
  });
});

describe("development checks", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.doUnmock("ag-grid-community");
    vi.resetModules();
  });

  /** Loads the module afresh with DEV set, and returns what it asked for. */
  async function setUpWith(dev: boolean) {
    const enableDevValidations = vi.fn();
    vi.resetModules();
    vi.stubEnv("DEV", dev);
    vi.doMock("ag-grid-community", async (original) => ({
      ...(await original<typeof import("ag-grid-community")>()),
      enableDevValidations,
    }));
    await import("./agGridSetup");
    return enableDevValidations;
  }

  it("asks AG Grid for its full checks, on the console only", async () => {
    expect((await setUpWith(true)).mock.calls).toEqual([[{ showOverlayOn: [] }]]);
  });

  it("leaves them out of a production build", async () => {
    expect(await setUpWith(false)).not.toHaveBeenCalled();
  });
});
