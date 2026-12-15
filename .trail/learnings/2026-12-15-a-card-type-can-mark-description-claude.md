---
title: "A card type can mark Description, Lifecycle, Stakeholders and Subtype as mandatory; a mandatory built-in behaves like a required field"
author: Claude
date: 2026-12-15
branch: claude/zen-meitner-njeigx
cost: { minutes: 8, tokens: 201127 }
id: l-45714b32
scope: repo
status: active
src: agent
touches:
  - backend/app/services/data_quality.py
  - backend/app/services/approval_gate.py
  - backend/app/api/v1/metamodel.py
  - frontend/src/features/admin/metamodel/DataQualityPanel.tsx
---

## Decided
The owner settled discussion #1527 on 15 Dec 2026. A card type can mark four built-in attributes as mandatory: Description, Lifecycle, Stakeholders, Subtype.

- One meaning of Required. A mandatory built-in does what a required custom field does: the card page's warning names it, the data quality score is held at 0 while it is empty, and it blocks approval when the type's "Required fields must be filled" rule is on.
- Stakeholders counts as filled when someone holds a role that counts for data quality, the definition the score already used. An Observer alone is not enough.
- Lifecycle is filled when any lifecycle date is set; Description when it is not blank; Subtype when one is chosen.
- A requirement nobody could meet does not apply: Description or Lifecycle whose section is hidden on the type, Subtype on a type with no subtypes, Stakeholders on a type with no counting role. (Claude's choice, accepted with the plan.)
- An importance of Ignore does not lift the requirement, as for a required field with weight 0. (Claude's choice, accepted with the plan.)
- Emptying a filled mandatory built-in is allowed, unlike a required custom field. The edit already breaks the approval and re-approval is then blocked. (Claude's choice, accepted with the plan.)

## Tried and ruled out
- Approval only (blocks approval, no banner, no effect on the score): a second kind of "required" that differs from custom fields. The requester wanted approval and data quality kept apart, but required fields already hold the score at 0, so the owner chose one meaning.
- A required switch per stakeholder role (for example Responsible must be assigned): more precise, but a new setting on every role with its own migration and admin screen. Not chosen.
- Refusing the removal of the last counting stakeholder: it would reach user deletion and role archiving.
- A new column on the card type: not needed. The setting sits in the type's section settings, which workspace transfer and the security log already carry.

## Watch out
- A custom field may be keyed "description", so the blocked built-ins are reported apart from the blocked field keys in the score breakdown, and carry a marker in the approval refusal's list.
- The client must show the server's list of missing built-ins. It does not hold the stakeholder list, so it cannot work out Stakeholders itself.
- Hiding or showing the Description or Lifecycle section changes whether its requirement applies, so it must re-score the type's cards.

In the code:
- Setting: card_types.section_config["__required"], a list of description / lifecycle / stakeholders / subtype.
- Definition: backend/app/services/data_quality.py (ScoreBreakdown.blocked_by_required_builtins).
- Gate: backend/app/services/approval_gate.py, entries {"key", "label", "section": None, "builtin": True} in missing_required_fields.
- Re-score trigger: _scoring_signature in backend/app/api/v1/metamodel.py.
- Admin UI: frontend/src/features/admin/metamodel/DataQualityPanel.tsx.
