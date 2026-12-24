import { CacheProvider } from "@emotion/react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "@/i18n";

vi.mock("@/api/client", () => ({
  api: { post: vi.fn() },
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
import { codeItem } from "@/test/fixtures/community";
import { rtlCache } from "@/theme/emotionCache";

import TrustPublisherDialog, { PUBLISHERS_PATH, TRUST_SETTING } from "./TrustPublisherDialog";

const mockPost = api.post as ReturnType<typeof vi.fn>;

const BOB_LINE = codeItem().trust_line as string;

beforeEach(() => {
  mockPost.mockReset();
});

afterEach(async () => {
  vi.restoreAllMocks();
  if (i18n.language !== "en") {
    await act(async () => {
      await i18n.changeLanguage("en");
    });
  }
});

function copyButton(dialog: HTMLElement) {
  return within(dialog).getByRole("button", { name: /Cop(y|ied)$/ });
}

describe("TrustPublisherDialog, trusting through the server setting", () => {
  it("is closed without an item", () => {
    render(<TrustPublisherDialog mode="server" item={null} onClose={vi.fn()} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("names the publisher, shows the key's fingerprint and the exact entry to add", () => {
    render(<TrustPublisherDialog mode="server" item={codeItem()} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog", { name: "Trust bob?" });
    expect(dialog).toHaveTextContent(
      "Bob's sync is a full extension: it can do everything a Turbo EA extension can",
    );
    expect(dialog).toHaveTextContent("It is signed by its author, bob,");
    expect(dialog).toHaveTextContent(`backend setting ${TRUST_SETTING} (separate`);
    expect(within(dialog).getByTestId("trust-fingerprint")).toHaveTextContent(
      /^ab12 cd34 ef56 7890$/,
    );
    expect(within(dialog).getByTestId("trust-line").textContent).toBe(BOB_LINE);
  });

  it("offers no way to trust here, only the server entry", () => {
    render(
      <TrustPublisherDialog
        mode="server"
        item={codeItem({ source_url: "https://example.test/bob" })}
        onClose={vi.fn()}
      />,
    );
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["content_copyCopy", "Close"]);
    expect(within(dialog).getAllByRole("alert")).toHaveLength(1);
    expect(within(dialog).getByRole("alert")).toHaveTextContent("This is a server setting");
    expect(within(dialog).queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows a dash for an unknown fingerprint and offers nothing to copy without an entry", () => {
    render(
      <TrustPublisherDialog
        mode="server"
        item={codeItem({ publisher_key_fingerprint: null, trust_line: null })}
        onClose={vi.fn()}
      />,
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByTestId("trust-fingerprint").textContent).toBe("—");
    expect(within(dialog).getByTestId("trust-line").textContent).toBe("");
    expect(copyButton(dialog)).toBeDisabled();
  });

  it("keeps the entry and the fingerprint left to right in a right-to-left locale", () => {
    render(
      <CacheProvider value={rtlCache}>
        <TrustPublisherDialog mode="server" item={codeItem()} onClose={vi.fn()} />
      </CacheProvider>,
    );
    expect(within(screen.getByTestId("trust-line")).getByText(BOB_LINE)).toBeInTheDocument();
    // The RTL cache turns a `direction: ltr` style into `rtl`, which would win
    // over the attribute.
    for (const text of [BOB_LINE, "ab12 cd34 ef56 7890"]) {
      const el = screen.getByText(text);
      expect(el).toHaveAttribute("dir", "ltr");
      expect(getComputedStyle(el).direction).not.toBe("rtl");
    }
  });

  it("copies the entry and swaps the copy icon for a tick", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    render(<TrustPublisherDialog mode="server" item={codeItem()} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    expect(copyButton(dialog)).toHaveTextContent(/^content_copyCopy$/);

    await user.click(copyButton(dialog));
    expect(writeText).toHaveBeenCalledWith(BOB_LINE);
    expect(
      await within(dialog).findByRole("button", { name: /Copied$/ }),
    ).toHaveTextContent(/^checkCopied$/);
  });

  it("does not claim a copy the clipboard refused, even after an earlier one", async () => {
    const user = userEvent.setup();
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockRejectedValueOnce(new Error("denied"));
    render(<TrustPublisherDialog mode="server" item={codeItem()} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog");

    // Refused first: the label never says Copied.
    await user.click(copyButton(dialog));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(copyButton(dialog)).toHaveTextContent(/^content_copyCopy$/);

    // Copied, then refused: back to Copy.
    await user.click(copyButton(dialog));
    expect(await within(dialog).findByRole("button", { name: /Copied$/ })).toBeInTheDocument();
    writeText.mockRejectedValueOnce(new Error("denied"));
    await user.click(copyButton(dialog));
    expect(await within(dialog).findByRole("button", { name: /Copy$/ })).toHaveTextContent(
      /^content_copyCopy$/,
    );
  });

  it("starts from Copy again for another publisher", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText");
    const { rerender } = render(<TrustPublisherDialog mode="server" item={codeItem()} onClose={vi.fn()} />);
    await user.click(copyButton(screen.getByRole("dialog")));
    expect(await screen.findByRole("button", { name: /Copied$/ })).toBeInTheDocument();

    rerender(
      <TrustPublisherDialog
        mode="server"
        item={codeItem({ key: "local-carol--sync", publisher: "carol", trust_line: "carol=x" })}
        onClose={vi.fn()}
      />,
    );
    const dialog = await screen.findByRole("dialog", { name: "Trust carol?" });
    expect(await within(dialog).findByRole("button", { name: /Copy$/ })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Copied$/ })).not.toBeInTheDocument();
  });

  it("closes from Close", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<TrustPublisherDialog mode="server" item={codeItem()} onClose={onClose} />);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledWith(false);
  });

  it("reads every label from the viewer's language", async () => {
    const es = i18n.getFixedT("es", "admin");
    const en = i18n.getFixedT("en", "admin");
    const item = codeItem();
    const keys: [string, Record<string, string>?][] = [
      ["extensions.community.trustTitle", { publisher: "bob" }],
      ["extensions.community.trustBody", { name: item.name, publisher: "bob" }],
      ["extensions.community.publisher"],
      ["extensions.community.fingerprint"],
      ["extensions.community.trustHow", { setting: TRUST_SETTING }],
      ["extensions.community.copy"],
      ["extensions.community.copied"],
      ["extensions.community.trustWho"],
      ["extensions.install.close"],
    ];
    // Each label has its own Spanish text, so English on screen is a miss.
    for (const [key, opts] of keys) expect(es(key, opts)).not.toBe(en(key, opts));

    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText");
    await act(async () => {
      await i18n.changeLanguage("es");
    });
    render(<TrustPublisherDialog mode="server" item={item} onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog", {
      name: es("extensions.community.trustTitle", { publisher: "bob" }),
    });
    expect(dialog).toHaveTextContent(
      es("extensions.community.trustBody", { name: item.name, publisher: "bob" }),
    );
    expect(within(dialog).getByText(es("extensions.community.publisher"))).toBeInTheDocument();
    expect(within(dialog).getByText(es("extensions.community.fingerprint"))).toBeInTheDocument();
    expect(dialog).toHaveTextContent(
      es("extensions.community.trustHow", { setting: TRUST_SETTING }),
    );
    expect(dialog).toHaveTextContent(es("extensions.community.trustWho"));
    expect(
      within(dialog).getByRole("button", { name: es("extensions.install.close") }),
    ).toBeInTheDocument();
    const copy = within(dialog).getByTestId("trust-line").nextElementSibling as HTMLElement;
    expect(copy.textContent).toBe(`content_copy${es("extensions.community.copy")}`);
    await user.click(copy);
    await waitFor(() =>
      expect(copy.textContent).toBe(`check${es("extensions.community.copied")}`),
    );
  });
});

/** A request the test answers when it chooses. */
function deferred() {
  let resolve!: (value: unknown) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderTrust(
  over: Parameters<typeof codeItem>[0] = {},
  props: Partial<Parameters<typeof TrustPublisherDialog>[0]> = {},
) {
  const onClose = vi.fn();
  const onTrusted = vi.fn();
  const item = codeItem(over);
  const view = render(
    <TrustPublisherDialog
      mode="trust"
      item={item}
      onClose={onClose}
      onTrusted={onTrusted}
      {...props}
    />,
  );
  return { ...view, item, onClose, onTrusted, dialog: screen.getByRole("dialog") };
}

const trustButton = () => screen.getByRole("button", { name: /Trust and install$/ });

describe("TrustPublisherDialog, trusting here", () => {
  it("says what trusting allows, whose key it is and how to undo it", () => {
    const { dialog } = renderTrust({ source_url: "https://example.test/bob" });
    expect(dialog).toHaveTextContent(
      "Trusting the key means every extension bob signs, and every later version of it, can be installed here",
    );
    expect(dialog).toHaveTextContent("Turbo EA does not build or review these extensions.");
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Trusting bob lets their code run on this server. Check the fingerprint with them",
    );
    expect(dialog).toHaveTextContent(
      "You can undo this later: on the Installed tab, remove the publisher under Trusted publishers.",
    );
    const fingerprint = within(dialog).getByText("ab12 cd34 ef56 7890");
    expect(fingerprint).toHaveAttribute("dir", "ltr");
    const source = within(dialog).getByRole("link", { name: /Source$/ });
    expect(source).toHaveAttribute("href", "https://example.test/bob");
    expect(source).toHaveAttribute("target", "_blank");
    expect(source).toHaveAttribute("rel", "noopener noreferrer");
    // Nothing about the server setting: there is nothing to copy here.
    expect(within(dialog).queryByTestId("trust-line")).not.toBeInTheDocument();
    expect(dialog).not.toHaveTextContent(TRUST_SETTING);
  });

  it("has no source link for an entry without one", () => {
    const { dialog } = renderTrust();
    expect(within(dialog).queryByRole("link")).not.toBeInTheDocument();
  });

  it("sends the fingerprint shown, and hands over the entry only once trusted", async () => {
    const user = userEvent.setup();
    const request = deferred();
    mockPost.mockReturnValue(request.promise);
    const { item, onTrusted, onClose } = renderTrust();
    expect(trustButton()).toHaveTextContent(/^keyTrust and install$/);

    await user.click(trustButton());
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledWith(PUBLISHERS_PATH, {
      key: "local-bob--sync",
      fingerprint: "ab12 cd34 ef56 7890",
    });
    expect(PUBLISHERS_PATH).toBe("/admin/extensions/community/publishers");
    expect(await screen.findByRole("progressbar")).toBeInTheDocument();
    expect(trustButton()).toBeDisabled();
    expect(onTrusted).not.toHaveBeenCalled();

    // Not closable while the answer is pending.
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => request.resolve({}));
    expect(onTrusted).toHaveBeenCalledTimes(1);
    expect(onTrusted).toHaveBeenCalledWith(item);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(trustButton()).toBeEnabled();
  });

  it("trusts nothing when it is cancelled", async () => {
    const user = userEvent.setup();
    const { onClose, onTrusted } = renderTrust();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledWith(false);
    expect(mockPost).not.toHaveBeenCalled();
    expect(onTrusted).not.toHaveBeenCalled();
  });

  it("only trusts, without promising an install, for an entry that cannot run here", () => {
    renderTrust({ compatible: false });
    expect(screen.getByRole("button", { name: /Trust publisher$/ })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /install/ })).not.toBeInTheDocument();
  });

  it("only trusts for an extension already installed at the listed version", () => {
    renderTrust({ installed_version: "1.2.0" });
    expect(screen.getByRole("button", { name: /Trust publisher$/ })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /install/ })).not.toBeInTheDocument();
  });

  it("trusts and installs when the installed extension has an update", () => {
    renderTrust({ installed_version: "1.0.0", update_available: true });
    expect(trustButton()).toBeEnabled();
  });

  it("cannot trust a key without a fingerprint, or while an install runs", () => {
    const { unmount } = renderTrust({ publisher_key_fingerprint: null });
    expect(trustButton()).toBeDisabled();
    unmount();
    renderTrust({}, { disabled: true });
    expect(trustButton()).toBeDisabled();
  });

  it.each([
    ["fingerprint_mismatch", /now lists a different key for this publisher, .* Close this dialog/],
    ["in_app_trust_disabled", /^Trusting publishers on this page is switched off on this server\.$/],
    ["publisher_key_mismatch", /already trusted here with a different key/],
    ["publisher_key_unusable", /cannot be trusted: it already belongs to someone else/],
    [
      "publisher_set_on_server",
      /^This publisher is set in EXTENSION_LOCAL_PUBLIC_KEYS on the server, .* only be changed there\.$/,
    ],
    ["revoked", /has withdrawn this extension or its publisher/],
    ["not_in_catalogue", /^The community library no longer lists this extension\.$/],
    ["not_a_full_extension", /^This is a data pack, .* there is no publisher to trust\.$/],
    ["community_disabled", /^The community library is switched off on this server\. Nothing was trusted\.$/],
    [
      "catalogue_unreachable",
      /^The community library could not be reached\. Nothing was trusted; try again\.$/,
    ],
  ])("explains the refusal %s in the dialog, which stays open", async (code, text) => {
    const user = userEvent.setup();
    mockPost.mockRejectedValue(
      new ApiError("server words", 409, { code, message: "server words" }),
    );
    const { dialog, onTrusted, onClose } = renderTrust();
    await user.click(trustButton());
    const message = await within(dialog).findByText(text);
    expect(message.closest(".MuiAlert-root")).toHaveClass("MuiAlert-colorError");
    expect(dialog).not.toHaveTextContent("server words");
    expect(onTrusted).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(trustButton()).toBeEnabled();
    // The listing may be out of date, and the caller is told so.
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledWith(true);
  });

  it("keeps the server's words for any other failure, or names its code", async () => {
    const user = userEvent.setup();
    mockPost.mockRejectedValueOnce(
      new ApiError("The library is down.", 502, { code: "other", message: "The library is down." }),
    );
    renderTrust();
    await user.click(trustButton());
    expect(await screen.findByText("The library is down.")).toBeInTheDocument();
    mockPost.mockRejectedValueOnce(new ApiError("Bad Request", 400, { code: "odd" }));
    await user.click(trustButton());
    expect(await screen.findByText("The request was refused (odd).")).toBeInTheDocument();
    expect(screen.queryByText("The library is down.")).not.toBeInTheDocument();
  });

  it("clears an earlier refusal when it tries again, and for another entry", async () => {
    const user = userEvent.setup();
    mockPost.mockRejectedValueOnce(new Error("network down"));
    const { rerender } = renderTrust();
    await user.click(trustButton());
    expect(await screen.findByText("network down")).toBeInTheDocument();

    const request = deferred();
    mockPost.mockReturnValueOnce(request.promise);
    await user.click(trustButton());
    await waitFor(() => expect(screen.queryByText("network down")).not.toBeInTheDocument());
    await act(async () => request.reject(new Error("still down")));
    expect(await screen.findByText("still down")).toBeInTheDocument();

    rerender(
      <TrustPublisherDialog
        mode="trust"
        item={codeItem({ key: "local-carol--sync", publisher: "carol" })}
        onClose={vi.fn()}
      />,
    );
    expect(await screen.findByRole("dialog", { name: "Trust carol?" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("still down")).not.toBeInTheDocument());
  });

  it("ignores a click outside while the request runs, and says on closing that it was refused", async () => {
    const user = userEvent.setup();
    const request = deferred();
    mockPost.mockReturnValue(request.promise);
    const { dialog, onClose } = renderTrust();
    const outside = dialog.closest(".MuiDialog-container") as HTMLElement;
    await user.click(trustButton());
    expect(await screen.findByRole("progressbar")).toBeInTheDocument();
    await user.click(outside);
    expect(onClose).not.toHaveBeenCalled();

    // The same click closes once the server has answered.
    await act(async () => request.reject(new Error("refused")));
    expect(await within(dialog).findByText("refused")).toBeInTheDocument();
    await user.click(outside);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledWith(true);
  });

  it("trusts without a caller to tell", async () => {
    const user = userEvent.setup();
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      mockPost.mockResolvedValue({});
      renderTrust({}, { onTrusted: undefined });
      await user.click(trustButton());
      await waitFor(() => expect(trustButton()).toBeEnabled());
      expect(mockPost).toHaveBeenCalledTimes(1);
      // Node reports a rejection nobody handled once the microtasks have run.
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("reads the source link and Cancel from the viewer's language", async () => {
    const es = i18n.getFixedT("es", "admin");
    const en = i18n.getFixedT("en", "admin");
    const keys = ["extensions.community.source", "extensions.uninstall.cancel"];
    for (const key of keys) expect(es(key)).not.toBe(en(key));
    await act(async () => {
      await i18n.changeLanguage("es");
    });
    const { dialog } = renderTrust({ source_url: "https://example.test/bob" });
    expect(within(dialog).getByRole("link").textContent).toBe(
      `code${es("extensions.community.source")}`,
    );
    expect(
      within(dialog).getByRole("button", { name: es("extensions.uninstall.cancel") }),
    ).toBeEnabled();
  });

  it("starts nothing when the page is gone before the server answers", async () => {
    const user = userEvent.setup();
    const request = deferred();
    mockPost.mockReturnValue(request.promise);
    const { onTrusted, unmount } = renderTrust();
    await user.click(trustButton());
    unmount();
    await act(async () => request.resolve({}));
    expect(onTrusted).not.toHaveBeenCalled();
  });
});

describe("TrustPublisherDialog, for a role that may not trust", () => {
  it("shows the key and says who can trust it, with no button to do so", () => {
    const { dialog } = renderTrust(
      { source_url: "https://example.test/bob" },
      { mode: "ask_admin" },
    );
    expect(dialog).toHaveTextContent("Trusting the key means every extension bob signs");
    expect(within(dialog).getByTestId("trust-fingerprint")).toHaveTextContent(
      /^ab12 cd34 ef56 7890$/,
    );
    expect(within(dialog).getByRole("link", { name: /Source$/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      'An administrator with the "Trust extension publishers" permission can do it here.',
    );
    expect(
      within(dialog)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Close"]);
    expect(within(dialog).queryByTestId("trust-line")).not.toBeInTheDocument();
  });
});
