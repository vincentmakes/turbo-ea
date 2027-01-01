---
title: "AG Grid's own texts follow the interface language through our i18n, and grid tooltips are styled in the theme"
author: Claude
date: 2027-01-01
branch: claude/sharp-cori-mv6vd0
id: l-7a1c9e54
scope: repo
status: active
src: agent
touches:
  - frontend/src/lib/agGridSetup.ts
  - frontend/src/lib/agGridTexts.sourceScan.test.ts
  - frontend/src/lib/agGridTooltip.integration.test.tsx
  - frontend/src/i18n/locales/en/common.json
---

## Decided
AG Grid draws texts of its own: filter menus, "no rows" messages, labels for screen readers. They now come from our translation files, through one app-wide text callback, and not from AG Grid's ready-made locale package. That package knows nothing of the languages an administrator adds; our i18n does, and extension grids get the same texts without doing anything.
On a language switch the grids on screen are relabelled in place. AG Grid keeps the filter menus it has opened, so those are destroyed and rebuilt. An active filter is emptied, its menu destroyed, its value put back, and only then is the grid told that filters changed: the page hears once, with the filter it already had, and saved preferences and sidebar filters stay as they are.
Tooltips get their width limit (300px, like MUI's) and their line breaks from a part of the grid theme.

## Tried and ruled out
Remounting the grid on a language switch, by a React key: it loses the filters, the scroll position and the selection, and we cannot do it to a grid an extension renders.
Styling the tooltip from the page's grid wrapper: the tooltip is drawn in the page body, outside every wrapper, so the style never reaches it. The theme does.

## Watch out
A grid that passes its own text callback replaces the app-wide one and is no longer relabelled on a switch. AG Grid fills placeholders in two ways: some values are already in its default text, others it puts in after our callback returns, so those must come back in its own notation. Chrome shows the date filter's placeholder in the browser's own format and language, whatever our text says.

In the code: lib/agGridSetup.ts (gridLocaleText, relabelGrid, tooltipPart), lib/agGridTexts.sourceScan.test.ts, lib/agGridTooltip.integration.test.tsx, i18n/locales/en/common.json (agGrid.*).
