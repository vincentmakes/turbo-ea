import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "@/i18n";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), delete: vi.fn() },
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

import { api, ApiError } from "@/api/client";
import { AuthProvider } from "@/hooks/AuthContext";
import TrustedPublishers from "./TrustedPublishers";
import type { TrustedPublisher } from "./types";

const PATH = "/admin/extensions/community/publishers";
const TRUST = "admin.trust_extension_publishers";
const mockGet = api.get as ReturnType<typeof vi.fn>;
const mockDelete = api.delete as ReturnType<typeof vi.fn>;

const BOB: TrustedPublisher = {
  publisher: "bob",
  fingerprint: "ab12 cd34 ef56 7890",
  source: "app",
  trusted_by: "Ada Admin",
  trusted_at: "2026-12-24T10:00:00+00:00",
  extensions: [
    { key: "local-bob--sync", name: "Bob's sync", version: "1.0.0" },
    { key: "local-bob--wide", name: "Bob's wide view", version: "2.1.0" },
  ],
};
const CAROL: TrustedPublisher = {
  publisher: "carol",
  fingerprint: "0000 1111 2222 3333",
  source: "server",
  trusted_by: null,
  trusted_at: null,
  extensions: [],
};

let served: TrustedPublisher[] | Error;

function list(items: TrustedPublisher[] | Error) {
  served = items;
}

const listReads = () => mockGet.mock.calls.filter(([path]) => path === PATH).length;

/** Refreshes the list the way the page does: `onChanged` moves `refreshKey`. */
function Harness({ onChanged }: { onChanged: () => void }) {
  const [rev, setRev] = useState(0);
  return (
    <TrustedPublishers
      refreshKey={rev}
      onChanged={() => {
        onChanged();
        setRev((n) => n + 1);
      }}
    />
  );
}

function renderList(permissions: Record<string, boolean> = { [TRUST]: true }) {
  const onChanged = vi.fn();
  const user = {
    id: "u1",
    email: "ada@example.test",
    display_name: "Ada",
    role: "custom",
    is_active: true,
    permissions,
  };
  const view = render(
    <AuthProvider user={user} refreshUser={async () => {}}>
      <Harness onChanged={onChanged} />
    </AuthProvider>,
  );
  return { ...view, onChanged };
}

const row = async (publisher: string) =>
  (await screen.findByText(publisher)).closest("li") as HTMLElement;

beforeEach(() => {
  mockGet.mockReset();
  mockDelete.mockReset();
  mockGet.mockImplementation(async (path: string) => {
    if (path === "/settings/date-format") return { date_format: "YYYY-MM-DD" };
    if (path !== PATH) throw new Error(`unexpected GET ${path}`);
    if (served instanceof Error) throw served;
    return { in_app_trust: true, items: served };
  });
});

afterEach(async () => {
  if (i18n.language !== "en") {
    await act(async () => {
      await i18n.changeLanguage("en");
    });
  }
});

describe("TrustedPublishers", () => {
  it.each([
    ["nobody is trusted", [] as TrustedPublisher[]],
    ["the list cannot be read", new Error("Forbidden")],
  ])("renders nothing when %s", async (_, items) => {
    list(items);
    const { container } = renderList();
    await waitFor(() => expect(listReads()).toBe(1));
    // Let the answer render before asserting that nothing did.
    await new Promise((r) => setTimeout(r, 20));
    expect(container).toBeEmptyDOMElement();
  });

  it("lists who trusted a publisher here, when, and what it installed", async () => {
    list([BOB, CAROL]);
    renderList();
    const bob = await row("bob");
    expect(
      screen.getByRole("region", { name: "Trusted publishers" }),
    ).toHaveTextContent("Full extensions signed by these publishers can be installed and run here.");
    expect(within(bob).getByText("Trusted by Ada Admin on 2026-12-24")).toBeInTheDocument();
    expect(within(bob).getByText("ab12 cd34 ef56 7890")).toHaveAttribute("dir", "ltr");
    expect(
      within(bob).getByText("Installed: Bob's sync 1.0.0, Bob's wide view 2.1.0"),
    ).toBeInTheDocument();
    expect(within(bob).queryByText("Set on the server")).not.toBeInTheDocument();
    expect(within(bob).getByRole("button", { name: "Remove bob" })).toHaveTextContent(/^Remove$/);
  });

  it("marks a publisher set on the server, which cannot be removed here", async () => {
    const user = userEvent.setup();
    list([BOB, CAROL]);
    renderList({ "*": true });
    const carol = await row("carol");
    expect(within(carol).getByText("0000 1111 2222 3333")).toBeInTheDocument();
    expect(within(carol).getByText("No installed extension uses this key.")).toBeInTheDocument();
    expect(within(carol).queryByText(/Trusted by/)).not.toBeInTheDocument();
    expect(within(carol).queryByRole("button", { name: /Remove/ })).not.toBeInTheDocument();
    await user.hover(within(carol).getByText("Set on the server"));
    expect(
      await screen.findByRole("tooltip", {
        name: "Listed in the backend setting EXTENSION_LOCAL_PUBLIC_KEYS. Whoever operates this deployment can change it.",
      }),
    ).toBeInTheDocument();
  });

  it("shows a dash when nobody is on record for a key trusted here", async () => {
    list([{ ...BOB, trusted_by: null }]);
    renderList();
    expect(await screen.findByText("Trusted by — on 2026-12-24")).toBeInTheDocument();
  });

  it("offers no Remove to a role without the permission", async () => {
    list([BOB]);
    renderList({ "admin.manage_extensions": true });
    expect(within(await row("bob")).queryByRole("button")).not.toBeInTheDocument();
  });

  it("says what removing does, removes, and reads the list again", async () => {
    const user = userEvent.setup();
    list([{ ...BOB, publisher: "bob/1" }, CAROL]);
    const { onChanged } = renderList();
    await user.click(await screen.findByRole("button", { name: "Remove bob/1" }));
    const dialog = await screen.findByRole("dialog", { name: "Stop trusting bob/1?" });
    expect(dialog).toHaveTextContent(
      "From now on, nothing new from bob/1 can be installed or updated here.",
    );
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Installed from this publisher: Bob's sync 1.0.0, Bob's wide view 2.1.0. They keep running until the backend restarts and are then not loaded; their data is kept. To stop them now, uninstall them.",
    );
    expect(mockDelete).not.toHaveBeenCalled();

    let answer!: () => void;
    mockDelete.mockReturnValue(new Promise<void>((resolve) => (answer = resolve)));
    const remove = within(dialog).getByRole("button", { name: /Remove$/ });
    expect(remove).toHaveTextContent(/^key_offRemove$/);
    await user.click(remove);
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledWith(`${PATH}/bob%2F1`);
    expect(await within(dialog).findByRole("progressbar")).toBeInTheDocument();
    expect(remove).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(dialog).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();

    list([CAROL]);
    answer();
    await waitFor(() => expect(screen.queryByText("bob/1")).not.toBeInTheDocument());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(screen.getByText("carol")).toBeInTheDocument();
  });

  it("names no extensions for a publisher that installed none", async () => {
    const user = userEvent.setup();
    list([{ ...BOB, extensions: [] }]);
    renderList();
    await user.click(await screen.findByRole("button", { name: "Remove bob" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockDelete).not.toHaveBeenCalled();
    expect(listReads()).toBe(1);
  });

  it.each([
    ["publisher_set_on_server", /^This publisher is set in EXTENSION_LOCAL_PUBLIC_KEYS on the server, .* only be changed there\.$/],
    ["publisher_not_trusted", /^This publisher is no longer trusted here/],
  ])("shows the refusal %s and reads the list again on closing", async (code, text) => {
    const user = userEvent.setup();
    list([{ ...BOB, extensions: [] }]);
    const { onChanged } = renderList();
    mockDelete.mockRejectedValueOnce(new ApiError("server words", 409, { code, message: "x" }));
    await user.click(await screen.findByRole("button", { name: "Remove bob" }));
    const dialog = await screen.findByRole("dialog");
    const remove = within(dialog).getByRole("button", { name: /Remove$/ });
    await user.click(remove);
    expect(await within(dialog).findByText(text)).toBeInTheDocument();
    expect(remove).toBeEnabled();
    expect(onChanged).not.toHaveBeenCalled();

    // Trying again clears the refusal while the request runs.
    let answer!: (reason: Error) => void;
    mockDelete.mockReturnValueOnce(new Promise((_, reject) => (answer = reject)));
    await user.click(remove);
    await waitFor(() => expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument());
    answer(new Error("network down"));
    expect(await within(dialog).findByText("network down")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(onChanged).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(listReads()).toBe(2));
  });

  it("ignores a click outside the dialog while the removal runs", async () => {
    const user = userEvent.setup();
    list([BOB]);
    const { onChanged } = renderList();
    let answer!: (reason: Error) => void;
    mockDelete.mockReturnValueOnce(new Promise((_, reject) => (answer = reject)));
    await user.click(await screen.findByRole("button", { name: "Remove bob" }));
    const dialog = await screen.findByRole("dialog");
    const outside = dialog.closest(".MuiDialog-container") as HTMLElement;
    await user.click(within(dialog).getByRole("button", { name: /Remove$/ }));
    expect(await within(dialog).findByRole("progressbar")).toBeInTheDocument();
    await user.click(outside);

    // Still there to show the answer; the same click closes it after that.
    await act(async () => answer(new Error("network down")));
    expect(await screen.findByText("network down")).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
    await user.click(outside);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("reads the dialog's Cancel from the viewer's language", async () => {
    const user = userEvent.setup();
    const es = i18n.getFixedT("es", "admin");
    const key = "extensions.uninstall.cancel";
    expect(es(key)).not.toBe(i18n.getFixedT("en", "admin")(key));
    await act(async () => {
      await i18n.changeLanguage("es");
    });
    list([BOB]);
    renderList();
    await user.click(await screen.findByRole("button", { name: /bob$/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: es(key) })).toBeEnabled();
  });
});
