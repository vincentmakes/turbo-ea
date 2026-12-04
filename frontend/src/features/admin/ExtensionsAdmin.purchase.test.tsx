/**
 * ExtensionsAdmin — buying an extension the instance already holds a license
 * for.
 *
 * A license issued by hand (an evaluation, an offline license) has an end
 * date and no subscription behind it. Its holder could not buy the extension
 * from inside the product at all: the Store tab offered Buy only to an
 * unlicensed instance, the Installed tab's Renew ended in a paste box, and a
 * purchase whose license dropped another entitlement was reported as "no
 * payment confirmation" after ten minutes of polling.
 *
 * Same harness as the fixes tests: fake `setTimeout`s walked explicitly, the
 * mocked API drained through the real `setImmediate`.
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/hooks/useExtensionCapabilities", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/useExtensionCapabilities")>()),
  invalidateExtensionCapabilities: vi.fn(),
}));

import ExtensionsAdmin from "./ExtensionsAdmin";
import { ApiError } from "@/api/client";
import { resetPageTitle } from "@/hooks/usePageTitle";
import { resetExtensionHost } from "@/lib/extensionHost";
import { mockApi } from "@/test/apiMock";

const ENDED = "2026-12-01T00:00:00Z";
const GRACE_UNTIL = "2026-12-31T00:00:00Z";

/** Installed, its hand-issued license three days past its end date. */
const LAPSED_EXT = {
  key: "alpha-ext",
  name: "Alpha Extension",
  version: "1.0.0",
  status: "installed",
  enabled: true,
  capabilities: ["content"],
  entitlement: { state: "grace", expires_at: ENDED, grace_until: GRACE_UNTIL },
};

const OTHER_EXT = {
  ...LAPSED_EXT,
  key: "beta-ext",
  name: "Beta Extension",
  entitlement: { state: "active", expires_at: null, grace_until: null },
};

const MANUAL_LICENSE = {
  licensee: "ACME Corp",
  customer_id: "cus_1",
  grace_days: 30,
  entitlements: [{ extension_key: "alpha-ext", expires_at: ENDED }],
  uploaded_at: "2026-07-01T00:00:00Z",
  store_managed: false,
};

const LAPSED_ITEM = {
  key: "alpha-ext",
  name: "Alpha Extension",
  description: "Adds alpha capabilities.",
  price: "990 EUR / year",
  payment_link: "https://buy.test/pl_alpha",
  version: "1.0.0",
  installed_version: "1.0.0",
  update_available: false,
  entitlement_state: "grace",
  entitlement_expires_at: ENDED,
  entitlement_grace_until: GRACE_UNTIL,
  entitlement_auto_renew: null as boolean | null,
};

const CLAIM_PATH = "/admin/extensions/store/claim";
const LICENSE_PATH = "/admin/extensions/license";
const REFRESH_PATH = "/admin/extensions/store/refresh-license";
const NOT_APPLIED = /Your purchase is confirmed, but its license was not applied/;

function prime({
  extensions = [LAPSED_EXT, OTHER_EXT] as unknown[],
  items = [LAPSED_ITEM] as unknown[],
} = {}) {
  mockApi.on("get", "/admin/extensions", () => extensions);
  mockApi.on("get", LICENSE_PATH, MANUAL_LICENSE);
  mockApi.on("get", "/admin/extensions/store/catalog", {
    configured: true,
    reachable: true,
    store_url: "",
    items,
  });
  mockApi.on("get", "/admin/extensions/instance", { instance_id: "" });
  mockApi.fail("get", "/settings/extension-store-status", 403);
  mockApi.fail("get", "/settings/date-format", 404);
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/admin/extensions"]}>
      <ExtensionsAdmin />
    </MemoryRouter>,
  );
}

const click = (el: Element) => fireEvent.click(el);

async function settle() {
  for (let i = 0; i < 4; i++) {
    await act(async () => {
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
  }
}

async function tick(ms: number) {
  await settle();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await settle();
}

const tileOf = (name: string) =>
  screen.getAllByText(name).map((el) => el.closest(".MuiCard-root")).find(Boolean) as HTMLElement;
const tab = (name: string) => screen.getByRole("tab", { name });
const buyOn = (tile: HTMLElement) => within(tile).queryByText("Buy", { selector: "button" });
const dialogTitled = (title: string | RegExp) =>
  screen.getByText(title).closest("[role=dialog]") as HTMLElement;
const downgradeDialog = () => dialogTitled("This license drops active entitlements");

/** A purchased license that would drop the other extension's entitlement. */
const refuseAsDowngrade = () => {
  throw new ApiError("refused", 409, { code: "entitlement_downgrade", dropped: ["beta-ext"] });
};

beforeEach(() => {
  mockApi.reset();
  localStorage.clear();
  resetExtensionHost();
  resetPageTitle();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  vi.spyOn(window, "open").mockReturnValue(null);
});

afterEach(() => {
  if (vi.isFakeTimers()) vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetExtensionHost();
});

describe("ExtensionsAdmin — Buy on a lapsed, hand-issued license", () => {
  it("offers Buy on the Store tile beside the grace chip, and opens the checkout", async () => {
    prime();
    mockApi.on("post", CLAIM_PATH, { status: "pending" });
    renderPage();
    await settle();

    const tile = tileOf("Alpha Extension");
    expect(within(tile).getByText(/Grace until/)).toBeInTheDocument();
    const buy = buyOn(tile);
    expect(buy).not.toBeNull();

    click(buy as HTMLElement);
    expect(window.open).toHaveBeenCalledTimes(1);
    expect(String(vi.mocked(window.open).mock.calls[0][0])).toMatch(
      /^https:\/\/buy\.test\/pl_alpha\?client_reference_id=/,
    );
  });

  it("does not offer it while a subscription still renews the entitlement", async () => {
    // In grace only because the renewed license has not reached the instance
    // yet: selling it again would bill the customer twice.
    prime({ items: [{ ...LAPSED_ITEM, entitlement_auto_renew: true }] });
    renderPage();
    await settle();

    const tile = tileOf("Alpha Extension");
    expect(within(tile).getByText(/Grace until/)).toBeInTheDocument();
    expect(buyOn(tile)).toBeNull();
  });
});

describe("ExtensionsAdmin — a purchase whose license drops another entitlement", () => {
  async function buyAndBeRefused() {
    prime();
    mockApi.on("post", CLAIM_PATH, refuseAsDowngrade);
    renderPage();
    await settle();
    click(buyOn(tileOf("Alpha Extension")) as HTMLElement);
    await tick(5000);
  }

  it("asks for confirmation instead of polling on to a timeout", async () => {
    await buyAndBeRefused();

    const dialog = downgradeDialog();
    // Named, not keyed: the admin reads which extension would stop.
    expect(within(dialog).getByText("Beta Extension")).toBeInTheDocument();
    expect(mockApi.callsOf("post", CLAIM_PATH)).toHaveLength(1);

    // Polling stopped: nothing more is asked, and nothing times out.
    await tick(5000 * 130);
    expect(mockApi.callsOf("post", CLAIM_PATH)).toHaveLength(1);
    expect(screen.queryByText(/No payment confirmation received/)).not.toBeInTheDocument();
    // The purchase is still in hand, so nothing offers to make it again.
    expect(buyOn(tileOf("Alpha Extension"))).toBeNull();
  });

  it("'Apply anyway' claims the same purchase again, confirmed", async () => {
    await buyAndBeRefused();
    const { token } = mockApi.callsOf("post", CLAIM_PATH)[0].body as { token: string };
    mockApi.on("post", CLAIM_PATH, (_path, body) =>
      (body as { confirm?: boolean }).confirm ? { status: "applied" } : refuseAsDowngrade(),
    );

    click(within(downgradeDialog()).getByText("Apply anyway", { selector: "button" }));
    await settle();

    expect(mockApi.callsOf("post", CLAIM_PATH).map((c) => c.body)).toEqual([
      { token },
      { token, confirm: true },
    ]);
    expect(screen.getByText("Purchase confirmed — license applied.")).toBeInTheDocument();
    expect(screen.queryByText(NOT_APPLIED)).not.toBeInTheDocument();
    await tick(500);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Cancel applies nothing and says where the paid-for license is", async () => {
    await buyAndBeRefused();

    click(within(downgradeDialog()).getByText("Cancel", { selector: "button" }));
    await tick(500);

    expect(screen.getByText(NOT_APPLIED)).toBeInTheDocument();
    expect(mockApi.callsOf("post", CLAIM_PATH)).toHaveLength(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Released: the tile is no longer waiting on that purchase.
    expect(buyOn(tileOf("Alpha Extension"))).not.toBeNull();
    await tick(20_000);
    expect(mockApi.callsOf("post", CLAIM_PATH)).toHaveLength(1);
  });

  it("says the same when the store no longer answers the confirmed claim", async () => {
    await buyAndBeRefused();
    mockApi.on("post", CLAIM_PATH, { status: "pending" });

    click(within(downgradeDialog()).getByText("Apply anyway", { selector: "button" }));
    await settle();

    expect(screen.getByText(NOT_APPLIED)).toBeInTheDocument();
    expect(screen.queryByText("Purchase confirmed — license applied.")).not.toBeInTheDocument();
    expect(buyOn(tileOf("Alpha Extension"))).not.toBeNull();
  });

  it("shows the refusal when the confirmed claim fails", async () => {
    await buyAndBeRefused();
    mockApi.on("post", CLAIM_PATH, () => {
      throw new ApiError("Extension store unreachable", 502, "down");
    });

    click(within(downgradeDialog()).getByText("Apply anyway", { selector: "button" }));
    await settle();

    expect(screen.getByText("Extension store unreachable")).toBeInTheDocument();
    expect(screen.queryByText("Purchase confirmed — license applied.")).not.toBeInTheDocument();
    expect(buyOn(tileOf("Alpha Extension"))).not.toBeNull();
  });

  it("keeps polling through any other failed claim", async () => {
    prime();
    let calls = 0;
    mockApi.on("post", CLAIM_PATH, () => {
      calls += 1;
      if (calls === 1) throw new ApiError("Extension store unreachable", 502, "down");
      // A conflict that is not this one is not a question for the admin.
      if (calls === 2) throw new ApiError("busy", 409, { code: "version_downgrade" });
      return { status: "applied" };
    });
    renderPage();
    await settle();
    click(buyOn(tileOf("Alpha Extension")) as HTMLElement);

    await tick(5000);
    await tick(5000);
    expect(screen.queryByText("This license drops active entitlements")).not.toBeInTheDocument();
    await tick(5000);
    expect(mockApi.callsOf("post", CLAIM_PATH)).toHaveLength(3);
    expect(screen.getByText("Purchase confirmed — license applied.")).toBeInTheDocument();
  });
});

/** Installed tab → Renew, on a page that is already rendered. */
async function openRenewDialog() {
  click(tab("Installed"));
  await settle();
  click(screen.getByText("Renew", { selector: "button" }));
  await settle();
  return screen.getByRole("dialog");
}

/** The store has no newer license for the instance: Renew ends in the dialog. */
async function renewFromInstalledTab() {
  mockApi.on("post", REFRESH_PATH, { refreshed: false });
  renderPage();
  await settle();
  return openRenewDialog();
}

describe("ExtensionsAdmin — Renew on a license no subscription renews", () => {
  it("offers to buy the extension the row belongs to", async () => {
    prime();
    mockApi.on("post", CLAIM_PATH, { status: "pending" });
    const dialog = await renewFromInstalledTab();

    expect(within(dialog).getByText(/Alpha Extension needs a license entitlement/)).toBeInTheDocument();
    click(within(dialog).getByText("Buy — 990 EUR / year", { selector: "button" }));
    expect(String(vi.mocked(window.open).mock.calls[0][0])).toMatch(/^https:\/\/buy\.test\/pl_alpha\?/);
    // Still a place to paste a license that arrived another way.
    expect(within(dialog).getByPlaceholderText("Paste license text here…")).toBeInTheDocument();
  });

  it("stays a plain paste dialog when a subscription renews it", async () => {
    prime({ items: [{ ...LAPSED_ITEM, entitlement_auto_renew: true }] });
    const dialog = await renewFromInstalledTab();

    expect(within(dialog).getByText("Apply a license")).toBeInTheDocument();
    expect(within(dialog).queryByText(/^Buy/, { selector: "button" })).not.toBeInTheDocument();
    expect(within(dialog).getByPlaceholderText("Paste license text here…")).toBeInTheDocument();
  });

  it("stays a plain paste dialog when the store does not list the extension", async () => {
    prime({ items: [{ ...LAPSED_ITEM, key: "gamma-ext", name: "Gamma Extension" }] });
    const dialog = await renewFromInstalledTab();

    expect(within(dialog).getByText("Apply a license")).toBeInTheDocument();
    expect(within(dialog).queryByText(/^Buy/, { selector: "button" })).not.toBeInTheDocument();
  });

  it("stays a plain paste dialog while that extension's purchase is being claimed", async () => {
    // The checkout is already open in another tab: the dialog must not offer
    // the same purchase a second time.
    prime();
    mockApi.on("post", CLAIM_PATH, { status: "pending" });
    mockApi.on("post", REFRESH_PATH, { refreshed: false });
    renderPage();
    await settle();
    click(buyOn(tileOf("Alpha Extension")) as HTMLElement);

    const dialog = await openRenewDialog();

    expect(within(dialog).getByText("Apply a license")).toBeInTheDocument();
    expect(within(dialog).queryByText(/needs a license entitlement/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/^Buy/, { selector: "button" })).not.toBeInTheDocument();
    expect(window.open).toHaveBeenCalledTimes(1);
  });

  it("still opens the paste dialog when the store catalogue could not be loaded", async () => {
    // Air-gapped, or the store is down: Renew has nothing to look the
    // extension up in, and the license file is the only way left.
    prime();
    mockApi.fail("get", "/admin/extensions/store/catalog", 502);
    const dialog = await renewFromInstalledTab();

    expect(within(dialog).getByText("Apply a license")).toBeInTheDocument();
    expect(within(dialog).getByPlaceholderText("Paste license text here…")).toBeInTheDocument();
    expect(within(dialog).queryByText(/^Buy/, { selector: "button" })).not.toBeInTheDocument();
  });
});

describe("ExtensionsAdmin — the downgrade warning from inside the license dialog", () => {
  it("keeps the dialog busy while the confirmed claim is in flight, and releases it after", async () => {
    prime();
    mockApi.on("post", CLAIM_PATH, refuseAsDowngrade);
    const dialog = await renewFromInstalledTab();
    click(within(dialog).getByText("Buy — 990 EUR / year", { selector: "button" }));
    await tick(5000);

    // The confirmed claim is answered only when the test says so.
    let answer: (result: { status: string }) => void = () => undefined;
    mockApi.on(
      "post",
      CLAIM_PATH,
      () =>
        new Promise<{ status: string }>((resolve) => {
          answer = resolve;
        }),
    );
    const upload = () => within(dialog).getByText("Upload license file…", { selector: "button" });
    expect(upload()).toBeEnabled();

    click(within(downgradeDialog()).getByText("Apply anyway", { selector: "button" }));
    await settle();
    // Nothing else may be applied on top of a claim that is still out.
    expect(upload()).toBeDisabled();
    expect(screen.queryByText(NOT_APPLIED)).not.toBeInTheDocument();

    answer({ status: "pending" });
    await settle();
    // Not applied: the dialog is usable again, for the license from the email.
    expect(upload()).toBeEnabled();
    expect(screen.getByText(NOT_APPLIED)).toBeInTheDocument();
  });

  it("cancelling a pasted license's warning says nothing about a purchase", async () => {
    // The same warning, reached by pasting a license: there is no purchase
    // to account for, so Cancel must not claim one was confirmed.
    prime();
    mockApi.on("put", LICENSE_PATH, refuseAsDowngrade);
    const dialog = await renewFromInstalledTab();
    fireEvent.change(within(dialog).getByPlaceholderText("Paste license text here…"), {
      target: { value: "pasted-license-text" },
    });
    click(within(dialog).getByText("Apply license", { selector: "button" }));
    await settle();

    click(within(downgradeDialog()).getByText("Cancel", { selector: "button" }));
    await tick(500);

    expect(screen.queryByText("This license drops active entitlements")).not.toBeInTheDocument();
    expect(screen.queryByText(NOT_APPLIED)).not.toBeInTheDocument();
    expect(mockApi.callsOf("put", LICENSE_PATH).map((c) => c.body)).toEqual([
      { text: "pasted-license-text", confirm: false },
    ]);
    expect(mockApi.callsOf("post", CLAIM_PATH)).toHaveLength(0);
  });
});
