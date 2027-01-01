# Contributing to Turbo EA

Thank you for your interest in Turbo EA. Before diving in, please read the note below.

---

## A Note from the Maintainer

Turbo EA is a solo side project. I build and maintain it in my free time, and I rely on
paid AI tooling to keep up the pace. If you're curious about the backstory,
[here's why I built it](https://www.turbo-ea.org/blog/why-i-built-turbo-ea). I genuinely
appreciate every star, issue, donation, and kind word — they make it worth continuing.

**PRs will be closed automatically.**   
Reviewing PRs properly takes real time and focus that I don't reliably have. 

If you want to help, the best ways are:

- **Found a bug?** [Open an issue](../../issues/new) with steps to reproduce, expected
  behavior, and actual behavior. Clear, minimal reproductions get looked at first.
- **Have an idea or improvement in mind?** [Start a discussion](../../discussions/new)
  in the Ideas category. This is the right place to float suggestions, get early
  feedback, and see whether something fits the project direction before anyone writes
  code.
- **Security vulnerability?** Please do not open a public issue. Use a [private
  security advisory](https://github.com/vincentmakes/turbo-ea/security/advisories/new)
  instead — see [SECURITY.md](SECURITY.md) for the full policy, supported versions,
  and what's in scope.
- **Want to support the project financially?** Donations are genuinely appreciated and
  help offset the cost of the AI tooling that makes this project possible. You can find
  sponsorship options on my GitHub profile.

Please be kind. This project costs me real time and money to run. Constructive, patient
communication goes a long way.

---

## Introduce Yourself

The discussions are a place where people who run Turbo EA talk to each other and to me.
They are not an anonymous help desk. A feature idea or a request for modelling advice
can take me hours to read, answer and build, and I want to know who I am doing that for.
It also makes the answer better: what suits a 200-person company evaluating the tool is
often wrong for a bank that has run it for a year.

**A quick question needs no introduction.** How to install, where a setting lives, what
an error means: ask in Q&A.

**Anything bigger does.** That covers every post in Ideas and General, and any question
that needs a long answer (modelling advice for your organisation, a review of your
setup, how to fit Turbo EA to your processes). Before or with your first such post, do
one of these:

- **Introduce yourself in the post.** The discussion form has an *About you* field. Give
  your role, your organisation and how you use Turbo EA (evaluating, pilot, production).
  Two or three lines are enough. If you cannot name your employer in public, its
  industry, size and country will do.
- **Fill in the [Turbo EA survey](https://tally.so/r/A7XvMW).** It takes a minute and
  nothing you enter is published without your agreement. Then say in your post that you
  filled it in.

You do this once. On later posts, one line in *About you* ("introduced myself in #123",
"filled in the survey") is enough.

A request from an account I know nothing about gets a pointer to this section and waits
until the introduction is there.

---

## Licensing of Contributions

From v1.67.0 onward, Turbo EA is licensed under the [Functional Source License 1.1
with MIT Future License (FSL-1.1-MIT)](LICENSE). Any contribution that does land in
the project is accepted under that same license — which means your work is guaranteed
to become MIT two years after the release it ships in.

Because this is a solo-maintained project, contributions are governed by the
lightweight [Developer Certificate of Origin](https://developercertificate.org/)
rather than a full CLA. Sign off every commit with:

```bash
git commit -s
```

The `-s` flag adds a `Signed-off-by: Your Name <you@example.com>` line, certifying that
you wrote the change (or have the right to submit it) and agree to it being distributed
under the project's license.

---

## Getting Started (for fork developers)

1. **Fork the repository** and clone it locally.
2. Follow the [README](README.md) to set up your development environment.
3. Create a feature branch from `main`:
   ```bash
   git checkout -b feature/your-feature-name main
   ```

## Branch Naming

Use descriptive branch names with a category prefix:

| Prefix | Purpose |
|--------|---------|
| `feature/` | New functionality |
| `fix/` | Bug fixes |
| `refactor/` | Code restructuring without behavior change |
| `docs/` | Documentation only |
| `chore/` | Maintenance, dependency updates, CI config |

Example: `feature/add-csv-import-validation`, `fix/stakeholder-permission-check`, `docs/update-bpm-screenshots`

---

## Making Changes

### Before You Code

- Check existing [issues](../../issues) and [discussions](../../discussions) to avoid duplicate work.
- For larger changes, open a discussion or issue first to get feedback on the approach.
- Read `CLAUDE.md` for codebase conventions — it is the single source of truth for architecture decisions and coding standards.
- Area-specific conventions live in path-scoped files under `.claude/rules/` (Claude Code loads each when a matching file is touched); read the one for the area you are changing.
- Reference tables — environment variables, database schema, metamodel defaults, RBAC registry, security runtime — are in [`dev/ARCHITECTURE.md`](dev/ARCHITECTURE.md).

### While You Code

Follow these project conventions (detailed in `CLAUDE.md`):

**Backend:**
- All route handlers in `backend/app/api/v1/`, one file per resource domain.
- Register new routes in `backend/app/api/v1/router.py`.
- Use `async def` for all handlers and DB operations.
- Permission checks are mandatory on every mutating endpoint.
- New permission keys go in `backend/app/core/permissions.py`.
- Schema changes require a new Alembic migration (sequential numbering).
- No raw SQL — use SQLAlchemy ORM.

**Frontend:**
- Route-level pages use `lazy()` imports in `App.tsx`.
- Use `api.get()` / `api.post()` / etc. from `src/api/client.ts`.
- All TypeScript interfaces in `src/types/index.ts`.
- MUI 6 components only — no other UI libraries.
- Icons via the `MaterialSymbol` component.

### Before You Submit

Run the linters and build to catch issues early:

```bash
# Backend
cd backend
ruff check .
ruff format .
pytest

# Frontend
cd frontend
npm run lint
npm run build

# Browser smoke suite (if you changed the diagram editor, the BPMN modeler,
# the PPM Gantt, the dependency view, the metamodel graph or a shared grid hook
# in frontend/src/components/grid). Needs a backend
# with the demo data on :8000 — `SEED_DEMO=true make dev-backend` in another
# terminal — and fetches the DrawIO build the image ships on first run.
make e2e

# Docs (if you changed anything in docs/ or mkdocs.yml)
pip install -r requirements-docs.txt
mkdocs build --strict

# OpenAPI spec (if you changed any backend route, schema, or VERSION)
python scripts/dump_openapi.py
git diff --stat docs/api/openapi.json   # commit this if it changed

# Mutation gate on what you changed (the PR's three Mutation Tests jobs).
# The backend part needs the test database: ./scripts/test.sh starts one.
make mutation-diff
```

### Mutation testing

Line coverage tells you a test *ran* a line. Mutation testing tells you a
test would *notice the line being wrong*: the tool makes small changes to the
code (`<` becomes `<=`, a condition becomes `True`, a value becomes `None`)
and a test suite earns a point only when one of its tests fails. A test with
no assertion covers code and kills nothing.

Every pull request is checked on the lines it adds or changes, by mutmut for
the backend and the MCP server and by StrykerJS for the frontend. The job
summary lists each surviving mutant as a small diff. For each one, in this
order:

1. **Add the assertion it exposes.** Almost always the right answer.
2. **Delete the code it proves dead**, if no behaviour depends on it.
3. **Suppress it with a reason**, only when the mutant is genuinely
   equivalent (it cannot change behaviour): `# pragma: no mutate, <reason>`
   in Python (a comma, not a colon, after `no mutate`) or
   `// Stryker disable next-line <Mutator>: <reason>` in TypeScript. List it
   in the PR's Test Plan. Stryker reads its comment only directly above the
   start of a syntax node: for a dependency array, put the array on its own
   line with the comment above it, not inside the callback before `}, [deps])`.
   `frontend/src/test/strykerPragmas.test.ts` fails a comment Stryker would
   ignore.

The rest of the codebase is measured by the nightly mutation run, which
keeps the **Mutation survivors (nightly)** issue up to date. A PR that only
adds tests to kill survivors from that list is welcome on its own; raise the
module's floor in `scripts/mutation/floors.toml` in the same PR. The full
guide, including how to read a result and run one module, is
[`scripts/mutation/README.md`](scripts/mutation/README.md).

---

## Maintaining the User Manual

The user manual lives in the `docs/` directory and is built with **MkDocs Material** + **mkdocs-static-i18n**. It deploys automatically to Cloudflare Pages on every push to `main`.

### Structure

```
docs/
├── index.md / index.es.md              ← Homepage & introduction
├── assets/img/{en,es}/                 ← Per-language screenshots
├── getting-started/login.md / .es.md   ← Accessing the platform
├── guide/                              ← Feature documentation
│   ├── dashboard.md / .es.md
│   ├── inventory.md / .es.md
│   └── ...
├── admin/                              ← Administration guides
│   ├── metamodel.md / .es.md
│   ├── users.md / .es.md
│   └── sso.md / .es.md
├── api/openapi.json                    ← Auto-generated FastAPI schema (do not hand-edit)
└── reference/glossary.md / .es.md      ← Glossary
```

### Regenerating the API Reference

`docs/api/openapi.json` powers the **API Reference** page (`docs/admin/api.md`), which embeds [Swagger UI](https://github.com/swagger-api/swagger-ui) (loaded from the `swagger-ui-dist` CDN — the same UI FastAPI serves at `/api/docs`) to render the live spec in the user manual. The file is **regenerated by CI** on every push to `main` that touches the backend, but you can refresh it locally any time:

```bash
python scripts/dump_openapi.py            # writes docs/api/openapi.json
mkdocs serve                              # preview at /admin/api/
```

The dump script imports `app.main:app` and calls `app.openapi()` — it does not connect to a database or run the lifespan, so a backend install (`cd backend && pip install -e .`) is the only prerequisite. CI fails any PR whose committed spec drifts from the source — run the script, commit the result.

### i18n Convention

Files use a **suffix-based** naming scheme: `page.md` is English (default), `page.es.md` is Spanish, `page.de.md` is German, etc. Untranslated pages fall back to English automatically.

#### Translating with `/translate`

Author English only — the `en/*.json` locale files, the English `label`s in `backend/app/services/seed.py`, the English doc page and the `en` screenshot filename — and let the `/translate` Claude Code skill fill the nine other locales before you open the PR. The skill runs on a Sonnet subagent (`.claude/agents/translator.md`) and drives `scripts/i18n/check_locales.py`, which you can also run by hand:

- `python scripts/i18n/check_locales.py report [--base origin/main] [--json]` — every gap per locale: missing keys (nested-aware), placeholder mismatches, empty values, values equal to English among the keys this branch changed (*suspect*, non-fatal), doc pages with no or stale siblings and screenshot entries missing a translated filename (both non-fatal). Exits 1 on a missing key or a placeholder mismatch.
- `python scripts/i18n/check_locales.py todo <locale> --out <file.json>` — the keys that locale still needs, as `{"<namespace>:<key>": "<English value>"}`.
- `python scripts/i18n/check_locales.py apply <locale> <file.json>` — inserts the translated values at the English key position, keeping the file's layout; refuses an empty value, a placeholder mismatch, an unescaped ASCII `"` and, in French, « carte » used for a card.

If `frontend/src/i18n/i18n.test.ts` or `backend/tests/services/test_i18n_seed.py` still fails afterwards, run `report` again: a key nested under a namespace the test only checks at top level, or a seed `translations` dict missing a locale, is the usual cause.

### Editing Existing Pages

1. Find the Markdown file under `docs/` and its language-suffixed variants.
2. Edit the content — use `mkdocs serve` locally to preview changes.
3. If you update a screenshot, replace the PNG in `docs/assets/img/{locale}/` using the existing naming convention (`NN_short_description.png`).
4. Ensure you update **all language variants** if the change is structural (new sections, reordered content). Content-only translation updates can be done per-language.

### Adding a New Page

1. Create `docs/path/to/page.md` (English) and `docs/path/to/page.es.md` (Spanish).
2. Add the page to the `nav:` section in `mkdocs.yml`.
3. If the page includes screenshots, add them under `docs/assets/img/en/` and `docs/assets/img/es/` following the numbered naming pattern.

### Adding a New Language

1. Uncomment or add the locale block in `mkdocs.yml` → `plugins.i18n.languages`.
2. Add the locale to `plugins.search.lang` and `extra.alternate`.
3. Create `*.xx.md` files for each page (copy the English files as starting points):
   ```bash
   for f in $(find docs -name "*.md" ! -name "*.*.md"); do
     cp "$f" "${f%.md}.xx.md"
   done
   ```
4. Translate the content in each `.xx.md` file.
5. Add the corresponding screenshot folder `docs/assets/img/xx/` with localized screenshots. You can initially symlink or copy the English images and replace them as translations are captured.

### Screenshots

- Store in `docs/assets/img/{locale}/` (one folder per language).
- Naming: `NN_short_description.png` (e.g., `01_dashboard.png`, `22_create_card.png`).
- Take screenshots in the matching UI language.
- Reference with relative paths: `![alt](../assets/img/en/01_dashboard.png)`.

### Local Preview

```bash
pip install -r requirements-docs.txt
mkdocs serve
# → http://127.0.0.1:8000
```

### When to Update Docs

- **New feature**: Add or update the relevant guide page in all supported languages.
- **UI change**: Replace affected screenshots in all locale folders.
- **New admin setting**: Update the appropriate admin page.
- **Terminology change**: Update the glossary.

Use the `docs/` branch prefix for documentation-only PRs.

---

## Pull Request Process

### 1. Create Your PR

- Push your branch and open a pull request against `main`.
- Fill out the PR template completely (summary, test plan, checklist).
- Keep PRs focused — one logical change per PR. Large changes should be split into smaller, reviewable pieces.

### 2. PR Description

Write a clear description that helps reviewers understand:

- **What** changed and **why**.
- **How** to test it (specific steps, not just "run tests").
- Any **trade-offs** or decisions you made.
- Screenshots for UI changes.

### 3. Review Process

- At least one maintainer review is required before merging.
- Address all review comments — resolve conversations or explain your reasoning.
- Keep the branch up to date with `main` (rebase preferred over merge commits).

### 4. Merging

- Squash-and-merge is the default strategy for clean history.
- The PR title becomes the commit message, so make it descriptive.

---

## Using Claude Code for PR Review

Claude Code can be used as a reviewer to catch issues before (or alongside) human review.
Here is how to integrate it into your workflow.

### Option A: Review Before Submitting

Before opening your PR, ask Claude Code to review your diff:

```bash
# From your feature branch
claude "Review my changes for this PR. Check for:
- Adherence to the conventions in CLAUDE.md
- Security issues (missing permission checks, raw SQL, exposed secrets)
- Missing error handling at system boundaries
- Any regressions or breaking changes

$(git diff main...HEAD)"
```

Or interactively inside a Claude Code session:

```
> /review-pr
```

### Option B: Review an Open PR

Point Claude Code at an existing PR for a thorough review:

```bash
claude "Review PR #42 on this repo. Focus on correctness, security,
and adherence to the project conventions documented in CLAUDE.md."
```

Claude Code will use `gh` CLI to fetch the PR diff and comments, then provide
file-by-file feedback.

### Option C: Automated Review via GitHub Actions (CI)

Add Claude Code as an automated reviewer in your CI pipeline. When a PR is opened
or updated, a GitHub Action can trigger Claude Code to post review comments directly
on the PR.

Example workflow (`.github/workflows/claude-review.yml`):

```yaml
name: Claude Code Review
on:
  pull_request:
    types: [opened, synchronize]

jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Run Claude Code review
        uses: anthropics/claude-code-action@beta
        with:
          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
          # Claude reads CLAUDE.md automatically for project context
```

This posts inline review comments on the PR, flagging issues before human
reviewers look at it.

### What Claude Code Checks

When reviewing against this codebase, Claude Code validates:

| Category | What It Checks |
|----------|---------------|
| **Conventions** | Cards terminology (not "fact sheets"), data-driven metamodel, no hardcoded types |
| **Security** | Permission checks on mutating endpoints, no raw SQL, encrypted secrets, parameterized queries |
| **Backend** | Async handlers, route registration, Pydantic validation, Alembic migrations for schema changes |
| **Frontend** | Lazy imports for routes, MUI 6 usage, correct API client usage, TypeScript interfaces in `types/index.ts` |
| **Architecture** | No over-engineering, no unnecessary abstractions, changes scoped to what was requested |

### Tips for Getting Good Reviews from Claude Code

1. **Keep `CLAUDE.md` up to date** — Claude Code uses it as the primary reference for project conventions.
2. **Write clear PR descriptions** — the more context you provide, the better the review.
3. **Ask specific questions** — "Is this permission check correct?" gets a more useful answer than "review this".
4. **Use it early** — review your changes before pushing, not just after.

---

## Releases

From `1.0.0` onwards, the project commits to documented backwards compatibility within a major version line. The full reference lives in the docs:

- **[Compatibility policy](https://docs.turbo-ea.org/reference/compatibility/)** — what's covered (schema, REST API, permission keys, built-in metamodel), what isn't (internal Python module layout, JSONB blob shapes, frontend internals), and how the deprecation cycle works.
- **[Releases and pre-release channel](https://docs.turbo-ea.org/reference/releases/)** — versioning rules, GHCR tag conventions, when to cut an `-rc.N`, and the maintainer release checklist.

Practical implications for contributors:

- **Bump `VERSION`** once per PR (not per commit). Every commit on a feature branch shares one version. Patch for bug fixes, minor for new features, major for breaking changes — see [Semantic Versioning](https://semver.org/).
- **Add a matching `## [<version>] - YYYY-MM-DD` heading** to `CHANGELOG.md`. CI's `version-check.yml` fails any PR that bumps `VERSION` without this. There is intentionally no `[Unreleased]` section — every change belongs to a concrete version.
- **For deprecations**, mark the change with a `### Deprecated` section in CHANGELOG, keep the existing surface working in the next minor, and only remove in `N+2` or `2.0` (whichever comes first). For deprecated REST endpoints, also emit `Deprecation: true` and `Sunset: <date>` response headers.
- **For breaking-layout minors** (volume names, default UIDs, base image, schema requiring operator action), cut a `vX.Y.0-rc.1` first and bake for at least 48–72 hours before promoting to `vX.Y.0`.

---

## Recommended Branch Protection Rules

For maintainers setting up the repository, apply these branch protection rules
to `main` via **Settings > Branches > Branch protection rules**:

| Rule | Setting | Why |
|------|---------|-----|
| **Require pull request reviews** | 1 approval minimum | Prevents unreviewed code from landing |
| **Require status checks to pass** | Backend Lint, Backend Unit Tests, Backend Integration Tests, Backend Mutation Tests, Backend Security Scan, Frontend Lint, Frontend Build, Frontend Tests, Frontend Mutation Tests, Frontend E2E, Frontend Race Probe, Frontend Security Scan, MCP Server Tests, MCP Mutation Tests, Secret Scan, Docs Build, Guard Ratchet | Prevents broken code, docs, a vulnerable dependency or a leaked credential from merging |
| **Require branches to be up to date** | Enabled | Ensures CI ran against the latest `main` |
| **Require conversation resolution** | Enabled | Review comments must be addressed |
| **Restrict force pushes** | Block everyone | Protects commit history |
| **Restrict deletions** | Block everyone | Prevents accidental branch deletion |

`Backend Integration Tests` and `Frontend Tests` are aggregate jobs: the two
suites run as shard jobs on parallel runners (`Backend Integration Tests
(shard k/4)`, `Frontend Tests (shard k/3)`), and the aggregate combines their
coverage, enforces the floors and the diff gate, and fails whenever a shard
failed — so only the aggregate names belong in the rule above; the shard jobs
need no protection rule of their own.

`Frontend Tests` also lists `Frontend E2E` in its `needs`, to merge the browser
suite's coverage into the diff gate, the merged-lines floor and the README badge
when that job passed. It does not fail when `Frontend E2E` fails or is skipped —
that job is its own required check — and `Frontend E2E` now runs on every pull
request that touches `frontend/**`, not only on the paths of the widgets it
drives. The merge is anchored on the unit report (the browser suite can cover a
line Vitest lists, never add one), so the merged figure cannot exceed what the
unit suite measures plus what the browser suite genuinely drove.

On a pull request, a job group that already **passed in an earlier run of the
same pull request on byte-identical inputs is skipped** on the next push (the
verdict cache, `scripts/ci/verdicts.py`). The inputs are the files the group's
path filters cover plus the workflows and `scripts/ci/`, on both sides of the
merge commit GitHub builds, so a push that only fixes a frontend test no longer
re-runs the backend suites, and vice versa (`Frontend E2E`, which boots the
backend, does re-run on a backend change). A skipped job reads as passing, the
same way a job the path filter skips does; the `Detect Changes` job summary
names every skipped job and links the run that passed it. Any failure of the
lookup runs everything. Pushes to `main` are unaffected.

On a pull request, the `Frontend Tests` shards run only the **test files the
pull request's changes can reach** (`frontend/scripts/pr-test-scope.mjs` picks
them; `vitest related` follows each test's imports), plus every test that reads
files as text. Anything the import graph cannot see — the test setup files,
i18n, configuration, dependencies, a deleted or renamed file, anything outside
`frontend/src` and `frontend/scripts` — runs the whole suite instead. In that
narrowed mode the suite-wide floors (`coverage.thresholds`, the merged-lines
floor) are not checked, because a subset cannot meet them; the 80% diff gate
still is. Every push to `main` runs the whole suite and enforces the floors.
The `Frontend Tests` job summary says which mode ran.

`Frontend Race Probe` runs, on a pull request only, the frontend tests the
pull request reaches (the same scope as the `Frontend Tests` shards) with every
React commit held back 2 ms (`npm run test:race`,
`frontend/vitest.race.config.ts`). A test that waits on a mock call that has
already happened and then reads, synchronously, what the answer renders passes
`Frontend Tests` nearly always and fails here every time; before this job only
the mutation nightly found such tests, after they merged. It does not force a
wait that turns true later (a callback called before the state beside it
commits), nor timing that goes through `requestAnimationFrame`. When the scope
is `full` (a setup file, configuration, a rename …), it runs the test files the
diff adds or modifies, none when there are none, and every test file when the
diff could not be read. It blocks like every test job (no `continue-on-error`,
no retry); the job summary names each failing test and how to reproduce it. It
is listed in the rule above; until the maintainer adds it to branch
protection, it blocks only by being red on the pull request.

The three mutation jobs (`Backend Mutation Tests`, `Frontend Mutation Tests`,
`MCP Mutation Tests`) are pull-request-only and run whenever their suite
changes: each mutates the code the PR touched and fails when fewer than the
`[diff]` floor in `scripts/mutation/floors.toml` of the mutants on changed
lines are killed. The existing code is measured by the separate
`mutation-nightly.yml` workflow, which is not a status check: it reports
through its job summary and the **Mutation survivors (nightly)** issue. See
[Mutation testing](#mutation-testing) below.

The three security jobs **block**: `Backend Security Scan` (pip-audit) and
`Frontend Security Scan` (audit-ci) fail on any open advisory in a production
dependency, and `Secret Scan` (gitleaks) fails on a credential anywhere in the
commit range. They ran as informational (`continue-on-error`) until 2.154.0;
they no longer do. An advisory with no upstream fix is allowlisted with a
dated rationale — `.github/audit-ci.jsonc` for npm, the `--ignore-vuln`
comment in `ci.yml` for pip — and a false positive of the secret scan is
allowlisted by exact value in `.gitleaks.toml`. The full picture is in
[`.github/SECURITY_PIPELINE.md`](.github/SECURITY_PIPELINE.md).

Also enable, under **Settings > Code security**, GitHub's own **secret
scanning** with **push protection**. It is a repository setting rather than
a workflow, so this file cannot turn it on, and it is the only layer that
stops a secret *before* it is pushed rather than failing the PR afterwards.

---

## Code of Conduct

Be respectful and constructive. This is a one-person project maintained on personal time.
