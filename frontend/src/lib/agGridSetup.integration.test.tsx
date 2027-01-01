/**
 * The app-wide AG Grid defaults against the *real* grid: where the caret goes
 * when a column filter opens, which language its texts are in, and how the
 * development checks report.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { AgGridReact } from "ag-grid-react";
import type { AgGridReactProps } from "ag-grid-react";
import type { GridApi } from "ag-grid-community";
import i18n from "@/i18n";
import { labelledGrids } from "./agGridSetup";

const nextFrames = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0))),
  );

/** A custom filter with a control of its own, and no value input of AG Grid's. */
function PlainFilter() {
  return <button type="button">Only mine</button>;
}

async function renderGrid(props: Partial<AgGridReactProps> = {}) {
  let api: GridApi | null = null;
  const { container, unmount } = render(
    <div style={{ height: 300, width: 600 }}>
      <AgGridReact
        rowData={[{ name: "NexaCore ERP", cost: 12, due: "2026-01-01", kind: "a" }]}
        columnDefs={[
          { field: "name", filter: "agTextColumnFilter" },
          { field: "cost", filter: "agNumberColumnFilter" },
          { field: "due", filter: "agDateColumnFilter" },
          { field: "kind", filter: PlainFilter },
        ]}
        onGridReady={(e) => (api = e.api)}
        {...props}
      />
    </div>,
  );
  await waitFor(() => expect(container.querySelector(".ag-row .ag-cell")).not.toBeNull());
  return { container, unmount, api: api as unknown as GridApi };
}

/** Opens the column's filter the way its header button does. */
async function openFilter(api: GridApi, colId: string): Promise<HTMLElement> {
  api.showColumnFilter(colId);
  await waitFor(() => expect(document.querySelector(".ag-filter")).not.toBeNull());
  await nextFrames();
  return document.querySelector<HTMLElement>(".ag-filter")!;
}

describe("opening a column filter", () => {
  it.each([
    ["text", "name"],
    ["number", "cost"],
    ["date", "due"],
  ])("puts the caret in the value box of a %s filter", async (_kind, colId) => {
    const { api } = await renderGrid();
    const popup = await openFilter(api, colId);
    const value = popup.querySelector(".ag-filter-from input");
    expect(value).not.toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(value));
  });

  it("leaves the focus alone when the chosen operator takes no value", async () => {
    const { api } = await renderGrid();
    await api.setColumnFilterModel("name", { filterType: "text", type: "blank" });
    api.onFilterChanged();
    const popup = await openFilter(api, "name");
    const value = popup.querySelector(".ag-filter-from input");
    expect(value).not.toBeNull(); // in the DOM, hidden
    expect(document.activeElement).not.toBe(value);
    expect(popup.contains(document.activeElement)).toBe(true);
  });

  it("leaves a filter without a value box alone", async () => {
    const { api } = await renderGrid();
    api.showColumnFilter("kind");
    const mine = await waitFor(() => {
      const el = [...document.querySelectorAll("button")].find((b) => b.textContent === "Only mine");
      expect(el).toBeDefined();
      return el!;
    });
    mine.focus();
    await nextFrames();
    expect(document.activeElement).toBe(mine);
  });

  it("gives way to a grid's own onFilterOpened", async () => {
    const onFilterOpened = vi.fn();
    const { api } = await renderGrid({ onFilterOpened });
    const popup = await openFilter(api, "name");
    expect(onFilterOpened).toHaveBeenCalledTimes(1);
    expect(document.activeElement).not.toBe(popup.querySelector(".ag-filter-from input"));
  });
});

describe("AG Grid's own texts", () => {
  // A language of the test's own, so nothing here depends on a translation.
  beforeEach(() => {
    i18n.addResources("xx", "common", {
      "agGrid.contains": "[contains]",
      "agGrid.notContains": "[lacks]",
      "agGrid.orCondition": "[or]",
      "agGrid.filterOoo": "[type here]",
      "agGrid.ariaFilterValueForColumn": "[value for {{value}}]",
      "agGrid.ariaRowToggleSelection": "[pick the row]",
      "agGrid.noMatchingRows": "[nothing]",
    });
  });
  afterEach(async () => {
    await act(() => i18n.changeLanguage("en"));
    i18n.removeResourceBundle("xx", "common");
  });

  /** The operators a filter's first drop-down offers. */
  async function operators(popup: HTMLElement): Promise<string[]> {
    popup
      .querySelector(".ag-filter-select .ag-picker-field-wrapper")!
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    const items = await waitFor(() => {
      const found = [...document.querySelectorAll(".ag-select-list .ag-list-item")];
      expect(found.length).toBeGreaterThan(1);
      return found;
    });
    return items.map((item) => item.textContent!.trim());
  }

  it("come in the interface language in a filter popup", async () => {
    await i18n.changeLanguage("xx");
    const { api } = await renderGrid();
    const popup = await openFilter(api, "name");
    const value = popup.querySelector<HTMLInputElement>(".ag-filter-from input")!;
    expect(value.placeholder).toBe("[type here]");
    expect(value.getAttribute("aria-label")).toBe("[value for Name]");
    // The third has no translation: English, not a key.
    expect((await operators(popup)).slice(0, 3)).toEqual(["[contains]", "[lacks]", "Equals"]);
  });

  it("follow a language switch, in a popup opened before it and on the rows", async () => {
    const onFilterChanged = vi.fn();
    const { api, container } = await renderGrid({
      rowSelection: { mode: "multiRow" },
      onFilterChanged: () => onFilterChanged(api.getFilterModel()),
      rowData: [{ name: "NexaCore ERP" }, { name: "Other" }],
    });
    const model = { name: { filterType: "text", type: "notContains", filter: "Oth" } };
    api.setFilterModel(model);
    await waitFor(() => expect(api.getDisplayedRowCount()).toBe(1));
    expect((await openFilter(api, "name")).textContent).toContain("Does not contain");
    api.hideColumnFilter();
    onFilterChanged.mockClear();

    await act(() => i18n.changeLanguage("xx"));

    const popup = await openFilter(api, "name");
    expect(popup.textContent).toContain("[lacks]");
    // Read as AG Grid writes it: jsdom does not turn `innerText` into text nodes.
    const or = popup.querySelector<HTMLElement>(".ag-filter-condition-operator-or .ag-label")!;
    expect(or.innerText).toBe("[or]");
    expect(popup.textContent).not.toContain("Does not contain");
    await waitFor(() =>
      expect(
        container.querySelector(".ag-row .ag-selection-checkbox input")?.getAttribute("aria-label"),
      ).toContain("[pick the row]"),
    );
    // The filter itself is untouched, and the page never saw it gone.
    expect(onFilterChanged.mock.calls).toEqual([[model]]);
    expect(api.getDisplayedRowCount()).toBe(1);
    expect(container.querySelector(".ag-header-cell-filtered")).not.toBeNull();
  });

  it("switch without a filterChanged when nothing is filtered", async () => {
    const onFilterChanged = vi.fn();
    const { api } = await renderGrid({ onFilterChanged });
    await openFilter(api, "name");
    api.hideColumnFilter();
    await act(() => i18n.changeLanguage("xx"));
    expect((await openFilter(api, "name")).textContent).toContain("[contains]");
    expect(onFilterChanged).not.toHaveBeenCalled();
  });

  it("follow a switch in the overlay on screen, and leave a grid's own overlay alone", async () => {
    const { api, container } = await renderGrid();
    await api.setColumnFilterModel("name", { filterType: "text", type: "blank" });
    api.onFilterChanged();
    await waitFor(() => expect(container.textContent).toContain("No Matching Rows"));
    await act(() => i18n.changeLanguage("xx"));
    await waitFor(() => expect(container.textContent).toContain("[nothing]"));
    expect(container.textContent).not.toContain("No Matching Rows");
    expect(api.getGridOption("activeOverlay")).toBeUndefined();

    api.setGridOption("activeOverlay", "agNoRowsOverlay");
    await act(() => i18n.changeLanguage("en"));
    expect(api.getGridOption("activeOverlay")).toBe("agNoRowsOverlay");
  });

  it("switch without building a filter that nobody has used", async () => {
    const Unused = vi.fn(PlainFilter);
    await renderGrid({ columnDefs: [{ field: "name" }, { field: "kind", filter: Unused }] });
    await act(() => i18n.changeLanguage("xx"));
    await act(nextFrames);
    expect(Unused).not.toHaveBeenCalled();
  });

  it("switch without drawing an overlay over rows that are there", async () => {
    const { api } = await renderGrid();
    const setOption = vi.spyOn(api, "setGridOption");
    await act(() => i18n.changeLanguage("xx"));
    expect(setOption.mock.calls.filter(([option]) => option === "activeOverlay")).toEqual([]);
  });

  it("follow a switch on every grid of the page, not just the last one drawn", async () => {
    const grids = [await renderGrid(), await renderGrid()];
    for (const { api } of grids) {
      await api.setColumnFilterModel("name", { filterType: "text", type: "blank" });
      api.onFilterChanged();
    }
    await act(() => i18n.changeLanguage("xx"));
    for (const { container } of grids) {
      await waitFor(() => expect(container.textContent).toContain("[nothing]"));
    }
    expect([...labelledGrids]).toEqual(grids.map(({ api }) => api));
  });

  it("leave a grid that is gone alone, and forget it", async () => {
    const gone = await renderGrid();
    gone.unmount();
    expect(gone.api.isDestroyed()).toBe(true);
    // Asking a destroyed grid for anything logs a warning.
    const said = vi.spyOn(console, "warn").mockImplementation(() => {});
    await i18n.changeLanguage("xx");
    expect(said).not.toHaveBeenCalled();
    said.mockRestore();
    const { api } = await renderGrid();
    expect([...labelledGrids]).toEqual([api]);
  });
});

describe("the development checks", () => {
  afterEach(() => vi.restoreAllMocks());

  it("name an unknown grid option in full, and cover no rows with it", async () => {
    const said: string[] = [];
    for (const level of ["warn", "error"] as const) {
      vi.spyOn(console, level).mockImplementation((...args) => void said.push(args.join(" ")));
    }
    const { container } = await renderGrid({ notAnOption: true } as Partial<AgGridReactProps>);
    await nextFrames();
    expect(said.join("\n")).toContain("notAnOption");
    expect(container.textContent).toContain("NexaCore ERP");
    expect(container.textContent).not.toContain("notAnOption");
  });
});
