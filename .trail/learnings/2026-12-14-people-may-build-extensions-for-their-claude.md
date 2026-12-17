---
title: "People may build extensions for their own instance with their own signing key, at their own risk; store extensions are free for now and the licence machinery s…"
author: Claude
date: 2026-12-14
branch: claude/exciting-cori-sfvksb
cost: { minutes: 550, tokens: 4856380 }
id: l-f60285cb
scope: repo
status: active
src: agent
touches:
  - Dockerfile
  - CHANGELOG.md
  - CLAUDE.md
  - VERSION
  - frontend/UI_GUIDELINES.md
  - frontend/src/components/AiSuggestPanel.tsx
  - frontend/src/components/CardLogoAvatar.test.tsx
  - frontend/src/components/CardLogoAvatar.tsx
  - frontend/src/components/EolLinkSection.tsx
  - frontend/src/components/IconPicker.test.tsx
---

## Decided
The owner decided (9–14 Dec 2026) two things together.

1. Self-built extensions are supported without the vendor being involved. An operator registers their own public key on the server, signs a single bundle, and uploads it on the Installed tab. It is at their own risk: backend extension code runs inside the backend process and UI code runs in every user's session, so "limited to the SDK" is a convention the lint checks, not a sandbox. Nothing self-built ever appears in the store.
2. Store extensions are free from now on. Charging may come back later, so licences, entitlements, the Buy / trial flows and the grant mechanism all stay in core and keep working; they are just not needed by most installs. The admin page only shows licence and purchase prompts when licensing is relevant on that instance.

Rules that make the two coexist:
- Operator keys are a separate list that only bundle verification reads. The vendor key map and the store address stay constants in code.
- The extension key prefix is the origin, enforced in both directions at install and again at every boot: a locally signed bundle must be named `local-…`, a vendor-signed one must not. No database column, no migration.
- A `local-…` extension runs without a licence by reusing the existing "free" state; the API reports an origin so the UI can mark it "Self-built".
- A self-built extension may declare every grant a store extension can (owner's choice, 14 Dec).
- The public repo carries one English-only authoring page and a small sample extension that a test packs and loads, so a core change that breaks self-builders is caught in CI. The vendor's own authoring guide stays private.
When an English UI string is reworded and /translate re-translates it, run the test files of the page that shows it, not only the i18n parity tests. Done on 14 Dec 2026 for the Extensions admin page.
The owner asked (2026-12-14) for a community library where people share extensions with as little involvement from him as possible, ideally none, without opening the door to destructive, abusive or spam submissions. His choices:

- Data-only extensions (content, extra card fields) are checked, merged and published by automation and install in one click. Extensions that carry backend or UI code are listed automatically as well, but an instance installs one only after its operator has trusted that author's key.
- The Community section is shown on every instance by default, clearly labelled as not built or reviewed by Turbo EA, and an operator can switch it off with a setting.
- A new listing or version becomes installable 72 hours after it is merged.
- An extension belongs to the GitHub account that first submitted it; only that account can update it. The binding is to the account's numeric id, so a re-registered username cannot take an extension over.
- The repository carries the full scanner pipeline, and the checks block.

Why the split works without review: automation is trusted only with a tier that cannot run code, and core enforces that limit itself at install and at every boot. A compromise of the pipeline or its signing key can then add unwanted data an admin previews, and nothing more. Code stays behind a key the operator chose, signed by the author offline; the pipeline never signs code.
- An independent security review (14 Dec 2026) proved that checking a community pack's sheets by name was not enough: the importer matches a row to an existing card or tag group case-insensitively and splits a parent path its own way, so a pack could list an admin's card in its own Cards sheet and then attach relations, tags and child cards to it, all counted as "created" with nothing "updated".
- The rule is now held in the importer, on resolved ids: under append-only, a row the run creates may reference only cards, tags, tag groups and (for stakeholder roles) card types the same run created. Types are vocabulary: a new card of an existing card type is fine.
- Any sheet that does not report what it attaches to is refused under append-only, so a section added to the engine later is refused until someone adds it on purpose.
- Flags that reach beyond the row (built-in, mandatory, approval status, active principle, enabled regulation) are fixed on created rows and left out of the comparison with an existing row, so an admin who activates a pack's principle does not turn a re-install into a refusal.
- Fields a community pack adds to existing card types: never required, weight 0, no placement, key prefix `comm_`.
- A key `local-<publisher>--<name>` belongs to the publisher tier whether or not that publisher is configured. Otherwise trusting publisher foo later would hand it an extension the operator built under `local-foo--x`.
- A revocation refuses a catalogue install of either tier and a file upload of a community pack, but not a file upload of a publisher-tier bundle: the cached list can be poisoned, and the operator chose that key.
On 17 December 2026 the owner shortened the wait between a submission being merged into the community library and its publication from 72 hours to 48. The first listing had just been merged and the owner asked for the shorter wait the same morning. The wait is the owner's window to revoke a bad submission before any instance can install it, so its length is the owner's call, not a technical limit.

## Tried and ruled out
- Vendor-issued developer certificates (the vendor signs a statement that a customer key may sign bundles for one instance). It keeps a single root of trust and tells the vendor who is building, but the owner does not want to be involved at all.
- Registering the key in the admin UI instead of the server environment: registering a key grants code execution on the server, so it belongs to whoever controls the host, not to anyone with an admin login.
- Reserving the capability-unlock grants for vendor-signed extensions. It would have kept a lever for charging later; the owner chose the simpler rule.
- A new entitlement state for local extensions: every gate already treats "free" correctly, and a new literal risks a missed check.
- Running extensions out of process to make the SDK limit real: a rewrite of the bridge model, not worth it for this.
- Publishing nothing beyond the admin page: authors would start from a blank folder and ask in Discussions.
- One community key that signs everything, code included: a single stolen secret would run code on every instance.
- Vendor review of each submission: the owner does not want to be involved.
- Letting a community content pack upsert like a vendor pack: an upsert by natural key can overwrite a customer's own card types or cards. A community pack only adds; a row that would change something existing refuses the install.
- Calculations and surveys in community packs: a calculation rewrites values on existing cards and a survey addresses people.
- Remote logos and screenshots in community listings (first version): unreviewed images on every instance.
- A revocation that disables an installed extension automatically: a hostile list could then switch things off. Revocation blocks installs and updates and flags what is installed.
- Keeping the name-based checker as the only gate: any difference between how the checker and the importer read a cell is a bypass.
- Recording which pack created which row (provenance), so a later version could link to an earlier version's cards: needs a table and a migration; left out. Consequence accepted: a later version of a community pack can add self-contained content only.
- Making a revoked upload a confirmable warning: needs a frontend change; the tier split does the job.
Nothing else was considered. An earlier learning (14 December, on people building extensions for their own use) still says 72 hours; that number is out of date, the rest of it holds.

## Watch out
- If the operator removes their key from the environment, installed `local-…` extensions fail the boot re-verification and are quarantined. Data is kept; that is the intended fail-closed behaviour and is documented.
- The SDK is now a public contract for people the vendor cannot fix in lockstep: additive at a minor, removals only at a major.
- A catalogue row or store download named `local-…` is refused, and a store download whose bundle key differs from the requested one is refused.
- "Free" for a store extension lives in its signed manifest. A listing marked free before the free build is published makes Install fail for people without a licence, so the build is released first and the listing flipped second.

In the code:
- `EXTENSION_LOCAL_PUBLIC_KEYS` (backend setting), `backend/app/core/extension_signing.py` (`local_public_keys`, `verify_bundle_signature`), `backend/app/services/extensions/bundle.py` (`LOCAL_KEY_PREFIX`, `check_origin`), `loader.py` (`_verify_installed_dir`), `registry.py` (`entitlement`), `store_catalog.py` (`fetch_store_catalog`).
- `scripts/extension-tools/teax.py` (prefix mirror, SDK-import lint), `examples/extensions/local-hello/`, `docs/admin/extension-authoring.md`.
- `frontend/src/features/admin/extensions/` (`OriginChip`, `licensingRelevant` in `storeActionRules.ts`).
The parity tests (src/i18n, check_locales.py) passed while a page test failed: it renders the page in Spanish and looks for a fragment of the old Spanish sentence. Nothing in the locale checks knows a test quotes a translation.

In the code: frontend/src/features/admin/ExtensionsAdmin.part2.mutation.test.tsx ("Spanish locale > translates the page chrome") quotes es/admin.json `extensions.consulting`, `extensions.intro` and the instance-ID hint. `npx vitest run src/features/admin src/lib` covers it.
- The community key map in core ships empty until the owner generates the key pair; the private half lives only in the community repository's secret. Never generate or hold it in a session.
- Each key prefix has exactly one class of signer (vendor, operator, named publisher, community). Adding a tier means adding a prefix and enforcing it both ways, as for the earlier self-built tier.
- The index is untrusted input: nothing in it steers a download, and every entry is validated field by field.

In the code: `backend/app/core/extension_signing.py`, `backend/app/services/extensions/bundle.py` (`check_origin`), `backend/app/services/extensions/community_catalog.py`, setting `EXTENSION_COMMUNITY_URL`, repository `vincentmakes/turbo-ea-community-extensions`.
- The checker in bundle.py (and its teax mirror) is the readable early refusal; the importer is the rule. Change both.
- An absent field weight counts 1 and lowers existing cards' data quality.
- An install row records no source, so a publisher bundle downloaded from the catalogue is not re-checked against a revocation that arrives between download and apply.

In the code: backend/app/services/workspace_io/append_only.py (ledger, APPEND_ONLY_SECTIONS, APPEND_ONLY_CLAMPS, COLUMN_CLASSES), applier.py, bundle.py (COMMUNITY_REFUSED_VALUES, key_origin), field_contributions.py (contributions_live), tests test_extension_community_append_only_resolved.py, test_append_only_columns.py.
The number is stated in two repositories and they must move together: the limit and its tests live in the community library's repository, and this repository's user manual repeats it on two pages plus nine translated copies. In Russian the noun changes with the number (72 часа, 48 часов), so a numeral swap alone is wrong there. The release process's "48–72 hours" bake for release candidates is unrelated.

In the code: `docs/admin/extensions.md` (and `extensions.<locale>.md`), `docs/admin/extension-authoring.md`; in the community repository `tools/community/limits.py` (`PUBLISH_DELAY_SECONDS`).
