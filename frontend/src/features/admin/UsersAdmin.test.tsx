/**
 * Page test for the Users admin grid.
 *
 * AG Grid is stubbed (`@/test/agGridStub`): the assertions are about the
 * column definitions the page builds, the rows it hands over and what it does
 * when the grid reports a selection. Per-cell actions (edit, deactivate,
 * resend, delete, the inline role picker) live inside `cellRenderer`
 * closures, so the tests render one cell at a time through `renderCell` and
 * drive it the way a user would.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "@/i18n";
import { mockApi } from "@/test/apiMock";
import { gridStub } from "@/test/agGridStub";
import { installConfirm } from "@/test/dom";
import { expectDisplayTextContract } from "@/test/displayTextContract";
import { USERS, ADMIN_USER, MEMBER_USER, VIEWER_USER, INACTIVE_USER } from "@/test/fixtures/metamodel";
import { setViewportWidth } from "@/test/matchMedia";
import { adminUser, renderWithProviders } from "@/test/render";
import type { AppRole, SsoInvitation, User } from "@/types";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("ag-grid-react", () => import("@/test/agGridStub").then((m) => m.agGridReactModule()));

// A deterministic date formatter: the page only forwards values to the hook.
vi.mock("@/hooks/useDateFormat", async () => {
  const actual = await vi.importActual<typeof import("@/hooks/useDateFormat")>("@/hooks/useDateFormat");
  return {
    ...actual,
    useDateFormat: () => ({
      dateFormat: "YYYY-MM-DD",
      loading: false,
      formatDate: (d?: string | null) => (d ? `D[${d}]` : ""),
      formatDateTime: (d?: string | null) => (d ? `DT[${d}]` : ""),
      invalidate: vi.fn(),
      example: "",
    }),
  };
});

// The Roles tab is a page of its own with its own tests.
vi.mock("@/features/admin/RolesAdmin", () => ({
  default: ({ onRolesChanged }: { onRolesChanged: () => void }) => (
    <div data-testid="roles-admin">
      <button type="button" data-testid="roles-changed" onClick={onRolesChanged} />
    </div>
  ),
}));

// The sidebar is stubbed with escape hatches: all filtering flows through it,
// and a page test is about what the page does with a filter, not the sidebar's
// own chrome. The module's data exports stay real so the page derives its
// default column set from the same constants it ships with.
vi.mock("./UsersFilterSidebar", async () => {
  const actual = await vi.importActual<typeof import("./UsersFilterSidebar")>("./UsersFilterSidebar");
  type Props = Parameters<typeof actual.default>[0];
  const Stub = (p: Props) => (
    <div data-testid="users-sidebar" data-collapsed={String(p.collapsed)} data-width={p.width}>
      <button type="button" data-testid="sb-search" onClick={() => p.onFiltersChange({ ...p.filters, search: "viewer" })} />
      <button type="button" data-testid="sb-role-member" onClick={() => p.onFiltersChange({ ...p.filters, roles: ["member"] })} />
      <button type="button" data-testid="sb-status-inactive" onClick={() => p.onFiltersChange({ ...p.filters, statuses: ["inactive"] })} />
      <button type="button" data-testid="sb-status-invited" onClick={() => p.onFiltersChange({ ...p.filters, statuses: ["invited"] })} />
      <button type="button" data-testid="sb-auth-sso" onClick={() => p.onFiltersChange({ ...p.filters, authMethods: ["sso"] })} />
      <button type="button" data-testid="sb-invited" onClick={() => p.onFiltersChange({ ...p.filters, invited: true })} />
      <button type="button" data-testid="sb-collapse" onClick={p.onToggleCollapse} />
      <button type="button" data-testid="sb-columns" onClick={() => p.onSelectedColumnsChange(new Set(["name", "email"]))} />
      <button type="button" data-testid="sb-reset-columns" onClick={() => p.onResetColumns?.()} />
      <button type="button" data-testid="sb-width" onClick={() => p.onWidthChange(333)} />
      <button type="button" data-testid="sb-reset-widths" onClick={() => p.onResetColumnWidths?.()} />
      <span data-testid="sb-custom-widths">{String(p.hasCustomColumnWidths)}</span>
      <button type="button" data-testid="sb-freeze-email" onClick={() => p.onToggleFrozen("email")} />
      <span data-testid="sb-frozen">{Array.from(p.frozenColumns).join(",")}</span>
      <span data-testid="sb-order">{p.columnOrderItems.map((c) => c.colId).join(",")}</span>
      <span data-testid="sb-auth-methods">{JSON.stringify(p.filters.authMethods)}</span>
    </div>
  );
  return { ...actual, default: Stub };
});

vi.mock("./users/UserImportDialog", () => ({
  default: ({
    open,
    onClose,
    onComplete,
    existingUsers,
  }: {
    open: boolean;
    onClose: () => void;
    onComplete: () => void;
    existingUsers: User[];
  }) =>
    open ? (
      <div data-testid="import-dialog" data-existing={existingUsers.length}>
        <button
          type="button"
          data-testid="import-complete"
          onClick={() => {
            onComplete();
            onClose();
          }}
        />
      </div>
    ) : null,
}));

vi.mock("./users/BulkRoleDialog", () => ({
  default: ({
    open,
    onClose,
    onConfirm,
    selectedCount,
  }: {
    open: boolean;
    onClose: () => void;
    onConfirm: (roleKey: string) => Promise<void>;
    selectedCount: number;
  }) =>
    open ? (
      <div data-testid="bulk-role-dialog" data-count={selectedCount}>
        <button
          type="button"
          data-testid="bulk-role-confirm"
          onClick={() => {
            void onConfirm("viewer").then(onClose);
          }}
        />
      </div>
    ) : null,
}));

vi.mock("./users/userExcelExport", () => ({ exportUsersToXlsx: vi.fn() }));

import { exportUsersToXlsx } from "./users/userExcelExport";
import UsersAdmin from "./UsersAdmin";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const LS_KEY = "turboea_usersAdmin";
const USERS_PATH = "/users?include_inactive=true";

function role(overrides: Partial<AppRole> & { key: string; label: string }): AppRole {
  return {
    id: `role-${overrides.key}`,
    is_system: false,
    is_default: false,
    is_archived: false,
    color: "#1976d2",
    permissions: {},
    sort_order: 0,
    ...overrides,
  };
}

const ROLES: AppRole[] = [
  role({ key: "admin", label: "Admin", color: "#d32f2f", is_system: true }),
  role({ key: "member", label: "Member", color: "#1976d2", is_default: true }),
  role({ key: "viewer", label: "Viewer", color: "#9e9e9e" }),
  role({ key: "legacy", label: "Legacy", color: "#795548", is_archived: true }),
];

/** Active, invited through SSO; matched to `INVITATIONS` by email, case-insensitively. */
const INVITED_USER: User = {
  id: "00000000-0000-4000-8000-00000000e005",
  email: "invited@test.local",
  display_name: "Invited Person",
  role: "viewer",
  is_active: true,
  auth_provider: "sso",
};

/** Holds an archived role, has not finished setup, carries every date. */
const LEGACY_USER: User = {
  id: "00000000-0000-4000-8000-00000000f006",
  email: "legacy@test.local",
  display_name: "Legacy Holder",
  role: "legacy",
  is_active: true,
  auth_provider: "local",
  pending_setup: true,
  locale: "de",
  last_login: "2026-03-01T10:00:00Z",
  created_at: "2026-01-15T08:00:00Z",
};

const PAGE_USERS: User[] = [...USERS, INVITED_USER, LEGACY_USER];

/** An SSO account whose role the directory role map sets at every sign-in. */
const MANAGED_USER: User = {
  id: "00000000-0000-4000-8000-00000000a007",
  email: "managed@test.local",
  display_name: "Managed Person",
  role: "member",
  is_active: true,
  auth_provider: "sso",
  role_managed_externally: true,
};

const INVITATIONS: SsoInvitation[] = [
  { id: "inv-1", email: "Invited@Test.local", role: "viewer", created_at: "2026-02-01T00:00:00Z" },
];

const t = (key: string, opts?: Record<string, unknown>) => i18n.t(key, opts) as string;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function renderPage(user: User = adminUser()) {
  return renderWithProviders(<UsersAdmin />, { route: "/admin/users", user });
}

async function loaded(count = PAGE_USERS.length) {
  await waitFor(() =>
    expect(screen.getByTestId("ag-grid")).toHaveAttribute("data-row-count", String(count)),
  );
}

let mountedCell: { unmount: () => void } | null = null;

/**
 * Render one cell the way the grid would: its `cellRenderer` over one row. The
 * previous cell is unmounted first, so queries never see two copies of a button.
 */
function renderCell(colId: string, row: User) {
  mountedCell?.unmount();
  const def = gridStub.colDef(colId);
  const value = def.field ? (row as unknown as Record<string, unknown>)[def.field] : undefined;
  const el = def.cellRenderer({ data: row, value, colDef: def });
  const result = render(<div data-testid={`cell-${colId}`}>{el}</div>);
  mountedCell = result;
  return result;
}

const rowById = (id: string) => (gridStub.rows() as User[]).find((u) => u.id === id);

/** MUI buttons with a `startIcon` carry the icon's ligature text in their accessible name. */
const named = (label: string) => (name: string) => name === label || name.endsWith(` ${label}`);

/** The button a Tooltip labels — directly, or through the `<span>` a disabled button needs. */
function labelled(label: string): HTMLElement {
  const el = screen.getByLabelText(label);
  return el.tagName === "BUTTON" ? el : within(el).getByRole("button");
}

beforeEach(() => {
  localStorage.clear();
  gridStub.reset();
  mockApi.reset();
  vi.mocked(exportUsersToXlsx).mockClear();
  mockApi.on("get", USERS_PATH, () => [...PAGE_USERS]);
  mockApi.on("get", "/roles", ROLES);
  mockApi.on("get", "/users/invitations", INVITATIONS);
  mockApi.on("get", "/settings/sso/status", { enabled: false });
});

afterEach(() => {
  mountedCell = null;
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Load + columns
// ---------------------------------------------------------------------------

describe("UsersAdmin — load", () => {
  it("fetches users, roles, invitations and the SSO flag, then hands the rows to the grid", async () => {
    renderPage();
    expect(screen.getByText(t("admin:users.title"))).toBeInTheDocument();
    expect(screen.getByTestId("ag-grid")).toHaveAttribute("data-loading", "true");

    await loaded();

    expect(mockApi.callsOf("get", USERS_PATH)).toHaveLength(1);
    expect(mockApi.callsOf("get", "/roles")).toHaveLength(1);
    expect(mockApi.callsOf("get", "/users/invitations")).toHaveLength(1);
    expect(mockApi.callsOf("get", "/settings/sso/status")).toHaveLength(1);
    expect(screen.getByTestId("ag-grid")).toHaveAttribute("data-loading", "false");
    expect(screen.getByText(t("common:items", { count: PAGE_USERS.length }))).toBeInTheDocument();
  });

  it("shows the list failure as an alert the user can dismiss", async () => {
    mockApi.fail("get", USERS_PATH, 500, "boom");
    const { user } = renderPage();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(`GET ${USERS_PATH} failed`);
    expect(screen.getByTestId("ag-grid")).toHaveAttribute("data-row-count", "0");

    await user.click(within(alert).getByRole("button"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the table working when the supplementary fetches fail", async () => {
    mockApi.fail("get", "/roles");
    mockApi.fail("get", "/users/invitations");
    mockApi.fail("get", "/settings/sso/status");
    renderPage();
    await loaded();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Without roles the role column falls back to a plain chip of the key.
    renderCell("role", MEMBER_USER);
    expect(within(screen.getByTestId("cell-role")).getByText("member")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("escapes the empty-grid text it hands the grid as HTML", async () => {
    const original = i18n.t("admin:users.noUsers");
    i18n.addResource("en", "admin", "users.noUsers", "<img src=x onerror=alert(1)> & co");
    try {
      renderPage();
      await loaded();
      expect(gridStub.lastProps().overlayNoRowsTemplate).toBe(
        '<span style="padding: 12px;">&lt;img src=x onerror=alert(1)&gt; &amp; co</span>',
      );
    } finally {
      i18n.addResource("en", "admin", "users.noUsers", original);
    }
  });

  it("builds the default column set with the name column frozen", async () => {
    renderPage();
    await loaded();

    const ids = gridStub.colDefs().map((d) => d.colId ?? d.field);
    expect(ids).toEqual([
      "display_name",
      "email",
      "role",
      "auth_provider",
      "is_active",
      "last_login",
      "created_at",
      "locale",
      "pending_setup",
    ]);
    expect(gridStub.colDef("display_name").pinned).toBe("left");
    expect(gridStub.colDef("email").hide).toBe(false);
    expect(gridStub.colDef("created_at").hide).toBe(true);
    expect(gridStub.colDef("locale").hide).toBe(true);
    expect(gridStub.colDef("pending_setup").hide).toBe(true);
    expect(gridStub.colDef("display_name").headerName).toBe(t("admin:users.columns.name"));
    expect(gridStub.lastProps().getRowId({ data: MEMBER_USER })).toBe(MEMBER_USER.id);
    expect(gridStub.lastProps().getRowStyle({ data: INACTIVE_USER })).toEqual({ opacity: 0.7 });
    expect(gridStub.lastProps().getRowStyle({ data: MEMBER_USER })).toBeUndefined();
  });

  it("formats the date, locale and status cells", async () => {
    renderPage();
    await loaded();

    expect(gridStub.cellValue("last_login", LEGACY_USER, { formatted: true })).toBe(
      "DT[2026-03-01T10:00:00Z]",
    );
    expect(gridStub.cellValue("last_login", MEMBER_USER, { formatted: true })).toBe("—");
    expect(gridStub.cellValue("created_at", LEGACY_USER, { formatted: true })).toBe(
      "D[2026-01-15T08:00:00Z]",
    );
    expect(gridStub.cellValue("created_at", MEMBER_USER, { formatted: true })).toBe("—");
    expect(gridStub.cellValue("locale", LEGACY_USER, { formatted: true })).toBe("de");
    expect(gridStub.cellValue("locale", MEMBER_USER, { formatted: true })).toBe("—");
    // The status column's getter yields the facet tokens, not the boolean.
    expect(gridStub.cellValue("is_active", ADMIN_USER)).toBe("active");
    expect(gridStub.cellValue("is_active", INVITED_USER)).toBe("invited");
    expect(gridStub.cellValue("is_active", INACTIVE_USER)).toBe("inactive");
  });

  it("renders the auth, status and pending-setup chips per row", async () => {
    renderPage();
    await loaded();

    renderCell("auth_provider", INVITED_USER);
    expect(screen.getByText(t("admin:users.auth.sso"))).toBeInTheDocument();
    renderCell("auth_provider", LEGACY_USER);
    expect(screen.getByText(t("admin:users.auth.pendingSetup"))).toBeInTheDocument();
    renderCell("auth_provider", MEMBER_USER);
    expect(screen.getByText(t("admin:users.auth.local"))).toBeInTheDocument();

    renderCell("is_active", INVITED_USER);
    expect(screen.getByText(t("admin:users.status.invited"))).toBeInTheDocument();
    renderCell("is_active", ADMIN_USER);
    expect(screen.getByText(t("admin:users.status.active"))).toBeInTheDocument();
    renderCell("is_active", INACTIVE_USER);
    expect(screen.getByText(t("admin:users.status.disabled"))).toBeInTheDocument();

    const pending = gridStub.colDef("pending_setup");
    const { container: yes } = render(<>{pending.cellRenderer({ value: true })}</>);
    expect(yes.textContent).not.toContain("—");
    const { container: no } = render(<>{pending.cellRenderer({ value: false })}</>);
    expect(no.textContent).toContain("—");

    // Cells without a row (group rows) render nothing.
    expect(gridStub.colDef("auth_provider").cellRenderer({ data: undefined })).toBeNull();
    expect(gridStub.colDef("is_active").cellRenderer({ data: undefined })).toBeNull();
    expect(gridStub.colDef("role").cellRenderer({ data: undefined })).toBeNull();
    expect(gridStub.colDef("display_name").cellRenderer({ data: undefined })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Display text: what the header filter, the sort and Show matching read (#1470)
// ---------------------------------------------------------------------------

describe("UsersAdmin — display text", () => {
  it("filters every column on the text its cell shows", async () => {
    renderPage();
    await loaded();
    expectDisplayTextContract(gridStub.colDefs(), gridStub.rows(), {
      skip: {
        pending_setup:
          "an icon-only boolean: AG Grid infers a true / false filter for it, there is no text to type",
      },
    });
  });

  it("shows, filters and sorts the role by its label, falling back to the key", async () => {
    renderPage();
    await loaded();
    const role = gridStub.colDef("role");
    expect(role.valueFormatter({ value: "member" })).toBe("Member");
    expect(role.valueFormatter({ value: "ghost" })).toBe("ghost");
    expect(role.valueFormatter({ value: undefined })).toBe("");
    expect(role.valueFormatter({ value: "" })).toBe("");
    expect(role.filterValueGetter({ data: MEMBER_USER })).toBe("Member");
    expect(role.filterValueGetter({ data: VIEWER_USER })).toBe("Viewer");
  });

  it("reads the auth column as the three-way token and filters on its chip's label", async () => {
    renderPage();
    await loaded();
    const auth = gridStub.colDef("auth_provider");
    expect(auth.valueGetter({ data: INVITED_USER })).toBe("sso");
    expect(auth.valueGetter({ data: LEGACY_USER })).toBe("pending");
    expect(auth.valueGetter({ data: MEMBER_USER })).toBe("local");
    expect(auth.valueGetter({ data: undefined })).toBe("");
    expect(auth.valueFormatter({ value: "sso" })).toBe(t("admin:users.auth.sso"));
    expect(auth.valueFormatter({ value: "pending" })).toBe(t("admin:users.auth.pendingSetup"));
    expect(auth.valueFormatter({ value: "local" })).toBe(t("admin:users.auth.local"));
    expect(auth.valueFormatter({ value: "" })).toBe("");
    expect(auth.valueFormatter({ value: undefined })).toBe("");
    expect(auth.filterValueGetter({ data: LEGACY_USER })).toBe(t("admin:users.auth.pendingSetup"));
  });

  it("filters the status column on its chip's label", async () => {
    renderPage();
    await loaded();
    const status = gridStub.colDef("is_active");
    expect(status.valueFormatter({ value: "active" })).toBe(t("admin:users.status.active"));
    expect(status.valueFormatter({ value: "invited" })).toBe(t("admin:users.status.invited"));
    expect(status.valueFormatter({ value: "inactive" })).toBe(t("admin:users.status.disabled"));
    expect(status.valueFormatter({ value: "" })).toBe("");
    expect(status.valueFormatter({ value: undefined })).toBe("");
    expect(status.filterValueGetter({ data: INVITED_USER })).toBe(t("admin:users.status.invited"));
    expect(status.filterValueGetter({ data: INACTIVE_USER })).toBe(
      t("admin:users.status.disabled"),
    );
  });

  /** Right-click a cell and pick `item`; `rawValue` overrides the cell's raw value. */
  async function pickFromCellMenu(
    user: ReturnType<typeof renderPage>["user"],
    colId: string,
    row: User,
    item: string,
    rawValue?: unknown,
  ) {
    const props = gridStub.lastProps();
    const def = { ...props.defaultColDef, ...gridStub.colDef(colId) };
    const column = { getColId: () => colId, getColDef: () => def };
    await act(async () => {
      // The page keeps the api `onGridReady` hands it.
      const { api } = gridStub.fire("gridReady");
      if (rawValue !== undefined) {
        const real = api.getCellValue;
        vi.spyOn(api, "getCellValue").mockImplementation((p: { useFormatter?: boolean }) =>
          p.useFormatter ? real(p) : rawValue,
        );
      }
      props.onCellContextMenu({ column, node: { data: row }, event: { clientX: 10, clientY: 10 } });
    });
    const menu = await screen.findByRole("menu");
    await user.click(within(menu).getByText(item));
  }

  /** Right-click an auth cell and pick Show matching; `rawValue` overrides the cell's raw value. */
  const showMatchingOnAuth = (
    user: ReturnType<typeof renderPage>["user"],
    row: User,
    rawValue?: unknown,
  ) => pickFromCellMenu(user, "auth_provider", row, t("common:grid.showMatching"), rawValue);

  it("Show matching on an SSO auth cell sets the auth facet alone", async () => {
    const { user } = renderPage();
    await loaded();
    expect(screen.getByTestId("sb-auth-methods")).toHaveTextContent("[]");
    // The SSO chip's label is not the token "sso": only the raw value maps to the facet.
    await showMatchingOnAuth(user, INVITED_USER);
    await waitFor(() => expect(screen.getByTestId("sb-auth-methods")).toHaveTextContent('["sso"]'));
    // Facet-only: the chip's label is translated, so no column filter is written.
    expect(gridStub.api().getFilterModel()).toEqual({});
  });

  it.each([
    // The facet's "local" is every non-SSO account, pending or not: selecting
    // it would list both, so these chips filter the column on their own label.
    ["a pending setup", LEGACY_USER, "admin:users.auth.pendingSetup"],
    ["a local account", MEMBER_USER, "admin:users.auth.local"],
  ])(
    "Show matching on the auth cell of %s filters the column on its label, not the facet",
    async (_label, row, labelKey) => {
      const { user } = renderPage();
      await loaded();
      await showMatchingOnAuth(user, row);
      await waitFor(() =>
        expect(gridStub.api().getFilterModel()).toEqual({
          auth_provider: { filterType: "text", type: "equals", filter: t(labelKey) },
        }),
      );
      expect(screen.getByTestId("sb-auth-methods")).toHaveTextContent("[]");
    },
  );

  it("Show matching on a status cell narrows the rows through the facet alone, and Clear undoes it", async () => {
    const { user } = renderPage();
    await loaded();
    await pickFromCellMenu(user, "is_active", INACTIVE_USER, t("common:grid.showMatching"));
    await loaded(1);
    expect(rowById(INACTIVE_USER.id)).toBeDefined();
    expect(gridStub.api().getFilterModel()).toEqual({});
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await pickFromCellMenu(user, "is_active", INACTIVE_USER, t("common:grid.clearFilter"));
    await loaded();
    expect(gridStub.api().getFilterModel()).toEqual({});
  });

  it("Show matching on a role mirrors the role's own name into a column filter", async () => {
    const { user } = renderPage();
    await loaded();
    await pickFromCellMenu(user, "role", MEMBER_USER, t("common:grid.showMatching"));
    await loaded(PAGE_USERS.filter((u) => u.role === "member").length);
    expect((gridStub.rows() as User[]).every((u) => u.role === "member")).toBe(true);
    expect(gridStub.api().getFilterModel()).toEqual({
      role: { filterType: "text", type: "equals", filter: "Member" },
    });
  });

  it("sorts labels in the UI language, re-collating when the language changes", async () => {
    renderPage();
    await loaded();
    // Danish sorts "Å" after "Z"; German files it with "A".
    try {
      await act(async () => {
        await i18n.changeLanguage("da");
      });
      expect(gridStub.colDef("role").comparator("Åse", "Zed")).toBe(1);
      await act(async () => {
        await i18n.changeLanguage("de");
      });
      expect(gridStub.colDef("role").comparator("Åse", "Zed")).toBe(-1);
    } finally {
      await act(async () => {
        await i18n.changeLanguage("en");
      });
    }
  });

  it("reads the raw token, not the label the filter holds", async () => {
    const { user } = renderPage();
    await loaded();
    // The local row's filter text is the Local label; its raw value says sso.
    await showMatchingOnAuth(user, MEMBER_USER, "sso");
    await waitFor(() =>
      expect(screen.getByTestId("sb-auth-methods")).toHaveTextContent('["sso"]'),
    );
  });

  it("a blank auth value sets no auth facet", async () => {
    const { user } = renderPage();
    await loaded();
    await showMatchingOnAuth(user, MEMBER_USER, "");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(screen.getByTestId("sb-auth-methods")).toHaveTextContent("[]");
  });
});

// ---------------------------------------------------------------------------
// Inline role picker
// ---------------------------------------------------------------------------

describe("UsersAdmin — inline role change", () => {
  it("PATCHes the role picked in the row's select", async () => {
    mockApi.on("patch", `/users/${MEMBER_USER.id}`, (_p, body) => ({ ...MEMBER_USER, ...(body as object) }));
    const { user } = renderPage();
    await loaded();

    // The grid stub has no cell editor: the role lives in a MUI Select inside
    // the cell renderer, so `gridStub.editCell` is a no-op here by design.
    renderCell("role", MEMBER_USER);
    await user.click(screen.getByRole("combobox"));
    await user.click(screen.getByRole("option", { name: "Viewer" }));

    await waitFor(() =>
      expect(mockApi.callsOf("patch", `/users/${MEMBER_USER.id}`)[0]?.body).toEqual({ role: "viewer" }),
    );
    await waitFor(() => expect(rowById(MEMBER_USER.id)?.role).toBe("viewer"));
  });

  it("surfaces a failed role change as an alert", async () => {
    mockApi.fail("patch", `/users/${MEMBER_USER.id}`, 400, "nope");
    const { user } = renderPage();
    await loaded();

    renderCell("role", MEMBER_USER);
    await user.click(screen.getByRole("combobox"));
    await user.click(screen.getByRole("option", { name: "Viewer" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(`PATCH /users/${MEMBER_USER.id} failed`);
    expect(rowById(MEMBER_USER.id)?.role).toBe("member");
  });

  it("locks the signed-in admin's own role and flags an archived role", async () => {
    renderPage();
    await loaded();

    renderCell("role", ADMIN_USER);
    expect(screen.getByRole("combobox")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByLabelText(t("admin:users.selfRoleLockedTooltip"))).toBeInTheDocument();

    renderCell("role", LEGACY_USER);
    expect(screen.getByLabelText(t("admin:users.archivedRoleWarning"))).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Name cell actions
// ---------------------------------------------------------------------------

describe("UsersAdmin — row actions", () => {
  it("deactivates and re-activates a user through PATCH", async () => {
    mockApi.on("patch", `/users/${MEMBER_USER.id}`, (_p, body) => ({ ...MEMBER_USER, ...(body as object) }));
    const { user } = renderPage();
    await loaded();

    renderCell("display_name", MEMBER_USER);
    await user.click(labelled(t("admin:users.deactivateTooltip")));

    await waitFor(() =>
      expect(mockApi.callsOf("patch", `/users/${MEMBER_USER.id}`)[0]?.body).toEqual({ is_active: false }),
    );
    await waitFor(() => expect(rowById(MEMBER_USER.id)?.is_active).toBe(false));

    // The inactive row offers Activate (and Delete).
    renderCell("display_name", rowById(MEMBER_USER.id)!);
    await user.click(labelled(t("admin:users.activateTooltip")));
    await waitFor(() =>
      expect(mockApi.callsOf("patch", `/users/${MEMBER_USER.id}`)[1]?.body).toEqual({ is_active: true }),
    );
  });

  it("surfaces a failed toggle as an alert", async () => {
    mockApi.fail("patch", `/users/${MEMBER_USER.id}`);
    const { user } = renderPage();
    await loaded();
    renderCell("display_name", MEMBER_USER);
    await user.click(labelled(t("admin:users.deactivateTooltip")));
    expect(await screen.findByRole("alert")).toHaveTextContent("failed");
  });

  it("never offers to deactivate the signed-in user", async () => {
    renderPage();
    await loaded();
    renderCell("display_name", ADMIN_USER);
    const wrapper = screen.getByLabelText(t("admin:users.selfDeactivateTooltip"));
    expect(within(wrapper).getByRole("button")).toBeDisabled();
    expect(screen.queryByLabelText(t("admin:users.deactivateTooltip"))).not.toBeInTheDocument();
  });

  it("deletes an inactive user after confirmation", async () => {
    const confirm = installConfirm(true);
    mockApi.on("delete", `/users/${INACTIVE_USER.id}`, undefined);
    const { user } = renderPage();
    await loaded();

    renderCell("display_name", MEMBER_USER);
    expect(screen.queryByRole("button", { name: t("admin:users.deleteTooltip") })).not.toBeInTheDocument();

    renderCell("display_name", INACTIVE_USER);
    await user.click(screen.getByRole("button", { name: t("admin:users.deleteTooltip") }));

    expect(confirm).toHaveBeenCalledWith(
      t("admin:users.deleteConfirm", { name: INACTIVE_USER.display_name }),
    );
    await waitFor(() => expect(mockApi.callsOf("delete", `/users/${INACTIVE_USER.id}`)).toHaveLength(1));
    await loaded(PAGE_USERS.length - 1);
    expect(rowById(INACTIVE_USER.id)).toBeUndefined();
  });

  it("does nothing when the delete is declined, and reports a failed one", async () => {
    const confirm = installConfirm(false);
    const { user } = renderPage();
    await loaded();
    renderCell("display_name", INACTIVE_USER);
    await user.click(screen.getByRole("button", { name: t("admin:users.deleteTooltip") }));
    expect(confirm).toHaveBeenCalled();
    expect(mockApi.callsOf("delete")).toHaveLength(0);

    confirm.mockReturnValue(true);
    mockApi.fail("delete", `/users/${INACTIVE_USER.id}`);
    await user.click(screen.getByRole("button", { name: t("admin:users.deleteTooltip") }));
    expect(await screen.findByRole("alert")).toHaveTextContent("failed");
    await loaded();
  });

  it("re-sends and revokes an invitation from the invited user's row", async () => {
    mockApi.on("post", "/users/invitations/inv-1/resend", {});
    mockApi.on("delete", "/users/invitations/inv-1", undefined);
    const { user } = renderPage();
    await loaded();

    // Only the invited row carries the two invitation buttons.
    renderCell("display_name", MEMBER_USER);
    expect(screen.queryByRole("button", { name: t("admin:users.resendInviteTooltip") })).not.toBeInTheDocument();

    renderCell("display_name", INVITED_USER);
    await user.click(screen.getByRole("button", { name: t("admin:users.resendInviteTooltip") }));
    await waitFor(() => expect(mockApi.callsOf("post", "/users/invitations/inv-1/resend")).toHaveLength(1));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      t("admin:users.resendInviteSuccess", { email: INVITATIONS[0].email }),
    );

    await user.click(screen.getByRole("button", { name: t("admin:users.invitations.revokeTooltip") }));
    await waitFor(() => expect(mockApi.callsOf("delete", "/users/invitations/inv-1")).toHaveLength(1));
    // Once the invitation is gone the user reads as plain active.
    await waitFor(() => expect(gridStub.cellValue("is_active", INVITED_USER)).toBe("active"));
  });

  it("reports a failed re-send and a failed revoke", async () => {
    mockApi.fail("post", "/users/invitations/inv-1/resend", 500, "smtp");
    mockApi.fail("delete", "/users/invitations/inv-1");
    const { user } = renderPage();
    await loaded();
    renderCell("display_name", INVITED_USER);

    await user.click(screen.getByRole("button", { name: t("admin:users.resendInviteTooltip") }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      t("admin:users.resendInviteFailed", { error: "POST /users/invitations/inv-1/resend failed" }),
    );

    await user.click(screen.getByRole("button", { name: t("admin:users.invitations.revokeTooltip") }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("DELETE /users/invitations/inv-1 failed"),
    );
  });
});

describe("UsersAdmin — account lockout", () => {
  const LOCKED_UNTIL = new Date(Date.now() + 15 * 60_000).toISOString();
  const LOCKED_MEMBER: User = { ...MEMBER_USER, locked_until: LOCKED_UNTIL, failed_login_attempts: 5 };
  const LAPSED_MEMBER: User = {
    ...MEMBER_USER,
    locked_until: "2020-01-01T00:00:00Z",
    failed_login_attempts: 5,
  };

  function serveUsers(member: User) {
    mockApi.on("get", USERS_PATH, () => PAGE_USERS.map((u) => (u.id === member.id ? member : u)));
  }

  it("shows the Locked chip, with the lock's end time, only while the lock is in force", async () => {
    serveUsers(LOCKED_MEMBER);
    renderPage();
    await loaded();

    renderCell("display_name", rowById(MEMBER_USER.id)!);
    expect(screen.getByText(t("admin:users.locked"))).toBeInTheDocument();
    expect(
      screen.getByLabelText(t("admin:users.lockedUntil", { time: `DT[${LOCKED_UNTIL}]` })),
    ).toBeInTheDocument();
    expect(labelled(t("admin:users.unlock"))).toBeInTheDocument();

    // A lapsed lock and a never-locked row show neither the chip nor Unlock.
    renderCell("display_name", LAPSED_MEMBER);
    expect(screen.queryByText(t("admin:users.locked"))).not.toBeInTheDocument();
    expect(screen.queryByLabelText(t("admin:users.unlock"))).not.toBeInTheDocument();
    renderCell("display_name", VIEWER_USER);
    expect(screen.queryByText(t("admin:users.locked"))).not.toBeInTheDocument();
    expect(screen.queryByLabelText(t("admin:users.unlock"))).not.toBeInTheDocument();
  });

  it("unlocks through the API, reloads the list and the chip disappears", async () => {
    serveUsers(LOCKED_MEMBER);
    const unlocked: User = { ...MEMBER_USER, locked_until: null, failed_login_attempts: 0 };
    mockApi.on("post", `/users/${MEMBER_USER.id}/unlock`, () => {
      serveUsers(unlocked);
      return unlocked;
    });
    const { user } = renderPage();
    await loaded();
    expect(mockApi.callsOf("get", USERS_PATH)).toHaveLength(1);

    renderCell("display_name", rowById(MEMBER_USER.id)!);
    await user.click(labelled(t("admin:users.unlock")));

    await waitFor(() =>
      expect(mockApi.callsOf("post", `/users/${MEMBER_USER.id}/unlock`)).toHaveLength(1),
    );
    await waitFor(() => expect(mockApi.callsOf("get", USERS_PATH)).toHaveLength(2));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      t("admin:users.unlockSuccess", { name: MEMBER_USER.display_name }),
    );
    await waitFor(() => expect(rowById(MEMBER_USER.id)?.locked_until).toBeNull());

    renderCell("display_name", rowById(MEMBER_USER.id)!);
    expect(screen.queryByText(t("admin:users.locked"))).not.toBeInTheDocument();
    expect(screen.queryByLabelText(t("admin:users.unlock"))).not.toBeInTheDocument();
  });

  it("reports a failed unlock and keeps the lock", async () => {
    serveUsers(LOCKED_MEMBER);
    mockApi.fail("post", `/users/${MEMBER_USER.id}/unlock`, 500, "boom");
    const { user } = renderPage();
    await loaded();

    renderCell("display_name", rowById(MEMBER_USER.id)!);
    await user.click(labelled(t("admin:users.unlock")));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      t("admin:users.unlockFailed", { error: `POST /users/${MEMBER_USER.id}/unlock failed` }),
    );
    expect(mockApi.callsOf("get", USERS_PATH)).toHaveLength(1);
    expect(rowById(MEMBER_USER.id)?.locked_until).toBe(LOCKED_UNTIL);
  });
});

// ---------------------------------------------------------------------------
// Create user
// ---------------------------------------------------------------------------

describe("UsersAdmin — create user", () => {
  async function openCreate(user: ReturnType<typeof renderPage>["user"]) {
    await user.click(screen.getByRole("button", { name: named(t("admin:users.createUser")) }));
    return screen.getByRole("dialog");
  }

  it("validates the required fields before posting", async () => {
    const { user } = renderPage();
    await loaded();
    const dialog = await openCreate(user);
    expect(within(dialog).getByText(t("admin:users.create.emailHint"))).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: named(t("admin:users.createUser")) }));
    expect(within(dialog).getByText(t("admin:users.create.requiredFields"))).toBeInTheDocument();
    expect(mockApi.callsOf("post", "/users")).toHaveLength(0);
  });

  it("POSTs the form, appends the row and surfaces an email_error as a warning", async () => {
    mockApi.on("post", "/users", (_p, body) => {
      const b = body as Record<string, unknown>;
      return {
        id: "00000000-0000-4000-8000-00000000a999",
        email: b.email,
        display_name: b.display_name,
        role: b.role,
        is_active: true,
        email_sent: false,
        email_error: "SMTP refused the message",
      };
    });
    const { user } = renderPage();
    await loaded();
    const dialog = await openCreate(user);

    await user.type(within(dialog).getByLabelText(/Display Name/), "  New Person ");
    await user.type(within(dialog).getByLabelText(/^Email/), "new@test.local");
    await user.type(within(dialog).getByLabelText(/Password/), "s3cret");
    await user.click(within(dialog).getByRole("button", { name: named(t("admin:users.createUser")) }));

    await waitFor(() => expect(mockApi.callsOf("post", "/users")).toHaveLength(1));
    expect(mockApi.callsOf("post", "/users")[0].body).toEqual({
      email: "new@test.local",
      display_name: "New Person",
      password: "s3cret",
      role: "member",
      send_email: true,
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByRole("alert")).toHaveTextContent("SMTP refused the message");
    await loaded(PAGE_USERS.length + 1);
    // Invitations are refreshed so the new row can show as invited.
    expect(mockApi.callsOf("get", "/users/invitations")).toHaveLength(2);
  });

  async function createWithUntouchedRole(roles: AppRole[]) {
    mockApi.on("get", "/roles", roles);
    mockApi.on("post", "/users", (_p, body) => ({
      id: "00000000-0000-4000-8000-00000000a997",
      ...(body as object),
      is_active: true,
    }));
    const { user } = renderPage();
    await loaded();
    const dialog = await openCreate(user);
    const shown = within(dialog).getByRole("combobox").textContent;

    await user.type(within(dialog).getByLabelText(/Display Name/), "Default Person");
    await user.type(within(dialog).getByLabelText(/^Email/), "default@test.local");
    await user.click(within(dialog).getByRole("button", { name: named(t("admin:users.createUser")) }));
    await waitFor(() => expect(mockApi.callsOf("post", "/users")).toHaveLength(1));
    return { shown, body: mockApi.callsOf("post", "/users")[0].body as { role: string } };
  }

  it("pre-selects the role flagged as default and posts it (#1388)", async () => {
    const { shown, body } = await createWithUntouchedRole([
      role({ key: "admin", label: "Admin", is_system: true }),
      role({ key: "member", label: "Member" }),
      role({ key: "viewer", label: "Viewer", is_default: true }),
    ]);
    expect(shown).toBe("Viewer");
    expect(body.role).toBe("viewer");
  });

  it("pre-selects member when no role is flagged as default", async () => {
    const { shown, body } = await createWithUntouchedRole([
      role({ key: "member", label: "Member" }),
      role({ key: "viewer", label: "Viewer" }),
    ]);
    expect(shown).toBe("Member");
    expect(body.role).toBe("member");
  });

  it("sends a null password and no email when the boxes are left blank / unticked", async () => {
    mockApi.on("post", "/users", (_p, body) => ({
      id: "00000000-0000-4000-8000-00000000a998",
      ...(body as object),
      is_active: true,
    }));
    const { user } = renderPage();
    await loaded();
    const dialog = await openCreate(user);

    await user.type(within(dialog).getByLabelText(/Display Name/), "Quiet Person");
    await user.type(within(dialog).getByLabelText(/^Email/), "quiet@test.local");
    await user.click(within(dialog).getByRole("checkbox"));
    await user.click(within(dialog).getByRole("combobox"));
    await user.click(screen.getByRole("option", { name: "Viewer" }));
    await user.click(within(dialog).getByRole("button", { name: named(t("admin:users.createUser")) }));

    await waitFor(() => expect(mockApi.callsOf("post", "/users")).toHaveLength(1));
    expect(mockApi.callsOf("post", "/users")[0].body).toMatchObject({
      password: null,
      role: "viewer",
      send_email: false,
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the dialog open and shows the API error when the POST fails", async () => {
    mockApi.fail("post", "/users", 400, "duplicate");
    const { user } = renderPage();
    await loaded();
    const dialog = await openCreate(user);
    await user.type(within(dialog).getByLabelText(/Display Name/), "Dup");
    await user.type(within(dialog).getByLabelText(/^Email/), "dup@test.local");
    await user.click(within(dialog).getByRole("button", { name: named(t("admin:users.createUser")) }));

    expect(await within(dialog).findByText("POST /users failed")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: t("common:actions.cancel") }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("explains the SSO rule when SSO is enabled", async () => {
    mockApi.on("get", "/settings/sso/status", { enabled: true });
    const { user } = renderPage();
    await loaded();
    const dialog = await openCreate(user);
    expect(within(dialog).getByText(t("admin:users.create.ssoHint"))).toBeInTheDocument();
    expect(within(dialog).getByText(t("admin:users.create.passwordSsoHelperText"))).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Edit user
// ---------------------------------------------------------------------------

describe("UsersAdmin — edit user", () => {
  async function openEdit(user: ReturnType<typeof renderPage>["user"], row: User) {
    renderCell("display_name", row);
    await user.click(screen.getByRole("button", { name: t("admin:users.editTooltip") }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(t("admin:users.edit.title"))).toBeInTheDocument();
    return dialog;
  }

  it("PATCHes the edited fields, adding the password only when one was typed", async () => {
    mockApi.on("patch", `/users/${MEMBER_USER.id}`, (_p, body) => ({ ...MEMBER_USER, ...(body as object) }));
    const { user } = renderPage();
    await loaded();
    const dialog = await openEdit(user, MEMBER_USER);

    const name = within(dialog).getByLabelText(/Display Name/);
    expect(name).toHaveValue(MEMBER_USER.display_name);
    await user.clear(name);
    await user.type(name, "Renamed Member");
    await user.click(within(dialog).getByRole("button", { name: t("admin:users.edit.saveChanges") }));

    await waitFor(() => expect(mockApi.callsOf("patch", `/users/${MEMBER_USER.id}`)).toHaveLength(1));
    expect(mockApi.callsOf("patch")[0].body).toEqual({
      email: MEMBER_USER.email,
      display_name: "Renamed Member",
      role: "member",
      auth_provider: "local",
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(rowById(MEMBER_USER.id)?.display_name).toBe("Renamed Member");

    // Second round: a typed password rides along.
    const again = await openEdit(user, rowById(MEMBER_USER.id)!);
    await user.type(within(again).getByLabelText(/Password/), "hunter2");
    await user.click(within(again).getByRole("button", { name: t("admin:users.edit.saveChanges") }));
    await waitFor(() => expect(mockApi.callsOf("patch")).toHaveLength(2));
    expect(mockApi.callsOf("patch")[1].body).toMatchObject({ password: "hunter2" });
  });

  it("validates required fields and shows a failed save inside the dialog", async () => {
    mockApi.fail("patch", `/users/${MEMBER_USER.id}`, 409, "taken");
    const { user } = renderPage();
    await loaded();
    const dialog = await openEdit(user, MEMBER_USER);

    await user.clear(within(dialog).getByLabelText(/^Email/));
    await user.click(within(dialog).getByRole("button", { name: t("admin:users.edit.saveChanges") }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(t("admin:users.edit.requiredFields"));
    expect(mockApi.callsOf("patch")).toHaveLength(0);

    await user.type(within(dialog).getByLabelText(/^Email/), "member@test.local");
    await user.click(within(dialog).getByRole("button", { name: t("admin:users.edit.saveChanges") }));
    await waitFor(() =>
      expect(within(dialog).getByRole("alert")).toHaveTextContent(`PATCH /users/${MEMBER_USER.id} failed`),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("locks the role when an admin edits themselves and warns about an archived role", async () => {
    const { user } = renderPage();
    await loaded();
    const dialog = await openEdit(user, ADMIN_USER);
    expect(within(dialog).getByText(t("admin:users.selfRoleLockedTooltip"))).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: t("common:actions.cancel") }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    const legacy = await openEdit(user, LEGACY_USER);
    expect(within(legacy).getByText(t("admin:users.edit.archivedRoleWarning"))).toBeInTheDocument();
  });

  it("offers the auth-method switch when SSO is on and hides the password for SSO users", async () => {
    mockApi.on("get", "/settings/sso/status", { enabled: true });
    const { user } = renderPage();
    await loaded();
    const dialog = await openEdit(user, MEMBER_USER);

    expect(within(dialog).getByLabelText(/Password/)).toBeInTheDocument();
    const combos = within(dialog).getAllByRole("combobox");
    // First select is the auth method, second the role.
    await user.click(combos[0]);
    await user.click(screen.getByRole("option", { name: t("admin:users.auth.sso") }));
    expect(within(dialog).queryByLabelText(/Password/)).not.toBeInTheDocument();
    expect(within(dialog).getByText(t("admin:users.edit.ssoPasswordHint"))).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Bulk actions
// ---------------------------------------------------------------------------

describe("UsersAdmin — bulk actions", () => {
  const byId = new Map(PAGE_USERS.map((u) => [u.id, u]));
  const bulkReply = (_p: string, body: unknown) => {
    const b = body as { ids: string[]; updates: Partial<User> };
    return b.ids.map((id) => ({ ...byId.get(id)!, ...b.updates }));
  };

  async function selectAll(user: ReturnType<typeof renderPage>["user"]) {
    gridStub.fire("gridReady");
    await user.click(screen.getByTestId("select-all-rows"));
    expect(
      screen.getByText(t("admin:users.bulk.selected", { count: PAGE_USERS.length })),
    ).toBeInTheDocument();
  }

  it("changes the role of every selected user except the admin's own row", async () => {
    mockApi.on("patch", "/users/bulk", bulkReply);
    const { user } = renderPage();
    await loaded();
    await selectAll(user);

    await user.click(screen.getByRole("button", { name: named(t("admin:users.bulk.changeRole")) }));
    expect(screen.getByTestId("bulk-role-dialog")).toHaveAttribute("data-count", String(PAGE_USERS.length));
    await user.click(screen.getByTestId("bulk-role-confirm"));

    await waitFor(() => expect(mockApi.callsOf("patch", "/users/bulk")).toHaveLength(1));
    const body = mockApi.callsOf("patch", "/users/bulk")[0].body as { ids: string[]; updates: unknown };
    expect(body.updates).toEqual({ role: "viewer" });
    expect(body.ids).not.toContain(ADMIN_USER.id);
    expect(body.ids).toHaveLength(PAGE_USERS.length - 1);

    // The self-skip notice can show before the write's answer adds its own.
    await waitFor(() =>
      expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual(
        expect.arrayContaining([
          t("admin:users.bulk.selfSkipped"),
          t("admin:users.bulk.changeRoleSuccess", { count: PAGE_USERS.length - 1 }),
        ]),
      ),
    );
    await waitFor(() => expect(rowById(MEMBER_USER.id)?.role).toBe("viewer"));
    expect(rowById(ADMIN_USER.id)?.role).toBe("admin");
    // The selection is cleared after the write.
    expect(screen.queryByText(t("admin:users.bulk.selected", { count: PAGE_USERS.length }))).not.toBeInTheDocument();
  });

  it("deactivates everyone but the signed-in user, and activates everyone", async () => {
    mockApi.on("patch", "/users/bulk", bulkReply);
    const { user } = renderPage();
    await loaded();
    await selectAll(user);

    await user.click(screen.getByRole("button", { name: named(t("admin:users.bulk.deactivate")) }));
    await waitFor(() => expect(mockApi.callsOf("patch", "/users/bulk")).toHaveLength(1));
    const deactivate = mockApi.callsOf("patch", "/users/bulk")[0].body as { ids: string[]; updates: unknown };
    expect(deactivate.updates).toEqual({ is_active: false });
    expect(deactivate.ids).not.toContain(ADMIN_USER.id);
    expect(await screen.findByText(t("admin:users.bulk.deactivateSuccess", { count: PAGE_USERS.length - 1 }))).toBeInTheDocument();
    expect(rowById(VIEWER_USER.id)?.is_active).toBe(false);

    await selectAll(user);
    await user.click(screen.getByRole("button", { name: named(t("admin:users.bulk.activate")) }));
    await waitFor(() => expect(mockApi.callsOf("patch", "/users/bulk")).toHaveLength(2));
    const activate = mockApi.callsOf("patch", "/users/bulk")[1].body as { ids: string[]; updates: unknown };
    expect(activate.updates).toEqual({ is_active: true });
    expect(activate.ids).toHaveLength(PAGE_USERS.length);
    expect(await screen.findByText(t("admin:users.bulk.activateSuccess", { count: PAGE_USERS.length }))).toBeInTheDocument();
  });

  it("reports a failed bulk write", async () => {
    mockApi.fail("patch", "/users/bulk", 500, "boom");
    const { user } = renderPage();
    await loaded();
    await selectAll(user);
    await user.click(screen.getByRole("button", { name: named(t("admin:users.bulk.activate")) }));
    expect(await screen.findByText("PATCH /users/bulk failed")).toBeInTheDocument();
  });

  it("bulk-deletes after confirmation and keeps the rows the server skipped", async () => {
    const confirm = installConfirm(true);
    mockApi.on("post", "/users/bulk-delete", {
      deleted: PAGE_USERS.length - 2,
      skipped: [
        { id: ADMIN_USER.id, reason: "self" },
        { id: MEMBER_USER.id, reason: "active" },
      ],
    });
    const { user } = renderPage();
    await loaded();
    await selectAll(user);

    await user.click(screen.getByRole("button", { name: named(t("admin:users.bulk.delete")) }));
    expect(confirm).toHaveBeenCalledWith(t("admin:users.bulk.confirmDelete", { count: PAGE_USERS.length }));
    await waitFor(() => expect(mockApi.callsOf("post", "/users/bulk-delete")).toHaveLength(1));
    expect(mockApi.callsOf("post", "/users/bulk-delete")[0].body).toEqual({
      ids: PAGE_USERS.map((u) => u.id),
    });
    expect(
      await screen.findByText(
        t("admin:users.bulk.deleteSkipped", { deleted: PAGE_USERS.length - 2, skipped: 2 }),
      ),
    ).toBeInTheDocument();
    await loaded(2);
    expect(rowById(ADMIN_USER.id)).toBeDefined();
    expect(rowById(MEMBER_USER.id)).toBeDefined();
  });

  it("reports a clean bulk delete, and skips the POST when declined", async () => {
    const confirm = installConfirm(false);
    mockApi.on("post", "/users/bulk-delete", { deleted: PAGE_USERS.length, skipped: [] });
    const { user } = renderPage();
    await loaded();
    await selectAll(user);

    await user.click(screen.getByRole("button", { name: named(t("admin:users.bulk.delete")) }));
    expect(mockApi.callsOf("post", "/users/bulk-delete")).toHaveLength(0);

    confirm.mockReturnValue(true);
    await user.click(screen.getByRole("button", { name: named(t("admin:users.bulk.delete")) }));
    expect(
      await screen.findByText(t("admin:users.bulk.deleteSuccess", { count: PAGE_USERS.length })),
    ).toBeInTheDocument();
    await loaded(0);
  });

  it("clears the selection from the toolbar", async () => {
    const { user } = renderPage();
    await loaded();
    await selectAll(user);
    await user.click(screen.getByTitle(t("admin:users.bulk.clear")));
    expect(screen.queryByText(t("admin:users.bulk.selected", { count: PAGE_USERS.length }))).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Export / import / tabs
// ---------------------------------------------------------------------------

describe("UsersAdmin — export, import and tabs", () => {
  it("exports the filtered list and reports the count", async () => {
    const { user } = renderPage();
    await loaded();
    await user.click(screen.getByTestId("sb-role-member"));
    await loaded(2);

    await user.click(screen.getByRole("button", { name: named(t("admin:users.export")) }));
    expect(exportUsersToXlsx).toHaveBeenCalledTimes(1);
    const exported = vi.mocked(exportUsersToXlsx).mock.calls[0][0];
    expect(exported.map((u) => u.id)).toEqual([MEMBER_USER.id, INACTIVE_USER.id]);
    expect(screen.getByRole("alert")).toHaveTextContent(t("admin:users.exportSuccess", { count: 2 }));
  });

  it("disables export when nothing is listed", async () => {
    mockApi.on("get", USERS_PATH, []);
    renderPage();
    await waitFor(() => expect(screen.getByTestId("ag-grid")).toHaveAttribute("data-loading", "false"));
    expect(screen.getByRole("button", { name: named(t("admin:users.export")) })).toBeDisabled();
  });

  it("opens the import dialog and reloads users + invitations when it completes", async () => {
    const { user } = renderPage();
    await loaded();
    expect(screen.queryByTestId("import-dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: named(t("admin:users.import.button")) }));
    expect(screen.getByTestId("import-dialog")).toHaveAttribute("data-existing", String(PAGE_USERS.length));
    await user.click(screen.getByTestId("import-complete"));

    await waitFor(() => expect(mockApi.callsOf("get", USERS_PATH)).toHaveLength(2));
    expect(mockApi.callsOf("get", "/users/invitations")).toHaveLength(2);
    expect(screen.queryByTestId("import-dialog")).not.toBeInTheDocument();
  });

  it("switches to the Roles tab and refetches roles when that page reports a change", async () => {
    const { user } = renderPage();
    await loaded();
    await user.click(screen.getByRole("tab", { name: t("admin:users.tabs.roles") }));
    expect(screen.getByTestId("roles-admin")).toBeInTheDocument();
    expect(screen.queryByTestId("ag-grid")).not.toBeInTheDocument();

    await user.click(screen.getByTestId("roles-changed"));
    await waitFor(() => expect(mockApi.callsOf("get", "/roles")).toHaveLength(2));

    await user.click(screen.getByRole("tab", { name: t("admin:users.tabs.users") }));
    await loaded();
  });
});

// ---------------------------------------------------------------------------
// Filters, columns and prefs
// ---------------------------------------------------------------------------

describe("UsersAdmin — filters, columns and persisted prefs", () => {
  it("applies every sidebar filter client-side", async () => {
    const { user } = renderPage();
    await loaded();

    await user.click(screen.getByTestId("sb-search"));
    await loaded(1);
    expect(rowById(VIEWER_USER.id)).toBeDefined();

    // Each hatch replaces the previous filter with its own.
    await user.click(screen.getByTestId("sb-status-inactive"));
    await loaded(0);
    expect(screen.getByText(t("common:items", { count: 0 }))).toBeInTheDocument();
  });

  it("filters by status, auth method and the invited switch", async () => {
    const { user } = renderPage();
    await loaded();

    await user.click(screen.getByTestId("sb-status-inactive"));
    await loaded(1);
    expect(rowById(INACTIVE_USER.id)).toBeDefined();

    // Reset through the search hatch chain is awkward; the hatches compose, so
    // clear by reloading the page per facet.
  });

  it.each([
    ["sb-status-invited", INVITED_USER.id],
    ["sb-auth-sso", INVITED_USER.id],
    ["sb-invited", INVITED_USER.id],
  ])("narrows to the invited SSO user through %s", async (hatch, expectedId) => {
    const { user } = renderPage();
    await loaded();
    await user.click(screen.getByTestId(hatch));
    await loaded(1);
    expect(rowById(expectedId)).toBeDefined();
  });

  it("hides columns the sidebar deselects, resets them, and persists every pref", async () => {
    const { user } = renderPage();
    await loaded();

    await user.click(screen.getByTestId("sb-columns"));
    await waitFor(() => expect(gridStub.colDef("role").hide).toBe(true));
    expect(gridStub.colDef("email").hide).toBe(false);
    expect(screen.getByTestId("sb-order")).toHaveTextContent("display_name,email");

    await user.click(screen.getByTestId("sb-reset-columns"));
    await waitFor(() => expect(gridStub.colDef("role").hide).toBe(false));

    // The stub's `setColumnsPinned` is a no-op, so a freeze is observed the way
    // a header drag into the pinned region is: the grid reports it on dragStopped.
    gridStub.fire("gridReady");
    await user.click(screen.getByTestId("sb-freeze-email"));
    act(() => {
      gridStub.api().applyColumnState({
        state: [
          { colId: "display_name", pinned: "left" },
          { colId: "email", pinned: "left" },
        ],
      });
      gridStub.fire("dragStopped");
    });
    await waitFor(() => expect(gridStub.colDef("email").pinned).toBe("left"));
    expect(screen.getByTestId("sb-frozen")).toHaveTextContent("display_name,email");

    await user.click(screen.getByTestId("sb-width"));
    expect(screen.getByTestId("users-sidebar")).toHaveAttribute("data-width", "333");
    await user.click(screen.getByTestId("sb-collapse"));
    expect(screen.getByTestId("users-sidebar")).toHaveAttribute("data-collapsed", "true");
    await user.click(screen.getByTestId("sb-role-member"));
    await loaded(2);

    const saved = JSON.parse(localStorage.getItem(LS_KEY)!);
    expect(saved).toMatchObject({
      sidebarWidth: 333,
      sidebarCollapsed: true,
      frozenColumns: ["display_name", "email"],
      filters: expect.objectContaining({ roles: ["member"] }),
    });
    expect(saved.columns).toEqual(expect.arrayContaining(["name", "email", "role"]));
  });

  it("restores filters, columns and the collapsed state from localStorage", async () => {
    localStorage.setItem(
      LS_KEY,
      JSON.stringify({
        columns: ["name", "email"],
        sidebarCollapsed: true,
        sidebarWidth: 400,
        frozenColumns: [],
        filters: { search: "", roles: ["viewer"], statuses: [], authMethods: [], invited: false },
      }),
    );
    renderPage();
    await loaded(2);
    expect(rowById(VIEWER_USER.id)).toBeDefined();
    expect(rowById(INVITED_USER.id)).toBeDefined();
    expect(gridStub.colDef("role").hide).toBe(true);
    expect(gridStub.colDef("display_name").pinned).not.toBe("left");
    expect(screen.getByTestId("users-sidebar")).toHaveAttribute("data-collapsed", "true");
    expect(screen.getByTestId("users-sidebar")).toHaveAttribute("data-width", "400");
  });

  it("ignores an unreadable pref blob", async () => {
    localStorage.setItem(LS_KEY, "{not json");
    renderPage();
    await loaded();
    expect(gridStub.colDef("display_name").pinned).toBe("left");
  });

  it("captures a header drag through the grid's dragStopped event", async () => {
    renderPage();
    await loaded();
    gridStub.fire("gridReady");
    act(() => {
      gridStub.fire("dragStopped");
    });
    // Nothing moved: the stored order is the reconciled natural order, which
    // `useColumnOrder` publishes on mount.
    expect(JSON.parse(localStorage.getItem(LS_KEY)!).columnOrder).toEqual(
      gridStub.colDefs().map((d) => d.colId ?? d.field),
    );
  });

  it("moves the sidebar into a drawer on a phone", async () => {
    setViewportWidth(600);
    const { user } = renderPage();
    await loaded();
    expect(screen.queryByTestId("users-sidebar")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: t("admin:users.filter.title") }));
    const sidebar = await screen.findByTestId("users-sidebar");
    expect(sidebar).toHaveAttribute("data-collapsed", "false");
    expect(sidebar).toHaveAttribute("data-width", "300");

    await user.click(screen.getByTestId("sb-collapse"));
    await waitFor(() => expect(screen.queryByTestId("users-sidebar")).not.toBeInTheDocument());
  });
});

// ---------------------------------------------------------------------------
// Column widths (#1514) and cut-off name hover
// ---------------------------------------------------------------------------

/** A finished resize the grid reports, from `source`, of one column to `width`. */
function resize(colId: string, width: number, source = "uiColumnResized", extra: Record<string, unknown> = {}) {
  const column = { getColId: () => colId, getActualWidth: () => width };
  act(() => {
    gridStub.fire("columnResized", { source, finished: true, columns: [column], ...extra });
  });
  return column;
}

const storedPrefs = () => JSON.parse(localStorage.getItem(LS_KEY)!);

describe("UsersAdmin — column widths", () => {
  it("stamps a user resize onto the colDef and stores it under the grid's colId", async () => {
    renderPage();
    await loaded();
    expect(screen.getByTestId("sb-custom-widths")).toHaveTextContent("false");

    // The chooser calls this column `status`; the grid, and the width, `is_active`.
    resize("is_active", 210);
    await waitFor(() => expect(gridStub.colDef("is_active").width).toBe(210));
    expect(gridStub.colDef("is_active").flex).toBeNull();
    expect(storedPrefs().columnWidths).toEqual({ is_active: 210 });
    expect(screen.getByTestId("sb-custom-widths")).toHaveTextContent("true");

    // A flex column stops flexing at the width the user gave it.
    resize("email", 260);
    await waitFor(() => expect(gridStub.colDef("email").width).toBe(260));
    expect(gridStub.colDef("email").flex).toBeNull();
    expect(storedPrefs().columnWidths).toEqual({ is_active: 210, email: 260 });
  });

  it("records a double-click auto-size too", async () => {
    renderPage();
    await loaded();
    resize("locale", 95, "autosizeColumns");
    await waitFor(() => expect(storedPrefs().columnWidths).toEqual({ locale: 95 }));
  });

  it.each(["flex", "api", "sizeColumnsToFit"])("records nothing for a %s resize", async (source) => {
    renderPage();
    await loaded();
    resize("email", 260, source);
    await act(async () => {});
    expect(gridStub.colDef("email").flex).toBe(1.2);
    expect(gridStub.colDef("email").width).toBeUndefined();
    expect(storedPrefs().columnWidths).toEqual({});
  });

  it("records nothing for a flexing neighbour a keyboard resize reflowed", async () => {
    renderPage();
    await loaded();
    const email = { getColId: () => "email", getActualWidth: () => 300 };
    const role = { getColId: () => "role", getActualWidth: () => 220 };
    act(() => {
      gridStub.fire("columnResized", {
        source: "uiColumnResized",
        finished: true,
        columns: [role, email],
        flexColumns: [email],
      });
    });
    await waitFor(() => expect(storedPrefs().columnWidths).toEqual({ role: 220 }));
    // Read the neighbour from the rebuild that stamped `role`, not the colDefs before it.
    await waitFor(() => {
      expect(gridStub.colDef("role").width).toBe(220);
      expect(gridStub.colDef("email").flex).toBe(1.2);
    });
  });

  it("applies a stored width on mount, keeps it across a remount, and leaves every other pref as stored", async () => {
    const prefs = {
      filters: { search: "", roles: [], statuses: [], authMethods: [], invited: false },
      columns: ["name", "email", "role", "status", "locale"],
      frozenColumns: ["display_name", "email"],
      // The full set, as `useColumnOrder` stores it once reconciled.
      columnOrder: [
        "display_name",
        "role",
        "auth_provider",
        "email",
        "is_active",
        "last_login",
        "created_at",
        "locale",
        "pending_setup",
      ],
      columnWidths: { email: 240, is_active: 175 },
      sidebarWidth: 310,
      sidebarCollapsed: true,
    };
    localStorage.setItem(LS_KEY, JSON.stringify(prefs));
    const first = renderPage();
    await loaded();
    expect(gridStub.colDef("email").width).toBe(240);
    expect(gridStub.colDef("email").flex).toBeNull();
    expect(gridStub.colDef("is_active").width).toBe(175);
    // An untouched flex column keeps flexing.
    expect(gridStub.colDef("display_name").flex).toBe(1);
    expect(screen.getByTestId("sb-custom-widths")).toHaveTextContent("true");
    await waitFor(() => expect(storedPrefs()).toEqual(prefs));

    first.unmount();
    gridStub.reset();
    renderPage();
    await loaded();
    expect(gridStub.colDef("email").width).toBe(240);
    expect(gridStub.colDef("is_active").width).toBe(175);
    expect(storedPrefs()).toEqual(prefs);
  });

  it("drops a malformed stored widths value before it reaches the grid", async () => {
    localStorage.setItem(
      LS_KEY,
      JSON.stringify({ columnWidths: { email: "wide", locale: -3, role: 222, "ag-Grid-SelectionColumn": 50 } }),
    );
    renderPage();
    await loaded();
    expect(gridStub.colDef("role").width).toBe(222);
    expect(gridStub.colDef("email").width).toBeUndefined();
    expect(gridStub.colDef("email").flex).toBe(1.2);
    expect(gridStub.colDef("locale").width).toBe(100);
    await waitFor(() => expect(storedPrefs().columnWidths).toEqual({ role: 222 }));
  });

  it("reads a widths value that is not a map as no widths", async () => {
    localStorage.setItem(LS_KEY, JSON.stringify({ columnWidths: [300, 400] }));
    renderPage();
    await loaded();
    expect(gridStub.colDef("email").flex).toBe(1.2);
    expect(screen.getByTestId("sb-custom-widths")).toHaveTextContent("false");
    await waitFor(() => expect(storedPrefs().columnWidths).toEqual({}));
  });

  it("keeps a width through a column toggle, a roles reload and an invitations reload", async () => {
    const { user } = renderPage();
    await loaded();
    resize("email", 260);
    await waitFor(() => expect(gridStub.colDef("email").width).toBe(260));

    await user.click(screen.getByTestId("sb-columns"));
    await waitFor(() => expect(gridStub.colDef("role").hide).toBe(true));
    expect(gridStub.colDef("email").width).toBe(260);
    expect(gridStub.colDef("email").flex).toBeNull();

    await user.click(screen.getByTestId("sb-reset-columns"));
    await waitFor(() => expect(gridStub.colDef("role").hide).toBe(false));
    expect(gridStub.colDef("email").width).toBe(260);

    // A new users list rebuilds the invitation lookup and every row action.
    await user.click(screen.getByTestId("sb-role-member"));
    await loaded(2);
    expect(gridStub.colDef("email").width).toBe(260);
    expect(storedPrefs().columnWidths).toEqual({ email: 260 });
  });

  it("resets every width from the sidebar and puts the columns back to their colDefs", async () => {
    localStorage.setItem(LS_KEY, JSON.stringify({ columnWidths: { email: 240, role: 222 } }));
    const { user } = renderPage();
    await loaded();
    gridStub.fire("gridReady");

    await user.click(screen.getByTestId("sb-reset-widths"));
    await waitFor(() => expect(gridStub.colDef("email").flex).toBe(1.2));
    expect(gridStub.colDef("email").width).toBeUndefined();
    expect(gridStub.colDef("role").width).toBe(180);
    expect(storedPrefs().columnWidths).toEqual({});
    expect(screen.getByTestId("sb-custom-widths")).toHaveTextContent("false");
    expect(gridStub.api().getColumnState()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ colId: "email", flex: 1.2 }),
        expect.objectContaining({ colId: "role", width: 180, flex: null }),
      ]),
    );
  });
});

describe("UsersAdmin — cut-off name hover", () => {
  function measure(el: HTMLElement, scrollWidth: number, clientWidth: number) {
    Object.defineProperty(el, "scrollWidth", { configurable: true, value: scrollWidth });
    Object.defineProperty(el, "clientWidth", { configurable: true, value: clientWidth });
  }

  it("titles the name only while the column cuts it, and shows the same words", async () => {
    renderPage();
    await loaded();
    renderCell("display_name", MEMBER_USER);
    const name = screen.getByText(MEMBER_USER.display_name);
    expect(name).toHaveTextContent(new RegExp(`^${MEMBER_USER.display_name}$`));
    expect(name).not.toHaveAttribute("title");

    measure(name, 120, 120);
    fireEvent.mouseEnter(name);
    expect(name).not.toHaveAttribute("title");

    measure(name, 300, 120);
    fireEvent.mouseEnter(name);
    expect(name).toHaveAttribute("title", MEMBER_USER.display_name);
  });
});

// ---------------------------------------------------------------------------
// Directory-managed roles (SSO role map)
// ---------------------------------------------------------------------------

describe("UsersAdmin — directory-managed roles", () => {
  const WITH_MANAGED = [...PAGE_USERS, MANAGED_USER];

  beforeEach(() => {
    mockApi.on("get", USERS_PATH, () => [...WITH_MANAGED]);
  });

  async function openEdit(user: ReturnType<typeof renderPage>["user"], row: User) {
    renderCell("display_name", row);
    await user.click(screen.getByRole("button", { name: t("admin:users.editTooltip") }));
    return screen.getByRole("dialog");
  }

  it("locks the grid role picker of a managed account, with a hint", async () => {
    renderPage();
    await loaded(WITH_MANAGED.length);

    renderCell("role", MANAGED_USER);
    expect(screen.getByRole("combobox")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByLabelText(t("admin:users.roleManagedExternally"))).toBeInTheDocument();
    expect(screen.queryByLabelText(t("admin:users.selfRoleLockedTooltip"))).not.toBeInTheDocument();
  });

  it("leaves the picker open for a local account and an SSO account without the flag", async () => {
    renderPage();
    await loaded(WITH_MANAGED.length);

    renderCell("role", MEMBER_USER);
    expect(screen.getByRole("combobox")).not.toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByLabelText(t("admin:users.roleManagedExternally"))).not.toBeInTheDocument();

    renderCell("role", INVITED_USER);
    expect(screen.getByRole("combobox")).not.toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByLabelText(t("admin:users.roleManagedExternally"))).not.toBeInTheDocument();
  });

  it("shows only the directory hint on the signed-in admin's own managed row", async () => {
    renderPage();
    await loaded(WITH_MANAGED.length);

    renderCell("role", { ...ADMIN_USER, auth_provider: "sso", role_managed_externally: true });
    expect(screen.getByRole("combobox")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByLabelText(t("admin:users.roleManagedExternally"))).toBeInTheDocument();
    expect(screen.queryByLabelText(t("admin:users.selfRoleLockedTooltip"))).not.toBeInTheDocument();
  });

  it("locks the edit dialog's role picker of a managed account, with a hint", async () => {
    const { user } = renderPage();
    await loaded(WITH_MANAGED.length);
    const dialog = await openEdit(user, MANAGED_USER);

    expect(within(dialog).getByRole("combobox")).toHaveAttribute("aria-disabled", "true");
    expect(within(dialog).getByText(t("admin:users.roleManagedExternally"))).toBeInTheDocument();
    expect(within(dialog).queryByText(t("admin:users.selfRoleLockedTooltip"))).not.toBeInTheDocument();
  });

  it("shows only the directory hint when the signed-in admin edits their own managed account", async () => {
    const { user } = renderPage();
    await loaded(WITH_MANAGED.length);
    const dialog = await openEdit(user, {
      ...ADMIN_USER,
      auth_provider: "sso",
      role_managed_externally: true,
    });

    expect(within(dialog).getByRole("combobox")).toHaveAttribute("aria-disabled", "true");
    expect(within(dialog).getByText(t("admin:users.roleManagedExternally"))).toBeInTheDocument();
    expect(within(dialog).queryByText(t("admin:users.selfRoleLockedTooltip"))).not.toBeInTheDocument();
  });

  it("keeps the edit dialog's role picker open for an SSO account without the flag", async () => {
    const { user } = renderPage();
    await loaded(WITH_MANAGED.length);
    const dialog = await openEdit(user, INVITED_USER);

    expect(within(dialog).getByRole("combobox")).not.toHaveAttribute("aria-disabled", "true");
    expect(within(dialog).queryByText(t("admin:users.roleManagedExternally"))).not.toBeInTheDocument();
  });

  it("unlocks the role when the account is switched to local sign-in, and restores it on SSO", async () => {
    mockApi.on("get", "/settings/sso/status", { enabled: true });
    mockApi.on("patch", `/users/${MANAGED_USER.id}`, (_p, body) => ({
      ...MANAGED_USER,
      ...(body as object),
    }));
    const { user } = renderPage();
    await loaded(WITH_MANAGED.length);
    const dialog = await openEdit(user, MANAGED_USER);

    // First select is the auth method, second the role.
    const roleCombo = () => within(dialog).getAllByRole("combobox")[1];
    expect(roleCombo()).toHaveAttribute("aria-disabled", "true");

    await user.click(within(dialog).getAllByRole("combobox")[0]);
    await user.click(screen.getByRole("option", { name: t("admin:users.auth.local") }));
    expect(roleCombo()).not.toHaveAttribute("aria-disabled", "true");
    expect(within(dialog).queryByText(t("admin:users.roleManagedExternally"))).not.toBeInTheDocument();
    await user.click(roleCombo());
    await user.click(screen.getByRole("option", { name: "Viewer" }));
    expect(roleCombo()).toHaveTextContent("Viewer");

    // Back on SSO the directory owns the role again: the stored one returns.
    await user.click(within(dialog).getAllByRole("combobox")[0]);
    await user.click(screen.getByRole("option", { name: t("admin:users.auth.sso") }));
    expect(roleCombo()).toHaveAttribute("aria-disabled", "true");
    expect(roleCombo()).toHaveTextContent("Member");

    await user.click(within(dialog).getByRole("button", { name: t("admin:users.edit.saveChanges") }));
    await waitFor(() => expect(mockApi.callsOf("patch", `/users/${MANAGED_USER.id}`)).toHaveLength(1));
    const body = mockApi.callsOf("patch", `/users/${MANAGED_USER.id}`)[0].body as object;
    // Locked again, so the role is the directory's and is not sent at all.
    expect(body).toMatchObject({ auth_provider: "sso" });
    expect(body).not.toHaveProperty("role");
  });

  it("renames a managed account without sending its role, so a sign-in's change survives", async () => {
    mockApi.on("get", "/settings/sso/status", { enabled: true });
    mockApi.on("patch", `/users/${MANAGED_USER.id}`, (_p, body) => ({
      ...MANAGED_USER,
      ...(body as object),
    }));
    const { user } = renderPage();
    await loaded(WITH_MANAGED.length);
    const dialog = await openEdit(user, MANAGED_USER);

    const name = within(dialog).getByLabelText(/Display Name/);
    await user.clear(name);
    await user.type(name, "Renamed Managed");
    await user.click(within(dialog).getByRole("button", { name: t("admin:users.edit.saveChanges") }));

    await waitFor(() => expect(mockApi.callsOf("patch", `/users/${MANAGED_USER.id}`)).toHaveLength(1));
    expect(mockApi.callsOf("patch", `/users/${MANAGED_USER.id}`)[0].body).toEqual({
      email: MANAGED_USER.email,
      display_name: "Renamed Managed",
      auth_provider: "sso",
    });
  });

  it("saves a role change for a managed account switched to local sign-in", async () => {
    mockApi.on("get", "/settings/sso/status", { enabled: true });
    mockApi.on("patch", `/users/${MANAGED_USER.id}`, (_p, body) => ({
      ...MANAGED_USER,
      ...(body as object),
    }));
    const { user } = renderPage();
    await loaded(WITH_MANAGED.length);
    const dialog = await openEdit(user, MANAGED_USER);

    await user.click(within(dialog).getAllByRole("combobox")[0]);
    await user.click(screen.getByRole("option", { name: t("admin:users.auth.local") }));
    await user.click(within(dialog).getAllByRole("combobox")[1]);
    await user.click(screen.getByRole("option", { name: "Viewer" }));
    await user.click(within(dialog).getByRole("button", { name: t("admin:users.edit.saveChanges") }));

    await waitFor(() => expect(mockApi.callsOf("patch", `/users/${MANAGED_USER.id}`)).toHaveLength(1));
    expect(mockApi.callsOf("patch", `/users/${MANAGED_USER.id}`)[0].body).toMatchObject({
      role: "viewer",
      auth_provider: "local",
    });
  });

  it("leaves managed accounts out of a bulk role change and says how many", async () => {
    const byId = new Map(WITH_MANAGED.map((u) => [u.id, u]));
    mockApi.on("patch", "/users/bulk", (_p: string, body: unknown) => {
      const b = body as { ids: string[]; updates: Partial<User> };
      return b.ids.map((id) => ({ ...byId.get(id)!, ...b.updates }));
    });
    const { user } = renderPage();
    await loaded(WITH_MANAGED.length);
    gridStub.fire("gridReady");
    act(() => gridStub.selectRows([MEMBER_USER, MANAGED_USER, VIEWER_USER]));

    await user.click(screen.getByRole("button", { name: named(t("admin:users.bulk.changeRole")) }));
    await user.click(screen.getByTestId("bulk-role-confirm"));

    await waitFor(() => expect(mockApi.callsOf("patch", "/users/bulk")).toHaveLength(1));
    const body = mockApi.callsOf("patch", "/users/bulk")[0].body as { ids: string[] };
    expect(body.ids).toEqual([MEMBER_USER.id, VIEWER_USER.id]);
    const alerts = await screen.findAllByRole("alert");
    expect(alerts.map((a) => a.textContent)).toEqual(
      expect.arrayContaining([t("admin:users.bulk.managedSkipped", { count: 1 })]),
    );
    // The skip notice can show before the write's answer updates the rows.
    await waitFor(() => expect(rowById(MEMBER_USER.id)?.role).toBe("viewer"));
    expect(rowById(MANAGED_USER.id)?.role).toBe("member");
  });

  it("reports both skips together and sends nothing when only skipped rows were selected", async () => {
    const { user } = renderPage();
    await loaded(WITH_MANAGED.length);
    gridStub.fire("gridReady");
    act(() => gridStub.selectRows([ADMIN_USER, MANAGED_USER]));

    await user.click(screen.getByRole("button", { name: named(t("admin:users.bulk.changeRole")) }));
    await user.click(screen.getByTestId("bulk-role-confirm"));

    expect(
      await screen.findByText(
        `${t("admin:users.bulk.selfSkipped")} ${t("admin:users.bulk.managedSkipped", { count: 1 })}`,
      ),
    ).toBeInTheDocument();
    expect(mockApi.callsOf("patch", "/users/bulk")).toHaveLength(0);
  });
});
