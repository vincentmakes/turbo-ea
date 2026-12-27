import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RolesAdmin, { retainKnownPermissions } from "./RolesAdmin";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

import { api } from "@/api/client";

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

const MOCK_ROLES = [
  {
    key: "admin",
    label: "Admin",
    description: "Full access to all features",
    color: "#1976d2",
    permissions: { "*": true },
    is_system: true,
    is_default: false,
    is_archived: false,
    sort_order: 0,
    user_count: 2,
  },
  {
    key: "member",
    label: "Member",
    description: "Standard member role",
    color: "#388e3c",
    permissions: { "inventory.view": true, "inventory.create": true },
    is_system: true,
    is_default: true,
    is_archived: false,
    sort_order: 1,
    user_count: 5,
  },
  {
    key: "viewer",
    label: "Viewer",
    description: "Read-only access",
    color: "#455a64",
    permissions: { "inventory.view": true },
    is_system: true,
    is_default: false,
    is_archived: false,
    sort_order: 2,
    user_count: 3,
  },
];

const MOCK_SCHEMA = {
  inventory: {
    label: "Inventory",
    permissions: {
      "inventory.view": "View inventory items",
      "inventory.create": "Create new inventory items",
      "inventory.edit": "Edit inventory items",
    },
  },
  admin: {
    label: "Administration",
    permissions: {
      "admin.metamodel": "Manage metamodel",
      "admin.users": "Manage users",
    },
  },
};

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks();

  vi.mocked(api.get).mockImplementation((path: string) => {
    if (path.startsWith("/roles/permissions-schema")) return Promise.resolve(MOCK_SCHEMA);
    if (path.startsWith("/roles/")) {
      const key = path.replace(/^\/roles\//, "").split("?")[0];
      const role = MOCK_ROLES.find((r) => r.key === key);
      return Promise.resolve(role || MOCK_ROLES[0]);
    }
    if (path.startsWith("/roles")) return Promise.resolve(MOCK_ROLES);
    return Promise.resolve({});
  });
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function renderRoles(props: { onRolesChanged?: () => void } = {}) {
  return render(<RolesAdmin {...props} />);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("RolesAdmin", () => {
  it("renders the page title", async () => {
    renderRoles();
    expect(screen.getByText("Role Management")).toBeInTheDocument();
  });

  it("renders Add Role button", async () => {
    renderRoles();
    expect(screen.getByRole("button", { name: /add role/i })).toBeInTheDocument();
  });

  it("renders role list after loading", async () => {
    renderRoles();

    await waitFor(() => {
      expect(screen.getByText("Admin")).toBeInTheDocument();
      expect(screen.getByText("Member")).toBeInTheDocument();
      expect(screen.getByText("Viewer")).toBeInTheDocument();
    });
  });

  it("shows System chip for system roles", async () => {
    renderRoles();

    await waitFor(() => {
      const systemChips = screen.getAllByText("System");
      expect(systemChips.length).toBeGreaterThanOrEqual(1);
    });
  });

  it("shows Default chip for default role", async () => {
    renderRoles();

    await waitFor(() => {
      expect(screen.getByText("Default")).toBeInTheDocument();
    });
  });

  it("shows user count for each role", async () => {
    renderRoles();

    await waitFor(() => {
      expect(screen.getByText("2 users")).toBeInTheDocument();
      expect(screen.getByText("5 users")).toBeInTheDocument();
      expect(screen.getByText("3 users")).toBeInTheDocument();
    });
  });

  it("shows placeholder when no role is selected", async () => {
    renderRoles();

    await waitFor(() => {
      expect(screen.getByText("Select a role to view and edit its permissions")).toBeInTheDocument();
    });
  });

  it("shows role detail when a role is clicked", async () => {
    const user = userEvent.setup();
    renderRoles();

    await waitFor(() => {
      expect(screen.getByText("Member")).toBeInTheDocument();
    });

    // Click on Member role
    await user.click(screen.getByText("Member"));

    await waitFor(() => {
      // Detail panel should show permission groups and Save Changes button
      expect(screen.getByText("Permissions")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /save changes/i })).toBeInTheDocument();
    });
  });

  it("shows permission groups (accordion) when a role is selected", async () => {
    const user = userEvent.setup();
    renderRoles();

    await waitFor(() => {
      expect(screen.getByText("Member")).toBeInTheDocument();
    });

    await user.click(screen.getByText("Member"));

    await waitFor(() => {
      expect(screen.getByText("Inventory")).toBeInTheDocument();
      expect(screen.getByText("Administration")).toBeInTheDocument();
    });
  });

  it("renders each permission group header as a div[role=button], not a button in a button", async () => {
    const user = userEvent.setup();
    const { container } = renderRoles();

    await waitFor(() => {
      expect(screen.getByText("Member")).toBeInTheDocument();
    });
    await user.click(screen.getByText("Member"));
    await waitFor(() => {
      expect(screen.getByText("Inventory")).toBeInTheDocument();
    });

    const summary = screen.getByText("Inventory").closest(".MuiAccordionSummary-root")!;
    expect(summary.tagName).toBe("DIV");
    expect(summary).toHaveAttribute("role", "button");
    // The select-all button sits inside the header.
    expect(summary.querySelectorAll("button")).toHaveLength(1);
    expect(container.querySelectorAll("button button")).toHaveLength(0);

    expect(summary).toHaveAttribute("aria-expanded", "false");
    await user.click(summary);
    expect(summary).toHaveAttribute("aria-expanded", "true");
  });

  it("shows admin role info alert about full access", async () => {
    const user = userEvent.setup();
    renderRoles();

    await waitFor(() => {
      expect(screen.getByText("Admin")).toBeInTheDocument();
    });

    await user.click(screen.getByText("Admin"));

    await waitFor(() => {
      expect(screen.getByText(/admin role has full access/i)).toBeInTheDocument();
    });
  });

  it("shows Save Changes and Reset buttons for non-admin roles", async () => {
    const user = userEvent.setup();
    renderRoles();

    await waitFor(() => {
      expect(screen.getByText("Member")).toBeInTheDocument();
    });

    await user.click(screen.getByText("Member"));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /save changes/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /reset/i })).toBeInTheDocument();
    });
  });

  it("disables Save Changes for admin role", async () => {
    const user = userEvent.setup();
    renderRoles();

    await waitFor(() => {
      expect(screen.getByText("Admin")).toBeInTheDocument();
    });

    await user.click(screen.getByText("Admin"));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /save changes/i })).toBeDisabled();
    });
  });

  it("opens Create Role dialog when Add Role is clicked", async () => {
    const user = userEvent.setup();
    renderRoles();

    await user.click(screen.getByRole("button", { name: /add role/i }));

    await waitFor(() => {
      // Dialog title and button both say "Create Role" — check for the heading
      expect(screen.getByRole("heading", { name: /create role/i })).toBeInTheDocument();
    });
  });

  it("caps the new role key at the 50 characters the API accepts", async () => {
    const user = userEvent.setup();
    renderRoles();

    await user.click(screen.getByRole("button", { name: /add role/i }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /create role/i })).toBeInTheDocument();
    });

    const keyInput = screen.getByLabelText(/^key/i);
    expect(keyInput).toHaveAttribute("maxlength", "50");
    await user.type(keyInput, "a".repeat(51));
    expect(keyInput).toHaveValue("a".repeat(50));
  });

  it("shows Show archived toggle", async () => {
    renderRoles();

    await waitFor(() => {
      expect(screen.getByText("Show archived")).toBeInTheDocument();
    });
  });

  it("fetches roles and permissions schema on mount", async () => {
    renderRoles();

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith("/roles?include_archived=false");
      expect(api.get).toHaveBeenCalledWith("/roles/permissions-schema");
    });
  });

  it("shows user count info in detail panel", async () => {
    const user = userEvent.setup();
    renderRoles();

    await waitFor(() => {
      expect(screen.getByText("Member")).toBeInTheDocument();
    });

    await user.click(screen.getByText("Member"));

    await waitFor(() => {
      expect(screen.getByText(/5 users assigned to this role/i)).toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// onRolesChanged — #1020
//
// `UsersAdmin` owns the copy of the role list the Users tab renders (grid role
// chips, the inline role dropdown, the bulk-role dialog, the filter sidebar)
// and fetches it once on mount. These assertions are what keep a role created
// or renamed here from staying invisible over there until a page reload.
// ---------------------------------------------------------------------------

describe("RolesAdmin load errors", () => {
  const CASES: [string, unknown, string][] = [
    ["its own message", new Error("Database is down"), "Database is down"],
    ["the translated fallback for a value without one", "offline", "Failed to load roles"],
  ];

  /** Reject the request for `failing`; every other path answers as usual. */
  function failOn(failing: string, reason: unknown) {
    const answer = vi.mocked(api.get).getMockImplementation()!;
    vi.mocked(api.get).mockImplementation((path: string) =>
      path === failing ? Promise.reject(reason) : answer(path),
    );
  }

  it.each(CASES)("shows %s when the list cannot be read", async (_case, reason, text) => {
    failOn("/roles?include_archived=false", reason);
    renderRoles();
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it.each(CASES)("shows %s in the panel when a role cannot be read", async (_case, reason, text) => {
    failOn("/roles/member", reason);
    const user = userEvent.setup();
    renderRoles();
    await user.click(await screen.findByText("Member"));
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});

describe("RolesAdmin onRolesChanged", () => {
  it("does not fire on mount", async () => {
    const onRolesChanged = vi.fn();
    renderRoles({ onRolesChanged });

    await waitFor(() => {
      expect(screen.getByText("Member")).toBeInTheDocument();
    });

    expect(onRolesChanged).not.toHaveBeenCalled();
  });

  it("does not fire when the Show archived toggle refetches", async () => {
    const user = userEvent.setup();
    const onRolesChanged = vi.fn();
    renderRoles({ onRolesChanged });

    await waitFor(() => {
      expect(screen.getByText("Show archived")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("checkbox", { name: /show archived/i }));

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith("/roles?include_archived=true");
    });
    expect(onRolesChanged).not.toHaveBeenCalled();
  });

  it("fires after a role is created", async () => {
    const user = userEvent.setup();
    const onRolesChanged = vi.fn();
    vi.mocked(api.post).mockResolvedValue({ ...MOCK_ROLES[2], key: "auditor", label: "Auditor" });
    renderRoles({ onRolesChanged });

    await user.click(screen.getByRole("button", { name: /add role/i }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /create role/i })).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/^key/i), "auditor");
    await user.type(screen.getByLabelText(/^name/i), "Auditor");
    await user.click(screen.getByRole("button", { name: /create role/i }));

    await waitFor(() => {
      expect(onRolesChanged).toHaveBeenCalledTimes(1);
    });
  });

  it("fires after a role is saved", async () => {
    const user = userEvent.setup();
    const onRolesChanged = vi.fn();
    vi.mocked(api.patch).mockResolvedValue({});
    renderRoles({ onRolesChanged });

    await waitFor(() => {
      expect(screen.getByText("Member")).toBeInTheDocument();
    });
    await user.click(screen.getByText("Member"));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /save changes/i })).toBeEnabled();
    });
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => {
      expect(onRolesChanged).toHaveBeenCalledTimes(1);
    });
  });

  it("fires after a role is archived", async () => {
    const user = userEvent.setup();
    const onRolesChanged = vi.fn();
    vi.mocked(api.post).mockResolvedValue({});
    renderRoles({ onRolesChanged });

    await waitFor(() => {
      expect(screen.getByText("Member")).toBeInTheDocument();
    });
    await user.click(screen.getByText("Member"));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /archive role/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /archive role/i }));

    // Confirm dialog
    await user.click(screen.getByRole("button", { name: /^archive$/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/roles/member/archive");
      expect(onRolesChanged).toHaveBeenCalledTimes(1);
    });
  });

  it("escapes HTML in the role label in the archive confirmation", async () => {
    const user = userEvent.setup();
    const label = '<img data-xss="role" src="x" onerror="window.__xss=1">';
    const hostile = { ...MOCK_ROLES[1], key: "hostile", label, is_default: false };
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path.startsWith("/roles/permissions-schema")) return Promise.resolve(MOCK_SCHEMA);
      if (path.startsWith("/roles/")) return Promise.resolve(hostile);
      if (path.startsWith("/roles")) return Promise.resolve([...MOCK_ROLES, hostile]);
      return Promise.resolve({});
    });
    renderRoles();

    await waitFor(() => {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    });
    await user.click(screen.getAllByText(label)[0]);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /archive role/i })).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /archive role/i }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog.querySelector("strong")).toHaveTextContent(label);
    expect(document.body.querySelector("[data-xss]")).toBeNull();
    // The role is assigned to 5 users, so the count warning renders with the
    // number interpolated (not the raw key, not an unrendered placeholder).
    const alert = within(dialog).getByRole("alert");
    expect(alert.querySelector("strong")).toHaveTextContent(/^5$/);
  });

  it("does not fire when a save fails", async () => {
    const user = userEvent.setup();
    const onRolesChanged = vi.fn();
    vi.mocked(api.patch).mockRejectedValue(new Error("nope"));
    renderRoles({ onRolesChanged });

    await waitFor(() => {
      expect(screen.getByText("Member")).toBeInTheDocument();
    });
    await user.click(screen.getByText("Member"));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /save changes/i })).toBeEnabled();
    });
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => {
      expect(screen.getByText("nope")).toBeInTheDocument();
    });
    expect(onRolesChanged).not.toHaveBeenCalled();
  });
});

describe("retainKnownPermissions", () => {
  const SCHEMA = {
    inventory: {
      label: "Inventory",
      permissions: { "inventory.view": "View", "inventory.edit": "Edit" },
    },
    stakeholders: {
      label: "Stakeholders",
      permissions: { "stakeholders.view": "View" },
    },
  };

  it("drops a stored key the editor cannot display", () => {
    // A pre-024 name left in an older database is invisible in the permission
    // editor yet used to be resent verbatim, so the API rejected the whole
    // PATCH and the label and colour edits went down with it.
    expect(
      retainKnownPermissions(
        { "inventory.view": true, "subscriptions.view": true },
        SCHEMA,
      ),
    ).toEqual({ "inventory.view": true });
  });

  it("keeps the admin wildcard, which never appears in the schema", () => {
    expect(retainKnownPermissions({ "*": true }, SCHEMA)).toEqual({ "*": true });
  });

  it("preserves false values for known keys", () => {
    expect(retainKnownPermissions({ "inventory.edit": false }, SCHEMA)).toEqual({
      "inventory.edit": false,
    });
  });

  it("keeps everything when the schema fetch came back empty", () => {
    // An empty schema means "cannot tell", not "no permissions" — otherwise a
    // failed fetch would blank the role on the next save.
    expect(
      retainKnownPermissions({ "inventory.view": true, "subscriptions.view": true }, {}),
    ).toEqual({ "inventory.view": true, "subscriptions.view": true });
  });

  it("is idempotent", () => {
    const once = retainKnownPermissions(
      { "inventory.view": true, "subscriptions.view": true },
      SCHEMA,
    );
    expect(retainKnownPermissions(once, SCHEMA)).toEqual(once);
  });
});
