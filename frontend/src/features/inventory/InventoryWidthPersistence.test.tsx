/**
 * A column the user widened on the Inventory page must keep its width (#1514)
 * — through the next column-defs rebuild, a reload, and a saved view.
 *
 * Like `InventoryFreezePersistence.test.tsx` this runs the **real** AG Grid:
 * what broke was the grid re-applying each colDef's `width` / `flex` on every
 * rebuild once the layout snapshot's restore window had closed, which a
 * stubbed grid cannot show. The resize is the real gesture AG Grid supports
 * in jsdom — a double-click on the header's resize edge (auto-size) — and the
 * "reload" is an unmount followed by a fresh mount reading the same
 * localStorage. The sidebar is a stub that hands its props to the test, which
 * is how a saved view is applied and what a view would be saved with.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import type { ComponentProps } from "react";
import InventoryPage from "./InventoryPage";
import type InventoryFilterSidebar from "./InventoryFilterSidebar";

type SidebarProps = ComponentProps<typeof InventoryFilterSidebar>;
const sidebar: { props: SidebarProps | null } = { props: null };

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn() },
  ApiError: class extends Error {},
  isAbortError: () => false,
}));
vi.mock("@/hooks/useMetamodel", () => ({ useMetamodel: vi.fn() }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: vi.fn() }));
vi.mock("./InventoryFilterSidebar", async () => {
  const actual =
    await vi.importActual<typeof import("./InventoryFilterSidebar")>("./InventoryFilterSidebar");
  return {
    ...actual,
    default: (props: SidebarProps) => {
      sidebar.props = props;
      return <div data-testid="filter-sidebar" />;
    },
  };
});
vi.mock("@/components/CreateCardDialog", () => ({ default: () => null }));
vi.mock("./ImportDialog", () => ({ default: () => null }));
vi.mock("./RelationCellPopover", () => ({ default: () => null }));

import { api } from "@/api/client";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useAuth } from "@/hooks/useAuth";

const LS_KEY = "turboea_inventory";

const TYPES = [
  {
    key: "Application",
    label: "Application",
    icon: "apps",
    color: "#0f7eb5",
    category: "Application & Data",
    has_hierarchy: true,
    subtypes: [],
    fields_schema: [
      { section: "General", fields: [{ key: "owner", label: "Owner", type: "text" }] },
    ],
    is_hidden: false,
  },
];

const CARDS = {
  items: [
    {
      id: "c1",
      name: "SAP ERP",
      reference: "APP-000001",
      type: "Application",
      status: "ACTIVE",
      approval_status: "APPROVED",
      data_quality: 85,
      lifecycle: {},
      attributes: { owner: "Dana" },
    },
  ],
  total: 1,
  page: 1,
  page_size: 500,
};

/** The ID column's colDef width — what a rebuild used to put back. */
const REFERENCE_DEFAULT = 130;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sidebar.props = null;
  vi.mocked(useMetamodel).mockReturnValue({
    types: TYPES,
    relationTypes: [],
    loading: false,
    getType: (key: string) => TYPES.find((t) => t.key === key),
    getRelationsForType: () => [],
    invalidateCache: vi.fn(),
  } as unknown as ReturnType<typeof useMetamodel>);
  vi.mocked(useAuth).mockReturnValue({
    user: { id: "u1", email: "a@b.c", display_name: "A", role: "admin", permissions: { "*": true } },
    loading: false,
  } as unknown as ReturnType<typeof useAuth>);
  vi.mocked(api.get).mockImplementation((path: string) => {
    if (path.startsWith("/cards")) return Promise.resolve(CARDS);
    return Promise.resolve([]);
  });
});

function mountPage(path = "/inventory") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <InventoryPage />
    </MemoryRouter>,
  );
}

/** Pre-seed the prefs the way a returning user's browser would have them. */
function seedPrefs(extra: Record<string, unknown> = {}) {
  localStorage.setItem(
    LS_KEY,
    JSON.stringify({
      filters: { types: ["Application"] },
      columns: ["core_type", "core_name", "core_reference", "attr_owner"],
      ...extra,
    }),
  );
}

const prefs = () => JSON.parse(localStorage.getItem(LS_KEY) ?? "{}");

const header = (c: HTMLElement, colId: string) =>
  c.querySelector<HTMLElement>(`.ag-header-cell[col-id="${colId}"]`);

/** The width AG Grid has drawn a column's header at, in px. */
function drawnWidth(c: HTMLElement, colId: string): number {
  return parseFloat(header(c, colId)?.style.width ?? "NaN");
}

/** Double-click the header's resize edge: AG Grid auto-sizes the column. */
async function autoSize(c: HTMLElement, colId: string): Promise<number> {
  const edge = await waitFor(() => {
    const el = header(c, colId)?.querySelector(".ag-header-cell-resize");
    expect(el).toBeTruthy();
    return el as HTMLElement;
  });
  act(() => {
    edge.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  });
  await waitFor(() => expect(prefs().columnWidths?.[colId]).toBeDefined());
  return prefs().columnWidths[colId] as number;
}

describe("Inventory — a widened column keeps its width", () => {
  it("survives a column-defs rebuild and a reload", async () => {
    seedPrefs();
    const first = mountPage();
    const width = await autoSize(first.container, "core_reference");
    expect(width).not.toBe(REFERENCE_DEFAULT);
    expect(drawnWidth(first.container, "core_reference")).toBe(width);

    // Grid edit mode rebuilds every column def. Before #1514 the ID column
    // snapped back to its colDef's 130px here.
    await userEvent.click(screen.getByRole("button", { name: "edit_off Grid Edit" }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "edit_off Grid Edit" })).toBeNull(),
    );
    expect(drawnWidth(first.container, "core_reference")).toBe(width);

    first.unmount();
    const second = mountPage();
    await waitFor(() => expect(header(second.container, "core_reference")).not.toBeNull());
    await waitFor(() => expect(drawnWidth(second.container, "core_reference")).toBe(width));
    expect(prefs().columnWidths).toEqual({ core_reference: width });
  });

  it("carries over the explicit widths of a layout saved before widths had their own pref", async () => {
    seedPrefs({
      columnState: [
        { colId: "core_reference", width: 250 },
        // A flexing column's width is only what the flex gave it.
        { colId: "core_name", width: 900, flex: 1 },
        { colId: "ag-Grid-SelectionColumn", width: 50 },
      ],
    });
    const { container } = mountPage();
    await waitFor(() => expect(drawnWidth(container, "core_reference")).toBe(250));
    await waitFor(() => expect(prefs().columnWidths).toEqual({ core_reference: 250 }));
    expect(drawnWidth(container, "core_name")).not.toBe(900);
  });

  it("does not count a legacy layout's default widths as custom", async () => {
    // A snapshot saved before widths had their own pref lists every column's
    // width, defaults included (Type 140, ID 130, the owner attribute 150).
    seedPrefs({
      columnState: [
        { colId: "core_type", width: 140 },
        { colId: "core_name", width: 600, flex: 1 },
        { colId: "core_reference", width: 130 },
        { colId: "attr_owner", width: 150 },
      ],
    });
    const { container } = mountPage();
    await waitFor(() => expect(header(container, "attr_owner")).not.toBeNull());
    await waitFor(() => expect(prefs().columnWidths).toEqual({}));
    expect(sidebar.props!.hasCustomColumnWidths).toBe(false);
    expect(drawnWidth(container, "core_reference")).toBe(REFERENCE_DEFAULT);
  });

  it("keeps the one real width among a legacy layout's defaults", async () => {
    seedPrefs({
      columnState: [
        { colId: "core_type", width: 140 },
        { colId: "core_reference", width: 130 },
        { colId: "attr_owner", width: 260 },
      ],
    });
    const { container } = mountPage();
    await waitFor(() => expect(header(container, "attr_owner")).not.toBeNull());
    await waitFor(() => expect(prefs().columnWidths).toEqual({ attr_owner: 260 }));
    expect(drawnWidth(container, "attr_owner")).toBe(260);
    expect(sidebar.props!.hasCustomColumnWidths).toBe(true);
    // And a view saved now stores that width alone.
    const layout = sidebar.props!.columnState!;
    expect(layout.filter((c) => "width" in c)).toEqual([{ colId: "attr_owner", width: 260 }]);
  });

  it("applying a view overrides only the widths its author set", async () => {
    seedPrefs({ columnWidths: { core_reference: 250, attr_owner: 300 } });
    const { container } = mountPage();
    await waitFor(() => expect(drawnWidth(container, "attr_owner")).toBe(300));

    act(() => {
      sidebar.props!.onApplyColumnState!([
        { colId: "core_type" },
        { colId: "core_name", width: 640, flex: 1 },
        { colId: "attr_owner", width: 180 },
      ]);
    });
    await waitFor(() => expect(drawnWidth(container, "attr_owner")).toBe(180));
    expect(drawnWidth(container, "core_reference")).toBe(250);
    await waitFor(() =>
      expect(prefs().columnWidths).toEqual({ core_reference: 250, attr_owner: 180 }),
    );

    // A view with no layout leaves the widths alone.
    act(() => sidebar.props!.onApplyColumnState!(null));
    await waitFor(() => expect(sidebar.props!.columnState).toBeUndefined());
    expect(prefs().columnWidths).toEqual({ core_reference: 250, attr_owner: 180 });
  });

  it("an old view's default widths leave the user's own widths alone", async () => {
    // A view saved before 2.242.0 lists every column's width, defaults
    // included: ID at its 130 must not undo the user's 250. A width in it
    // that differs from the column's default (Type 200, default 140) is the
    // author's choice and does apply.
    seedPrefs({ columnWidths: { core_reference: 250, attr_owner: 300 } });
    const { container } = mountPage();
    await waitFor(() => expect(drawnWidth(container, "attr_owner")).toBe(300));

    act(() => {
      sidebar.props!.onApplyColumnState!([
        { colId: "core_type", width: 200 },
        { colId: "core_name", width: 640, flex: 1 },
        { colId: "core_reference", width: 130 },
        { colId: "attr_owner", width: 150 },
      ]);
    });
    await waitFor(() => expect(drawnWidth(container, "core_type")).toBe(200));
    expect(drawnWidth(container, "core_reference")).toBe(250);
    expect(drawnWidth(container, "attr_owner")).toBe(300);
    await waitFor(() =>
      expect(prefs().columnWidths).toEqual({ core_reference: 250, attr_owner: 300, core_type: 200 }),
    );
  });

  it("a view opened from a ?view= link applies only the widths that differ from the default", async () => {
    // The link path is the other caller of `applyColumnLayout`: ID at its
    // default 130 must not undo the user's 250; the owner column's 180 is
    // the author's choice and does apply over the user's 300.
    seedPrefs({ columnWidths: { core_reference: 250, attr_owner: 300 } });
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path.startsWith("/cards")) return Promise.resolve(CARDS);
      if (path.startsWith("/bookmarks")) {
        return Promise.resolve([
          {
            id: "bm-widths",
            name: "Widths",
            is_default: false,
            visibility: "private",
            odata_enabled: false,
            owner_id: "u1",
            is_owner: true,
            can_edit: true,
            filters: { types: ["Application"] },
            columns: ["core_type", "core_name", "core_reference", "attr_owner"],
            column_state: [
              { colId: "core_type", width: 140 },
              { colId: "core_name", width: 640, flex: 1 },
              { colId: "core_reference", width: 130 },
              { colId: "attr_owner", width: 180 },
            ],
          },
        ]);
      }
      return Promise.resolve([]);
    });
    const { container } = mountPage("/inventory?view=bm-widths");
    await waitFor(() => expect(header(container, "attr_owner")).not.toBeNull());
    await waitFor(() => expect(drawnWidth(container, "attr_owner")).toBe(180));
    expect(drawnWidth(container, "core_reference")).toBe(250);
    await waitFor(() =>
      expect(prefs().columnWidths).toEqual({ core_reference: 250, attr_owner: 180 }),
    );
  });

  it.each([
    ["the column's default, so the user's own width stays", 150, 300],
    ["a width of its own, so it applies", 180, 180],
  ])(
    "decides a view's width for a column that loads later — %s",
    async (_label, offered, expected) => {
      // No card type selected: the owner attribute column does not exist yet.
      seedPrefs({ filters: { types: [] }, columnWidths: { attr_owner: 300 } });
      const { container } = mountPage();
      await waitFor(() => expect(header(container, "core_reference")).not.toBeNull());
      expect(header(container, "attr_owner")).toBeNull();

      act(() => sidebar.props!.onApplyColumnState!([{ colId: "attr_owner", width: offered }]));
      // Still pending: nothing decided while the column is missing.
      expect(prefs().columnWidths).toEqual({ attr_owner: 300 });

      act(() =>
        sidebar.props!.onFiltersChange({ ...sidebar.props!.filters, types: ["Application"] }),
      );
      await waitFor(() => expect(header(container, "attr_owner")).not.toBeNull());
      await waitFor(() => expect(drawnWidth(container, "attr_owner")).toBe(expected));
      await waitFor(() => expect(prefs().columnWidths).toEqual({ attr_owner: expected }));
    },
  );

  it("hands the sidebar a layout carrying only the widths the user set", async () => {
    seedPrefs();
    const { container } = mountPage();
    const width = await autoSize(container, "core_reference");

    // The resize refreshed the snapshot, so a view saved now carries it — and
    // only it: every other column's width is left to whoever opens the view.
    await waitFor(() =>
      expect(sidebar.props!.columnState?.find((c) => c.colId === "core_reference")?.width).toBe(
        width,
      ),
    );
    const layout = sidebar.props!.columnState!;
    expect(layout.map((c) => c.colId)).toEqual(
      expect.arrayContaining(["core_name", "attr_owner"]),
    );
    expect(layout.filter((c) => "width" in c).map((c) => c.colId)).toEqual(["core_reference"]);
    expect(sidebar.props!.hasCustomColumnWidths).toBe(true);
  });

  it("Reset widths puts every column back to its column def", async () => {
    seedPrefs({ columnWidths: { core_reference: 250 } });
    const { container } = mountPage();
    await waitFor(() => expect(drawnWidth(container, "core_reference")).toBe(250));
    expect(sidebar.props!.hasCustomColumnWidths).toBe(true);

    act(() => sidebar.props!.onResetColumnWidths!());
    await waitFor(() =>
      expect(drawnWidth(container, "core_reference")).toBe(REFERENCE_DEFAULT),
    );
    await waitFor(() => expect(prefs().columnWidths).toEqual({}));
    expect(sidebar.props!.hasCustomColumnWidths).toBe(false);
  });

  it("drops the width of a matched-cards column whose step is not switched on", async () => {
    seedPrefs({ columnWidths: { "via:s1": 200, core_reference: 250 } });
    mountPage();
    await waitFor(() => expect(prefs().columnWidths).toEqual({ core_reference: 250 }));
  });

  it("ignores a hand-edited, invalid widths pref", async () => {
    seedPrefs({ columnWidths: { core_reference: "wide", attr_owner: -4, core_name: 400 } });
    const { container } = mountPage();
    await waitFor(() => expect(prefs().columnWidths).toEqual({ core_name: 400 }));
    await waitFor(() => expect(drawnWidth(container, "core_reference")).toBe(REFERENCE_DEFAULT));
  });
});
