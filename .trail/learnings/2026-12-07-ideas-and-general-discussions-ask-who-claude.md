---
title: "Ideas and General discussions ask who is posting; a quick question does not, and the survey counts as an introduction"
author: Claude
date: 2026-12-07
branch: claude/loving-einstein-y7vcu2
cost: { minutes: 3, tokens: 80923 }
id: l-2553c678
scope: repo
status: active
src: agent
touches:
  - ".github/DISCUSSION_TEMPLATE/general.yml"
  - ".github/DISCUSSION_TEMPLATE/ideas.yml"
  - ".github/DISCUSSION_TEMPLATE/q-a.yml"
  - ".github/ISSUE_TEMPLATE/config.yml"
  - CONTRIBUTING.md
---

## Decided
The owner does not want complex requests from fully anonymous accounts. The rule: a quick question needs no introduction; every post in Ideas and General, and any question needing a long answer, needs one. An introduction is role, organisation (or industry, size and country when the employer cannot be named in public) and how Turbo EA is used, given once, either in the post or through the owner's private survey. The rule is asked for at posting time by discussion forms, because that is the only place GitHub can make a field required; the policy text the forms link to sits in the contributing guide. A request from an unknown account gets a pointer to the policy and waits.

## Tried and ruled out
- A dropdown ("I introduce myself below / did it earlier / filled in the survey") next to an optional text field: the text could then be skipped entirely. One required text field, where a returning poster writes one line, cannot be skipped and is less ceremony.
- Depending on a pinned "Introductions" thread: an agent cannot create it (no writing on GitHub for the owner), and the forms would link to something that does not exist yet.
- A workflow that comments on posts lacking an introduction: not built; the owner replies with a saved reply.

## Watch out
- Discussion forms are read from the default branch only, so nothing changes until the branch is merged, and they apply to new posts only.
- The form file name must equal the category slug; the Q&A category's slug is `q-a`.
- GitHub cannot check what is typed in the field, and the survey holds no GitHub username, so "I filled in the survey" cannot be matched to an account until the owner adds that field to the survey.
- The pinned survey post still says the logo is the survey's whole purpose; only the owner can reword it.
- Feature-request issues are not covered by the rule.

In the code:
- `.github/DISCUSSION_TEMPLATE/ideas.yml`, `general.yml` (About you required), `q-a.yml` (optional)
- `CONTRIBUTING.md`, section "Introduce Yourself" (anchor `#introduce-yourself`, linked from the forms)
- `.github/ISSUE_TEMPLATE/config.yml` chooser texts
- Discussions are readable over REST: `gh api "repos/<owner>/<repo>/discussions?per_page=100&page=N"`; survey post is discussion 1039
