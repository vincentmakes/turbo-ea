import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18n from "@/i18n";
import { codeItem } from "@/test/fixtures/community";

import TrustPublisherDialog, { TRUST_SETTING } from "./TrustPublisherDialog";

const BOB_LINE = codeItem().trust_line as string;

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

describe("TrustPublisherDialog", () => {
  it("is closed without an item", () => {
    render(<TrustPublisherDialog item={null} onClose={vi.fn()} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("names the publisher, shows the key's fingerprint and the exact entry to add", () => {
    render(<TrustPublisherDialog item={codeItem()} onClose={vi.fn()} />);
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

  it("shows a dash for an unknown fingerprint and offers nothing to copy without an entry", () => {
    render(
      <TrustPublisherDialog
        item={codeItem({ publisher_key_fingerprint: null, trust_line: null })}
        onClose={vi.fn()}
      />,
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByTestId("trust-fingerprint").textContent).toBe("—");
    expect(within(dialog).getByTestId("trust-line").textContent).toBe("");
    expect(copyButton(dialog)).toBeDisabled();
  });

  it("copies the entry and swaps the copy icon for a tick", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    render(<TrustPublisherDialog item={codeItem()} onClose={vi.fn()} />);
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
    render(<TrustPublisherDialog item={codeItem()} onClose={vi.fn()} />);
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
    const { rerender } = render(<TrustPublisherDialog item={codeItem()} onClose={vi.fn()} />);
    await user.click(copyButton(screen.getByRole("dialog")));
    expect(await screen.findByRole("button", { name: /Copied$/ })).toBeInTheDocument();

    rerender(
      <TrustPublisherDialog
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
    render(<TrustPublisherDialog item={codeItem()} onClose={onClose} />);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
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
    render(<TrustPublisherDialog item={item} onClose={vi.fn()} />);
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
