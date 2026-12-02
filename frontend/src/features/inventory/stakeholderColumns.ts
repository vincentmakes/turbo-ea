/**
 * The Inventory's stakeholder role columns and Stakeholders facet ACROSS card
 * types (discussion #1481).
 *
 * Stakeholder roles are defined per card type, and the same role key (say
 * `responsible`) usually exists on many of them. With exactly one type
 * selected the grid keeps its own per-type role list; otherwise it offers the
 * UNION of the roles over the types in play — the selected types when several
 * are selected, every type the user may browse when none is — one column (and
 * one facet row) per role KEY, reusing the `stakeholder_<roleKey>` column id.
 *
 * Pure: no React, no API client. The role labels are resolved by the caller
 * with `useTypeLabel()`.
 */

import {
  appliedStakeholderFilters,
  matchesStakeholderFilters,
  type StakeholderFilters,
  type StakeholderHolders,
} from "@/lib/stakeholderFilters";
import { compareByRank, searchRank } from "@/lib/searchRank";
import type { StakeholderRef, StakeholderRoleOption } from "@/types";

/** `GET /metamodel/stakeholder-roles`: card type key → its active roles. */
export type RolesByType = Record<string, StakeholderRoleOption[]>;

/** One role key offered across several card types. */
export interface UnionStakeholderRole {
  key: string;
  /** The role as the first type (metamodel order) defining the key has it —
   *  the source of its label and description. */
  role: StakeholderRoleOption;
  /** Every type in play that defines the key, in metamodel order. */
  typeKeys: string[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

/**
 * The by-type answer, defensively: anything that is not an object of arrays
 * degrades to `{}` (no union columns), and a role without a string `key` and
 * `label` is dropped.
 */
export function parseRolesByType(raw: unknown): RolesByType {
  // Prototype-less: a type key is looked up by name, never inherited.
  const out: RolesByType = Object.create(null);
  if (!isRecord(raw)) return out;
  for (const [typeKey, roles] of Object.entries(raw)) {
    if (!Array.isArray(roles)) continue;
    const valid: StakeholderRoleOption[] = [];
    for (const r of roles) {
      if (!isRecord(r) || typeof r.key !== "string" || !r.key) continue;
      if (typeof r.label !== "string") continue;
      valid.push({
        key: r.key,
        label: r.label,
        description: typeof r.description === "string" ? r.description : null,
        ...(isRecord(r.translations)
          ? { translations: r.translations as StakeholderRoleOption["translations"] }
          : {}),
      });
    }
    out[typeKey] = valid;
  }
  return out;
}

/**
 * The card types whose roles are united, in metamodel order: the selected
 * types when SEVERAL are selected, otherwise (none selected) every type the
 * user may browse. Exactly one selected is the single-type mode and is not
 * handled here — callers do not reach this with one type.
 */
export function stakeholderTypesInPlay(
  selected: readonly string[],
  metamodelTypes: readonly { key: string }[],
  readableTypes: readonly { key: string }[],
): string[] {
  if (selected.length > 1) {
    const picked = new Set(selected);
    return metamodelTypes.filter((t) => picked.has(t.key)).map((t) => t.key);
  }
  return readableTypes.map((t) => t.key);
}

/**
 * The union of the role keys of `typeKeys` (in that order), each with the
 * role object of the first type defining it and the types that define it.
 * Ordered by first appearance: type order, then each type's own role order.
 */
export function unionStakeholderRoles(
  rolesByType: RolesByType,
  typeKeys: readonly string[],
): UnionStakeholderRole[] {
  const byKey = new Map<string, UnionStakeholderRole>();
  for (const typeKey of typeKeys) {
    for (const role of rolesOfType(rolesByType, typeKey)) {
      const entry = byKey.get(role.key);
      if (entry) {
        if (!entry.typeKeys.includes(typeKey)) entry.typeKeys.push(typeKey);
      } else {
        byKey.set(role.key, { key: role.key, role, typeKeys: [typeKey] });
      }
    }
  }
  return [...byKey.values()];
}

/** The roles `rolesByType` lists for one type — an own entry only. */
export function rolesOfType(rolesByType: RolesByType, typeKey: string): StakeholderRoleOption[] {
  return Object.prototype.hasOwnProperty.call(rolesByType, typeKey) ? rolesByType[typeKey] : [];
}

/**
 * Card type → the role keys that type defines, for every type in
 * `rolesByType` — not only the ones the user may browse or has selected: a
 * card readable through a stakeholder role can be of a type the user cannot
 * browse, and its row still shows (and filters on) the roles its type has.
 */
export function roleKeysByType(rolesByType: RolesByType): Map<string, ReadonlySet<string>> {
  return new Map(
    Object.keys(rolesByType).map((typeKey) => [
      typeKey,
      new Set(rolesOfType(rolesByType, typeKey).map((r) => r.key)),
    ]),
  );
}

/**
 * One card's stakeholder refs as `role → user ids`. With `typeRoles`, only the
 * roles the card's TYPE defines are kept: a leftover assignment of a role the
 * type no longer has is invisible to the inventory's column, facet and filter
 * alike. Prototype-less, so a role key such as `constructor` is just a key.
 */
export function stakeholderHolders(
  refs: readonly StakeholderRef[] | null | undefined,
  typeRoles?: ReadonlySet<string>,
): StakeholderHolders {
  const out: StakeholderHolders = Object.create(null);
  for (const s of refs ?? []) {
    if (typeRoles && !typeRoles.has(s.role)) continue;
    (out[s.role] ??= []).push(s.user_id);
  }
  return out;
}

/**
 * Whether a card passes the Stakeholders facet, given the role keys its TYPE
 * defines. Same rule as `matchesStakeholderFilters` (OR within a role, AND
 * across roles, only roles in `applicable`), with one addition for the
 * inventory, where several types share the grid: a pick on a role — people and
 * "(empty)" alike — only ever matches a card whose type defines the role. A
 * leftover assignment on a type without the role does not count.
 */
export function matchesInventoryStakeholders(
  holders: StakeholderHolders | null | undefined,
  picks: StakeholderFilters | null | undefined,
  applicable: ReadonlySet<string> | null | undefined,
  typeRoles: ReadonlySet<string>,
): boolean {
  for (const [role, ids] of appliedStakeholderFilters(picks, applicable)) {
    if (!typeRoles.has(role)) return false;
    if (!matchesStakeholderFilters(holders, { [role]: ids }, applicable)) return false;
  }
  return true;
}

/** The options of one facet narrowed and ranked by the raw search input. */
export function rankFacetOptions(
  options: readonly { key: string; label: string }[],
  query: string,
  locale?: string,
): { key: string; label: string }[] {
  if (!query.trim()) return [...options];
  const cmp = compareByRank(query, locale);
  return options
    .filter((o) => searchRank(o.label, query) >= 0)
    .map((o) => ({ ...o, name: o.label }))
    .sort(cmp)
    .map(({ key, label }) => ({ key, label }));
}
