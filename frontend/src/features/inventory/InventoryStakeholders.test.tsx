/**
 * The Inventory's stakeholder role columns and Stakeholders facet across card
 * types (discussion #1481): union columns with no single type selected, the
 * per-row edit gate, the `stakeholder_<role>=` deep link, "(empty)" only for
 * types that define the role, and the facet's round trip through a view.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import InventoryPage from "./InventoryPage";
import type { Filters } from "./InventoryFilterSidebar";
import type { StakeholderFacet } from "@/lib/stakeholderFilters";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn() },
  isAbortError: (err: unknown) => err instanceof Error && err.name === "AbortError",
}));
vi.mock("@/hooks/useMetamodel", () => ({ useMetamodel: vi.fn() }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: vi.fn() }));
vi.mock("ag-grid-react", () => import("@/test/agGridStub").then((m) => m.agGridReactModule()));
vi.mock("@/components/CreateCardDialog", () => ({ default: () => null }));
vi.mock("./ImportDialog", () => ({ default: () => null }));
vi.mock("./RelationCellPopover", () => ({ default: () => null }));
vi.mock("@/components/CardDetailSidePanel", () => ({ default: () => null }));
vi.mock("./excelExport", () => ({ exportToExcel: vi.fn(), exportCurrentViewToExcel: vi.fn() }));

/** What the stubbed sidebar received last. */
const sidebar = vi.hoisted(() => ({
  filters: null as Filters | null,
  roles: [] as { key: string }[],
  facets: [] as StakeholderFacet[],
}));

// The sidebar is stubbed; the type change goes through the real
// `filtersWithTypes`, the transition the real sidebar uses.
vi.mock("./InventoryFilterSidebar", async () => {
  const actual =
    await vi.importActual<typeof import("./InventoryFilterSidebar")>("./InventoryFilterSidebar");
  return {
    ...actual,
    default: (props: {
      filters: Filters;
      onFiltersChange: (f: Filters) => void;
      stakeholderRoles?: { key: string }[];
      stakeholderFacets?: StakeholderFacet[];
      onResetColumns?: () => void;
    }) => {
      sidebar.filters = props.filters;
      sidebar.roles = props.stakeholderRoles ?? [];
      sidebar.facets = props.stakeholderFacets ?? [];
      return (
        <div data-testid="filter-sidebar">
          <span data-testid="offered-roles">{sidebar.roles.map((r) => r.key).join(",")}</span>
          <button
            data-testid="select-objective"
            onClick={() => props.onFiltersChange(actual.filtersWithTypes(props.filters, ["Objective"]))}
          />
          <button data-testid="reset-columns" onClick={() => props.onResetColumns?.()} />
        </div>
      );
    },
  };
});

import { api } from "@/api/client";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useAuth } from "@/hooks/useAuth";
import { gridStub } from "@/test/agGridStub";

const TYPES = [
  {
    key: "Application",
    label: "Application",
    icon: "apps",
    color: "#0f7eb5",
    category: "Application & Data",
    has_hierarchy: false,
    subtypes: [],
    fields_schema: [],
    is_hidden: false,
  },
  {
    key: "Objective",
    label: "Objective",
    icon: "flag",
    color: "#c7527d",
    category: "Strategy",
    has_hierarchy: false,
    subtypes: [],
    fields_schema: [],
    is_hidden: false,
  },
];

const ROLES_BY_TYPE = {
  Application: [
    { key: "responsible", label: "Responsible", description: "Owns it" },
    { key: "sponsor", label: "Executive Sponsor" },
  ],
  Objective: [{ key: "responsible", label: "Objective Owner" }],
};

const ref = (userId: string, name: string, role: string) => ({
  id: `${userId}-${role}`,
  user_id: userId,
  role,
  user_display_name: name,
  user_email: `${userId}@example.com`,
});

const card = (id: string, name: string, type: string, stakeholders: unknown[] = []) => ({
  id,
  name,
  type,
  status: "ACTIVE",
  approval_status: "DRAFT",
  data_quality: 50,
  lifecycle: {},
  attributes: {},
  stakeholders,
});

const CARDS = [
  card("c1", "SAP ERP", "Application", [ref("u-anna", "Anna Berg", "responsible")]),
  card("c2", "CRM", "Application", [ref("u-sam", "Sam Lee", "sponsor")]),
  card("c3", "Grow", "Objective"),
  card("c4", "Cut costs", "Objective", [ref("u-ben", "Ben Olsen", "responsible")]),
];

let bookmarks: unknown[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  bookmarks = [];
  vi.mocked(useMetamodel).mockReturnValue({
    types: TYPES,
    relationTypes: [],
    loading: false,
    getType: (key: string) => TYPES.find((t) => t.key === key),
    getRelationsForType: () => [],
    invalidateCache: vi.fn(),
  } as never);
  vi.mocked(useAuth).mockReturnValue({
    user: {
      id: "u1",
      email: "admin@test.com",
      display_name: "Admin",
      role: "admin",
      permissions: { "*": true },
    },
    loading: false,
  } as never);
  vi.mocked(api.get).mockImplementation((path: string) => {
    if (path.startsWith("/metamodel/stakeholder-roles")) return Promise.resolve(ROLES_BY_TYPE);
    if (path.startsWith("/stakeholder-roles")) {
      const type = new URLSearchParams(path.split("?")[1]).get("type_key") ?? "";
      return Promise.resolve(ROLES_BY_TYPE[type as keyof typeof ROLES_BY_TYPE] ?? []);
    }
    if (path.startsWith("/cards")) {
      const type = new URLSearchParams(path.split("?")[1]).get("type");
      const items = type ? CARDS.filter((c) => c.type === type) : CARDS;
      return Promise.resolve({ items, total: items.length, page: 1, page_size: 500 });
    }
    if (path.startsWith("/relations")) return Promise.resolve([]);
    if (path.startsWith("/bookmarks")) return Promise.resolve(bookmarks);
    if (path.startsWith("/users")) return Promise.resolve([]);
    return Promise.resolve({});
  });
});

function renderInventory(initialPath = "/inventory") {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <InventoryPage />
    </MemoryRouter>,
  );
}

type Col = {
  hide?: boolean;
  editable?: boolean | ((p: { data?: unknown }) => boolean);
  headerName?: string;
  headerTooltip?: string;
  valueGetter?: (p: { data?: unknown }) => unknown;
};
const col = (id: string) => gridStub.colDef(id) as Col | undefined;
const rowNames = () => gridStub.rows().map((r: { name: string }) => r.name);
const byId = (id: string) => CARDS.find((c) => c.id === id);

describe("stakeholder columns across card types", () => {
  it("builds one column per role key with no type, none switched on by default or by Reset", async () => {
    renderInventory();
    await waitFor(() =>
      expect(screen.getByTestId("offered-roles")).toHaveTextContent("responsible,sponsor"),
    );
    await waitFor(() => expect(col("stakeholder_sponsor")).toBeDefined());
    expect(col("stakeholder_responsible")!.headerName).toBe("Stakeholders: Responsible");
    // The tooltip lists the types that have the role when there are several.
    expect(col("stakeholder_responsible")!.headerTooltip).toBe(
      "Owns it\nCard types with this role: Application, Objective",
    );
    expect(col("stakeholder_sponsor")!.headerTooltip).toBeUndefined();
    expect(col("stakeholder_responsible")!.hide).toBe(true);
    expect(col("stakeholder_sponsor")!.hide).toBe(true);

    fireEvent.click(screen.getByTestId("reset-columns"));
    await waitFor(() => expect(col("stakeholder_sponsor")!.hide).toBe(true));
    expect(col("stakeholder_responsible")!.hide).toBe(true);
  });

  it("a row whose type lacks the role is blank and read-only in grid edit mode", async () => {
    renderInventory();
    await waitFor(() => expect(col("stakeholder_sponsor")).toBeDefined());
    await userEvent.click(screen.getByRole("button", { name: /Grid Edit/ }));
    await waitFor(() => expect(typeof col("stakeholder_sponsor")!.editable).toBe("function"));
    const editable = col("stakeholder_sponsor")!.editable as (p: { data?: unknown }) => boolean;
    expect(editable({ data: byId("c2") })).toBe(true);
    expect(editable({ data: byId("c3") })).toBe(false);
    expect(col("stakeholder_sponsor")!.valueGetter!({ data: byId("c3") })).toEqual([]);
    const responsible = col("stakeholder_responsible")!.editable as (p: { data?: unknown }) => boolean;
    expect(responsible({ data: byId("c4") })).toBe(true);
  });

  it("keeps the single-type columns as they were: a boolean edit gate", async () => {
    renderInventory("/inventory?type=Application");
    await waitFor(() => expect(col("stakeholder_sponsor")).toBeDefined());
    expect(screen.getByTestId("offered-roles")).toHaveTextContent("responsible,sponsor");
    expect(col("stakeholder_sponsor")!.editable).toBe(false);
    expect(api.get).not.toHaveBeenCalledWith("/metamodel/stakeholder-roles", expect.anything());
  });

  it("degrades a malformed by-type answer to no union columns", async () => {
    const base = vi.mocked(api.get).getMockImplementation()!;
    vi.mocked(api.get).mockImplementation((path: string, opts?: unknown) =>
      path.startsWith("/metamodel/stakeholder-roles")
        ? Promise.resolve(["junk"])
        : (base(path, opts as never) as Promise<unknown>),
    );
    renderInventory();
    await waitFor(() => expect(gridStub.rows()).toHaveLength(4));
    expect(col("stakeholder_responsible")).toBeUndefined();
  });
});

describe("the Stakeholders facet", () => {
  it("offers the people holding each role on the loaded cards", async () => {
    renderInventory();
    await waitFor(() => expect(sidebar.facets.map((f) => f.roleKey)).toEqual(["responsible", "sponsor"]));
    await waitFor(() =>
      expect(sidebar.facets[0].options.map((o) => o.label)).toEqual(["Anna Berg", "Ben Olsen"]),
    );
    expect(sidebar.facets[1].options.map((o) => o.label)).toEqual(["Sam Lee"]);
  });

  it("a stakeholder_<role>=<id> URL param narrows the rows, across types", async () => {
    renderInventory("/inventory?stakeholder_responsible=u-anna&stakeholder_responsible=u-ben");
    await waitFor(() => expect(rowNames()).toEqual(["SAP ERP", "Cut costs"]));
    expect(sidebar.filters?.stakeholders).toEqual({ responsible: ["u-anna", "u-ben"] });
    // Persisted with the other facets.
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem("turboea_inventory") ?? "{}").filters?.stakeholders).toEqual({
        responsible: ["u-anna", "u-ben"],
      }),
    );
  });

  it("(empty) keeps only cards whose type defines the role", async () => {
    renderInventory("/inventory?stakeholder_sponsor=__empty__");
    // The Objectives have no sponsor role: they are not "without a sponsor".
    await waitFor(() => expect(rowNames()).toEqual(["SAP ERP"]));
  });

  it("changing the card type clears the facet", async () => {
    renderInventory("/inventory?stakeholder_responsible=u-anna");
    await waitFor(() => expect(rowNames()).toEqual(["SAP ERP"]));
    fireEvent.click(screen.getByTestId("select-objective"));
    await waitFor(() => expect(rowNames()).toEqual(["Grow", "Cut costs"]));
    expect(sidebar.filters?.stakeholders).toEqual({});
  });

  it("a saved view restores filters.stakeholders", async () => {
    bookmarks = [
      {
        id: "bm-1",
        name: "Ben's",
        is_owner: true,
        visibility: "private",
        can_edit: true,
        filters: { stakeholders: { responsible: ["u-ben"], junk: "x" } },
      },
    ];
    renderInventory("/inventory?view=bm-1");
    await waitFor(() => expect(rowNames()).toEqual(["Cut costs"]));
    expect(sidebar.filters?.stakeholders).toEqual({ responsible: ["u-ben"] });
  });
});
