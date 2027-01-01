/**
 * Inventory page workflows: mass edit, archive / delete / restore, client-side
 * filtering, URL and preference handling, the column definitions the grid is
 * handed, the grid event handlers, and the toolbar chrome on desktop and mobile.
 *
 * A sibling of `InventoryPage.test.tsx`, built on the shared kit: the grid is
 * the `@/test/agGridStub` stand-in, the API is `@/test/apiMock`, the singleton
 * hooks read `@/test/hooks`. The filter sidebar and the dialogs the page
 * delegates to are stubbed with escape hatches that call the page's own
 * callbacks, so every assertion here is about what the PAGE does with them.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactElement } from "react";
import { render, screen, waitFor, within, act, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useParams } from "react-router";

import InventoryPage, {
  buildInventoryFacetBindings,
  currentFieldValue,
  isInventoryFillable,
} from "./InventoryPage";
import { EMPTY_VALUE, type Filters } from "./InventoryFilterSidebar";
import { mockApi } from "@/test/apiMock";
import { hookState, withMetamodel } from "@/test/hooks";
import { gridStub } from "@/test/agGridStub";
import { expectDisplayTextContract } from "@/test/displayTextContract";
import { registerExtension, resetExtensionHost, UI_SDK_VERSION } from "@/lib/extensionHost";
import { setViewportWidth } from "@/test/matchMedia";
import { installClipboard } from "@/test/dom";
import { makeUser } from "@/test/render";
import {
  APPLICATION_TYPE,
  CARDS,
  CARD_IDS,
  CARD_TYPES,
  ADMIN_USER,
  HOSTING_GROUP,
  MEMBER_USER,
  RELATION_TYPES,
  RISK_GROUP,
  TAG_GROUPS,
  USERS,
  VIEWER_USER,
  cardById,
  cardPage,
  makeCard,
  makeCardType,
  makeField,
  makeOption,
  makeRelationType,
  makeSection,
} from "@/test/fixtures/metamodel";
import { exportCurrentViewToExcel, exportToExcel } from "./excelExport";
import { ExportCellTooLongError } from "./excelCellLimit";
import type { Card } from "@/types";
import { createTheme } from "@mui/material/styles";
import i18n from "@/i18n";
import * as dateFormatModule from "@/hooks/useDateFormat";
import { APPROVAL_STATUS_COLORS, STATUS_CHIP_COLORS, STATUS_COLORS } from "@/theme/tokens";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

/**
 * Values the stubbed sidebar / pickers hand back to the page. `vi.mock`
 * factories are hoisted, so this lives in `vi.hoisted` and the tests set it
 * right before clicking the matching escape-hatch button.
 */
const holder = vi.hoisted(() => ({
  filters: {} as Record<string, unknown>,
  groupBy: null as string | null,
  groupTree: false,
  groupTreeLevel: null as number | null,
  columnState: null as unknown,
  columnFilters: null as Record<string, unknown> | null,
  columns: null as Set<string> | null,
  tagIds: [] as string[],
  cardPick: null as { id: string; name: string; type: string } | null,
}));

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/hooks/useAuth", () => import("@/test/hooks").then((m) => m.useAuthModule()));
vi.mock("@/hooks/useDateFormat", () => import("@/test/hooks").then((m) => m.useDateFormatModule()));
vi.mock("@/hooks/useCurrency", () => import("@/test/hooks").then((m) => m.useCurrencyModule()));
vi.mock("@/hooks/useCalculatedFields", () =>
  import("@/test/hooks").then((m) => m.useCalculatedFieldsModule()),
);
vi.mock("ag-grid-react", () => import("@/test/agGridStub").then((m) => m.agGridReactModule()));

// Only the component is stubbed; the module's constants and helpers stay real
// because the page derives its default column set from them.
vi.mock("./InventoryFilterSidebar", async () => {
  const actual =
    await vi.importActual<typeof import("./InventoryFilterSidebar")>("./InventoryFilterSidebar");
  return {
    ...actual,
    default: (props: any) => (
      <div
        data-testid="filter-sidebar"
        data-collapsed={String(props.collapsed)}
        data-group-by={props.groupBy ?? ""}
        data-group-tree={String(props.groupTree)}
        data-group-tree-level={props.groupTreeLevel ?? ""}
        data-tag-groups={props.tagGroups.length}
        data-stakeholder-roles={props.stakeholderRoles.length}
        data-rel-types={props.allRelevantRelTypes.map((rt: any) => rt.key).join(",")}
        data-column-filter-model={JSON.stringify(props.columnFilterModel ?? null)}
      >
        <button
          data-testid="apply-filters"
          onClick={() => props.onFiltersChange({ ...props.filters, ...holder.filters })}
        />
        <button data-testid="set-group-by" onClick={() => props.onGroupByChange(holder.groupBy)} />
        <button
          data-testid="set-group-tree"
          onClick={() => props.onGroupTreeChange(holder.groupTree)}
        />
        <button
          data-testid="set-group-tree-level"
          onClick={() => props.onGroupTreeLevelChange(holder.groupTreeLevel)}
        />
        <button
          data-testid="apply-column-state"
          onClick={() => props.onApplyColumnState(holder.columnState)}
        />
        <button
          data-testid="apply-column-filters"
          onClick={() => props.onApplyColumnFilters(holder.columnFilters)}
        />
        <button data-testid="set-columns" onClick={() => props.onSelectedColumnsChange(holder.columns)} />
        <button data-testid="reset-columns" onClick={() => props.onResetColumns()} />
        <button data-testid="toggle-collapse" onClick={() => props.onToggleCollapse()} />
      </div>
    ),
  };
});

vi.mock("@/components/CreateCardDialog", () => ({
  default: ({ open, onClose, onCreate, initialType }: any) =>
    open ? (
      <div data-testid="create-dialog" data-initial-type={initialType ?? ""}>
        <button
          data-testid="create-submit"
          onClick={() => onCreate({ type: "Application", name: "Brand New" })}
        />
        <button data-testid="create-close" onClick={onClose} />
      </div>
    ) : null,
}));

vi.mock("./ImportDialog", () => ({
  default: ({ open, onClose, onComplete, preSelectedType }: any) =>
    open ? (
      <div data-testid="import-dialog" data-type={preSelectedType ?? ""}>
        <button data-testid="import-complete" onClick={onComplete} />
        <button data-testid="import-close" onClick={onClose} />
      </div>
    ) : null,
}));

vi.mock("./RelationCellPopover", () => ({
  default: ({ open, onClose, cardId, cardName, relationTypes, isSource, onRelationsChanged }: any) =>
    open ? (
      <div
        data-testid="relation-popover"
        data-card-id={cardId}
        data-card-name={cardName}
        data-rel-types={relationTypes.map((rt: any) => rt.key).join(",")}
        data-is-source={String(isSource)}
      >
        <button data-testid="relation-popover-changed" onClick={onRelationsChanged} />
        <button data-testid="relation-popover-close" onClick={onClose} />
      </div>
    ) : null,
}));

vi.mock("@/components/CardDetailSidePanel", () => ({
  default: ({ cardId, open, onClose }: any) =>
    open ? (
      <div data-testid="card-preview" data-card-id={cardId}>
        <button data-testid="preview-close" onClick={onClose} />
      </div>
    ) : null,
}));

// The pickers inside the mass-edit dialog are real components elsewhere; here
// they only need to hand the page a choice.
vi.mock("@/components/TagPicker", () => ({
  default: ({ value, onChange, label }: any) => (
    <div data-testid="tag-picker" data-value={(value ?? []).join(",")} data-label={label}>
      <button data-testid="pick-tags" onClick={() => onChange(holder.tagIds)} />
    </div>
  ),
}));

vi.mock("@/components/CardPicker", () => ({
  default: ({ onChange, label, excludeIds }: any) => (
    <div
      data-testid="card-picker"
      data-label={label}
      data-exclude={Array.from(excludeIds ?? []).join(",")}
    >
      <button data-testid="pick-card" onClick={() => onChange(holder.cardPick)} />
    </div>
  ),
}));

// CardLogoMenu (real) renders this picker; it is not under test here.
vi.mock("@/components/BrandIconPicker", () => ({ default: () => null }));

vi.mock("./excelExport", () => ({
  exportToExcel: vi.fn(),
  exportCurrentViewToExcel: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const ERP = cardById(CARD_IDS.erp);
const CRM = cardById(CARD_IDS.crm);
const ERP_ARCHIVED = cardById(CARD_IDS.erpArchived);
const POSTGRES = cardById(CARD_IDS.postgres);
const LINUX = cardById(CARD_IDS.linux);
const ON_PREM = HOSTING_GROUP.tags[0];
const CLOUD = HOSTING_GROUP.tags[1];

/** A third Application: a child of ERP, with the free-text / url / percentage
 * attributes the shared fixture leaves empty. */
const HR: Card = makeCard({
  id: "ca4d0000-0000-4000-8000-000000000014",
  type: "Application",
  name: "HR Portal",
  parent_id: CARD_IDS.erp,
  parent_label: "module",
  attributes: {
    notes: "See https://wiki.example/ledger for details",
    docsUrl: "https://docs.example/hr",
    coverage: 20,
  },
  lifecycle: {},
  created_by: MEMBER_USER.id,
  updated_by: "00000000-0000-4000-8000-00000000ffff",
  created_at: "2026-01-02T03:04:05Z",
  updated_at: "2026-02-03T04:05:06Z",
});

/** A second archived card so bulk delete / restore have two rows to act on. */
const OLD_TOOL: Card = makeCard({
  id: "ca4d0000-0000-4000-8000-000000000023",
  type: "ITComponent",
  name: "Old Tool",
  status: "ARCHIVED",
  archived_at: "2026-01-20T10:00:00Z",
});

const ALL_CARDS: Card[] = [...CARDS, HR, OLD_TOOL];
const APPS = [ERP, CRM, HR];

/** The Application type with a hierarchy-label vocabulary (#1100). */
const APPLICATION_WITH_LABELS = makeCardType({
  ...APPLICATION_TYPE,
  hierarchy_labels: [
    makeOption({ key: "module", label: "Module of" }),
    makeOption({ key: "legacy", label: "Legacy of", hidden: true }),
  ],
});

/** Two types sharing one field set, so the multi-type "common fields" columns exist. */
const FLEET_FIELDS = [
  makeField({
    key: "grade",
    label: "Grade",
    type: "single_select",
    options: [makeOption({ key: "a", label: "Alpha", color: "#111111" })],
  }),
  makeField({
    key: "zones",
    label: "Zones",
    type: "multiple_select",
    options: [makeOption({ key: "n", label: "North" })],
  }),
  makeField({ key: "memo", label: "Memo", type: "text" }),
  makeField({ key: "site", label: "Site", type: "url" }),
  makeField({ key: "pct", label: "Pct", type: "percentage" }),
  makeField({ key: "since", label: "Since", type: "date" }),
  makeField({ key: "gadget", label: "Gadget", type: "ext.acme.gadget" }),
  makeField({ key: "price", label: "Price", type: "cost" }),
  makeField({ key: "fleetOk", label: "Fleet OK", type: "boolean" }),
];
const VEHICLE_TYPE = makeCardType({
  key: "Vehicle",
  label: "Vehicle",
  fields_schema: [makeSection({ fields: FLEET_FIELDS })],
});
const VESSEL_TYPE = makeCardType({
  key: "Vessel",
  label: "Vessel",
  fields_schema: [makeSection({ fields: FLEET_FIELDS })],
});
const BUS = makeCard({
  type: "Vehicle",
  name: "Bus",
  attributes: { grade: "a", zones: ["n"], memo: "see https://fleet.example", site: "https://bus.example", pct: 40 },
});
const SHIP = makeCard({ type: "Vessel", name: "Ship", attributes: {} });
/** A Bus child, so the fleet's Path column has an ancestor path to sample. */
const BUS_ANNEX = makeCard({
  type: "Vehicle",
  name: "Bus annex",
  parent_id: BUS.id,
  attributes: {},
});

const STAKEHOLDER_ROLES: Record<string, { key: string; label: string }[]> = {
  Application: [
    { key: "applicationOwner", label: "Application Owner" },
    { key: "technicalApplicationOwner", label: "Technical Application Owner" },
  ],
  ITComponent: [{ key: "technicalOwner", label: "Technical Owner" }],
};

/** A second relation type on the Application → IT Component pair. */
const REL_APP_TO_ITC_HOSTS = makeRelationType({
  key: "relAppToITCHosts",
  label: "is hosted on",
  reverse_label: "hosts",
  source_type_key: "Application",
  target_type_key: "ITComponent",
});

const REL_ERP_HOSTED_LINUX = {
  id: "7e1a0000-0000-4000-8000-000000000002",
  type: "relAppToITCHosts",
  source_id: CARD_IDS.erp,
  target_id: CARD_IDS.linux,
  source: { id: CARD_IDS.erp, type: "Application", name: "ERP Core" },
  target: { id: CARD_IDS.linux, type: "ITComponent", name: "Linux Server" },
};

const REL_ERP_TO_CRM = {
  id: "7e1a0000-0000-4000-8000-000000000003",
  type: "relAppToApp",
  source_id: CARD_IDS.erp,
  target_id: CARD_IDS.crm,
  source: { id: CARD_IDS.erp, type: "Application", name: "ERP Core" },
  target: { id: CARD_IDS.crm, type: "Application", name: "CRM Cloud" },
};

const REL_ERP_PG = {
  id: "7e1a0000-0000-4000-8000-000000000001",
  type: "relAppToITC",
  source_id: CARD_IDS.erp,
  target_id: CARD_IDS.postgres,
  source: { id: CARD_IDS.erp, type: "Application", name: "ERP Core" },
  target: { id: CARD_IDS.postgres, type: "ITComponent", name: "PostgreSQL" },
};

const PREFS_KEY = "turboea_inventory";

/**
 * `MaterialSymbol` renders the icon's ligature name as text, so an icon
 * button's accessible name is "<icon> <label>". The toolbar names are spelled
 * out in full because several dialogs carry an icon-less button of the same
 * label ("Archive", "Delete Permanently"), which the exact string keeps apart.
 */
const BTN = {
  massEdit: "edit Mass Edit",
  archive: "archive Archive",
  restore: "restore Restore",
  deleteForever: "delete_forever Delete Permanently",
  gridEdit: "edit_off Grid Edit",
  editing: "edit Editing",
  importCards: "upload Import",
  create: "add Create",
  exportMenu: "download Export arrow_drop_down",
  clearColumnFilters: "filter_alt_off Clear column filters",
} as const;

// A writable clipboard must exist before the first `userEvent.setup()`, which
// otherwise installs a getter-only property later installs would throw on.
installClipboard();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Answer `GET /cards?…` from a card list, honouring type / status / search. */
function scriptCards(cards: Card[]) {
  mockApi.on("get", /^\/cards\?/, (path) => {
    const q = new URLSearchParams(path.slice(path.indexOf("?") + 1));
    const type = q.get("type");
    const status = q.get("status");
    const search = (q.get("search") ?? "").toLowerCase();
    const items = cards.filter(
      (c) =>
        (type ? type.split(",").includes(c.type) : true) &&
        (status === "ARCHIVED" ? c.status === "ARCHIVED" : c.status !== "ARCHIVED") &&
        (search ? c.name.toLowerCase().includes(search) : true),
    );
    return cardPage(items);
  });
}

function CardPageProbe() {
  const { id } = useParams();
  return <div data-testid="card-page" data-card-id={id} />;
}

function renderInventory(path = "/inventory") {
  const user = userEvent.setup();
  const result = render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/inventory" element={<InventoryPage />} />
        <Route path="/cards/:id" element={<CardPageProbe />} />
      </Routes>
    </MemoryRouter>,
  );
  return { ...result, user };
}

/** Mount a cell renderer's JSX on its own, with the router the Name cell needs. */
/** Hover `el` while its text fits, then while the column cuts it: `title`
 * must be absent first and `text` second. */
function expectTitleOnlyWhenCut(el: HTMLElement, text: string) {
  const measure = (scrollWidth: number, clientWidth: number) => {
    Object.defineProperty(el, "scrollWidth", { configurable: true, value: scrollWidth });
    Object.defineProperty(el, "clientWidth", { configurable: true, value: clientWidth });
  };
  measure(100, 100);
  fireEvent.mouseEnter(el);
  expect(el).not.toHaveAttribute("title");
  measure(300, 100);
  fireEvent.mouseEnter(el);
  expect(el).toHaveAttribute("title", text);
}

function mount(ui: ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

const grid = () => screen.getByTestId("ag-grid");
const rowCount = () => grid().getAttribute("data-row-count");
const prefs = () => JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null");
const cardsCalls = () => mockApi.callsOf("get", /^\/cards\?/);
const lastCardsPath = () => cardsCalls()[cardsCalls().length - 1]?.path ?? "";

async function waitForRows(n: number) {
  await waitFor(() => expect(rowCount()).toBe(String(n)));
}

/** Push a sidebar filter change through the stub, the way a user would. */
async function applyFilters(user: ReturnType<typeof userEvent.setup>, patch: Record<string, unknown>) {
  holder.filters = patch;
  await user.click(screen.getByTestId("apply-filters"));
}

/** Select rows in the stub grid and let the page react. */
function selectRows(rows: Card[]) {
  act(() => {
    gridStub.selectRows(rows);
  });
}

/** Select every loaded row and open the Mass Edit dialog. */
async function openMassEdit(user: ReturnType<typeof userEvent.setup>, rows?: Card[]) {
  selectRows(rows ?? (gridStub.rows() as Card[]));
  await user.click(await screen.findByRole("button", { name: BTN.massEdit }));
  return screen.findByRole("dialog");
}

/** Pick a field in the Mass Edit dialog's first dropdown. */
async function chooseField(user: ReturnType<typeof userEvent.setup>, name: string | RegExp) {
  const dialog = screen.getByRole("dialog");
  await user.click(within(dialog).getAllByRole("combobox")[0]);
  await user.click(await screen.findByRole("option", { name }));
}

async function apply(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /^Apply to/ }));
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  mockApi.reset();
  hookState.reset();
  gridStub.reset();
  localStorage.clear();
  holder.filters = {};
  holder.groupBy = null;
  holder.groupTree = false;
  holder.groupTreeLevel = null;
  holder.columnState = null;
  holder.columnFilters = null;
  holder.columns = null;
  holder.tagIds = [];
  holder.cardPick = null;
  vi.mocked(exportToExcel).mockReset();
  vi.mocked(exportCurrentViewToExcel).mockReset();

  withMetamodel(CARD_TYPES, RELATION_TYPES);
  hookState.auth.user = makeUser();

  mockApi.lenient({});
  mockApi.on("get", "/tag-groups", TAG_GROUPS);
  mockApi.on("get", "/users", USERS);
  mockApi.on("get", /^\/stakeholder-roles/, (path) => {
    const type = new URLSearchParams(path.slice(path.indexOf("?") + 1)).get("type_key") ?? "";
    return STAKEHOLDER_ROLES[type] ?? [];
  });
  mockApi.on("get", /^\/relations\?card_type=/, []);
  mockApi.on("get", /^\/relations\?type=/, []);
  mockApi.on("get", /^\/bookmarks/, []);
  mockApi.on("get", "/settings/archive-retention-days", { days: 30 });
  mockApi.on("get", /^\/eol\/card-status/, { items: {} });
  scriptCards(ALL_CARDS);
});

afterEach(() => {
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// Loading, URL parameters and persisted preferences
// ---------------------------------------------------------------------------

describe("InventoryPage loading and URL parameters", () => {
  it("forwards the server-evaluated facets as request parameters", async () => {
    renderInventory(
      "/inventory?approval_status=APPROVED&show_archived=true&mine=stakeholder&orphaned=true&stale=true",
    );
    await waitFor(() => expect(cardsCalls().length).toBeGreaterThan(0));
    const path = cardsCalls()[0].path;
    expect(path).toContain("approval_status=APPROVED");
    expect(path).toContain("status=ARCHIVED");
    expect(path).toContain("mine=stakeholder");
    expect(path).toContain("orphaned=true");
    expect(path).toContain("stale=true");
    // Archived rows come back, and the Status column exists while they do.
    await waitForRows(2);
    expect(gridStub.colDef("core_status")).toBeDefined();
  });

  it("seeds attribute, relation and tag filters from a deep link", async () => {
    mockApi.on("get", /^\/relations\?card_type=/, [REL_ERP_PG]);
    renderInventory(
      `/inventory?type=Application&attr_businessCriticality=missionCritical&attr_regions=emea&attr_regions=amer&rel_ITComponent=PostgreSQL&tag=${ON_PREM.id}`,
    );
    // Only ERP is mission critical, in EMEA/AMER, linked to PostgreSQL and On-Prem.
    await waitForRows(1);
    expect(prefs().filters.attributes).toMatchObject({
      businessCriticality: ["missionCritical"],
      regions: ["emea", "amer"],
    });
    expect(prefs().filters.tagIds).toEqual([ON_PREM.id]);
  });

  it("seeds a yes/no filter from a deep link as the scalar its select shows", async () => {
    renderInventory("/inventory?type=Application&attr_isCloud=true");
    // Only CRM is cloud hosted (ERP stores false, HR nothing).
    await waitForRows(1);
    expect(gridStub.rows().map((r: any) => r.name)).toEqual(["CRM Cloud"]);
    await waitFor(() => expect(prefs().filters.attributes).toEqual({ isCloud: "true" }));
  });

  it("drops a yes/no deep link carrying both values, showing every card", async () => {
    renderInventory("/inventory?type=Application&attr_isCloud=true&attr_isCloud=false");
    await waitFor(() => expect(prefs().filters.attributes).toEqual({}));
    await waitForRows(3);
  });

  it("matches a two-value yes/no filter against the stored booleans", async () => {
    // No type selected, so nothing normalises the array: the matcher reads it.
    renderInventory("/inventory?attr_isCloud=true&attr_isCloud=false");
    await waitForRows(2);
    expect(gridStub.rows().map((r: any) => r.name).sort()).toEqual(["CRM Cloud", "ERP Core"]);
  });

  it("lets an attribute-only deep link win over the persisted filters", async () => {
    // No type/search/… in the URL: the attr_ key alone marks it as a deep link.
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({ filters: { types: ["ITComponent"], search: "ignored" } }),
    );
    renderInventory("/inventory?attr_businessCriticality=missionCritical");
    await waitFor(() => expect(cardsCalls().length).toBeGreaterThan(0));
    expect(cardsCalls()[0].path).not.toContain("type=");
    expect(cardsCalls()[0].path).not.toContain("search=");
    // Without a selected type the value stays a scalar, applied as a text match.
    await waitFor(() =>
      expect(prefs().filters.attributes).toEqual({ businessCriticality: "missionCritical" }),
    );
    await waitForRows(1);
  });

  it("survives malformed persisted preferences", async () => {
    localStorage.setItem(PREFS_KEY, "{not json");
    renderInventory();
    await waitForRows(ALL_CARDS.filter((c) => c.status !== "ARCHIVED").length);
  });

  it("migrates a column selection saved before core columns were togglable", async () => {
    // No core_* keys and no coreTagsMerged flag: the core set and the Tags
    // column are merged in so the user keeps seeing what they always saw.
    localStorage.setItem(PREFS_KEY, JSON.stringify({ columns: ["attr_coverage"] }));
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    expect(gridStub.colDef("core_tags")?.hide).toBe(false);
    expect(gridStub.colDef("core_lifecycle")?.hide).toBe(false);
    expect(gridStub.colDef("core_type")?.hide).toBe(false);
    expect(gridStub.colDef("attr_coverage")?.hide).toBe(false);
    // Not in the saved set and not a core column: stays hidden.
    expect(gridStub.colDef("attr_notes")?.hide).toBe(true);
    await waitFor(() => expect(prefs().coreTagsMerged).toBe(true));
  });

  it("keeps the Tags column hidden when the migration already ran", async () => {
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({ columns: ["core_type", "core_name"], coreTagsMerged: true }),
    );
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    expect(gridStub.colDef("core_tags")?.hide).toBe(true);
    expect(gridStub.colDef("core_name")?.hide).toBe(false);
  });

  it("carries freezes and order over from a layout saved before they had their own prefs", async () => {
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({
        columnState: [
          { colId: "core_name", pinned: "left", width: 220, hide: false },
          { colId: "core_type", pinned: null, width: 140, hide: false },
        ],
      }),
    );
    renderInventory();
    await waitForRows(ALL_CARDS.filter((c) => c.status !== "ARCHIVED").length);
    expect(gridStub.colDef("core_name")?.pinned).toBe("left");
    const ids = gridStub.colDefs().map((c) => c.colId ?? c.field);
    // Name leads, and precedes Type as the saved layout said; a column the
    // layout never saw (Logo) keeps its natural place next to Name.
    expect(ids[0]).toBe("core_name");
    expect(ids.indexOf("core_name")).toBeLessThan(ids.indexOf("core_type"));
  });

  it("restores a saved sort through the grid's initial state", async () => {
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({ sortModel: [{ colId: "core_name", sort: "desc" }] }),
    );
    renderInventory();
    await waitFor(() => expect(gridStub.lastProps()).not.toBeNull());
    expect(gridStub.lastProps().initialState).toEqual({
      sort: { sortModel: [{ colId: "core_name", sort: "desc" }] },
    });
  });

  it("keeps a persisted search the URL does not carry (#1287)", async () => {
    // Back from a card lands on a bare /inventory: typing never wrote ?search=,
    // so "no param" must not read as "search cleared".
    localStorage.setItem(PREFS_KEY, JSON.stringify({ filters: { types: [], search: "SAP" } }));
    renderInventory();
    await waitFor(() => expect(lastCardsPath()).toContain("search=SAP"));
    expect(prefs().filters.search).toBe("SAP");
  });

  it("opens the create dialog from ?create=true and clears the URL on close", async () => {
    const { user } = renderInventory("/inventory?create=true&type=Application&search=ERP");
    const dialog = await screen.findByTestId("create-dialog");
    expect(dialog).toHaveAttribute("data-initial-type", "Application");
    await waitFor(() => expect(lastCardsPath()).toContain("search=ERP"));
    await user.click(screen.getByTestId("create-close"));
    await waitFor(() => expect(screen.queryByTestId("create-dialog")).toBeNull());
    // Closing clears the URL, but a URL without ?search= is not an instruction
    // to clear the search (#1287): the search and the type filter the page
    // already holds both stay in effect.
    expect(lastCardsPath()).toContain("search=ERP");
    expect(lastCardsPath()).toContain("type=Application");
    expect(prefs().filters.search).toBe("ERP");
  });

  it("creates a card through the dialog and reloads", async () => {
    mockApi.on("post", "/cards", { id: "ca4d0000-0000-4000-8000-0000000000aa" });
    const { user } = renderInventory();
    await waitForRows(ALL_CARDS.filter((c) => c.status !== "ARCHIVED").length);
    const before = cardsCalls().length;
    await user.click(screen.getByRole("button", { name: BTN.create }));
    await user.click(await screen.findByTestId("create-submit"));
    await waitFor(() =>
      expect(mockApi.callsOf("post", "/cards")[0]?.body).toEqual({
        type: "Application",
        name: "Brand New",
      }),
    );
    await waitFor(() => expect(cardsCalls().length).toBeGreaterThan(before));
  });

  it("shows an error with Retry when the load fails, and recovers", async () => {
    mockApi.fail("get", /^\/cards\?/, 500);
    const { user } = renderInventory();
    expect(await screen.findByText("An error occurred")).toBeInTheDocument();
    // A later registration wins: the retry lands.
    scriptCards(ALL_CARDS);
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitForRows(ALL_CARDS.filter((c) => c.status !== "ARCHIVED").length);
    await waitFor(() => expect(screen.queryByText("An error occurred")).toBeNull());
  });

  it("shows the load error when the server rejects a query view, keeping its strip", async () => {
    const query = { type: "Application", related: [{ relation: "relGone", type: "ITComponent" }] };
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({
        filters: { types: ["Application"] },
        activeQuery: { viewId: "bm-q", name: "Broken query", query },
      }),
    );
    // The view is still saved, so the mount-time revalidation keeps it.
    mockApi.on("get", /^\/bookmarks/, [
      {
        id: "bm-q",
        name: "Broken query",
        is_default: false,
        visibility: "private",
        odata_enabled: false,
        owner_id: "u1",
        is_owner: true,
        can_edit: true,
        query,
      },
    ]);
    mockApi.fail("get", /^\/cards\?/, 400, "unknown_relation_type");
    renderInventory();
    expect(await screen.findByText("An error occurred")).toBeInTheDocument();
    // The strip stays, so the user can leave the broken view.
    const strip = screen.getByTestId("query-path-strip");
    expect(strip).toHaveTextContent("Broken query");
    const failed = mockApi.callsOf("get").filter((c) => c.path.startsWith("/cards?"));
    expect(failed.length).toBeGreaterThan(0);
    expect(failed.every((c) => c.path.includes("query="))).toBe(true);
  });

  it("degrades to no stakeholder columns and empty relation cells when those fetches fail", async () => {
    mockApi.fail("get", /^\/stakeholder-roles/, 500);
    mockApi.fail("get", /^\/relations\?card_type=/, 500);
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await waitFor(() =>
      expect(screen.getByTestId("filter-sidebar")).toHaveAttribute("data-stakeholder-roles", "0"),
    );
    expect(gridStub.colDef("stakeholder_applicationOwner")).toBeUndefined();
    expect(gridStub.cellValue("rel_relAppToITC__out", ERP)).toBe("");
  });
});

// ---------------------------------------------------------------------------
// Group by
// ---------------------------------------------------------------------------

describe("InventoryPage group by", () => {
  it("groups by every axis the type offers", async () => {
    const { user } = renderInventory("/inventory?type=Application&group_by=subtype");
    // ERP: businessApplication, CRM: microservice, HR: not set → 3 headers + 3 members.
    await waitForRows(6);
    expect(screen.getByTestId("filter-sidebar")).toHaveAttribute("data-group-by", "subtype");

    const setAxis = async (axis: string | null, rows: number) => {
      holder.groupBy = axis;
      await user.click(screen.getByTestId("set-group-by"));
      await waitForRows(rows);
    };
    // ERP and CRM are active, HR has no lifecycle → 2 headers.
    await setAxis("lifecycle", 5);
    // APPROVED vs DRAFT, DRAFT → 2 headers.
    await setAxis("approval_status", 5);
    // 92 complete, 40 and 50 partial → 2 headers.
    await setAxis("data_quality", 5);
    // missionCritical, businessOperational, not set → 3 headers.
    await setAxis("attr_businessCriticality", 6);
    // A yes/no field groups as Yes / No / not set; a multi-select offers no axis.
    await setAxis("attr_isCloud", 6);
    const headers = (gridStub.rows() as any[])
      .filter((r) => r.__group)
      .map((r) => [r.__group.key, r.__group.label, r.__group.color]);
    expect(headers).toEqual([
      ["__not_set__", "Not set", undefined],
      ["true", "Yes", "#4caf50"],
      ["false", "No", "#2196f3"],
    ]);
    await setAxis(null, 3);
    expect(prefs().groupBy).toBeNull();
  });

  it("offers the cards for selection, and no group header", async () => {
    renderInventory("/inventory?type=Application&group_by=subtype");
    await waitForRows(6);
    const { isRowSelectable, ...selection } = gridStub.lastProps().rowSelection;
    // With the tick boxes only, one of them for every card the filters leave:
    // a click on a row opens the card.
    expect(selection).toEqual({
      mode: "multiRow",
      enableClickSelection: false,
      headerCheckbox: true,
      selectAll: "filtered",
    });
    const selectable = (gridStub.rows() as any[]).filter((data) => isRowSelectable({ data }));
    expect(selectable.map((r) => r.id).sort()).toEqual([ERP.id, CRM.id, HR.id].sort());
  });

  it("lands with only the deep-linked group expanded", async () => {
    renderInventory("/inventory?type=Application&group_by=subtype&expand_group=microservice");
    // 3 headers, but only the microservice member is in the row model.
    await waitForRows(4);
    const rows = gridStub.rows() as any[];
    const collapsedHeaders = rows.filter((r) => r.__group?.collapsed);
    expect(collapsedHeaders).toHaveLength(2);
    // getRowStyle: a header is never dimmed, an archived card is.
    const getRowStyle = gridStub.lastProps().getRowStyle;
    expect(getRowStyle({ data: rows[0] })).toBeUndefined();
    expect(getRowStyle({ data: ERP_ARCHIVED })).toEqual({ opacity: 0.6 });
    expect(getRowStyle({ data: ERP })).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Group by: indent children under parents
// ---------------------------------------------------------------------------

describe("InventoryPage indent children under parents", () => {
  const rowIds = () => (gridStub.rows() as any[]).map((r) => (r.__group ? `H:${r.__group.key}` : r.id));
  const ctx = () => gridStub.lastProps().context;
  const groupByButton = () => screen.getByRole("button", { name: /Group by/ });

  it("deep-links the tree with group_tree=1 and remembers it", async () => {
    renderInventory("/inventory?type=Application&group_tree=1");
    await waitForRows(3);
    // Loaded as ERP, CRM, HR — HR (a child of ERP) moves under its parent.
    await waitFor(() => expect(rowIds()).toEqual([ERP.id, HR.id, CRM.id]));
    expect(ctx().getTreeInfo(HR.id)).toMatchObject({ depth: 1, crumbIds: [] });
    expect(ctx().getTreeInfo(ERP.id)).toMatchObject({ depth: 0, hasChildren: true });
    await waitFor(() => expect(prefs().groupTree).toBe(true));
    expect(groupByButton()).toHaveTextContent("Group by: Parent");
    expect(screen.getByTestId("filter-sidebar")).toHaveAttribute("data-group-tree", "true");
  });

  it("orders capabilities as a tree", async () => {
    renderInventory("/inventory?type=BusinessCapability&group_tree=1");
    await waitForRows(4);
    expect(rowIds()).toEqual([
      CARD_IDS.finance,
      CARD_IDS.billingUnderFinance,
      CARD_IDS.sales,
      CARD_IDS.billingUnderSales,
    ]);
    expect(ctx().getTreeInfo(CARD_IDS.billingUnderSales).depth).toBe(1);
  });

  it("combines with an axis and keeps the URL's word over the pref", async () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ groupTree: true }));
    renderInventory("/inventory?group_by=lifecycle");
    await waitFor(() => expect(gridStub.lastProps()).not.toBeNull());
    // group_by alone in the URL: the tree is off whatever the pref says.
    expect(screen.getByTestId("filter-sidebar")).toHaveAttribute("data-group-tree", "false");
    await waitFor(() => expect(prefs().groupTree).toBe(false));
  });

  it("an axis plus group_tree=1 turns both on", async () => {
    renderInventory("/inventory?type=Application&group_by=subtype&group_tree=1");
    await waitForRows(6);
    expect(groupByButton()).toHaveTextContent("Group by: Subtype · Parent");
    // HR is in another subtype group than ERP: it stays in its own group as a
    // root, naming its parent.
    expect(ctx().getTreeInfo(HR.id)).toMatchObject({ depth: 0, crumbIds: [ERP.id] });
  });

  it("restores the pref without URL filters and ignores it with them", async () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ groupTree: true }));
    const first = renderInventory("/inventory");
    await waitFor(() => expect(gridStub.lastProps()).not.toBeNull());
    expect(screen.getByTestId("filter-sidebar")).toHaveAttribute("data-group-tree", "true");
    first.unmount();
    localStorage.setItem(PREFS_KEY, JSON.stringify({ groupTree: true }));
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    expect(screen.getByTestId("filter-sidebar")).toHaveAttribute("data-group-tree", "false");
    expect(rowIds()).toEqual([ERP.id, CRM.id, HR.id]);
  });

  it("is not offered on a type without a hierarchy, and stays off there", async () => {
    const { user } = renderInventory("/inventory?type=Provider&group_tree=1");
    await waitFor(() => expect(gridStub.lastProps()).not.toBeNull());
    expect(groupByButton()).toHaveTextContent(/^workspacesGroup byarrow_drop_down$/);
    expect(ctx().getTreeInfo(CARD_IDS.acme)).toBeUndefined();
    await user.click(groupByButton());
    const menu = await screen.findByRole("menu");
    expect(within(menu).queryByRole("menuitemcheckbox")).toBeNull();
    // The preference itself is kept while the option is not offered.
    expect(prefs().groupTree).toBe(true);
  });

  it("toggles from the Group by menu and the sidebar's saved view", async () => {
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    expect(rowIds()).toEqual([ERP.id, CRM.id, HR.id]);
    await user.click(groupByButton());
    await user.click(
      within(await screen.findByRole("menu")).getByRole("menuitemcheckbox", {
        name: "Parent",
      }),
    );
    await waitFor(() => expect(rowIds()).toEqual([ERP.id, HR.id, CRM.id]));
    expect(prefs().groupTree).toBe(true);
    expect(screen.getByTestId("filter-sidebar")).toHaveAttribute("data-group-tree", "true");
    // A saved view without the option switches it off again.
    holder.groupTree = false;
    fireEvent.click(screen.getByTestId("set-group-tree"));
    await waitFor(() => expect(rowIds()).toEqual([ERP.id, CRM.id, HR.id]));
    expect(prefs().groupTree).toBe(false);
  });

  it("counts a collapsed parent's hidden branch in the items pill", async () => {
    renderInventory("/inventory?type=Application&group_tree=1");
    await waitForRows(3);
    act(() => ctx().toggleParentCollapse(ERP.id));
    await waitForRows(2);
    act(() => {
      gridStub.fire("modelUpdated");
    });
    expect(await screen.findByText("3 items")).toBeInTheDocument();
  });

  it("frames the Name cell with indentation, the ancestor crumb and a chevron", async () => {
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const name = gridStub.colDef("core_name");
    const toggle = vi.fn();
    const info = {
      depth: 1,
      crumbIds: [ERP.id],
      crumbTruncated: false,
      hasChildren: true,
      collapsed: false,
      hiddenDescendants: 0,
    };
    const context = { getTreeInfo: (id: string) => (id === HR.id ? info : undefined), toggleParentCollapse: toggle };
    const rowClick = vi.fn();
    const { container } = mount(
      <div onClick={rowClick}>{name.cellRenderer({ data: HR, value: HR.name, context })}</div>,
    );
    const frame = container.querySelector<HTMLElement>("[style*='padding-inline-start']")!;
    expect(frame.style.paddingInlineStart).toBe("20px");
    // The ancestor chain shows on hover only when the column cuts it.
    const crumb = screen.getByText("ERP Core /");
    expect(crumb).not.toHaveAttribute("title");
    expectTitleOnlyWhenCut(crumb, "ERP Core");
    // The card's own link and preview button are still there.
    expect(screen.getByRole("link", { name: "HR Portal" })).toHaveAttribute("href", `/cards/${HR.id}`);
    const chevron = screen.getByRole("button", { name: /Hide children of HR Portal/ });
    expect(chevron).toHaveAttribute("aria-expanded", "true");
    expect(chevron).toHaveAttribute("data-tree-toggle");
    await user.click(chevron);
    expect(toggle).toHaveBeenCalledWith(HR.id);
    expect(rowClick).not.toHaveBeenCalled();
  });

  it("marks a truncated crumb and a collapsed parent, and leaves leaves a spacer", async () => {
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const name = gridStub.colDef("core_name");
    const base = { depth: 0, hasChildren: true, collapsed: true, hiddenDescendants: 1 };
    const context = {
      getTreeInfo: (id: string) =>
        id === ERP.id
          ? { ...base, crumbIds: [CRM.id], crumbTruncated: true }
          : { ...base, hasChildren: false, collapsed: false, crumbIds: [], crumbTruncated: false },
      toggleParentCollapse: vi.fn(),
    };
    const { container } = mount(name.cellRenderer({ data: ERP, value: ERP.name, context }));
    const cutCrumb = screen.getByText("… / CRM Cloud /");
    expect(cutCrumb).not.toHaveAttribute("title");
    expectTitleOnlyWhenCut(cutCrumb, "… / CRM Cloud");
    expect(screen.getByRole("button", { name: /Show children of ERP Core/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect((container.firstChild as HTMLElement).style.paddingInlineStart).toBe("0");
    const leaf = mount(name.cellRenderer({ data: HR, value: HR.name, context }));
    expect(screen.queryByRole("button", { name: /children of HR Portal/ })).toBeNull();
    // A root with no missing ancestors carries no crumb, but keeps the chevron
    // slot so its name lines up with its siblings'.
    expect(leaf.container.querySelector("[title]")).toBeNull();
    const frame = leaf.container.firstChild as HTMLElement;
    expect(frame.children).toHaveLength(2);
    expect((frame.children[0] as HTMLElement).childElementCount).toBe(0);
  });

  it("keeps edit mode's plain Name cell unless the tree is on", async () => {
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await user.click(screen.getByRole("button", { name: BTN.gridEdit }));
    await waitFor(() => expect(gridStub.colDef("core_name").editable).toBe(true));
    // Plain text — no link, no preview button — in a span that shows the full
    // name on hover when the column cuts it.
    const plainRenderer = gridStub.colDef("core_name").cellRenderer;
    const plain = mount(plainRenderer({ data: HR, value: "HR Portal" }));
    expect(within(plain.container).getByTestId("truncated-text")).toHaveTextContent(
      /^HR Portal$/,
    );
    expect(within(plain.container).queryByRole("link")).toBeNull();
    expect(within(plain.container).queryByRole("button")).toBeNull();
    plain.unmount();
    const empty = mount(plainRenderer({ data: HR, value: null }));
    expect(within(empty.container).getByTestId("truncated-text")).toHaveTextContent(/^$/);
    empty.unmount();

    await user.click(groupByButton());
    await user.click(
      within(await screen.findByRole("menu")).getByRole("menuitemcheckbox", {
        name: "Parent",
      }),
    );
    await waitFor(() => expect(gridStub.colDef("core_name").cellRenderer).not.toBe(plainRenderer));
    const renderer = gridStub.colDef("core_name").cellRenderer;
    // Without tree info (a header row, say) the plain value comes back, in the
    // same TruncatedText as its siblings so a cut name still shows on hover.
    const noTree = mount(renderer({ data: HR, value: "HR Portal", context: {} }));
    const noTreeSpan = within(noTree.container).getByTestId("truncated-text");
    expect(noTreeSpan).toHaveTextContent(/^HR Portal$/);
    Object.defineProperty(noTreeSpan, "scrollWidth", { configurable: true, value: 300 });
    Object.defineProperty(noTreeSpan, "clientWidth", { configurable: true, value: 100 });
    fireEvent.mouseEnter(noTreeSpan);
    expect(noTreeSpan).toHaveAttribute("title", "HR Portal");
    expect(within(noTree.container).queryByRole("link")).toBeNull();
    noTree.unmount();
    const noData = mount(renderer({ data: undefined, value: undefined }));
    expect(within(noData.container).getByTestId("truncated-text")).toHaveTextContent(/^$/);
    noData.unmount();
    const toggle = vi.fn();
    mount(
      renderer({
        data: ERP,
        value: "ERP Core",
        context: {
          getTreeInfo: () => ({
            depth: 0,
            crumbIds: [],
            crumbTruncated: false,
            hasChildren: true,
            collapsed: false,
            hiddenDescendants: 0,
          }),
          toggleParentCollapse: toggle,
        },
      }),
    );
    // Plain text, no link, in edit mode.
    expect(screen.getByText("ERP Core")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "ERP Core" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Hide children of ERP Core/ }));
    expect(toggle).toHaveBeenCalledWith(ERP.id);
  });

  const collapseBtn = () => screen.getByRole("button", { name: /^Collapse one level/ });
  const expandBtn = () => screen.getByRole("button", { name: /^Expand one level/ });
  const stepper = () => screen.queryByRole("group", { name: "Expand by level" });

  it("shows the level stepper after Group by; − closes a level and is remembered", async () => {
    const { user } = renderInventory("/inventory?type=Application&group_tree=1");
    await waitFor(() => expect(rowIds()).toEqual([ERP.id, HR.id, CRM.id]));
    expect(stepper()).not.toBeNull();
    // Placed right after the Group by button.
    expect(groupByButton().nextElementSibling).toBe(stepper());
    expect(expandBtn()).toBeDisabled();
    expect(expandBtn()).toHaveAccessibleName("Expand one level (2 of 2)");
    expect(collapseBtn()).toBeEnabled();
    await user.click(collapseBtn());
    // HR (ERP's only child) leaves the grid; the pill still counts it.
    await waitForRows(2);
    expect(rowIds()).toEqual([ERP.id, CRM.id]);
    act(() => {
      gridStub.fire("modelUpdated");
    });
    expect(await screen.findByText("3 items")).toBeInTheDocument();
    await waitFor(() => expect(prefs().groupTreeLevel).toBe(1));
    expect(screen.getByTestId("filter-sidebar")).toHaveAttribute("data-group-tree-level", "1");
    expect(collapseBtn()).toBeDisabled();
    expect(expandBtn()).toHaveAccessibleName("Expand one level (1 of 2)");
    await user.click(expandBtn());
    await waitForRows(3);
    await waitFor(() => expect(prefs().groupTreeLevel).toBe(2));
  });

  it("the stepper follows a chevron toggle without writing the preference", async () => {
    renderInventory("/inventory?type=Application&group_tree=1");
    await waitForRows(3);
    act(() => ctx().toggleParentCollapse(ERP.id));
    await waitForRows(2);
    expect(expandBtn()).toHaveAccessibleName("Expand one level (1 of 2)");
    expect(collapseBtn()).toBeDisabled();
    expect(prefs().groupTreeLevel).toBeNull();
  });

  it("deep-links a level with group_tree_level", async () => {
    renderInventory("/inventory?type=Application&group_tree=1&group_tree_level=1");
    await waitForRows(2);
    expect(rowIds()).toEqual([ERP.id, CRM.id]);
    expect(ctx().getTreeInfo(ERP.id)).toMatchObject({ collapsed: true, hiddenDescendants: 1 });
    await waitFor(() => expect(prefs().groupTreeLevel).toBe(1));
  });

  it("ignores an invalid group_tree_level", async () => {
    renderInventory("/inventory?type=Application&group_tree=1&group_tree_level=abc");
    await waitFor(() => expect(rowIds()).toEqual([ERP.id, HR.id, CRM.id]));
    expect(ctx().getTreeInfo(ERP.id)!.collapsed).toBe(false);
    await waitFor(() => expect(prefs()?.groupTreeLevel).toBeNull());
  });

  it("restores the level pref without URL params and ignores it with URL filters", async () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ groupTree: true, groupTreeLevel: 1 }));
    const first = renderInventory("/inventory");
    await waitFor(() => expect(ctx().getTreeInfo(ERP.id)?.collapsed).toBe(true));
    expect(screen.getByTestId("filter-sidebar")).toHaveAttribute("data-group-tree-level", "1");
    expect(collapseBtn()).toBeDisabled();
    first.unmount();
    localStorage.setItem(PREFS_KEY, JSON.stringify({ groupTree: true, groupTreeLevel: 1 }));
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    expect(screen.getByTestId("filter-sidebar")).toHaveAttribute("data-group-tree-level", "");
    await waitFor(() => expect(prefs().groupTreeLevel).toBeNull());
  });

  it("a saved view's level is applied through the sidebar", async () => {
    renderInventory("/inventory?type=Application&group_tree=1");
    await waitForRows(3);
    holder.groupTreeLevel = 1;
    fireEvent.click(screen.getByTestId("set-group-tree-level"));
    await waitForRows(2);
    await waitFor(() => expect(prefs().groupTreeLevel).toBe(1));
    holder.groupTreeLevel = null;
    fireEvent.click(screen.getByTestId("set-group-tree-level"));
    await waitForRows(3);
  });

  it("shows no stepper with the tree off or without a hierarchy in view", async () => {
    const off = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    expect(stepper()).toBeNull();
    off.unmount();
    renderInventory("/inventory?type=Provider&group_tree=1");
    await waitFor(() => expect(gridStub.lastProps()).not.toBeNull());
    expect(stepper()).toBeNull();
  });

  it("a row click on the chevron does not navigate", async () => {
    renderInventory("/inventory?type=Application&group_tree=1");
    await waitForRows(3);
    const wrapper = document.createElement("button");
    wrapper.setAttribute("data-tree-toggle", "true");
    const icon = document.createElement("span");
    wrapper.appendChild(icon);
    act(() => {
      gridStub.fire("rowClicked", { data: ERP, event: { target: icon } });
    });
    expect(screen.queryByTestId("card-page")).toBeNull();
    act(() => {
      gridStub.fire("rowClicked", { data: ERP, event: { target: document.createElement("span") } });
    });
    expect(await screen.findByTestId("card-page")).toHaveAttribute("data-card-id", ERP.id);
  });
});

// ---------------------------------------------------------------------------
// Client-side filtering
// ---------------------------------------------------------------------------

describe("InventoryPage client-side filters", () => {
  const ACTIVE_COUNT = ALL_CARDS.filter((c) => c.status !== "ARCHIVED").length;

  it("narrows to several types client-side", async () => {
    const { user } = renderInventory();
    await waitForRows(ACTIVE_COUNT);
    await applyFilters(user, { types: ["Application", "ITComponent"] });
    await waitForRows(5);
    // No single type → the request carries no type parameter.
    expect(lastCardsPath()).not.toContain("type=");
  });

  it("filters by subtype and lifecycle phase, with (empty) for cards lacking either", async () => {
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await applyFilters(user, { subtypes: ["microservice"] });
    await waitForRows(1);
    await applyFilters(user, { subtypes: [EMPTY_VALUE] });
    await waitForRows(1);
    await applyFilters(user, { subtypes: [], lifecyclePhases: ["active"] });
    await waitForRows(2);
    await applyFilters(user, { lifecyclePhases: [EMPTY_VALUE] });
    await waitForRows(1);
  });

  it("matches attributes per field type", async () => {
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    // select: array of allowed keys, "(empty)" for cards without a value
    await applyFilters(user, { attributes: { businessCriticality: ["missionCritical"] } });
    await waitForRows(1);
    await applyFilters(user, { attributes: { businessCriticality: [EMPTY_VALUE] } });
    await waitForRows(1);
    await applyFilters(user, { attributes: { businessCriticality: [] } });
    await waitForRows(3);
    // multi-select: any overlap
    await applyFilters(user, { attributes: { regions: ["apac"] } });
    await waitForRows(1);
    // scalar "(empty)" from a deep link
    await applyFilters(user, { attributes: { coverage: EMPTY_VALUE } });
    await waitForRows(1);
    // number: minimum
    await applyFilters(user, { attributes: { coverage: "50" } });
    await waitForRows(1);
    // boolean: string comparison
    await applyFilters(user, { attributes: { isCloud: "true" } });
    await waitForRows(1);
    // text: case-insensitive contains
    await applyFilters(user, { attributes: { notes: "WIKI.EXAMPLE" } });
    await waitForRows(1);
    // exact-match fallback for anything else
    await applyFilters(user, { attributes: { isCloud: "maybe" } });
    await waitForRows(0);
  });

  it("filters by relation, by relation-type key and by the related card type", async () => {
    mockApi.on("get", /^\/relations\?card_type=/, [REL_ERP_PG]);
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await waitFor(() => expect(gridStub.cellValue("rel_relAppToITC__out", ERP)).toBe("PostgreSQL"));
    await applyFilters(user, { relations: { relAppToITC: ["PostgreSQL"] } });
    await waitForRows(1);
    await applyFilters(user, { relations: { relAppToITC: [EMPTY_VALUE] } });
    await waitForRows(2);
    await applyFilters(user, { relations: { relAppToITC: [] } });
    await waitForRows(3);
    // A deep link keyed by the related card type resolves to the union across its types.
    await applyFilters(user, { relations: { ITComponent: ["PostgreSQL"] } });
    await waitForRows(1);
    // An unknown key matches nothing but "(empty)".
    await applyFilters(user, { relations: { relNope: ["PostgreSQL"] } });
    await waitForRows(0);
  });

  it("ORs tags within a group and ANDs across groups", async () => {
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await waitFor(() =>
      expect(screen.getByTestId("filter-sidebar")).toHaveAttribute("data-tag-groups", "2"),
    );
    await applyFilters(user, { tagIds: [ON_PREM.id] });
    await waitForRows(1);
    await applyFilters(user, { tagIds: [ON_PREM.id, CLOUD.id] });
    await waitForRows(2);
    // "(empty)" for the Hosting group: HR carries no hosting tag.
    await applyFilters(user, { tagIds: [`${EMPTY_VALUE}:${HOSTING_GROUP.id}`] });
    await waitForRows(1);
    // Every app lacks a Risk tag, so the Risk "(empty)" ANDed with On-Prem is ERP alone.
    await applyFilters(user, { tagIds: [ON_PREM.id, `${EMPTY_VALUE}:${RISK_GROUP.id}`] });
    await waitForRows(1);
    // An id that belongs to no group is ignored.
    await applyFilters(user, { tagIds: ["7a600000-0000-4000-8000-0000000000ff"] });
    await waitForRows(3);
  });
});

// ---------------------------------------------------------------------------
// Mass edit
// ---------------------------------------------------------------------------

describe("InventoryPage mass edit — approval status", () => {
  it("reports mandatory-field blockers per card and keeps the dialog open", async () => {
    mockApi.on("post", /\/approval-status\?action=approve$/, {});
    mockApi.fail("post", `/cards/${CARD_IDS.crm}/approval-status?action=approve`, 400, {
      code: "approval_blocked_mandatory_missing",
      missing_relations: [{ label: "supports Business Capability" }],
      missing_tag_groups: [{ name: "Hosting" }],
    });
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const before = cardsCalls().length;
    await openMassEdit(user);
    await chooseField(user, "Approval Status");
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getAllByRole("combobox")[1]);
    await user.click(await screen.findByRole("option", { name: "Approved" }));
    await apply(user);

    expect(
      await screen.findByText("2 updated, 1 blocked. Resolve the items below and retry."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/missing relation: supports Business Capability; missing tag group: Hosting/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "CRM Cloud" })).toHaveAttribute(
      "href",
      `/cards/${CARD_IDS.crm}`,
    );
    // Every approve ran, and the grid reloaded regardless.
    expect(mockApi.callsOf("post", /\/approval-status/)).toHaveLength(3);
    expect(cardsCalls().length).toBeGreaterThan(before);

    // Dismissing the summary clears it without closing the dialog.
    const alert = screen.getByText(/2 updated, 1 blocked/).closest(".MuiAlert-root")!;
    await user.click(within(alert).getByRole("button", { name: /close/i }));
    await waitFor(() => expect(screen.queryByText(/2 updated, 1 blocked/)).toBeNull());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("reports the approval requirements a card misses (#1494)", async () => {
    mockApi.on("post", /\/approval-status\?action=approve$/, {});
    mockApi.fail("post", `/cards/${CARD_IDS.crm}/approval-status?action=approve`, 400, {
      code: "approval_blocked_policy",
      missing_relations: [],
      missing_tag_groups: [],
      missing_required_fields: [
        // Named through the metamodel, not by the backend's label…
        { key: "businessCriticality", label: "businessCriticality (raw)", section: "Details" },
        // …which is the fallback for a field the metamodel does not know.
        { key: "gone", label: "Gone Field", section: null },
      ],
      data_quality: { score: 33, minimum: 70 },
    });
    mockApi.fail("post", `/cards/${CARD_IDS.erp}/approval-status?action=approve`, 400, {
      code: "approval_blocked_policy",
      missing_relations: [],
      missing_tag_groups: [],
      missing_required_fields: [],
      data_quality: { score: 69, minimum: 70 },
    });
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await openMassEdit(user);
    await chooseField(user, "Approval Status");
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getAllByRole("combobox")[1]);
    await user.click(await screen.findByRole("option", { name: "Approved" }));
    await apply(user);

    expect(await screen.findByText(/1 updated, 2 blocked/)).toBeInTheDocument();
    const crm = screen.getByRole("link", { name: "CRM Cloud" }).closest("li")!;
    expect(crm).toHaveTextContent(
      "CRM Cloud — required field empty: Business Criticality, Gone Field; data quality 33%, minimum 70%",
    );
    const erp = screen.getByRole("link", { name: "ERP Core" }).closest("li")!;
    expect(erp).toHaveTextContent("ERP Core — data quality 69%, minimum 70%");
    expect(erp).not.toHaveTextContent("required field empty");
  });

  it("reports any other failure by its message", async () => {
    mockApi.on("post", /\/approval-status\?action=reject$/, {});
    mockApi.fail("post", `/cards/${CARD_IDS.erp}/approval-status?action=reject`, 500, "boom");
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await openMassEdit(user, [ERP, CRM]);
    await chooseField(user, "Approval Status");
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getAllByRole("combobox")[1]);
    await user.click(await screen.findByRole("option", { name: "Rejected" }));
    await apply(user);

    expect(await screen.findByText(/1 updated, 1 blocked/)).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(`POST /cards/${CARD_IDS.erp}/approval-status\\?action=reject failed`)),
    ).toBeInTheDocument();
  });

  it("reports a non-400 failure by its message even when it carries a gate payload", async () => {
    mockApi.on("post", /\/approval-status\?action=approve$/, {});
    mockApi.fail("post", `/cards/${CARD_IDS.erp}/approval-status?action=approve`, 500, {
      code: "approval_blocked_policy",
      missing_relations: [],
      missing_tag_groups: [],
      missing_required_fields: [],
      data_quality: { score: 33, minimum: 70 },
    });
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await openMassEdit(user, [ERP, CRM]);
    await chooseField(user, "Approval Status");
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getAllByRole("combobox")[1]);
    await user.click(await screen.findByRole("option", { name: "Approved" }));
    await apply(user);

    expect(await screen.findByText(/1 updated, 1 blocked/)).toBeInTheDocument();
    const erp = screen.getByRole("link", { name: "ERP Core" }).closest("li")!;
    expect(erp).toHaveTextContent(
      `POST /cards/${CARD_IDS.erp}/approval-status?action=approve failed`,
    );
    expect(erp).not.toHaveTextContent("data quality 33%");
  });

  it("names a mandatory built-in attribute and a required role by kind, never as a field (#1527)", async () => {
    mockApi.on("post", /\/approval-status\?action=approve$/, {});
    mockApi.fail("post", `/cards/${CARD_IDS.crm}/approval-status?action=approve`, 400, {
      code: "approval_blocked_policy",
      missing_relations: [],
      missing_tag_groups: [],
      missing_required_fields: [
        { key: "businessCriticality", label: "businessCriticality (raw)", section: "Details" },
        { key: "description", label: "Description (raw)", section: null, kind: "builtin" },
        // Keyed like a field of the type: still not looked up among its fields.
        { key: "businessCriticality", label: "Criticality (built-in)", section: null, kind: "builtin" },
        {
          key: "businessCriticality",
          label: "Sponsor",
          section: null,
          kind: "stakeholder_role",
          translations: { label: { de: "Auftraggeber" } },
        },
      ],
      data_quality: null,
    });
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await openMassEdit(user);
    await chooseField(user, "Approval Status");
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getAllByRole("combobox")[1]);
    await user.click(await screen.findByRole("option", { name: "Approved" }));
    await apply(user);

    expect(await screen.findByText(/2 updated, 1 blocked/)).toBeInTheDocument();
    const crm = screen.getByRole("link", { name: "CRM Cloud" }).closest("li")!;
    expect(crm).toHaveTextContent(
      "CRM Cloud — required field empty: Business Criticality, Description, Criticality (built-in), Stakeholder: Sponsor",
    );
  });

  it("names a blocked card's fields by the backend's label when its type is unknown", async () => {
    const orphan = makeCard({
      id: "0a000000-0000-4000-8000-0000000000aa",
      type: "Retired",
      name: "Orphan App",
    });
    scriptCards([...ALL_CARDS, orphan]);
    mockApi.fail("post", `/cards/${orphan.id}/approval-status?action=approve`, 400, {
      code: "approval_blocked_policy",
      missing_relations: [],
      missing_tag_groups: [],
      missing_required_fields: [{ key: "owner", label: "Owner (backend)", section: null }],
      data_quality: null,
    });
    const { user } = renderInventory("/inventory");
    await waitFor(() => expect(gridStub.rows().some((r: any) => r.id === orphan.id)).toBe(true));
    await openMassEdit(user, [orphan]);
    await chooseField(user, "Approval Status");
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getAllByRole("combobox")[1]);
    await user.click(await screen.findByRole("option", { name: "Approved" }));
    await apply(user);

    expect(await screen.findByText(/0 updated, 1 blocked/)).toBeInTheDocument();
    const row = screen.getByRole("link", { name: "Orphan App" }).closest("li")!;
    expect(row).toHaveTextContent("Orphan App — required field empty: Owner (backend)");
  });

  it("closes the dialog when every card went through", async () => {
    mockApi.on("post", /\/approval-status\?action=reset$/, {});
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await openMassEdit(user, [ERP]);
    await chooseField(user, "Approval Status");
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getAllByRole("combobox")[1]);
    await user.click(await screen.findByRole("option", { name: "Draft" }));
    await apply(user);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("post", /\/approval-status/).map((c) => c.path)).toEqual([
      `/cards/${CARD_IDS.erp}/approval-status?action=reset`,
    ]);
  });
});

describe("InventoryPage mass edit — relations", () => {
  /** Open the dialog on the given rows and pick the "uses → IT Component" field. */
  async function openRelationField(user: ReturnType<typeof userEvent.setup>, rows: Card[]) {
    await openMassEdit(user, rows);
    await chooseField(user, "uses → IT Component");
    return screen.getByRole("dialog");
  }

  /** Pick a target in the relation Autocomplete, which browses on open. */
  async function pickTarget(user: ReturnType<typeof userEvent.setup>, name: string) {
    await user.click(screen.getByRole("combobox", { name: "IT Component cards" }));
    await user.click(await screen.findByRole("option", { name }));
  }

  it("refuses to apply without a target", async () => {
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await openRelationField(user, [ERP, CRM]);
    await apply(user);
    expect(await screen.findByText("Select at least one card to link to.")).toBeInTheDocument();
  });

  it("adds a link to every selected card that lacks it, never to itself twice", async () => {
    mockApi.on("get", /^\/relations\?type=relAppToITC/, [REL_ERP_PG]);
    mockApi.on("post", "/relations", {});
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const dialog = await openRelationField(user, [ERP, CRM]);
    await pickTarget(user, "PostgreSQL");
    // The chosen target renders as a chip, and reads as selected when the
    // list is opened again.
    expect(within(dialog).getByText("PostgreSQL")).toBeInTheDocument();
    await user.click(screen.getByRole("combobox", { name: "IT Component cards" }));
    expect(await screen.findByRole("option", { name: "PostgreSQL" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await user.keyboard("{Escape}");
    expect(within(dialog).getByText(/Each of the 2 selected cards will be linked/)).toBeInTheDocument();
    await apply(user);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // ERP is already linked → skipped; CRM gets the new row, stored source → target.
    expect(mockApi.callsOf("post", "/relations").map((c) => c.body)).toEqual([
      { type: "relAppToITC", source_id: CARD_IDS.crm, target_id: CARD_IDS.postgres },
    ]);
    // The relation fetch for the grid ran again after the write.
    expect(mockApi.callsOf("get", /^\/relations\?card_type=/).length).toBeGreaterThanOrEqual(2);
  });

  it("tells the user when every selected card is already linked", async () => {
    mockApi.on("get", /^\/relations\?type=relAppToITC/, [REL_ERP_PG]);
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await openRelationField(user, [ERP]);
    await pickTarget(user, "PostgreSQL");
    await apply(user);
    expect(
      await screen.findByText("Every selected card is already linked to the chosen targets."),
    ).toBeInTheDocument();
    expect(mockApi.callsOf("post", "/relations")).toHaveLength(0);
  });

  it("removes the matching links, and says so when there are none", async () => {
    mockApi.on("get", /^\/relations\?type=relAppToITC/, [REL_ERP_PG]);
    mockApi.on("delete", /^\/relations\//, {});
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const dialog = await openRelationField(user, [CRM]);
    await user.click(within(dialog).getByRole("button", { name: /Remove link$/ }));
    await pickTarget(user, "PostgreSQL");
    expect(within(dialog).getByText(/Any matching link between the selected card/)).toBeInTheDocument();
    await apply(user);
    expect(
      await screen.findByText("None of the selected cards are linked to the chosen targets."),
    ).toBeInTheDocument();

    // Now with ERP, which holds the link.
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const dialog2 = await openRelationField(user, [ERP, CRM]);
    await user.click(within(dialog2).getByRole("button", { name: /Remove link$/ }));
    await pickTarget(user, "PostgreSQL");
    await apply(user);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("delete", `/relations/${REL_ERP_PG.id}`)).toHaveLength(1);
  });

  it("aggregates write failures per card", async () => {
    mockApi.on("get", /^\/relations\?type=relAppToITC/, [REL_ERP_PG]);
    mockApi.fail("post", "/relations", 409, "already there");
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await openRelationField(user, [ERP, CRM]);
    await pickTarget(user, "PostgreSQL");
    await apply(user);
    // ERP had nothing to do (counts as succeeded); CRM's write failed.
    expect(await screen.findByText(/1 updated, 1 blocked/)).toBeInTheDocument();
    expect(screen.getByText(/POST \/relations failed/)).toBeInTheDocument();
  });

  it("falls back to an empty relation set when the pre-fetch fails", async () => {
    mockApi.fail("get", /^\/relations\?type=relAppToITC/, 500);
    mockApi.on("post", "/relations", {});
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await openRelationField(user, [ERP]);
    await pickTarget(user, "PostgreSQL");
    await apply(user);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("post", "/relations")).toHaveLength(1);
  });

  it("searches the target list as the user types and pages on scroll", async () => {
    // A browse page that is deliberately not the whole set, so "more" exists.
    mockApi.on("get", /^\/cards\?page=/, (path) => {
      const q = new URLSearchParams(path.slice(path.indexOf("?") + 1));
      if (q.get("page") === "2") return cardPage([], { total: 10, page: 2 });
      // The search narrows the first page, as the server does, so the test
      // can tell its answer from the browse page's.
      return q.get("search") === "Post"
        ? cardPage([POSTGRES], { total: 10 })
        : cardPage([POSTGRES, LINUX], { total: 10 });
    });
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await openRelationField(user, [ERP]);

    const input = screen.getByRole("combobox", { name: "IT Component cards" });
    await user.type(input, "Post");
    await waitFor(() =>
      expect(mockApi.callsOf("get", /^\/cards\?page=.*search=Post/).length).toBeGreaterThan(0),
    );

    // Scroll once the search's answer is listed: its request goes out before
    // the answer lands, and the list ignores a scroll while it is loading.
    await waitFor(() =>
      expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([POSTGRES.name]),
    );
    const listbox = screen.getByRole("listbox");
    Object.defineProperty(listbox, "scrollHeight", { value: 600, configurable: true });
    Object.defineProperty(listbox, "clientHeight", { value: 300, configurable: true });
    listbox.scrollTop = 300;
    fireEvent.scroll(listbox);
    await waitFor(() =>
      expect(mockApi.callsOf("get", /^\/cards\?page=2/).length).toBeGreaterThan(0),
    );
  });
});

describe("InventoryPage mass edit — relation attributes (#1293)", () => {
  /** relAppToApp is a self-pair carrying `flowDirection`; pick its outgoing side. */
  async function openFlowField(user: ReturnType<typeof userEvent.setup>, rows: Card[]) {
    await openMassEdit(user, rows);
    await chooseField(user, "sends data to → Application");
    return screen.getByRole("dialog");
  }

  async function pickApp(user: ReturnType<typeof userEvent.setup>, name: string) {
    await user.click(screen.getByRole("combobox", { name: "Application cards" }));
    await user.click(await screen.findByRole("option", { name }));
  }

  async function setFlow(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
    await user.click(within(dialog).getByRole("combobox", { name: "Flow Direction" }));
    await user.click(await screen.findByRole("option", { name: /sends data to/ }));
  }

  it("sends the chosen attributes on every POST, merged onto an existing link's own", async () => {
    const existing = {
      id: "7e1a0000-0000-4000-8000-0000000000aa",
      type: "relAppToApp",
      source_id: CARD_IDS.erp,
      target_id: HR.id,
      attributes: { flowDirection: "reverse", note: "keep me" },
    };
    mockApi.on("get", /^\/relations\?type=relAppToApp/, [existing]);
    mockApi.on("post", "/relations", {});
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const dialog = await openFlowField(user, [ERP]);

    const editor = within(dialog).getByTestId("mass-edit-rel-attributes");
    expect(
      within(editor).getByText(
        "Applied to every link added. Cards already linked to a chosen target get these details too; details left empty are kept as they are.",
      ),
    ).toBeInTheDocument();
    await pickApp(user, "CRM Cloud");
    await pickApp(user, "HR Portal");
    await setFlow(user, dialog);
    await apply(user);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("post", "/relations").map((c) => c.body)).toEqual([
      {
        type: "relAppToApp",
        source_id: CARD_IDS.erp,
        target_id: CARD_IDS.crm,
        attributes: { flowDirection: "forward" },
      },
      // Already linked: re-posted (the idempotent upsert updates it), keeping
      // the attribute the user did not touch.
      {
        type: "relAppToApp",
        source_id: CARD_IDS.erp,
        target_id: HR.id,
        attributes: { flowDirection: "forward", note: "keep me" },
      },
    ]);
  });

  it("still skips an existing link when no attribute was set", async () => {
    mockApi.on("get", /^\/relations\?type=relAppToApp/, [
      { id: "r1", type: "relAppToApp", source_id: CARD_IDS.erp, target_id: HR.id, attributes: {} },
    ]);
    mockApi.on("post", "/relations", {});
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await openFlowField(user, [ERP]);
    await pickApp(user, "CRM Cloud");
    await pickApp(user, "HR Portal");
    await apply(user);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("post", "/relations").map((c) => c.body)).toEqual([
      { type: "relAppToApp", source_id: CARD_IDS.erp, target_id: CARD_IDS.crm },
    ]);
  });

  it("offers no attribute editor on a type without editable attributes, nor when removing", async () => {
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await openMassEdit(user, [ERP]);
    await chooseField(user, "uses → IT Component");
    expect(screen.queryByTestId("mass-edit-rel-attributes")).toBeNull();

    await chooseField(user, "sends data to → Application");
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByTestId("mass-edit-rel-attributes")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /Remove link$/ }));
    expect(screen.queryByTestId("mass-edit-rel-attributes")).toBeNull();
  });

  it("does not carry attributes into Remove", async () => {
    mockApi.on("get", /^\/relations\?type=relAppToApp/, [
      { id: "r1", type: "relAppToApp", source_id: CARD_IDS.erp, target_id: CARD_IDS.crm },
    ]);
    mockApi.on("delete", /^\/relations\//, {});
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const dialog = await openFlowField(user, [ERP]);
    await setFlow(user, dialog);
    await user.click(within(dialog).getByRole("button", { name: /Remove link$/ }));
    await pickApp(user, "CRM Cloud");
    await apply(user);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("delete", "/relations/r1")).toHaveLength(1);
    expect(mockApi.callsOf("post", "/relations")).toHaveLength(0);
  });
});

describe("InventoryPage mass edit — tags, subtype, parent, attributes", () => {
  it("insists on at least one tag", async () => {
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await openMassEdit(user, [ERP, CRM]);
    await chooseField(user, "Tags");
    await apply(user);
    const message = await screen.findByText("Pick at least one tag.");
    const alert = message.closest(".MuiAlert-root")!;
    await user.click(within(alert).getByRole("button", { name: /close/i }));
    await waitFor(() => expect(screen.queryByText("Pick at least one tag.")).toBeNull());
    // Escape closes the dialog itself; the selection stays. (Closing the alert
    // dropped focus to the body, so the key is sent to the dialog directly.)
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("2 cards selected")).toBeInTheDocument();
  });

  it("adds the chosen tags to every selected card", async () => {
    mockApi.on("post", /\/tags$/, {});
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await openMassEdit(user, [ERP, CRM]);
    await chooseField(user, "Tags");
    holder.tagIds = [CLOUD.id];
    await user.click(screen.getByTestId("pick-tags"));
    expect(screen.getByTestId("tag-picker")).toHaveAttribute("data-value", CLOUD.id);
    expect(screen.getByText(/Each of the 2 selected cards will be tagged/)).toBeInTheDocument();
    await apply(user);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("post", /\/tags$/)).toEqual([
      { method: "post", path: `/cards/${CARD_IDS.erp}/tags`, body: [CLOUD.id] },
      { method: "post", path: `/cards/${CARD_IDS.crm}/tags`, body: [CLOUD.id] },
    ]);
  });

  it("removes the chosen tags one by one, reporting the cards that refused", async () => {
    mockApi.on("delete", /\/tags\//, {});
    mockApi.fail("delete", `/cards/${CARD_IDS.crm}/tags/${ON_PREM.id}`, 403, "denied");
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const dialog = await openMassEdit(user, [ERP, CRM]);
    await chooseField(user, "Tags");
    await user.click(within(dialog).getByRole("button", { name: /Remove tags$/ }));
    holder.tagIds = [ON_PREM.id, CLOUD.id];
    await user.click(screen.getByTestId("pick-tags"));
    expect(screen.getByText(/Any matching tag will be removed from the 2 selected cards/)).toBeInTheDocument();
    await apply(user);
    expect(await screen.findByText(/1 updated, 1 blocked/)).toBeInTheDocument();
    expect(mockApi.callsOf("delete", /\/tags\//).map((c) => c.path).sort()).toEqual(
      [
        `/cards/${CARD_IDS.erp}/tags/${ON_PREM.id}`,
        `/cards/${CARD_IDS.erp}/tags/${CLOUD.id}`,
        `/cards/${CARD_IDS.crm}/tags/${ON_PREM.id}`,
        `/cards/${CARD_IDS.crm}/tags/${CLOUD.id}`,
      ].sort(),
    );
  });

  it("writes a subtype through the bulk endpoint", async () => {
    mockApi.on("patch", "/cards/bulk", {});
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const dialog = await openMassEdit(user, [ERP, CRM]);
    await chooseField(user, "Subtype");
    await user.click(within(dialog).getAllByRole("combobox")[1]);
    await user.click(await screen.findByRole("option", { name: "Microservice" }));
    await apply(user);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("patch", "/cards/bulk")[0].body).toEqual({
      ids: [CARD_IDS.erp, CARD_IDS.crm],
      updates: { subtype: "microservice" },
    });
  });

  it("surfaces a bulk failure as the dialog's error", async () => {
    mockApi.fail("patch", "/cards/bulk", 500, "boom");
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const dialog = await openMassEdit(user, [ERP]);
    await chooseField(user, "Subtype");
    await user.click(within(dialog).getAllByRole("combobox")[1]);
    // "None" clears the subtype.
    await user.click(await screen.findByRole("option", { name: "None" }));
    await apply(user);
    expect(await screen.findByText("PATCH /cards/bulk failed")).toBeInTheDocument();
    expect(mockApi.callsOf("patch", "/cards/bulk")[0].body).toEqual({
      ids: [CARD_IDS.erp],
      updates: { subtype: null },
    });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("asks for a parent before setting one, then re-parents each card", async () => {
    mockApi.on("patch", /^\/cards\//, {});
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const dialog = await openMassEdit(user, [ERP, CRM]);
    await chooseField(user, "Parent");
    expect(within(dialog).getByText(/Each of the 2 selected cards will be moved under/)).toBeInTheDocument();
    await apply(user);
    expect(await screen.findByText("Pick a parent card.")).toBeInTheDocument();

    const picker = screen.getByTestId("card-picker");
    expect(picker).toHaveAttribute("data-label", "Search Application");
    expect(picker).toHaveAttribute("data-exclude", `${CARD_IDS.erp},${CARD_IDS.crm}`);
    holder.cardPick = { id: HR.id, name: HR.name, type: "Application" };
    await user.click(screen.getByTestId("pick-card"));
    await apply(user);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("patch", /^\/cards\//).map((c) => [c.path, c.body])).toEqual([
      [`/cards/${CARD_IDS.erp}`, { parent_id: HR.id }],
      [`/cards/${CARD_IDS.crm}`, { parent_id: HR.id }],
    ]);
  });

  it("reports the cards whose attribute write failed", async () => {
    mockApi.on("patch", /^\/cards\//, {});
    mockApi.fail("patch", `/cards/${CARD_IDS.crm}`, 422, "required");
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const dialog = await openMassEdit(user, [ERP, CRM, HR]);
    await chooseField(user, "Cloud Hosted");
    await user.click(within(dialog).getAllByRole("combobox")[1]);
    await user.click(await screen.findByRole("option", { name: "Yes" }));
    await apply(user);
    expect(await screen.findByText(/2 updated, 1 blocked/)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`PATCH /cards/${CARD_IDS.crm} failed`))).toBeInTheDocument();
    // The merge keeps every other attribute of the card.
    const erpPatch = mockApi.callsOf("patch", `/cards/${CARD_IDS.erp}`)[0].body as any;
    expect(erpPatch.attributes).toMatchObject({ ...ERP.attributes, isCloud: true });
  });

  it("resets the field-specific state when another field is picked", async () => {
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await openMassEdit(user, [ERP]);
    await chooseField(user, "Tags");
    holder.tagIds = [CLOUD.id];
    await user.click(screen.getByTestId("pick-tags"));
    await chooseField(user, "Parent");
    expect(screen.queryByTestId("tag-picker")).toBeNull();
    await chooseField(user, "Tags");
    expect(screen.getByTestId("tag-picker")).toHaveAttribute("data-value", "");
  });
});

// ---------------------------------------------------------------------------
// Archive / delete / restore
// ---------------------------------------------------------------------------

describe("InventoryPage archive, delete and restore", () => {
  it("archives a selection through the bulk dialog and clears the selection", async () => {
    mockApi.on("post", "/cards/bulk-archive", {
      requested: 2,
      archived_card_ids: [],
      cascaded_card_ids: [],
      skipped: [],
    });
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    selectRows([ERP, CRM]);
    expect(await screen.findByText("2 cards selected")).toBeInTheDocument();
    const before = cardsCalls().length;
    await user.click(screen.getByRole("button", { name: BTN.archive }));
    let dialog = await screen.findByRole("dialog", { name: "Archive 2 Cards" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("2 cards selected")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: BTN.archive }));
    dialog = await screen.findByRole("dialog", { name: "Archive 2 Cards" });
    // Nothing can be submitted until a child strategy is chosen.
    const submit = within(dialog).getByRole("button", { name: "Archive" });
    expect(submit).toBeDisabled();
    await user.click(within(dialog).getByRole("radio", { name: "Archive all descendants too" }));
    await user.click(submit);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("post", "/cards/bulk-archive")[0].body).toEqual({
      card_ids: [CARD_IDS.erp, CARD_IDS.crm],
      child_strategy: "cascade",
      cascade_all_related: false,
    });
    await waitFor(() => expect(screen.queryByText("2 cards selected")).toBeNull());
    expect(gridStub.api().getSelectedRows()).toEqual([]);
    expect(cardsCalls().length).toBeGreaterThan(before);
  });

  it("archives a single card through the impact dialog, or cancels", async () => {
    mockApi.on("get", `/cards/${CARD_IDS.erp}/archive-impact`, {
      child_count: 0,
      descendant_count: 0,
      approved_descendant_count: 0,
      grandparent: null,
      children: [],
      related_cards: [],
    });
    mockApi.on("post", `/cards/${CARD_IDS.erp}/archive`, {});
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    selectRows([ERP]);
    expect(await screen.findByText("1 card selected")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: BTN.archive }));
    let dialog = await screen.findByRole("dialog", { name: "Archive Card" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("1 card selected")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: BTN.archive }));
    dialog = await screen.findByRole("dialog", { name: "Archive Card" });
    expect(await within(dialog).findByText(/Are you sure you want to archive/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Archive" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("post", `/cards/${CARD_IDS.erp}/archive`)).toHaveLength(1);
    await waitFor(() => expect(screen.queryByText("1 card selected")).toBeNull());
  });

  it("deletes archived cards permanently, in bulk or one at a time", async () => {
    mockApi.on("post", "/cards/bulk-delete", {
      requested: 2,
      deleted_card_ids: [],
      cascaded_card_ids: [],
      skipped: [],
    });
    mockApi.on("get", `/cards/${CARD_IDS.erpArchived}/archive-impact`, {
      child_count: 0,
      descendant_count: 0,
      approved_descendant_count: 0,
      grandparent: null,
      children: [],
      related_cards: [],
    });
    mockApi.on("delete", `/cards/${CARD_IDS.erpArchived}`, {});
    const { user } = renderInventory("/inventory?show_archived=true");
    await waitForRows(2);
    expect(screen.queryByRole("button", { name: BTN.archive })).toBeNull();

    selectRows([ERP_ARCHIVED, OLD_TOOL]);
    await user.click(await screen.findByRole("button", { name: BTN.deleteForever }));
    let dialog = await screen.findByRole("dialog", { name: "Permanently Delete 2 Cards" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await user.click(screen.getByRole("button", { name: BTN.deleteForever }));
    dialog = await screen.findByRole("dialog", { name: "Permanently Delete 2 Cards" });
    await user.click(within(dialog).getByRole("radio", { name: "Delete all descendants too" }));
    await user.click(within(dialog).getByRole("button", { name: "Delete Permanently" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("post", "/cards/bulk-delete")[0].body).toEqual({
      card_ids: [CARD_IDS.erpArchived, OLD_TOOL.id],
      child_strategy: "cascade",
      cascade_all_related: false,
    });

    // One card: the single-card dialog, and the card's own DELETE route.
    selectRows([ERP_ARCHIVED]);
    await user.click(await screen.findByRole("button", { name: BTN.deleteForever }));
    dialog = await screen.findByRole("dialog", { name: "Permanently Delete Card" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(screen.getByRole("button", { name: BTN.deleteForever }));
    dialog = await screen.findByRole("dialog", { name: "Permanently Delete Card" });
    await within(dialog).findByText(/Are you sure you want to permanently delete/);
    await user.click(within(dialog).getByRole("button", { name: "Delete Permanently" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("delete", `/cards/${CARD_IDS.erpArchived}`)).toHaveLength(1);
  });

  it("restores a selection of archived cards", async () => {
    mockApi.on("post", "/cards/bulk-restore", {
      requested: 2,
      restored_card_ids: [],
      skipped: [],
    });
    const { user } = renderInventory("/inventory?show_archived=true");
    await waitForRows(2);
    selectRows([ERP_ARCHIVED, OLD_TOOL]);
    await user.click(await screen.findByRole("button", { name: BTN.restore }));
    let dialog = await screen.findByRole("dialog", { name: "Restore 2 cards" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await user.click(screen.getByRole("button", { name: BTN.restore }));
    dialog = await screen.findByRole("dialog", { name: "Restore 2 cards" });
    await user.click(within(dialog).getByRole("button", { name: BTN.restore }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockApi.callsOf("post", "/cards/bulk-restore")[0].body).toEqual({
      card_ids: [CARD_IDS.erpArchived, OLD_TOOL.id],
    });
    await waitFor(() => expect(screen.queryByText("2 cards selected")).toBeNull());
  });

  it("clears the selection from the toolbar", async () => {
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    selectRows([ERP, CRM]);
    await user.click(await screen.findByRole("button", { name: "Clear Selection" }));
    expect(gridStub.api().getSelectedRows()).toEqual([]);
  });

  it("hides the destructive buttons from a user without the permissions", async () => {
    hookState.auth.user = makeUser({ permissions: { "inventory.view": true } });
    renderInventory("/inventory?show_archived=true");
    await waitForRows(2);
    selectRows([ERP_ARCHIVED]);
    expect(await screen.findByText("1 card selected")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: BTN.restore })).toBeNull();
    expect(screen.queryByRole("button", { name: BTN.deleteForever })).toBeNull();
    expect(screen.queryByRole("button", { name: BTN.create })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Column definitions
// ---------------------------------------------------------------------------

describe("InventoryPage colours", () => {
  const WHITE = createTheme().palette.common.white;
  const filled = (bg: string) => ({ backgroundColor: bg, color: WHITE });
  const option = (field: string, key: string) =>
    APPLICATION_TYPE.fields_schema
      .flatMap((s) => s.fields)
      .find((f) => f.key === field)!
      .options!.find((o) => o.key === key)!.color!;

  it("paints coloured chips white on their colour", async () => {
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    mount(gridStub.colDef("core_approval_status").cellRenderer({ value: "APPROVED" }));
    expect(screen.getByText("Approved").closest(".MuiChip-root")).toHaveStyle(
      filled(APPROVAL_STATUS_COLORS.APPROVED),
    );
    mount(gridStub.colDef("core_tags").cellRenderer({ value: ERP.tags }));
    expect(screen.getByText("On-Prem").closest(".MuiChip-root")).toHaveStyle({
      ...filled(ERP.tags![0].color!),
      height: "16px",
    });
    mount(gridStub.colDef("attr_businessCriticality").cellRenderer({ value: "missionCritical" }));
    expect(screen.getByText("Mission Critical").closest(".MuiChip-root")).toHaveStyle(
      filled(option("businessCriticality", "missionCritical")),
    );
  });

  it("paints the Archived status chip neutral", async () => {
    renderInventory("/inventory?show_archived=true");
    await waitForRows(2);
    mount(gridStub.colDef("core_status").cellRenderer({ value: "ARCHIVED" }));
    expect(screen.getByText("Archived").closest(".MuiChip-root")).toHaveStyle(filled(STATUS_COLORS.neutral));
  });

  it("paints a common single-select chip in its option colour", async () => {
    withMetamodel([...CARD_TYPES, VEHICLE_TYPE, VESSEL_TYPE], RELATION_TYPES);
    scriptCards([...ALL_CARDS, BUS, SHIP]);
    const { user } = renderInventory();
    await waitForRows(ALL_CARDS.filter((c) => c.status !== "ARCHIVED").length + 2);
    await applyFilters(user, { types: ["Vehicle", "Vessel"] });
    await waitFor(() => expect(gridStub.colDef("attr_grade")).toBeDefined());
    mount(gridStub.colDef("attr_grade").cellRenderer({ value: "a" }));
    expect(screen.getByText("Alpha").closest(".MuiChip-root")).toHaveStyle(filled(FLEET_FIELDS[0].options![0].color!));
  });

  it("colours the archive, restore and delete buttons of the selection bar", async () => {
    const first = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    selectRows([ERP]);
    expect(await screen.findByRole("button", { name: BTN.archive })).toHaveStyle({
      color: STATUS_CHIP_COLORS.warning.text,
    });
    first.unmount();
    renderInventory("/inventory?show_archived=true");
    await waitForRows(2);
    selectRows([ERP_ARCHIVED]);
    expect(await screen.findByRole("button", { name: BTN.restore })).toHaveStyle({
      color: STATUS_CHIP_COLORS.success.text,
    });
    expect(screen.getByRole("button", { name: BTN.deleteForever })).toHaveStyle({
      color: STATUS_CHIP_COLORS.error.text,
    });
  });
});

describe("InventoryPage column definitions", () => {
  it("renders the core cells", async () => {
    renderInventory("/inventory?type=Application");
    await waitForRows(3);

    const type = gridStub.colDef("core_type");
    mount(type.cellRenderer({ value: "Application" }));
    expect(screen.getByText("Application")).toBeInTheDocument();
    expect(type.cellRenderer({ value: "Nope" })).toBe("Nope");

    const subtype = gridStub.colDef("core_subtype");
    mount(subtype.cellRenderer({ value: "microservice" }));
    expect(screen.getByText("Microservice")).toBeInTheDocument();
    expect(subtype.cellRenderer({ value: "" })).toBe("");
    mount(subtype.cellRenderer({ value: "gone" }));
    expect(screen.getByText("gone")).toBeInTheDocument();

    const lifecycle = gridStub.colDef("core_lifecycle");
    expect(lifecycle.cellRenderer({ data: { lifecycle: undefined } })).toBe("");
    mount(lifecycle.cellRenderer({ data: ERP }));

    const approval = gridStub.colDef("core_approval_status");
    mount(approval.cellRenderer({ value: "APPROVED" }));
    expect(screen.getByText("Approved")).toBeInTheDocument();
    expect(approval.cellRenderer({ value: "NONSENSE" })).toBe("");

    const dq = gridStub.colDef("core_data_quality");
    mount(dq.cellRenderer({ value: 92 }));

    const tags = gridStub.colDef("core_tags");
    mount(tags.cellRenderer({ value: ERP.tags }));
    // As tall as the cell, or the chips stick to its top edge.
    expect(screen.getByTitle("On-Prem")).toHaveStyle({ height: "100%", alignContent: "center" });
    expect(tags.cellRenderer({ value: undefined })).toBeTruthy();
    const row = { ...ERP, tags: [] };
    expect(tags.valueSetter({ data: row, newValue: [CLOUD] })).toBe(true);
    expect(row.tags).toEqual([CLOUD]);
    expect(tags.valueSetter({ data: row, newValue: undefined })).toBe(true);
    expect(row.tags).toEqual([]);
    expect(tags.filterValueGetter({ data: ERP })).toBe("On-Prem");
    // No inferred data type: AG Grid would warn that the list has no parser.
    expect(tags.cellDataType).toBe(false);
  });

  it("renders the status cells when archived cards are shown", async () => {
    renderInventory("/inventory?show_archived=true");
    await waitForRows(2);
    const status = gridStub.colDef("core_status");
    mount(status.cellRenderer({ value: "ARCHIVED" }));
    expect(screen.getByText("Archived")).toBeInTheDocument();
    mount(status.cellRenderer({ value: "ACTIVE" }));
    expect(screen.getByText("Active")).toBeInTheDocument();
  });

  it("previews a card from the Name cell and keeps modifier-clicks for the browser", async () => {
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const name = gridStub.colDef("core_name");
    expect(name.cellRenderer({ data: undefined, value: "x" })).toBe("x");
    expect(name.cellRenderer({ data: undefined, value: undefined })).toBe("");

    const rowClick = vi.fn();
    mount(<div onClick={rowClick}>{name.cellRenderer({ data: ERP, value: ERP.name })}</div>);
    await user.click(screen.getByRole("button", { name: "Preview card" }));
    // The preview button neither bubbles to the row nor follows the link.
    expect(rowClick).not.toHaveBeenCalled();
    expect(await screen.findByTestId("card-preview")).toHaveAttribute("data-card-id", CARD_IDS.erp);
    await user.click(screen.getByTestId("preview-close"));
    await waitFor(() => expect(screen.queryByTestId("card-preview")).toBeNull());

    const link = screen.getByRole("link", { name: "ERP Core" });
    expect(link).toHaveAttribute("href", `/cards/${CARD_IDS.erp}`);
    // A modifier-click or middle-click stops at the link: the row never sees
    // it. The router leaves those to the browser, which jsdom cannot honour,
    // so their default is cancelled on the link itself (the target phase runs
    // before React's root listener, and the cell's stopPropagation would keep
    // a document-level guard from ever running).
    const quiet = (e: Event) => e.preventDefault();
    link.addEventListener("click", quiet);
    try {
      fireEvent.click(link, { ctrlKey: true });
      fireEvent.click(link, { metaKey: true });
      fireEvent.click(link, { shiftKey: true });
      fireEvent.click(link, { button: 1 });
    } finally {
      link.removeEventListener("click", quiet);
    }
    expect(rowClick).not.toHaveBeenCalled();
    // A plain click reaches the row, which is what navigates to the card.
    fireEvent.click(link);
    expect(rowClick).toHaveBeenCalledTimes(1);
  });

  it("resolves the Parent column through the loaded rows", async () => {
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const parent = gridStub.colDef("core_parent");
    await waitFor(() => expect(parent.valueFormatter({ value: CARD_IDS.erp })).toBe("ERP Core"));
    expect(gridStub.colDef("core_parent").filterValueGetter({ data: HR })).toBe("ERP Core");
    expect(gridStub.colDef("core_parent").filterValueGetter({ data: undefined })).toBe("");
    expect(gridStub.colDef("core_parent").comparator(CARD_IDS.erp, null)).toBeGreaterThan(0);
    const params = gridStub.colDef("core_parent").cellEditorParams({ data: ERP });
    expect(params.typeKey).toBe("Application");
    // ERP and its child HR are both excluded as parents of ERP.
    expect(params.excludeIds).toEqual([CARD_IDS.erp, HR.id]);
    expect(params.currentParent).toBeNull();
    expect(gridStub.colDef("core_parent").cellEditorParams({ data: HR }).currentParent?.name).toBe(
      "ERP Core",
    );
    expect(gridStub.cellValue("core_path", HR)).toBe("ERP Core");
  });

  it("builds the Link type column from the type's hierarchy labels", async () => {
    withMetamodel([APPLICATION_WITH_LABELS, ...CARD_TYPES.slice(2)], RELATION_TYPES);
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const col = gridStub.colDef("core_parent_label");
    expect(col).toBeDefined();
    expect(col.headerName).toBe("Link type");
    // Hidden options are not offered, but the dropdown reads as labels.
    expect(col.cellEditorParams.values).toEqual(["", "module"]);
    expect(col.cellEditorParams.formatValue("module")).toBe("Module of");
    expect(col.cellEditorParams.formatValue("")).toBe("");
    expect(col.filterValueGetter({ data: HR })).toBe("Module of");
    expect(col.filterValueGetter({ data: undefined })).toBe("");
    expect(col.valueFormatter({ value: "module" })).toBe("Module of");
    expect(col.valueFormatter({ value: "unknown" })).toBe("unknown");
    expect(col.comparator("module", "legacy")).toBeGreaterThan(0);
    expect(col.cellRenderer({ value: null })).toBeNull();
    mount(col.cellRenderer({ value: "module" }));
    expect(screen.getByText("Module of")).toBeInTheDocument();
    mount(col.cellRenderer({ value: "stale" }));
    expect(screen.getByText("stale")).toBeInTheDocument();
    expect(gridStub.colDef("core_parent_label").editable).toBe(false);
  });

  it("renders attribute cells: select chips, percentages, free text and URLs", async () => {
    renderInventory("/inventory?type=Application");
    await waitForRows(3);

    const crit = gridStub.colDef("attr_businessCriticality");
    mount(crit.cellRenderer({ value: "missionCritical" }));
    expect(screen.getByText("Mission Critical")).toBeInTheDocument();
    expect(crit.cellRenderer({ value: "nope" })).toBe("nope");
    expect(crit.cellRenderer({ value: "" })).toBe("");
    const bare = { ...ERP, attributes: undefined } as any;
    expect(crit.valueSetter({ data: bare, newValue: "businessCritical" })).toBe(true);
    expect(bare.attributes).toEqual({ businessCriticality: "businessCritical" });

    const coverage = gridStub.colDef("attr_coverage");
    expect(coverage.valueFormatter({ value: 75 })).toBe("75%");
    expect(coverage.valueFormatter({ value: "" })).toBe("");
    expect(coverage.valueFormatter({ value: null })).toBe("");
    expect(coverage.cellRenderer({ value: "" })).toBeNull();
    mount(coverage.cellRenderer({ value: 75 }));

    const notes = gridStub.colDef("attr_notes");
    expect(notes.cellRenderer({ value: "" })).toBeNull();
    const notesCell = mount(notes.cellRenderer({ value: HR.attributes!.notes }));
    expect(screen.getByRole("link", { name: "https://wiki.example/ledger" })).toHaveAttribute(
      "target",
      "_blank",
    );
    // Free text sits in TruncatedText: the whole note on hover when cut.
    const notesSpan = within(notesCell.container).getByTestId("truncated-text");
    expect(notesSpan).toHaveTextContent(HR.attributes!.notes as string);
    expect(within(notesSpan).getByRole("link")).toBeInTheDocument();
    expect(notes.cellEditor).toBe("agLargeTextCellEditor");

    const docs = gridStub.colDef("attr_docsUrl");
    expect(docs.cellRenderer({ value: null })).toBeNull();
    const plainUrl = mount(docs.cellRenderer({ value: "not a url" }));
    expect(within(plainUrl.container).getByTestId("truncated-text")).toHaveTextContent(
      /^not a url$/,
    );
    expect(within(plainUrl.container).queryByRole("link")).toBeNull();
    const urlCellMount = mount(docs.cellRenderer({ value: "https://docs.example/hr" }));
    const link = screen.getByRole("link", { name: "https://docs.example/hr" });
    expect(within(urlCellMount.container).getByTestId("truncated-text")).toContainElement(link);
    expect(link).toHaveAttribute("href", "https://docs.example/hr");
    // A single click follows the link; the second click of a double-click
    // edits the cell instead of opening a second tab. jsdom would try to
    // navigate on the first, so the default is cancelled at the document
    // AFTER the renderer's own handler has decided.
    const quiet = (e: Event) => e.preventDefault();
    document.addEventListener("click", quiet);
    try {
      const single = new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 });
      const seen: boolean[] = [];
      // On the React root, after the renderer's own (delegated) handler.
      urlCellMount.container.addEventListener("click", (e) => seen.push(e.defaultPrevented));
      link.dispatchEvent(single);
      const twice = new MouseEvent("click", { bubbles: true, cancelable: true, detail: 2 });
      link.dispatchEvent(twice);
      expect(seen).toEqual([false, true]);
    } finally {
      document.removeEventListener("click", quiet);
    }

    // A readonly attribute is never editable, even in grid-edit mode.
    expect(gridStub.colDef("attr_vendorScore").editable).toBe(false);
  });

  it("builds the common-field columns for a multi-type selection", async () => {
    withMetamodel([...CARD_TYPES, VEHICLE_TYPE, VESSEL_TYPE], RELATION_TYPES);
    scriptCards([...ALL_CARDS, BUS, SHIP]);
    const { user } = renderInventory();
    await waitForRows(ALL_CARDS.filter((c) => c.status !== "ARCHIVED").length + 2);
    await applyFilters(user, { types: ["Vehicle", "Vessel"] });
    await waitForRows(2);
    await waitFor(() => expect(gridStub.colDef("attr_grade")).toBeDefined());

    const grade = gridStub.colDef("attr_grade");
    expect(grade.valueFormatter({ value: "a" })).toBe("Alpha");
    mount(grade.cellRenderer({ value: "a" }));
    expect(screen.getByText("Alpha")).toBeInTheDocument();
    expect(grade.cellRenderer({ value: "zz" })).toBe("zz");
    expect(grade.cellRenderer({ value: undefined })).toBe("");
    expect(gridStub.cellValue("attr_grade", BUS)).toBe("a");
    expect(gridStub.cellValue("attr_grade", SHIP)).toBe("");

    const zones = gridStub.colDef("attr_zones");
    expect(zones.valueFormatter({ value: ["n"] })).toBe("North");
    mount(zones.cellRenderer({ value: ["n", "x"] }));
    expect(screen.getByText("North")).toBeInTheDocument();
    expect(screen.getByText("x")).toBeInTheDocument();

    expect(gridStub.colDef("attr_memo").cellRenderer({ value: "" })).toBeNull();
    const site = mount(gridStub.colDef("attr_site").cellRenderer({ value: "plain" }));
    expect(within(site.container).getByTestId("truncated-text")).toHaveTextContent(/^plain$/);
    expect(within(site.container).queryByRole("link")).toBeNull();
    expect(gridStub.colDef("attr_pct").valueFormatter({ value: 40 })).toBe("40%");
    // A shared boolean gets the boolean column too, not AG Grid's inference.
    const fleetOk = gridStub.colDef("attr_fleetOk");
    expect(fleetOk.cellEditor).toBe("agSelectCellEditor");
    expect(fleetOk.cellDataType).toBe(false);
    expect(fleetOk.valueFormatter({ value: false, node: {} })).toBe("No");
    expect(gridStub.colDef("attr_since")).toBeDefined();
    mount(gridStub.colDef("attr_gadget").cellRenderer({ value: "widget" }));
    // Cost columns exist for a user who may see costs…
    expect(gridStub.colDef("attr_price")).toBeDefined();
    // …and no multi-type column is ever editable.
    expect(gridStub.colDef("attr_grade").editable).toBeUndefined();
  });

  it("renders an extension-typed column read-only for a single type", async () => {
    withMetamodel([...CARD_TYPES, VEHICLE_TYPE, VESSEL_TYPE], RELATION_TYPES);
    scriptCards([...ALL_CARDS, BUS, SHIP]);
    const { user } = renderInventory("/inventory?type=Vehicle");
    await waitForRows(1);
    await user.click(screen.getByRole("button", { name: BTN.gridEdit }));
    await waitFor(() => expect(gridStub.colDef("attr_memo").editable).toBe(true));
    const gadget = gridStub.colDef("attr_gadget");
    expect(gadget.editable).toBe(false);
    mount(gadget.cellRenderer({ value: "widget" }));
    expect(screen.getByText("widget")).toBeInTheDocument();
  });

  describe("an extension-typed column's text", () => {
    afterEach(() => resetExtensionHost());

    /** Register `ext.acme.gadget`, drawn as "<value> gadgets", with or without `text`. */
    const registerGadget = (withText: boolean) =>
      registerExtension("acme", {
        key: "acme",
        sdkVersion: UI_SDK_VERSION,
        fieldTypes: [
          {
            type: "ext.acme.gadget",
            label: "Gadget",
            display: ({ value }) => (value ? <span>{`${String(value)} gadgets`}</span> : null),
            ...(withText ? { text: (value: unknown) => `${String(value)} gadgets` } : {}),
          },
        ],
      });

    const fleetGadget = { ...BUS, attributes: { ...BUS.attributes, gadget: "w1" } };

    it("filters on the extension's text in a single-type view", async () => {
      registerGadget(true);
      withMetamodel([...CARD_TYPES, VEHICLE_TYPE, VESSEL_TYPE], RELATION_TYPES);
      scriptCards([...ALL_CARDS, BUS, BUS_ANNEX, SHIP]);
      renderInventory("/inventory?type=Vehicle");
      await waitForRows(2);
      const gadget = gridStub.colDef("attr_gadget");
      expect(gadget.valueFormatter({ value: "w1" })).toBe("w1 gadgets");
      expect(gadget.filterValueGetter({ data: fleetGadget })).toBe("w1 gadgets");
      // A blank value stays blank: the extension is not asked to draw nothing.
      expect(gadget.filterValueGetter({ data: SHIP })).toBe("");
      // …and what the extension draws is what its column filters on.
      // The fleet types have no stakeholder roles, so nothing is skipped.
      expectDisplayTextContract(gridStub.colDefs(), gridStub.rows(), {
        extraRows: FLEET_CONTRACT_ROWS,
      });
    });

    it("shows the extension's text in a cell when the type has text but no display", async () => {
      registerExtension("acme", {
        key: "acme",
        sdkVersion: UI_SDK_VERSION,
        fieldTypes: [
          {
            type: "ext.acme.gadget",
            label: "Gadget",
            text: (value: unknown) => `${String(value)} stars`,
          },
        ],
      });
      withMetamodel([...CARD_TYPES, VEHICLE_TYPE, VESSEL_TYPE], RELATION_TYPES);
      scriptCards([...ALL_CARDS, BUS, BUS_ANNEX, SHIP]);
      renderInventory("/inventory?type=Vehicle");
      await waitForRows(2);
      const gadget = gridStub.colDef("attr_gadget");
      expect(gadget.filterValueGetter({ data: fleetGadget })).toBe("w1 stars");
      const { container } = render(gadget.cellRenderer({ value: "w1" }));
      expect(container.textContent).toBe("w1 stars");
      // Every cell shows exactly the text its column filters on.
      expectDisplayTextContract(gridStub.colDefs(), gridStub.rows(), {
        extraRows: FLEET_CONTRACT_ROWS,
      });
    });

    it("filters on the extension's text in a multi-type view too", async () => {
      registerGadget(true);
      withMetamodel([...CARD_TYPES, VEHICLE_TYPE, VESSEL_TYPE], RELATION_TYPES);
      scriptCards([...ALL_CARDS, BUS, SHIP]);
      const { user } = renderInventory();
      await waitForRows(ALL_CARDS.filter((c) => c.status !== "ARCHIVED").length + 2);
      await applyFilters(user, { types: ["Vehicle", "Vessel"] });
      await waitForRows(2);
      await waitFor(() => expect(gridStub.colDef("attr_gadget")).toBeDefined());
      const gadget = gridStub.colDef("attr_gadget");
      expect(gadget.valueFormatter({ value: "w1" })).toBe("w1 gadgets");
      expect(gadget.filterValueGetter({ data: fleetGadget })).toBe("w1 gadgets");
    });

    /** The column untouched by #1470: no formatter, so nothing for displayColumns to point at. */
    const expectPlainColumn = (gadget: Record<string, unknown>) => {
      expect(gadget).not.toHaveProperty("valueFormatter");
      expect(gadget).not.toHaveProperty("filterValueGetter");
      expect(gadget).not.toHaveProperty("cellDataType");
      expect(gadget).not.toHaveProperty("comparator");
      // It still renders through the registry.
      expect(typeof gadget.cellRenderer).toBe("function");
    };

    it("leaves the column as it was when the extension supplies no text (single type)", async () => {
      registerGadget(false);
      withMetamodel([...CARD_TYPES, VEHICLE_TYPE, VESSEL_TYPE], RELATION_TYPES);
      scriptCards([...ALL_CARDS, BUS, SHIP]);
      renderInventory("/inventory?type=Vehicle");
      await waitForRows(1);
      expectPlainColumn(gridStub.colDef("attr_gadget"));
    });

    it("leaves the column as it was when the extension supplies no text (several types)", async () => {
      registerGadget(false);
      withMetamodel([...CARD_TYPES, VEHICLE_TYPE, VESSEL_TYPE], RELATION_TYPES);
      scriptCards([...ALL_CARDS, BUS, SHIP]);
      const { user } = renderInventory();
      await waitForRows(ALL_CARDS.filter((c) => c.status !== "ARCHIVED").length + 2);
      await applyFilters(user, { types: ["Vehicle", "Vessel"] });
      await waitForRows(2);
      await waitFor(() => expect(gridStub.colDef("attr_gadget")).toBeDefined());
      expectPlainColumn(gridStub.colDef("attr_gadget"));
    });

    it("leaves the column as it was when no extension registers the type", async () => {
      withMetamodel([...CARD_TYPES, VEHICLE_TYPE, VESSEL_TYPE], RELATION_TYPES);
      scriptCards([...ALL_CARDS, BUS, SHIP]);
      renderInventory("/inventory?type=Vehicle");
      await waitForRows(1);
      expectPlainColumn(gridStub.colDef("attr_gadget"));
    });

    it("shows the stored value's text when the extension's text throws or returns no string", async () => {
      registerExtension("acme", {
        key: "acme",
        sdkVersion: UI_SDK_VERSION,
        fieldTypes: [
          {
            type: "ext.acme.gadget",
            label: "Gadget",
            display: () => null,
            text: (value: unknown) => {
              if (value === "boom") throw new Error("boom");
              return 42 as never;
            },
          },
        ],
      });
      withMetamodel([...CARD_TYPES, VEHICLE_TYPE, VESSEL_TYPE], RELATION_TYPES);
      scriptCards([...ALL_CARDS, BUS, SHIP]);
      renderInventory("/inventory?type=Vehicle");
      await waitForRows(1);
      const gadget = gridStub.colDef("attr_gadget");
      expect(gadget.valueFormatter({ value: "boom" })).toBe("boom");
      expect(gadget.valueFormatter({ value: 7 })).toBe("7");
      expect(gadget.valueFormatter({ value: null })).toBe("");
      expect(gadget.valueFormatter({ value: undefined })).toBe("");
      expect(gadget.filterValueGetter({ data: fleetGadget })).toBe("w1");
    });

    it("gives the column its formatter when the type registers after the page rendered", async () => {
      withMetamodel([...CARD_TYPES, VEHICLE_TYPE, VESSEL_TYPE], RELATION_TYPES);
      scriptCards([...ALL_CARDS, BUS, SHIP]);
      renderInventory("/inventory?type=Vehicle");
      await waitForRows(1);
      expectPlainColumn(gridStub.colDef("attr_gadget"));
      // The registry change alone re-renders the page and rebuilds the column
      // defs, inside the same act.
      act(() => {
        registerGadget(true);
      });
      expect(gridStub.colDef("attr_gadget").valueFormatter?.({ value: "w1" })).toBe("w1 gadgets");
      expect(gridStub.colDef("attr_gadget").filterValueGetter({ data: fleetGadget })).toBe(
        "w1 gadgets",
      );
    });
  });

  it("hides cost columns from a user without costs.view, across types too", async () => {
    hookState.auth.user = makeUser({ permissions: { "inventory.view": true } });
    withMetamodel([...CARD_TYPES, VEHICLE_TYPE, VESSEL_TYPE], RELATION_TYPES);
    scriptCards([...ALL_CARDS, BUS, SHIP]);
    const { user } = renderInventory();
    await waitFor(() => expect(gridStub.lastProps()).not.toBeNull());
    await applyFilters(user, { types: ["Vehicle", "Vessel"] });
    await waitFor(() => expect(gridStub.colDef("attr_grade")).toBeDefined());
    expect(gridStub.colDef("attr_price")).toBeUndefined();
  });

  it("builds one stakeholder column per role of the selected type", async () => {
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await waitFor(() => expect(gridStub.colDef("stakeholder_applicationOwner")).toBeDefined());
    const col = gridStub.colDef("stakeholder_applicationOwner");
    expect(col.headerName).toBe("Stakeholders: Application Owner");
    expect(gridStub.colDef("stakeholder_technicalApplicationOwner")).toBeDefined();

    const ref = ERP.stakeholders[0];
    expect(col.valueGetter({ data: ERP })).toEqual([ref]);
    expect(col.valueGetter({ data: undefined })).toEqual([]);
    expect(col.filterValueGetter({ data: ERP })).toBe("Test Member; member@test.local");
    // A role nobody holds filters as blank (the Blank option finds it), not "; ".
    expect(col.filterValueGetter({ data: { ...ERP, stakeholders: [] } })).toBe("");
    expect(col.filterValueGetter({ data: undefined })).toBe("");
    expect(col.valueFormatter({ value: [ref] })).toBe("member@test.local");
    expect(col.valueFormatter({ value: undefined })).toBe("");
    expect(col.comparator([ref], [])).toBeGreaterThan(0);

    const row = { ...ERP, stakeholders: [ref, { ...ref, role: "technicalApplicationOwner", user_id: "x" }] };
    const incoming = { ...ref, user_id: VIEWER_USER.id, user_display_name: "Test Viewer" };
    expect(col.valueSetter({ data: row, newValue: [incoming] })).toBe(true);
    // Other roles' refs are kept; this role's are replaced.
    expect(row.stakeholders.map((s) => s.user_id)).toEqual(["x", VIEWER_USER.id]);
    expect(col.valueSetter({ data: row, newValue: undefined })).toBe(true);
    expect(row.stakeholders.map((s) => s.user_id)).toEqual(["x"]);

    expect(col.cellRenderer({ value: [] })).toBe("");
    const many = [1, 2, 3, 4, 5].map((i) => ({
      id: `s${i}`,
      user_id: `u${i}`,
      user_display_name: i === 5 ? undefined : `Person ${i}`,
      user_email: i === 5 ? "five@test.local" : undefined,
      role: "applicationOwner",
    }));
    mount(col.cellRenderer({ value: many }));
    expect(screen.getByText("Person 1")).toBeInTheDocument();
    expect(screen.getByText("+2")).toBeInTheDocument();
    expect(screen.queryByText("five@test.local")).toBeNull();
    expect(col.valueFormatter({ value: many })).toContain("five@test.local");
  });

  it("formats the metadata columns through the user directory and the date format", async () => {
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await waitFor(() =>
      expect(gridStub.colDef("meta_created_by").valueFormatter({ value: MEMBER_USER.id })).toBe(
        "Test Member",
      ),
    );
    expect(gridStub.colDef("meta_updated_by").valueFormatter({ value: HR.updated_by })).toBe(
      HR.updated_by,
    );
    expect(gridStub.colDef("meta_created_by").valueFormatter({ value: undefined })).toBe("");
    expect(gridStub.colDef("meta_created_at").valueFormatter({ value: HR.created_at })).toContain(
      "2026-01-02",
    );
    expect(gridStub.colDef("meta_updated_at").valueFormatter({ value: HR.updated_at })).toContain(
      "2026-02-03",
    );
    expect(gridStub.colDef("meta_updated_at").valueFormatter({ value: undefined })).toBe("");
  });

  // #1470: Created by / Modified by hold a user id and show a name. Typing the
  // name into the header filter matched nothing, and the column sorted by id.
  it("filters and sorts Created by / Modified by on the name shown, not the user id", async () => {
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await waitFor(() =>
      expect(gridStub.colDef("meta_created_by").filterValueGetter({ data: HR })).toBe("Test Member"),
    );
    const createdBy = gridStub.colDef("meta_created_by");
    const updatedBy = gridStub.colDef("meta_updated_by");
    // A user missing from the directory shows, and filters on, the raw id.
    expect(updatedBy.filterValueGetter({ data: HR })).toBe(HR.updated_by);
    expect(createdBy.filterValueGetter({ data: { ...HR, created_by: undefined } })).toBeUndefined();
    // Still a text filter, whatever the first row holds.
    expect(createdBy.cellDataType).toBe(false);
    // "Test Admin" sorts before "Test Member"; the ids agree here, so compare
    // against a pair whose ids run the other way.
    expect(createdBy.comparator(MEMBER_USER.id, ADMIN_USER.id)).toBeGreaterThan(0);
    expect(createdBy.comparator(ADMIN_USER.id, MEMBER_USER.id)).toBeLessThan(0);
    expect(createdBy.comparator("00000000-0000-4000-8000-000000000000", MEMBER_USER.id)).toBeLessThan(0);
    expect(createdBy.comparator(undefined, MEMBER_USER.id)).toBe(-1);
  });

  it("filters every label column on the text its cell shows", async () => {
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const text = (id: string, row: Card) => gridStub.colDef(id).filterValueGetter({ data: row });
    expect(text("core_type", ERP)).toBe(gridStub.cellValue("core_type", ERP, { formatted: true }));
    expect(text("core_subtype", ERP)).toBe(gridStub.cellValue("core_subtype", ERP, { formatted: true }));
    expect(text("core_approval_status", ERP)).toBe(
      gridStub.cellValue("core_approval_status", ERP, { formatted: true }),
    );
    expect(text("core_lifecycle", ERP)).toBe(
      gridStub.cellValue("core_lifecycle", ERP, { formatted: true }),
    );
    expect(text("attr_businessCriticality", ERP)).toBe(
      gridStub.cellValue("attr_businessCriticality", ERP, { formatted: true }),
    );
    // …which is the option's label, not the key the card stores.
    expect(text("attr_businessCriticality", ERP)).not.toBe(ERP.attributes!.businessCriticality);
    expect(text("meta_created_via", { ...ERP, created_via: "ext" })).toBe("Extension");
    expect(text("meta_updated_via", { ...ERP, updated_via: "web" })).toBe("Web UI");
    // Columns that already declared their filter text keep it.
    expect(text("core_parent", HR)).toBe("ERP Core");
  });

  /** Columns the display-text contract cannot hold, each with its reason. */
  const CONTRACT_SKIPS = {
    "stakeholder_*":
      "the cell shows name chips; the filter reads names AND emails by design (own test above)",
  };

  /**
   * The fleet fixture is sparse: one Bus carrying what the core, metadata and
   * extension columns show, and a child of it for the Parent column.
   */
  const FLEET_CONTRACT_ROWS = [
    {
      ...BUS,
      attributes: { ...BUS.attributes, gadget: "w1", fleetOk: true },
      lifecycle: ERP.lifecycle,
      tags: ERP.tags,
      description: "Route 7, see https://fleet.example/7",
      alias: "Line 7",
      created_by: MEMBER_USER.id,
      updated_by: ADMIN_USER.id,
      created_via: "mcp",
      updated_via: "ext",
    },
    { ...SHIP, parent_id: BUS.id },
  ];

  it("holds the display-text contract on every column of a single-type view", async () => {
    // One relation per relation-type side Application shows, so every
    // relation column has a value to sample.
    const REL_ERP_FINANCE = {
      id: "7e1a0000-0000-4000-8000-000000000004",
      type: "relAppToBC",
      source_id: CARD_IDS.erp,
      target_id: CARD_IDS.finance,
      source: { id: CARD_IDS.erp, type: "Application", name: "ERP Core" },
      target: { id: CARD_IDS.finance, type: "BusinessCapability", name: "Finance" },
    };
    mockApi.on("get", /^\/relations\?card_type=/, [REL_ERP_PG, REL_ERP_TO_CRM, REL_ERP_FINANCE]);
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await waitFor(() => expect(gridStub.cellValue("rel_relAppToBC__out", ERP)).toBe("Finance"));
    expectDisplayTextContract(gridStub.colDefs(), gridStub.rows(), {
      skip: CONTRACT_SKIPS,
      // The fixture leaves the alias and the origin columns empty.
      extraRows: [
        {
          ...ERP,
          alias: "General Ledger",
          attributes: { ...ERP.attributes, alias: "General Ledger" },
          created_via: "mcp",
          updated_via: "ext",
        },
      ],
    });
  });

  it("holds the display-text contract on the common-field columns of a multi-type view", async () => {
    withMetamodel([...CARD_TYPES, VEHICLE_TYPE, VESSEL_TYPE], RELATION_TYPES);
    scriptCards([...ALL_CARDS, BUS, BUS_ANNEX, SHIP]);
    const { user } = renderInventory();
    await waitForRows(ALL_CARDS.filter((c) => c.status !== "ARCHIVED").length + 3);
    await applyFilters(user, { types: ["Vehicle", "Vessel"] });
    await waitForRows(3);
    await waitFor(() => expect(gridStub.colDef("attr_grade")).toBeDefined());
    // The fleet types have no stakeholder roles, so nothing is skipped.
    expectDisplayTextContract(gridStub.colDefs(), gridStub.rows(), {
      extraRows: FLEET_CONTRACT_ROWS,
    });
  });

  it("sorts a label column in the UI language, re-collating when the language changes", async () => {
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    // A user missing from the directory shows, and sorts by, the raw text.
    // Danish sorts "Å" after "Z"; German files it with "A".
    try {
      await act(async () => {
        await i18n.changeLanguage("da");
      });
      await waitFor(() =>
        expect(gridStub.colDef("meta_created_by").comparator("Åse", "Zed")).toBeGreaterThan(0),
      );
      await act(async () => {
        await i18n.changeLanguage("de");
      });
      await waitFor(() =>
        expect(gridStub.colDef("meta_created_by").comparator("Åse", "Zed")).toBeLessThan(0),
      );
    } finally {
      await act(async () => {
        await i18n.changeLanguage("en");
      });
    }
  });

  it("sorts lifecycle in phase order", async () => {
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const cmp = gridStub.colDef("core_lifecycle").comparator;
    // Alphabetically "End of Life" precedes "Plan"; a lifecycle runs the other way.
    expect(cmp("plan", "endOfLife")).toBeLessThan(0);
    expect(cmp("endOfLife", "active")).toBeGreaterThan(0);
    expect(cmp("", "plan")).toBeLessThan(0);
  });

  it("filters data quality and a percentage field as numbers, on the figure shown", async () => {
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const dq = gridStub.colDef("core_data_quality");
    expect([dq.filter, dq.cellDataType]).toEqual(["agNumberColumnFilter", false]);
    expect(dq.filterValueGetter({ data: { ...ERP, data_quality: 84.6 } })).toBe(85);
    expect(dq.filterValueGetter({ data: { ...ERP, data_quality: undefined } })).toBe(0);
    expect(dq.filterValueGetter({ data: undefined })).toBe(0);
    // A number filter keeps its numeric sort: no label comparator is installed.
    expect(dq.comparator).toBeUndefined();

    const coverage = gridStub.colDef("attr_coverage");
    expect(coverage.filter).toBe("agNumberColumnFilter");
    expect(coverage.filterValueGetter({ data: HR })).toBe(20);
    expect(coverage.filterValueGetter({ data: { ...HR, attributes: { coverage: "33.4" } } })).toBe(33);
    expect(coverage.filterValueGetter({ data: { ...HR, attributes: { coverage: "" } } })).toBeNull();
    expect(coverage.filterValueGetter({ data: { ...HR, attributes: { coverage: null } } })).toBeNull();
    expect(coverage.filterValueGetter({ data: { ...HR, attributes: undefined } })).toBeNull();
    expect(coverage.filterValueGetter({ data: undefined })).toBeNull();
  });

  describe("a stored column filter that still holds raw keys", () => {
    const stored = (model: Record<string, unknown>) =>
      localStorage.setItem(PREFS_KEY, JSON.stringify({ columnFilterModel: model }));
    /** The model the page hands the sidebar to save into a view. */
    const sidebarFilterModel = () =>
      JSON.parse(screen.getByTestId("filter-sidebar").getAttribute("data-column-filter-model")!);
    const equals = (filter: string) => ({ filterType: "text", type: "equals", filter });

    it("is translated to the name once the user directory has loaded", async () => {
      stored({ meta_created_by: equals(MEMBER_USER.id), core_name: equals("ERP Core") });
      renderInventory("/inventory?type=Application");
      await waitForRows(3);
      act(() => {
        gridStub.fire("gridReady");
      });
      await waitFor(() =>
        expect(gridStub.api().getFilterModel()).toEqual({
          meta_created_by: equals("Test Member"),
          core_name: equals("ERP Core"),
        }),
      );
      // …and the translated model is what the browser keeps from now on —
      // unmarked, as it is still a stored model nobody has edited.
      await waitFor(() =>
        expect(prefs().columnFilterModel.meta_created_by).toEqual(equals("Test Member")),
      );
      expect(prefs().columnFilterModel).not.toHaveProperty("__displayText");
      expect(sidebarFilterModel()).toEqual({
        meta_created_by: equals("Test Member"),
        core_name: equals("ERP Core"),
      });
    });

    it("is translated for a key column and a number column too", async () => {
      stored({
        core_approval_status: equals("BROKEN"),
        attr_businessCriticality: equals("missionCritical"),
        core_data_quality: equals("84.6"),
      });
      renderInventory("/inventory?type=Application");
      await waitForRows(3);
      act(() => {
        gridStub.fire("gridReady");
      });
      const label = gridStub.colDef("attr_businessCriticality").valueFormatter({
        value: "missionCritical",
      });
      expect(label).not.toBe("missionCritical");
      await waitFor(() =>
        expect(gridStub.api().getFilterModel()).toEqual({
          // "BROKEN" already reads as its English label "Broken": left alone.
          core_approval_status: equals("BROKEN"),
          attr_businessCriticality: equals(label),
          core_data_quality: { filterType: "number", type: "equals", filter: 85 },
        }),
      );
    });

    it("leaves a filter alone once the user has edited one", async () => {
      // The directory answers late, after the user has typed a filter.
      let release: (users: unknown) => void = () => {};
      mockApi.on("get", "/users", () => new Promise((resolve) => (release = resolve)));
      stored({ meta_created_by: equals(MEMBER_USER.id) });
      renderInventory("/inventory?type=Application");
      await waitForRows(3);
      act(() => {
        gridStub.fire("gridReady");
      });
      await waitFor(() =>
        expect(gridStub.api().getFilterModel()).toEqual({ meta_created_by: equals(MEMBER_USER.id) }),
      );
      const typed = { meta_created_by: equals(ADMIN_USER.id) };
      gridStub.api().setFilterModel(typed);
      act(() => {
        gridStub.fire("filterChanged");
      });
      await act(async () => {
        release(USERS);
      });
      await waitFor(() =>
        expect(gridStub.colDef("meta_created_by").valueFormatter({ value: ADMIN_USER.id })).toBe(
          "Test Admin",
        ),
      );
      expect(gridStub.api().getFilterModel()).toEqual(typed);
      // Stored as display text: marked in the prefs and in what a view saves,
      // never on the grid.
      expect(prefs().columnFilterModel).toEqual({ ...typed, __displayText: 1 });
      expect(sidebarFilterModel()).toEqual({ ...typed, __displayText: 1 });
    });

    it("is not translated when the stored model is marked as display text", async () => {
      // The user typed an option KEY as text on this version; it stays typed.
      const typed = { attr_businessCriticality: equals("missionCritical") };
      stored({ ...typed, __displayText: 1 });
      renderInventory("/inventory?type=Application");
      await waitForRows(3);
      act(() => {
        gridStub.fire("gridReady");
      });
      await waitFor(() =>
        expect(
          gridStub.colDef("attr_businessCriticality").valueFormatter({ value: "missionCritical" }),
        ).not.toBe("missionCritical"),
      );
      await waitFor(() => expect(gridStub.api().getFilterModel()).toEqual(typed));
      expect(prefs().columnFilterModel).toEqual({ ...typed, __displayText: 1 });
      expect(sidebarFilterModel()).toEqual({ ...typed, __displayText: 1 });
    });

    it("is not translated when a view applies a marked model, and the grid never sees the mark", async () => {
      const { user } = renderInventory("/inventory?type=Application");
      await waitForRows(3);
      act(() => {
        gridStub.fire("gridReady");
      });
      await waitFor(() =>
        expect(gridStub.colDef("meta_created_by").valueFormatter({ value: MEMBER_USER.id })).toBe(
          "Test Member",
        ),
      );
      const typed = { meta_updated_by: equals(MEMBER_USER.id) };
      holder.columnFilters = { ...typed, __displayText: 1 };
      await user.click(screen.getByTestId("apply-column-filters"));
      await waitFor(() => expect(gridStub.api().getFilterModel()).toEqual(typed));
      await waitFor(() => expect(prefs().columnFilterModel).toEqual({ ...typed, __displayText: 1 }));
      expect(gridStub.api().getFilterModel()).toEqual(typed);
    });

    it("stores a cleared model empty and unmarked", async () => {
      stored({ core_name: equals("x"), __displayText: 1 });
      const { user } = renderInventory("/inventory?type=Application");
      await waitForRows(3);
      act(() => {
        gridStub.fire("gridReady");
      });
      await waitFor(() => expect(gridStub.api().getFilterModel()).toEqual({ core_name: equals("x") }));
      holder.columnFilters = null;
      await user.click(screen.getByTestId("apply-column-filters"));
      await waitFor(() => expect(prefs().columnFilterModel).toEqual({}));
      expect(sidebarFilterModel()).toEqual({});
      // A stored legacy model applied next is translated again.
      holder.columnFilters = { meta_updated_by: equals(MEMBER_USER.id) };
      await user.click(screen.getByTestId("apply-column-filters"));
      await waitFor(() =>
        expect(gridStub.api().getFilterModel()).toEqual({ meta_updated_by: equals("Test Member") }),
      );
    });

    it("keeps translating after the grid echoes the stored model back", async () => {
      let release: (users: unknown) => void = () => {};
      mockApi.on("get", "/users", () => new Promise((resolve) => (release = resolve)));
      stored({ meta_created_by: equals(MEMBER_USER.id), attr_unknown: equals("x") });
      renderInventory("/inventory?type=Application");
      await waitForRows(3);
      act(() => {
        gridStub.fire("gridReady");
      });
      // The grid reports the model without the column it does not hold.
      gridStub.api().setFilterModel({ meta_created_by: equals(MEMBER_USER.id) });
      act(() => {
        gridStub.fire("filterChanged");
      });
      await act(async () => {
        release(USERS);
      });
      await waitFor(() =>
        expect(gridStub.api().getFilterModel()).toEqual({ meta_created_by: equals("Test Member") }),
      );
    });

    it("translates a stored subtype key and a stored type key to their labels", async () => {
      stored({
        core_subtype: equals("businessApplication"),
        core_type: equals("BusinessCapability"),
      });
      renderInventory("/inventory?type=Application");
      await waitForRows(3);
      act(() => {
        gridStub.fire("gridReady");
      });
      await waitFor(() =>
        expect(gridStub.api().getFilterModel()).toEqual({
          core_subtype: equals("Business Application"),
          core_type: equals("Business Capability"),
        }),
      );
    });

    it("applies a second view's filters after a first one, on an unchanged column set", async () => {
      // The shared date-format stub hands out new formatter functions on every
      // render, which rebuilds the column defs (and so re-runs the restore)
      // on any render at all. Pinned here, as the real hook memoises them, so
      // only the apply itself can push the second model onto the grid.
      const pinned = dateFormatModule.useDateFormat();
      const spy = vi.spyOn(dateFormatModule, "useDateFormat").mockReturnValue(pinned);
      try {
        const { user } = renderInventory("/inventory?type=Application");
        await waitForRows(3);
        act(() => {
          gridStub.fire("gridReady");
        });
        holder.columnFilters = { core_name: equals("first"), __displayText: 1 };
        await user.click(screen.getByTestId("apply-column-filters"));
        await waitFor(() =>
          expect(gridStub.api().getFilterModel()).toEqual({ core_name: equals("first") }),
        );
        holder.columnFilters = { core_name: equals("second"), __displayText: 1 };
        await user.click(screen.getByTestId("apply-column-filters"));
        await waitFor(() =>
          expect(gridStub.api().getFilterModel()).toEqual({ core_name: equals("second") }),
        );
      } finally {
        spy.mockRestore();
      }
    });

    it("translates a saved view's filters when the view is applied", async () => {
      const { user } = renderInventory("/inventory?type=Application");
      await waitForRows(3);
      act(() => {
        gridStub.fire("gridReady");
      });
      await waitFor(() =>
        expect(gridStub.colDef("meta_created_by").valueFormatter({ value: MEMBER_USER.id })).toBe(
          "Test Member",
        ),
      );
      // The user edits a filter first, so only "applying a view" can re-arm it.
      gridStub.api().setFilterModel({ core_name: equals("x") });
      act(() => {
        gridStub.fire("filterChanged");
      });
      holder.columnFilters = { meta_updated_by: equals(MEMBER_USER.id) };
      await user.click(screen.getByTestId("apply-column-filters"));
      await waitFor(() =>
        expect(gridStub.api().getFilterModel()).toEqual({ meta_updated_by: equals("Test Member") }),
      );
    });
  });

  it("renders the EOL cell with its provenance", async () => {
    mockApi.on("get", /^\/eol\/card-status/, {
      items: {
        [CARD_IDS.linux]: {
          status: "supported",
          source: "manual",
          eol_date: "2029-04-30",
          support_date: "2028-01-01",
        },
        [CARD_IDS.postgres]: {
          status: "eol",
          source: "api",
          eol_product: "postgresql",
          eol_cycle: "16",
          eol_date: null,
        },
      },
    });
    renderInventory("/inventory?type=ITComponent");
    await waitForRows(2);
    await waitFor(() => expect(gridStub.cellValue("core_eol", LINUX)).toBe("2029-04-30"));
    const col = gridStub.colDef("core_eol");
    expect(col.cellRenderer({ data: undefined })).toBe("");
    expect(col.cellRenderer({ data: { ...LINUX, id: "nothing" } })).toBe("");
    mount(col.cellRenderer({ data: LINUX, value: "2029-04-30" }));
    expect(screen.getByText("2029-04-30")).toBeInTheDocument();
    mount(col.cellRenderer({ data: POSTGRES, value: "" }));
    expect(col.valueFormatter({ value: "2029-04-30" })).toBe("2029-04-30");
    expect(col.valueFormatter({ value: "" })).toBe("");
  });

  it("renders relation cells, and opens the editor from one in grid-edit mode", async () => {
    mockApi.on("get", /^\/relations\?card_type=/, [REL_ERP_PG]);
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await waitFor(() => expect(gridStub.cellValue("rel_relAppToITC__out", ERP)).toBe("PostgreSQL"));
    const col = gridStub.colDef("rel_relAppToITC__out");
    expect(col.cellRenderer({ value: "", data: CRM })).toBe("");
    mount(col.cellRenderer({ value: "PostgreSQL", data: ERP }));
    expect(screen.getByText("PostgreSQL")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: BTN.gridEdit }));
    await waitFor(() => expect(gridStub.colDef("core_name").editable).toBe(true));
    mount(gridStub.colDef("rel_relAppToITC__out").cellRenderer({ value: "", data: CRM }));
    await user.click(screen.getByText("Click to edit"));
    const popover = await screen.findByTestId("relation-popover");
    expect(popover).toHaveAttribute("data-card-id", CARD_IDS.crm);
    expect(popover).toHaveAttribute("data-card-name", "CRM Cloud");
    expect(popover).toHaveAttribute("data-rel-types", "relAppToITC");
    expect(popover).toHaveAttribute("data-is-source", "true");
    const relCalls = mockApi.callsOf("get", /^\/relations\?card_type=/).length;
    await user.click(screen.getByTestId("relation-popover-changed"));
    await waitFor(() =>
      expect(mockApi.callsOf("get", /^\/relations\?card_type=/).length).toBeGreaterThan(relCalls),
    );
    await user.click(screen.getByTestId("relation-popover-close"));
    await waitFor(() => expect(screen.queryByTestId("relation-popover")).toBeNull());
  });

  it("shows a relation cell's names on hover only when the column cuts them", async () => {
    mockApi.on("get", /^\/relations\?card_type=/, [REL_ERP_PG]);
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await waitFor(() => expect(gridStub.cellValue("rel_relAppToITC__out", ERP)).toBe("PostgreSQL"));
    const readOnly = mount(
      gridStub.colDef("rel_relAppToITC__out").cellRenderer({ value: "PostgreSQL", data: ERP }),
    );
    const names = within(readOnly.container).getByText("PostgreSQL");
    expect(names).not.toHaveAttribute("title");
    // As tall as the cell, or the names stick to its top edge.
    expect(names.parentElement).toHaveStyle({ height: "100%", alignItems: "center" });
    expectTitleOnlyWhenCut(names, "PostgreSQL");
    readOnly.unmount();

    await user.click(screen.getByRole("button", { name: BTN.gridEdit }));
    await waitFor(() => expect(gridStub.colDef("core_name").editable).toBe(true));
    const editing = mount(
      gridStub.colDef("rel_relAppToITC__out").cellRenderer({ value: "PostgreSQL", data: ERP }),
    );
    const editNames = within(editing.container).getByText("PostgreSQL");
    expect(editNames).not.toHaveAttribute("title");
    expectTitleOnlyWhenCut(editNames, "PostgreSQL");
    editing.unmount();
  });

  it("says a grid-edit relation cell is still loading, whatever its width", async () => {
    mockApi.on("get", /^\/relations\?card_type=/, () => new Promise(() => {}));
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await user.click(screen.getByRole("button", { name: BTN.gridEdit }));
    await waitFor(() => expect(gridStub.colDef("core_name").editable).toBe(true));
    const { container } = mount(
      gridStub.colDef("rel_relAppToITC__out").cellRenderer({ value: "", data: CRM }),
    );
    const cell = container.querySelector<HTMLElement>("[title]")!;
    expect(cell).toHaveAttribute("title", "Loading relations…");
    expect(cell).toHaveTextContent("…");
    Object.defineProperty(cell, "scrollWidth", { configurable: true, value: 100 });
    Object.defineProperty(cell, "clientWidth", { configurable: true, value: 100 });
    fireEvent.mouseEnter(cell);
    expect(cell).toHaveAttribute("title", "Loading relations…");
  });

  it("says «loading» only on a grid-edit relation cell with nothing to show", async () => {
    mockApi.on("get", /^\/relations\?card_type=/, () => new Promise(() => {}));
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await user.click(screen.getByRole("button", { name: BTN.gridEdit }));
    await waitFor(() => expect(gridStub.colDef("core_name").editable).toBe(true));
    // Still loading, but the cell already holds names: those are what it shows,
    // on hover too once the column cuts them.
    const loading = mount(
      gridStub.colDef("rel_relAppToITC__out").cellRenderer({ value: "PostgreSQL", data: ERP }),
    );
    const names = within(loading.container).getByText("PostgreSQL");
    expect(names).not.toHaveAttribute("title");
    expectTitleOnlyWhenCut(names, "PostgreSQL");
  });

  it("never says «loading» on a loaded grid-edit relation cell with no relation", async () => {
    mockApi.on("get", /^\/relations\?card_type=/, [REL_ERP_PG]);
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await waitFor(() => expect(gridStub.cellValue("rel_relAppToITC__out", ERP)).toBe("PostgreSQL"));
    await user.click(screen.getByRole("button", { name: BTN.gridEdit }));
    await waitFor(() => expect(gridStub.colDef("core_name").editable).toBe(true));
    const empty = mount(
      gridStub.colDef("rel_relAppToITC__out").cellRenderer({ value: "", data: CRM }),
    );
    const cell = within(empty.container).getByText("Click to edit").parentElement!;
    expect(cell).not.toHaveAttribute("title");
    Object.defineProperty(cell, "scrollWidth", { configurable: true, value: 300 });
    Object.defineProperty(cell, "clientWidth", { configurable: true, value: 100 });
    fireEvent.mouseEnter(cell);
    expect(cell).not.toHaveAttribute("title");
  });

  it("builds one column per relation-type side, headed by its verb, each with its own cell", async () => {
    withMetamodel(CARD_TYPES, [...RELATION_TYPES, REL_APP_TO_ITC_HOSTS]);
    mockApi.on("get", /^\/relations\?card_type=/, [REL_ERP_PG, REL_ERP_HOSTED_LINUX, REL_ERP_TO_CRM]);
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await waitFor(() => expect(gridStub.cellValue("rel_relAppToITC__out", ERP)).toBe("PostgreSQL"));
    // Two relation types on Application → IT Component: two columns, two cells.
    expect(gridStub.cellValue("rel_relAppToITCHosts__out", ERP)).toBe("Linux Server");
    expect(gridStub.colDef("rel_relAppToITC__out").headerName).toBe("uses IT Component");
    expect(gridStub.colDef("rel_relAppToITCHosts__out").headerName).toBe("is hosted on IT Component");
    expect(gridStub.colDef("rel_relAppToBC__out").headerName).toBe("supports Business Capability");
    // A self-referencing type is an outgoing and an incoming column.
    expect(gridStub.colDef("rel_relAppToApp__out").headerName).toBe("sends data to Application");
    expect(gridStub.colDef("rel_relAppToApp__in").headerName).toBe("receives data from Application");
    expect(gridStub.cellValue("rel_relAppToApp__out", ERP)).toBe("CRM Cloud");
    expect(gridStub.cellValue("rel_relAppToApp__in", ERP)).toBe("");
    expect(gridStub.cellValue("rel_relAppToApp__in", CRM)).toBe("ERP Core");
    // No merged per-card-type column any more, and every side is on by default.
    expect(gridStub.colDef("rel_ITComponent")).toBeUndefined();
    expect(gridStub.colDef("rel_Application")).toBeUndefined();
    const relIds = gridStub
      .colDefs()
      .map((c) => c.colId ?? c.field)
      .filter((id: string) => id.startsWith("rel_"));
    // Same-target columns sit together, a self-pair's two sides adjacent.
    expect(relIds).toEqual([
      "rel_relAppToITC__out",
      "rel_relAppToITCHosts__out",
      "rel_relAppToBC__out",
      "rel_relAppToApp__out",
      "rel_relAppToApp__in",
    ]);
    expect(relIds.every((id: string) => gridStub.colDef(id).hide === false)).toBe(true);

    // The incoming column edits that one relation type, on its incoming side.
    await user.click(screen.getByRole("button", { name: BTN.gridEdit }));
    await waitFor(() => expect(gridStub.colDef("core_name").editable).toBe(true));
    mount(gridStub.colDef("rel_relAppToApp__in").cellRenderer({ value: "", data: CRM }));
    await user.click(screen.getByText("Click to edit"));
    const popover = await screen.findByTestId("relation-popover");
    expect(popover).toHaveAttribute("data-rel-types", "relAppToApp");
    expect(popover).toHaveAttribute("data-is-source", "false");
  });

  it("translates a layout saved with per-card-type relation columns onto the side columns", async () => {
    withMetamodel(CARD_TYPES, [...RELATION_TYPES, REL_APP_TO_ITC_HOSTS]);
    const itcFilter = { filterType: "text", type: "contains", filter: "Postgres" };
    const bcFilter = { filterType: "text", type: "contains", filter: "Finance" };
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({
        filters: { types: ["Application"] },
        columns: ["core_type", "core_name", "rel_ITComponent", "rel_Ghost"],
        coreTagsMerged: true,
        columnState: [{ colId: "rel_ITComponent", width: 250, sort: "asc", sortIndex: 0 }],
        columnOrder: ["rel_ITComponent", "core_name"],
        frozenColumns: ["rel_ITComponent"],
        columnFilterModel: { rel_ITComponent: itcFilter, rel_BusinessCapability: bcFilter },
        sortModel: [{ colId: "rel_ITComponent", sort: "asc" }],
      }),
    );
    renderInventory();
    await waitForRows(3);
    await act(async () => {
      gridStub.fire("gridReady");
    });
    await waitFor(() => expect(prefs().columns).toContain("rel_relAppToITC__out"));
    const saved = prefs();
    // The old id meant "the IT Component column" on every type related to IT
    // Component, so it becomes every such column, metamodel-wide and in place —
    // the Provider inventory's one included; an id that resolves to nothing is
    // left alone.
    const ITC_COLUMNS = [
      "rel_relAppToITC__out",
      "rel_relProviderToITC__out",
      "rel_relAppToITCHosts__out",
    ];
    expect(saved.columns).toEqual(["core_type", "core_name", ...ITC_COLUMNS, "rel_Ghost"]);
    expect(saved.frozenColumns).toEqual(ITC_COLUMNS);
    // They take the legacy column's place, ahead of Name as it was saved.
    const order: string[] = saved.columnOrder;
    expect(order).not.toContain("rel_ITComponent");
    const at = order.indexOf("rel_relAppToITC__out");
    expect(order.slice(at, at + 4)).toEqual([...ITC_COLUMNS, "core_name"]);
    expect(order.filter((id) => id === "rel_relAppToITC__out")).toHaveLength(1);
    // Width on every column, the sort on the selected type's first side only.
    const translatedState = [
      { colId: "rel_relAppToITC__out", width: 250, sort: "asc", sortIndex: 0 },
      { colId: "rel_relProviderToITC__out", width: 250 },
      { colId: "rel_relAppToITCHosts__out", width: 250 },
    ];
    expect(saved.columnState).toEqual(translatedState);
    expect(saved.sortModel).toEqual([{ colId: "rel_relAppToITC__out", sort: "asc" }]);
    // One side: the filter is renamed. Two sides: it cannot be split, so it goes.
    expect(saved.columnFilterModel).toEqual({ rel_relAppToBC__out: bcFilter });
    // The grid receives the translated layout and filters, never the stale ones.
    expect(gridStub.api().getFilterModel()).toEqual({ rel_relAppToBC__out: bcFilter });
    // The snapshot hands the grid the sort; the width rides on the colDefs,
    // carried over into the width preference and translated with it.
    expect(gridStub.api().getColumnState()).toEqual(
      translatedState.map(({ width: _width, ...rest }) => rest),
    );
    expect(saved.columnWidths).toEqual(Object.fromEntries(ITC_COLUMNS.map((id) => [id, 250])));
    expect(gridStub.colDef("rel_relAppToITC__out").width).toBe(250);
    expect(gridStub.colDef("rel_relAppToITCHosts__out").width).toBe(250);
    expect(gridStub.colDef("rel_relAppToITC__out").hide).toBe(false);
    expect(gridStub.colDef("rel_relAppToITCHosts__out").hide).toBe(false);
    expect(gridStub.colDef("rel_relAppToBC__out").hide).toBe(true);
    expect(gridStub.colDef("rel_relAppToITC__out").pinned).toBe("left");
    expect(gridStub.colDef("rel_relAppToITCHosts__out").pinned).toBe("left");
  });

  it("keeps a legacy relation column on every card type related to it", async () => {
    // Saved before the per-side columns: one shared selection, "show Application".
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({
        filters: { types: ["ITComponent"] },
        columns: ["core_type", "core_name", "rel_Application"],
        coreTagsMerged: true,
      }),
    );
    const { user } = renderInventory();
    await waitFor(() => expect(gridStub.colDef("rel_relAppToITC__in")?.hide).toBe(false));
    // IT Component reaches Provider too, but that column was never selected.
    expect(gridStub.colDef("rel_relProviderToITC__in").hide).toBe(true);
    await waitFor(() => expect(prefs().columns).not.toContain("rel_Application"));

    // Another type related to Application still shows its Application columns
    // (here both sides of the self-referencing type), though the translation
    // ran while IT Component was selected.
    holder.filters = { types: ["Application"] };
    await user.click(screen.getByTestId("apply-filters"));
    await waitFor(() => expect(gridStub.colDef("rel_relAppToApp__out")?.hide).toBe(false));
    expect(gridStub.colDef("rel_relAppToApp__in").hide).toBe(false);
    expect(gridStub.colDef("rel_relAppToITC__out").hide).toBe(true);
    expect(gridStub.colDef("rel_relAppToBC__out").hide).toBe(true);
    expect(prefs().columns).toEqual([
      "core_type",
      "core_name",
      "rel_relAppToITC__in",
      "rel_relAppToBC__in",
      "rel_relAppToApp__out",
      "rel_relAppToApp__in",
    ]);
  });

  it("gives a cross-type relation its own column at each end, so hiding one leaves the other", async () => {
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({
        filters: { types: ["Application"] },
        columns: ["core_type", "core_name", "rel_relAppToITC__out", "rel_relAppToITC__in"],
        coreTagsMerged: true,
      }),
    );
    const { user } = renderInventory();
    await waitFor(() => expect(gridStub.colDef("rel_relAppToITC__out")?.hide).toBe(false));
    expect(gridStub.colDef("rel_relAppToITC__in")).toBeUndefined();
    // Untick "uses IT Component" on the Application inventory…
    holder.columns = new Set(["core_type", "core_name", "rel_relAppToITC__in"]);
    await user.click(screen.getByTestId("set-columns"));
    await waitFor(() => expect(gridStub.colDef("rel_relAppToITC__out").hide).toBe(true));
    // …and "is used by Application" on the IT Component inventory stays on.
    holder.filters = { types: ["ITComponent"] };
    await user.click(screen.getByTestId("apply-filters"));
    await waitFor(() => expect(gridStub.colDef("rel_relAppToITC__in")?.hide).toBe(false));
    expect(gridStub.colDef("rel_relAppToITC__in").headerName).toBe("is used by Application");
    expect(gridStub.colDef("rel_relAppToITC__out")).toBeUndefined();
  });

  it("opens a view saved with per-card-type relation columns on the side columns", async () => {
    mockApi.on("get", /^\/bookmarks/, [
      {
        id: "bm-legacy",
        name: "Legacy layout",
        is_default: false,
        visibility: "private",
        odata_enabled: false,
        owner_id: "u1",
        is_owner: true,
        can_edit: true,
        filters: { types: ["Application"] },
        columns: ["core_type", "core_name", "rel_BusinessCapability"],
        column_state: [{ colId: "rel_BusinessCapability", width: 310 }],
      },
    ]);
    renderInventory("/inventory?view=bm-legacy");
    await waitForRows(3);
    await waitFor(() => expect(gridStub.colDef("rel_relAppToBC__out")?.hide).toBe(false));
    expect(gridStub.colDef("rel_relAppToITC__out").hide).toBe(true);
    await waitFor(() =>
      expect(prefs().columnState).toEqual([{ colId: "rel_relAppToBC__out", width: 310 }]),
    );
    expect(prefs().columns).not.toContain("rel_BusinessCapability");
    // The translated width reaches the grid, on the column def.
    await waitFor(() => expect(gridStub.colDef("rel_relAppToBC__out").width).toBe(310));
    expect(prefs().columnWidths).toEqual({ rel_relAppToBC__out: 310 });
    await act(async () => {
      gridStub.fire("gridReady");
    });
    expect(gridStub.api().getColumnState()).toEqual([{ colId: "rel_relAppToBC__out" }]);
  });

  it("switches grid-edit mode off when the faceted type may not be edited", async () => {
    hookState.auth.user = makeUser({
      permissions: { "inventory.view": true, "inventory.edit": true },
      type_permissions: { Application: { "inventory.edit": false } },
    });
    const { user } = renderInventory();
    await waitFor(() => expect(gridStub.lastProps()).not.toBeNull());
    await user.click(screen.getByRole("button", { name: BTN.gridEdit }));
    await waitFor(() => expect(gridStub.colDef("core_name").editable).toBe(true));
    await applyFilters(user, { types: ["Application"] });
    await waitFor(() => expect(gridStub.colDef("core_name").editable).toBe(false));
    expect(screen.queryByRole("button", { name: /Grid Edit$|Editing$/ })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Grid event handlers and inline edits
// ---------------------------------------------------------------------------

describe("InventoryPage grid handlers", () => {
  it("persists the sort and the layout the grid reports", async () => {
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    gridStub.api().applyColumnState({ state: [{ colId: "core_name", sort: "asc", width: 240 }] });
    act(() => {
      gridStub.fire("sortChanged");
    });
    await waitFor(() =>
      expect(prefs().sortModel).toEqual([{ colId: "core_name", sort: "asc" }]),
    );
    expect(prefs().columnState).toEqual([{ colId: "core_name", sort: "asc", width: 240 }]);

    // A drag end captures the layout and the order/freeze prefs with it.
    gridStub.api().applyColumnState({
      state: [{ colId: "core_name", pinned: "left", width: 260 }],
    });
    act(() => {
      gridStub.fire("dragStopped");
    });
    await waitFor(() => expect(prefs().columnState[0].width).toBe(260));
  });

  it("stores a freeze like any other after a switch to a right-to-left language", async () => {
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    try {
      await act(async () => {
        await i18n.changeLanguage("ar");
      });
      await waitFor(() => expect(gridStub.lastProps().enableRtl).toBe(true));
      const resized = {
        source: "uiColumnResized",
        finished: true,
        columns: [{ getColId: () => "core_name", getActualWidth: () => 300 }],
      };
      for (const [event, width, payload] of [
        ["sortChanged", 301, {}],
        ["columnResized", 302, resized],
      ] as const) {
        gridStub.api().applyColumnState({ state: [{ colId: "core_name", pinned: "right", width }] });
        act(() => {
          gridStub.fire(event, payload);
        });
        await waitFor(() =>
          expect(prefs().columnState).toEqual([{ colId: "core_name", pinned: "left", width }]),
        );
      }
    } finally {
      await act(async () => {
        await i18n.changeLanguage("en");
      });
    }
  });

  it("tracks column filters and clears them from the toolbar", async () => {
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    act(() => {
      gridStub.fire("gridReady");
    });
    expect(screen.queryByRole("button", { name: BTN.clearColumnFilters })).toBeNull();
    gridStub.api().setFilterModel({ core_name: { filterType: "text", type: "contains", filter: "ERP" } });
    act(() => {
      gridStub.fire("filterChanged");
    });
    const clear = await screen.findByRole("button", { name: BTN.clearColumnFilters });
    // A filter typed by hand is stored as display text (marked).
    await waitFor(() =>
      expect(prefs().columnFilterModel).toEqual({ core_name: expect.anything(), __displayText: 1 }),
    );
    await user.click(clear);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: BTN.clearColumnFilters })).toBeNull(),
    );
    expect(prefs().columnFilterModel).toEqual({});
  });

  it("restores a saved layout and filter model once the grid is ready", async () => {
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({
        columnState: [{ colId: "core_name", width: 333, hide: false, pinned: null }],
        columnFilterModel: { core_name: { filterType: "text", type: "contains", filter: "ERP" } },
      }),
    );
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    // Seeded from the prefs even before the grid reports anything.
    expect(screen.getByRole("button", { name: BTN.clearColumnFilters })).toBeInTheDocument();
    act(() => {
      gridStub.fire("gridReady");
    });
    // The snapshot no longer carries width onto the grid: a legacy layout's
    // width seeds the width preference, which the column def carries.
    await waitFor(() => expect(gridStub.api().getColumnState()).toEqual([{ colId: "core_name" }]));
    expect(gridStub.colDef("core_name").width).toBe(333);
    expect(gridStub.colDef("core_name").flex).toBeNull();
    expect(gridStub.api().getFilterModel()).toEqual({
      core_name: { filterType: "text", type: "contains", filter: "ERP" },
    });
  });

  it("counts the displayed rows from the grid's model", async () => {
    renderInventory("/inventory?type=Application&group_by=subtype&expand_group=microservice");
    await waitForRows(4);
    act(() => {
      gridStub.fire("modelUpdated");
    });
    // One expanded member plus the two collapsed headers' counts.
    expect(await screen.findByText("3 items")).toBeInTheDocument();
  });

  it("navigates on a plain row click only", async () => {
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const fireRowClick = (payload: Record<string, unknown>) =>
      act(() => {
        gridStub.fire("rowClicked", payload);
      });

    // A group header, a click on a link, a modifier-click and a middle-click
    // all stay on the page.
    fireRowClick({ data: { ...ERP, __group: { key: "x" } }, event: new MouseEvent("click") });
    const anchor = document.createElement("a");
    fireRowClick({ data: ERP, event: { target: anchor } });
    fireRowClick({ data: ERP, event: { ctrlKey: true } });
    fireRowClick({ data: ERP, event: { button: 1 } });
    fireRowClick({ data: ERP, event: { defaultPrevented: true } });
    // …so does a click while rows are selected, or in grid-edit mode.
    selectRows([CRM]);
    fireRowClick({ data: ERP, event: new MouseEvent("click") });
    selectRows([]);
    await user.click(screen.getByRole("button", { name: BTN.gridEdit }));
    fireRowClick({ data: ERP, event: new MouseEvent("click") });
    await user.click(screen.getByRole("button", { name: BTN.editing }));
    expect(screen.queryByTestId("card-page")).toBeNull();

    fireRowClick({ data: ERP, event: new MouseEvent("click") });
    expect(await screen.findByTestId("card-page")).toHaveAttribute("data-card-id", CARD_IDS.erp);
  });

  it("never writes or offers a field of an inactive or unlicensed extension", async () => {
    const types = CARD_TYPES.map((t) =>
      t.key !== "Application"
        ? t
        : {
            ...t,
            fields_schema: t.fields_schema.map((s) => ({
              ...s,
              fields: s.fields.map((f) =>
                f.key === "goLiveDate" ? { ...f, ext: "sample-ext", ext_locked: true } : f,
              ),
            })),
          },
    );
    withMetamodel(types, RELATION_TYPES);
    mockApi.on("patch", /^\/cards\//, {});
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await act(async () => {
      gridStub.editCell("attr_goLiveDate", ERP, "2031-01-01");
      gridStub.editCell("attr_notes", ERP, "fresh");
    });
    await waitFor(() =>
      expect(mockApi.callsOf("patch", /^\/cards\//).map((c) => c.body)).toEqual([
        { attributes: { ...ERP.attributes, notes: "fresh" } },
      ]),
    );

    await openMassEdit(user, [ERP]);
    await user.click(within(screen.getByRole("dialog")).getAllByRole("combobox")[0]);
    expect(await screen.findByRole("option", { name: "Notes" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Go-Live Date" })).toBeNull();
  });

  it("persists every kind of inline edit through the right endpoint", async () => {
    withMetamodel([APPLICATION_WITH_LABELS, ...CARD_TYPES.slice(2)], RELATION_TYPES);
    mockApi.on("patch", /^\/cards\//, {});
    mockApi.on("post", /\/tags$/, {});
    mockApi.on("delete", /\/tags\//, {});
    mockApi.on("post", "/stakeholders/bulk", { failed: 0 });
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await waitFor(() => expect(gridStub.colDef("stakeholder_applicationOwner")).toBeDefined());
    const patches = () => mockApi.callsOf("patch", /^\/cards\//).map((c) => [c.path, c.body]);
    const edit = async (col: string, row: Card, value: unknown, old?: unknown) => {
      await act(async () => {
        gridStub.editCell(col, row, value, old);
      });
    };

    await edit("core_name", ERP, "ERP Renamed");
    await edit("core_description", ERP, "A new description");
    await edit("core_alias", ERP, "");
    await edit("core_subtype", ERP, "microservice");
    await edit("core_parent_label", HR, "");
    await edit("attr_coverage", ERP, 50);
    await edit("attr_vendorScore", ERP, 1);
    await waitFor(() =>
      expect(patches()).toEqual([
        [`/cards/${CARD_IDS.erp}`, { name: "ERP Renamed" }],
        [`/cards/${CARD_IDS.erp}`, { description: "A new description" }],
        [`/cards/${CARD_IDS.erp}`, { alias: null }],
        [`/cards/${CARD_IDS.erp}`, { subtype: "microservice" }],
        [`/cards/${HR.id}`, { parent_label: null }],
        [`/cards/${CARD_IDS.erp}`, { attributes: { ...ERP.attributes, coverage: 50 } }],
      ]),
    );

    await edit("core_tags", ERP, [CLOUD], [ON_PREM]);
    await waitFor(() =>
      expect(mockApi.callsOf("post", `/cards/${CARD_IDS.erp}/tags`)[0]?.body).toEqual([CLOUD.id]),
    );
    expect(mockApi.callsOf("delete", `/cards/${CARD_IDS.erp}/tags/${ON_PREM.id}`)).toHaveLength(1);

    const ref = ERP.stakeholders[0];
    await edit("stakeholder_applicationOwner", ERP, [{ ...ref, user_id: VIEWER_USER.id }], [ref]);
    await waitFor(() =>
      expect(mockApi.callsOf("post", "/stakeholders/bulk")[0]?.body).toEqual({
        operations: [
          { action: "add", card_id: CARD_IDS.erp, user_id: VIEWER_USER.id, role: "applicationOwner" },
          { action: "remove", card_id: CARD_IDS.erp, user_id: MEMBER_USER.id, role: "applicationOwner" },
        ],
      }),
    );
    // An unchanged set sends nothing.
    await edit("stakeholder_applicationOwner", ERP, [ref], [ref]);
    expect(mockApi.callsOf("post", "/stakeholders/bulk")).toHaveLength(1);
  });

  it("reloads after a partially refused stakeholder write", async () => {
    mockApi.on("post", "/stakeholders/bulk", { failed: 1 });
    renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await waitFor(() => expect(gridStub.colDef("stakeholder_applicationOwner")).toBeDefined());
    const before = cardsCalls().length;
    await act(async () => {
      gridStub.editCell("stakeholder_applicationOwner", CRM, [{ user_id: VIEWER_USER.id }], []);
    });
    await waitFor(() => expect(cardsCalls().length).toBeGreaterThan(before));
  });

  it("shows the server's reason for a refused edit, or a fallback, and reloads", async () => {
    mockApi.fail("patch", `/cards/${CARD_IDS.erp}`, 409, "taken");
    mockApi.on("patch", `/cards/${CARD_IDS.crm}`, () => {
      throw "not an Error";
    });
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const before = cardsCalls().length;
    await act(async () => {
      gridStub.editCell("core_name", ERP, "Taken");
    });
    expect(await screen.findByText(`PATCH /cards/${CARD_IDS.erp} failed`)).toBeInTheDocument();
    await waitFor(() => expect(cardsCalls().length).toBeGreaterThan(before));
    // Escape dismisses the snackbar…
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText(`PATCH /cards/${CARD_IDS.erp} failed`)).toBeNull());

    await act(async () => {
      gridStub.editCell("core_name", CRM, "Nope");
    });
    expect(await screen.findByText("Could not save the change.")).toBeInTheDocument();
    // …and so does the alert's own close button.
    await user.click(screen.getByRole("button", { name: /close/i }));
    await waitFor(() => expect(screen.queryByText("Could not save the change.")).toBeNull());
    await act(async () => {
      gridStub.editCell("attr_coverage", CRM, 5);
    });
    expect(await screen.findByText("Could not save the value.")).toBeInTheDocument();
    await act(async () => {
      gridStub.editCell("core_parent", CRM, CARD_IDS.erp);
    });
    expect(await screen.findByText("Could not change the parent.")).toBeInTheDocument();
  });

  it("waits for an in-flight relation fetch before exporting the current view", async () => {
    let release: (v: unknown) => void = () => {};
    mockApi.on(
      "get",
      /^\/relations\?card_type=/,
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    // While the fetch is open, an empty relation cell says so rather than
    // reading as "no relations".
    const relCol = gridStub.colDef("rel_relAppToITC__out");
    mount(relCol.cellRenderer({ value: "", data: CRM }));
    expect(screen.getByTitle("Loading relations…")).toHaveTextContent("…");
    await user.click(screen.getByRole("button", { name: BTN.exportMenu }));
    expect(await screen.findByText("Waiting for relation columns to finish loading…")).toBeInTheDocument();
    await user.click(screen.getByText("Export current view"));
    expect(exportCurrentViewToExcel).not.toHaveBeenCalled();
    await act(async () => {
      release([REL_ERP_PG]);
    });
    await waitFor(() => expect(exportCurrentViewToExcel).toHaveBeenCalledTimes(1));
    const [rows, columns, opts] = vi.mocked(exportCurrentViewToExcel).mock.calls[0];
    expect(opts).toEqual({ sheetLabel: "Application" });
    expect(columns.map((c) => c.colId)).not.toContain("core_logo");
    expect(rows.find((r) => r.core_name === "ERP Core")?.rel_relAppToITC__out).toBe("PostgreSQL");
    // The header names the relationship, not just the card type.
    expect(columns.find((c) => c.colId === "rel_relAppToITC__out")?.headerName).toBe(
      "uses IT Component",
    );
  });

  it("exports every field through the full workbook writer", async () => {
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await user.click(screen.getByRole("button", { name: BTN.exportMenu }));
    expect(await screen.findByText("Export all fields")).toBeInTheDocument();
    // Escape dismisses the menu without exporting.
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText("Export all fields")).toBeNull());
    expect(exportToExcel).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: BTN.exportMenu }));
    await user.click(await screen.findByText("Export all fields"));
    expect(exportToExcel).toHaveBeenCalledTimes(1);
    const [rows, typeConfig, types, relTypes, opts] = vi.mocked(exportToExcel).mock.calls[0];
    expect(rows.map((r) => r.id)).toEqual(APPS.map((c) => c.id));
    expect(typeConfig?.key).toBe("Application");
    expect(types).toBe(hookState.metamodel.types);
    expect(relTypes.map((rt) => rt.key)).toEqual(RELATION_TYPES.map((rt) => rt.key));
    expect(opts).toEqual({ canViewCosts: true });
    expect(screen.queryByText(/Could not create the export/)).toBeNull();
  });

  it("says why an all-fields export failed and closes the menu (#1445)", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("Bad Request");
    vi.mocked(exportToExcel).mockRejectedValueOnce(failure);
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await user.click(screen.getByRole("button", { name: BTN.exportMenu }));
    await user.click(await screen.findByText("Export all fields"));
    expect(await screen.findByText("Could not create the export: Bad Request")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Export all fields")).toBeNull());
    expect(consoleError).toHaveBeenCalledWith(failure);
    consoleError.mockRestore();
  });

  it("names a generic reason when the all-fields export rejects with a non-Error", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(exportToExcel).mockRejectedValueOnce("boom");
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await user.click(screen.getByRole("button", { name: BTN.exportMenu }));
    await user.click(await screen.findByText("Export all fields"));
    expect(
      await screen.findByText("Could not create the export: Something went wrong"),
    ).toBeInTheDocument();
    expect(consoleError).toHaveBeenCalledWith("boom");
    consoleError.mockRestore();
  });

  it("says why a current-view export failed", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("Text length must not exceed 32767 characters");
    vi.mocked(exportCurrentViewToExcel).mockImplementationOnce(() => {
      throw failure;
    });
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await user.click(screen.getByRole("button", { name: BTN.exportMenu }));
    await user.click(await screen.findByText("Export current view"));
    await waitFor(() => expect(exportCurrentViewToExcel).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText(
        "Could not create the export: Text length must not exceed 32767 characters",
      ),
    ).toBeInTheDocument();
    expect(consoleError).toHaveBeenCalledWith(failure);
    consoleError.mockRestore();
  });

  it("names the card, column and length when a value is too long for an Excel cell", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new ExportCellTooLongError("Application", "description", "ERP Core", 40000);
    vi.mocked(exportToExcel).mockRejectedValueOnce(failure);
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await user.click(screen.getByRole("button", { name: BTN.exportMenu }));
    await user.click(await screen.findByText("Export all fields"));
    expect(
      await screen.findByText(
        'ERP Core: column "description" holds 40,000 characters, and an Excel cell takes ' +
          "at most 32,767. Shorten the value or filter that card out, then export again.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Could not create the export/)).toBeNull();
    expect(consoleError).toHaveBeenCalledWith(failure);
    consoleError.mockRestore();
  });

  it("applies a view's layout and filters, resets the columns, and collapses the sidebar", async () => {
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);

    holder.columnState = [
      { colId: "core_name", pinned: "left", width: 300 },
      { colId: "core_type", width: 140 },
    ];
    await user.click(screen.getByTestId("apply-column-state"));
    await waitFor(() => expect(gridStub.colDef("core_name").pinned).toBe("left"));
    // The order can land in a later commit than the pin.
    await waitFor(() => {
      const ids = gridStub.colDefs().map((c) => c.colId ?? c.field);
      expect(ids[0]).toBe("core_name");
      expect(ids.indexOf("core_name")).toBeLessThan(ids.indexOf("core_type"));
    });
    expect(prefs().frozenColumns).toEqual(["core_name"]);
    // The stored order is self-healing: every present column is folded in,
    // around the two the view named.
    const order: string[] = prefs().columnOrder;
    expect(order[0]).toBe("core_name");
    expect(order.indexOf("core_name")).toBeLessThan(order.indexOf("core_type"));
    expect(order).toContain("attr_coverage");

    holder.columnFilters = { core_type: { filterType: "text", type: "equals", filter: "App" } };
    await user.click(screen.getByTestId("apply-column-filters"));
    await waitFor(() => expect(prefs().columnFilterModel).toEqual(holder.columnFilters));
    holder.columnState = null;
    await user.click(screen.getByTestId("apply-column-state"));
    await waitFor(() => expect(prefs().frozenColumns).toEqual([]));

    holder.columns = new Set(["core_type", "core_name"]);
    await user.click(screen.getByTestId("set-columns"));
    await waitFor(() => expect(gridStub.colDef("core_tags").hide).toBe(true));
    await user.click(screen.getByTestId("reset-columns"));
    await waitFor(() => expect(gridStub.colDef("core_tags").hide).toBe(false));
    expect(gridStub.colDef("attr_coverage").hide).toBe(false);

    expect(screen.getByTestId("filter-sidebar")).toHaveAttribute("data-collapsed", "false");
    await user.click(screen.getByTestId("toggle-collapse"));
    expect(screen.getByTestId("filter-sidebar")).toHaveAttribute("data-collapsed", "true");
  });
});

// ---------------------------------------------------------------------------
// Chrome: toolbar, mobile drawer, logo menu, import
// ---------------------------------------------------------------------------

describe("InventoryPage chrome", () => {
  it("opens and closes the import dialog, reloading on completion", async () => {
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    await user.click(screen.getByRole("button", { name: BTN.importCards }));
    const dialog = await screen.findByTestId("import-dialog");
    expect(dialog).toHaveAttribute("data-type", "Application");
    const before = cardsCalls().length;
    await user.click(screen.getByTestId("import-complete"));
    await waitFor(() => expect(cardsCalls().length).toBeGreaterThan(before));
    await user.click(screen.getByTestId("import-close"));
    await waitFor(() => expect(screen.queryByTestId("import-dialog")).toBeNull());
  });

  it("changes a logo from its cell and reports it in a snackbar", async () => {
    mockApi.on("delete", `/cards/${CARD_IDS.erp}/logo`, {});
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    const logo = gridStub.colDef("core_logo");
    expect(logo).toBeDefined();
    expect(logo.cellRenderer({ data: undefined })).toBeNull();
    mount(logo.cellRenderer({ data: { ...ERP, logo_updated_at: "2026-05-01T00:00:00Z" } }));

    await user.click(screen.getByRole("button", { name: "Change logo" }));
    const menu = await screen.findByRole("menu");
    await user.click(within(menu).getByRole("menuitem", { name: /Remove logo$/ }));
    await waitFor(() =>
      expect(mockApi.callsOf("delete", `/cards/${CARD_IDS.erp}/logo`)).toHaveLength(1),
    );
    expect(await screen.findByText("Logo removed")).toBeInTheDocument();
    // The row is refreshed in place rather than reloaded.
    expect((gridStub.rows() as Card[]).find((c) => c.id === CARD_IDS.erp)?.logo_updated_at).toBeNull();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText("Logo removed")).toBeNull());
  });

  it("offers the mobile toolbar with the filters in a drawer", async () => {
    setViewportWidth(600);
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({
        columnFilterModel: { core_name: { filterType: "text", type: "contains", filter: "x" } },
      }),
    );
    const { user } = renderInventory("/inventory?type=Application");
    await waitForRows(3);
    expect(screen.queryByTestId("filter-sidebar")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Filters" }));
    expect(await screen.findByTestId("filter-sidebar")).toBeInTheDocument();
    // Escape closes the drawer; so does the sidebar's own collapse control.
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("filter-sidebar")).toBeNull());
    await user.click(screen.getByRole("button", { name: "Filters" }));
    expect(await screen.findByTestId("filter-sidebar")).toBeInTheDocument();
    await user.click(screen.getByTestId("toggle-collapse"));
    await waitFor(() => expect(screen.queryByTestId("filter-sidebar")).toBeNull());

    await user.click(screen.getByRole("button", { name: "Clear column filters" }));
    await waitFor(() => expect(prefs().columnFilterModel).toEqual({}));

    await user.click(screen.getByRole("button", { name: "Grid Edit" }));
    await waitFor(() => expect(gridStub.colDef("core_name").editable).toBe(true));
    await user.click(screen.getByRole("button", { name: "Editing" }));
    await waitFor(() => expect(gridStub.colDef("core_name").editable).toBe(false));

    await user.click(within(screen.getByLabelText("Export")).getByRole("button"));
    await user.click(await screen.findByText("Export all fields"));
    expect(exportToExcel).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Import" }));
    expect(await screen.findByTestId("import-dialog")).toBeInTheDocument();
    await user.click(screen.getByTestId("import-close"));

    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByTestId("create-dialog")).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Exported helpers
// ---------------------------------------------------------------------------

describe("buildInventoryFacetBindings — subtype and lifecycle facets", () => {
  const EMPTY_FILTERS: Filters = {
    types: [],
    search: "",
    subtypes: [],
    lifecyclePhases: [],
    dataQualityBands: [],
    orphanedOnly: false,
    staleOnly: false,
    eolStatuses: [],
    linkTypes: [],
    approvalStatuses: [],
    showArchived: false,
    attributes: {},
    relations: {},
    tagIds: [],
    mineScope: null,
  };

  it("reads and writes the subtype and lifecycle facets", () => {
    const filtersRef = {
      current: { ...EMPTY_FILTERS, subtypes: ["microservice"], lifecyclePhases: ["active"] },
    };
    let next = filtersRef.current;
    const setFilters = (updater: (prev: Filters) => Filters) => {
      next = updater(next);
    };
    const bindings = buildInventoryFacetBindings(filtersRef, setFilters, undefined);

    expect(bindings.core_subtype.getValues()).toEqual(["microservice"]);
    bindings.core_subtype.setValues(["saas"]);
    expect(next.subtypes).toEqual(["saas"]);
    expect(
      bindings.core_subtype.toFacetValue({ rawValue: "saas", filterValue: "SaaS" } as any),
    ).toBe("saas");

    expect(bindings.core_lifecycle.getValues()).toEqual(["active"]);
    bindings.core_lifecycle.setValues([EMPTY_VALUE]);
    expect(next.lifecyclePhases).toEqual([EMPTY_VALUE]);
    // A blank cell maps to the facet's "(empty)" option.
    expect(bindings.core_lifecycle.toFacetValue({ rawValue: "", filterValue: "x" } as any)).toBe(
      EMPTY_VALUE,
    );
  });
});

describe("inventory fill helpers", () => {
  it("reads a row's current value per field kind", () => {
    const ref = ERP.stakeholders[0];
    expect(currentFieldValue(ERP, "tags")).toEqual(ERP.tags);
    expect(currentFieldValue({ ...ERP, tags: undefined as any }, "tags")).toEqual([]);
    expect(currentFieldValue(ERP, "stakeholder_applicationOwner")).toEqual([ref]);
    expect(currentFieldValue(ERP, "stakeholder_other")).toEqual([]);
    expect(currentFieldValue(ERP, "attr_coverage")).toBe(75);
    expect(currentFieldValue({ ...ERP, attributes: undefined }, "attr_coverage")).toBeUndefined();
    expect(currentFieldValue(HR, "parent_id")).toBe(CARD_IDS.erp);
    expect(currentFieldValue(ERP, "parent_id")).toBeNull();
    expect(currentFieldValue(HR, "parent_label")).toBe("module");
    expect(currentFieldValue(ERP, "parent_label")).toBeNull();
    expect(currentFieldValue(ERP, "name")).toBe("ERP Core");
  });

  it("offers the fill handle only on columns that persist through a field", () => {
    expect(isInventoryFillable("core_name", { field: "name" })).toBe(false);
    expect(isInventoryFillable("core_logo", { field: "logo" })).toBe(false);
    expect(isInventoryFillable("rel_relAppToITC__out", { field: "rel_relAppToITC__out" })).toBe(false);
    expect(isInventoryFillable("ag-Grid-SelectionColumn", { field: "x" })).toBe(false);
    expect(isInventoryFillable("core_path", {})).toBe(false);
    expect(isInventoryFillable("core_description", { field: "description" })).toBe(true);
  });
});
