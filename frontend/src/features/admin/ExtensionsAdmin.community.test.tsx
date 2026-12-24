/**
 * The Community section on the Extensions page: it loads on its own, never
 * holds up the vendor catalogue, starts its install through the page's
 * pipeline (stopping on the preview), and the Installed tab marks community
 * and third-party extensions and withdrawn ones.
 */
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "@/i18n";

import ExtensionsAdmin from "./ExtensionsAdmin";

vi.mock("@/api/client", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    upload: vi.fn(),
  },
  isAbortError: () => false,
  ApiError: class ApiError extends Error {
    status: number;
    detail: unknown;
    constructor(message: string, status: number, detail: unknown) {
      super(message);
      this.status = status;
      this.detail = detail;
    }
  },
}));
vi.mock("@/hooks/useMetamodel", () => ({
  invalidateCache: vi.fn().mockResolvedValue(undefined),
}));

import { api, ApiError } from "@/api/client";
import { AuthProvider } from "@/hooks/AuthContext";
import { codeItem, communityCatalog, communityItem } from "@/test/fixtures/community";

const mockGet = api.get as ReturnType<typeof vi.fn>;
const mockPost = api.post as ReturnType<typeof vi.fn>;

const STORE_ITEM = {
  key: "esg-pack",
  name: "ESG Content Pack",
  description: "Adds ESG capabilities to your metamodel.",
  price: "",
  payment_link: "",
  version: "1.0.0",
  installed_version: null,
  update_available: false,
  entitlement_state: "free",
  free: true,
};

const STORE_CATALOG = {
  configured: true,
  reachable: true,
  store_url: "https://store.test",
  items: [STORE_ITEM],
};

const COMMUNITY_PATH = "/admin/extensions/community/catalog";

const bobsSync = (over: Record<string, unknown> = {}) => ({
  key: "local-bob--sync",
  name: "Bob's sync",
  version: "1.2.0",
  status: "installed",
  enabled: true,
  capabilities: ["backend"],
  entitlement: { state: "free" },
  origin: "publisher",
  publisher: "bob",
  publisher_trusted: true,
  revoked: null,
  ...over,
});

const bobTrusted = () => ({
  publisher: "bob",
  fingerprint: "ab12 cd34 ef56 7890",
  source: "app",
  trusted_by: "Ada",
  trusted_at: "2026-12-24T10:00:00+00:00",
  extensions: [{ key: "local-bob--sync", name: "Bob's sync", version: "1.2.0" }],
});

function primeGets({
  extensions = [] as unknown[] | (() => unknown[]),
  community = communityCatalog() as unknown,
  install = null as unknown,
  publishers = () => [] as unknown[],
} = {}) {
  mockGet.mockImplementation(async (path: string) => {
    if (path === "/admin/extensions")
      return typeof extensions === "function" ? extensions() : extensions;
    if (path === "/admin/extensions/license") throw new Error("No license installed");
    if (path === "/admin/extensions/store/catalog") return STORE_CATALOG;
    if (path === "/admin/extensions/instance") return { instance_id: "" };
    if (path === "/settings/extension-store-status") throw new Error("Forbidden");
    if (path === "/settings/date-format") return { date_format: "YYYY-MM-DD" };
    if (path.startsWith("/admin/extensions/store/changelog/")) throw new Error("offline");
    if (path === COMMUNITY_PATH) {
      if (community instanceof Error) throw community;
      if (community === "hang") return new Promise(() => {});
      return community;
    }
    if (path === "/admin/extensions/community/publishers")
      return { in_app_trust: true, items: publishers() };
    if (path.startsWith("/admin/extensions/install/") && install) return install;
    throw new Error(`unexpected GET ${path}`);
  });
}

function renderPage(initialPath = "/admin/extensions") {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <ExtensionsAdmin />
    </MemoryRouter>,
  );
}

function renderPageAsAdmin(initialPath?: string) {
  const admin = {
    id: "u1",
    email: "ada@example.test",
    display_name: "Ada",
    role: "admin",
    is_active: true,
    permissions: { "*": true },
  };
  return render(
    <AuthProvider user={admin} refreshUser={async () => {}}>
      <MemoryRouter initialEntries={[initialPath ?? "/admin/extensions"]}>
        <ExtensionsAdmin />
      </MemoryRouter>
    </AuthProvider>,
  );
}

async function confirmCommunityInstall() {
  const user = userEvent.setup();
  const section = await screen.findByRole("region", { name: "Community" });
  await user.click(await within(section).findByRole("button", { name: /Install$/ }));
  const confirm = await screen.findByRole("dialog", { name: "Install ISO 27001 controls?" });
  await user.click(within(confirm).getByRole("checkbox"));
  await user.click(within(confirm).getByRole("button", { name: /Continue to preview$/ }));
}

describe("ExtensionsAdmin — community library", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  afterEach(async () => {
    if (i18n.language !== "en") {
      await act(async () => {
        await i18n.changeLanguage("en");
      });
    }
  });

  it("still renders the vendor catalogue when the community call fails", async () => {
    primeGets({ community: new Error("boom") });
    renderPage();
    expect(await screen.findByText("ESG Content Pack")).toBeInTheDocument();
    await waitFor(() =>
      expect(mockGet).toHaveBeenCalledWith(COMMUNITY_PATH, expect.anything()),
    );
    expect(screen.queryByRole("heading", { name: "Community" })).not.toBeInTheDocument();
  });

  it("does not wait for a slow community call to show the vendor catalogue", async () => {
    primeGets({ community: "hang" });
    renderPage();
    expect(await screen.findByText("ESG Content Pack")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Community" })).not.toBeInTheDocument();
  });

  it("shows the community section below the vendor catalogue", async () => {
    primeGets();
    renderPage();
    const heading = await screen.findByRole("heading", { name: "Community" });
    const vendor = screen.getByText("ESG Content Pack");
    expect(
      vendor.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText("ISO 27001 controls")).toBeInTheDocument();
  });

  it("installs through the community route and stops on the preview for review", async () => {
    primeGets({
      install: {
        id: "c1",
        filename: "community-alice--iso27001-controls-1.2.0.teax",
        status: "previewed",
        diff: { totals: { created: 3, updated: 0, skipped: 0, conflict: 0, failed: 0 } },
      },
    });
    mockPost.mockImplementation(async (path: string) => {
      if (path === "/admin/extensions/community/install")
        return { id: "c1", filename: "x.teax", status: "verifying" };
      throw new Error(`unexpected POST ${path}`);
    });
    renderPage();
    await confirmCommunityInstall();

    expect(mockPost).toHaveBeenCalledWith("/admin/extensions/community/install", {
      key: "community-alice--iso27001-controls",
    });
    // The preview arrives, and the admin applies it: no auto-apply.
    expect(
      await screen.findByRole("button", { name: /Install extension$/ }, { timeout: 5000 }),
    ).toBeEnabled();
    expect(mockPost).not.toHaveBeenCalledWith("/admin/extensions/install/c1/apply");
    expect(mockPost).not.toHaveBeenCalledWith(
      "/admin/extensions/store/install",
      expect.anything(),
    );
  });

  it("trusts a publisher and installs in one go, still stopping on the preview", async () => {
    primeGets({
      community: communityCatalog({ items: [codeItem()] }),
      install: {
        id: "b1",
        filename: "local-bob--sync-1.2.0.teax",
        status: "previewed",
        diff: { totals: { created: 1, updated: 0, skipped: 0, conflict: 0, failed: 0 } },
      },
    });
    mockPost.mockImplementation(async (path: string) => {
      if (path === "/admin/extensions/community/publishers") return {};
      if (path === "/admin/extensions/community/install")
        return { id: "b1", filename: "x.teax", status: "verifying" };
      throw new Error(`unexpected POST ${path}`);
    });
    const user = userEvent.setup();
    renderPageAsAdmin();
    await user.click(await screen.findByRole("button", { name: /Trust publisher…$/ }));
    const trust = await screen.findByRole("dialog", { name: "Trust bob?" });
    await user.click(within(trust).getByRole("button", { name: /Trust and install$/ }));

    // No risk confirmation in between: straight to the preview, not past it.
    expect(
      await screen.findByRole("button", { name: /Install extension$/ }, { timeout: 5000 }),
    ).toBeEnabled();
    expect(mockPost.mock.calls).toEqual([
      [
        "/admin/extensions/community/publishers",
        { key: "local-bob--sync", fingerprint: "ab12 cd34 ef56 7890" },
      ],
      ["/admin/extensions/community/install", { key: "local-bob--sync" }],
    ]);
  });

  it("lists the trusted publishers on the Installed tab, and drops a removed one", async () => {
    let items: unknown[] = [
      {
        publisher: "bob",
        fingerprint: "ab12 cd34 ef56 7890",
        source: "app",
        trusted_by: "Ada",
        trusted_at: "2026-12-24T10:00:00+00:00",
        extensions: [],
      },
    ];
    primeGets({ publishers: () => items });
    (api.delete as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      items = [];
    });
    const user = userEvent.setup();
    renderPageAsAdmin("/admin/extensions?tab=installed");
    await user.click(await screen.findByRole("button", { name: "Remove bob" }));
    const dialog = await screen.findByRole("dialog", { name: "Stop trusting bob?" });
    await user.click(within(dialog).getByRole("button", { name: /Remove$/ }));
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Trusted publishers" }),
      ).not.toBeInTheDocument(),
    );
    expect(api.delete).toHaveBeenCalledWith("/admin/extensions/community/publishers/bob");
  });

  it("marks an installed extension as soon as its publisher is removed", async () => {
    let trusted = true;
    primeGets({
      extensions: () => [bobsSync({ publisher_trusted: trusted })],
      publishers: () => (trusted ? [bobTrusted()] : []),
    });
    (api.delete as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      trusted = false;
    });
    const user = userEvent.setup();
    renderPageAsAdmin("/admin/extensions?tab=installed");
    await user.click(await screen.findByRole("button", { name: "Remove bob" }));
    expect(screen.queryByText(/is no longer trusted on this instance/)).not.toBeInTheDocument();
    const storeReads = () =>
      mockGet.mock.calls.filter(([p]) => p === "/admin/extensions/store/catalog").length;
    const before = storeReads();
    const dialog = await screen.findByRole("dialog", { name: "Stop trusting bob?" });
    await user.click(within(dialog).getByRole("button", { name: /Remove$/ }));

    const notice = await screen.findByText(/^Its publisher, bob, is no longer trusted/);
    expect(notice.closest("tr")).toHaveTextContent("local-bob--sync");
    // Only the installed list is read again, not the store catalogue.
    expect(storeReads()).toBe(before);
  });

  it("drops the mark once the publisher is trusted again from the Store tab", async () => {
    let trusted = false;
    primeGets({
      extensions: () => [bobsSync({ publisher_trusted: trusted })],
      community: communityCatalog({ items: [codeItem({ installed_version: "1.2.0" })] }),
    });
    mockPost.mockImplementation(async () => {
      trusted = true;
      return {};
    });
    const user = userEvent.setup();
    renderPageAsAdmin();
    await user.click(await screen.findByRole("button", { name: /Trust publisher…$/ }));
    const trust = await screen.findByRole("dialog", { name: "Trust bob?" });
    await user.click(within(trust).getByRole("button", { name: /Trust publisher$/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(screen.getByRole("tab", { name: /Installed/ }));
    expect(await screen.findByText("Third-party · bob")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText(/^Its publisher, bob,/)).not.toBeInTheDocument(),
    );
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it("says so when the installed list cannot be read again after a removal", async () => {
    let fail = false;
    primeGets({
      extensions: () => {
        if (fail) throw new Error("list is down");
        return [bobsSync()];
      },
      publishers: () => [bobTrusted()],
    });
    (api.delete as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      fail = true;
    });
    const user = userEvent.setup();
    renderPageAsAdmin("/admin/extensions?tab=installed");
    await user.click(await screen.findByRole("button", { name: "Remove bob" }));
    const dialog = await screen.findByRole("dialog", { name: "Stop trusting bob?" });
    await user.click(within(dialog).getByRole("button", { name: /Remove$/ }));
    expect(await screen.findByText("list is down")).toBeInTheDocument();
    expect(screen.getByText("Third-party · bob")).toBeInTheDocument();
  });

  describe("removing one publisher after another", () => {
    const EXTENSIONS_PATH = "/admin/extensions";
    const NOTICE = /^Its publisher, (bob|carol), is no longer trusted/;
    let trusted: Set<string>;

    const installedList = (names: Set<string>) =>
      ["bob", "carol"].map((publisher) =>
        bobsSync({
          key: `local-${publisher}--sync`,
          name: `${publisher} sync`,
          publisher,
          publisher_trusted: names.has(publisher),
        }),
      );

    /** `read` answers the installed list; by default with what is trusted now. */
    function primeTwoPublishers(read: () => unknown = () => installedList(trusted)) {
      trusted = new Set(["bob", "carol"]);
      primeGets({
        extensions: read as () => unknown[],
        publishers: () => [...trusted].map((publisher) => ({ ...bobTrusted(), publisher })),
      });
      (api.delete as ReturnType<typeof vi.fn>).mockImplementation(async (path: string) => {
        trusted.delete(path.split("/").pop()!);
      });
    }

    async function remove(user: ReturnType<typeof userEvent.setup>, publisher: string) {
      await user.click(await screen.findByRole("button", { name: `Remove ${publisher}` }));
      const dialog = await screen.findByRole("dialog", { name: `Stop trusting ${publisher}?` });
      await user.click(within(dialog).getByRole("button", { name: /Remove$/ }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    }

    it("reads both lists again every time, not only the first", async () => {
      primeTwoPublishers();
      const user = userEvent.setup();
      renderPageAsAdmin("/admin/extensions?tab=installed");
      await remove(user, "bob");
      await waitFor(() => expect(screen.getAllByText(NOTICE)).toHaveLength(1));
      await waitFor(() =>
        expect(screen.queryByRole("button", { name: "Remove bob" })).not.toBeInTheDocument(),
      );
      await remove(user, "carol");
      await waitFor(() => expect(screen.getAllByText(NOTICE)).toHaveLength(2));
      await waitFor(() =>
        expect(
          screen.queryByRole("heading", { name: "Trusted publishers" }),
        ).not.toBeInTheDocument(),
      );
    });

    it.each(["list", "failure"])(
      "drops an older %s that arrives after the newer one",
      async (kind) => {
        let settleOlder: (() => void) | undefined;
        primeTwoPublishers(() => {
          // The read after the first removal waits; the others answer at once.
          if (trusted.size !== 1) return installedList(trusted);
          const older = installedList(trusted);
          return new Promise((resolve, reject) => {
            settleOlder = () =>
              kind === "list" ? resolve(older) : reject(new Error("older read failed"));
          });
        });
        const user = userEvent.setup();
        renderPageAsAdmin("/admin/extensions?tab=installed");
        await remove(user, "bob");
        await waitFor(() => expect(settleOlder).toBeDefined());
        const olderCall = mockGet.mock.calls.filter(([p]) => p === EXTENSIONS_PATH).at(-1)!;
        expect(olderCall[1].signal.aborted).toBe(false);

        await remove(user, "carol");
        await waitFor(() => expect(screen.getAllByText(NOTICE)).toHaveLength(2));
        // The browser is told to give up on the older read...
        expect(olderCall[1].signal.aborted).toBe(true);

        // ...and an answer that comes all the same changes nothing.
        await act(async () => settleOlder!());
        expect(screen.getAllByText(NOTICE)).toHaveLength(2);
        expect(screen.queryByText("older read failed")).not.toBeInTheDocument();
      },
    );
  });

  it("says an extension that failed its check is not loaded, not that it keeps running", async () => {
    primeGets({
      extensions: [bobsSync({ status: "failed", publisher_trusted: false })],
    });
    renderPage("/admin/extensions?tab=installed");
    expect(
      await screen.findByText(/^Its publisher, bob, is not trusted on this instance, so/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/keeps running/)).not.toBeInTheDocument();
  });

  it.each([
    ["trusted", { publisher_trusted: true }],
    ["not a third party's", { publisher_trusted: null }],
    ["from an older backend", { publisher_trusted: undefined }],
  ])("shows no publisher warning on an extension that is %s", async (_, over) => {
    primeGets({ extensions: [bobsSync(over)] });
    renderPage("/admin/extensions?tab=installed");
    const row = (await screen.findByText("Third-party · bob")).closest("tr")!;
    expect(within(row).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("never posts an install before the risk is ticked", async () => {
    primeGets();
    renderPage();
    const user = userEvent.setup();
    const section = await screen.findByRole("region", { name: "Community" });
    await user.click(await within(section).findByRole("button", { name: /Install$/ }));
    const confirm = await screen.findByRole("dialog", { name: "Install ISO 27001 controls?" });
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: /Install ISO/ })).not.toBeInTheDocument(),
    );
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("shows the server's refusal message, as the store install does", async () => {
    primeGets();
    mockPost.mockRejectedValue(
      new ApiError("This extension has been withdrawn.", 409, {
        code: "revoked",
        message: "This extension has been withdrawn.",
      }),
    );
    renderPage();
    await confirmCommunityInstall();
    const dialog = await screen.findByRole("dialog");
    expect(
      await within(dialog).findByText("This extension has been withdrawn."),
    ).toBeInTheDocument();
  });

  it("names the code of a refusal that carries no message", async () => {
    primeGets();
    mockPost.mockRejectedValue(
      new ApiError("Bad Request", 400, { code: "publisher_not_trusted" }),
    );
    renderPage();
    await confirmCommunityInstall();
    expect(
      await screen.findByText("The install was refused (publisher_not_trusted)."),
    ).toBeInTheDocument();
  });

  it("names the refused code in the viewer's language", async () => {
    const es = i18n.getFixedT("es", "admin");
    const en = i18n.getFixedT("en", "admin");
    const code = { code: "publisher_not_trusted" };
    const refused = es("extensions.community.refusedCode", code);
    expect(refused).not.toBe(en("extensions.community.refusedCode", code));
    primeGets();
    mockPost.mockRejectedValue(new ApiError("Bad Request", 400, code));
    await act(async () => {
      await i18n.changeLanguage("es");
    });
    renderPage();
    const user = userEvent.setup();
    const section = await screen.findByRole("region", {
      name: es("extensions.community.title"),
    });
    const install = es("extensions.store.install");
    await user.click(
      await within(section).findByRole("button", { name: new RegExp(`${install}$`) }),
    );
    const confirm = await screen.findByRole("dialog", {
      name: es("extensions.community.confirmTitle", { name: "ISO 27001 controls" }),
    });
    await user.click(within(confirm).getByRole("checkbox"));
    await user.click(
      within(confirm).getByRole("button", {
        name: new RegExp(`${es("extensions.community.confirmInstall")}$`),
      }),
    );
    expect(await screen.findByText(refused)).toBeInTheDocument();
  });

  it("refreshes the community section after an install lands", async () => {
    let installed = false;
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/admin/extensions") return [];
      if (path === "/admin/extensions/license") throw new Error("none");
      if (path === "/admin/extensions/store/catalog") return STORE_CATALOG;
      if (path === "/admin/extensions/instance") return { instance_id: "" };
      if (path === "/settings/date-format") return { date_format: "YYYY-MM-DD" };
      if (path === COMMUNITY_PATH)
        return communityCatalog({
          items: [communityItem({ installed_version: installed ? "1.2.0" : null })],
        });
      if (path.startsWith("/admin/extensions/install/")) {
        installed = true;
        return { id: "c1", filename: "x.teax", status: "installed" };
      }
      throw new Error(`unexpected GET ${path}`);
    });
    mockPost.mockResolvedValue({ id: "c1", filename: "x.teax", status: "applying" });
    renderPage();
    await confirmCommunityInstall();
    expect(await screen.findByText("Installed 1.2.0", {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it("refreshes the community section after every install, not only the first", async () => {
    const second = communityItem({
      key: "community-alice--nist-controls",
      name: "NIST controls",
    });
    const installed = new Set<string>();
    let pending: string | null = null;
    mockGet.mockImplementation(async (path: string) => {
      if (path === "/admin/extensions") return [];
      if (path === "/admin/extensions/license") throw new Error("none");
      if (path === "/admin/extensions/store/catalog") return STORE_CATALOG;
      if (path === "/admin/extensions/instance") return { instance_id: "" };
      if (path === "/settings/date-format") return { date_format: "YYYY-MM-DD" };
      if (path === COMMUNITY_PATH)
        return communityCatalog({
          items: [communityItem(), second].map((item) =>
            installed.has(item.key) ? { ...item, installed_version: item.version } : item,
          ),
        });
      if (path.startsWith("/admin/extensions/install/") && pending) {
        installed.add(pending);
        return { id: pending, filename: "x.teax", status: "installed" };
      }
      throw new Error(`unexpected GET ${path}`);
    });
    mockPost.mockImplementation(async (_path: string, body: { key: string }) => {
      pending = body.key;
      return { id: body.key, filename: "x.teax", status: "applying" };
    });
    const user = userEvent.setup();
    renderPage();

    const section = await screen.findByRole("region", { name: "Community" });
    const installFrom = async (name: string) => {
      const tile = (await within(section).findByText(name)).closest(".MuiCard-root")!;
      await user.click(within(tile as HTMLElement).getByRole("button", { name: /Install$/ }));
      const confirm = await screen.findByRole("dialog", { name: `Install ${name}?` });
      await user.click(within(confirm).getByRole("checkbox"));
      await user.click(within(confirm).getByRole("button", { name: /Continue to preview$/ }));
    };

    await installFrom("ISO 27001 controls");
    await waitFor(
      () => expect(within(section).getAllByText("Installed 1.2.0")).toHaveLength(1),
      { timeout: 5000 },
    );
    // The install dialog reports the result; close it to reach the section.
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await installFrom("NIST controls");
    await waitFor(
      () => expect(within(section).getAllByText("Installed 1.2.0")).toHaveLength(2),
      { timeout: 5000 },
    );
  });

  it("marks community and third-party extensions, and warns on a withdrawn one", async () => {
    primeGets({
      extensions: [
        {
          key: "community-alice--iso27001-controls",
          name: "ISO 27001 controls",
          version: "1.2.0",
          status: "installed",
          enabled: true,
          capabilities: ["content"],
          entitlement: { state: "free" },
          origin: "community",
          publisher: "alice",
          revoked: { reason: "Ships a broken relation type." },
        },
        {
          key: "local-bob--sync",
          name: "Bob's sync",
          version: "0.1.0",
          status: "installed",
          enabled: true,
          capabilities: ["backend"],
          entitlement: { state: "free" },
          origin: "publisher",
          publisher: "bob",
          revoked: null,
        },
      ],
    });
    renderPage("/admin/extensions?tab=installed");
    const communityRow = (await screen.findByText("community-alice--iso27001-controls", {
      exact: false,
    })).closest("tr")!;
    expect(within(communityRow).getByText("Community · alice")).toBeInTheDocument();
    expect(within(communityRow).getByRole("alert")).toHaveTextContent(
      "Withdrawn from the community library.",
    );
    expect(within(communityRow).getByRole("alert")).toHaveTextContent(
      "Ships a broken relation type.",
    );
    // Informational only: the extension stays enabled and can be toggled.
    expect(within(communityRow).getByRole("checkbox")).toBeChecked();
    expect(within(communityRow).getByRole("checkbox")).toBeEnabled();

    const publisherRow = screen.getByText("local-bob--sync", { exact: false }).closest("tr")!;
    expect(within(publisherRow).getByText("Third-party · bob")).toBeInTheDocument();
    expect(within(publisherRow).queryByRole("alert")).not.toBeInTheDocument();
    // Both are free: nothing to license, so no licence prompt.
    expect(screen.queryByText(/No license installed/)).not.toBeInTheDocument();
  });
});
