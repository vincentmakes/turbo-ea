---
title: "Deleting, demoting or deactivating an admin asks who is left: an active admin must leave another active one, a deactivated admin only another admin account"
author: Claude
date: 2026-12-17
branch: claude/gracious-maxwell-g7jaa1
cost: { minutes: 7, tokens: 35310 }
id: l-5907b542
scope: repo
status: active
src: agent
touches:
  - CHANGELOG.md
  - VERSION
  - backend/app/api/v1/users.py
  - backend/tests/api/test_users.py
  - backend/app/services/workspace_io/applier.py
  - frontend/src/features/admin/UsersAdmin.tsx
  - backend/tests/api/test_users_bulk.py
---

## Decided
Issue #1543: a deactivated admin could not be deleted from its row while exactly one admin was active. The guard counted active admins and refused at one or fewer, whoever the target was. The same count blocked changing a deactivated admin's role, so "demote, then delete" failed too.

One rule serves the three single-user changes that take an administrator away (delete, change of role, deactivation). It asks what remains once the target is gone:
- an active admin must leave another active admin behind;
- a deactivated admin cannot sign in, so removing it changes nothing about who can administer the instance: only the last admin account at all is kept. Bulk delete holds the same floor.

The owner asked for deactivation to follow the same rule in the same change, so the row action and the bulk action answer alike.

The workspace transfer is not the cause of #1543. It is only how such accounts appear: an import creates every user the target lacks, deactivated, with the role they had on the source, so the source's admins arrive as deactivated admins.

## Tried and ruled out
- Guarding only active targets on delete: the last admin account of an instance could then go while it is deactivated. Bulk delete refuses that and a test pins it, so the single delete keeps it too.
- Requiring "an active admin remains after the change" for every target: it would refuse deleting one of two deactivated admins when nobody is active, which bulk delete allows.

## Watch out
- The bulk Delete in the toolbar counts admin accounts, not active ones, so it was never affected by #1543 and is the workaround on a release without the fix.
- The row's Delete button is only offered on deactivated users, so a guard on single delete that ignores the target's status is reached by exactly the users it should let through.
- The caller in a test of these guards is a custom role holding user administration: an admin caller is itself an admin left behind, and cannot target itself.

In the code:
- `backend/app/api/v1/users.py`: `_another_admin_remains(db, leaving)`, used by `delete_user` and by the role and `is_active` branches of `update_user`; `bulk_delete_users` and `bulk_update_users` have their own post-change counts.
- `backend/app/services/workspace_io/applier.py` `_apply_users`: `is_active=False` with the bundle's role.
- `frontend/src/features/admin/UsersAdmin.tsx`: Delete rendered only when `!u.is_active`.
- Tests: `backend/tests/api/test_users.py` (`TestDeleteUser`, `TestUpdateUser`), `backend/tests/api/test_users_bulk.py::test_last_admin_delete_refused`.
