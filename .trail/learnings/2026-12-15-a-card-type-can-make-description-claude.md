---
title: "A card type can make Description, Lifecycle and Subtype required from their own field row, and each stakeholder role required on its own; an empty one acts lik…"
author: Claude
date: 2026-12-15
branch: claude/zen-meitner-njeigx
cost: { minutes: 118, tokens: 479404 }
id: l-51146968
scope: repo
status: active
replaces: l-45714b32
src: agent
touches:
  - backend/app/api/v1/stakeholder_roles.py
  - backend/app/services/migration/apply.py
  - backend/tests/api/test_stakeholder_roles.py
  - backend/tests/services/test_migration_apply_exact.py
  - frontend/src/i18n/locales/en/admin.json
  - backend/app/schemas/card.py
  - backend/app/services/approval_gate.py
  - backend/tests/api/test_approval_policy.py
  - backend/tests/api/test_cards_bulk_create.py
  - backend/tests/api/test_data_quality_breakdown.py
---

## Decided
Discussion #1527, settled with the owner on 15 Dec 2026.

- One meaning of Required. A mandatory built-in attribute, or a required stakeholder role nobody holds, behaves like a required custom field: the card's warning banner names it, the data quality score is held at 0, and it blocks approval when the type's "Required fields must be filled" rule is on.
- Built-in attributes are Description, Lifecycle and Subtype. They are edited like fields: a field row with an edit button, and a dialog where key, label and type are read-only and only Required changes. The owner asked for this for consistency with custom fields. Each row sits where the attribute is configured: Description and Lifecycle in their Card Layout section, Subtype under Subtypes.
- Stakeholders is required per role, not as one switch ("let's have it by role"). Each role has a Required switch in its own edit form. The requirement is independent of "counts toward data quality", and does not apply while the role is archived.
- A requirement nobody could meet does not apply: Description or Lifecycle whose section is hidden, Subtype on a type with no subtypes. In the dialog such a requirement can be switched off but not on.
- Emptying is not refused. Clearing a mandatory built-in or removing the last holder of a required role is allowed; the edit breaks the approval and re-approval is gated.
- A weight of Ignore does not lift a requirement, as for a required field.

## Tried and ruled out
- A block of four switches on the Data quality tab: built first, replaced at the owner's request by the row and dialog.
- Stakeholders as a fourth built-in meaning "someone holds any role that counts for data quality": built first, replaced by the per-role flag.
- Storing the per-role flag in the type's section config: the role edit form would have to save the card type, and a renamed, archived or deleted role would leave stale entries. It is a column on the role definition instead, which costs a migration and a workspace-transfer column.
- A boolean on the missing entry to mark a built-in: replaced by a kind, since a second boolean for roles would allow both to be true.
- Refusing the removal of the last holder: it would reach user deletion and role archiving.

## Watch out
- The card page does not hold role definitions. It knows a type has required roles from a read-only list on the type payload, and it gets the missing role's label and translations from the server. The type drawer must refresh the metamodel when a role change can move that list.
- A role's stored translations are nested by attribute then locale, not a flat locale map.
- Role keys, built-in keys and field keys are kept in three separate lists everywhere: a role or a custom field may be keyed "description".
- Deleting a user used to drop their stakeholder rows by database cascade with no event and no re-score. It now removes them the way a single removal does, so each card gets a history entry. Cards created by a platform-migration import are still not scored until edited; that was left alone.
- An explicit null for a NOT NULL field in a role edit is refused by the schema; a new non-nullable field on the role update model must join that validator.

In the code:
- Built-ins: `card_types.section_config["__required"]`, `REQUIRED_BUILTINS` and `effective_required_builtins` in `backend/app/services/data_quality.py`; validation in `backend/app/api/v1/metamodel.py` (`_validate_required_builtins`).
- Roles: `StakeholderRoleDefinition.required` (`backend/app/models/stakeholder_role_definition.py`, migration `*_stakeholder_role_required.py`), `ScoringContext.required_role_keys`, `ScoreBreakdown.blocked_by_required_roles`.
- Gate: `backend/app/services/approval_gate.py` (`evaluate`, `role_entry`, `role_labels`); entry `kind` is `field`, `builtin` or `stakeholder_role` (`ApprovalMissingField` in `backend/app/schemas/card.py`).
- Type payload: `required_stakeholder_roles` from `_required_roles_by_type` in `metamodel.py`.
- Re-score on role changes: `backend/app/api/v1/stakeholder_roles.py`; on user deletion: `remove_user_assignments` in `backend/app/services/stakeholder_service.py`.
- Admin UI: `frontend/src/features/admin/metamodel/BuiltinAttributeDialog.tsx`, `BuiltinAttributeRow.tsx`, `frontend/src/features/admin/FieldCard.tsx`, `StakeholderRolePanel.tsx`.
- Card page: `frontend/src/lib/requiredBuiltins.ts`, `frontend/src/features/cards/useBlockedRequired.ts`, `approvalReasons.ts`, `sections/StakeholdersTab.tsx`.
