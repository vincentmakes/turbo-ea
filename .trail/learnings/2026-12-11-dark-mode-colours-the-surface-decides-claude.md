---
title: "Dark mode colours: the surface decides the text colour, the dark theme has its own blue, and it is enforced by the UI guidelines only"
author: Claude
date: 2026-12-11
branch: claude/confident-brahmagupta-h1uw08
cost: { minutes: 62, tokens: 702009 }
id: l-bd614d64
scope: repo
status: active
src: agent
touches:
  - frontend/src/lib/color.ts
  - frontend/src/features/reports/heatScale.ts
  - frontend/src/theme/index.ts
  - frontend/UI_GUIDELINES.md
  - frontend/src/features/bpm/ProcessNavigator.tsx
  - frontend/src/features/reports/ProcessMapReport.tsx
  - frontend/src/features/reports/CapabilityMapReport.tsx
---

## Decided
Issue 1522 (11 Dec 2026): the Process Map was unreadable in dark mode. The owner asked for an app-wide answer with UI rules, not a fix to one report, and chose: the dark theme's primary becomes the light brand blue; the rules are enforced by the UI guidelines and review only (no browser contrast gate in CI, no source scan, no new dependency); one pull request.

The rule set (UI guidelines section 3.18): text on a theme surface uses a theme text colour; text on a fill a component paints itself takes the ink computed from that fill; a translucent wash is not a fill; a hue written as text on the paper is lifted in the dark theme; a caption in a palette colour uses the light step on the dark paper; a scale is a light/dark pair.

## Tried and ruled out
- A chip on a heat header as a wash toward the ink colour: the chip then loses contrast against its own text. The wash moves the fill away from the ink instead (white under dark ink, black under white ink).
- Changing the white text on admin-chosen and status fills (white on orange, green, amber chips): it is the same in both themes, repaints light mode, and the white bias on card-type colours is an earlier deliberate choice. Left as is and reported to the owner as a separate decision.
- Keeping the ink threshold on the data value (white above 65 or 70 percent): two scales with different ends need two thresholds and both were wrong; in light mode the mid-blue steps now carry dark ink.
- Running the whole frontend suite locally to check a theme change: the theme and the colour helpers are imported almost everywhere, so "related" tests are the whole suite. The owner asked to lean on CI for that.

## Watch out
- Palette steps named `.dark` are darker than `main`, so as text they sink into the dark paper; `"primary.50"` and similar are not in the palette and render nothing.
- A hook that returns the theme-bound function keeps call sites free of logic, which is also what keeps the mutation gate from asking for a dark and a light render test per call site.
- The frontend lockfile needs npm 11 (`npx -y npm@11 ci`); npm 10 fails with a lock mismatch.
- A one-off Playwright + axe-core crawl of every screenshot route in both themes found the sites; it lives outside the repo on purpose.

In the code: `frontend/src/lib/color.ts` (`inkOn`, `washOn`, `paletteInk`), `frontend/src/hooks/useReadableColor.ts`, `frontend/src/components/filters/stateChipSx.ts`, `frontend/src/features/reports/heatScale.ts` (`HEAT_SCALES.{light,dark}`, `heatInk`), `frontend/src/theme/index.ts` (primary per mode), `frontend/UI_GUIDELINES.md` §3.18, `.claude/rules/frontend-patterns.md`.
