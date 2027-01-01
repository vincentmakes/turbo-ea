/**
 * The risk grid against the REAL AG Grid: what the stub cannot show.
 *
 * Regression (#1398 review): a column frozen with the header pin was saved
 * but came back unfrozen after a reload. The grid seeds its sort through
 * `initialState`, and AG Grid treats an `initialState` without
 * `partialColumnState` as the whole column state — it reset every column it
 * did not mention, wiping the `pinned` that `applyFrozen` had stamped on.
 * The sequence here is the browser's: mount, freeze, unmount, mount again.
 *
 * #1514: a width the user drags a header edge to is the same kind of thing —
 * it has to survive a column rebuild and a reload.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { getGridApi } from "ag-grid-community";
import type { GridApi } from "ag-grid-community";

vi.mock("@/hooks/useThemeMode", () => import("@/test/hooks").then((m) => m.useThemeModeModule()));
vi.mock("@/hooks/useIsRtl", () => import("@/test/hooks").then((m) => m.useIsRtlModule()));
vi.mock("./ppmRiskSpreadsheet", () => ({ exportPpmRisks: vi.fn() }));

import type { PpmRisk } from "@/types";
import PpmRiskGrid from "./PpmRiskGrid";
import { RISK_GRID_PREFS_KEY } from "./ppmRiskModel";

const RISKS: PpmRisk[] = [
  {
    id: "r1",
    initiative_id: "i1",
    title: "Vendor lock-in",
    description: "One supplier",
    probability: 4,
    impact: 4,
    risk_score: 16,
    mitigation: null,
    owner_id: null,
    owner_name: null,
    status: "open",
    created_at: "2026-01-01T00:00:00",
    updated_at: "2026-01-01T00:00:00",
  },
];

const noop = () => {};
const mount = () =>
  render(
    <PpmRiskGrid
      risks={RISKS}
      onAdd={noop}
      onEdit={noop}
      onDelete={noop}
      onImport={noop}
    />,
  );

const stored = () => JSON.parse(localStorage.getItem(RISK_GRID_PREFS_KEY) ?? "{}");
const pinnedIds = (c: HTMLElement) =>
  [...c.querySelectorAll(".ag-header .ag-grid-pinned-left-cells .ag-header-cell")].map((h) =>
    h.getAttribute("col-id"),
  );

/**
 * A header cell once its header component (label, sort indicator, freeze
 * pins) is drawn. The cell is committed first and AG Grid hands it that
 * component through state set during that commit, so the pins exist only
 * from a later commit: a read of them (or of their absence) has to wait.
 */
async function header(c: HTMLElement, colId: string) {
  return waitFor(() => {
    const el = c.querySelector(`.ag-header-cell[col-id="${colId}"]`);
    expect(el?.querySelector(".ag-header-cell-comp-wrapper .ag-cell-label-container")).toBeTruthy();
    return el as HTMLElement;
  });
}

describe("PpmRiskGrid on the real AG Grid", () => {
  beforeEach(() => localStorage.clear());

  it("keeps a column frozen with the header pin across a reload, with a saved sort", async () => {
    localStorage.setItem(
      RISK_GRID_PREFS_KEY,
      JSON.stringify({ sortModel: [{ colId: "status", sort: "asc" }] }),
    );
    const first = mount();
    const pin = (await header(first.container, "risk")).querySelector(".tea-freeze-do") as HTMLElement;
    pin.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    pin.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await waitFor(() => expect(pinnedIds(first.container)).toEqual(["risk"]));
    expect(stored().frozenColumns).toEqual(["risk"]);
    first.unmount();

    const second = mount();
    await header(second.container, "risk");
    await waitFor(() => expect(pinnedIds(second.container)).toEqual(["risk"]));
    // The saved sort is still the one applied.
    expect(
      (await header(second.container, "status")).getAttribute("aria-sort"),
    ).toBe("ascending");
    expect(await header(second.container, "risk_score")).toHaveAttribute("aria-sort", "none");
  });

  it("keeps a frozen column on a first visit's default sort too", async () => {
    localStorage.setItem(RISK_GRID_PREFS_KEY, JSON.stringify({ frozenColumns: ["mitigation"] }));
    const { container } = mount();
    await header(container, "risk");
    await waitFor(() => expect(pinnedIds(container)).toEqual(["mitigation"]));
    expect((await header(container, "risk_score")).getAttribute("aria-sort")).toBe("descending");
  });

  it("offers no freeze pin on the action column, and one on every other", async () => {
    const { container } = mount();
    const actions = await header(container, "actions");
    expect(actions.querySelectorAll(".tea-freeze")).toHaveLength(0);
    const status = await header(container, "status");
    expect(status.querySelectorAll(".tea-freeze")).toHaveLength(2);
    expect(status.querySelector(".ag-header-cell-text")).toHaveTextContent("Status");
  });

  /** The live grid api, looked up from its DOM (jsdom has no pointer drag). */
  async function apiOf(c: HTMLElement): Promise<GridApi> {
    return waitFor(() => {
      // AG Grid keys its api on the element that holds `[grid-id]`.
      const api = getGridApi(c.querySelector("[grid-id]")?.parentElement);
      expect(api).toBeDefined();
      return api!;
    });
  }

  it("keeps a width the user set across a column rebuild and a reload (#1514)", async () => {
    const first = mount();
    await header(first.container, "status");
    const api = await apiOf(first.container);
    // The same call, source and `finished` flag a header-edge drag ends with.
    act(() => api.setColumnWidths([{ key: "status", newWidth: 222 }], true, "uiColumnResized"));
    await waitFor(() => expect(stored().columnWidths).toEqual({ status: 222 }));
    // The stored width is written before React re-renders: wait for the colDef
    // AG Grid holds, which only that commit changes, before reading the grid.
    await waitFor(() => {
      expect(api.getColumn("status")!.getColDef()).toMatchObject({ width: 222, flex: null });
      expect(api.getColumn("status")!.getActualWidth()).toBe(222);
    });
    // A flexing column sized by the user stops flexing.
    act(() => api.setColumnWidths([{ key: "risk", newWidth: 410 }], true, "uiColumnResized"));
    await waitFor(() => expect(stored().columnWidths).toEqual({ status: 222, risk: 410 }));
    await waitFor(() => {
      expect(api.getColumn("risk")!.getColDef()).toMatchObject({ width: 410, flex: null });
      expect(api.getColumn("risk")!.getFlex()).toBeNull();
      expect(api.getColumn("risk")!.getActualWidth()).toBe(410);
      // That second write rebuilt the colDefs; the first width held.
      expect(api.getColumn("status")!.getActualWidth()).toBe(222);
    });
    first.unmount();

    const second = mount();
    await header(second.container, "status");
    const again = await apiOf(second.container);
    await waitFor(() => {
      expect(again.getColumn("status")!.getActualWidth()).toBe(222);
      expect(again.getColumn("risk")!.getActualWidth()).toBe(410);
      expect(again.getColumn("risk")!.getFlex()).toBeNull();
    });
    // The default sort is still applied beside the restored widths.
    expect((await header(second.container, "risk_score")).getAttribute("aria-sort")).toBe("descending");
  });
});
