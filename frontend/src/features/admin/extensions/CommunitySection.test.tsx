import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "@/i18n";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), post: vi.fn() },
  isAbortError: () => false,
  ApiError: class ApiError extends Error {},
}));

import { api } from "@/api/client";
import { AuthProvider } from "@/hooks/AuthContext";
import { codeItem, communityCatalog, communityItem } from "@/test/fixtures/community";
import CommunitySection, { COMMUNITY_CATALOG_PATH } from "./CommunitySection";
import type { CommunityCatalog } from "./types";

const mockGet = api.get as ReturnType<typeof vi.fn>;
const mockPost = api.post as ReturnType<typeof vi.fn>;

function serve(catalog: CommunityCatalog | Error) {
  mockGet.mockImplementation(async (path: string) => {
    if (path === COMMUNITY_CATALOG_PATH) {
      if (catalog instanceof Error) throw catalog;
      return catalog;
    }
    if (path === "/settings/date-format") return { date_format: "YYYY-MM-DD" };
    throw new Error(`unexpected GET ${path}`);
  });
}

function renderSection(props: Partial<Parameters<typeof CommunitySection>[0]> = {}) {
  const onInstall = vi.fn();
  render(
    <CommunitySection onInstall={onInstall} busyKey={null} isWorking={false} {...props} />,
  );
  return { onInstall };
}

beforeEach(() => {
  mockGet.mockReset();
  mockPost.mockReset();
});

afterEach(async () => {
  if (i18n.language !== "en") {
    await act(async () => {
      await i18n.changeLanguage("en");
    });
  }
});

describe("CommunitySection", () => {
  it("renders nothing when the community library is turned off", async () => {
    serve(communityCatalog({ enabled: false, items: [] }));
    const { container } = render(
      <CommunitySection onInstall={vi.fn()} busyKey={null} isWorking={false} />,
    );
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith(COMMUNITY_CATALOG_PATH, expect.anything()));
    // Give the resolved payload a chance to render before asserting absence.
    await new Promise((r) => setTimeout(r, 0));
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when the catalogue call fails", async () => {
    serve(new Error("404"));
    const { container } = render(
      <CommunitySection onInstall={vi.fn()} busyKey={null} isWorking={false} />,
    );
    await waitFor(() => expect(mockGet).toHaveBeenCalledWith(COMMUNITY_CATALOG_PATH, expect.anything()));
    await new Promise((r) => setTimeout(r, 0));
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the standing risk notice above the tiles, with no way to dismiss it", async () => {
    serve(communityCatalog());
    renderSection();
    expect(await screen.findByRole("heading", { name: "Community" })).toBeInTheDocument();
    const notice = screen.getByRole("alert");
    expect(notice).toHaveTextContent(
      "These extensions are shared by other Turbo EA users. They are not built or reviewed by Turbo EA: install them at your own risk.",
    );
    expect(within(notice).queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows a data tile's name, publisher, version and tier, and never a price or Free label", async () => {
    serve(communityCatalog());
    renderSection();
    expect(await screen.findByText("ISO 27001 controls")).toBeInTheDocument();
    expect(screen.getByText("by alice · 1.2.0")).toBeInTheDocument();
    expect(screen.getByText("Controls as cards.")).toBeInTheDocument();
    expect(screen.getByText("Adds data only")).toBeInTheDocument();
    expect(screen.queryByText("Full extension")).not.toBeInTheDocument();
    expect(screen.queryByText("Free")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Install$/ })).toBeEnabled();
    // No remote image: the avatar is the name's initials.
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText("I2")).toBeInTheDocument();
  });

  it("shows the installed and update-available states", async () => {
    serve(
      communityCatalog({
        items: [
          communityItem({ installed_version: "1.2.0" }),
          communityItem({
            key: "community-alice--other",
            name: "Other pack",
            installed_version: "1.0.0",
            update_available: true,
          }),
        ],
      }),
    );
    renderSection();
    expect(await screen.findByText("Installed 1.2.0")).toBeInTheDocument();
    expect(screen.getByText("Installed 1.0.0 · update available")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Update to 1\.2\.0$/ })).toBeInTheDocument();
    // The up-to-date entry has no action at all.
    expect(screen.queryByRole("button", { name: /Install$/ })).not.toBeInTheDocument();
  });

  it("disables the install of an entry that needs a newer Turbo EA", async () => {
    serve(communityCatalog({ items: [communityItem({ compatible: false, core_min: "9.0.0" })] }));
    renderSection();
    expect(
      await screen.findByRole("button", { name: "Needs a newer Turbo EA" }),
    ).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Install$/ })).not.toBeInTheDocument();
  });

  describe("code entries by publisher trust", () => {
    it("offers Trust publisher… for an untrusted publisher, never Install", async () => {
      serve(communityCatalog({ items: [codeItem({ publisher_trust: "untrusted" })] }));
      renderSection();
      expect(await screen.findByRole("button", { name: /Trust publisher…$/ })).toBeEnabled();
      expect(screen.getByText("Full extension")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Install$/ })).not.toBeInTheDocument();
    });

    it("refuses a publisher whose key does not match the trusted one", async () => {
      serve(communityCatalog({ items: [codeItem({ publisher_trust: "key_mismatch" })] }));
      renderSection();
      expect(await screen.findByRole("button", { name: /Key does not match$/ })).toBeDisabled();
      expect(screen.queryByRole("button", { name: /Install$/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Trust publisher…$/ })).not.toBeInTheDocument();
    });

    it("offers Install for a trusted publisher", async () => {
      serve(communityCatalog({ items: [codeItem({ publisher_trust: "trusted" })] }));
      renderSection();
      expect(await screen.findByRole("button", { name: /Install$/ })).toBeEnabled();
      expect(screen.queryByRole("button", { name: /Trust publisher…$/ })).not.toBeInTheDocument();
    });
  });

  it("explains trusting a publisher and copies the exact entry to add", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    // Trusting on the page is switched off: today's server entry, for everyone.
    serve(communityCatalog({ in_app_trust: false, items: [codeItem()] }));
    const { onInstall } = renderSection();
    await user.click(await screen.findByRole("button", { name: /Trust publisher…$/ }));

    const dialog = await screen.findByRole("dialog", { name: "Trust bob?" });
    expect(dialog).toHaveTextContent(
      "Trusting the key means every extension bob signs, and every later version of it, can be installed here and runs with the access shown in its install preview",
    );
    expect(dialog).toHaveTextContent("EXTENSION_LOCAL_PUBLIC_KEYS");
    expect(dialog).toHaveTextContent("Whoever operates this Turbo EA deployment adds the entry and restarts the backend");
    expect(within(dialog).getByTestId("trust-fingerprint")).toHaveTextContent(
      "ab12 cd34 ef56 7890",
    );
    expect(within(dialog).getByTestId("trust-line")).toHaveTextContent(
      "bob=QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVowMTIzNDU=",
    );

    await user.click(within(dialog).getByRole("button", { name: /Copy$/ }));
    expect(writeText).toHaveBeenCalledWith("bob=QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVowMTIzNDU=");
    expect(await within(dialog).findByRole("button", { name: /Copied$/ })).toBeInTheDocument();
    expect(onInstall).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  describe("trusting a publisher on the page", () => {
    const TRUST = "admin.trust_extension_publishers";

    function renderAs(
      permissions: Record<string, boolean>,
      props: Partial<Parameters<typeof CommunitySection>[0]> = {},
    ) {
      const onInstall = vi.fn();
      const onPublisherTrusted = vi.fn();
      const user = {
        id: "u1",
        email: "ada@example.test",
        display_name: "Ada",
        role: "custom",
        is_active: true,
        permissions,
      };
      render(
        <AuthProvider user={user} refreshUser={async () => {}}>
          <CommunitySection
            onInstall={onInstall}
            onPublisherTrusted={onPublisherTrusted}
            busyKey={null}
            isWorking={false}
            {...props}
          />
        </AuthProvider>,
      );
      return { onInstall, onPublisherTrusted };
    }

    const catalogReads = () =>
      mockGet.mock.calls.filter(([path]) => path === COMMUNITY_CATALOG_PATH).length;

    async function openTrust(user: ReturnType<typeof userEvent.setup>) {
      await user.click(await screen.findByRole("button", { name: /Trust publisher…$/ }));
      return screen.findByRole("dialog", { name: "Trust bob?" });
    }

    it("trusts, then installs without a second confirmation, and reads the list again", async () => {
      const user = userEvent.setup();
      serve(communityCatalog({ items: [codeItem()] }));
      const { onInstall, onPublisherTrusted } = renderAs({ [TRUST]: true });
      const dialog = await openTrust(user);
      let answer!: (value: unknown) => void;
      mockPost.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      await user.click(within(dialog).getByRole("button", { name: /Trust and install$/ }));
      expect(mockPost).toHaveBeenCalledWith("/admin/extensions/community/publishers", {
        key: "local-bob--sync",
        fingerprint: "ab12 cd34 ef56 7890",
      });
      expect(onInstall).not.toHaveBeenCalled();
      expect(onPublisherTrusted).not.toHaveBeenCalled();

      serve(communityCatalog({ items: [codeItem({ publisher_trust: "trusted" })] }));
      await act(async () => answer({}));
      expect(onInstall).toHaveBeenCalledTimes(1);
      expect(onInstall).toHaveBeenCalledWith("local-bob--sync");
      expect(onPublisherTrusted).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(await screen.findByRole("button", { name: /Install$/ })).toBeEnabled();
    });

    it("closes the details it was opened from as well", async () => {
      const user = userEvent.setup();
      serve(communityCatalog({ items: [codeItem()] }));
      const { onInstall } = renderAs({ "*": true });
      mockPost.mockResolvedValue({});
      await user.click(await screen.findByRole("button", { name: "Open details for Bob's sync" }));
      const details = await screen.findByRole("dialog", { name: "Bob's sync" });
      await user.click(within(details).getByRole("button", { name: /Trust publisher…$/ }));
      const dialog = await screen.findByRole("dialog", { name: "Trust bob?" });
      await user.click(within(dialog).getByRole("button", { name: /Trust and install$/ }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(onInstall).toHaveBeenCalledWith("local-bob--sync");
    });

    it("trusts without installing an entry that needs a newer Turbo EA", async () => {
      const user = userEvent.setup();
      serve(communityCatalog({ items: [codeItem({ compatible: false })] }));
      const { onInstall, onPublisherTrusted } = renderAs({ [TRUST]: true });
      mockPost.mockResolvedValue({});
      const dialog = await openTrust(user);
      await user.click(within(dialog).getByRole("button", { name: /Trust publisher$/ }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(onPublisherTrusted).toHaveBeenCalledTimes(1);
      expect(onInstall).not.toHaveBeenCalled();
    });

    it("trusts again without installing an extension already at the listed version", async () => {
      const user = userEvent.setup();
      serve(communityCatalog({ items: [codeItem({ installed_version: "1.2.0" })] }));
      const { onInstall, onPublisherTrusted } = renderAs({ [TRUST]: true });
      mockPost.mockResolvedValue({});
      const dialog = await openTrust(user);
      serve(
        communityCatalog({
          items: [codeItem({ installed_version: "1.2.0", publisher_trust: "trusted" })],
        }),
      );
      await user.click(within(dialog).getByRole("button", { name: /Trust publisher$/ }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(mockPost).toHaveBeenCalledTimes(1);
      expect(mockPost).toHaveBeenCalledWith("/admin/extensions/community/publishers", {
        key: "local-bob--sync",
        fingerprint: "ab12 cd34 ef56 7890",
      });
      expect(onPublisherTrusted).toHaveBeenCalledTimes(1);
      expect(onInstall).not.toHaveBeenCalled();
      // Trusted and up to date: the tile has nothing left to offer.
      await waitFor(() =>
        expect(screen.queryByRole("button", { name: /Trust publisher…$/ })).not.toBeInTheDocument(),
      );
      expect(screen.getByText("Installed 1.2.0")).toBeInTheDocument();
    });

    it("trusts, then installs the update of an installed extension", async () => {
      const user = userEvent.setup();
      serve(
        communityCatalog({
          items: [codeItem({ installed_version: "1.0.0", update_available: true })],
        }),
      );
      const { onInstall } = renderAs({ [TRUST]: true });
      mockPost.mockResolvedValue({});
      const dialog = await openTrust(user);
      await user.click(within(dialog).getByRole("button", { name: /Trust and install$/ }));
      await waitFor(() => expect(onInstall).toHaveBeenCalledWith("local-bob--sync"));
      expect(mockPost).toHaveBeenCalledTimes(1);
    });

    it("installs nothing after a refusal, and shows what the library lists on closing", async () => {
      const user = userEvent.setup();
      serve(communityCatalog({ items: [codeItem()] }));
      const { onInstall, onPublisherTrusted } = renderAs({ [TRUST]: true });
      mockPost.mockRejectedValue(new Error("refused"));
      const dialog = await openTrust(user);
      await user.click(within(dialog).getByRole("button", { name: /Trust and install$/ }));
      expect(await within(dialog).findByText("refused")).toBeInTheDocument();
      expect(onInstall).not.toHaveBeenCalled();
      expect(onPublisherTrusted).not.toHaveBeenCalled();

      serve(
        communityCatalog({ items: [codeItem({ publisher_key_fingerprint: "9999 0000" })] }),
      );
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      await waitFor(() => expect(catalogReads()).toBe(2));
      const again = await openTrust(user);
      expect(await within(again).findByText("9999 0000")).toBeInTheDocument();
    });

    it("reads the list again after every refusal, not only the first", async () => {
      const user = userEvent.setup();
      serve(communityCatalog({ items: [codeItem()] }));
      renderAs({ [TRUST]: true });
      mockPost.mockRejectedValue(new Error("refused"));
      for (const listedNext of ["1111 0000", "2222 0000"]) {
        const dialog = await openTrust(user);
        await user.click(within(dialog).getByRole("button", { name: /Trust and install$/ }));
        expect(await within(dialog).findByText("refused")).toBeInTheDocument();
        serve(
          communityCatalog({ items: [codeItem({ publisher_key_fingerprint: listedNext })] }),
        );
        await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
        const again = await openTrust(user);
        expect(await within(again).findByText(listedNext)).toBeInTheDocument();
        await user.click(within(again).getByRole("button", { name: "Cancel" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      }
    });

    it("reads the list again after every publisher trusted, not only the first", async () => {
      const user = userEvent.setup();
      const trusted = new Set<string>();
      const entry = (publisher: string) =>
        codeItem({
          key: `local-${publisher}--sync`,
          publisher,
          name: `${publisher} sync`,
          compatible: false,
          publisher_trust: trusted.has(publisher) ? "trusted" : "untrusted",
        });
      const serveBoth = () =>
        serve(communityCatalog({ items: [entry("bob"), entry("carol")] }));
      serveBoth();
      renderAs({ [TRUST]: true });
      mockPost.mockResolvedValue({});
      const offers = () => screen.queryAllByRole("button", { name: /Trust publisher…$/ });
      await waitFor(() => expect(offers()).toHaveLength(2));

      for (const [publisher, left] of [["bob", 1], ["carol", 0]] as const) {
        await user.click(offers()[0]);
        const dialog = await screen.findByRole("dialog", { name: `Trust ${publisher}?` });
        trusted.add(publisher);
        serveBoth();
        await user.click(within(dialog).getByRole("button", { name: /Trust publisher$/ }));
        await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
        await waitFor(() => expect(offers()).toHaveLength(left));
      }
    });

    it("installs after trusting on a page that does not ask to be told", async () => {
      const user = userEvent.setup();
      serve(communityCatalog({ items: [codeItem()] }));
      const { onInstall } = renderAs({ [TRUST]: true }, { onPublisherTrusted: undefined });
      mockPost.mockResolvedValue({});
      const dialog = await openTrust(user);
      await user.click(within(dialog).getByRole("button", { name: /Trust and install$/ }));
      await waitFor(() => expect(onInstall).toHaveBeenCalledWith("local-bob--sync"));
    });

    it("does not read the list again when the dialog is only cancelled", async () => {
      const user = userEvent.setup();
      serve(communityCatalog({ items: [codeItem()] }));
      renderAs({ [TRUST]: true });
      const dialog = await openTrust(user);
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(catalogReads()).toBe(1);
    });

    it.each([
      ["while the page is working", { isWorking: true }],
      ["while another entry installs", { busyKey: "other" }],
    ])("cannot trust and install %s", async (_, props) => {
      const user = userEvent.setup();
      serve(communityCatalog({ items: [codeItem()] }));
      renderAs({ [TRUST]: true }, props);
      const dialog = await openTrust(user);
      expect(within(dialog).getByRole("button", { name: /Trust and install$/ })).toBeDisabled();
    });

    it("sends a role that only manages extensions to an administrator", async () => {
      const user = userEvent.setup();
      serve(communityCatalog({ items: [codeItem()] }));
      renderAs({ "admin.manage_extensions": true });
      const dialog = await openTrust(user);
      expect(within(dialog).getByRole("alert")).toHaveTextContent(
        "Your role cannot trust a publisher.",
      );
      expect(within(dialog).queryByRole("button", { name: /Trust/ })).not.toBeInTheDocument();
    });
  });

  it("starts the install only once the risk is ticked", async () => {
    // Clicking the disabled button is part of the test, so skip the
    // pointer-events check that would refuse the click outright.
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    serve(communityCatalog());
    const { onInstall } = renderSection();
    await user.click(await screen.findByRole("button", { name: /Install$/ }));

    const dialog = await screen.findByRole("dialog", { name: "Install ISO 27001 controls?" });
    expect(dialog).toHaveTextContent(
      "It adds to your metamodel and inventory and never changes what is already there.",
    );
    expect(dialog).toHaveTextContent("was not built or reviewed by Turbo EA");
    const go = within(dialog).getByRole("button", { name: /Continue to preview$/ });
    expect(go).toBeDisabled();
    await user.click(go);
    expect(onInstall).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("checkbox"));
    expect(go).toBeEnabled();
    await user.click(go);
    expect(onInstall).toHaveBeenCalledTimes(1);
    expect(onInstall).toHaveBeenCalledWith("community-alice--iso27001-controls");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("cancelling the risk confirmation installs nothing, and the tick resets", async () => {
    const user = userEvent.setup();
    serve(communityCatalog());
    const { onInstall } = renderSection();
    await user.click(await screen.findByRole("button", { name: /Install$/ }));
    let dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("checkbox"));
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(onInstall).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /Install$/ }));
    dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("checkbox")).not.toBeChecked();
  });

  it("words the risk for a full extension as an extension's access", async () => {
    const user = userEvent.setup();
    serve(communityCatalog({ items: [codeItem({ publisher_trust: "trusted" })] }));
    renderSection();
    await user.click(await screen.findByRole("button", { name: /Install$/ }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(
      "It is a full extension: it has the same access as any extension you build yourself, as shown in the install preview.",
    );
    expect(dialog).not.toHaveTextContent("never changes what is already there");
  });

  it("disables Install while another install runs, and marks the one in flight", async () => {
    serve(communityCatalog());
    const { rerender } = render(
      <CommunitySection onInstall={vi.fn()} busyKey={null} isWorking />,
    );
    expect(await screen.findByRole("button", { name: /Install$/ })).toBeDisabled();
    rerender(
      <CommunitySection
        onInstall={vi.fn()}
        busyKey="community-alice--iso27001-controls"
        isWorking
      />,
    );
    expect(await screen.findByRole("button", { name: /Installing…$/ })).toBeDisabled();
  });

  it("says quietly that the library is unreachable when there is nothing to show", async () => {
    serve(communityCatalog({ status: "unreachable", items: [] }));
    renderSection();
    expect(
      await screen.findByText("The community library could not be reached right now."),
    ).toBeInTheDocument();
    expect(screen.queryByText("No community extensions have been shared yet.")).not.toBeInTheDocument();
  });

  it("notes a stale list, with when it was last updated", async () => {
    serve(communityCatalog({ status: "unreachable", stale: true }));
    renderSection();
    expect(
      await screen.findByText(/^This list may be out of date: the community library could not be reached\. Last updated /),
    ).toBeInTheDocument();
    expect(screen.getByText("ISO 27001 controls")).toBeInTheDocument();
  });

  it("notes a stale list without a date when none is known", async () => {
    serve(communityCatalog({ stale: true, fetched_at: null }));
    renderSection();
    expect(
      await screen.findByText(
        "This list may be out of date: the community library could not be reached.",
      ),
    ).toBeInTheDocument();
  });

  it("does not call a fresh list stale", async () => {
    serve(communityCatalog());
    renderSection();
    await screen.findByText("ISO 27001 controls");
    expect(screen.queryByText(/may be out of date/)).not.toBeInTheDocument();
  });

  it("shows an empty state with a link to share your own", async () => {
    serve(communityCatalog({ items: [] }));
    renderSection();
    expect(
      await screen.findByText(/No community extensions have been shared yet\./),
    ).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Share your own" });
    expect(link).toHaveAttribute(
      "href",
      "https://github.com/vincentmakes/turbo-ea-community-extensions",
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("leaves out the share link when the library has no repository", async () => {
    serve(communityCatalog({ items: [], repo_url: null }));
    renderSection();
    await screen.findByText(/No community extensions have been shared yet\./);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("refetches when the page reports an install landed", async () => {
    serve(communityCatalog());
    const { rerender } = render(
      <CommunitySection onInstall={vi.fn()} busyKey={null} isWorking={false} refreshKey={0} />,
    );
    await screen.findByText("ISO 27001 controls");
    serve(communityCatalog({ items: [communityItem({ installed_version: "1.2.0" })] }));
    rerender(
      <CommunitySection onInstall={vi.fn()} busyKey={null} isWorking={false} refreshKey={1} />,
    );
    expect(await screen.findByText("Installed 1.2.0")).toBeInTheDocument();
  });

  it("opens the details from a tile and installs from there behind the same tick", async () => {
    const user = userEvent.setup();
    serve(communityCatalog());
    const { onInstall } = renderSection();
    await user.click(
      await screen.findByRole("button", { name: "Open details for ISO 27001 controls" }),
    );
    const details = await screen.findByRole("dialog", { name: "ISO 27001 controls" });
    expect(details).toHaveTextContent("All Annex A controls.");
    await user.click(within(details).getByRole("button", { name: /Install$/ }));
    const confirm = await screen.findByRole("dialog", { name: "Install ISO 27001 controls?" });
    await user.click(within(confirm).getByRole("checkbox"));
    await user.click(within(confirm).getByRole("button", { name: /Continue to preview$/ }));
    expect(onInstall).toHaveBeenCalledWith("community-alice--iso27001-controls");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("says the library is unreachable only when there is nothing else to show", async () => {
    serve(communityCatalog());
    const { unmount } = render(
      <CommunitySection onInstall={vi.fn()} busyKey={null} isWorking={false} />,
    );
    await screen.findByText("ISO 27001 controls");
    expect(screen.queryByText(/could not be reached right now/)).not.toBeInTheDocument();
    unmount();

    serve(communityCatalog({ items: [] }));
    renderSection();
    await screen.findByText(/No community extensions have been shared yet\./);
    expect(screen.queryByText(/could not be reached right now/)).not.toBeInTheDocument();
  });

  it("notes staleness only above tiles, never beside the unreachable hint", async () => {
    serve(communityCatalog({ status: "unreachable", stale: true, items: [] }));
    renderSection();
    await screen.findByText("The community library could not be reached right now.");
    expect(screen.queryByText(/may be out of date/)).not.toBeInTheDocument();
  });

  it("names the date a stale list was last updated", async () => {
    serve(communityCatalog({ stale: true, fetched_at: "2026-12-14T10:00:00Z" }));
    renderSection();
    expect(await screen.findByText(/may be out of date/)).toHaveTextContent(
      /Last updated 2026-12-14[^.]*\.$/,
    );
  });

  it("separates the empty-state sentence from the share link", async () => {
    serve(communityCatalog({ items: [] }));
    renderSection();
    const link = await screen.findByRole("link", { name: "Share your own" });
    expect(link.parentElement?.textContent).toBe(
      "No community extensions have been shared yet. Share your own",
    );
  });

  it("closes the details from Close", async () => {
    const user = userEvent.setup();
    serve(communityCatalog());
    renderSection();
    await user.click(
      await screen.findByRole("button", { name: "Open details for ISO 27001 controls" }),
    );
    const details = await screen.findByRole("dialog", { name: "ISO 27001 controls" });
    await user.click(within(details).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  describe("in the viewer's language", () => {
    const es = i18n.getFixedT("es", "admin");
    const en = i18n.getFixedT("en", "admin");
    const translated = (key: string, opts?: Record<string, string>) => {
      const text = es(key, opts);
      expect(text).not.toBe(en(key, opts));
      return text;
    };
    const inSpanish = async () => {
      await act(async () => {
        await i18n.changeLanguage("es");
      });
    };

    it("titles the section and words the notice", async () => {
      const title = translated("extensions.community.title");
      const notice = translated("extensions.community.notice");
      await inSpanish();
      serve(communityCatalog());
      renderSection();
      expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent(notice);
    });

    it("words the unreachable, empty and stale states", async () => {
      const unavailable = translated("extensions.community.unavailable");
      const empty = translated("extensions.community.empty");
      const share = translated("extensions.community.shareYourOwn");
      const stale = translated("extensions.community.stale");
      await inSpanish();

      serve(communityCatalog({ status: "unreachable", items: [] }));
      let view = renderSectionAgain();
      expect(await screen.findByText(unavailable)).toBeInTheDocument();
      view.unmount();

      serve(communityCatalog({ items: [] }));
      view = renderSectionAgain();
      expect(await screen.findByRole("link", { name: share })).toBeInTheDocument();
      expect(screen.getByText(new RegExp(`^${escapeRe(empty)}`))).toBeInTheDocument();
      view.unmount();

      serve(communityCatalog({ stale: true, fetched_at: null }));
      renderSectionAgain();
      expect(await screen.findByText(stale)).toBeInTheDocument();
    });

    it("words a stale list's date", async () => {
      serve(communityCatalog({ stale: true, fetched_at: "2026-12-14T10:00:00Z" }));
      const english = en("extensions.community.staleSince", { date: "@DATE@" });
      const spanish = translated("extensions.community.staleSince", { date: "@DATE@" });
      const [before] = spanish.split("@DATE@");
      expect(english.startsWith(before)).toBe(false);
      await inSpanish();
      renderSection();
      expect(
        await screen.findByText(new RegExp(`^${escapeRe(before)}2026-12-14`)),
      ).toBeInTheDocument();
    });
  });
});

function renderSectionAgain() {
  return render(<CommunitySection onInstall={vi.fn()} busyKey={null} isWorking={false} />);
}

function escapeRe(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
