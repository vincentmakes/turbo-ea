---
title: "A public portal serves only the view it was published with, and its search reads only what it shows: the name, the description while shown, never the alias"
author: Claude
date: 2026-12-23
branch: claude/relaxed-pascal-xkp1mf
cost: { minutes: 19, tokens: 248577 }
id: l-08ee49a4
scope: repo
status: active
src: agent
touches:
  - backend/app/api/v1/web_portals.py
  - backend/app/services/card_search.py
  - backend/app/services/portal_card_filters.py
  - backend/tests/api/test_web_portals_public_shaping.py
  - backend/app/services/portal_visibility.py
---

## Decided
On 23 December 2026 the owner had two private reports about public web portals checked against the code. Both were correct, and the owner chose how to fix them.

- A portal's public routes answer only for the view the portal was published with (card list, portfolio board, process navigator), and a board portal goes dark on every route, its metadata included, when its module is switched off. One guard is called first by every public portal route, and a source-scan test fails a route that skips it.
- A board portal's metadata no longer lists tag groups or relation types: no board reads them.
- Portal search matches the card name, and the description only while the portal shows it. It no longer matches the alias. The in-app search boxes keep all three texts.
- Delivery was a normal public branch so CI runs, with sober wording. The changelog entries are under Security and credit the reporter. One release carries both fixes.
- The owner decides alone whether an advisory is published or a CVE requested. The agent writes nothing on GitHub about it.

## Tried and ruled out
- Keeping the alias searchable on a portal, as the reporter's patch did because a test from the alias search work expected it: a portal never shows the alias, so a search that matches it lets a visitor work the alias out from the hit counts, the same way as a hidden description.
- Fixing only the two card-list routes: the metadata route had the same missing check for the module switch, and the next route added would have had it too.
- An exemption list in the new guard test: the metadata route calls the guard with every view instead, so there is no list to grow.
- Treating "run Turbo EA on the internal network" as making the reports out of scope: the setup guide names the public portal as a feature meant to reach people outside that boundary, and the portal guide promises that names are off by default.

## Watch out
- A value a portal hides must not influence the rows, their order or the total. Filters and sorting were covered in October; search was the path that was missed. A new visitor input (a new filter, sort or search column) owes the same check.
- The October fix of the same kind shipped as a plain Security changelog entry with no advisory. Whether a later report of the same kind becomes an advisory or a CVE is asked of the owner each time.
- A cloud session cannot read a draft advisory, so the advisory ids go into the changelog only when the owner gives them.

In the code: `backend/app/api/v1/web_portals.py` (`_require_portal_view`, `_VIEW_MODULES`, `get_public_portal`, `get_public_portal_cards`), `backend/app/services/card_search.py` (`card_search_filter`, `card_search_rank` keyword switches), `backend/app/services/portal_card_filters.py` (`public_search`), `backend/tests/services/test_portal_view_guard.py`, `backend/tests/api/test_web_portals_public_shaping.py` (`TestHiddenValuesCannotBeProbed`), `.claude/rules/public-access.md`.
