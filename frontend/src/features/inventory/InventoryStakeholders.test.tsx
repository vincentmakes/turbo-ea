/**
 * The Inventory's stakeholder role columns and Stakeholders facet across card
 * types (discussion #1481): union columns with no single type selected, the
 * per-row edit gate, the `stakeholder_<role>=` deep link, "(empty)" only for
 * types that define the role, and the facet's round trip through a view.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, act } from "@testing-library/react";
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
  rolesState: undefined as string | undefined,
  knownRoles: [] as { key: string; label: string }[],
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
      stakeholderRolesState?: string;
      knownStakeholderRoles?: { key: string; label: string }[];
      onResetColumns?: () => void;
    }) => {
      sidebar.filters = props.filters;
      sidebar.roles = props.stakeholderRoles ?? [];
      sidebar.facets = props.stakeholderFacets ?? [];
      sidebar.rolesState = props.stakeholderRolesState;
      sidebar.knownRoles = props.knownStakeholderRoles ?? [];
      return (
        <div data-testid="filter-sidebar">
          <span data-testid="offered-roles">{sidebar.roles.map((r) => r.key).join(",")}</span>
          <span data-testid="roles-state">{sidebar.rolesState}</span>
          <button
            data-testid="select-app-objective"
            onClick={() =>
              props.onFiltersChange(actual.filtersWithTypes(props.filters, ["Application", "Objective"]))
            }
          />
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
  {
    key: "Platform",
    label: "Platform",
    icon: "dns",
    color: "#d29270",
    category: "Technical Architecture",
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
  Platform: [
    { key: "responsible", label: "Platform Owner" },
    { key: "techOwner", label: "Technical Owner" },
  ],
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
  // A leftover assignment: Objectives define no sponsor role (an archived
  // role's row). Invisible to the column, the facet and the filter.
  card("c3", "Grow", "Objective", [ref("u-old", "Olga Ward", "sponsor")]),
  card("c4", "Cut costs", "Objective", [ref("u-ben", "Ben Olsen", "responsible")]),
  card("c5", "Kubernetes", "Platform", [ref("u-pia", "Pia Holm", "responsible")]),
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
  filterValueGetter?: (p: { data?: unknown }) => unknown;
};
const col = (id: string) => gridStub.colDef(id) as Col | undefined;
const rowNames = () => gridStub.rows().map((r: { name: string }) => r.name);
const byId = (id: string) => CARDS.find((c) => c.id === id);

describe("stakeholder columns across card types", () => {
  it("builds one column per role key with no type, none switched on by default or by Reset", async () => {
    renderInventory();
    await waitFor(() =>
      expect(screen.getByTestId("offered-roles")).toHaveTextContent("responsible,sponsor,techOwner"),
    );
    await waitFor(() => expect(col("stakeholder_sponsor")).toBeDefined());
    expect(col("stakeholder_responsible")!.headerName).toBe("Stakeholders: Responsible");
    // The tooltip lists the types that have the role when there are several.
    expect(col("stakeholder_responsible")!.headerTooltip).toBe(
      "Owns it\nCard types with this role: Application, Objective, Platform",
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
    // c3 still carries a leftover sponsor ref: only the type gate blanks it,
    // for the cell and for the column filter alike.
    expect(byId("c3")!.stakeholders).toHaveLength(1);
    expect(col("stakeholder_sponsor")!.valueGetter!({ data: byId("c3") })).toEqual([]);
    expect(col("stakeholder_sponsor")!.filterValueGetter!({ data: byId("c3") })).toBe("");
    // The gate passes a row of a type with the role.
    expect(col("stakeholder_sponsor")!.filterValueGetter!({ data: byId("c2") })).toBe(
      "Sam Lee; u-sam@example.com",
    );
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

  it("drops a role the by-type answer gives without a string label", async () => {
    const base = vi.mocked(api.get).getMockImplementation()!;
    vi.mocked(api.get).mockImplementation((path: string, opts?: unknown) =>
      path.startsWith("/metamodel/stakeholder-roles")
        ? Promise.resolve({
            Application: [{ key: "responsible", label: 7 }, { key: "sponsor", label: "Sponsor" }],
            Objective: [{ key: "responsible", label: null }],
          })
        : (base(path, opts as never) as Promise<unknown>),
    );
    renderInventory();
    // Wait for the settled roles answer: the well-formed role's column.
    await waitFor(() => expect(screen.getByTestId("roles-state")).toHaveTextContent("ready"));
    await waitFor(() => expect(col("stakeholder_sponsor")).toBeDefined());
    expect(col("stakeholder_responsible")).toBeUndefined();
    expect(screen.getByTestId("offered-roles")).toHaveTextContent(/^sponsor$/);
  });

  it("shows the holders of a card whose type the user cannot browse but defines the role", async () => {
    // Objectives are not browsable: the union is Application's (and
    // Platform's) roles; a Cut costs row still reaches the grid (read through
    // a stakeholder role) and shows its Responsible.
    vi.mocked(useAuth).mockReturnValue({
      user: {
        id: "u1",
        email: "reader@test.com",
        display_name: "Reader",
        role: "member",
        permissions: { "inventory.view": true },
        type_permissions: { Objective: { "inventory.view": false } },
      },
      loading: false,
    } as never);
    const { unmount } = renderInventory();
    await waitFor(() =>
      expect(screen.getByTestId("offered-roles")).toHaveTextContent("responsible,sponsor,techOwner"),
    );
    await waitFor(() => expect(col("stakeholder_responsible")).toBeDefined());
    expect(col("stakeholder_responsible")!.headerTooltip).toBe(
      "Owns it\nCard types with this role: Application, Platform",
    );
    const value = col("stakeholder_responsible")!.valueGetter!({ data: byId("c4") });
    expect((value as { user_id: string }[]).map((r) => r.user_id)).toEqual(["u-ben"]);
    expect(col("stakeholder_responsible")!.filterValueGetter!({ data: byId("c4") })).toBe(
      "Ben Olsen; u-ben@example.com",
    );
    // And the filter keeps it: its type defines the role.
    unmount();
    renderInventory("/inventory?stakeholder_responsible=u-ben");
    await waitFor(() => expect(rowNames()).toEqual(["Cut costs"]));
  });
});

describe("the Stakeholders facet", () => {
  it("offers the people holding each role on the loaded cards", async () => {
    renderInventory();
    await waitFor(() =>
      expect(sidebar.facets.map((f) => f.roleKey)).toEqual(["responsible", "sponsor", "techOwner"]),
    );
    await waitFor(() =>
      expect(sidebar.facets[0].options.map((o) => o.label)).toEqual([
        "Anna Berg",
        "Ben Olsen",
        "Pia Holm",
      ]),
    );
    // Olga's sponsor ref sits on an Objective, a type without the role.
    expect(sidebar.facets[1].options.map((o) => o.label)).toEqual(["Sam Lee"]);
  });

  it("with several types selected, offers only holders on cards of those types", async () => {
    renderInventory();
    await waitFor(() => expect(sidebar.facets[0]?.options).toHaveLength(3));
    fireEvent.click(screen.getByTestId("select-app-objective"));
    // Platform is not selected: Pia (and its techOwner role) drop out.
    await waitFor(() =>
      expect(sidebar.facets.map((f) => f.roleKey)).toEqual(["responsible", "sponsor"]),
    );
    expect(sidebar.facets[0].options.map((o) => o.label)).toEqual(["Anna Berg", "Ben Olsen"]);
    expect(rowNames()).toEqual(["SAP ERP", "CRM", "Grow", "Cut costs"]);
  });

  it("a person pick never keeps a card whose type lacks the role, leftover or not", async () => {
    renderInventory("/inventory?stakeholder_sponsor=u-old");
    await waitFor(() => expect(screen.getByTestId("roles-state")).toHaveTextContent("ready"));
    await waitFor(() => expect(gridStub.rows()).toHaveLength(0));
    // The pick stays visible (as a stale option), never silently dropped.
    expect(sidebar.facets[1].options).toEqual([
      { key: "u-sam", label: "Sam Lee" },
      { key: "u-old", label: "Olga Ward" },
    ]);
  });

  it("de-duplicates a repeated URL value and ignores an empty role or value", async () => {
    renderInventory(
      "/inventory?stakeholder_responsible=u-anna&stakeholder_responsible=u-anna&stakeholder_=u-ben&stakeholder_sponsor=",
    );
    await waitFor(() => expect(rowNames()).toEqual(["SAP ERP"]));
    expect(sidebar.filters?.stakeholders).toEqual({ responsible: ["u-anna"] });
  });

  it("keeps and shows a URL pick when the roles request fails, without applying it", async () => {
    const base = vi.mocked(api.get).getMockImplementation()!;
    vi.mocked(api.get).mockImplementation((path: string, opts?: unknown) =>
      path.startsWith("/metamodel/stakeholder-roles")
        ? Promise.reject(new Error("boom"))
        : (base(path, opts as never) as Promise<unknown>),
    );
    renderInventory("/inventory?stakeholder_responsible=u-anna");
    await waitFor(() => expect(screen.getByTestId("roles-state")).toHaveTextContent("failed"));
    await waitFor(() => expect(gridStub.rows()).toHaveLength(5));
    expect(sidebar.facets).toEqual([]);
    // Still stored (and so shown, counted and saved by the sidebar).
    expect(sidebar.filters?.stakeholders).toEqual({ responsible: ["u-anna"] });
  });

  it("reports a failed single-type roles request too", async () => {
    const base = vi.mocked(api.get).getMockImplementation()!;
    vi.mocked(api.get).mockImplementation((path: string, opts?: unknown) =>
      path.startsWith("/stakeholder-roles")
        ? Promise.reject(new Error("boom"))
        : (base(path, opts as never) as Promise<unknown>),
    );
    renderInventory("/inventory?type=Application&stakeholder_responsible=u-anna");
    await waitFor(() => expect(screen.getByTestId("roles-state")).toHaveTextContent("failed"));
    await waitFor(() => expect(rowNames()).toEqual(["SAP ERP", "CRM"]));
    expect(sidebar.filters?.stakeholders).toEqual({ responsible: ["u-anna"] });
  });

  it("hands the sidebar every known role, for the label of a pick not offered", async () => {
    renderInventory("/inventory?type=Application");
    await waitFor(() => expect(screen.getByTestId("roles-state")).toHaveTextContent("ready"));
    expect(sidebar.knownRoles.map((r) => r.key)).toEqual(["responsible", "sponsor"]);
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

/** A promise the test settles by hand. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** `api.get` answering `/stakeholder-roles?type_key=Application` with `answer`. */
function withApplicationRoles(answer: Promise<unknown>) {
  const base = vi.mocked(api.get).getMockImplementation()!;
  vi.mocked(api.get).mockImplementation((path: string, opts?: unknown) =>
    path.startsWith("/stakeholder-roles?type_key=Application")
      ? answer
      : (base(path, opts as never) as Promise<unknown>),
  );
}

describe("the stakeholder deep link and persisted filters", () => {
  it("reads only stakeholder_ params as picks", async () => {
    renderInventory("/inventory?show_archived=false&stakeholder_responsible=u-anna");
    await waitFor(() => expect(rowNames()).toEqual(["SAP ERP"]));
    expect(sidebar.filters?.stakeholders).toEqual({ responsible: ["u-anna"] });
  });

  it("keeps the persisted picks for a link that carries no filter", async () => {
    localStorage.setItem(
      "turboea_inventory",
      JSON.stringify({ filters: { stakeholders: { responsible: ["u-anna"] } } }),
    );
    renderInventory("/inventory?utm_source=mail");
    await waitFor(() => expect(rowNames()).toEqual(["SAP ERP"]));
    expect(sidebar.filters?.stakeholders).toEqual({ responsible: ["u-anna"] });
  });

  it("lets a rel_ link replace the persisted picks", async () => {
    localStorage.setItem(
      "turboea_inventory",
      JSON.stringify({ filters: { stakeholders: { responsible: ["u-anna"] } } }),
    );
    renderInventory("/inventory?rel_relAppToObj=Grow");
    await waitFor(() => expect(sidebar.filters?.relations).toEqual({ relAppToObj: ["Grow"] }));
    expect(sidebar.filters?.stakeholders).toEqual({});
  });
});

describe("the stakeholder roles behind the facet and the columns", () => {
  it("ignores the roles of a type the user has already left, answered or failed", async () => {
    for (const settle of ["resolve", "reject"] as const) {
      const late = deferred<unknown>();
      withApplicationRoles(late.promise);
      const { unmount } = renderInventory("/inventory?type=Application");
      await waitFor(() => expect(screen.getByTestId("roles-state")).toHaveTextContent("loading"));
      fireEvent.click(screen.getByTestId("select-objective"));
      await waitFor(() => expect(screen.getByTestId("roles-state")).toHaveTextContent("ready"));
      expect(screen.getByTestId("offered-roles")).toHaveTextContent(/^responsible$/);
      await act(async () => {
        if (settle === "resolve") late.resolve(ROLES_BY_TYPE.Application);
        else late.reject(new Error("boom"));
        await late.promise.catch(() => undefined);
      });
      // Objective's own answer stands.
      expect(screen.getByTestId("roles-state")).toHaveTextContent("ready");
      expect(screen.getByTestId("offered-roles")).toHaveTextContent(/^responsible$/);
      expect(sidebar.roles).toHaveLength(1);
      unmount();
    }
  });

  it("offers no role when the single type's answer is not a list", async () => {
    withApplicationRoles(Promise.resolve({ detail: "odd" }));
    renderInventory("/inventory?type=Application");
    await waitFor(() => expect(screen.getByTestId("roles-state")).toHaveTextContent("ready"));
    expect(sidebar.roles).toEqual([]);
    expect(sidebar.facets).toEqual([]);
  });

  it("reads as loading until the roles across types are answered", async () => {
    const pending = deferred<unknown>();
    const base = vi.mocked(api.get).getMockImplementation()!;
    vi.mocked(api.get).mockImplementation((path: string, opts?: unknown) =>
      path.startsWith("/metamodel/stakeholder-roles")
        ? pending.promise
        : (base(path, opts as never) as Promise<unknown>),
    );
    renderInventory("/inventory?stakeholder_responsible=u-anna");
    // The cards are in; the pick waits for the roles that say where it applies.
    await waitFor(() => expect(gridStub.rows()).toHaveLength(5));
    expect(screen.getByTestId("roles-state")).toHaveTextContent("loading");
    await act(async () => {
      pending.resolve(ROLES_BY_TYPE);
      await pending.promise;
    });
    await waitFor(() => expect(screen.getByTestId("roles-state")).toHaveTextContent("ready"));
    await waitFor(() => expect(rowNames()).toEqual(["SAP ERP"]));
  });

  it("applies a pick with one type selected, over that type's own roles", async () => {
    renderInventory("/inventory?type=Application&stakeholder_responsible=u-anna");
    await waitFor(() => expect(screen.getByTestId("roles-state")).toHaveTextContent("ready"));
    await waitFor(() => expect(rowNames()).toEqual(["SAP ERP"]));
    expect(sidebar.facets.map((f) => [f.roleKey, f.options.map((o) => o.label)])).toEqual([
      ["responsible", ["Anna Berg"]],
      ["sponsor", ["Sam Lee"]],
    ]);
  });

  it("hands the sidebar every role across types, each labelled by its first definition", async () => {
    renderInventory();
    await waitFor(() => expect(screen.getByTestId("roles-state")).toHaveTextContent("ready"));
    await waitFor(() => expect(sidebar.knownRoles).toHaveLength(3));
    expect(sidebar.knownRoles.map((r) => [r.key, r.label])).toEqual([
      ["responsible", "Responsible"],
      ["sponsor", "Executive Sponsor"],
      ["techOwner", "Technical Owner"],
    ]);
  });
});

describe("the facet's people", () => {
  it("names a holder from the user list when the card's ref carries no name", async () => {
    const base = vi.mocked(api.get).getMockImplementation()!;
    const nameless = { ...ref("u-anna", "", "responsible"), user_display_name: null };
    vi.mocked(api.get).mockImplementation((path: string, opts?: unknown) => {
      if (path.startsWith("/users")) {
        return Promise.resolve([{ id: "u-anna", display_name: "Anna Berg" }]);
      }
      if (path.startsWith("/cards")) {
        const items = [
          card("c1", "SAP ERP", "Application", [nameless]),
          // A card the payload sent without its stakeholders.
          { ...card("c2", "CRM", "Application"), stakeholders: undefined },
        ];
        return Promise.resolve({ items, total: items.length, page: 1, page_size: 500 });
      }
      return base(path, opts as never) as Promise<unknown>;
    });
    renderInventory("/inventory?type=Application");
    await waitFor(() => expect(rowNames()).toEqual(["SAP ERP", "CRM"]));
    await waitFor(() =>
      expect(sidebar.facets.find((f) => f.roleKey === "responsible")?.options).toEqual([
        { key: "u-anna", label: "Anna Berg" },
      ]),
    );
  });

  it("labels a picked person nobody knows as no longer assigned", async () => {
    renderInventory("/inventory?stakeholder_responsible=u-ghost");
    await waitFor(() =>
      expect(sidebar.facets.find((f) => f.roleKey === "responsible")?.options).toContainEqual({
        key: "u-ghost",
        label: "No longer assigned",
      }),
    );
  });
});

describe("a stakeholder column's value", () => {
  it("is the row's holders of that role, and empty without any", async () => {
    renderInventory();
    await waitFor(() => expect(col("stakeholder_responsible")).toBeDefined());
    const value = col("stakeholder_responsible")!.valueGetter!;
    const twoRoles = card("cx", "Both", "Application", [
      ref("u-anna", "Anna Berg", "responsible"),
      ref("u-sam", "Sam Lee", "sponsor"),
    ]);
    expect((value({ data: twoRoles }) as { user_id: string }[]).map((r) => r.user_id)).toEqual([
      "u-anna",
    ]);
    expect(value({ data: { ...card("cy", "None", "Application"), stakeholders: undefined } })).toEqual(
      [],
    );
    // A card of a type the roles answer does not list has no such role.
    const unlisted = card("cz", "Elsewhere", "Initiative", [ref("u-anna", "Anna Berg", "responsible")]);
    expect(value({ data: unlisted })).toEqual([]);
  });
});
