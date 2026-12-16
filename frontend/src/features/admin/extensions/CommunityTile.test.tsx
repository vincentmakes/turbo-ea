import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18n from "@/i18n";
import { communityItem } from "@/test/fixtures/community";

import type { CommunityHandlers } from "./CommunityActions";
import CommunityTile from "./CommunityTile";

function handlers(): CommunityHandlers {
  return { onInstall: vi.fn(), onTrust: vi.fn(), busyKey: null, isWorking: false };
}

afterEach(async () => {
  if (i18n.language !== "en") {
    await act(async () => {
      await i18n.changeLanguage("en");
    });
  }
});

describe("CommunityTile", () => {
  it("opens the entry's details by its key", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    render(<CommunityTile item={communityItem()} handlers={handlers()} onOpen={onOpen} />);
    expect(screen.getByText("by alice · 1.2.0")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open details for ISO 27001 controls" }));
    expect(onOpen).toHaveBeenCalledWith("community-alice--iso27001-controls");
  });

  it("reads its labels from the viewer's language", async () => {
    const es = i18n.getFixedT("es", "admin");
    const en = i18n.getFixedT("en", "admin");
    const item = communityItem();
    const open = es("extensions.store.openDetails", { name: item.name });
    const by = es("extensions.community.byPublisher", { publisher: item.publisher });
    expect(open).not.toBe(en("extensions.store.openDetails", { name: item.name }));
    expect(by).not.toBe(en("extensions.community.byPublisher", { publisher: item.publisher }));

    await act(async () => {
      await i18n.changeLanguage("es");
    });
    render(<CommunityTile item={item} handlers={handlers()} onOpen={vi.fn()} />);
    expect(screen.getByRole("button", { name: open })).toBeInTheDocument();
    expect(screen.getByText(`${by} · ${item.version}`)).toBeInTheDocument();
  });
});
