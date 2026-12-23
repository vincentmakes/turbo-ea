---
title: "A public portal serves only the view it was published with, and its search reads only what it shows: the name, the description while shown, never the alias"
author: Claude
date: 2026-12-23
branch: claude/relaxed-pascal-xkp1mf
cost: { minutes: 29, tokens: 484674 }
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
  - SECURITY.md
  - CHANGELOG.md
  - VERSION
  - backend/tests/api/test_web_portals_bpm.py
  - backend/tests/api/test_web_portals_extended.py
---

## Decided
On 23 December 2026 the owner had two private reports about public web portals checked against the code. Both were correct, and the owner chose how to fix them.

- A portal's public routes answer only for the view the portal was published with (card list, portfolio board, process navigator), and a board portal goes dark on every route, its metadata included, when its module is switched off. One guard is called first by every public portal route, and a source-scan test fails a route that skips it.
- A board portal's metadata no longer lists tag groups or relation types: no board reads them.
- Portal search matches the card name, and the description only while the portal shows it. It no longer matches the alias. The in-app search boxes keep all three texts.
- Delivery was a normal public branch so CI runs, with sober wording. The changelog entries are under Security and credit the reporter. One release carries both fixes.
- The owner decides alone whether an advisory is published or a CVE requested. The agent writes nothing on GitHub about it.
The owner decided (23 December 2026) when a CVE is requested for a security advisory, after the reporter of the two portal findings asked for one on each. A CVE is requested when a released version, in its default or a documented configuration, returns or changes data directly across a boundary the product enforces (sign-in, a permission, a card's visibility, what a public portal publishes). An advisory with reporter credit, and no CVE, is published for a leak by inference (hidden data deduced from a count, an order or a response time), for a remaining case of a weakness class already fixed and announced, and for hardening. This replaces the earlier statement in this learning that the advisory-or-CVE question is open each time: the rule now answers it, and the owner still takes the decision per advisory. An agent never requests, withdraws or comments on an advisory or a CVE.

## Tried and ruled out
- Keeping the alias searchable on a portal, as the reporter's patch did because a test from the alias search work expected it: a portal never shows the alias, so a search that matches it lets a visitor work the alias out from the hit counts, the same way as a hidden description.
- Fixing only the two card-list routes: the metadata route had the same missing check for the module switch, and the next route added would have had it too.
- An exemption list in the new guard test: the metadata route calls the guard with every view instead, so there is no list to grow.
- Treating "run Turbo EA on the internal network" as making the reports out of scope: the setup guide names the public portal as a feature meant to reach people outside that boundary, and the portal guide promises that names are off by default.
A CVE for every finding that scores Medium on the CVSS base metrics: the base score does not separate a direct read from a letter-by-letter inference, and one class of weakness (a hidden value changing rows, order or total on a public portal) can be reported piece by piece, which would give one CVE per piece.
Deciding case by case with no written rule: the answer then depends on who asks, and the owner has to argue it each time.

## Watch out
- A value a portal hides must not influence the rows, their order or the total. Filters and sorting were covered in October; search was the path that was missed. A new visitor input (a new filter, sort or search column) owes the same check.
- The October fix of the same kind shipped as a plain Security changelog entry with no advisory. Whether a later report of the same kind becomes an advisory or a CVE is asked of the owner each time.
- A cloud session cannot read a draft advisory, so the advisory ids go into the changelog only when the owner gives them.

In the code: `backend/app/api/v1/web_portals.py` (`_require_portal_view`, `_VIEW_MODULES`, `get_public_portal`, `get_public_portal_cards`), `backend/app/services/card_search.py` (`card_search_filter`, `card_search_rank` keyword switches), `backend/app/services/portal_card_filters.py` (`public_search`), `backend/tests/services/test_portal_view_guard.py`, `backend/tests/api/test_web_portals_public_shaping.py` (`TestHiddenValuesCannotBeProbed`), `.claude/rules/public-access.md`.
Declining a CVE hides nothing: the advisory is still published with the fix and the credit. A reporter can still ask MITRE for a CVE directly; that is no reason to change the rule.
The rule applies from this date; earlier advisories were not re-read against it.

In the code: `SECURITY.md`, section "CVE requests". One example of each side, both fixed in 2.248.1: the board portal answering the card-list routes (direct, CVE requested) and the portal search matching a hidden description (inference and a leftover of the 2.157.4 class, no CVE).
