---
title: "Approval requirements are two optional rules per card type, checked only when approving, with no bypass; a low score never revokes an approval"
author: Claude
date: 2026-12-09
branch: claude/optimistic-carson-a9o1hs
cost: { minutes: 20, tokens: 191776 }
id: l-56e21e0a
scope: repo
status: active
src: agent
touches:
  - backend/app/api/v1/metamodel.py
  - frontend/src/components/ApprovalStatusBadge.tsx
---

## Decided
The owner settled discussion #1494 (9 Dec 2026): a card type can carry two approval requirements, both off by default. One says required fields must be filled before approval; the other sets a minimum data quality score (1 to 100). Mandatory relations and mandatory tag groups keep blocking approval as before, for every type.

- The requirements apply only at the moment someone approves. An approved card stays approved when its score later drops or when an admin tightens the requirement. Approval status and the score stay independent, which was the maintainer's condition in the discussion.
- The gate is strict, like the existing mandatory relation and tag group gate.
- The minimum is compared with the score as the card shows it (the rounded percentage), worked out live by the same scorer that writes the stored score.
- "Required field empty" is the scorer's own definition, not a second one.
- Creating cards in bulk with an approval status now needs the approval permission and passes the same gate; a row that fails is created as a draft and its result says why. Before this, any user who could create cards could create them as approved.
- A minimum on a type whose scoring has nothing to count does not apply, as an empty mandatory tag group does not.

## Tried and ruled out
- Minimum score only: leaves out the user who wants required fields rather than a percentage, and required fields did not block approval at all before (an empty one only pinned the score to 0).
- Approving below the minimum with a written justification, behind a new permission: more surface (permission, dialog, history entry) than the request needs, and the existing gate has no bypass either. "Not applicable" is handled by the scoring settings instead (a weight of 0, a subtype's hidden fields and optional relations).
- A warn mode per type (confirm instead of block): a second setting for a softer "target" use nobody asked to enforce.
- Leaving bulk create alone as a trusted restore: unlike a workspace transfer or a rollback it is an ordinary write open to anyone who may create cards.
- Storing the policy inside the type's section settings: any change there re-scores every card of the type.
- Breaking approvals when a card falls below the minimum: couples the two concepts the maintainer wants kept apart.

## Watch out
- A required field nobody can fill by hand (a non-readonly field an extension or PPM maintains) makes approval unreachable when the required-fields rule is on. Documented for admins rather than given its own exemption rule.
- Workspace transfer, rollback and platform migration restore approval state exactly as recorded and do not run the gate. That is deliberate.
- The client must show the server's list of empty required fields. Its own required-field banner uses a different exemption rule.

In the code:
- Gate: backend/app/services/approval_gate.py (approval_blockers, evaluate, displayed_score, resolve_created_status). Not in card_approval.py, which carries a 98% mutation floor.
- Columns: card_types.approval_requires_fields, card_types.approval_min_data_quality (migration 187); kept out of _scoring_signature in backend/app/api/v1/metamodel.py.
- Endpoints: POST /cards/{id}/approval-status (400 codes approval_blocked_mandatory_missing, approval_blocked_policy), GET /cards/{id}/approval-readiness, POST /cards/bulk-create (approval_blocked, approval_downgraded).
- UI: frontend/src/components/ApprovalStatusBadge.tsx, frontend/src/lib/approvalBlock.ts, TypeDetailDrawer main tab.
- MCP: transition_card_lifecycle returns error "approval_refused".
