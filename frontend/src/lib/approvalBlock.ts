/**
 * Reading an approval refusal (#1494).
 *
 * The approve endpoint answers a blocked approval with a 400 whose `detail` is
 * `{code, missing_relations, missing_tag_groups, missing_required_fields,
 * data_quality}`. `code` stays `approval_blocked_mandatory_missing` while a
 * mandatory relation or tag group is missing (older clients key on it) and is
 * `approval_blocked_policy` when only the card type's approval requirements
 * stand in the way. A backend older than those requirements sends only the
 * first two lists; the missing keys read as "nothing missing".
 */
import type { ApprovalBlockCode, ApprovalBlockers } from "@/types";

// Typed `unknown` so a payload's code of any type is looked up as it is: a
// non-string is simply not one of them.
const CODES: readonly unknown[] = [
  "approval_blocked_mandatory_missing",
  "approval_blocked_policy",
] satisfies ApprovalBlockCode[];

function list<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function score(value: unknown): ApprovalBlockers["data_quality"] {
  if (typeof value !== "object" || value === null) return null;
  const { score: s, minimum } = value as { score?: unknown; minimum?: unknown };
  return typeof s === "number" && typeof minimum === "number" ? { score: s, minimum } : null;
}

/** The blockers of an approval refusal, or null when `detail` is not one. */
export function parseApprovalBlock(detail: unknown): ApprovalBlockers | null {
  if (typeof detail !== "object" || detail === null) return null;
  const d = detail as Record<string, unknown>;
  if (!CODES.includes(d.code)) return null;
  return normaliseBlockers(d);
}

/** Every key present, whatever an older payload left out. */
export function normaliseBlockers(raw: unknown): ApprovalBlockers {
  const d = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    missing_relations: list(d.missing_relations),
    missing_tag_groups: list(d.missing_tag_groups),
    missing_required_fields: list(d.missing_required_fields),
    data_quality: score(d.data_quality),
  };
}

/** Whether there is anything to tell the user. */
export function hasBlockers(b: ApprovalBlockers): boolean {
  return (
    b.missing_relations.length > 0 ||
    b.missing_tag_groups.length > 0 ||
    b.missing_required_fields.length > 0 ||
    b.data_quality !== null
  );
}
