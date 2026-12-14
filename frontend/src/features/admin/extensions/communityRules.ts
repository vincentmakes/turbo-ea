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
 * - `installed` — on this instance at the listed version: nothing to do.
 * - `key_mismatch` — a code entry whose publisher is trusted here with a
 *   different key: never installable from this page.
 * - `trust` — a code entry whose publisher is not trusted here yet: the
 *   operator has to add the key first. A code entry with no trust verdict at
 *   all is treated the same way, never as trusted.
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
  if (item.installed_version && !item.update_available) return "installed";
  if (item.tier === "code") {
    if (item.publisher_trust === "key_mismatch") return "key_mismatch";
    if (item.publisher_trust !== "trusted") return "trust";
  }
  if (!item.compatible) return "incompatible";
  return item.installed_version ? "update" : "install";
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
