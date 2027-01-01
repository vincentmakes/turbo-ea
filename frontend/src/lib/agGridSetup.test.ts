import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import i18n from "@/i18n";
import { gridLocaleText, keepSelectionColumnPinned } from "./agGridSetup";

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
