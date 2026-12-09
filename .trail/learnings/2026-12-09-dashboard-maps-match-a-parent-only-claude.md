---
title: "Dashboard maps match a parent only on the ancestors the reader can see, and read a state or province as its country"
author: Claude
date: 2026-12-09
branch: claude/busy-hypatia-wezt4w
cost: { minutes: 23, tokens: 152121 }
id: l-4271c919
scope: repo
status: active
replaces: l-8d361f49
src: agent
touches:
  - backend/app/services/dashboard_places.py
  - backend/app/services/geo_gazetteer.py
  - frontend/scripts/gen-gazetteer.mjs
  - frontend/src/features/dashboard/charts/buildOption.ts
---

## Decided
- The user asked (Dec 2026) for a dashboard map of organizations, dots sized by head count, filtered to one parent's subtree so two maps can show two divisions. Organization's `location` is free text ("Munich, Germany"); nothing holds coordinates. Locations are matched against a bundled offline gazetteer (GeoNames cities of 15,000 or more, CC BY 4.0, plus Natural Earth country label points), chosen by the user over a geocoder: an air-gapped install must map and a location must not leave the instance. Unmatched texts are counted and sampled, never guessed.
- "Only beneath" is stored as a name path (never an id: dashboard rule 2). It is matched by `match_beneath` on each card's path made of the ancestors the READER can read, exactly what `GET /cards/{id}/hierarchy` shows them and so what the editor stores. An exact path wins over a bare name at another depth; a bare name found at two depths is ambiguous; a missing parent and a hidden one answer the same 400.
- A dot's size is a leaf sum over placed cards that carry a size: a child with no head count, or a cost outside the fiscal year, does not cancel its parent's.
- The last comma segment is read for every country it can mean, a country first and then the states, provinces and nations in `REGIONS` ("CA" is Canada and California, "GA" Gabon and Georgia, "Georgia" the country and the state); the city decides. Without a city, a country point only when the segment means exactly one country. A whole text that is a country ("Trinidad and Tobago") is that country, not its first "and" city.
- The world map's countries are kept quiet with `silent: true` (plus `emphasis` / `select` disabled) on the `geo` component, never with `tooltip: { show: false }`.

## Tried and ruled out
- `CardResolver` for the parent (the first version, flagged by the Opus review): its paths are the full ancestor chain, so a reader could confirm a hidden ancestor's name by probing "Hidden / Child", and the editor's path, built from the hierarchy the reader sees, did not match for anyone with a hidden ancestor. Its literal fallback also made a root's bare name ambiguous with a nested namesake.
- Reading the last segment as a country only: "Chicago, IL" landed in Israel, "Atlanta, GA" in Gabon, "Paris, TX" in France, "London, Ontario" in England.
- A country label point from the first ring of the first feature: Fiji (across the antimeridian) and Russia averaged to the wrong hemisphere and Australia landed on an island. The generator now unwraps rings across the antimeridian and keeps the largest ring across every feature sharing a numeric id.
- A CDN or a geocoding API (CSP `connect-src 'self'`, fails offline); the 1:110m outline (too coarse when zoomed to one country); every GeoNames alternate name (2.8 MB gzipped, pruned to 1.3 MB).
- `geo.tooltip.show: false` to stop countries raising a tooltip: ECharts builds a scatter item's tooltip model from the item, the series AND the coordinate system's model, so the geo's switch-off hid every dot's tooltip. The dots still highlighted on hover, which made it look like the tooltip was merely slow; option-shape unit tests passed because they pinned the bad key.

## Watch out
- Kiribati's and Greenland's label points are far from their cities. That is geography (islands spread over an ocean, an ice sheet), not a generator bug.
- A map needs its world outline registered (`ensureWorldMap`) before `setOption`; the render guard registers a stub under `WORLD_MAP`.
- Renaming or moving an ancestor breaks a stored path; the widget then says to pick the card again.

In the code: `match_beneath`, `visible_path`, `subtree`, `_load_tree` and `leaf_ids` in backend/app/services/dashboard_places.py; `REGIONS`, `Gazetteer.readings` and `place_for` in backend/app/services/geo_gazetteer.py; `unwrapRing` / `bestRingById` in frontend/scripts/gen-gazetteer.mjs.
- Only a real ECharts instance catches this: the render guard drives `showTip` on a dot (SVG renderer in jsdom) and reads the tooltip text. A check of the option object alone cannot.

In the code: `buildMap` in frontend/src/features/dashboard/charts/buildOption.ts (geo block); test "a map dot explains itself on hover" in frontend/src/features/dashboard/charts/renderGuard.test.ts.
