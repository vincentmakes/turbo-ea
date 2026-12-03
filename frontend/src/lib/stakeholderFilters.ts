/**
 * The Stakeholders filter (discussion #1481): "role X is held by one of these
 * people", the ONE definition of the rule for every filter block — the
 * reports' shared `CardFilterSection`, the PPM board, and later the web portals
 * and the inventory.
 *
 * A filter is `Record<roleKey, userId[]>`: OR within a role, AND across roles.
 * `"__empty__"` (`EMPTY_FILTER_KEY` in `components/FilterSelect.tsx`) means
 * "nobody holds this role"; a pick list may mix it with ids.
 *
 * A pick is applied, counted and described only for a role the payload carried
 * (`stakeholder_roles`, the "applicable" set). A payload without
 * `stakeholder_roles` — a reader without `stakeholders.view` — makes no pick
 * applicable, so a saved report or link with a stakeholder filter never
 * narrows out of sight. This mirrors the `attrConditions` / `kindByKey` rule.
 *
 * A LEAF module: no React, no API client, no feature imports. Role labels are
 * resolved by the caller (`useTypeLabel()`), never with `.key` as fallback.
 */

import type { MetamodelTranslations } from "@/types";

/** The "nobody holds this role" pick; the same string as `EMPTY_FILTER_KEY`. */
export const STAKEHOLDER_EMPTY_KEY = "__empty__";

/** Picks per role key: user ids, possibly with `STAKEHOLDER_EMPTY_KEY`. */
export type StakeholderFilters = Record<string, string[]>;

/** Who holds which role on one card: role key → user ids. */
export type StakeholderHolders = Record<string, string[]>;

/** A role as the payload's `stakeholder_roles` lists it. */
export interface StakeholderRoleDef {
  key: string;
  label: string;
  translations?: MetamodelTranslations;
}

/** A person as the payload's `stakeholder_people` lists it. */
export interface StakeholderPerson {
  id: string;
  display_name: string;
}

/** One Stakeholders facet: a role and the people offered for it. */
export interface StakeholderFacet {
  roleKey: string;
  /** The payload's role, for the caller to label with `useTypeLabel()`. */
  role: StakeholderRoleDef;
  options: { key: string; label: string }[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  if (!v || Array.isArray(v)) return false;
  // Stryker disable next-line ConditionalExpression: equivalent for its one caller, sanitizeStakeholderFilters: a truthy primitive has no own entries holding an array, so it sanitises to {} either way
  return typeof v === "object";
}

/**
 * The list a role-keyed record holds for `role`, or `[]` — read as an OWN
 * property only. A role key is admin data and may be an `Object.prototype`
 * member (`constructor`, `toString`, `valueOf` all fit the key pattern), so a
 * plain `record[role]` would hand back a function for a role nobody picked.
 */
export function roleList(
  record: Readonly<Record<string, readonly string[]>> | null | undefined,
  role: string,
): readonly string[] {
  return record && Object.prototype.hasOwnProperty.call(record, role) ? record[role] : [];
}

/**
 * Stored or linked input as a filter: non-object input is `{}`, non-string
 * values are dropped, and a role left with no pick is dropped. A `__proto__`
 * entry (an own key after `JSON.parse`) is no role — no role key can start
 * with `_` — and assigning it would re-parent the result, so it is dropped.
 */
export function sanitizeStakeholderFilters(input: unknown): StakeholderFilters {
  if (!isRecord(input)) return {};
  const out: StakeholderFilters = {};
  for (const [role, vals] of Object.entries(input)) {
    if (role === "__proto__" || !Array.isArray(vals)) continue;
    const ids = vals.filter((x): x is string => typeof x === "string");
    if (ids.length > 0) out[role] = ids;
  }
  return out;
}

/**
 * The applicable role keys of a payload: its `stakeholder_roles`, or
 * `undefined` when it carried none (nothing then applies).
 */
export function stakeholderRoleKeys(
  roles: readonly StakeholderRoleDef[] | null | undefined,
): ReadonlySet<string> | undefined {
  return roles ? new Set(roles.map((r) => r.key)) : undefined;
}

/** The picks that apply: roles in `applicable` holding at least one pick. */
export function appliedStakeholderFilters(
  picks: StakeholderFilters | null | undefined,
  applicable: ReadonlySet<string> | null | undefined,
): [string, string[]][] {
  if (!picks || !applicable) return [];
  return Object.entries(picks).filter(([role, ids]) => applicable.has(role) && ids.length > 0);
}

/**
 * Whether a card with `holders` passes the stakeholder picks. A role not in
 * `applicable` is skipped; no `applicable` set at all narrows nothing.
 */
export function matchesStakeholderFilters(
  holders: StakeholderHolders | null | undefined,
  picks: StakeholderFilters | null | undefined,
  applicable: ReadonlySet<string> | null | undefined,
): boolean {
  for (const [role, ids] of appliedStakeholderFilters(picks, applicable)) {
    const held = roleList(holders, role);
    if (held.length === 0 && ids.includes(STAKEHOLDER_EMPTY_KEY)) continue;
    if (held.some((id) => ids.includes(id))) continue;
    return false;
  }
  return true;
}

/** How many picks apply, for a filter count chip. */
export function countStakeholderPicks(
  picks: StakeholderFilters | null | undefined,
  applicable: ReadonlySet<string> | null | undefined,
): number {
  return appliedStakeholderFilters(picks, applicable).reduce((n, [, ids]) => n + ids.length, 0);
}

/**
 * Whether any pick is present at all, whatever the payload carries: what a
 * caller checks before it has the payload, to know it must fetch one.
 */
export function hasStakeholderPicks(picks: StakeholderFilters | null | undefined): boolean {
  return !!picks && Object.values(picks).some((ids) => ids.length > 0);
}

/**
 * One facet per payload role, offering the people who hold that role on at
 * least one of `items`, sorted by label. A picked person no longer among the
 * holders is still offered, so the pick can be seen and removed: labelled by
 * their display name when `people` knows them, otherwise by
 * `noLongerAssigned` — never by a raw id.
 */
export function buildStakeholderFacets(input: {
  roles: readonly StakeholderRoleDef[] | null | undefined;
  people: readonly StakeholderPerson[] | null | undefined;
  items: readonly { stakeholders?: StakeholderHolders | null }[];
  picks?: StakeholderFilters | null;
  noLongerAssigned: string;
}): StakeholderFacet[] {
  const { roles, people, items, picks, noLongerAssigned } = input;
  if (!roles) return [];
  const names = new Map(people?.map((p) => [p.id, p.display_name]));
  const byLabel = (a: { label: string; key: string }, b: { label: string; key: string }) =>
    a.label.localeCompare(b.label) || a.key.localeCompare(b.key);
  return roles.map((role) => {
    const holders = new Set<string>();
    for (const item of items) {
      for (const id of roleList(item.stakeholders, role.key)) holders.add(id);
    }
    const options = [...holders]
      .filter((id) => names.has(id))
      .map((id) => ({ key: id, label: names.get(id) as string }))
      .sort(byLabel);
    const offered = new Set(options.map((o) => o.key));
    const stale = roleList(picks, role.key)
      .filter((id) => id !== STAKEHOLDER_EMPTY_KEY && !offered.has(id))
      .map((id) => ({ key: id, label: names.get(id) ?? noLongerAssigned }));
    return { roleKey: role.key, role, options: [...options, ...stale] };
  });
}

/**
 * The picks of `picks` for roles no facet offers (a role archived since, or
 * every role for a reader the payload carried no roles for): picks a filter
 * block cannot show, though they may still apply elsewhere (a portal preset
 * is applied by the server literally).
 */
export function unshownStakeholderPicks(
  picks: StakeholderFilters,
  facets: readonly { roleKey: string }[],
): StakeholderFilters {
  const shown = new Set(facets.map((f) => f.roleKey));
  return Object.fromEntries(
    Object.entries(picks).filter(([role, ids]) => ids.length > 0 && !shown.has(role)),
  );
}
