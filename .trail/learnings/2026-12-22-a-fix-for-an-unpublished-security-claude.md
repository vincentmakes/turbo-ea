---
title: "A fix for an unpublished security advisory is built locally and handed to the owner as a patch, never pushed to the public repo; the MCP sign-in asks for appro…"
author: Claude
date: 2026-12-22
branch: claude/pensive-wozniak-7zc9os
cost: { minutes: 53, tokens: 383025 }
id: l-8e049c19
scope: repo
status: active
src: agent
touches:
  - mcp-server/turbo_ea_mcp/oauth.py
  - CHANGELOG.md
  - VERSION
  - docs/admin/mcp.ar.md
  - docs/admin/mcp.da.md
  - docs/admin/mcp.de.md
  - docs/admin/mcp.es.md
  - docs/admin/mcp.fr.md
  - docs/admin/mcp.it.md
  - docs/admin/mcp.md
---

## Decided
On 22 December 2026 the owner asked for a check of a private security advisory (GHSA-wmfg-mcm9-w52p, reported by johnax0) and then chose how to fix it.

- The report was confirmed against the code: anyone can register an AI tool with any name and any return address, the sign-in went straight to the identity provider without asking the person, and the return from the identity provider was not tied to the browser that started it. One click by a signed-in person connected an attacker's tool to their account.
- The owner chose our own fix over applying the reporter's patch unseen: the sign-in first shows an approval page (the tool's self-declared name and, prominently, the host that receives the access), and both the answer and the return from the identity provider are accepted only from the browser that was shown the page.
- The owner chose "local only": the repository and the session branch are public, so the fix is committed in the session but not pushed, and handed over as a patch file for the advisory's private fork.
- Nothing is written on GitHub about an advisory by the agent, not even a reply to the reporter.
On 22 December 2026 the owner chose the follow-up work to the approval-page fix (GHSA-wmfg-mcm9-w52p):

- Receiving addresses are restricted by an admin-managed list of hosts in Settings > AI, shipped with the known tools; an unlisted host is refused with a page naming it. Apps on the person's own computer are always allowed.
- The MCP on/off switch gets enforced, with the backend as the authority. Switching off pauses connections (renewal answers "try later") and switching on resumes them; it does not end them.
- All four visibility items are in: the receiving host stored and shown on each connection, a "My connections" list for every user, a notification when a new tool connects, and the approval page in all ten languages.
- Order: 2.247.2 ships the fix alone. The follow-ups start only after the advisory is published, as two normal public pull requests (switch and host list first, visibility and translated page second).
The owner approved (22 December 2026): Cancel on the approval page sends the browser to the tool's address with "access denied" only when that address is on the person's own computer. For every other address it shows a "Cancelled" page and goes nowhere, as the reporter's patch did. Until only admin-listed hosts can reach the page, the address may be an attacker's.
On 22 December 2026 the owner changed the delivery of the GHSA-wmfg-mcm9-w52p fix from "local patch for the private fork" to a normal public pull request. Reasons: the advisory's private fork runs no CI, so the merge would be blind, and the time between the pull request and the release is short. "Never pushed" was the first choice for this advisory, not a standing rule; ask the owner each time.

The owner also wants the wording sober: say who is concerned first (only instances running the optional MCP service with SSO), no incident-style instructions. The severity label stays High (7.1); the tone is set in the text.
On 22 December 2026 the owner asked for the approval page's translations in the same pull request as the fix (#1550), not in a later one. The page follows the browser's `Accept-Language`, in the ten shipped languages, English otherwise; admin-added custom languages are not covered.

## Tried and ruled out
- Pushing the fix to the public session branch and releasing quickly: it shows the hole to anyone watching the repository before users can upgrade.
- An approval page alone: the attacker can open the sign-in himself, approve it in his own browser and pass on only the identity provider's link, so the browser tie is needed as well.
- Showing the address's raw authority part on the page: `https://claude.ai@evil.example/cb` would read as claude.ai. The page shows the parsed host.
- A `form-action` rule in the page's content security policy: Chrome applies it to the redirects after the form post and would block the hop to the identity provider.
- Enforcing the MCP on/off switch from Settings > AI in the same change: its default is off, so installs that run the MCP service without ever having flipped it would be cut off on upgrade. Left for a separate change with an upgrade note.
- Warning on an unlisted host instead of refusing: a person can still click through to a rogue tool.
- Keeping registration open with only rate limits: the approval page stays the only defence.
- Adding the follow-ups to the private patch: it delays the fix, makes it larger, and CI cannot run on it before it is public.
- Enforcing the switch with no upgrade step: its default is off, so installs that never flipped it would lose access. A migration turns it on where the setting was never touched and a live connection exists; an explicit "off" is respected.
- Serving the host list from the public status route: it is admin configuration, so the MCP server reads it with its service proof.

## Watch out
- A cloud session cannot read a draft advisory or its comments (GitHub answers 403, and advisory comments have no API). Ask the owner to paste the text.
- The reporter's attachments (patch, lab scripts) were never seen. They should be read as a diff and run only in a throwaway machine.
- The browser cookie must be `SameSite=Lax`, not `Strict`: the identity provider's return is a cross-site navigation and a Strict cookie would not come back.
- The session container is temporary and the commit is not pushed, so the patch file is the only copy until the owner applies it.

In the code: `mcp-server/turbo_ea_mcp/oauth.py` (`authorize`, `authorize_decision`, `sso_callback`), `mcp-server/turbo_ea_mcp/consent_page.py`, `mcp-server/tests/test_oauth_consent.py`, the Authentication rule in `.claude/rules/mcp-server.md`. Hand-over: `git format-patch origin/main --stdout`.
- The shipped default hosts for Claude, VS Code, Cursor and Copilot Studio must come from each vendor's documentation, not from memory.
- The reporter's own patch (read on 22 December, never run) shows the address's raw authority part, so `https://claude.ai@evil.example` reads as claude.ai, and it crashes on a full-width slash. Do not swap it in.
- Their patch shows a "Cancelled" page instead of sending the browser back to the tool. Until the host list exists, sending a person who cancels to an attacker's address is a small gap in ours; the owner was asked whether to change it.

In the code: plan at `/root/.claude/plans/can-you-check-the-noble-gray-of-26f13209-1141-5405-a64a-76f156b95b2f.md` (session-local); `backend/app/api/v1/settings.py` (`general_settings["mcp"]`), `backend/app/api/v1/mcp_sessions.py`, `backend/app/services/mcp_session_service.py::token_session_is_live`, `mcp-server/turbo_ea_mcp/oauth.py`, `frontend/src/features/admin/AiAdmin.tsx`, `frontend/src/features/admin/McpConnections.tsx`.
A hosted tool or an app-scheme tool is no longer told about a Cancel and may wait until its own timeout. Once the host list exists this can be revisited.

In the code: `consent_page.is_loopback`, the `deny` branch of `oauth.authorize_decision`.
Device rules at the identity provider do not stop this kind of attack, because the attacker's own requests never pass through it. Restricting the `/mcp/` path at the network does.

In the code: `CHANGELOG.md` (the 2.247.2 Security entry), `mcp-server/turbo_ea_mcp/oauth.py` (`authorize`, `authorize_decision`).
`scripts/i18n/check_locales.py` does not know these files, so `/translate` only fills them when they are named. A changed English sentence is not detected; a missing key is, by the parity test.

In the code: `mcp-server/turbo_ea_mcp/consent_text.py`, `mcp-server/turbo_ea_mcp/consent_locales/*.json`, `mcp-server/tests/test_consent_text.py`.
