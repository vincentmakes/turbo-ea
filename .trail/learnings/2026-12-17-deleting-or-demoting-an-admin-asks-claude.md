---
title: "Deleting or demoting an admin asks who is left: an active admin must leave another active one, a deactivated admin only another admin account"
author: Claude
date: 2026-12-17
branch: claude/gracious-maxwell-g7jaa1
cost: { minutes: 1, tokens: 2636 }
id: l-72062f3d
scope: repo
status: active
src: agent
touches:
  - backend/app/api/v1/users.py
  - backend/app/services/workspace_io/applier.py
  - frontend/src/features/admin/UsersAdmin.tsx
  - backend/tests/api/test_users.py
  - backend/tests/api/test_users_bulk.py
---

## Decided
Issue #1543: a deactivated admin could not be deleted from its row while exactly one admin was active. The guard counted active admins and refused at one or fewer, whoever the target was, so on any instance with a single active admin every deactivated admin was undeletable. The same count blocked changing a deactivated admin's role, so "demote, then delete" failed too.

The rule asks what remains once the target is gone:
- an active admin must leave another active admin behind;
- a deactivated admin cannot sign in, so removing it changes nothing about who can administer the instance: only the last admin account at all is kept. Bulk delete holds the same floor.

The workspace transfer is not the cause. It is only how such accounts appear: an import creates every user the target lacks, deactivated, with the role they had on the source, so the source's admins arrive as deactivated admins.

## Tried and ruled out
- Guarding only active targets and letting any deactivated admin go: a custom role holding user administration could then delete the last admin account of an instance whose only admin is deactivated. Bulk delete refuses that and a test pins it, so the single delete keeps it too.
- Requiring "an active admin remains after the change" for every target: it would refuse deleting one of two deactivated admins when nobody is active, which bulk delete allows.

## Watch out
- Left out on purpose and flagged to the owner: changing one user's status to deactivated has no last-admin check for someone else's account. A custom role with user administration can deactivate the only active admin one row at a time, although the bulk change refuses it and the manual says it is refused. An admin cannot hit it (they cannot deactivate themselves).
- The bulk Delete in the toolbar counts admin accounts, not active ones, so it was never affected and is the workaround on a release without the fix.
- The row's Delete button is only offered on deactivated users, so a guard on single delete that ignores the target's status is reached by exactly the users it should let through.

In the code:
- `backend/app/api/v1/users.py`: `_another_admin_remains(db, leaving)`, used by `delete_user` and the demotion branch of `update_user`; `bulk_delete_users` and `bulk_update_users` have their own, correct, post-change counts.
- `backend/app/services/workspace_io/applier.py` `_apply_users`: `is_active=False` with the bundle's role.
- `frontend/src/features/admin/UsersAdmin.tsx`: Delete rendered only when `!u.is_active`.
- Tests: `backend/tests/api/test_users.py` (`TestDeleteUser`, `TestUpdateUser`), `backend/tests/api/test_users_bulk.py::test_last_admin_delete_refused`.
