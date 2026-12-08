---
title: A row menu that opens in the top-left corner means its row was remounted; duplicating a SoAW gives an independent draft that drops the version history and sign…
author: Claude
date: 2026-12-08
branch: claude/sharp-feynman-jvvi9f
cost: { minutes: 13, tokens: 168534 }
id: l-20c6120b
scope: repo
status: active
src: agent
touches:
  - docs/guide/delivery.ar.md
  - docs/guide/delivery.da.md
  - docs/guide/delivery.de.md
  - docs/guide/delivery.es.md
  - docs/guide/delivery.fr.md
  - docs/guide/delivery.it.md
  - docs/guide/delivery.pt.md
  - docs/guide/delivery.ru.md
  - docs/guide/delivery.zh.md
  - frontend/src/i18n/locales/ar/delivery.json
---

## Decided
- The SoAW row menu on the EA Delivery tab opened at the top-left of the screen because the row components were declared inside another component's body. Each render made them a new component type, React remounted every row, and the button the page had stored as the menu's anchor was no longer in the document. The fix is to declare the rows at module level, not to store a screen position instead of the element.
- Duplicating a SoAW makes an independent document, not a revision: draft, revision 1, no parent. It keeps the name with " (copy)", the linked initiative, the sections and the document information. It drops the version-history table, signatories, signature date, review outcome, discussion and timeline. Any status can be duplicated. The page opens the copy in the editor.
- The duplicate publishes no event and has no MCP tool, matching a plain SoAW create and the decision duplicate.

## Tried and ruled out
- Anchoring the menu by position (anchorReference="anchorPosition"): it would hide the remount, which also throws away row state on every page render.
- Keeping the version-history table on a copy: a new document has no versions yet.
- Translating the " (copy)" suffix in the guides: the server appends it in English for every language, so the translated guides quote it literally.

## Watch out
- A page test that stubs the list component cannot see this kind of bug: the anchor it passes is a stable element. The regression test has to go through the real row tree and check the clicked button is still the same connected element after a re-render.
- The name column is 500 characters, so the base name is cut to keep the suffix visible.

In the code:
- frontend/src/features/ea-delivery/initiatives/DeliverableSection.tsx (SoawRow, DiagramRow, AdrRow at module level)
- frontend/src/features/reports/EaDeliveryReport.tsx (ctxMenu, handleDuplicateSoaw)
- backend/app/services/soaw_service.py (duplicate_soaw, copy_name), backend/app/api/v1/soaw.py (POST /soaw/{id}/duplicate, soaw.manage)
- Tests: DeliverableSection.test.tsx, InitiativesTab.test.tsx, backend/tests/api/test_soaw.py::TestDuplicateSoAW
