/**
 * What stands between a card and its approval, read for a person (#1494).
 *
 * One list for the two places the card page says it: the approval menu
 * (before the click, from `GET /cards/{id}/approval-readiness`) and the
 * warning shown after a refused approve (from the 400's detail). The list is
 * the backend's, never recomputed here: the client's own required-field
 * banner exempts calculated and auto fields, which the backend gate does not.
 */
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useFieldLabel, useRelationLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import { useRequiredBuiltinName } from "@/hooks/useRequiredBuiltinName";
import { missingRequiredName } from "@/lib/requiredBuiltins";
import {
  fieldJumpTarget,
  relationJumpTarget,
  sectionJumpTarget,
  type DataQualityJumpTarget,
} from "@/features/cards/dataQualityJump";
import type { ApprovalBlockers, FieldDef } from "@/types";

export interface ApprovalReason {
  key: string;
  label: string;
  /** Where it is fixed on the card page; the data quality shortfall has none
   * (it opens the breakdown instead). */
  jump: DataQualityJumpTarget | null;
}

/** Where a mandatory built-in attribute (#1527) is filled: its section for
 * Description and Lifecycle, the Stakeholders tab, and nowhere for Subtype,
 * which is edited from the chip in the card's header. */
export function builtinJumpTarget(key: string): DataQualityJumpTarget | null {
  switch (key) {
    case "description":
    case "lifecycle":
      return sectionJumpTarget(key);
    case "stakeholders":
      return { tab: "stakeholders" };
    default:
      return null;
  }
}

/** The blockers as reasons, in the order the menu lists them: required
 * fields (the mandatory built-ins after them, as the server lists them),
 * relations, tag groups, then the data quality shortfall. */
export function useApprovalReasons(
  cardType: string | undefined,
): (blockers: ApprovalBlockers) => ApprovalReason[] {
  const { t } = useTranslation("cards");
  const { getType, relationTypes } = useMetamodel();
  const fieldLabel = useFieldLabel();
  const relLabel = useRelationLabel();
  const typeLabel = useTypeLabel();
  const builtinName = useRequiredBuiltinName();

  return useCallback(
    (b: ApprovalBlockers) => {
      const fields = new Map<string, FieldDef>();
      // Stryker disable next-line ArrayDeclaration: equivalent, a string in place of a section has no fields, so nothing is added
      for (const section of (cardType && getType(cardType)?.fields_schema) || []) {
        // Stryker disable next-line ArrayDeclaration: equivalent, a string in place of a field adds an undefined key, and a blocker's key is always a string
        for (const f of section.fields || []) fields.set(f.key, f);
      }
      const out: ApprovalReason[] = [];
      for (const f of b.missing_required_fields) {
        const field = missingRequiredName(
          f,
          (key) => {
            const def = fields.get(key);
            return def && fieldLabel(def);
          },
          builtinName,
        );
        out.push({
          // A built-in never shares a key with a field keyed the same.
          key: f.builtin ? `builtin:${f.key}` : `field:${f.key}`,
          label: t("approval.missingRequiredField", { field }),
          jump: f.builtin ? builtinJumpTarget(f.key) : fieldJumpTarget(f.key, f.section),
        });
      }
      for (const r of b.missing_relations) {
        out.push({
          key: `relation:${r.key}:${r.side}`,
          label: t("approval.missingRelation", {
            // The backend's verb is the untranslated label; the metamodel's
            // type says it in the user's language.
            label:
              relLabel(
                relationTypes.find((rt) => rt.key === r.key),
                r.side === "target",
              ) || r.label,
            otherType: typeLabel(getType(r.other_type_key)) || r.other_type_key,
          }),
          jump: relationJumpTarget(r.key, r.side),
        });
      }
      for (const g of b.missing_tag_groups) {
        out.push({
          key: `tag_group:${g.id}`,
          label: t("approval.missingTagGroup", { name: g.name }),
          jump: { ...sectionJumpTarget("tags"), tagGroupId: g.id },
        });
      }
      if (b.data_quality) {
        out.push({
          key: "data_quality",
          label: t("approval.dataQualityBelow", {
            score: b.data_quality.score,
            minimum: b.data_quality.minimum,
          }),
          jump: null,
        });
      }
      return out;
    },
    [cardType, getType, relationTypes, fieldLabel, relLabel, typeLabel, builtinName, t],
  );
}
