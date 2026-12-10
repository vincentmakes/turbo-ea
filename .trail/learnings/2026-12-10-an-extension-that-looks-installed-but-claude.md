---
title: "An extension that looks installed but shows Install in the Store came with a workspace import: the transfer carries its fields and values, never the install"
author: Claude
date: 2026-12-10
branch: claude/beautiful-babbage-q28yov
cost: { minutes: 5, tokens: 45582 }
id: l-3040750d
scope: repo
status: active
replaces: l-618bf5f4
src: agent
touches:
  - backend/app/services/extensions/contribution_guard.py
  - backend/app/services/workspace_io/applier.py
  - backend/app/api/v1/extensions.py
  - docs/admin/workspace-transfer.md
---

## Decided
Issue #1515 (10 Dec 2026): a free extension showed "Install" in the Store and was missing from the Installed tab, though its section and scores were on the cards. Cause: the reporter had moved the instance to production with Workspace Transfer (their issue #1435). A bundle carries what an extension added to card types (stamped with the extension key), the values and the calculations, but not the install, its files or the licence. The Store was right; nothing told the admin. The owner chose: a workspace import (preview and result) lists the extensions the workspace uses that are not installed here, with a link to Admin → Extensions; the manual lists installed extensions under what stays behind; the Store tile of an installed extension with a newer version says "Installed X · update available"; guard tests pin that every status except removed counts as installed on both tabs.

## Tried and ruled out
- A display bug in the status handling: both tabs read the same rows and only the Uninstall endpoint marks one removed; startup marks a broken install failed, which is still listed.
- A renamed extension key or a fresh release: the store repo shows the key unchanged since 1.0.0 and no release since September.
- Marking an uninstalled extension in the Store ("Uninstalled, data kept"): offered before the cause was known, not picked.
- Manual only: the next admin who migrates would still get no hint in the product.

## Watch out
- When a user says something is installed and the product says it is not, look at their earlier issues for a migration or restore before reading more code. That is what found this.
- The warning belongs to the workspace import only. An extension's own content pack runs through the same engine and must not warn about its own stamps.

In the code:
- backend/app/services/extensions/contribution_guard.py: `stamp_of`, `_import_stamp` (an "orphan stamp" names an extension not installed here)
- backend/app/services/workspace_io/applier.py: `_apply_card_types`; `apply_selected` is the content-pack entry
- backend/app/api/v1/extensions.py: `list_extensions`, `store_catalog` filter `Extension.status != "removed"`
- docs/admin/workspace-transfer.md: "A few other things stay behind by design"
