/**
 * Pure helpers for organisations a step inherits from its pool or lane —
 * shared by the chips (`InheritedOrgChips`) and the Process × Organization
 * report. No React, no API client: the account-less portal imports it too.
 */

/** As much of an inherited organisation as any host carries. */
export interface InheritedOrgLike {
  /** Absent in a portal, which publishes names only. */
  id?: string;
  name: string;
  /** The pool's or lane's name, when it has one. */
  from_name?: string | null;
  /** Absent in a portal payload. */
  from_type?: "lane" | "participant" | null;
}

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
