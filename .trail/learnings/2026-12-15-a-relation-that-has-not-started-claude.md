---
title: "A relation that has not started yet satisfies a mandatory relation for approval, the data quality score and the card's required hint; an ended one does not"
author: Claude
date: 2026-12-15
branch: claude/gifted-brahmagupta-oihvcd
cost: { minutes: 1, tokens: 2838 }
id: l-72766d8f
scope: repo
status: active
src: agent
touches:
  - backend/app/services/lifecycle.py
  - backend/app/services/card_completeness.py
  - backend/app/main.py
  - frontend/src/features/cards/sections/RelationsSection.tsx
  - backend/tests/services/test_relation_lifecycle_guard.py
---

## Decided
The owner settled the last remark of discussion #1429 on 15 Dec 2026. A user reported from production that a mandatory relation with a future start date blocked approval. Approved is a statement about the record (someone accountable reviewed it and it is complete and correct), not that everything on the card is live; a card that is itself in Plan can be approved. So:

- A planned relation (start date ahead, or a Plan / Phase In date and no Active date) holds a mandatory relation side.
- An ended relation (End of Life date arrived, that day included) does not: a required relation whose every row has ended is a real gap.
- This is one rule for everything that judges completeness: the approval gate, the data quality score, and the "required" hint on card detail. They must not disagree.
- The exception covers completeness only. Reports, counts (the count beside a relation group included), the orphaned flag, dashboards, calculated fields and portals keep the in-effect rule, because a planned relation is not part of the landscape until it starts.
- A change to this rule needs the one-time rescore at startup, because scores are stored.

## Tried and ruled out
- Counting a planned relation for approval only, leaving the score and the hint alone: the card page would say a required relation is missing while Approve is enabled, and a minimum-score rule on the card type could block approval for that same relation.
- Keeping the rule and answering with a workaround (leave the relation undated, or approve once it starts): it makes the user drop real information to get a signature.
- Counting ended relations too (pure presence, as LeanIX documents for a mandatory relation): an active card whose only owner relation ended would read as complete.
- A new function for "not ended" beside the in-effect twins: the relation lifecycle guard recognises a reader by the names in its marker list, so a new name means editing a guard test, which the Guard Ratchet check fails until the owner labels the PR. A keyword on the existing twins needs no guard change.

## Watch out
- Only an End of Life date arriving moves the score. An Active date arriving moves calculated fields, so the nightly sweep must keep watching both dates.
- LeanIX's help pages on relation dates could not be read (they render by script), so "commercial tools count a future-dated relation" is not confirmed. What is documented: a mandatory relation is met once at least one relation exists.
- A retired card whose relations all ended with it shows its mandatory relations as missing. Nobody asked for that to change; it was left alone on purpose.

In the code:
- backend/app/services/lifecycle.py: `lifecycle_in_effect(..., or_planned=False)` and `lifecycle_in_effect_sql(..., or_planned=False)`; with `or_planned=True` the result is "not retired".
- backend/app/services/card_completeness.py `load_link_facts` passes `or_planned=True`; it feeds `approval_gate.approval_blockers` and `data_quality.load_scoring_facts`.
- backend/app/main.py `_DQ_RESCORE_FLAG` (V5 for this rule).
- frontend/src/features/cards/sections/RelationsSection.tsx: the hint shows when every relation of a required group has ended (`relations.allEndedMandatory`).
- backend/tests/services/test_relation_lifecycle_guard.py is the guard that must not be edited for this.
