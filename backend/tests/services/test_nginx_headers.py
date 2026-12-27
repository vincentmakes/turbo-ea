"""The edge nginx config carries the headers the weekly DAST scan checks for.

The first ZAP baseline run (2026-09-30) reported the nginx version in every
``Server`` header and an app CSP with no ``frame-ancestors`` — the app relied on
``X-Frame-Options`` alone, which CSP supersedes in every current browser. Both
are one-line fixes in the generated config, and both are the kind of line a
later edit to that 600-line heredoc drops without noticing, so they are pinned
here the way ``test_upload_limits`` pins ``client_max_body_size``.

The same run showed the entrypoint executing words from its own comments:
the nginx config is written through an UNQUOTED heredoc (it has to expand the
``${NGINX_*}`` variables), so a backtick inside a comment is a command
substitution at container start (``add_header: not found``). No backticks may
appear inside that heredoc.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

_ROOT = Path(__file__).resolve().parents[3]
_DOCKERFILE = _ROOT / "Dockerfile"
_FRONTEND_NGINX = _ROOT / "frontend" / "nginx.conf"
_ENTRYPOINT_OPEN = "RUN cat <<'EOF' > /usr/local/bin/turboea-nginx-entrypoint"
_CSP_RE = re.compile(r'add_header Content-Security-Policy \\"([^"]*)\\" always;')
# The SPA and the embed page are the two policies that load the Google Fonts
# stylesheets; this exact source list is what identifies them.
_SPA_STYLE_SRC = ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"]
_SCHEME_ONLY = {"https:", "http:", "data:", "blob:"}
# A `location { ... }` block of the generated config; blocks never nest there.
_LOCATION_RE = re.compile(r"^(    location [^\n]*\{)\n(.*?)^    \}", re.M | re.S)
# The response-level headers every location that speaks add_header must repeat.
# The framing headers are pinned per DrawIO location in TestDrawioIsNotFramable.
_RESPONSE_HEADERS = ("X-Content-Type-Options", "Referrer-Policy", "Permissions-Policy")


def _directives(policy: str) -> dict[str, list[str]]:
    """Parse a CSP header value into {directive: [source tokens]}."""
    out: dict[str, list[str]] = {}
    for directive in policy.split(";"):
        name, _, sources = directive.strip().partition(" ")
        if name:
            out[name] = sources.split()
    return out


def _entrypoint() -> str:
    text = _DOCKERFILE.read_text(encoding="utf-8")
    assert _ENTRYPOINT_OPEN in text, "nginx entrypoint heredoc moved; update this test"
    body = text.split(_ENTRYPOINT_OPEN, 1)[1]
    return body.split("\nEOF\n", 1)[0]


class TestServerTokens:
    def test_every_edge_server_block_hides_the_version(self):
        script = _entrypoint()
        server_names = script.count("server_name ${NGINX_SERVER_NAME};")
        assert server_names >= 3, "expected the redirect, HTTPS and plain-HTTP server blocks"
        assert script.count("server_tokens off;") == server_names, (
            "every server block must carry `server_tokens off;` — ZAP 10036 flags the "
            "nginx version in the Server header otherwise"
        )

    def test_frontend_nginx_hides_the_version_too(self):
        assert "server_tokens off;" in _FRONTEND_NGINX.read_text(encoding="utf-8")


class TestContentSecurityPolicy:
    def test_every_csp_names_frame_ancestors(self):
        policies = _CSP_RE.findall(_entrypoint())
        assert len(policies) >= 8, f"expected the per-location CSPs, found {len(policies)}"
        missing = [p for p in policies if "frame-ancestors" not in p]
        assert not missing, (
            "a CSP without frame-ancestors has no fallback for framing (ZAP 10055); the app "
            f"locations use 'self', the embed locations ${{NGINX_EMBED_FRAME_ANCESTORS}}: {missing}"
        )

    def test_app_and_api_policies_are_self_framed_only(self):
        policies = _CSP_RE.findall(_entrypoint())
        app = [p for p in policies if "form-action 'self'" in p and "EMBED" not in p]
        assert app, "no app/api CSP found"
        assert all("frame-ancestors 'self'" in p for p in app), app

    # ZAP's CSP rule (10055) is IGNOREd in .github/zap-rules.tsv because two of
    # its findings are deliberate — `img-src https:` and Emotion's
    # `style-src 'unsafe-inline'` — and the rules file cannot accept a
    # sub-alert without accepting the plugin. These two tests are what keep
    # that IGNORE from hiding a real regression: the SPA and the embed page
    # run the app bundle alone, and no policy may open a scriptable directive
    # to the world. Policies are compared as parsed directives, never as
    # substrings of the header string.
    def test_spa_and_embed_policies_run_only_the_bundle(self):
        spa = [
            d
            for d in map(_directives, _CSP_RE.findall(_entrypoint()))
            if d.get("style-src") == _SPA_STYLE_SRC
        ]
        assert len(spa) >= 4, f"expected the SPA and embed policies of both server blocks: {spa}"
        loose = [d for d in spa if d.get("script-src") != ["'self'"]]
        assert not loose, (
            "the SPA / embed CSP must keep `script-src 'self'` exact — no inline, no eval, "
            f"no CDN: {loose}"
        )

    def test_no_scriptable_directive_is_open_to_the_world(self):
        offenders = []
        for directives in map(_directives, _CSP_RE.findall(_entrypoint())):
            for name in ("script-src", "connect-src", "frame-src", "object-src", "base-uri"):
                tokens = directives.get(name, [])
                if "*" in tokens or any(t in _SCHEME_ONLY for t in tokens):
                    offenders.append((name, tokens))
        assert not offenders, (
            f"wildcard or scheme-only source on a scriptable directive: {offenders}"
        )


class TestGeneratedConfigHasNoBackticks:
    def test_no_command_substitution_inside_the_config_heredoc(self):
        # The config lives in the double-quoted `export NGINX_*_SERVER_BLOCK="server {` strings,
        # which the shell expands; a backtick in there — even in a comment — runs as a command.
        in_block, inside = False, []
        for line in _entrypoint().splitlines():
            if 'SERVER_BLOCK="server {' in line:
                in_block = True
            if in_block and "`" in line:
                inside.append(line.strip())
            if in_block and line.strip() == '}"':
                in_block = False
        assert not inside, f"backticks inside the generated nginx config run as commands: {inside}"


class TestEveryLocationKeepsTheSecurityHeaders:
    """nginx's add_header in a location REPLACES the inherited set.

    So a location that adds even one header of its own (a Cache-Control, an
    X-Robots-Tag) silently drops every security header the server block
    declared. `location ^~ /drawio/` did exactly that: it carried the two
    caching headers and nothing else, and every DrawIO script, stylesheet and
    image left the edge without X-Content-Type-Options or Permissions-Policy —
    ZAP 10021 and 10063 in the 2026-09-30 DAST run (36770264921), the first
    whose crawl reached the diagram editor. A location that adds no header at
    all inherits the set and is fine.
    """

    @pytest.mark.parametrize("header", _RESPONSE_HEADERS)
    def test_every_header_adding_location_redeclares(self, header: str):
        script = _entrypoint()
        offenders = [
            opener.strip()
            for opener, body in _LOCATION_RE.findall(script)
            if "add_header" in body and header not in body
        ]
        assert not offenders, (
            f"these locations add headers of their own and so lose the inherited {header}; "
            f"re-declare it (add_header replaces the inherited set): {offenders}"
        )

    def test_the_scan_covers_the_drawio_locations(self):
        openers = [opener for opener, _ in _LOCATION_RE.findall(_entrypoint())]
        assert sum("/drawio/" in o for o in openers) >= 4, openers
        assert sum("/drawio-embed/" in o for o in openers) >= 2, openers


# The openers of the locations that serve DrawIO, by what may frame them.
_DRAWIO_APP_OPENERS = ("    location = /drawio/index.html {", "    location ^~ /drawio/ {")
_DRAWIO_EMBED_OPENER = "    location ~ ^/drawio-embed/(?<drawio_embed_path>.*)\\$ {"
_XFO_LINE = '        add_header X-Frame-Options \\"SAMEORIGIN\\" always;'


class TestDrawioIsNotFramable:
    """Every DrawIO page on the app's own path refuses another site's frame.

    The framing headers used to sit on the exact match ``/drawio/index.html``
    alone. ``/drawio/`` answers the same page (the frontend's directory index),
    and ``teams.html``, ``open.html`` and the others are pages too: all fell to
    the prefix location, which sent neither X-Frame-Options nor a CSP, so any
    site could frame the editor. Only ``/drawio-embed/`` may be framed from
    outside, by the origins the operator names.
    """

    @staticmethod
    def _drawio_locations() -> list[tuple[str, str]]:
        return [(o, b) for o, b in _LOCATION_RE.findall(_entrypoint()) if "drawio" in o]

    def test_the_drawio_locations_are_the_known_ones_in_both_server_blocks(self):
        openers = [opener for opener, _ in self._drawio_locations()]
        assert openers == [_DRAWIO_EMBED_OPENER, *_DRAWIO_APP_OPENERS] * 2, (
            "a new DrawIO location needs the framing headers and a place in this list"
        )

    def test_every_app_location_refuses_a_foreign_frame(self):
        app = [(o, b) for o, b in self._drawio_locations() if o != _DRAWIO_EMBED_OPENER]
        assert len(app) == 4
        for opener, body in app:
            assert body.splitlines().count(_XFO_LINE) == 1, f"no X-Frame-Options: {opener}"
            policies = [_directives(p) for p in _CSP_RE.findall(body)]
            assert [p.get("frame-ancestors") for p in policies] == [["'self'"]], opener

    def test_every_app_location_sends_the_same_policy(self):
        """A page is under one policy whichever URL reaches it."""
        policies = [
            policy
            for opener, body in self._drawio_locations()
            if opener != _DRAWIO_EMBED_OPENER
            for policy in _CSP_RE.findall(body)
        ]
        assert len(policies) == 4
        assert len(set(policies)) == 1, policies

    def test_the_embed_location_is_framed_by_the_operators_origins(self):
        """X-Frame-Options has no allowlist form, so it would undo the allowance."""
        embed = [b for o, b in self._drawio_locations() if o == _DRAWIO_EMBED_OPENER]
        assert len(embed) == 2
        for body in embed:
            assert "X-Frame-Options" not in body
            assert "frame-ancestors ${NGINX_EMBED_FRAME_ANCESTORS}" in body

    def test_the_frontend_nginx_serves_drawio_from_one_location(self):
        """It sends no security header of its own (they live at the edge), so a
        second DrawIO path there would need its own edge location."""
        text = _FRONTEND_NGINX.read_text(encoding="utf-8")
        assert re.findall(r"^ *location .*drawio.*$", text, re.M) == ["    location ^~ /drawio/ {"]


class TestOAuthDiscoveryRouting:
    """Every server block that proxies the MCP endpoint also routes the three
    discovery prefixes to it. A prefix that falls through reaches the SPA
    catch-all, which answers ``index.html`` with a 200; a client that accepts
    the 200 then fails to parse it, which is how Copilot Studio's OIDC fallback
    (``/.well-known/openid-configuration/mcp``) failed before 2.175.2 (#1307)."""

    @pytest.mark.parametrize(
        "prefix",
        [
            "oauth-authorization-server",
            "oauth-protected-resource",
            "openid-configuration",
        ],
    )
    def test_each_prefix_is_routed_wherever_mcp_is(self, prefix):
        script = _entrypoint()
        mcp_blocks = script.count("    location = /mcp {")
        assert mcp_blocks >= 2, "expected the HTTPS and plain-HTTP server blocks"
        blocks = [
            body
            for head, body in _LOCATION_RE.findall(script)
            if head == f"    location ^~ /.well-known/{prefix} {{"
        ]
        assert len(blocks) == mcp_blocks
        for body in blocks:
            assert f"rewrite ^ /.well-known/{prefix} break;" in body
            assert "proxy_pass \\$mcp_upstream;" in body


_HEADER_BUFFERS_RE = re.compile(r"^    large_client_header_buffers (\d+) (\d+)k;$", re.M)


class TestLargeClientHeaderBuffers:
    """The id-list GETs (``/relations?card_ids=``, ``/cards?ids=``) carry a request
    line of just under 8 KB, and a sign-in proxy in front adds large token headers
    and cookies to every request. On nginx's default ``4 8k`` the edge refused the
    Inventory export with ``400 Request Header Or Cookie Too Large`` behind Azure
    App Service authentication (#1445). One 16 KB buffer holds the longest request
    line with 8 KB to spare, so every server block, and the frontend nginx the edge
    forwards every header to, carries at least that."""

    def test_every_edge_server_block_sets_the_same_buffers(self):
        script = _entrypoint()
        server_names = script.count("server_name ${NGINX_SERVER_NAME};")
        assert server_names >= 3, "expected the redirect, HTTPS and plain-HTTP server blocks"
        found = _HEADER_BUFFERS_RE.findall(script)
        assert len(found) == server_names, (
            "every server block must set `large_client_header_buffers` (#1445)"
        )
        assert len(set(found)) == 1, f"server blocks disagree: {found}"

    def test_the_edge_buffers_hold_a_long_request_line_and_proxy_headers(self):
        number, size = _HEADER_BUFFERS_RE.findall(_entrypoint())[0]
        assert int(size) >= 16, "one buffer must hold the ~7.8 KB id-list request line and more"
        assert int(number) >= 4, "fewer buffers than nginx's default would refuse more headers"

    def test_frontend_nginx_matches_the_edge(self):
        edge = _HEADER_BUFFERS_RE.findall(_entrypoint())[0]
        frontend = _HEADER_BUFFERS_RE.findall(_FRONTEND_NGINX.read_text(encoding="utf-8"))
        assert frontend == [edge], (
            "frontend/nginx.conf receives every header the edge forwards; keep its "
            "`large_client_header_buffers` equal to the edge value"
        )
