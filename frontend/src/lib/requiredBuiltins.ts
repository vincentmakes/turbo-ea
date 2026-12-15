/**
 * Mandatory built-in card attributes (#1527).
 *
 * A card type can mark Description, Lifecycle, Stakeholders and Subtype as
 * mandatory in `section_config.__required`. A mandatory built-in behaves like
 * a required custom field: the card page's warning names it, the data quality
 * score is held at 0 while it is empty, and it blocks approval when the type's
 * "Required fields must be filled" rule is on. Whether one is empty on a card
 * is the server's call (`blocked_by_required_builtins`, and `builtin: true`
 * entries in an approval refusal): the client does not hold the stakeholders.
 *
 * A leaf module: no API client, hooks or feature imports.
 */
import type { RequiredBuiltin } from "@/types";

/** Every built-in a type can make mandatory, in canonical order — the order
 * the server lists them in and the order `__required` is saved in. */
export const REQUIRED_BUILTINS: readonly RequiredBuiltin[] = [
  "description",
  "lifecycle",
  "stakeholders",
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
 * one of the four is dropped, a repeated one counts once. Change both together.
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
export type RequiredBuiltinBlock = "noSubtypes" | "sectionHidden" | "noCountingRole";

/** What `requiredBuiltinBlock` reads about a type. */
export interface RequiredBuiltinTypeFacts {
  hasSubtypes: boolean;
  sectionHidden: (key: string) => boolean;
  /** Whether the type has a non-archived stakeholder role that counts for
   * data quality. Undefined means unknown (role definitions not loaded or
   * not held by the caller), which never blocks: the server decides. */
  hasCountingRole?: boolean;
}

/**
 * Why marking `key` mandatory would not apply on this type, or null when it
 * would. The server ignores such a requirement (it scores and gates as if it
 * were off): Description or Lifecycle while its card-detail section is hidden,
 * Subtype on a type with no subtypes, Stakeholders on a type with no
 * non-archived role whose `counts_for_quality` is on (`load_scoring_context`
 * in `backend/app/services/data_quality.py`). The type does not carry its role
 * definitions, so Stakeholders is answered only when the caller says
 * `hasCountingRole: false`; unknown is never a block.
 */
export function requiredBuiltinBlock(
  key: RequiredBuiltin,
  type: RequiredBuiltinTypeFacts,
): RequiredBuiltinBlock | null {
  if (key === "subtype") return type.hasSubtypes ? null : "noSubtypes";
  if (key === "description" || key === "lifecycle") {
    return type.sectionHidden(key) ? "sectionHidden" : null;
  }
  return type.hasCountingRole === false ? "noCountingRole" : null;
}

/**
 * The mandatory built-ins a type lists that can apply on it: `requiredBuiltinsOf`
 * less every one `requiredBuiltinBlock` says cannot apply (Description or
 * Lifecycle while its section is hidden, Subtype on a type with no subtypes).
 *
 * Mirror of `effective_required_builtins` in
 * `backend/app/services/data_quality.py` plus the subtype rule of
 * `_scoring_signature` in `backend/app/api/v1/metamodel.py`. Stakeholders
 * stays in the list unless the caller says `hasCountingRole: false` (the card
 * page does not hold role definitions, so there the server answers). Change
 * them together.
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

/** One entry of an approval refusal's `missing_required_fields`. */
export interface MissingRequiredEntry {
  key: string;
  label?: string | null;
  builtin?: boolean;
}

/**
 * How an entry of `missing_required_fields` is named for a person. A built-in
 * is named from its key (`builtinName`), never looked up among the type's
 * fields — a custom field may be keyed `description`. A field is named from
 * its definition (`fieldName`). Either falls back to the server's English
 * label, then to the key.
 */
export function missingRequiredName(
  entry: MissingRequiredEntry,
  fieldName: (key: string) => string | null | undefined,
  builtinName: (key: string) => string | null | undefined,
): string {
  const named = entry.builtin ? builtinName(entry.key) : fieldName(entry.key);
  return named || entry.label || entry.key;
}
