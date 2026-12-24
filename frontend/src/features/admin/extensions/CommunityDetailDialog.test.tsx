import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "@/i18n";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn() },
  isAbortError: () => false,
  ApiError: class ApiError extends Error {},
}));

import { api } from "@/api/client";
import { codeItem, communityItem } from "@/test/fixtures/community";
import type { CommunityHandlers } from "./CommunityActions";
import CommunityDetailDialog from "./CommunityDetailDialog";
import type { CommunityItem } from "./types";

const mockGet = api.get as ReturnType<typeof vi.fn>;

function handlers(over: Partial<CommunityHandlers> = {}): CommunityHandlers {
  return {
    onInstall: vi.fn(),
    onTrust: vi.fn(),
    busyKey: null,
    isWorking: false,
    ...over,
  };
}

function open(item: CommunityItem | null, h = handlers(), onClose = vi.fn()) {
  render(<CommunityDetailDialog item={item} handlers={h} onClose={onClose} />);
  return { h, onClose };
}

beforeEach(() => {
  mockGet.mockReset();
  mockGet.mockResolvedValue({ date_format: "YYYY-MM-DD" });
});

afterEach(async () => {
  if (i18n.language !== "en") {
    await act(async () => {
      await i18n.changeLanguage("en");
    });
  }
});

describe("CommunityDetailDialog", () => {
  it("is closed without an item", () => {
    open(null);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the description, publisher, version, size, date and required core version", async () => {
    open(communityItem({ size: 2048 }));
    const dialog = await screen.findByRole("dialog", { name: "ISO 27001 controls" });
    expect(dialog).toHaveTextContent("by alice · community-alice--iso27001-controls");
    expect(within(dialog).getByText("All Annex A controls.")).toBeInTheDocument();
    expect(within(dialog).getByText("Publisher").nextSibling).toHaveTextContent("alice");
    expect(within(dialog).getByText("Version").nextSibling).toHaveTextContent("1.2.0");
    expect(within(dialog).getByText("Size").nextSibling).toHaveTextContent("2 KB");
    expect(within(dialog).getByText("Published").nextSibling).toHaveTextContent("2026-12-14");
    expect(within(dialog).getByText("Requires").nextSibling).toHaveTextContent(
      "Turbo EA 2.244.0 or later",
    );
    expect(within(dialog).getByText("Adds data only")).toBeInTheDocument();
    expect(within(dialog).getByText("Contains").nextSibling).toHaveTextContent("content");
    expect(within(dialog).queryByText("Free")).not.toBeInTheDocument();
  });

  it("falls back to the summary when there is no description", async () => {
    open(communityItem({ description: "" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Controls as cards.")).toBeInTheDocument();
  });

  it("links an address in the description in a new tab", async () => {
    open(communityItem({ description: "Docs at https://docs.example.test/x" }));
    const link = await screen.findByRole("link", { name: "https://docs.example.test/x" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("links to the source and to report it, in a new tab", async () => {
    open(
      communityItem({
        source_url: "https://github.test/src/alice",
        report_url: "https://github.test/issues/new",
      }),
    );
    const source = await screen.findByRole("link", { name: /Source$/ });
    expect(source).toHaveAttribute("href", "https://github.test/src/alice");
    expect(source).toHaveAttribute("target", "_blank");
    expect(source).toHaveAttribute("rel", "noopener noreferrer");
    const report = screen.getByRole("link", { name: /Report$/ });
    expect(report).toHaveAttribute("href", "https://github.test/issues/new");
    expect(report).toHaveAttribute("target", "_blank");
    expect(report).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("hides each link that is null", async () => {
    open(communityItem({ source_url: "https://github.test/src/alice", report_url: null }));
    expect(await screen.findByRole("link", { name: /Source$/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Report$/ })).not.toBeInTheDocument();
  });

  it("shows no links at all when neither is known", async () => {
    open(communityItem());
    await screen.findByRole("dialog");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("says why an incompatible entry cannot be installed and disables the install", async () => {
    open(communityItem({ compatible: false, core_min: "9.1.0" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Needs Turbo EA 9.1.0 or later.");
    expect(
      within(dialog).getByRole("button", { name: "Needs a newer Turbo EA" }),
    ).toBeDisabled();
    expect(within(dialog).queryByRole("button", { name: /Install$/ })).not.toBeInTheDocument();
  });

  it("warns that a mismatched publisher key is not the trusted one", async () => {
    open(codeItem({ publisher_trust: "key_mismatch" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "This publisher's key is not the one trusted on this instance, so it cannot be installed here.",
    );
    expect(within(dialog).getByText("Full extension")).toBeInTheDocument();
  });

  it("says where to replace a mismatched key that was trusted on this page", async () => {
    open(codeItem({ publisher_trust: "key_mismatch", publisher_trust_source: "app" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "remove them under Trusted publishers on the Installed tab",
    );
  });

  it("lists what a full extension contains", async () => {
    open(codeItem({ capabilities: ["backend", "frontend", "content"] }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Contains").nextSibling).toHaveTextContent(
      "backend, frontend, content",
    );
  });

  it("shows a dash when an entry declares no capabilities", async () => {
    open(communityItem({ capabilities: [] }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Contains").nextSibling).toHaveTextContent("—");
  });

  it("shows no warning on an installable entry", async () => {
    open(communityItem());
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("hands Install and Trust to the section's handlers", async () => {
    const user = userEvent.setup();
    const h = handlers();
    const data = communityItem();
    const { unmount } = render(
      <CommunityDetailDialog item={data} handlers={h} onClose={vi.fn()} />,
    );
    await user.click(await screen.findByRole("button", { name: /Install$/ }));
    expect(h.onInstall).toHaveBeenCalledWith(data);
    unmount();

    const code = codeItem();
    render(<CommunityDetailDialog item={code} handlers={h} onClose={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: /Trust publisher…$/ }));
    expect(h.onTrust).toHaveBeenCalledWith(code);
  });

  it("closes from the close button and from Close", async () => {
    const user = userEvent.setup();
    const { onClose } = open(communityItem());
    await user.click(await screen.findByRole("button", { name: "Close details" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("reads every label from the viewer's language", async () => {
    const es = i18n.getFixedT("es", "admin");
    const en = i18n.getFixedT("en", "admin");
    const translated = (key: string, opts?: Record<string, string>) => {
      const text = es(key, opts);
      expect(text).not.toBe(en(key, opts));
      return text;
    };
    const item = communityItem({
      source_url: "https://example.test/src",
      report_url: "https://example.test/report",
    });
    const labels = {
      by: translated("extensions.community.byPublisher", { publisher: "alice" }),
      close: translated("extensions.store.closeDetails"),
      publisher: translated("extensions.community.publisher"),
      version: translated("extensions.community.version"),
      capabilities: translated("extensions.community.capabilities"),
      size: translated("extensions.community.size"),
      published: translated("extensions.community.published"),
      requires: translated("extensions.community.requires"),
      requiresValue: translated("extensions.community.requiresValue", {
        version: item.core_min,
      }),
      source: translated("extensions.community.source"),
      report: translated("extensions.community.report"),
      closeButton: translated("extensions.install.close"),
      mismatch: translated("extensions.community.keyMismatch"),
      incompatible: translated("extensions.community.incompatible", { version: "9.1.0" }),
    };
    await act(async () => {
      await i18n.changeLanguage("es");
    });
    const { rerender } = render(
      <CommunityDetailDialog item={item} handlers={handlers()} onClose={vi.fn()} />,
    );
    const dialog = await screen.findByRole("dialog", { name: item.name });
    expect(within(dialog).getByText(`${labels.by} · ${item.key}`)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: labels.close })).toBeInTheDocument();
    for (const label of [
      labels.publisher,
      labels.version,
      labels.capabilities,
      labels.size,
      labels.published,
      labels.requires,
      labels.requiresValue,
    ]) {
      expect(within(dialog).getByText(label)).toBeInTheDocument();
    }
    const links = within(dialog).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      `code${labels.source}`,
      `flag${labels.report}`,
    ]);
    expect(within(dialog).getByRole("button", { name: labels.closeButton })).toBeInTheDocument();

    rerender(
      <CommunityDetailDialog
        item={codeItem({ publisher_trust: "key_mismatch" })}
        handlers={handlers()}
        onClose={vi.fn()}
      />,
    );
    expect(await screen.findByText(labels.mismatch)).toBeInTheDocument();
    rerender(
      <CommunityDetailDialog
        item={communityItem({ compatible: false, core_min: "9.1.0" })}
        handlers={handlers()}
        onClose={vi.fn()}
      />,
    );
    expect(await screen.findByText(labels.incompatible)).toBeInTheDocument();
  });
});
