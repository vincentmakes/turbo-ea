---
title: An installed extension that shows Install in the Store means the instance has no live install; the Store tile now names the installed version beside an availab…
author: Claude
date: 2026-12-10
branch: claude/beautiful-babbage-q28yov
cost: { minutes: 18, tokens: 284248 }
id: l-618bf5f4
scope: repo
status: active
src: agent
touches:
  - backend/app/api/v1/extensions.py
  - backend/app/services/extensions/installer.py
  - backend/app/services/extensions/startup.py
  - frontend/src/features/admin/extensions/StoreTile.tsx
  - frontend/src/i18n/locales/en/admin.json
  - backend/tests/api/test_extensions_api.py
  - frontend/src/features/inventory/InventoryPage.tsx
---

## Decided
Issue #1515 (10 Dec 2026): a user saw an installed free extension offered as "Install" on the Store tab and missing from the Installed tab; clicking Install put it right. The owner could not reproduce it. Reading the code found no path that hides a live install, so the owner chose the small fix: the Store tile of an installed extension with a newer version says both things in one chip ("Installed X · update available"), and guard tests pin that every status except removed counts as installed on both tabs. The rest goes to the reporter as a question the owner posts: what the Security & admin log shows for that extension (an uninstall, or a first install instead of an update) and whether the database was restored or moved.

## Tried and ruled out
- Marking an uninstalled extension in the Store ("Uninstalled, data kept", button "Reinstall"): a backend field, new texts and docs for a cause nobody could confirm. Offered to the owner and not picked.
- Guard tests only, leaving the tile as designed: the reporter's stated expectation (told both "installed" and "update available") would stay unmet.
- Looking for a bug in the status handling: both tabs read the same rows, and only the Uninstall endpoint ever marks one removed. Startup marks a broken install failed, which is still listed.

## Watch out
- The tile used to show only "Update available" on purpose (one chip slot, the button already names the new version). The reason was sound; the report shows people read a missing "Installed" as "not installed".
- If the reporter's log shows no uninstall and the install was a first install, the likely story is a database without the extension row (restore, move to a new host), not a display bug.

In the code:
- backend/app/api/v1/extensions.py: `list_extensions` and `store_catalog` both filter `Extension.status != "removed"`
- backend/app/services/extensions/installer.py: `uninstall` is the only writer of `status = "removed"`; backend/app/services/extensions/startup.py sets `failed`, never `removed`
- frontend/src/features/admin/extensions/StoreTile.tsx: `StateChip`; text key `extensions.store.installedUpdateChip` in frontend/src/i18n/locales/en/admin.json
- guard tests: backend/tests/api/test_extensions_api.py
