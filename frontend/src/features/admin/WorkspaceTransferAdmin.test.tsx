import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import WorkspaceTransferAdmin from "./WorkspaceTransferAdmin";

vi.mock("@/api/client", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
    upload: vi.fn(),
    getRaw: vi.fn(),
  },
}));
vi.mock("@/api/bootstrap", () => ({
  primeBootstrap: vi.fn().mockResolvedValue(undefined),
  resetBootstrap: vi.fn(),
}));
vi.mock("@/hooks/useMetamodel", () => ({
  invalidateCache: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/hooks/useCalculatedFields", () => ({
  invalidateCalculatedFields: vi.fn(),
}));
// The signed-in user, read only for the missing-extensions link. ``null``
// (the default) is a page rendered outside an AuthProvider.
let mockUser: { permissions: Record<string, boolean> } | null = null;
vi.mock("@/hooks/AuthContext", () => ({
  useOptionalAuthUser: () => mockUser,
}));

import { primeBootstrap, resetBootstrap } from "@/api/bootstrap";
import { api } from "@/api/client";
import { invalidateCalculatedFields } from "@/hooks/useCalculatedFields";
import { invalidateCache } from "@/hooks/useMetamodel";
import i18n from "@/i18n";

describe("WorkspaceTransferAdmin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = null;
    // jsdom lacks URL.createObjectURL — stub it for the download path.
    (URL as unknown as { createObjectURL: () => string }).createObjectURL = () => "blob:x";
    (URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => {};
  });

  it("says that sign-in, AI and e-mail settings are not part of a bundle", () => {
    // #1507: the text used to promise only that "secrets" stayed behind, while
    // the SSO client and endpoints travelled. It names the settings now.
    render(<WorkspaceTransferAdmin />);
    expect(
      screen.getByText(
        /Sign-in \(SSO\), AI provider and e-mail settings, and every password and key, are never part of a bundle: an import leaves them as they are on this instance\./,
      ),
    ).toBeInTheDocument();
  });

  it("downloads a bundle when Export is clicked", async () => {
    const blob = new Blob(["zip"], { type: "application/zip" });
    (api.getRaw as ReturnType<typeof vi.fn>).mockResolvedValue({
      blob: async () => blob,
      headers: { get: () => 'attachment; filename="workspace_export.zip"' },
    });

    render(<WorkspaceTransferAdmin />);
    await userEvent.click(screen.getByText("Export bundle"));

    await waitFor(() => {
      expect(api.getRaw).toHaveBeenCalledWith(
        expect.stringContaining("/admin/workspace/export"),
      );
    });
  });

  it("uploads a bundle and renders the dry-run preview", async () => {
    (api.upload as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "t1",
      filename: "ws.zip",
      status: "parsing",
    });
    (api.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "t1",
      filename: "ws.zip",
      status: "previewed",
      diff: {
        dry_run: true,
        sections: [
          { sheet: "Cards", created: 3, updated: 0, skipped: 1, conflict: 0, failed: 0, errors: [] },
        ],
        totals: { created: 3, updated: 0, skipped: 1, conflict: 0, failed: 0 },
      },
    });

    const { container } = render(<WorkspaceTransferAdmin />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["zip"], "ws.zip", { type: "application/zip" });
    await userEvent.upload(fileInput, file);

    // Polling resolves to a "previewed" transfer with a diff → Apply appears.
    await waitFor(
      () => expect(screen.getByText("Apply import")).toBeInTheDocument(),
      { timeout: 4000 },
    );
    expect(screen.getByText("Cards")).toBeInTheDocument();
  });

  it("explains skips and shows an advisory when the bundle's version differs", async () => {
    (api.upload as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "t2",
      filename: "ws.zip",
      status: "parsing",
    });
    (api.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "t2",
      filename: "ws.zip",
      status: "previewed",
      source_app_version: "0.0.1-other",
      diff: {
        dry_run: true,
        sections: [
          {
            sheet: "StakeholderRoles",
            created: 0,
            updated: 0,
            skipped: 30,
            conflict: 0,
            failed: 0,
            errors: [],
            skip_reasons: { identical: 30 },
          },
        ],
        totals: { created: 0, updated: 0, skipped: 30, conflict: 0, failed: 0 },
      },
    });

    const { container } = render(<WorkspaceTransferAdmin />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(fileInput, new File(["zip"], "ws.zip"));

    // Version advisory (source ≠ current build version).
    await waitFor(
      () =>
        expect(
          screen.getByText(/exported from Turbo EA 0\.0\.1-other/),
        ).toBeInTheDocument(),
      { timeout: 4000 },
    );

    // Skipped legend + expandable skip-reason breakdown.
    expect(
      screen.getAllByText(/already exists on this instance/).length,
    ).toBeGreaterThan(0);
    await userEvent.click(screen.getByLabelText("Toggle details"));
    expect(screen.getByText(/Already present — identical/)).toBeInTheDocument();
    expect(screen.getByText(/× 30/)).toBeInTheDocument();
  });

  async function previewWith(section: Record<string, unknown>) {
    (api.upload as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "t3",
      filename: "ws.zip",
      status: "parsing",
    });
    (api.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "t3",
      filename: "ws.zip",
      status: "previewed",
      diff: {
        dry_run: true,
        sections: [
          {
            sheet: "Diagrams",
            created: 2,
            updated: 0,
            skipped: 0,
            conflict: 0,
            failed: 0,
            errors: [],
            ...section,
          },
        ],
        totals: { created: 2, updated: 0, skipped: 0, conflict: 0, failed: 0 },
      },
    });
    const { container } = render(<WorkspaceTransferAdmin />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(fileInput, new File(["zip"], "ws.zip"));
    await waitFor(() => expect(screen.getByText("Diagrams")).toBeInTheDocument(), {
      timeout: 4000,
    });
  }

  it("breaks down what translating the ids inside a section did", async () => {
    await previewWith({
      references: { remapped: 12, relinked_by_name: 3, ambiguous: 1 },
      errors: ["diagram card 'CRM' (Application) matches several cards"],
    });
    await userEvent.click(screen.getByLabelText("Toggle details"));
    expect(screen.getByText("References")).toBeInTheDocument();
    expect(
      screen.getByText("Ids translated to this instance's cards, relations and tags × 12"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Diagram cards relinked by card type and name (older bundle) × 3"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Diagram card matching several cards — left unchanged × 1"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("diagram card 'CRM' (Application) matches several cards"),
    ).toBeInTheDocument();
  });

  it("offers details for a section whose only news is its references", async () => {
    await previewWith({ references: { healed: 2 } });
    await userEvent.click(screen.getByLabelText("Toggle details"));
    expect(screen.getByText("Rows from an earlier import repaired × 2")).toBeInTheDocument();
    expect(screen.queryByText("Skip reasons")).not.toBeInTheDocument();
  });

  it("shows no details toggle when nothing was translated", async () => {
    await previewWith({ references: {} });
    expect(screen.queryByLabelText("Toggle details")).not.toBeInTheDocument();
    expect(screen.queryByText("References")).not.toBeInTheDocument();
  });

  it("says how many users the import will create deactivated (#1435)", async () => {
    await previewWith({ notes: { users_deactivated: 3 } });
    expect(
      screen.getByText(
        "3 users will be created deactivated, because passwords are not transferred. Activate them under Admin → Users once the import is applied.",
      ),
    ).toBeInTheDocument();
  });

  it("uses the singular for one deactivated user", async () => {
    await previewWith({ notes: { users_deactivated: 1 } });
    expect(screen.getByText(/^1 user will be created deactivated/)).toBeInTheDocument();
  });

  it("says how many users the applied import created deactivated", async () => {
    const result = {
      dry_run: false,
      sections: [
        {
          sheet: "Users",
          created: 2,
          updated: 0,
          skipped: 1,
          conflict: 0,
          failed: 0,
          errors: [],
          notes: { users_deactivated: 2 },
        },
        { sheet: "Cards", created: 5, updated: 0, skipped: 0, conflict: 0, failed: 0, errors: [] },
      ],
      totals: { created: 7, updated: 0, skipped: 1, conflict: 0, failed: 0 },
    };
    (api.upload as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "t4",
      filename: "ws.zip",
      status: "parsing",
    });
    (api.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "t4",
      filename: "ws.zip",
      status: "applied",
      result,
    });
    const { container } = render(<WorkspaceTransferAdmin />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(fileInput, new File(["zip"], "ws.zip"));
    await waitFor(
      () =>
        expect(
          screen.getByText(
            "2 users were created deactivated, because passwords are not transferred. Activate them under Admin → Users.",
          ),
        ).toBeInTheDocument(),
      { timeout: 4000 },
    );
    expect(screen.queryByText(/will be created deactivated/)).not.toBeInTheDocument();
  });

  it("uses the singular for one user the applied import created deactivated", async () => {
    (api.upload as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "t5",
      filename: "ws.zip",
      status: "parsing",
    });
    (api.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "t5",
      filename: "ws.zip",
      status: "applied",
      result: {
        dry_run: false,
        sections: [
          {
            sheet: "Users",
            created: 1,
            updated: 0,
            skipped: 0,
            conflict: 0,
            failed: 0,
            errors: [],
            notes: { users_deactivated: 1 },
          },
        ],
        totals: { created: 1, updated: 0, skipped: 0, conflict: 0, failed: 0 },
      },
    });
    const { container } = render(<WorkspaceTransferAdmin />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(fileInput, new File(["zip"], "ws.zip"));
    await waitFor(
      () =>
        expect(
          screen.getByText(
            "1 user was created deactivated, because passwords are not transferred. Activate it under Admin → Users.",
          ),
        ).toBeInTheDocument(),
      { timeout: 4000 },
    );
  });

  it("shows no deactivated-users notice when no user is created", async () => {
    await previewWith({ notes: { users_deactivated: 0 } });
    expect(screen.queryByText(/created deactivated/)).not.toBeInTheDocument();
  });

  it("re-primes the app caches once the apply completes", { timeout: 15000 }, async () => {
    (api.upload as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "t3",
      filename: "ws.zip",
      status: "parsing",
    });
    const report = {
      dry_run: false,
      sections: [],
      totals: { created: 1, updated: 0, skipped: 0, conflict: 0, failed: 0 },
    };
    (api.get as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ id: "t3", filename: "ws.zip", status: "previewed", diff: report })
      .mockResolvedValue({ id: "t3", filename: "ws.zip", status: "applied", result: report });
    (api.post as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "t3",
      filename: "ws.zip",
      status: "applying",
    });

    const { container } = render(<WorkspaceTransferAdmin />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(fileInput, new File(["zip"], "ws.zip"));
    await waitFor(() => expect(screen.getByText("Apply import")).toBeInTheDocument(), {
      timeout: 4000,
    });

    await userEvent.click(screen.getByText("Apply import"));
    await waitFor(
      () => expect(screen.getByText("Import applied successfully.")).toBeInTheDocument(),
      { timeout: 6000 },
    );

    expect(resetBootstrap).toHaveBeenCalledTimes(1);
    expect(primeBootstrap).toHaveBeenCalledTimes(1);
    expect(invalidateCache).toHaveBeenCalledTimes(1);
    expect(invalidateCalculatedFields).toHaveBeenCalledTimes(1);
  });

  describe("extensions the workspace uses that are not installed here (#1515)", () => {
    function reportWith(missing: string[] | undefined, dryRun = true) {
      return {
        dry_run: dryRun,
        sections: [
          { sheet: "Cards", created: 1, updated: 0, skipped: 0, conflict: 0, failed: 0, errors: [] },
        ],
        ...(missing === undefined ? {} : { missing_extensions: missing }),
        totals: { created: 1, updated: 0, skipped: 0, conflict: 0, failed: 0 },
      };
    }

    async function importWith(status: "previewed" | "applied", report: unknown) {
      (api.upload as ReturnType<typeof vi.fn>).mockResolvedValue({
        id: "tx",
        filename: "ws.zip",
        status: "parsing",
      });
      (api.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        id: "tx",
        filename: "ws.zip",
        status,
        ...(status === "previewed" ? { diff: report } : { result: report }),
      });
      const { container } = render(
        <MemoryRouter initialEntries={["/admin/settings"]}>
          <Routes>
            <Route path="/admin/settings" element={<WorkspaceTransferAdmin />} />
            <Route path="/admin/extensions" element={<p>Extensions page</p>} />
          </Routes>
        </MemoryRouter>,
      );
      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
      await userEvent.upload(fileInput, new File(["zip"], "ws.zip"));
      await waitFor(() => expect(screen.getByText("Cards")).toBeInTheDocument(), {
        timeout: 4000,
      });
    }

    it("names every missing extension in the preview and links to Extensions", async () => {
      mockUser = { permissions: { "admin.manage_extensions": true } };
      await importWith("previewed", reportWith(["dora", "esg-pack"]));

      const alert = screen
        .getAllByRole("alert")
        .find((a) => a.textContent?.includes("not installed on this instance"));
      expect(alert).toBeDefined();
      if (!alert) return;
      expect(alert).toHaveTextContent(
        "Extensions used by this workspace but not installed on this instance: dora, esg-pack. Their fields and values are imported, but their pages and automatic behaviour are unavailable until they are installed under Admin → Extensions.",
      );
      const link = within(alert).getByRole("link", { name: "Open Extensions" });
      expect(link).toHaveAttribute("href", "/admin/extensions");
      await userEvent.click(link);
      expect(await screen.findByText("Extensions page")).toBeInTheDocument();
    });

    it("names a single missing extension in the applied result too", async () => {
      mockUser = { permissions: { "*": true } };
      await importWith("applied", reportWith(["esg-pack"], false));

      expect(
        screen.getByText(
          "Extensions used by this workspace but not installed on this instance: esg-pack. Their fields and values are imported, but their pages and automatic behaviour are unavailable until they are installed under Admin → Extensions.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Open Extensions" })).toHaveAttribute(
        "href",
        "/admin/extensions",
      );
    });

    it("leaves the link out for someone who may not manage extensions", async () => {
      mockUser = { permissions: { "admin.import_workspace": true } };
      await importWith("previewed", reportWith(["esg-pack"]));

      expect(screen.getByText(/not installed on this instance: esg-pack\./)).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Open Extensions" })).not.toBeInTheDocument();
    });

    it("leaves the link out when no user is known", async () => {
      await importWith("previewed", reportWith(["esg-pack"]));

      expect(screen.getByText(/not installed on this instance: esg-pack\./)).toBeInTheDocument();
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
    });

    it("sits apart from the report below it", async () => {
      await importWith("previewed", reportWith(["esg-pack"]));

      const alert = screen.getByText(/not installed on this instance: esg-pack\./).closest(
        '[role="alert"]',
      );
      expect(alert).toHaveStyle({ marginBottom: "16px" });
    });

    it("reads both texts from their translation keys, so another language gets its own words", async () => {
      mockUser = { permissions: { "*": true } };
      await act(async () => {
        await i18n.changeLanguage("de");
      });
      try {
        await importWith("previewed", reportWith(["dora", "esg-pack"]));

        expect(
          screen.getByText(
            "Von diesem Arbeitsbereich genutzte Erweiterungen, die auf dieser Instanz nicht installiert sind: dora, esg-pack. Ihre Felder und Werte werden importiert, ihre Seiten und automatischen Verhaltensweisen stehen jedoch erst zur Verfügung, wenn sie unter Admin → Erweiterungen installiert sind.",
          ),
        ).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Erweiterungen öffnen" })).toHaveAttribute(
          "href",
          "/admin/extensions",
        );
      } finally {
        await act(async () => {
          await i18n.changeLanguage("en");
        });
      }
    });

    it("falls back to its inline English when no bundle has text for the keys", async () => {
      mockUser = { permissions: { "*": true } };
      const keys = [
        "workspaceTransfer.report.missingExtensions",
        "workspaceTransfer.report.missingExtensionsLink",
      ];
      const bundled = keys.map((k) => i18n.getResource("en", "admin", k) as string);
      // An empty string counts as missing (returnEmptyString: false).
      keys.forEach((k) => i18n.addResource("en", "admin", k, ""));
      try {
        await importWith("previewed", reportWith(["esg-pack"]));

        expect(
          screen.getByText(
            "Extensions used by this workspace but not installed on this instance: esg-pack. Their fields and values are imported, but their pages and automatic behaviour are unavailable until they are installed under Admin → Extensions.",
          ),
        ).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Open Extensions" })).toBeInTheDocument();
      } finally {
        keys.forEach((k, i) => i18n.addResource("en", "admin", k, bundled[i]));
      }
    });

    it.each([
      ["an empty list", []],
      ["a result from before the field existed", undefined],
    ])("says nothing for %s", async (_label, missing) => {
      mockUser = { permissions: { "*": true } };
      await importWith("previewed", reportWith(missing));

      expect(screen.queryByText(/not installed on this instance/)).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Open Extensions" })).not.toBeInTheDocument();
    });
  });
});
