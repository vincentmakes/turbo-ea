import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "@/i18n";

import StoreTile from "./StoreTile";
import type { StoreActionHandlers } from "./StoreActions";
import type { StoreItem } from "./types";

// EntitlementChip reads the workspace date format through the API client.
vi.mock("@/api/client", () => ({
  api: { get: vi.fn() },
  isAbortError: () => false,
}));

import { api } from "@/api/client";

const mockGet = api.get as ReturnType<typeof vi.fn>;

const FREE: StoreItem = {
  key: "free-pack",
  name: "Free Pack",
  description: "A free extension.",
  price: "No charge",
  payment_link: "",
  version: "2.0.0",
  update_available: false,
  entitlement_state: "free",
  free: true,
};

const item = (over: Partial<StoreItem>): StoreItem => ({ ...FREE, ...over });

function handlers(): StoreActionHandlers {
  return {
    onInstall: vi.fn(),
    onBuy: vi.fn(),
    onTrial: vi.fn(),
    busyKey: null,
    isWorking: false,
    claimingKey: null,
  };
}

function renderTile(
  it: StoreItem,
  h: StoreActionHandlers = handlers(),
  showFree?: boolean,
) {
  const onOpen = vi.fn();
  render(<StoreTile item={it} handlers={h} onOpen={onOpen} showFree={showFree} />);
  return { h, onOpen };
}

describe("StoreTile state chip and action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockRejectedValue(new Error("offline"));
  });

  it("names the installed version and the update in one chip (#1515)", async () => {
    const it = item({ installed_version: "1.0.0", update_available: true });
    const { h } = renderTile(it);

    expect(screen.getByText("Installed 1.0.0 · update available")).toBeInTheDocument();
    // Neither half on its own: not a bare "Update available", not a bare
    // "Installed 1.0.0" chip beside it.
    expect(screen.queryByText("Update available")).not.toBeInTheDocument();
    expect(screen.queryByText("Installed 1.0.0")).not.toBeInTheDocument();

    const button = screen.getByRole("button", { name: /Update to 2\.0\.0/ });
    expect(screen.queryByRole("button", { name: /^\S*\s*Install$/ })).not.toBeInTheDocument();
    await userEvent.click(button);
    expect(h.onInstall).toHaveBeenCalledWith(it);
  });

  it("shows Installed <version> and no install button when up to date", () => {
    renderTile(item({ installed_version: "2.0.0", update_available: false }));

    expect(screen.getByText("Installed 2.0.0")).toBeInTheDocument();
    expect(screen.queryByText(/update available/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Install/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Update to/ })).not.toBeInTheDocument();
  });

  it("offers Install and no installed chip when not installed", async () => {
    const it = item({ installed_version: null });
    const { h } = renderTile(it);

    const button = screen.getByRole("button", { name: /Install$/ });
    expect(screen.queryByText(/^Installed/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Update to/ })).not.toBeInTheDocument();
    expect(screen.getByText("Free")).toBeInTheDocument();
    await userEvent.click(button);
    expect(h.onInstall).toHaveBeenCalledWith(it);
  });

  it("never calls an uninstalled item an update, even if the catalogue flags one", () => {
    renderTile(item({ installed_version: null, update_available: true }));

    expect(screen.queryByText(/update available/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Install$/ })).toBeInTheDocument();
  });

  it.each([
    [
      "an active trial",
      {
        entitlement_state: "active",
        entitlement_trial: true,
        entitlement_expires_at: "2027-01-31T00:00:00Z",
      },
      /^Trial until /,
    ],
    [
      "an ended trial",
      { entitlement_state: "expired", entitlement_trial: true },
      /^Trial ended/,
    ],
    [
      "a licence in grace",
      { entitlement_state: "grace", entitlement_grace_until: "2027-01-31T00:00:00Z" },
      /^Grace until /,
    ],
    ["an expired licence", { entitlement_state: "expired" }, /^Expired$/],
  ] as const)("lets %s outrank the update chip", (_label, ent, chip) => {
    renderTile(
      item({
        free: false,
        price: "990 EUR / year",
        installed_version: "1.0.0",
        update_available: true,
        ...(ent as Partial<StoreItem>),
      }),
    );

    expect(screen.getByText(chip)).toBeInTheDocument();
    expect(screen.queryByText(/update available/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Installed/)).not.toBeInTheDocument();
  });

  it("opens the detail drawer from the tile body", async () => {
    const { onOpen } = renderTile(item({}));
    await userEvent.click(screen.getByRole("button", { name: "Open details for Free Pack" }));
    expect(onOpen).toHaveBeenCalledWith("free-pack");
  });

  describe("the combined chip's text", () => {
    const UPDATE = item({ installed_version: "1.0.0", update_available: true });
    const KEY = "extensions.store.installedUpdateChip";

    it("is read from the translation key, so another language gets its own words", async () => {
      await act(async () => {
        await i18n.changeLanguage("de");
      });
      try {
        renderTile(UPDATE);
        expect(screen.getByText("Installiert 1.0.0 · Update verfügbar")).toBeInTheDocument();
        expect(screen.queryByText(/update available/)).not.toBeInTheDocument();
      } finally {
        await act(async () => {
          await i18n.changeLanguage("en");
        });
      }
    });

    it("falls back to its inline English when no bundle has text for the key", () => {
      const bundled = i18n.getResource("en", "admin", KEY) as string;
      // An empty string counts as missing (returnEmptyString: false).
      i18n.addResource("en", "admin", KEY, "");
      try {
        renderTile(UPDATE);
        expect(screen.getByText("Installed 1.0.0 · update available")).toBeInTheDocument();
      } finally {
        i18n.addResource("en", "admin", KEY, bundled);
      }
    });
  });

  describe("the Free chip follows the licensing verdict", () => {
    it("shows Free on a free listing while licensing is relevant", () => {
      renderTile(item({ installed_version: null }), handlers(), true);
      expect(screen.getByText("Free")).toBeInTheDocument();
      expect(screen.getByTestId("store-tile-state")).not.toBeEmptyDOMElement();
    });

    it("shows no chip at all on a free listing while licensing is not relevant", () => {
      renderTile(item({ installed_version: null }), handlers(), false);
      expect(screen.getByRole("button", { name: /Install$/ })).toBeInTheDocument();
      expect(screen.queryByText("Free")).not.toBeInTheDocument();
      // The entitlement chip is not reached instead: it would say Free again.
      expect(screen.getByTestId("store-tile-state")).toBeEmptyDOMElement();
    });

    it("hides the free entitlement chip of a listing the catalogue does not mark free", () => {
      renderTile(item({ free: false, installed_version: null }), handlers(), false);
      expect(screen.queryByText("Free")).not.toBeInTheDocument();
      expect(screen.getByTestId("store-tile-state")).toBeEmptyDOMElement();
    });

    it("shows the free entitlement chip of such a listing while licensing is relevant", () => {
      renderTile(item({ free: false, installed_version: null }), handlers(), true);
      expect(screen.getByText("Free")).toBeInTheDocument();
    });

    it.each(["Free", "Gratis"])(
      "hides a free listing's price %s while the label is hidden",
      (price) => {
        renderTile(item({ installed_version: null, price }), handlers(), false);
        expect(screen.getByRole("button", { name: /Install$/ })).toBeInTheDocument();
        expect(screen.queryByText(price)).not.toBeInTheDocument();
      },
    );

    it.each(["Free", "Gratis"])(
      "shows a free listing's price %s while the label shows",
      (price) => {
        renderTile(item({ installed_version: null, price }), handlers(), true);
        // The chip says "Free" too, so count: chip + price for "Free".
        expect(screen.getAllByText(price)).toHaveLength(price === "Free" ? 2 : 1);
      },
    );

    it("always shows the price of a listing that is not free", () => {
      renderTile(
        item({ free: false, price: "990 EUR / year", entitlement_state: "unlicensed" }),
        handlers(),
        false,
      );
      expect(screen.getByText("990 EUR / year")).toBeInTheDocument();
    });

    it("keeps the Installed chip whatever the verdict", () => {
      renderTile(item({ installed_version: "2.0.0" }), handlers(), false);
      expect(screen.getByText("Installed 2.0.0")).toBeInTheDocument();
    });

    it.each([
      ["an active licence", { entitlement_state: "active" }, /^Active$/],
      ["an expired licence", { entitlement_state: "expired" }, /^Expired$/],
      [
        "an active trial",
        {
          entitlement_state: "active",
          entitlement_trial: true,
          entitlement_expires_at: "2027-01-31T00:00:00Z",
        },
        /^Trial until /,
      ],
    ] as const)("keeps %s whatever the verdict", (_label, ent, chip) => {
      renderTile(
        item({ free: false, price: "990 EUR / year", ...(ent as Partial<StoreItem>) }),
        handlers(),
        false,
      );
      expect(screen.getByText(chip)).toBeInTheDocument();
    });
  });
});

describe("StoreTile — an unlicensed listing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockRejectedValue(new Error("offline"));
  });

  it("carries no licence chip on a paid listing nobody has bought", () => {
    renderTile(
      item({ free: false, price: "990 EUR / year", entitlement_state: "unlicensed" }),
      handlers(),
      true,
    );
    expect(screen.queryByText("Unlicensed")).not.toBeInTheDocument();
    expect(screen.queryByText("Service")).not.toBeInTheDocument();
  });

  it("says what an unlicensed service is, not that it is unlicensed", () => {
    renderTile(
      item({ free: false, service: true, price: "On request", entitlement_state: "unlicensed" }),
      handlers(),
      true,
    );
    expect(screen.getByText("Service")).toBeInTheDocument();
    expect(screen.queryByText("Unlicensed")).not.toBeInTheDocument();
  });
});
