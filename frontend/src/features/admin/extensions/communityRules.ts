/**
 * What the community library section shows, as pure functions.
 *
 * The tile, the detail dialog and the section share these answers, so "a
 * code extension from an untrusted publisher offers Trust publisher…, never
 * Install" is written once.
 */
import { ApiError } from "@/api/client";
import type { CommunityCatalog, CommunityItem } from "./types";

/**
 * The one action a community entry offers.
 *
 * - `installed` — on this instance at the listed version, and a code entry's
 *   publisher is trusted: nothing to do.
 * - `key_mismatch` — a code entry whose publisher is trusted here with a
 *   different key: never installable from this page.
 * - `trust` — a code entry whose publisher is not trusted here yet: the
 *   key has to be trusted first (how, `trustMode` says). A code entry with no trust verdict at
 *   all is treated the same way, never as trusted. An installed entry too:
 *   its extension is not loaded at the next restart unless the publisher is
 *   trusted again.
 * - `incompatible` — needs a newer Turbo EA.
 * - `update` / `install`.
 */
export type CommunityAction =
  | "installed"
  | "key_mismatch"
  | "trust"
  | "incompatible"
  | "update"
  | "install";

export function communityAction(item: CommunityItem): CommunityAction {
  if (item.tier === "code") {
    if (item.publisher_trust === "key_mismatch") return "key_mismatch";
    if (item.publisher_trust !== "trusted") return "trust";
  }
  if (item.installed_version && !item.update_available) return "installed";
  if (!item.compatible) return "incompatible";
  return item.installed_version ? "update" : "install";
}

/**
 * Whether trusting the entry's publisher goes on to install it: only when it
 * can run here and there is a version to install. Trusting the publisher of an
 * extension already installed at the listed version only trusts.
 */
export function installsAfterTrust(item: CommunityItem): boolean {
  return item.compatible && (!item.installed_version || item.update_available);
}

/** Lets a role trust or remove a community publisher's signing key. */
export const TRUST_PUBLISHERS_PERMISSION = "admin.trust_extension_publishers";

/**
 * How an untrusted publisher can be trusted from here.
 *
 * - `trust` — by this user, with the button.
 * - `ask_admin` — on this page, but by someone holding
 *   `TRUST_PUBLISHERS_PERMISSION`.
 * - `server` — only through the server setting: trusting on the page is
 *   switched off, or the backend is too old to know about it.
 */
export type TrustMode = "trust" | "ask_admin" | "server";

export function trustMode(
  catalog: Pick<CommunityCatalog, "in_app_trust"> | null | undefined,
  canTrust: boolean,
): TrustMode {
  if (!catalog?.in_app_trust) return "server";
  return canTrust ? "trust" : "ask_admin";
}

/**
 * What the section says above (or instead of) its tiles.
 *
 * - `hidden` — the feature is off (or not loaded): render nothing at all.
 * - `unavailable` — the index could not be read and there is no copy to
 *   show: a quiet one-line hint, not an error.
 * - `empty` — read fine, nothing published yet.
 * - `items` — tiles.
 */
export type CommunityView = "hidden" | "unavailable" | "empty" | "items";

export function communityView(catalog: CommunityCatalog | null | undefined): CommunityView {
  if (!catalog || !catalog.enabled) return "hidden";
  if (catalog.items.length > 0) return "items";
  return catalog.status === "ok" ? "empty" : "unavailable";
}

/** The `code` of a structured `{code, message}` refusal, or null for any other error. */
export function refusalCode(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null;
  const detail = err.detail as { code?: unknown } | null;
  return typeof detail?.code === "string" ? detail.code : null;
}

/**
 * The server's refusal text for a failed community install.
 *
 * The store install refuses with `detail` as a plain string, and the other
 * structured refusals on these routes send `{code, message}`; `ApiError`
 * already lifts either into `message`. A structured refusal that carries a
 * `code` but no `message` would otherwise read as a bare HTTP status, so it
 * names the code instead.
 */
export function refusalMessage(err: unknown, withCode: (code: string) => string): string {
  if (err instanceof ApiError) {
    const detail = err.detail as { code?: unknown; message?: unknown } | null;
    if (
      detail !== null &&
      typeof detail === "object" &&
      typeof detail.code === "string" &&
      typeof detail.message !== "string"
    ) {
      return withCode(detail.code);
    }
  }
  return err instanceof Error ? err.message : String(err);
}
