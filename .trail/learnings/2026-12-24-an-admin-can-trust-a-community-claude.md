---
title: An admin can trust a community-library publisher from the Extensions page; unnamed keys still belong to the server
author: Claude
date: 2026-12-24
branch: claude/awesome-carson-pryfxg
cost: { minutes: 1, tokens: 2001 }
id: l-d8eabf43
scope: repo
status: active
src: agent
touches:
  - backend/app/core/extension_trust_store.py
  - backend/app/services/extensions/publisher_trust.py
  - frontend/src/features/admin/extensions/TrustPublisherDialog.tsx
---

## Decided
The owner decided on 24 Dec 2026 that trusting the author of a full community extension must be one click on the page, because the first community author's users found editing a server variable and restarting too painful. This reverses, for library-listed publishers only, the 14 Dec 2026 ruling that registering a key is never an admin-UI setting. Three limits came with it: its own permission (the Admin role only by default), a server switch that turns it off (on by default), and only the key the community library lists for that publisher. Nobody can type or paste a key into the page, and unnamed keys for self-built extensions stay a server setting.

## Tried and ruled out
- A database table for the trusted list: extensions are verified while the app is imported, before the database is reachable, and a table would travel in a workspace transfer or a database restore, which must never grant code execution. The list is a sealed file on the data volume instead.
- Sealing that file with the same encryption used for stored secrets: anyone who can store a secret of their choosing gets a valid token over any text, so the file has a key of its own.
- Keeping a page record hidden while a server entry for the same publisher overrules it: removing the server entry later would bring an old trust back unseen. Such a record is dropped at startup and on every write, with a log entry.
- Logging a refusal for a revoked entry as tampering: that is the library saying no, not a changed key.

## Watch out
- Rotating the secret key empties the list; people trust again in one click.
- A hosted deployment whose customers' admins must not run code has to switch this off.
- Someone who can write the data volume can put back an older sealed file. Accepted.
- Trusting installs nothing: the install still stops on its preview.

In the code: backend/app/core/extension_trust_store.py, backend/app/services/extensions/publisher_trust.py, EXTENSION_IN_APP_PUBLISHER_TRUST, admin.trust_extension_publishers, frontend/src/features/admin/extensions/TrustPublisherDialog.tsx, .claude/rules/extensions-backend.md (In-app publisher trust).
