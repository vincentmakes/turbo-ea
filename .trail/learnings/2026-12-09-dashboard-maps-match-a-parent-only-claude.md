---
title: "Dashboard maps match a parent only on the ancestors the reader can see, and read a state or province as its country"
author: Claude
date: 2026-12-09
branch: claude/busy-hypatia-wezt4w
cost: { minutes: 153, tokens: 1160073 }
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
  - backend/tests/api/test_dashboards_places.py
  - backend/tests/services/test_dashboard_places.py
  - backend/tests/services/test_dashboard_service.py
  - backend/tests/services/test_geo_gazetteer.py
  - frontend/src/features/dashboard/customize/sections/MapSection.tsx
  - frontend/src/components/charts/worldMap.test.tsx
---

## Decided
- The user asked (Dec 2026) for a dashboard map of organizations, dots sized by head count, filtered to one parent's subtree so two maps can show two divisions. Organization's `location` is free text ("Munich, Germany"); nothing holds coordinates. Locations are matched against a bundled offline gazetteer (GeoNames cities of 15,000 or more, CC BY 4.0, plus Natural Earth country label points), chosen by the user over a geocoder: an air-gapped install must map and a location must not leave the instance. Unmatched texts are counted and sampled, never guessed.
- "Only beneath" is stored as a name path (never an id: dashboard rule 2). It is matched by `match_beneath` on each card's path made of the ancestors the READER can read, exactly what `GET /cards/{id}/hierarchy` shows them and so what the editor stores. An exact path wins over a bare name at another depth; a bare name found at two depths is ambiguous; a missing parent and a hidden one answer the same 400.
- A dot's size is a leaf sum over placed cards that carry a size: a child with no head count, or a cost outside the fiscal year, does not cancel its parent's.
- The last comma segment is read for every country it can mean, a country first and then the states, provinces and nations in `REGIONS` ("CA" is Canada and California, "GA" Gabon and Georgia, "Georgia" the country and the state); the city decides. Without a city, a country point only when the segment means exactly one country. A whole text that is a country ("Trinidad and Tobago") is that country, not its first "and" city.
- The world map's countries are kept quiet with `silent: true` (plus `emphasis` / `select` disabled) on the `geo` component, never with `tooltip: { show: false }`.
- A last part of three letters or fewer ("GE", "BE", "MI", "FRA") names a country only when the city before it is found in that country. When it is not, the code is set aside and the city is read on its own (most populous of that name). A canton, Land, province or state is written with the same letters as some country: the final review found "Genève, GE" drawn in Georgia, "Bern, BE" in Belgium, "Milano, MI" in the US, "Mumbai, MH" on the Marshall Islands.
- A spelled-out country is never set aside: "Frankfurt, France" stays on France's point.
- An unknown town with a code ("Smallville, FR") still lands on the code's country. That keeps the ISO style working for towns under 15,000 people; the cost is that a small Swiss village with a canton code that is a country ("Satigny, GE") still lands on that country. Accepted, the tooltip names the country.
- Whole-text placeholders that the list would place are refused by a short stop list (NA, no, APAC, Asia, Central). Each entry must be something the bundled list really places; a test checks that.
- A location text over 200 characters is not read, and runs of spaces are collapsed first. The city splitter's regex backtracked quadratically over a run of spaces: 20 s for a 50,000-character field, on the event loop, for every map request of that type.
- The parent stored by name ("Only beneath") is served to everyone who can open the dashboard, like a widget title. The owner chose name over id; the editor and the guide now say so. Serving it only to managers would mean the endpoint reading the stored widget instead of taking the name as a parameter.
The two loops that read the card hierarchy for a dashboard map now end by construction: the walk up a card's ancestors takes at most as many steps as the mapping has cards, and the loader asks the database for each parent once. No single changed operator can make either run for ever.
The owner chose these on 2026-12-10, after the map chart was merged:
- The mouse wheel over a map scrolls the dashboard; the map is dragged, not wheel-zoomed.
- A location whose place is not in the city list and whose last part is a two- or three-letter code ("Satigny, GE", "Smalltown, US") is counted as not placed. Only a spelled-out country puts the card on the country.
- The "Only beneath" picker lists cards as an indented hierarchy.
- The GeoNames credit is in the guide, and the notices file ships in the backend and frontend images.
- Kept as they were: the parent's name path stays readable by everyone who can open the dashboard, and two same-named cards under one parent are refused as ambiguous.

## Tried and ruled out
- `CardResolver` for the parent (the first version, flagged by the Opus review): its paths are the full ancestor chain, so a reader could confirm a hidden ancestor's name by probing "Hidden / Child", and the editor's path, built from the hierarchy the reader sees, did not match for anyone with a hidden ancestor. Its literal fallback also made a root's bare name ambiguous with a nested namesake.
- Reading the last segment as a country only: "Chicago, IL" landed in Israel, "Atlanta, GA" in Gabon, "Paris, TX" in France, "London, Ontario" in England.
- A country label point from the first ring of the first feature: Fiji (across the antimeridian) and Russia averaged to the wrong hemisphere and Australia landed on an island. The generator now unwraps rings across the antimeridian and keeps the largest ring across every feature sharing a numeric id.
- A CDN or a geocoding API (CSP `connect-src 'self'`, fails offline); the 1:110m outline (too coarse when zoomed to one country); every GeoNames alternate name (2.8 MB gzipped, pruned to 1.3 MB).
- `geo.tooltip.show: false` to stop countries raising a tooltip: ECharts builds a scatter item's tooltip model from the item, the series AND the coordinate system's model, so the geo's switch-off hid every dot's tooltip. The dots still highlighted on hover, which made it look like the tooltip was merely slow; option-shape unit tests passed because they pinned the bad key.
- Adding more region tables (Swiss cantons, German Länder, Italian provinces, Indian and Brazilian states): endless, and GeoNames' own admin codes are numeric for most of those countries, so they cannot be generated from the data.
- Counting "City, XX" as not placed when the city is known elsewhere: honest, but it would reject every Swiss and Italian address written the local way, while a trailing code that is no country at all ("Winterthur, ZH") was already read as the city alone. Same rule for both now.
- Loading the city list before the permission check so no database connection is held during the first parse: the sign-in dependency has already used the session by then, so it changes nothing. A lock makes two first maps share one parse instead.
- Treating "The runner has received a shutdown signal" (exit 143, no score) as a runner problem and re-running the job: the re-run died at the same mutant. That sameness is the signal that the cause is in the code.
- Blaming the newest test or the newest mutants: the run that passed had stalled for two minutes in the same place and survived by timing alone.
- A dot on the country the code names: right for "Smalltown, US", wrong for every canton, Land or province whose code is also a country's. The owner preferred no dot to a wrong one.
- Counting three characters or fewer as a code in any script: "中国" is two characters and a spelled-out country. A code is ASCII.

## Watch out
- Kiribati's and Greenland's label points are far from their cities. That is geography (islands spread over an ocean, an ice sheet), not a generator bug.
- A map needs its world outline registered (`ensureWorldMap`) before `setOption`; the render guard registers a stub under `WORLD_MAP`.
- Renaming or moving an ancestor breaks a stored path; the widget then says to pick the card again.

In the code: `match_beneath`, `visible_path`, `subtree`, `_load_tree` and `leaf_ids` in backend/app/services/dashboard_places.py; `REGIONS`, `Gazetteer.readings` and `place_for` in backend/app/services/geo_gazetteer.py; `unwrapRing` / `bestRingById` in frontend/scripts/gen-gazetteer.mjs.
- Only a real ECharts instance catches this: the render guard drives `showTip` on a dot (SVG renderer in jsdom) and reads the tooltip text. A check of the option object alone cannot.

In the code: `buildMap` in frontend/src/features/dashboard/charts/buildOption.ts (geo block); test "a map dot explains itself on hover" in frontend/src/features/dashboard/charts/renderGuard.test.ts.
- "Georgetown, UK" now reads as Georgetown, Guyana (no Georgetown in the UK list). Any "known city + short code of a country it is not in" goes to the city.
- React 19 ignores a state update after unmount, so a "live" flag in an effect that only guards setState is dead code and a test that asserts "no console error" proves nothing.

In the code: backend/app/services/geo_gazetteer.py (CODE_MAX, NOT_A_PLACE, LOCATION_MAX, spellings, _first_city, _SEGMENT_SPLIT), backend/app/services/dashboard_places.py (SAMPLE_MAX, sample_text), frontend/src/features/dashboard/customize/sections/MapSection.tsx (beneathVisible), .claude/rules/dashboards.md.
A loop that ends only on a cycle check or on an empty answer becomes endless when a mutant flips that one check. The hung child then builds a list without end (about 110 MB a second here) and fills the runner before mutmut's timeout fires. The mutants that ended as `timeout` in the last passing run's artifact name the loop. A mutant can be emulated without the mutation tool: build the module from its source with the one line replaced, put it in `sys.modules`, cap memory with `resource.setrlimit(RLIMIT_AS, ...)`, and run the test file in that process.

In the code: `ancestors` and `_load_tree` in `backend/app/services/dashboard_places.py`; tests `TestLoadTree` and `test_ancestors_reach_the_top_of_a_chain_as_long_as_the_mapping` in `backend/tests/services/test_dashboard_places.py`; the trap line in `.claude/rules/dashboards.md`; artifact `mutation-backend` (`mutation-backend.json`, `raw_status: timeout`).
"Smalltown, USA" and "Nowhere, UK" are unplaced too. That is the accepted cost, not a bug to fix by listing codes.

In the code: `is_code` and `place_for` in `backend/app/services/geo_gazetteer.py`; `roam: "move"` in `frontend/src/features/dashboard/charts/buildOption.ts`; `hierarchy` on the picker in `MapSection.tsx`; `backend/tests/services/test_third_party_notices_packaging.py`.
