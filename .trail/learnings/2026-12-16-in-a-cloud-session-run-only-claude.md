---
title: "In a cloud session, run only the frontend test files a change touches and leave the full suite to GitHub CI"
author: Claude
date: 2026-12-16
branch: claude/funny-feynman-dc9zgk
cost: { minutes: 24, tokens: 132083 }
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
---

## Decided

On 16 December 2026 the owner, seeing a session wait on the whole frontend suite before opening a pull request, said to open the PR when the change is ready and to use GitHub CI. So in a cloud session the local check for a frontend change is: the test files for what changed, the build (which type-checks) and lint. The full suite and the mutation jobs run on the PR, and their results are read there.

Why: the whole frontend suite had not finished after about 17 minutes in the cloud container and was stopped; CI splits it into shards and has to run it anyway.

## Tried and ruled out

- Running the whole suite in the background and polling it: it cost the wait and gave nothing CI does not give.
- Installing the frontend dependencies with the container's npm 10: the install fails; the lockfile is written with npm 11.

## Watch out

- A change to a module nearly everything imports (the extension host is one) makes "related tests" almost the whole suite, so pick the files by hand: the changed module's own tests, the tests of the modules it was moved from, and the new tests.
- A test that reads something rendered through a lazy import must wait for it; check new ones with the race script.

In the code:
- Install: `cd frontend && npx --yes npm@11 ci --no-audit --no-fund`
- Targeted run: `npx vitest run <files>`; race check: `npm run test:race -- <file>`
- Build and lint: `npm run build`, `npx eslint <changed files>`
- Not this: `npm run test:run` (whole suite) while a PR is waiting to be opened.
