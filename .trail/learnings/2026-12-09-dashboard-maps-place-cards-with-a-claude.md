---
title: "Dashboard maps place cards with a bundled offline city list, scope a subtree by name path, and size dots by the leaf sum"
author: Claude
date: 2026-12-09
branch: claude/busy-hypatia-wezt4w
cost: { minutes: 42, tokens: 739210 }
id: l-8d361f49
scope: repo
status: active
src: agent
touches:
  - frontend/src/components/charts/EChart.test.tsx
  - frontend/src/components/charts/EChart.tsx
  - frontend/src/components/charts/worldMap.test.tsx
  - frontend/src/components/charts/worldMap.ts
  - frontend/src/features/dashboard/charts/buildMap.test.ts
  - frontend/src/features/dashboard/charts/buildOption.ts
  - frontend/src/features/dashboard/charts/renderGuard.test.ts
  - frontend/src/features/dashboard/customize/WidgetConfigDialog.test.tsx
  - frontend/src/features/dashboard/customize/WidgetConfigDialog.tsx
  - frontend/src/features/dashboard/customize/catalogue.test.ts
---

## Decided
- The user asked (Dec 2026) for a dashboard map of organizations, dots sized by head count, filtered to one parent's subtree so two maps can show two divisions. Organization's `location` is free text ("Munich, Germany"), with no coordinates anywhere.
- Locations are matched against a bundled offline gazetteer (GeoNames cities of 15,000 or more, CC BY 4.0, plus Natural Earth country label points), chosen by the user over an external geocoder. An air-gapped install must still map, and a card's location must not leave the instance. Unmatched texts are counted and sampled ("N not placed"), never guessed.
- The subtree root ("Only beneath") is stored as a name path resolved by `CardResolver` through the reader's read scope, never as an id. This is dashboard rule 2: no ids in a widget config, and the config must survive a workspace transfer. A missing parent and a hidden one answer the same 400, and an ambiguous one names no candidates.
- One dot per place. A dot's size is the size field summed over placed cards with no other placed card beneath them (the leaf sum), so a parent's head count is not added on top of its children's. Without a size field the dot counts cards.
- The location, size and subtree keys sit beside the query, not inside `DashboardQuery`, so the KPI snapshot key and `_query_params` stay unchanged (the bubble precedent).

## Tried and ruled out
- A CDN or a geocoding API: the CSP is `connect-src 'self'`, and it fails offline.
- The 1:110m world outline: too coarse once the map zooms to one country. 1:50m costs 233 KB gzipped as a lazy chunk.
- Keeping every GeoNames alternate name: 2.8 MB gzipped. Pruned to cities of 100k or more and seven scripts, which gives 1.3 MB.

## Watch out
- A map needs its world outline registered (`ensureWorldMap`) before `setOption`. The widget waits on `useWorldMap`, and the render guard registers a stub outline under `WORLD_MAP`.
- A name path is the exact ancestor chain from the root. Renaming or moving an ancestor breaks a stored path, and the widget then shows `placesParentNotFound`, telling the user to pick the card again.

In the code: backend/app/services/geo_gazetteer.py, backend/app/services/dashboard_places.py, GET /dashboards/places in backend/app/api/v1/dashboards.py, frontend/src/components/charts/worldMap.ts, buildMap in frontend/src/features/dashboard/charts/buildOption.ts, frontend/src/features/dashboard/customize/sections/MapSection.tsx. Regenerate the data with `node frontend/scripts/gen-gazetteer.mjs <geonamescache data dir>`.
