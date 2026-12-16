/**
 * The rules a form over a card's own fields asks before it lets a person type:
 * is this value empty, may this field be written here, is it required, and is
 * this link storable. A leaf module — types only — so the extension host can
 * hand these out on `window.TurboEA.sdk` (UI SDK 1.48) without importing
 * `cardDetailUtils`, which imports the host. `cardDetailUtils` re-exports all
 * of them for its existing call sites.
 */
import type { FieldDef } from "@/types";

// ── Mandatory (required) fields ─────────────────────────────────
// Shared semantics with the backend (_is_empty_attr / the data-quality gate):
// empty means null / "" / []; boolean fields are exempt (unset is one of a
// boolean's three states, #1266) and so are write-locked fields (readonly /
// calculated, or an inactive or unlicensed extension's `ext_locked` field).
export function isEmptyAttrValue(val: unknown): boolean {
  return (
    val === null ||
    val === undefined ||
    val === "" ||
    (Array.isArray(val) && val.length === 0)
  );
}

/** A field whose value cannot be changed here: a `readonly` (auto-maintained)
 * field, or one an extension contributed while that extension is not enabled
 * or not licensed (`ext_locked`). Every editing surface asks this, never
 * `field.readonly` alone. */
export function isWriteLockedField(field: Pick<FieldDef, "readonly" | "ext_locked">): boolean {
  return !!field.readonly || field.ext_locked === true;
}

/** A required field the editor holds the user to: not a boolean (unset is one
 * of its three states) and not write-locked — neither a `readonly` field nor
 * one of an inactive or unlicensed extension (`ext_locked`), since the user
 * cannot fill either and an empty one must not block saving the section. */
export function isEnforcedRequiredField(field: FieldDef): boolean {
  return !!field.required && field.type !== "boolean" && !isWriteLockedField(field);
}

/** What a section's Save makes of a required field in its draft — the same
 * rule as the API's `_check_required_not_cleared`:
 * - `"cleared"`: it had a saved value and the draft empties it. Save is
 *   blocked; the API would reject it with `required_field_empty`.
 * - `"missing"`: it was already empty and still is. Save stays allowed so an
 *   incomplete card can be filled one field at a time (#1451); the field only
 *   carries a hint, and the data-quality score stays at 0 until it is filled.
 * - `null`: not an enforced required field, or it has a value. */
export function requiredFieldState(
  field: FieldDef,
  savedValue: unknown,
  draftValue: unknown,
): "cleared" | "missing" | null {
  if (!isEnforcedRequiredField(field) || !isEmptyAttrValue(draftValue)) return null;
  return isEmptyAttrValue(savedValue) ? "missing" : "cleared";
}

/** All visible, enforced-required fields of `typeConfig` (respecting the
 * subtype's hidden fields) whose value on `attributes` is empty. */
export function missingRequiredFields(
  typeConfig: { fields_schema: { fields: FieldDef[] }[]; subtypes?: { key: string; hidden_fields?: string[] }[] } | undefined,
  subtype: string | null | undefined,
  attributes: Record<string, unknown> | null | undefined,
): FieldDef[] {
  if (!typeConfig) return [];
  const hidden = new Set(
    (subtype && typeConfig.subtypes?.find((s) => s.key === subtype)?.hidden_fields) || [],
  );
  const missing: FieldDef[] = [];
  for (const section of typeConfig.fields_schema || []) {
    for (const field of section.fields || []) {
      if (!isEnforcedRequiredField(field) || hidden.has(field.key)) continue;
      if (isEmptyAttrValue((attributes || {})[field.key])) missing.push(field);
    }
  }
  return missing;
}

// ── URL validation (matches backend _ALLOWED_URL_SCHEMES) ────────
const ALLOWED_URL_SCHEMES = ["http://", "https://", "mailto:"];
export function isValidUrl(value: string): boolean {
  if (!value) return true; // empty is valid (field not required)
  return ALLOWED_URL_SCHEMES.some((s) => value.trim().startsWith(s));
}
