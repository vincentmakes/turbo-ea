import { describe, it, expect } from "vitest";
import {
  canBuy,
  canBuyMonthly,
  canTrial,
  installsWithoutLicence,
  isUpdate,
  licensingRelevant,
  pendingStoreUpdates,
  showFreeLabel,
  showPrice,
  storeFilterTags,
  tileActions,
} from "./storeActionRules";
import type { ExtensionInfo, LicenseInfo, StoreCatalog, StoreItem } from "./types";

const PAID: StoreItem = {
  key: "a-ext",
  name: "Alpha Ext",
  description: "",
  price: "990 EUR / year",
  payment_link: "https://buy.test/pl_1",
  version: "1.0.0",
  installed_version: null,
  update_available: false,
  entitlement_state: "unlicensed",
};

describe("tileActions", () => {
  it("leads with the trial when one is on offer", () => {
    // A no-card trial is the strongest path for somebody who has not bought,
    // so it takes a slot; Install drops to the drawer because on an unlicensed
    // paid item it only serves someone who already holds a licence file.
    expect(tileActions({ ...PAID, trial_link: "https://buy.test/trial" }, null)).toEqual([
      "trial",
      "buy",
    ]);
  });

  it("falls back to buy + install when there is no trial", () => {
    expect(tileActions(PAID, null)).toEqual(["buy", "install"]);
  });

  it("never shows more than two actions", () => {
    // Three equal-weight buttons do not fit the tile, and a tile with three
    // has no primary action at all.
    const everything = { ...PAID, trial_link: "https://buy.test/trial", demo_url: "https://d" };
    expect(tileActions(everything, null).length).toBeLessThanOrEqual(2);
  });

  it("offers only install for a free extension", () => {
    expect(tileActions({ ...PAID, free: true, payment_link: "" }, null)).toEqual(["install"]);
  });

  it("offers nothing once an up-to-date paid extension is installed", () => {
    expect(
      tileActions({ ...PAID, installed_version: "1.0.0", entitlement_state: "active" }, null),
    ).toEqual([]);
  });

  it("drops the trial and buy while that item's purchase is being claimed", () => {
    const item = { ...PAID, trial_link: "https://buy.test/trial" };
    expect(tileActions(item, "a-ext")).toEqual(["install"]);
  });

  it("offers only buy for a service listing — there is nothing to install", () => {
    // A service is sold and licensed like an extension but has no bundle:
    // the purchase is confirmed by the licence reaching the instance, so an
    // Install button would only ever dead-end.
    expect(tileActions({ ...PAID, service: true, version: "" }, null)).toEqual(["buy"]);
  });

  it("offers nothing on a licensed service listing", () => {
    expect(
      tileActions({ ...PAID, service: true, version: "", entitlement_state: "active" }, null),
    ).toEqual([]);
  });
});

describe("buying while the instance already holds an entitlement", () => {
  // `entitlement_auto_renew` tells a live subscription (true) from one
  // cancelled at period end (false) from a licence issued by hand, which has
  // an end date and no subscription behind it (absent).
  const END = "2026-12-01T00:00:00Z";
  const held = (over: Partial<StoreItem>): StoreItem => ({
    ...PAID,
    installed_version: "1.0.0",
    entitlement_expires_at: END,
    ...over,
  });

  it.each([
    // A hand-issued licence past its end date: its holder had no way to buy —
    // not in grace, and not afterwards either (lapsed is `expired`, never
    // `unlicensed`).
    ["grace, no subscription behind it", { entitlement_state: "grace" }, true],
    ["expired, no subscription behind it", { entitlement_state: "expired" }, true],
    ["grace, subscription was cancelled", { entitlement_state: "grace", auto: false }, true],
    ["expired, subscription was cancelled", { entitlement_state: "expired", auto: false }, true],
    // A subscription that still renews only needs its licence refreshed;
    // selling it again would bill the customer twice.
    ["grace, subscription still renews", { entitlement_state: "grace", auto: true }, false],
    ["expired, subscription still renews", { entitlement_state: "expired", auto: true }, false],
    // Buying ahead of the end date is how the holder avoids a gap.
    ["active with an end date, no subscription", { entitlement_state: "active" }, true],
    ["active, subscription renews", { entitlement_state: "active", auto: true }, false],
    // Restored through Manage subscription, never by a second subscription.
    ["active, subscription cancelled", { entitlement_state: "active", auto: false }, false],
    // Nothing to buy ahead of: there is no end date.
    ["active and perpetual", { entitlement_state: "active", perpetual: true }, false],
    ["free", { entitlement_state: "free" }, false],
  ] as const)("%s", (_label, shape, expected) => {
    const { auto, perpetual, ...rest } = shape as {
      entitlement_state: StoreItem["entitlement_state"];
      auto?: boolean;
      perpetual?: boolean;
    };
    const item = held({
      ...rest,
      ...(auto === undefined ? {} : { entitlement_auto_renew: auto }),
      ...(perpetual ? { entitlement_expires_at: null } : {}),
    });
    expect(canBuy(item, null)).toBe(expected);
  });

  it("reads an explicit null renewal flag like an absent one", () => {
    // The backend sends `null`, not a missing key, for a licence that says
    // nothing about renewal.
    expect(canBuy(held({ entitlement_state: "active", entitlement_auto_renew: null }), null)).toBe(
      true,
    );
    expect(canBuy(held({ entitlement_state: "grace", entitlement_auto_renew: null }), null)).toBe(
      true,
    );
  });

  it("keeps Buy for a trial in every state, whatever its renewal flag says", () => {
    for (const entitlement_state of ["active", "grace", "expired"] as const) {
      const trial = held({ entitlement_state, entitlement_trial: true });
      expect(canBuy(trial, null)).toBe(true);
      expect(canBuy({ ...trial, entitlement_auto_renew: true }, null)).toBe(true);
      expect(canBuy({ ...trial, entitlement_auto_renew: false }, null)).toBe(true);
    }
  });

  it("still needs a payment link, a paid listing and no claim in flight", () => {
    const lapsed = held({ entitlement_state: "grace" });
    expect(canBuy({ ...lapsed, payment_link: "" }, null)).toBe(false);
    expect(canBuy({ ...lapsed, free: true }, null)).toBe(false);
    expect(canBuy(lapsed, lapsed.key)).toBe(false);
    expect(canBuy(lapsed, "another-ext")).toBe(true);
  });

  it("never offers a second trial to an instance that held an entitlement", () => {
    // A no-card trial is for somebody who has not had the extension yet.
    const withTrial = { trial_link: "https://buy.test/trial" };
    expect(canTrial(held({ ...withTrial, entitlement_state: "grace" }), null)).toBe(false);
    expect(canTrial(held({ ...withTrial, entitlement_state: "expired" }), null)).toBe(false);
    expect(canTrial(held({ ...withTrial, entitlement_state: "active" }), null)).toBe(false);
  });

  it("puts Buy on the tile of a lapsed, installed extension", () => {
    expect(tileActions(held({ entitlement_state: "grace" }), null)).toEqual(["buy"]);
    expect(tileActions(held({ entitlement_state: "grace", update_available: true }), null)).toEqual(
      ["buy", "install"],
    );
  });
});

describe("isUpdate", () => {
  it("is false for an extension that is not installed", () => {
    // Nothing to update FROM: a plain Install downloads whatever the
    // catalogue publishes. The backend never sets the flag without an
    // installed version, and the label must not depend on it doing so.
    expect(isUpdate({ ...PAID, installed_version: null, update_available: true })).toBe(false);
  });

  it("is true only when an installed extension has a newer catalogue version", () => {
    expect(isUpdate({ ...PAID, installed_version: "1.0.0", update_available: true })).toBe(true);
    expect(isUpdate({ ...PAID, installed_version: "1.0.0", update_available: false })).toBe(false);
  });

  it("is never true for a service listing, whatever the catalogue says", () => {
    expect(
      isUpdate({ ...PAID, service: true, installed_version: "1.0.0", update_available: true }),
    ).toBe(false);
  });
});

describe("a second billing plan", () => {
  const MONTHLY = { ...PAID, monthly_payment_link: "https://buy.test/pl_month" };

  it("is offered only when the catalogue carries the second link", () => {
    expect(canBuyMonthly(MONTHLY, null)).toBe(true);
    expect(canBuyMonthly(PAID, null)).toBe(false);
  });

  it("never applies where a plain Buy would not", () => {
    // licensed, free, or mid-claim — the monthly plan is Buy plus a link,
    // never a way around the rules Buy already answers
    expect(canBuyMonthly({ ...MONTHLY, entitlement_state: "active" }, null)).toBe(false);
    expect(canBuyMonthly({ ...MONTHLY, free: true }, null)).toBe(false);
    expect(canBuyMonthly(MONTHLY, MONTHLY.key)).toBe(false);
  });

  it("does NOT become a third tile action", () => {
    // The tile shows at most two buttons; a plan choice is not worth
    // evicting Try free or Install, so it lives in the drawer.
    expect(tileActions(MONTHLY, null)).toEqual(tileActions(PAID, null));
  });
});

describe("licensingRelevant", () => {
  const FREE_ITEM: StoreItem = { ...PAID, key: "f-ext", free: true, payment_link: "", price: "Free" };
  const LICENSE: LicenseInfo = {
    licensee: "Acme",
    customer_id: "c1",
    grace_days: 30,
    entitlements: [],
  };
  const ext = (state: ExtensionInfo["entitlement"]["state"]): ExtensionInfo => ({
    key: `ext-${state}`,
    name: "Ext",
    version: "1.0.0",
    status: "installed",
    enabled: true,
    capabilities: [],
    entitlement: { state },
  });
  const catalog = (items: StoreItem[]): StoreCatalog => ({
    configured: true,
    reachable: true,
    store_url: "https://store.test",
    items,
  });

  it("is true whenever a licence is installed, even with nothing else", () => {
    expect(licensingRelevant(LICENSE, [], null)).toBe(true);
    expect(licensingRelevant(LICENSE, [ext("free")], catalog([FREE_ITEM]))).toBe(true);
  });

  it.each(["active", "grace", "expired", "unlicensed"] as const)(
    "is true when an installed extension is %s",
    (state) => {
      expect(licensingRelevant(null, [ext("free"), ext(state)], catalog([FREE_ITEM]))).toBe(true);
    },
  );

  it("is true when a non-free listing has a payment link", () => {
    expect(licensingRelevant(null, [], catalog([FREE_ITEM, PAID]))).toBe(true);
  });

  it("is true when a non-free listing has only a monthly payment link", () => {
    const monthly = { ...PAID, payment_link: "", monthly_payment_link: "https://buy.test/m" };
    expect(licensingRelevant(null, [], catalog([monthly]))).toBe(true);
  });

  it("is true when a non-free listing has only a trial link", () => {
    const trial = { ...PAID, payment_link: "", trial_link: "https://buy.test/trial" };
    expect(licensingRelevant(null, [], catalog([trial]))).toBe(true);
  });

  it("is true for a non-free service listing", () => {
    const service = { ...PAID, payment_link: "", service: true };
    expect(licensingRelevant(null, [], catalog([service]))).toBe(true);
  });

  it("is false for a non-free listing with nothing to buy it with", () => {
    // No link and not a service: there is no purchase on offer.
    expect(licensingRelevant(null, [], catalog([{ ...PAID, payment_link: "" }]))).toBe(false);
  });

  it("is false with no licence, only free extensions and an all-free catalogue", () => {
    expect(licensingRelevant(null, [ext("free")], catalog([FREE_ITEM]))).toBe(false);
  });

  it("counts self-built, third-party and community extensions as nothing to license", () => {
    const origin = (o: ExtensionInfo["origin"], publisher: string | null): ExtensionInfo => ({
      ...ext("free"),
      key: `${o}-ext`,
      origin: o,
      publisher,
    });
    expect(
      licensingRelevant(
        null,
        [origin("local", null), origin("publisher", "bob"), origin("community", "alice")],
        catalog([FREE_ITEM]),
      ),
    ).toBe(false);
  });

  it("is false when the catalogue is empty, unloaded or unreachable", () => {
    expect(licensingRelevant(null, [ext("free")], null)).toBe(false);
    expect(licensingRelevant(null, [], catalog([]))).toBe(false);
    expect(
      licensingRelevant(null, [], { ...catalog([]), reachable: false, reason: "offline" }),
    ).toBe(false);
  });

  it("ignores a stray payment, trial or service flag on a free listing", () => {
    // Pinned: canBuy / canTrial refuse a free listing, so there is no
    // purchase to talk about whatever links it still carries.
    const stray: StoreItem = {
      ...FREE_ITEM,
      payment_link: "https://buy.test/pl_stray",
      monthly_payment_link: "https://buy.test/m",
      trial_link: "https://buy.test/t",
      service: true,
    };
    expect(licensingRelevant(null, [ext("free")], catalog([stray]))).toBe(false);
  });
});

describe("showFreeLabel", () => {
  it("shows the label only while licensing is relevant", () => {
    expect(showFreeLabel(true)).toBe(true);
    expect(showFreeLabel(false)).toBe(false);
  });
});

describe("storeFilterTags", () => {
  const TAGS = ["free", "commercial", "governance", "strategy"];

  it("keeps every tag, in order, while licensing is relevant", () => {
    expect(storeFilterTags(TAGS, true)).toEqual(TAGS);
  });

  it("drops only the free tag while licensing is not relevant", () => {
    expect(storeFilterTags(TAGS, false)).toEqual(["commercial", "governance", "strategy"]);
  });

  it("returns a copy, never the array it was given", () => {
    const tags = ["free", "governance"];
    const out = storeFilterTags(tags, true);
    out.push("x");
    expect(tags).toEqual(["free", "governance"]);
  });

  it("leaves a list without the free tag as it is", () => {
    expect(storeFilterTags(["governance"], false)).toEqual(["governance"]);
    expect(storeFilterTags([], false)).toEqual([]);
  });
});

describe("showPrice", () => {
  it("hides a free listing's price only while the Free label is hidden", () => {
    expect(showPrice({ free: true }, false)).toBe(false);
    expect(showPrice({ free: true }, true)).toBe(true);
  });

  it("always shows the price of a listing that is not free", () => {
    expect(showPrice({ free: false }, false)).toBe(true);
    expect(showPrice({}, false)).toBe(true);
    expect(showPrice({ free: false }, true)).toBe(true);
  });
});

describe("installsWithoutLicence", () => {
  it("is true for a free listing whatever its entitlement says", () => {
    expect(installsWithoutLicence({ ...PAID, free: true })).toBe(true);
  });

  it.each([
    ["free", true],
    ["active", true],
    ["grace", true],
    ["expired", false],
    ["unlicensed", false],
  ] as const)("reads the entitlement %s as %s", (state, expected) => {
    expect(installsWithoutLicence({ ...PAID, entitlement_state: state })).toBe(expected);
  });
});

describe("pendingStoreUpdates", () => {
  const catalog = (items: StoreItem[], reachable = true): StoreCatalog => ({
    configured: true,
    reachable,
    store_url: "https://store.test",
    items,
  });
  const update = (key: string, over: Partial<StoreItem> = {}): StoreItem => ({
    ...PAID,
    key,
    version: "1.1.0",
    installed_version: "1.0.0",
    update_available: true,
    entitlement_state: "free",
    ...over,
  });

  it("splits the pending updates by whether they need a license first, in order", () => {
    const alpha = update("alpha");
    const beta = update("beta", { entitlement_state: "expired" });
    const gamma = update("gamma", { entitlement_state: "active" });
    expect(pendingStoreUpdates(catalog([alpha, beta, gamma]))).toEqual({
      runnable: [alpha, gamma],
      needsLicence: [beta],
    });
  });

  it("leaves out what is current, not installed, or a service", () => {
    expect(
      pendingStoreUpdates(
        catalog([
          update("current", { update_available: false }),
          update("absent", { installed_version: null }),
          update("service", { service: true }),
        ]),
      ),
    ).toEqual({ runnable: [], needsLicence: [] });
  });

  it("offers nothing without a reachable catalogue", () => {
    const none = { runnable: [], needsLicence: [] };
    expect(pendingStoreUpdates(null)).toEqual(none);
    expect(pendingStoreUpdates(catalog([update("alpha")], false))).toEqual(none);
  });
});
