/**
 * The app-wide AG Grid defaults against the *real* grid: where the caret goes
 * when a column filter opens, and how the development checks report.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { AgGridReact } from "ag-grid-react";
import type { AgGridReactProps } from "ag-grid-react";
import type { GridApi } from "ag-grid-community";
import "./agGridSetup";

const nextFrames = () =>
  new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0))),
  );

/** A custom filter with a control of its own, and no value input of AG Grid's. */
function PlainFilter() {
  return <button type="button">Only mine</button>;
}

async function renderGrid(props: Partial<AgGridReactProps> = {}) {
  let api: GridApi | null = null;
  const { container } = render(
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
  return { container, api: api as unknown as GridApi };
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
