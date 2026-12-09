---
title: "A workspace bundle carries a workspace's preferences, never how an instance signs in, reaches its AI provider or sends mail, and an import never writes those"
author: Claude
date: 2026-12-09
branch: claude/eloquent-brown-02o1gr
cost: { minutes: 22, tokens: 276366 }
id: l-91394f4f
scope: repo
status: active
src: agent
touches:
  - backend/app/services/workspace_io/secrets.py
  - backend/app/services/workspace_io/exporter.py
  - backend/app/services/workspace_io/applier.py
  - docs/admin/workspace-transfer.md
  - frontend/src/features/admin/WorkspaceTransferAdmin.tsx
---

## Decided
- Issue #1507 (9 Dec 2026): a workspace export carried the source's SSO client ID and OIDC URLs and an import overwrote the target's. Only the secret leaves were withheld until then, so everything else in the SSO, AI and e-mail settings travelled and landed beside the target's own secrets.
- The owner chose "stay behind": these settings are never written into a bundle and never applied on import, including from a bundle an older version exported or one edited by hand. Stays behind: the whole SSO block, the AI provider connection, all e-mail settings (the public base URL used in password-reset links is one of them), the self-registration switch, the MCP switch and the update / extension-store / upgrade notice state.
- This deliberately reverses the SSO role-map transfer that PR #1448 added. The role map names the source directory's groups, and an import skips the checks the settings route runs on it.
- Which card types offer AI suggestions and the portfolio insights switch are workspace preferences and still travel. The AI block is cut down by an allowlist, so a connection key added later stays behind by default.
- The operations API export is the same bundle, so a control-plane backup no longer holds these settings either. The owner accepted that.

## Tried and ruled out
- "Fill blanks only" (import writes a block only when the target has none): the client ID and URLs would still be readable in the workbook, which the reporter objected to.
- An "include connection settings" checkbox on export: a second code path and UI for a case secrets already make incomplete (they can never travel, so SSO has to be set up on the target anyway).
- Leaving an emptied AI block in the output: it was written to a target that had none and the preview counted a settings update where nothing changed.
- Adding the demo seed marker or the instance ID to the list: the marker must travel or a target started with the demo seed switched on seeds over the import, and extension licences are bound to the instance ID.

## Watch out
- Applying a bundle's mail settings also pushed them onto the running configuration, during the preview too, where the savepoint rollback could not undo it. That call is gone from the importer; do not bring it back.
- The two secret-path lists look redundant now that whole blocks are withheld, but the audit log builds its redaction list from them. Keep both complete.
- A new settings key travels unless someone lists it. When adding one, decide whether it is a workspace preference or belongs to the instance.

In the code:
- `backend/app/services/workspace_io/secrets.py`: `portable_general_settings`, `INSTANCE_LOCAL_GENERAL_KEYS`, `AI_PORTABLE_KEYS` (replaced `strip_secrets`).
- `backend/app/services/workspace_io/exporter.py` writes no `email_settings` row; `applier.py` `_apply_settings` reads none.
- Tests: `test_the_instance_local_keys_are_exactly_these`, `test_an_older_bundle_*`, `test_the_sso_configuration_stays_on_its_instance`, `test_previewing_an_older_bundle_leaves_the_running_mail_settings_alone`.
- Rule file: `.claude/rules/workspace-transfer.md`, checklist item 5.
