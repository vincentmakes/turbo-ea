/**
 * Authentication settings: the self-registration toggle and the SSO form with
 * its per-provider fields, loaded from and saved to the settings endpoints
 * through the shared api kit.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));

// The signed-in user's permissions: the role-mapping block is read-only
// without admin.users. Reset to the wildcard before every test.
const mockUser = { permissions: { "*": true } as Record<string, boolean> };
let signedIn = true;
vi.mock("@/hooks/AuthContext", () => ({
  useOptionalAuthUser: () => (signedIn ? mockUser : null),
  useAuthContext: () => ({ user: signedIn ? mockUser : null, refreshUser: async () => {} }),
}));

import { mockApi } from "@/test/apiMock";
import type { AppRole } from "@/types";
import AuthAdmin from "./AuthAdmin";

const SSO = "/settings/sso";
const REGISTRATION = "/settings/registration";
const ROLES_PATH = "/roles?include_archived=true";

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
  role({ key: "member", label: "Member", is_default: true }),
  role({ key: "viewer", label: "Viewer", color: "#9e9e9e" }),
  role({ key: "legacy", label: "Legacy", color: "#795548", is_archived: true }),
];

const SSO_OFF = {
  enabled: false,
  provider: "",
  client_id: "",
  client_secret: "",
  tenant_id: "organizations",
  domain: "",
  issuer_url: "",
  authorization_endpoint: "",
  token_endpoint: "",
  jwks_uri: "",
};

const SSO_OKTA = {
  ...SSO_OFF,
  enabled: true,
  provider: "okta",
  client_id: "okta-client",
  client_secret: "okta-secret",
  domain: "dev-12345.okta.com",
};

/** A generic OIDC configuration, with a tenant value that only Microsoft reads. */
const SSO_OIDC_BASE = {
  ...SSO_OFF,
  enabled: true,
  provider: "oidc",
  issuer_url: "https://idp.example.com",
};

async function renderPage(): Promise<UserEvent> {
  const user = userEvent.setup();
  render(<AuthAdmin />);
  await screen.findByText("Self-Registration");
  return user;
}

async function pickProvider(user: UserEvent, option: string) {
  await user.click(screen.getByRole("combobox"));
  const listbox = await screen.findByRole("listbox");
  await user.click(within(listbox).getByRole("option", { name: option }));
  await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
}

beforeEach(() => {
  mockUser.permissions = { "*": true };
  signedIn = true;
  mockApi.reset();
  mockApi.on("get", SSO, SSO_OFF);
  mockApi.on("get", REGISTRATION, { enabled: true });
  mockApi.on("get", ROLES_PATH, ROLES);
});

describe("AuthAdmin loading", () => {
  it("shows a spinner, then both sections with their state chips", async () => {
    render(<AuthAdmin />);
    expect(screen.getByRole("progressbar")).toBeInTheDocument();

    await screen.findByText("Self-Registration");
    expect(screen.getByLabelText("Users can self-register")).toBeChecked();
    expect(screen.getByLabelText("SSO is disabled")).not.toBeChecked();
    expect(screen.getAllByText("Enabled")).toHaveLength(1);
    expect(screen.getAllByText("Disabled")).toHaveLength(1);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("reports a failed load", async () => {
    mockApi.fail("get", REGISTRATION);
    render(<AuthAdmin />);
    expect(await screen.findByRole("alert")).toHaveTextContent(`GET ${REGISTRATION} failed`);
  });

  it("renders a stored provider's own fields with their values", async () => {
    mockApi.on("get", SSO, SSO_OKTA);
    await renderPage();

    expect(screen.getByLabelText("SSO is enabled")).toBeChecked();
    expect(screen.getByLabelText("Client ID")).toHaveValue("okta-client");
    expect(screen.getByLabelText("Client Secret")).toHaveValue("okta-secret");
    expect(screen.getByLabelText("Okta Domain")).toHaveValue("dev-12345.okta.com");
    expect(screen.queryByLabelText("Tenant ID")).not.toBeInTheDocument();
    // Registration is handed to the IdP while SSO is on.
    const registration = screen.getByLabelText("Registration is managed by SSO");
    expect(registration).toBeDisabled();
  });
});

describe("AuthAdmin registration", () => {
  it("saves the toggle, relabels the switch and confirms in a snackbar", async () => {
    mockApi.on("patch", REGISTRATION, {});
    const user = await renderPage();

    await user.click(screen.getByLabelText("Users can self-register"));

    await waitFor(() => expect(mockApi.callsOf("patch", REGISTRATION)).toHaveLength(1));
    expect(mockApi.callsOf("patch", REGISTRATION)[0].body).toEqual({ enabled: false });
    expect(await screen.findByText("Self-registration disabled")).toBeInTheDocument();
    expect(screen.getByLabelText("Only admins can create users")).not.toBeChecked();
    expect(screen.getAllByText("Disabled")).toHaveLength(2);
  });

  it("keeps the old value and shows the error when the save fails", async () => {
    mockApi.fail("patch", REGISTRATION);
    const user = await renderPage();

    await user.click(screen.getByLabelText("Users can self-register"));

    expect(await screen.findByRole("alert")).toHaveTextContent(`PATCH ${REGISTRATION} failed`);
    expect(screen.getByLabelText("Users can self-register")).toBeChecked();
  });
});

describe("AuthAdmin SSO", () => {
  it("reveals the provider form when enabled and swaps the provider-specific fields", async () => {
    const user = await renderPage();

    await user.click(screen.getByLabelText("SSO is disabled"));
    expect(screen.getByLabelText("SSO is enabled")).toBeChecked();
    expect(screen.getByLabelText("Registration is managed by SSO")).toBeDisabled();

    // Microsoft is the default provider.
    expect(screen.getByLabelText("Tenant ID")).toHaveValue("organizations");
    expect(screen.getByText("From your Azure App Registration")).toBeInTheDocument();
    expect(screen.getByText(`${window.location.origin}/auth/callback`)).toBeInTheDocument();

    await pickProvider(user, "Google Workspace");
    expect(screen.getByLabelText("Hosted Domain (optional)")).toBeInTheDocument();
    expect(screen.queryByLabelText("Tenant ID")).not.toBeInTheDocument();
    expect(screen.getByText(/In Google Cloud Console, create an OAuth 2.0 Client ID/)).toBeInTheDocument();

    await pickProvider(user, "Okta");
    expect(screen.getByLabelText("Okta Domain")).toBeInTheDocument();
    expect(screen.getByText(/In Okta Admin, create a Web Application integration/)).toBeInTheDocument();

    await pickProvider(user, "Generic OIDC");
    expect(screen.getByLabelText("Issuer URL")).toBeInTheDocument();
    expect(screen.getByLabelText("Authorization Endpoint")).toBeInTheDocument();
    expect(screen.getByLabelText("Token Endpoint")).toBeInTheDocument();
    expect(screen.getByLabelText("JWKS URI")).toBeInTheDocument();
    expect(screen.getByText(/Configure an OpenID Connect application/)).toBeInTheDocument();
  });

  it("saves every SSO field and confirms in a snackbar", async () => {
    mockApi.on("patch", SSO, {});
    const user = await renderPage();

    await user.click(screen.getByLabelText("SSO is disabled"));
    await pickProvider(user, "Generic OIDC");
    await user.type(screen.getByLabelText("Client ID"), "cid");
    await user.type(screen.getByLabelText("Client Secret"), "shh");
    await user.type(screen.getByLabelText("Issuer URL"), "https://idp.example.com");
    await user.type(screen.getByLabelText("Authorization Endpoint"), "https://idp.example.com/auth");
    await user.type(screen.getByLabelText("Token Endpoint"), "https://idp.example.com/token");
    await user.type(screen.getByLabelText("JWKS URI"), "https://idp.example.com/certs");
    await user.click(screen.getByRole("button", { name: /Save/ }));

    await waitFor(() => expect(mockApi.callsOf("patch", SSO)).toHaveLength(1));
    expect(mockApi.callsOf("patch", SSO)[0].body).toEqual({
      enabled: true,
      provider: "oidc",
      client_id: "cid",
      client_secret: "shh",
      tenant_id: "organizations",
      domain: "",
      issuer_url: "https://idp.example.com",
      authorization_endpoint: "https://idp.example.com/auth",
      token_endpoint: "https://idp.example.com/token",
      jwks_uri: "https://idp.example.com/certs",
      role_claim: "",
      role_map: [],
      extra_scopes: "",
      require_verified_email: false,
    });
    expect(await screen.findByText("SSO settings saved")).toBeInTheDocument();
  });

  it("reports a failed save", async () => {
    mockApi.fail("patch", SSO);
    const user = await renderPage();

    await user.click(screen.getByRole("button", { name: /Save/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(`PATCH ${SSO} failed`);
    expect(screen.queryByText("SSO settings saved")).not.toBeInTheDocument();
  });
});

describe("AuthAdmin — what the first pass missed", () => {
  function deferred<T>() {
    let resolve!: (v: T) => void;
    const promise = new Promise<T>((r) => {
      resolve = r;
    });
    return { promise, resolve };
  }

  const SSO_MICROSOFT = {
    ...SSO_OFF,
    enabled: true,
    provider: "microsoft",
    client_id: "ms-client",
    client_secret: "ms-secret",
    tenant_id: "contoso",
  };

  const SSO_OIDC = {
    ...SSO_OFF,
    enabled: true,
    provider: "oidc",
    client_id: "oidc-client",
    client_secret: "oidc-secret",
    issuer_url: "https://idp.example.com",
    authorization_endpoint: "https://idp.example.com/auth",
    token_endpoint: "https://idp.example.com/token",
    jwks_uri: "https://idp.example.com/certs",
  };

  it("renders both section headings and their intro copy, with no alert", async () => {
    await renderPage();
    expect(screen.getByText("User Registration")).toBeInTheDocument();
    expect(screen.getByText("Single Sign-On (SSO)")).toBeInTheDocument();
    expect(screen.getByText("Single Sign-On")).toBeInTheDocument();
    expect(
      screen.getByText(/Allow new users to create accounts themselves from the login page/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Enable Single Sign-On with an external identity provider/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("falls back to the defaults when the settings cannot be loaded", async () => {
    mockApi.fail("get", SSO);
    mockApi.on("patch", SSO, {});
    const user = userEvent.setup();
    render(<AuthAdmin />);

    expect(await screen.findByRole("alert")).toHaveTextContent(`GET ${SSO} failed`);
    expect(screen.getByLabelText("Users can self-register")).toBeChecked();

    await user.click(screen.getByLabelText("SSO is disabled"));
    expect(screen.getByRole("combobox")).toHaveTextContent("Microsoft Entra ID (Azure AD)");
    expect(screen.getByLabelText("Tenant ID")).toHaveValue("organizations");
    expect(screen.getByLabelText("Client ID")).toHaveValue("");
    expect(screen.getByLabelText("Client Secret")).toHaveValue("");

    await user.click(screen.getByRole("button", { name: /Save/ }));
    await waitFor(() => expect(mockApi.callsOf("patch", SSO)).toHaveLength(1));
    expect(mockApi.callsOf("patch", SSO)[0].body).toEqual({
      enabled: true,
      provider: "microsoft",
      client_id: "",
      client_secret: "",
      tenant_id: "organizations",
      domain: "",
      issuer_url: "",
      authorization_endpoint: "",
      token_endpoint: "",
      jwks_uri: "",
      role_claim: "",
      role_map: [],
      extra_scopes: "",
    });
    expect(await screen.findByText("SSO settings saved")).toBeInTheDocument();
    // Nothing was loaded, so the save must not switch a stored rule off.
    expect(mockApi.callsOf("patch", SSO)[0].body).not.toHaveProperty("require_verified_email");
    // The load error is cleared by the save: the redirect hint, the role-mapping
    // rules, the multi-tenant warning ("organizations") and the snackbar remain.
    expect(screen.queryByText(`GET ${SSO} failed`)).not.toBeInTheDocument();
    expect(screen.getAllByRole("alert")).toHaveLength(4);
  });

  it("reports a load failure that is not an Error generically", async () => {
    mockApi.on("get", SSO, () => Promise.reject("down"));
    render(<AuthAdmin />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong");
  });

  it("loads a Microsoft tenant, the registration state and only Microsoft's fields", async () => {
    mockApi.on("get", SSO, SSO_MICROSOFT);
    mockApi.on("get", REGISTRATION, { enabled: false });
    mockApi.on("patch", SSO, {});
    const user = await renderPage();

    // SSO chip on, registration chip off.
    expect(screen.getAllByText("Enabled")).toHaveLength(1);
    expect(screen.getAllByText("Disabled")).toHaveLength(1);
    expect(screen.getByLabelText("Registration is managed by SSO")).not.toBeChecked();

    expect(screen.getByRole("combobox", { name: /^Identity Provider/ })).toHaveTextContent(
      "Microsoft Entra ID (Azure AD)",
    );
    expect(
      screen.getByText("Select the SSO identity provider your organization uses."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Client Secret")).toHaveAccessibleDescription(
      "From your Azure App Registration > Certificates & secrets",
    );
    const tenant = screen.getByLabelText("Tenant ID");
    expect(tenant).toHaveValue("contoso");
    expect(tenant).toHaveAccessibleDescription(
      'Use "organizations" for multi-tenant (any Azure AD), or a specific tenant ID to restrict access.',
    );
    expect(screen.queryByLabelText("Hosted Domain (optional)")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Okta Domain")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Issuer URL")).not.toBeInTheDocument();
    expect(screen.queryByText(/In Google Cloud Console/)).not.toBeInTheDocument();
    expect(screen.queryByText(/In Okta Admin/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Configure an OpenID Connect application/)).not.toBeInTheDocument();

    const redirect = screen.getByText("Redirect URI").closest("p");
    expect(redirect?.textContent).toBe(
      `Redirect URI: Configure this in your identity provider's application settings: ${window.location.origin}/auth/callback`,
    );

    await user.clear(tenant);
    await user.type(tenant, "fabrikam");
    await user.click(screen.getByRole("button", { name: /Save/ }));
    await waitFor(() => expect(mockApi.callsOf("patch", SSO)).toHaveLength(1));
    expect(mockApi.callsOf("patch", SSO)[0].body).toMatchObject({
      provider: "microsoft",
      client_id: "ms-client",
      client_secret: "ms-secret",
      tenant_id: "fabrikam",
    });
  });

  it("loads a generic OIDC configuration with its manual endpoints", async () => {
    mockApi.on("get", SSO, SSO_OIDC);
    await renderPage();

    const issuer = screen.getByLabelText("Issuer URL");
    expect(issuer).toHaveValue("https://idp.example.com");
    expect(issuer).toHaveAccessibleDescription(
      "The OIDC issuer URL. A .well-known/openid-configuration endpoint must be available at this URL.",
    );
    expect(screen.getByText(/Manual endpoints \(optional\)/)).toBeInTheDocument();
    const auth = screen.getByLabelText("Authorization Endpoint");
    expect(auth).toHaveValue("https://idp.example.com/auth");
    expect(auth).toHaveAccessibleDescription(
      "The URL where users are redirected to authenticate (e.g. /protocol/openid-connect/auth).",
    );
    const token = screen.getByLabelText("Token Endpoint");
    expect(token).toHaveValue("https://idp.example.com/token");
    expect(token).toHaveAccessibleDescription(
      "The URL used to exchange the authorization code for tokens (e.g. /protocol/openid-connect/token).",
    );
    const jwks = screen.getByLabelText("JWKS URI");
    expect(jwks).toHaveValue("https://idp.example.com/certs");
    expect(jwks).toHaveAccessibleDescription(
      "The URL serving the JSON Web Key Set for verifying token signatures (e.g. /protocol/openid-connect/certs).",
    );
    expect(screen.queryByLabelText("Tenant ID")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Okta Domain")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Hosted Domain (optional)")).not.toBeInTheDocument();
    expect(screen.queryByText(/In Google Cloud Console/)).not.toBeInTheDocument();
    expect(screen.queryByText(/In Okta Admin/)).not.toBeInTheDocument();
  });

  it("edits the Google hosted domain", async () => {
    mockApi.on("patch", SSO, {});
    const user = await renderPage();
    await user.click(screen.getByLabelText("SSO is disabled"));
    await pickProvider(user, "Google Workspace");

    const domain = screen.getByLabelText("Hosted Domain (optional)");
    expect(domain).toHaveAccessibleDescription(
      "Restrict sign-in to a specific Google Workspace domain (e.g. yourcompany.com). Leave empty to allow any Google account.",
    );
    expect(screen.queryByLabelText("Okta Domain")).not.toBeInTheDocument();
    await user.type(domain, "acme.com");
    await user.click(screen.getByRole("button", { name: /Save/ }));

    await waitFor(() => expect(mockApi.callsOf("patch", SSO)).toHaveLength(1));
    expect(mockApi.callsOf("patch", SSO)[0].body).toMatchObject({
      provider: "google",
      domain: "acme.com",
    });
  });

  it("edits the Okta domain", async () => {
    mockApi.on("get", SSO, SSO_OKTA);
    mockApi.on("patch", SSO, {});
    const user = await renderPage();

    const domain = screen.getByLabelText("Okta Domain");
    expect(domain).toHaveAccessibleDescription(
      "Your Okta organization domain (e.g. dev-12345.okta.com).",
    );
    expect(screen.queryByLabelText("Hosted Domain (optional)")).not.toBeInTheDocument();
    expect(screen.queryByText(/In Google Cloud Console/)).not.toBeInTheDocument();
    await user.clear(domain);
    await user.type(domain, "acme.okta.com");
    await user.click(screen.getByRole("button", { name: /Save/ }));

    await waitFor(() => expect(mockApi.callsOf("patch", SSO)).toHaveLength(1));
    expect(mockApi.callsOf("patch", SSO)[0].body).toMatchObject({
      provider: "okta",
      domain: "acme.okta.com",
    });
  });

  it("locks the registration switch while saving and confirms the enable", async () => {
    mockApi.on("get", REGISTRATION, { enabled: false });
    const gate = deferred<unknown>();
    mockApi.on("patch", REGISTRATION, () => gate.promise);
    const user = await renderPage();

    const toggle = screen.getByLabelText("Only admins can create users");
    expect(toggle).toBeEnabled();
    await user.click(toggle);
    await waitFor(() => expect(mockApi.callsOf("patch", REGISTRATION)).toHaveLength(1));
    expect(screen.getByLabelText("Only admins can create users")).toBeDisabled();

    gate.resolve({});
    expect(await screen.findByText("Self-registration enabled")).toBeInTheDocument();
    expect(mockApi.callsOf("patch", REGISTRATION)[0].body).toEqual({ enabled: true });
    expect(screen.getByLabelText("Users can self-register")).toBeChecked();
    expect(screen.getByLabelText("Users can self-register")).toBeEnabled();
  });

  it("clears a registration error on the next successful save", async () => {
    mockApi.fail("patch", REGISTRATION);
    const user = await renderPage();

    await user.click(screen.getByLabelText("Users can self-register"));
    expect(await screen.findByText(`PATCH ${REGISTRATION} failed`)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Users can self-register")).toBeEnabled());

    mockApi.on("patch", REGISTRATION, {});
    await user.click(screen.getByLabelText("Users can self-register"));
    expect(await screen.findByText("Self-registration disabled")).toBeInTheDocument();
    expect(screen.queryByText(`PATCH ${REGISTRATION} failed`)).not.toBeInTheDocument();
    // Only the snackbar is left.
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("lets the user dismiss an error", async () => {
    mockApi.fail("patch", REGISTRATION);
    const user = await renderPage();

    await user.click(screen.getByLabelText("Users can self-register"));
    const alert = await screen.findByRole("alert");
    await user.click(within(alert).getByRole("button", { name: "Close" }));

    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("reports a registration failure that is not an Error generically", async () => {
    mockApi.on("patch", REGISTRATION, () => Promise.reject("nope"));
    const user = await renderPage();

    await user.click(screen.getByLabelText("Users can self-register"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong");
  });

  it("shows a loading label on the SSO save button while saving", async () => {
    const gate = deferred<unknown>();
    mockApi.on("patch", SSO, () => gate.promise);
    const user = await renderPage();

    // The name carries the icon's ligature text ("save") ahead of the label.
    const save = screen.getByRole("button", { name: /Save$/ });
    expect(save).toBeEnabled();
    await user.click(save);
    expect(await screen.findByRole("button", { name: /Loading\.\.\.$/ })).toBeDisabled();

    gate.resolve({});
    expect(await screen.findByText("SSO settings saved")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Save$/ })).toBeEnabled();
  });

  it("reports an SSO save failure that is not an Error generically", async () => {
    mockApi.on("patch", SSO, () => Promise.reject("nope"));
    const user = await renderPage();

    await user.click(screen.getByRole("button", { name: /Save/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong");
  });

  it("closes the confirmation snackbar on Escape", async () => {
    mockApi.on("patch", SSO, {});
    const user = await renderPage();

    await user.click(screen.getByRole("button", { name: /Save/ }));
    expect(await screen.findByText("SSO settings saved")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });
});

describe("AuthAdmin SSO role mapping", () => {
  const MAPPED_OKTA = {
    ...SSO_OKTA,
    role_claim: "groups",
    role_map: [
      { value: "ea-admins", role: "admin" },
      { value: "ea-team", role: "member" },
    ],
    extra_scopes: "groups",
  };

  const values = () =>
    screen.getAllByLabelText("Directory value").map((el) => (el as HTMLInputElement).value);
  const roleCombos = () => screen.getAllByRole("combobox", { name: /^Role/ });

  async function pickRole(user: UserEvent, combo: HTMLElement, option: string) {
    await user.click(combo);
    const listbox = await screen.findByRole("listbox");
    await user.click(within(listbox).getByRole("option", { name: option }));
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
  }

  async function pickProviderByName(user: UserEvent, option: string) {
    await user.click(screen.getByRole("combobox", { name: /^Identity Provider/ }));
    const listbox = await screen.findByRole("listbox");
    await user.click(within(listbox).getByRole("option", { name: option }));
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
  }

  it("renders the stored claim, the rows in order with their role chips, and the scopes", async () => {
    mockApi.on("get", SSO, MAPPED_OKTA);
    await renderPage();

    expect(screen.getByText("Role mapping")).toBeInTheDocument();
    expect(screen.getByText(/applied at every sign-in and overrides roles changed by hand/)).toBeInTheDocument();
    const claim = screen.getByLabelText("Claim name");
    expect(claim).toHaveValue("groups");
    expect(claim).toHaveAccessibleDescription(
      "The ID-token claim that lists the user's groups or roles, e.g. roles for Microsoft Entra app roles, groups for Okta or Keycloak, cognito:groups for Amazon Cognito.",
    );
    expect(values()).toEqual(["ea-admins", "ea-team"]);
    await waitFor(() => expect(roleCombos()[0]).toHaveTextContent("Admin"));
    expect(roleCombos()[1]).toHaveTextContent("Member");
    expect(screen.getByLabelText("Additional scopes")).toHaveValue("groups");
    expect(screen.queryByText(/No mappings yet/)).not.toBeInTheDocument();
    expect(screen.queryByText(/needs a specific tenant ID/)).not.toBeInTheDocument();
    // The first row cannot move up, the last cannot move down.
    const ups = screen.getAllByRole("button", { name: "Move mapping up" });
    const downs = screen.getAllByRole("button", { name: "Move mapping down" });
    expect(ups[0]).toBeDisabled();
    expect(ups[1]).toBeEnabled();
    expect(downs[0]).toBeEnabled();
    expect(downs[1]).toBeDisabled();
  });

  it("offers the active roles from /roles, in their order", async () => {
    mockApi.on("get", SSO, MAPPED_OKTA);
    const user = await renderPage();
    await waitFor(() => expect(roleCombos()[0]).toHaveTextContent("Admin"));
    expect(mockApi.callsOf("get", ROLES_PATH)).toHaveLength(1);

    await user.click(roleCombos()[0]);
    const listbox = await screen.findByRole("listbox");
    expect(within(listbox).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Admin",
      "Member",
      "Viewer",
    ]);
  });

  it("adds, edits, reorders and removes rows, and saves the trimmed map in its new order", async () => {
    mockApi.on("get", SSO, MAPPED_OKTA);
    mockApi.on("patch", SSO, {});
    const user = await renderPage();
    await waitFor(() => expect(roleCombos()[0]).toHaveTextContent("Admin"));

    // Move the first row down.
    await user.click(screen.getAllByRole("button", { name: "Move mapping down" })[0]);
    expect(values()).toEqual(["ea-team", "ea-admins"]);
    expect(roleCombos()[0]).toHaveTextContent("Member");
    expect(roleCombos()[1]).toHaveTextContent("Admin");

    // Add a row with a padded value and a role, and a row left empty.
    await user.click(screen.getByRole("button", { name: /Add mapping$/ }));
    await user.type(screen.getAllByLabelText("Directory value")[2], "  ea-viewers  ");
    await pickRole(user, roleCombos()[2], "Viewer");
    await user.click(screen.getByRole("button", { name: /Add mapping$/ }));
    expect(values()).toEqual(["ea-team", "ea-admins", "  ea-viewers  ", ""]);

    // Remove the first row, then move the new row up to the top.
    await user.click(screen.getAllByRole("button", { name: "Remove mapping" })[0]);
    expect(values()).toEqual(["ea-admins", "  ea-viewers  ", ""]);
    await user.click(screen.getAllByRole("button", { name: "Move mapping up" })[1]);
    expect(values()).toEqual(["  ea-viewers  ", "ea-admins", ""]);
    expect(roleCombos()[0]).toHaveTextContent("Viewer");

    // Edit a value in place.
    const second = screen.getAllByLabelText("Directory value")[1];
    await user.clear(second);
    await user.type(second, "ea-architects");

    const claim = screen.getByLabelText("Claim name");
    await user.clear(claim);
    await user.type(claim, " roles ");
    const scopes = screen.getByLabelText("Additional scopes");
    await user.clear(scopes);
    await user.type(scopes, " groups offline_access ");

    await user.click(screen.getByRole("button", { name: /Save$/ }));
    await waitFor(() => expect(mockApi.callsOf("patch", SSO)).toHaveLength(1));
    expect(mockApi.callsOf("patch", SSO)[0].body).toEqual({
      enabled: true,
      provider: "okta",
      client_id: "okta-client",
      client_secret: "okta-secret",
      tenant_id: "organizations",
      domain: "dev-12345.okta.com",
      issuer_url: "",
      authorization_endpoint: "",
      token_endpoint: "",
      jwks_uri: "",
      role_claim: "roles",
      role_map: [
        { value: "ea-viewers", role: "viewer" },
        { value: "ea-architects", role: "admin" },
      ],
      extra_scopes: "groups offline_access",
      require_verified_email: false,
    });
  });

  it("keeps a row that has only a role, and drops every row once all are removed", async () => {
    mockApi.on("get", SSO, MAPPED_OKTA);
    mockApi.on("patch", SSO, {});
    const user = await renderPage();
    await waitFor(() => expect(roleCombos()[0]).toHaveTextContent("Admin"));

    await user.click(screen.getByRole("button", { name: /Add mapping$/ }));
    await pickRole(user, roleCombos()[2], "Viewer");
    await user.click(screen.getByRole("button", { name: /Save$/ }));
    await waitFor(() => expect(mockApi.callsOf("patch", SSO)).toHaveLength(1));
    expect((mockApi.callsOf("patch", SSO)[0].body as { role_map: unknown }).role_map).toEqual([
      { value: "ea-admins", role: "admin" },
      { value: "ea-team", role: "member" },
      { value: "", role: "viewer" },
    ]);

    for (let i = 0; i < 3; i++) {
      await user.click(screen.getAllByRole("button", { name: "Remove mapping" })[0]);
    }
    expect(screen.queryAllByLabelText("Directory value")).toHaveLength(0);
    expect(screen.getByText(/No mappings yet/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Save$/ }));
    await waitFor(() => expect(mockApi.callsOf("patch", SSO)).toHaveLength(2));
    expect((mockApi.callsOf("patch", SSO)[1].body as { role_map: unknown }).role_map).toEqual([]);
  });

  it("hides the block for Google but still sends the stored values", async () => {
    mockApi.on("get", SSO, { ...MAPPED_OKTA, provider: "google", domain: "" });
    mockApi.on("patch", SSO, {});
    const user = await renderPage();

    expect(screen.queryByTestId("sso-role-mapping")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Claim name")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Additional scopes")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Save$/ }));
    await waitFor(() => expect(mockApi.callsOf("patch", SSO)).toHaveLength(1));
    expect(mockApi.callsOf("patch", SSO)[0].body).toMatchObject({
      provider: "google",
      role_claim: "groups",
      role_map: [
        { value: "ea-admins", role: "admin" },
        { value: "ea-team", role: "member" },
      ],
      extra_scopes: "groups",
    });
  });

  it("is read-only without the permission to manage users, and keeps the stored map", async () => {
    mockUser.permissions = { "admin.settings": true };
    mockApi.on("get", SSO, MAPPED_OKTA);
    mockApi.on("patch", SSO, {});
    const user = await renderPage();

    expect(screen.getByTestId("sso-role-map-read-only")).toHaveTextContent(
      "Changing the role mapping needs the permission to manage users. You can still edit the other SSO settings and the additional scopes.",
    );
    expect(screen.getByLabelText("Claim name")).toBeDisabled();
    for (const input of screen.getAllByLabelText("Directory value")) expect(input).toBeDisabled();
    await waitFor(() => expect(roleCombos()[0]).toHaveTextContent("Admin"));
    for (const combo of roleCombos()) expect(combo).toHaveAttribute("aria-disabled", "true");
    for (const name of ["Move mapping up", "Move mapping down", "Remove mapping"]) {
      for (const btn of screen.getAllByRole("button", { name })) expect(btn).toBeDisabled();
    }
    expect(screen.getByRole("button", { name: /Add mapping$/ })).toBeDisabled();

    // The extra scopes stay editable and are saved; the claim and map are not sent.
    const scopes = screen.getByLabelText("Additional scopes");
    expect(scopes).toBeEnabled();
    await user.clear(scopes);
    await user.type(scopes, "groups offline_access");
    await user.click(screen.getByRole("button", { name: /Save$/ }));
    await waitFor(() => expect(mockApi.callsOf("patch", SSO)).toHaveLength(1));
    const body = mockApi.callsOf("patch", SSO)[0].body as Record<string, unknown>;
    expect(body.extra_scopes).toBe("groups offline_access");
    expect(body).not.toHaveProperty("role_claim");
    expect(body).not.toHaveProperty("role_map");
  });

  it("is editable, with no read-only hint, for a role that may manage users", async () => {
    mockUser.permissions = { "admin.settings": true, "admin.users": true };
    mockApi.on("get", SSO, MAPPED_OKTA);
    mockApi.on("patch", SSO, {});
    const user = await renderPage();

    expect(screen.queryByTestId("sso-role-map-read-only")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Claim name")).toBeEnabled();
    expect(screen.getByRole("button", { name: /Add mapping$/ })).toBeEnabled();
    for (const btn of screen.getAllByRole("button", { name: "Remove mapping" })) {
      expect(btn).toBeEnabled();
    }

    await user.click(screen.getByRole("button", { name: /Save$/ }));
    await waitFor(() => expect(mockApi.callsOf("patch", SSO)).toHaveLength(1));
    expect(mockApi.callsOf("patch", SSO)[0].body).toMatchObject({
      role_claim: "groups",
      role_map: MAPPED_OKTA.role_map,
    });
  });

  it("shows the block again, values intact, when switching away from Google", async () => {
    mockApi.on("get", SSO, MAPPED_OKTA);
    const user = await renderPage();
    expect(screen.getByTestId("sso-role-mapping")).toBeInTheDocument();

    await pickProviderByName(user, "Google Workspace");
    expect(screen.queryByTestId("sso-role-mapping")).not.toBeInTheDocument();
    await pickProviderByName(user, "Generic OIDC");
    expect(screen.getByLabelText("Claim name")).toHaveValue("groups");
    expect(values()).toEqual(["ea-admins", "ea-team"]);
  });

  it("warns that a multi-tenant Microsoft tenant cannot carry a role map", async () => {
    mockApi.on("get", SSO, {
      ...SSO_OFF,
      enabled: true,
      provider: "microsoft",
      tenant_id: "organizations",
    });
    const user = await renderPage();
    const warning = /Role mapping needs a specific tenant ID/;
    expect(screen.getByText(warning)).toBeInTheDocument();
    expect(screen.getByText(/No mappings yet/)).toBeInTheDocument();
    // The rows stay editable: the server refuses a map on save.
    expect(screen.getByRole("button", { name: /Add mapping$/ })).toBeEnabled();

    const tenant = screen.getByLabelText("Tenant ID");
    await user.clear(tenant);
    expect(screen.getByText(warning)).toBeInTheDocument();
    await user.type(tenant, "contoso");
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
    await user.clear(tenant);
    await user.type(tenant, " Common ");
    expect(screen.getByText(warning)).toBeInTheDocument();
    await user.clear(tenant);
    await user.type(tenant, "consumers");
    expect(screen.getByText(warning)).toBeInTheDocument();
  });

  it("does not show the tenant warning for other providers", async () => {
    mockApi.on("get", SSO, { ...SSO_OIDC_BASE, tenant_id: "organizations" });
    await renderPage();
    expect(screen.getByTestId("sso-role-mapping")).toBeInTheDocument();
    expect(screen.queryByText(/needs a specific tenant ID/)).not.toBeInTheDocument();
  });

  it("keeps a stored archived or unknown role, flagged, and saves it unchanged", async () => {
    mockApi.on("get", SSO, {
      ...MAPPED_OKTA,
      role_map: [
        { value: "old-team", role: "legacy" },
        { value: "ghosts", role: "gone" },
        { value: "ea-team", role: "member" },
      ],
    });
    mockApi.on("patch", SSO, {});
    const user = await renderPage();

    await waitFor(() => expect(roleCombos()[0]).toHaveTextContent("Legacy"));
    expect(roleCombos()[1]).toHaveTextContent("gone");
    expect(roleCombos()[2]).toHaveTextContent("Member");
    expect(screen.getAllByText(/This role is archived or no longer exists/)).toHaveLength(2);

    // The archived role is shown but cannot be picked.
    await user.click(roleCombos()[0]);
    const listbox = await screen.findByRole("listbox");
    expect(within(listbox).getByRole("option", { name: "Legacy" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(within(listbox).getByRole("option", { name: "Admin" })).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: /Save$/ }));
    await waitFor(() => expect(mockApi.callsOf("patch", SSO)).toHaveLength(1));
    expect((mockApi.callsOf("patch", SSO)[0].body as { role_map: unknown }).role_map).toEqual([
      { value: "old-team", role: "legacy" },
      { value: "ghosts", role: "gone" },
      { value: "ea-team", role: "member" },
    ]);
  });

  it("clears the archived-role hint once an active role is picked", async () => {
    mockApi.on("get", SSO, { ...MAPPED_OKTA, role_map: [{ value: "old-team", role: "legacy" }] });
    const user = await renderPage();
    await waitFor(() =>
      expect(screen.getByText(/This role is archived or no longer exists/)).toBeInTheDocument(),
    );

    await pickRole(user, roleCombos()[0], "Viewer");
    expect(roleCombos()[0]).toHaveTextContent("Viewer");
    expect(screen.queryByText(/This role is archived or no longer exists/)).not.toBeInTheDocument();
  });
});

describe("AuthAdmin verified email address", () => {
  const LABEL = "Require a verified email address";
  const FORCED = /Set by the server configuration \(TURBO_EA_SSO_REQUIRE_VERIFIED_EMAIL\)/;
  const READ_ONLY = /Changing this needs the permission to manage users/;

  async function save(user: UserEvent): Promise<Record<string, unknown>> {
    mockApi.on("patch", SSO, {});
    await user.click(screen.getByRole("button", { name: /Save$/ }));
    await waitFor(() => expect(mockApi.callsOf("patch", SSO)).toHaveLength(1));
    return mockApi.callsOf("patch", SSO)[0].body as Record<string, unknown>;
  }

  it("is offered with SSO off, off by default, and saved with the form", async () => {
    const user = await renderPage();
    const toggle = screen.getByLabelText(LABEL);
    expect(screen.getByLabelText("SSO is disabled")).not.toBeChecked();
    expect(toggle).not.toBeChecked();
    expect(toggle).toBeEnabled();
    expect(toggle).toHaveAccessibleDescription(/^Only needed when people can register themselves/);
    expect(toggle).toHaveAccessibleDescription(
      /already signed in keep access, except behind a sign-in proxy whose tokens are not verified/,
    );
    expect(screen.queryByText(FORCED)).not.toBeInTheDocument();
    expect(screen.queryByText(READ_ONLY)).not.toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toBeChecked();
    expect(await save(user)).toMatchObject({ enabled: false, require_verified_email: true });
  });

  it("shows a stored switch and turns it off", async () => {
    mockApi.on("get", SSO, { ...SSO_OKTA, require_verified_email: true });
    const user = await renderPage();
    expect(screen.getByLabelText(LABEL)).toBeChecked();

    await user.click(screen.getByLabelText(LABEL));
    expect((await save(user)).require_verified_email).toBe(false);
  });

  it("is on and locked while the server configuration forces it, and is not sent", async () => {
    mockApi.on("get", SSO, {
      ...SSO_OFF,
      require_verified_email: false,
      require_verified_email_forced: true,
    });
    const user = await renderPage();
    expect(screen.getByLabelText(LABEL)).toBeChecked();
    expect(screen.getByLabelText(LABEL)).toBeDisabled();
    expect(screen.getByLabelText(LABEL)).toHaveAccessibleDescription(FORCED);
    expect(screen.queryByText(READ_ONLY)).not.toBeInTheDocument();

    expect(await save(user)).not.toHaveProperty("require_verified_email");
  });

  it("is locked without the permission to manage users, and is not sent", async () => {
    mockUser.permissions = { "admin.settings": true };
    mockApi.on("get", SSO, { ...SSO_OFF, require_verified_email: true });
    const user = await renderPage();
    expect(screen.getByLabelText(LABEL)).toBeChecked();
    expect(screen.getByLabelText(LABEL)).toBeDisabled();
    expect(screen.getByLabelText(LABEL)).toHaveAccessibleDescription(READ_ONLY);
    expect(screen.queryByText(FORCED)).not.toBeInTheDocument();

    expect(await save(user)).not.toHaveProperty("require_verified_email");
  });

  it("is locked, like the role map, while no user is known", async () => {
    signedIn = false;
    mockApi.on("get", SSO, { ...SSO_OKTA, role_map: [{ value: "ea-admins", role: "admin" }] });
    await renderPage();
    expect(screen.getByLabelText(LABEL)).toBeDisabled();
    expect(screen.getByLabelText(LABEL)).toHaveAccessibleDescription(READ_ONLY);
    expect(screen.getByTestId("sso-role-map-read-only")).toBeInTheDocument();
    expect(screen.getByLabelText("Directory value")).toBeDisabled();
    expect(screen.getByRole("button", { name: /Add mapping$/ })).toBeDisabled();
  });

  it("is locked when the settings could not be loaded", async () => {
    mockApi.fail("get", SSO);
    await renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent(`GET ${SSO} failed`);
    expect(screen.getByLabelText(LABEL)).toBeDisabled();
    expect(screen.getByLabelText(LABEL)).not.toBeChecked();
  });
});
