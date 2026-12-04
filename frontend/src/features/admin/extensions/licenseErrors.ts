import { ApiError } from "@/api/client";

/**
 * The entitlements a refused license would have dropped, or null when the
 * error is anything else.
 *
 * Applying a license REPLACES the active one, so the backend answers 409
 * `entitlement_downgrade` to one that omits entitlements the current license
 * still covers — to a pasted license and to a purchased one alike. Both
 * callers route that answer to the same confirmation.
 */
export function droppedEntitlements(e: unknown): string[] | null {
  if (!(e instanceof ApiError) || e.status !== 409) return null;
  const detail = e.detail as { code?: string; dropped?: string[] } | null;
  if (detail?.code !== "entitlement_downgrade") return null;
  return detail.dropped ?? [];
}
