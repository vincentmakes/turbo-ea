/**
 * Pure helpers for organisations a step inherits from its pool or lane —
 * shared by the chips (`InheritedOrgChips`) and the Process × Organization
 * report. No React, no API client: the account-less portal imports it too.
 */
import type { InheritedOrgLike } from "@/types";

/** The `bpm` i18n key (and its interpolation) for "inherited from …". */
export function inheritedFromKey(
  fromType: InheritedOrgLike["from_type"],
  fromName: string | null | undefined,
): { key: string; name?: string } {
  const name = fromName?.trim() || undefined;
  if (fromType === "lane") {
    return name ? { key: "inherited.fromLane", name } : { key: "inherited.fromUnnamedLane" };
  }
  if (fromType === "participant") {
    return name ? { key: "inherited.fromPool", name } : { key: "inherited.fromUnnamedPool" };
  }
  return name ? { key: "inherited.fromContainer", name } : { key: "inherited.fromAnyContainer" };
}

/** The translated "Inherited from lane Sales" text. */
export function inheritedFromText(
  t: (key: string, options?: { name?: string }) => string,
  fromType: InheritedOrgLike["from_type"],
  fromName: string | null | undefined,
): string {
  const { key, name } = inheritedFromKey(fromType, fromName);
  return t(`bpm:${key}`, { name });
}
