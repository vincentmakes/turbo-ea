/**
 * Shared types for the Extensions admin page and its store components.
 *
 * These live beside the feature rather than in `src/types/index.ts` because
 * they describe one page's API payloads and nothing else consumes them;
 * moving eight interfaces into the global barrel would be churn with no
 * reader. They were previously inline in `ExtensionsAdmin.tsx` — the store
 * tile and its detail drawer both need them, so they moved up one level.
 */

export interface EntitlementInfo {
  state: "active" | "grace" | "expired" | "unlicensed" | "free";
  expires_at?: string | null;
  grace_until?: string | null;
  // Whether the backing store subscription renews at period end; null/absent
  // on manual/offline licenses and licenses issued before the flag existed.
  auto_renew?: boolean | null;
  // Store-issued trial entitlement — no grace window, labelled "Trial".
  trial?: boolean | null;
}

export interface ExtensionInfo {
  key: string;
  name: string;
  version: string;
  status: string;
  enabled: boolean;
  capabilities: string[];
  last_error?: string | null;
  entitlement: EntitlementInfo;
  // Same-origin URL of the bundle's own logo artwork, when it ships one.
  // Available for a disabled or unlicensed extension too — artwork is not
  // code, and the Installed tab lists both.
  logo_url?: string | null;
  // Who signed the bundle: the vendor (store extensions), this instance's
  // own unnamed operator key (a self-built `local-*` extension), a named
  // publisher trusted here (`local-<publisher>--*`), or the community
  // library's key (`community-*`). Everything but vendor is always `free`.
  // Optional so an older backend still type-checks; absent = vendor.
  origin?: ExtensionOrigin;
  // The publisher's name for the `publisher` and `community` origins.
  publisher?: string | null;
  // Set when the community library has withdrawn this extension (read from
  // the cached index). Informational: nothing is disabled by it.
  revoked?: { reason: string } | null;
  // Third-party extensions only: false while the publisher is not trusted
  // here, so the extension is not loaded at the next backend start. Null for
  // every other origin; absent from an older backend.
  publisher_trusted?: boolean | null;
}

export type ExtensionOrigin = "vendor" | "local" | "publisher" | "community";

export interface LicenseInfo {
  licensee: string;
  customer_id: string;
  grace_days: number;
  entitlements: {
    extension_key: string;
    expires_at?: string | null;
    auto_renew?: boolean | null;
  }[];
  uploaded_at?: string | null;
  // Why the stored license is not in effect (bound to another instance,
  // failed verification) — null/absent when everything is fine.
  problem?: string | null;
  // True when the subscription can be managed via the store billing portal
  // (store-issued license). The credential itself never reaches the browser.
  store_managed?: boolean;
}

export interface InstallReport {
  dry_run?: boolean;
  sections?: {
    sheet: string;
    created: number;
    updated: number;
    skipped: number;
    conflict: number;
    failed: number;
    errors: string[];
  }[];
  totals?: {
    created: number;
    updated: number;
    skipped: number;
    conflict: number;
    failed: number;
  };
  downgrade?: { from: string; to: string };
  /**
   * Release notes for the bundle being previewed, read out of its signed
   * CHANGELOG.md. Stamped for every bundle — for a code-only extension the
   * rest of this preview is empty, so it is the only thing the confirm step
   * can show. `from_version` is null on a first install.
   */
  changelog?: ExtensionNotes;
}

/** Resolved release notes for one extension version. */
export interface ExtensionNotes {
  key?: string;
  version: string;
  from_version?: string | null;
  /** Keep-a-Changelog markdown, or "" when no source had anything. */
  notes: string;
  /** Which source answered: "store", "bundle", or "none". */
  source: string;
  /** The store listing's page with the complete changelog, when the store answered. */
  changelog_url?: string | null;
}

export interface ExtensionInstall {
  id: string;
  filename: string;
  status: string;
  extension_key?: string | null;
  extension_version?: string | null;
  diff?: InstallReport | null;
  result?: InstallReport | null;
  error_message?: string | null;
}

export interface StoreItem {
  key: string;
  name: string;
  description: string;
  long_description?: string;
  price: string;
  payment_link: string;
  // Optional no-card trial checkout link; opened through the same
  // claim-token flow as payment_link.
  trial_link?: string;
  // A SECOND billing plan: the same listing sold monthly beside the
  // yearly payment_link. Present only when the catalogue offers both.
  monthly_payment_link?: string;
  demo_url?: string;
  homepage?: string;
  license?: string;
  license_url?: string;
  screenshots?: string[];
  // Absolute, same-origin store URL of the listing's logo. Shown before the
  // extension is installed, when there is no bundle on disk to read one from.
  logo?: string;
  // Category slugs; the first is the commercial-model tag ("free"/"commercial")
  // the catalogue derives at publish time, the rest are topical.
  tags?: string[];
  // Store section slug. The vocabulary, its order and the labels are
  // STORE_CATEGORIES / storeCategories.ts on this side; a slug the catalogue
  // sends that this build does not know files under the trailing "Other"
  // section, so a newer catalogue never hides an item from an older core.
  category?: string;
  version: string;
  installed_version?: string | null;
  update_available: boolean;
  entitlement_state: EntitlementInfo["state"];
  // Entitlement is a trial (active or expired) — Buy stays visible so a
  // trialing customer can convert in-product.
  entitlement_trial?: boolean;
  // Expiry/renewal info for the item's entitlement chip ("Trial until …" /
  // "Renews on …") — present even for licensed-but-not-installed items.
  entitlement_expires_at?: string | null;
  entitlement_grace_until?: string | null;
  entitlement_auto_renew?: boolean | null;
  free?: boolean;
  // A service listing — sold and licensed like an extension (its key rides in
  // the licence, so the entitlement fields above apply) but with nothing to
  // download or install. The tile and the drawer offer Buy only, never
  // Install, and there is no version to show.
  service?: boolean;
}

export interface StoreCatalog {
  configured: boolean;
  reachable: boolean;
  // "blocked" = the store answered and refused us (bot protection, WAF, proxy);
  // "offline" = no route to it at all. Only the second one means air-gapped.
  reason?: "" | "blocked" | "offline";
  status_code?: number | null;
  store_url: string;
  items: StoreItem[];
}

/**
 * One entry of the community library (`GET /admin/extensions/community/catalog`).
 *
 * `data` entries are content and metamodel only (`community-<publisher>--*`,
 * signed by the community key); `code` entries are FULL extensions signed by
 * their author (`local-<publisher>--*`) — everything the SDK allows, possibly
 * no code at all — and install only once this instance trusts that author's
 * key. Never priced and never licensed.
 */
export type CommunityTier = "data" | "code";
export type PublisherTrust = "trusted" | "untrusted" | "key_mismatch";
/**
 * Where a trusted publisher's key comes from: a named entry in the server's
 * `EXTENSION_LOCAL_PUBLIC_KEYS`, or an administrator who trusted it on the
 * Extensions page.
 */
export type PublisherTrustSource = "server" | "app";

export interface CommunityItem {
  key: string;
  tier: CommunityTier;
  publisher: string;
  name: string;
  summary: string;
  description: string;
  version: string;
  core_min: string;
  capabilities: string[];
  size: number;
  published_at: string;
  installed_version: string | null;
  update_available: boolean;
  compatible: boolean;
  // Code entries only; null on data entries.
  publisher_trust: PublisherTrust | null;
  // Null while the publisher is not trusted; absent from an older backend.
  publisher_trust_source?: PublisherTrustSource | null;
  publisher_key: string | null;
  publisher_key_fingerprint: string | null;
  // `<publisher>=<publisher_key>`, the entry to add to EXTENSION_LOCAL_PUBLIC_KEYS.
  trust_line: string | null;
  source_url: string | null;
  report_url: string | null;
}

export interface CommunityCatalog {
  enabled: boolean;
  status: "ok" | "unreachable" | "invalid";
  stale: boolean;
  fetched_at: string | null;
  repo_url: string | null;
  data_tier_available: boolean;
  // Whether publishers can be trusted on this page
  // (`EXTENSION_IN_APP_PUBLISHER_TRUST`); absent from an older backend.
  in_app_trust?: boolean;
  items: CommunityItem[];
}

/** One row of `GET /admin/extensions/community/publishers`. */
export interface TrustedPublisher {
  publisher: string;
  fingerprint: string;
  source: PublisherTrustSource;
  // The name of who trusted it, as it was then; null for a server entry.
  trusted_by: string | null;
  trusted_at: string | null;
  // Installed extensions signed with this publisher's key.
  extensions: { key: string; name: string; version: string }[];
}

export interface TrustedPublisherList {
  in_app_trust: boolean;
  items: TrustedPublisher[];
}

export interface ClaimResult {
  status: "applied" | "pending";
  license?: LicenseInfo | null;
}

/** Cached result of the daily store-catalogue probe. */
export interface StoreCheckStatus {
  checked_at?: string | null;
  error?: string | null;
  seeded: boolean;
  known_count: number;
  pending_updates: Record<string, string>;
  enabled: boolean;
  last_new: number;
  last_updates: number;
  last_notified: number;
}

/** What an on-demand run of the probe found. */
export interface StoreCheckRun {
  configured: boolean;
  disabled?: boolean;
  new?: number;
  updates?: number;
  notified?: number;
  error?: string | null;
  checked_at?: string | null;
}

// The commercial-model tags always sort ahead of topical ones in the filter bar.
export const MODEL_TAGS = ["free", "commercial"];

// The store's sections, in display order. Labels are the i18n keys
// `extensions.store.category.<slug>`; grouping lives in storeCategories.ts.
// Services lead: an offering with nothing to install is sold directly by the
// people who make the platform, so it is the first thing the catalogue shows
// rather than a footnote after four sections of extensions. This array's
// order is the only thing that decides that — the storefront website mirrors
// it in its own list.
export const STORE_CATEGORIES = [
  "services",
  "strategy",
  "governance",
  "integrations",
  "regulations",
] as const;
// Where an item with no recognised category lands — always the last section.
export const OTHER_CATEGORY = "other";

export const ENTITLEMENT_COLOR: Record<
  EntitlementInfo["state"],
  "success" | "warning" | "error" | "default" | "info"
> = {
  active: "success",
  grace: "warning",
  expired: "error",
  unlicensed: "default",
  free: "info",
};

export const STATUS_COLOR: Record<string, "success" | "warning" | "error" | "default"> = {
  installed: "success",
  needs_restart: "warning",
  disabled: "default",
  failed: "error",
};

/**
 * The entitlement a catalogue item carries, in the shape the chip renders.
 *
 * A store item spreads its entitlement across four flat fields while an
 * installed extension nests one object; this is the single adapter between
 * them, so the tile and the drawer cannot drift apart.
 */
export function storeEntitlement(item: StoreItem): EntitlementInfo {
  return {
    state: item.entitlement_state,
    expires_at: item.entitlement_expires_at,
    grace_until: item.entitlement_grace_until,
    auto_renew: item.entitlement_auto_renew,
    trial: item.entitlement_trial,
  };
}
