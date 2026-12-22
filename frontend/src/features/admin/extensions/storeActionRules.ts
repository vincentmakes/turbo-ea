/**
 * When each store action applies.
 *
 * Pure predicates, in their own module so the tile and the drawer share one
 * answer: the tile shows exactly one action and the drawer shows all of them,
 * and "a trialing customer may still convert" is precisely the kind of rule
 * that drifts when it is written twice.
 */
import type { ExtensionInfo, LicenseInfo, StoreCatalog, StoreItem } from "./types";

export function canTrial(item: StoreItem, claimingKey: string | null): boolean {
  return (
    !item.free &&
    Boolean(item.trial_link) &&
    item.entitlement_state === "unlicensed" &&
    claimingKey !== item.key
  );
}

/**
 * Is there anything left to buy for this item?
 *
 * The question is not "does the instance hold an entitlement" but "is the
 * item covered by a subscription that renews itself". Only the second one
 * means there is nothing to sell: a licence issued by hand (an evaluation, an
 * offline licence) carries an end date and no subscription behind it, and
 * its holder could not buy at all while the rule read "unlicensed or trial" —
 * not before the end date, not in grace, and not after it either, since a
 * lapsed entitlement is `expired`, never `unlicensed`.
 *
 * `entitlement_auto_renew` is what tells the cases apart: `true` on a live
 * subscription, `false` on one cancelled at period end, and absent on a
 * licence no subscription stands behind.
 */
export function needsPurchase(item: StoreItem): boolean {
  // Unlicensed, or on a trial (active or expired) — a trialing customer
  // converts in-product; the claim flow replaces the trial entitlement with
  // the paid one automatically.
  if (item.entitlement_state === "unlicensed" || item.entitlement_trial) return true;
  if (item.entitlement_state === "grace" || item.entitlement_state === "expired") {
    // Lapsed. A subscription that still renews only needs its licence
    // refreshed (Installed → Renew); selling it again would bill twice.
    return item.entitlement_auto_renew !== true;
  }
  if (item.entitlement_state === "active") {
    // Still running, with an end date and no subscription behind it: buying
    // ahead of that date is how the holder avoids a gap. A subscription
    // cancelled at period end (`false`) is restored through Manage
    // subscription, never by a second one; a perpetual licence has no end.
    return item.entitlement_auto_renew == null && Boolean(item.entitlement_expires_at);
  }
  return false;
}

export function canBuy(item: StoreItem, claimingKey: string | null): boolean {
  return (
    !item.free && Boolean(item.payment_link) && needsPurchase(item) && claimingKey !== item.key
  );
}

/**
 * Is a second, monthly billing plan on offer?
 *
 * The yearly plan is `payment_link` and stays the default everywhere — it is
 * the discounted one, and the only one every listing has. A listing that also
 * sells monthly carries `monthly_payment_link`, and then the buyer picks.
 *
 * Deliberately NOT a tile action: the tile shows at most two buttons (see
 * `tileActions`), and a plan choice is not worth evicting Install or Try
 * free. The drawer, which shows everything, is where the two plans sit.
 */
export function canBuyMonthly(item: StoreItem, claimingKey: string | null): boolean {
  return canBuy(item, claimingKey) && Boolean(item.monthly_payment_link);
}

/**
 * A service listing has nothing to install — the purchase is confirmed by the
 * licence that reaches the instance, so neither Install nor Update ever
 * applies to it, whatever the catalogue says about versions.
 */
export function canInstall(item: StoreItem): boolean {
  if (item.service) return false;
  return !item.installed_version || item.update_available;
}

/**
 * Is this button an *update* rather than a first install?
 *
 * Only ever true for something already installed. A catalogue item that is
 * not installed always offers a plain **Install**, which downloads whatever
 * version the catalogue currently publishes — there is no older version to
 * update from, so labelling it "Update to X" describes an act the admin has
 * not performed. The backend agrees (`store_update_available` requires an
 * installed version), but the label read `update_available` alone, so a
 * catalogue that ever set the flag on an uninstalled item would say Update.
 */
export function isUpdate(item: StoreItem): boolean {
  if (item.service) return false;
  return Boolean(item.installed_version) && item.update_available;
}

/**
 * May this item be downloaded and applied without asking for a license first?
 *
 * Free listings, and anything already covered: a grace period still runs.
 * Everything else stops on the license dialog before the download starts.
 */
export function installsWithoutLicence(item: StoreItem): boolean {
  return Boolean(item.free) || ["free", "active", "grace"].includes(item.entitlement_state);
}

/**
 * The store updates waiting on this instance, split by whether "Update all"
 * can run them unattended. `needsLicence` is shown, never run: the license
 * dialog is a question, and the batch asks none.
 *
 * Nothing is pending while the catalogue is unreachable, since there is
 * nowhere to download from. Community-library updates are not store items and
 * are never part of this: each one always stops on its own preview.
 */
export function pendingStoreUpdates(catalog: StoreCatalog | null): {
  runnable: StoreItem[];
  needsLicence: StoreItem[];
} {
  const updates = catalog?.reachable ? catalog.items.filter(isUpdate) : [];
  return {
    runnable: updates.filter(installsWithoutLicence),
    needsLicence: updates.filter((item) => !installsWithoutLicence(item)),
  };
}

/**
 * The actions a compact tile shows, in render order.
 *
 * At most two — a third does not fit at this width, and a tile with three
 * equal-weight buttons has no primary action at all. Which two depends on
 * what is actually on offer:
 *
 * - **A trial is available** → *Try free* and *Buy*. A no-card trial is the
 *   strongest path for someone who has not bought yet, so it earns the slot;
 *   Install drops to the drawer because on an unlicensed paid item it only
 *   serves somebody who already holds a licence file.
 * - **Otherwise** → *Buy* and *Install*. Buy is the revenue path, Install is
 *   how that licence-file holder reaches the paste dialog.
 *
 * The demo, and whichever of these lost its slot, are one click away in the
 * drawer — nothing becomes unreachable.
 */
export type TileAction = "trial" | "buy" | "install";

export function tileActions(item: StoreItem, claimingKey: string | null): TileAction[] {
  const trial = canTrial(item, claimingKey);
  const actions: TileAction[] = [];
  if (trial) actions.push("trial");
  if (canBuy(item, claimingKey)) actions.push("buy");
  if (!trial && canInstall(item)) actions.push("install");
  return actions;
}


/**
 * Does licensing matter on this instance right now?
 *
 * Store extensions are free, so most instances hold no licence and need
 * none; the page only talks about licences and buying when one of these is
 * true:
 *
 * - a licence is installed (it can lapse, be renewed or be removed);
 * - an installed extension needs one — any entitlement state but `free`;
 * - the catalogue offers something one pays for: a non-free listing with a
 *   payment or trial link, or a non-free service.
 *
 * A `free` listing never counts, even with a stray payment link: `canBuy` and
 * `canTrial` refuse it too, so there is no purchase on offer to talk about.
 * An unconfigured, unreachable or not-yet-loaded catalogue (`null`, or no
 * items) adds nothing — it answers from the licence and the installed rows.
 */
export function licensingRelevant(
  license: LicenseInfo | null,
  extensions: readonly ExtensionInfo[],
  catalog: StoreCatalog | null,
): boolean {
  if (license) return true;
  if (extensions.some((ext) => ext.entitlement.state !== "free")) return true;
  return (catalog?.items ?? []).some(
    (item) =>
      !item.free &&
      (Boolean(item.payment_link) ||
        Boolean(item.monthly_payment_link) ||
        Boolean(item.trial_link) ||
        Boolean(item.service)),
  );
}

/**
 * Should the "Free" label show?
 *
 * "Free" says something only beside something that is not free. With every
 * store extension free and every self-built one free, a label on every row
 * and every tile is noise, so it follows the same verdict as the licence
 * prompts: pass `licensingRelevant(...)` and the label is back on its own the
 * moment a licence is installed, an installed extension needs one or the
 * catalogue sells something. It covers the `free` entitlement state of
 * `EntitlementChip`, the store tile's and the detail dialog's Free chip, and
 * the `free` filter pill. Every other entitlement state always shows.
 */
export function showFreeLabel(licensing: boolean): boolean {
  return licensing;
}

/** The commercial-model tag the catalogue gives every free listing. */
export const FREE_TAG = "free";

/**
 * The tags the store's filter bar offers (and applies), given the licensing
 * verdict: without licensing every listing is free, so a `free` pill would be
 * a filter that matches everything — it is dropped with the other Free labels.
 */
export function storeFilterTags(tags: readonly string[], licensing: boolean): string[] {
  return showFreeLabel(licensing) ? [...tags] : tags.filter((tag) => tag !== FREE_TAG);
}

/**
 * Should a listing's catalogue price text show?
 *
 * For a free listing the catalogue's price is its own way of saying "Free"
 * (in whatever words, unlocalized), so it follows the label: hidden while
 * `showFree` is false. Decided on `item.free`, never on the text. A listing
 * that is not free always shows its price.
 */
export function showPrice(item: Pick<StoreItem, "free">, showFree: boolean): boolean {
  return !item.free || showFree;
}
