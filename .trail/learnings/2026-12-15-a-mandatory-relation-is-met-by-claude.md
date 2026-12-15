---
title: "A mandatory relation is met by a relation in effect or planned, and by an ended one only once the card itself has reached its End of Life"
author: Claude
date: 2026-12-15
branch: claude/gifted-brahmagupta-oihvcd
cost: { minutes: 33, tokens: 136614 }
id: l-c7c40bfe
scope: repo
status: active
replaces: l-72766d8f
src: agent
touches:
  - docs/admin/metamodel.ar.md
  - docs/admin/metamodel.da.md
  - docs/admin/metamodel.de.md
  - docs/admin/metamodel.es.md
  - docs/admin/metamodel.fr.md
  - docs/admin/metamodel.it.md
  - docs/admin/metamodel.pt.md
  - docs/admin/metamodel.ru.md
  - docs/admin/metamodel.zh.md
  - docs/guide/card-details.ar.md
---

## Decided
The owner settled discussion #1429 in two steps on 15 Dec 2026. A user reported that a mandatory relation with a future start date blocked approval, then asked that ended relations count as well.

- Approved is a statement about the record (someone accountable reviewed it and it is complete and correct), not that everything on the card is live. A card in Plan can be approved.
- A planned relation holds a mandatory relation side: it says the gap closes on a known date.
- An ended relation holds it only when the card itself has reached its End of Life (that day included). For a retired card the ended relations are the complete record; without this such a card could never be approved again unless someone falsified dates.
- On a card still alive, a required relation whose every row has ended is missing. A mandatory relation is a completeness rule, not a correctness one: the card has no such relation going forward, which is what the flag exists to surface.
- A retired card with no relation of the required kind at all is missing too.
- One rule for everything that judges completeness: the approval gate, the data quality score and the "required" hint on card detail. They must not disagree.
- The rule covers completeness only. Reports, counts, the orphaned flag, dashboards, calculated fields and portals keep the in-effect rule, because a planned or ended relation is not part of the landscape on that day.

## Tried and ruled out
- Ended relations always counting (pure presence, what LeanIX's "at least one relation" reads as, and what the user asked): a live application whose only owner relation ended would read as complete.
- Ended relations never counting (the first version of this change): leaves a retired card unapprovable for good.
- Counting a planned relation for approval only, leaving the score and the hint alone: the page would say a required relation is missing while Approve is enabled, and a minimum-score rule could block approval for that same relation.
- A new function for "not ended" beside the in-effect twins: the relation lifecycle guard recognises a reader by the names in its marker list, so a new name means editing a guard test, which the Guard Ratchet check fails until the owner labels the PR. A keyword on the existing twins needs no guard change.
- A per-relation-type switch between "holds at each moment" and "holds once over the card's life": more settings than anyone asked for.

## Watch out
- Scores are stored, so three dates move a score with nobody writing: a relation's End of Life, and the card's own End of Life. The nightly sweep must watch the card's date as well as the relation's. A relation's Active date moves calculated fields only.
- "Retired" here is the card's lifecycle date, never its ACTIVE / ARCHIVED status.
- LeanIX's help pages on relation dates could not be read (they render by script), so how it treats a dated relation is not confirmed.

In the code:
- backend/app/services/lifecycle.py: `lifecycle_in_effect(..., or_planned=True)` and its SQL twin answer "not retired"; the twin works on `Card` as well as `Relation`.
- backend/app/services/card_completeness.py `load_link_facts`: relation not ended, or the card retired. It feeds `approval_gate.approval_blockers` and `data_quality.load_scoring_facts`.
- backend/app/services/relation_lifecycle_sweep.py `affected_card_ids`: cards at either end of a relation whose date arrived, plus cards whose own End of Life arrived.
- frontend/src/features/cards/sections/RelationsSection.tsx: `cardLifecycle` prop; the hint `relations.allEndedMandatory` shows only on a card that is not retired.
- backend/tests/services/test_relation_lifecycle_guard.py is the guard that must not be edited for this.
