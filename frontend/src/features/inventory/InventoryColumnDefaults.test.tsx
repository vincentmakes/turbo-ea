/**
 * The inventory's default column set must wait for the card type it describes.
 *
 * The defaults ("every field, relation and stakeholder column") are derived
 * from the metamodel and from the type's stakeholder roles, and both can land
 * after the page's first render. Taking them too early left a grid with the
 * core columns only, and saved that set to the browser, so it stuck on every
 * later visit. The metamodel hook is mocked here so each test decides when it
 * answers; the roles are held back the same way.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import InventoryPage from "./InventoryPage";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn() },
  ApiError: class extends Error {},
  isAbortError: () => false,
}));
vi.mock("@/hooks/useMetamodel", () => ({ useMetamodel: vi.fn() }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: vi.fn() }));
vi.mock("ag-grid-react", () => import("@/test/agGridStub").then((m) => m.agGridReactModule()));
// The sidebar owns the type facet, the column picker and the saved views; the
// stand-in drives the same callbacks, in the same order, as the real one.
vi.mock("./InventoryFilterSidebar", async () => {
  const actual =
    await vi.importActual<typeof import("./InventoryFilterSidebar")>("./InventoryFilterSidebar");
  type Props = {
    filters: { types: string[] };
    selectedColumns: Set<string>;
    onFiltersChange: (f: unknown) => void;
    onSelectedColumnsChange: (cols: Set<string>, opts?: { fromView?: boolean }) => void;
  };
  return {
    ...actual,
    default: ({ filters, selectedColumns, onFiltersChange, onSelectedColumnsChange }: Props) => (
      <>
        {["Application", "Plain"].map((key) => (
          <button key={key} onClick={() => onFiltersChange({ ...filters, types: [key] })}>
            {`Type ${key}`}
          </button>
        ))}
        <button
          onClick={() => {
            const next = new Set(selectedColumns);
            next.add("meta_created_at");
            next.delete("core_alias");
            onSelectedColumnsChange(next);
          }}
        >
          Pick column
        </button>
        <button
          onClick={() => {
            onFiltersChange({ ...filters, types: ["Application"] });
            onSelectedColumnsChange(new Set(["core_type", "core_name", "attr_vendor"]), {
              fromView: true,
            });
          }}
        >
          Apply view
        </button>
        <button onClick={() => onSelectedColumnsChange(new Set(), { fromView: true })}>
          Apply view without columns
        </button>
      </>
    ),
  };
});
vi.mock("@/components/CreateCardDialog", () => ({ default: () => null }));
vi.mock("./ImportDialog", () => ({ default: () => null }));
vi.mock("./RelationCellPopover", () => ({ default: () => null }));
vi.mock("@/components/CardDetailSidePanel", () => ({ default: () => null }));

import { api } from "@/api/client";
import { AgGridReact } from "ag-grid-react";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useAuth } from "@/hooks/useAuth";
import { makeCardType, makeField, makeRelationType, makeSection } from "@/test/fixtures/metamodel";
import { CORE_COLUMN_KEYS } from "./InventoryFilterSidebar";
import { relationColumnId } from "./relationColumns";

const LS_KEY = "turboea_inventory";

const TYPES = [
  makeCardType({
    key: "Application",
    fields_schema: [makeSection({ fields: [makeField({ key: "vendor" })] })],
  }),
  makeCardType({ key: "ITComponent" }),
  // Nothing beyond the core columns: no field, no relation, no role.
  makeCardType({ key: "Plain", fields_schema: [] }),
];
const RELATION_TYPES = [
  makeRelationType({
    key: "appToItc",
    source_type_key: "Application",
    target_type_key: "ITComponent",
  }),
];
const TYPE_COLUMNS = ["attr_vendor", relationColumnId(RELATION_TYPES[0], true), "stakeholder_owner"];

const loaded = {
  types: TYPES,
  relationTypes: RELATION_TYPES,
  loading: false,
} as unknown as ReturnType<typeof useMetamodel>;
const unloaded = { types: [], relationTypes: [], loading: true } as unknown as ReturnType<
  typeof useMetamodel
>;

/** The stakeholder-roles answer, held back until a test settles it. */
let roles: PromiseWithResolvers<unknown>;
let saves: string[][];

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.clear();
  roles = Promise.withResolvers();
  vi.mocked(useMetamodel).mockReturnValue(unloaded);
  vi.mocked(useAuth).mockReturnValue({
    user: { id: "u1", email: "a@b.c", display_name: "A", role: "admin", permissions: { "*": true } },
    loading: false,
  } as unknown as ReturnType<typeof useAuth>);
  vi.mocked(api.get).mockImplementation((path: string) => {
    if (path.startsWith("/cards")) {
      return Promise.resolve({ items: [], total: 0, page: 1, page_size: 500 });
    }
    if (path.startsWith("/stakeholder-roles?type_key=Plain")) return Promise.resolve([]);
    if (path.startsWith("/stakeholder-roles?")) return roles.promise as Promise<never>;
    return Promise.resolve([]);
  });
  // Every column set that ever reached the browser's storage, in order.
  saves = [];
  const setItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    if (key === LS_KEY) saves.push(JSON.parse(value).columns);
    setItem.call(this, key, value);
  });
});

const page = (path: string) => (
  <MemoryRouter initialEntries={[path]}>
    <InventoryPage />
  </MemoryRouter>
);

/** Opens the page; `loadMetamodel` lets the metamodel answer afterwards. */
function open(path: string) {
  const view = render(page(path));
  return {
    ...view,
    loadMetamodel: () => {
      vi.mocked(useMetamodel).mockReturnValue(loaded);
      view.rerender(page(path));
    },
  };
}

const answerRoles = () =>
  act(async () => roles.resolve([{ key: "owner", label: "Owner", color: "#000" }]));

type GridColumn = { colId?: string; field?: string; hide?: boolean };
/** The columns the grid was last given, shown or not. */
const columns = () =>
  (vi.mocked(AgGridReact).mock.lastCall![0] as { columnDefs: GridColumn[] }).columnDefs;
const idOf = (c: GridColumn) => (c.colId ?? c.field)!;
/** The ids of the columns the grid shows. */
const shown = () => columns().filter((c) => !c.hide).map(idOf);

/** What the next visit would read back. */
const stored = () => new Set(JSON.parse(localStorage.getItem(LS_KEY)!).columns as string[]);
const ALL = new Set([...CORE_COLUMN_KEYS, ...TYPE_COLUMNS]);

describe("InventoryPage default columns on a cold load", () => {
  it("shows and saves the type's columns when the metamodel and roles arrive late", async () => {
    const { loadMetamodel } = open("/inventory?type=Application");
    expect(shown()).not.toContain("attr_vendor");

    loadMetamodel();
    await waitFor(() => expect(shown()).toEqual(expect.arrayContaining(TYPE_COLUMNS.slice(0, 2))));
    await answerRoles();

    await waitFor(() => expect(shown()).toEqual(expect.arrayContaining(TYPE_COLUMNS)));
    await waitFor(() => expect(stored()).toEqual(ALL));
    // Nothing short of the whole set was ever saved, so leaving mid-load is safe.
    const truncated = saves.filter((cols) => cols.length > 0 && cols.length < ALL.size);
    expect(truncated).toEqual([]);
  });

  it("does the same when the roles answer before the metamodel", async () => {
    const { loadMetamodel } = open("/inventory?type=Application");
    await answerRoles();
    expect(stored()).toEqual(new Set());

    loadMetamodel();
    await waitFor(() => expect(stored()).toEqual(ALL));
    expect(shown()).toEqual(expect.arrayContaining(TYPE_COLUMNS));
  });

  it("recovers on the next visit when the page is left before the metamodel answers", async () => {
    const first = open("/inventory?type=Application");
    await answerRoles();
    first.unmount();

    open("/inventory?type=Application").loadMetamodel();
    await waitFor(() => expect(stored()).toEqual(ALL));
    expect(shown()).toEqual(expect.arrayContaining(TYPE_COLUMNS));
  });

  it("shows the fields but saves nothing when the roles cannot be read", async () => {
    open("/inventory?type=Application").loadMetamodel();
    await act(async () => roles.reject(new Error("boom")));

    await waitFor(() => expect(shown()).toEqual(expect.arrayContaining(TYPE_COLUMNS.slice(0, 2))));
    expect(stored()).toEqual(new Set());
  });

  it("settles on the core columns for a type that has nothing else", async () => {
    open("/inventory?type=Plain").loadMetamodel();
    await waitFor(() => expect(stored()).toEqual(new Set(CORE_COLUMN_KEYS)));
  });

  it("saves nothing for a type the metamodel does not know", async () => {
    open("/inventory?type=Ghost").loadMetamodel();
    await answerRoles();
    await waitFor(() => expect(shown()).toContain("stakeholder_owner"));
    expect(stored()).toEqual(new Set());
  });

  it("settles a selection of several types, which has no roles of its own to wait for", async () => {
    localStorage.setItem(
      LS_KEY,
      JSON.stringify({ filters: { types: ["Application", "ITComponent"], search: "" } }),
    );
    open("/inventory").loadMetamodel();
    await waitFor(() => expect(stored()).toEqual(new Set(CORE_COLUMN_KEYS)));
  });

  it("saves nothing while the metamodel knows only some of the selected types", async () => {
    localStorage.setItem(
      LS_KEY,
      JSON.stringify({ filters: { types: ["Application", "Ghost"], search: "" } }),
    );
    open("/inventory").loadMetamodel();
    await waitFor(() => expect(shown()).toContain("core_tags"));
    await answerRoles();
    expect(stored()).toEqual(new Set());
  });

  it("never touches the columns a returning user has saved", async () => {
    const mine = ["core_type", "core_name", "meta_created_at"];
    localStorage.setItem(LS_KEY, JSON.stringify({ columns: mine, coreTagsMerged: true }));
    const { loadMetamodel } = open("/inventory?type=Application");
    loadMetamodel();
    await answerRoles();

    await waitFor(() => expect(columns().map(idOf)).toContain("stakeholder_owner"));
    expect(shown().sort()).toEqual([...mine].sort());
    expect(saves.map((cols) => new Set(cols))).toEqual(saves.map(() => new Set(mine)));
  });
});

describe("InventoryPage default columns and the user's own choices", () => {
  it("fills in the type picked in the sidebar on a later visit, after one without a type", async () => {
    // Only the two locked columns show with no type selected; saving them as
    // if they were a choice hid every other column from then on.
    const first = open("/inventory");
    first.loadMetamodel();
    expect(stored()).toEqual(new Set());
    first.unmount();

    open("/inventory").loadMetamodel();
    await userEvent.click(screen.getByText("Type Application"));
    await answerRoles();
    await waitFor(() => expect(stored()).toEqual(ALL));
  });

  it("keeps a column ticked while the defaults are still loading", async () => {
    const { loadMetamodel } = open("/inventory?type=Application");
    await userEvent.click(screen.getByText("Pick column"));
    loadMetamodel();
    await answerRoles();

    await waitFor(() => expect(columns().map(idOf)).toContain("stakeholder_owner"));
    expect(shown()).toContain("meta_created_at");
    expect(shown()).not.toContain("core_alias");
    expect(stored()).toContain("meta_created_at");
  });

  it("keeps the columns of a view applied before any type was selected", async () => {
    open("/inventory").loadMetamodel();
    await userEvent.click(screen.getByText("Apply view"));
    await answerRoles();

    await waitFor(() => expect(columns().map(idOf)).toContain("stakeholder_owner"));
    expect(stored()).toEqual(new Set(["core_type", "core_name", "attr_vendor"]));
  });

  it("saves a column ticked with no type selected, then gives the first type its defaults", async () => {
    open("/inventory").loadMetamodel();
    await userEvent.click(screen.getByText("Pick column"));
    await waitFor(() => expect(stored()).toContain("meta_created_at"));

    await userEvent.click(screen.getByText("Type Application"));
    // Half-built defaults are not the user's choice: nothing is saved yet.
    await waitFor(() => expect(stored()).toEqual(new Set()));
    await answerRoles();
    await waitFor(() => expect(stored()).toEqual(ALL));
  });

  it("still gives the type its defaults after a view that names no column", async () => {
    const { loadMetamodel } = open("/inventory?type=Application");
    await userEvent.click(screen.getByText("Apply view without columns"));
    loadMetamodel();
    await answerRoles();
    await waitFor(() => expect(stored()).toEqual(ALL));
  });

  it("keeps a returning user's columns when they tick one and then pick a type", async () => {
    localStorage.setItem(
      LS_KEY,
      JSON.stringify({ columns: ["core_type", "core_name", "core_path"], coreTagsMerged: true }),
    );
    open("/inventory").loadMetamodel();
    await userEvent.click(screen.getByText("Pick column"));
    await userEvent.click(screen.getByText("Type Application"));
    await answerRoles();

    await waitFor(() => expect(columns().map(idOf)).toContain("stakeholder_owner"));
    expect(stored()).toEqual(new Set(["core_type", "core_name", "core_path", "meta_created_at"]));
  });

  it("keeps the first type's complete defaults when another type is picked", async () => {
    open("/inventory?type=Application").loadMetamodel();
    await answerRoles();
    await waitFor(() => expect(stored()).toEqual(ALL));

    await userEvent.click(screen.getByText("Type Plain"));
    await waitFor(() => expect(columns().map(idOf)).not.toContain("attr_vendor"));
    expect(stored()).toEqual(ALL);
  });
});
