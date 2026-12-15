/**
 * Mandatory built-in card attributes (#1527).
 *
 * A card type can mark Description, Lifecycle and Subtype as mandatory in
 * `section_config.__required`. A mandatory built-in behaves like a required
 * custom field: the card page's warning names it, the data quality score is
 * held at 0 while it is empty, and it blocks approval when the type's
 * "Required fields must be filled" rule is on. Whether one is empty on a card
 * is the server's call (`blocked_by_required_builtins`, and `kind: "builtin"`
 * entries in an approval refusal). Stakeholders are required per role
 * instead (a role's `required`, the type's `required_stakeholder_roles`).
 *
 * A leaf module: no API client, hooks or feature imports.
 */
import type { MissingRequiredEntry, RequiredBuiltin } from "@/types";

/** Every built-in a type can make mandatory, in canonical order — the order
 * the server lists them in and the order `__required` is saved in. */
export const REQUIRED_BUILTINS: readonly RequiredBuiltin[] = [
  "description",
  "lifecycle",
  "subtype",
];

export function isRequiredBuiltin(value: unknown): value is RequiredBuiltin {
  return (REQUIRED_BUILTINS as readonly unknown[]).includes(value);
}

/**
 * The mandatory built-ins a `section_config` lists, in canonical order.
 *
 * Mirror of `required_builtins` in `backend/app/services/data_quality.py`, and
 * as tolerant: a value that is not a list reads as none, an entry that is not
 * one of the three is dropped (a stored `stakeholders`, from before roles
 * were required one by one, included), a repeated one counts once. Change
 * both together.
 */
export function requiredBuiltinsOf(sectionConfig: unknown): RequiredBuiltin[] {
  if (typeof sectionConfig !== "object" || sectionConfig === null) return [];
  const raw = (sectionConfig as { __required?: unknown }).__required;
  if (!Array.isArray(raw)) return [];
  return REQUIRED_BUILTINS.filter((key) => raw.includes(key));
}

/** `current` with `key` switched on or off, in canonical order. */
export function withRequiredBuiltin(
  current: readonly RequiredBuiltin[],
  key: RequiredBuiltin,
  on: boolean,
): RequiredBuiltin[] {
  return REQUIRED_BUILTINS.filter((k) => (k === key ? on : current.includes(k)));
}

/** Why a requirement cannot apply on a type: nobody could ever fill it. */
export type RequiredBuiltinBlock = "noSubtypes" | "sectionHidden";

/** What `requiredBuiltinBlock` reads about a type. */
export interface RequiredBuiltinTypeFacts {
  hasSubtypes: boolean;
  sectionHidden: (key: string) => boolean;
}

/**
 * Why marking `key` mandatory would not apply on this type, or null when it
 * would. The server ignores such a requirement (it scores and gates as if it
 * were off): Description or Lifecycle while its card-detail section is hidden,
 * Subtype on a type with no subtypes.
 */
export function requiredBuiltinBlock(
  key: RequiredBuiltin,
  type: RequiredBuiltinTypeFacts,
): RequiredBuiltinBlock | null {
  if (key === "subtype") return type.hasSubtypes ? null : "noSubtypes";
  return type.sectionHidden(key) ? "sectionHidden" : null;
}

/**
 * The mandatory built-ins a type lists that can apply on it: `requiredBuiltinsOf`
 * less every one `requiredBuiltinBlock` says cannot apply (Description or
 * Lifecycle while its section is hidden, Subtype on a type with no subtypes).
 *
 * Mirror of `effective_required_builtins` in
 * `backend/app/services/data_quality.py` plus the subtype rule of
 * `_scoring_signature` in `backend/app/api/v1/metamodel.py`. Change them
 * together.
 */
export function effectiveRequiredBuiltins(
  sectionConfig: unknown,
  type: RequiredBuiltinTypeFacts,
): RequiredBuiltin[] {
  return requiredBuiltinsOf(sectionConfig).filter(
    (key) => requiredBuiltinBlock(key, type) === null,
  );
}

/** The `cards` namespace key naming a built-in attribute, or null for a key
 * this build does not know (a newer server's). */
export function requiredBuiltinLabelKey(key: string): string | null {
  return isRequiredBuiltin(key) ? `requiredBuiltin.${key}` : null;
}

/** How each kind of `missing_required_fields` entry is named. Each may
 * answer nothing (an unknown field, a built-in this build does not know), and
 * the server's English label is used instead. */
export interface MissingRequiredNamers {
  field: (key: string) => string | null | undefined;
  builtin: (key: string) => string | null | undefined;
  role: (entry: MissingRequiredEntry) => string | null | undefined;
}

/**
 * How an entry of `missing_required_fields` is named for a person, by its
 * `kind` (#1527): a field from its definition, a built-in from its key (never
 * looked up among the type's fields — a custom field may be keyed
 * `description`), a stakeholder role from the entry's own label and
 * translations. An entry without `kind` (an older backend) is a field. Each
 * falls back to the server's English label, then to the key.
 */
export function missingRequiredName(
  entry: MissingRequiredEntry,
  namers: MissingRequiredNamers,
): string {
  const named =
    entry.kind === "builtin"
      ? namers.builtin(entry.key)
      : entry.kind === "stakeholder_role"
        ? namers.role(entry)
        : namers.field(entry.key);
  return named || entry.label || entry.key;
}

/** A stable id for an entry, unique across kinds: a built-in or a role never
 * shares an id with a field keyed the same. */
export function missingRequiredId(entry: MissingRequiredEntry): string {
  if (entry.kind === "builtin") return `builtin:${entry.key}`;
  if (entry.kind === "stakeholder_role") return `role:${entry.key}`;
  return `field:${entry.key}`;
}
