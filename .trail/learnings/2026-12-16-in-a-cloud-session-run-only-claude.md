---
title: "In a cloud session, run only the frontend test files a change touches and leave the full suite to GitHub CI"
author: Claude
date: 2026-12-16
branch: claude/funny-feynman-dc9zgk
cost: { minutes: 33, tokens: 209896 }
id: l-bf8927f0
scope: repo
status: active
src: agent
touches:
  - CHANGELOG.md
  - VERSION
  - frontend/src/features/cards/sections/cardDetailUtils.tsx
  - frontend/src/lib/extensionHost.fields.test.tsx
  - frontend/src/lib/extensionHost.test.tsx
  - frontend/src/lib/extensionHost.tsx
  - frontend/src/lib/fieldRules.test.ts
  - frontend/src/lib/fieldRules.ts
  - backend/app/api/v1/auth.py
  - backend/app/api/v1/reports.py
---

## Decided
On 16 December 2026 the owner, seeing a session wait on the whole frontend suite before opening a pull request, said to open the PR when the change is ready and to use GitHub CI. So in a cloud session the local check for a frontend change is: the test files for what changed, the build (which type-checks) and lint. The full suite and the mutation jobs run on the PR, and their results are read there.

Why: the whole frontend suite had not finished after about 17 minutes in the cloud container and was stopped; CI splits it into shards and has to run it anyway.
Issue 1537 (16 Dec 2026): a user's Last Login was older than their latest edits, because the time was written only on a real sign-in while the browser renews its session by itself every 10 minutes. The owner chose to reuse the existing column and keep the label "Last Login": the time now also moves when a signed-in browser session is renewed or the app is opened, at most once per five minutes per user. The users list, "Active users (30d)" and "Idle users" all read that one column, so all three are corrected together.

## Tried and ruled out
- Running the whole suite in the background and polling it: it cost the wait and gave nothing CI does not give.
- Installing the frontend dependencies with the container's npm 10: the install fails; the lockfile is written with npm 11.
- A second "Last active" column beside Last Login: offered, declined. It needed a migration, an API field, a grid column in ten languages and the dashboard switched over, to keep a fact (the last real sign-in) that the Security & admin log already holds.
- Renaming the label to "Last active": declined; the manual explains the meaning instead.
- Moving the time on every authenticated request: a write in the auth dependency of every route, the event stream included.

## Watch out
- A change to a module nearly everything imports (the extension host is one) makes "related tests" almost the whole suite, so pick the files by hand: the changed module's own tests, the tests of the modules it was moved from, and the new tests.
- A test that reads something rendered through a lazy import must wait for it; check new ones with the race script.

In the code:
- Install: `cd frontend && npx --yes npm@11 ci --no-audit --no-fund`
- Targeted run: `npx vitest run <files>`; race check: `npm run test:race -- <file>`
- Build and lint: `npm run build`, `npx eslint <changed files>`
- Not this: `npm run test:run` (whole suite) while a PR is waiting to be opened.
- An AI tool's MCP token never moves the time: it is the tool calling, not the person.
- A tab left open keeps renewing, so the time shows an open signed-in session, not typing.
- "Never signed in" is still "no time at all"; pending-invitation logic depends on it.

In the code: `backend/app/services/session_activity.py` (`touch_last_login`, `is_due`, `TOUCH_INTERVAL`), called from `refresh_token` and `me` in `backend/app/api/v1/auth.py`; readers in `backend/app/api/v1/reports.py` (admin dashboard) and `frontend/src/features/admin/UsersAdmin.tsx`.
