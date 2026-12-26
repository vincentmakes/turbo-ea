ARG APP_UID=1000
ARG APP_GID=1000

FROM python:3.12-alpine AS backend-build

RUN apk add --no-cache gcc musl-dev

WORKDIR /app

COPY backend/pyproject.toml ./
RUN mkdir -p app && touch app/__init__.py && \
    pip install --no-cache-dir --prefix=/install . && \
    rm -rf app

COPY VERSION ./VERSION
# The changelog ships with the backend so the "what's new after an upgrade"
# dialog reads the notes for the running version off disk — no network, so it
# behaves identically on an air-gapped install. `.dockerignore` excludes `*.md`
# and re-admits this one file.
COPY CHANGELOG.md ./CHANGELOG.md
# The credits for third-party data and code the image carries (the map's
# GeoNames city list is CC BY 4.0, which asks for the credit to travel with it).
COPY THIRD-PARTY-NOTICES.md ./THIRD-PARTY-NOTICES.md
COPY backend/ ./
RUN pip install --no-cache-dir --no-deps --prefix=/install .
# The English UI strings: custom languages (services/language_pack.py) diff,
# validate and export against them, so the backend needs its own copy.
COPY frontend/src/i18n/locales/en/ ./i18n/en/


FROM python:3.12-alpine AS backend

ARG APP_UID
ARG APP_GID

RUN apk upgrade --no-cache && rm -rf /var/cache/apk/*
RUN addgroup -g ${APP_GID} -S appgroup && adduser -S -D -u ${APP_UID} -G appgroup appuser

WORKDIR /app

COPY --from=backend-build /install /usr/local
COPY --from=backend-build /app/VERSION ./VERSION
COPY --from=backend-build /app/CHANGELOG.md ./CHANGELOG.md
COPY --from=backend-build /app/THIRD-PARTY-NOTICES.md ./THIRD-PARTY-NOTICES.md
COPY --from=backend-build /app/i18n ./i18n
COPY --from=backend-build /app/app ./app
COPY --from=backend-build /app/alembic ./alembic
COPY --from=backend-build /app/alembic.ini ./alembic.ini
COPY --from=backend-build /app/bpmn_templates ./bpmn_templates

# Remove pip from the runtime image entirely. The backend never shells out to
# pip (its packages arrive via the `COPY --from=backend-build /install` above,
# and the extension loader imports modules from disk rather than installing
# them), so pip is dead weight here — and it is not inert weight: pip ships a
# CycloneDX SBOM of its own VENDORED dependency tree at
# `pip/_vendor/bom.cdx.json`, which Trivy reads. Every CVE in pip's vendored
# setuptools / msgpack / requests therefore surfaced as a finding on an image
# that never executes pip. Upgrading pip does NOT fix that — pip 26.2 still
# vendors setuptools 70.3.0 (CVE-2025-47273, CVE-2026-59890) and msgpack 1.1.2
# (GHSA-6v7p-g79w-8964) — which is why the previous `--upgrade 'pip>=26.1'`
# line is gone: deleting pip removes the whole surface instead of re-triaging
# it on every pip re-vendor. `python -m ensurepip` restores pip if a debugging
# session needs it.
# The trailing `import pip` check is deliberate: no CI job builds these images,
# so a base-image layout change that silently stopped matching would otherwise
# ship pip back into the runtime image unnoticed. Fail the build instead.
RUN { python -m pip uninstall -y pip 2>/dev/null || true; } && \
    find /usr/local/lib -maxdepth 3 \( -name 'pip' -o -name 'pip-*.dist-info' \) \
        -prune -exec rm -rf {} + && \
    rm -f /usr/local/bin/pip /usr/local/bin/pip3 /usr/local/bin/pip3.* && \
    ! python -c 'import pip' 2>/dev/null

# /app/data is the mountpoint of the backend_data named volume (uploads,
# installed extensions, workspace transfers). It MUST exist in the image
# owned by appuser: Docker copies the mountpoint's ownership into a fresh
# named volume, and without this the volume is created root-owned — the
# non-root backend (cap_drop: ALL) then cannot write any upload.
RUN mkdir -p /app/data && chown -R ${APP_UID}:${APP_GID} /app

# The backend is only ever reached through the edge nginx, which overwrites
# X-Real-IP with $remote_addr on every proxied location, so the security audit
# log may record that header as the client address (core/request_context.py).
ENV TRUST_PROXY_HEADERS=true

USER ${APP_UID}:${APP_GID}

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--log-level", "info"]


FROM postgres:18-alpine AS db

ARG APP_UID
ARG APP_GID

RUN apk upgrade --no-cache && \
    apk add --no-cache shadow && \
    groupmod -g ${APP_GID} postgres && \
    usermod -u ${APP_UID} -g ${APP_GID} postgres && \
    apk del shadow && \
    # The upstream postgres-alpine image bundles a gosu binary built against
    # an older Go stdlib. The entrypoint only invokes it when running as root
    # (id -u == 0) to drop privileges to the postgres user — but we set USER
    # to a fixed non-root UID below, so the gosu branch is never taken.
    # Deleting the binary closes 8 Go-stdlib CVEs that Trivy flags on every
    # image scan without changing runtime behaviour.
    rm -f /usr/local/bin/gosu /usr/local/bin/gosu.asc && \
    mkdir -p /var/lib/postgresql/data /var/run/postgresql && \
    chown -R ${APP_UID}:${APP_GID} /var/lib/postgresql /var/run/postgresql && \
    chmod 700 /var/lib/postgresql/data && \
    chmod 3775 /var/run/postgresql

USER ${APP_UID}:${APP_GID}


FROM node:24-alpine AS frontend-build

WORKDIR /app

COPY frontend/package.json frontend/package-lock.json frontend/xlsx-0.20.3.tgz ./
RUN npm ci
COPY VERSION ./VERSION
COPY frontend/ ./
RUN npm run build


FROM alpine/git:v2.56.1 AS drawio

RUN git clone --depth 1 --branch v32.7.10 https://github.com/jgraph/drawio.git /drawio


FROM nginx:1.30.9-alpine AS frontend

ARG APP_UID
ARG APP_GID

# The official image ships nginx's optional dynamic modules and curl. Nothing
# here loads a module (no load_module) and nothing in the container calls curl
# (the ECS health checks use busybox wget). Their dependency tree (libgd, tiff,
# libx11, fontconfig/libexpat, libxml2/libxslt, geoip) is what produced the
# libtiff, libexpat and libX11 image findings, so it goes before the upgrade.
#
# `--ignore nginx`: this nginx is nginx.org's package, pinned by version in
# /etc/apk/world but installed from a repository the image does not keep. When
# Alpine published its own nginx under the very same version (1.30.8-r1, on
# 2026-12-01) an upgrade of everything replaced one with the other: no
# /etc/nginx/conf.d, another nginx.conf. nginx comes from the FROM tag alone,
# and the last line fails the build if any other build of it is in place
# (nginx.org configures --prefix=/etc/nginx, Alpine --prefix=/var/lib/nginx).
RUN apk del --no-cache nginx-module-image-filter nginx-module-xslt nginx-module-geoip \
        nginx-module-njs nginx-module-acme curl && \
    apk upgrade --no-cache --ignore nginx && rm -rf /var/cache/apk/* && \
    nginx -V 2>&1 | grep -q -- '--prefix=/etc/nginx '
RUN addgroup -g ${APP_GID} -S appgroup && adduser -S -D -H -u ${APP_UID} -G appgroup appuser

COPY --from=frontend-build /app/dist /usr/share/nginx/html
# Credits for the third-party data and code in the bundle (the world outline,
# fonts, libraries). Outside the web root: shipped with the image, not served.
COPY THIRD-PARTY-NOTICES.md /usr/share/licenses/turbo-ea/THIRD-PARTY-NOTICES.md
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=drawio /drawio/src/main/webapp /usr/share/nginx/drawio
COPY frontend/drawio-config/PreConfig.js /usr/share/nginx/drawio/js/PreConfig.js
COPY frontend/drawio-config/PostConfig.js /usr/share/nginx/drawio/js/PostConfig.js

# WEB-INF is the Java-servlet deployment path of the upstream drawio webapp
# (commons-fileupload, commons-io, commons-lang3 JARs). nginx serves drawio
# as static files only and there is no JRE in this image — drop the dead
# JARs so Trivy stops re-flagging upstream Java CVEs that we cannot reach.
RUN rm -rf /usr/share/nginx/drawio/WEB-INF

# The greps assert the patches actually landed — a DrawIO upgrade that
# reformats index.html must fail the build here, not silently ship an
# unpatched page (sed -e '/…/d' exits 0 even when nothing matches).
RUN sed -i \
    -e '/<link rel="manifest"/d' \
    -e '/serviceWorker/d' \
    -e 's/<head>/<head><!--email_off-->/' \
    /usr/share/nginx/drawio/index.html && \
    ! grep -q 'rel="manifest"' /usr/share/nginx/drawio/index.html && \
    ! grep -qi 'serviceWorker' /usr/share/nginx/drawio/index.html && \
    grep -q '<!--email_off-->' /usr/share/nginx/drawio/index.html

# `nginx -t` loads the config this image starts with, so an image that cannot
# start fails here instead of being published (the 2.227.0 frontend image built
# cleanly and refused its own server block). It runs before the chown, which
# then also hands the app user the temp directories and pid file the test
# creates as root.
RUN nginx -t && \
    mkdir -p /var/cache/nginx /var/run && \
    touch /var/run/nginx.pid && \
    chown -R ${APP_UID}:${APP_GID} /usr/share/nginx/html /usr/share/nginx/drawio /var/cache/nginx /var/log/nginx /run

USER ${APP_UID}:${APP_GID}

EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]


FROM nginx:1.30.9-alpine AS nginx

ARG APP_UID
ARG APP_GID

# The official image ships nginx's optional dynamic modules and curl. Nothing
# here loads a module (no load_module) and nothing in the container calls curl
# (the ECS health checks use busybox wget). Their dependency tree (libgd, tiff,
# libx11, fontconfig/libexpat, libxml2/libxslt, geoip) is what produced the
# libtiff, libexpat and libX11 image findings, so it goes before the upgrade.
#
# `--ignore nginx`: this nginx is nginx.org's package, pinned by version in
# /etc/apk/world but installed from a repository the image does not keep. When
# Alpine published its own nginx under the very same version (1.30.8-r1, on
# 2026-12-01) an upgrade of everything replaced one with the other: no
# /etc/nginx/conf.d, another nginx.conf. nginx comes from the FROM tag alone,
# and the last line fails the build if any other build of it is in place
# (nginx.org configures --prefix=/etc/nginx, Alpine --prefix=/var/lib/nginx).
RUN apk del --no-cache nginx-module-image-filter nginx-module-xslt nginx-module-geoip \
        nginx-module-njs nginx-module-acme curl && \
    apk upgrade --no-cache --ignore nginx && rm -rf /var/cache/apk/* && \
    nginx -V 2>&1 | grep -q -- '--prefix=/etc/nginx '
RUN addgroup -g ${APP_GID} -S appgroup && adduser -S -D -H -u ${APP_UID} -G appgroup appuser

COPY nginx/default.conf /etc/nginx/turboea-templates/default.conf.template

RUN cat <<'EOF' > /usr/local/bin/turboea-nginx-entrypoint
#!/bin/sh
set -eu

public_url="${TURBO_EA_PUBLIC_URL:-http://localhost:8920}"
public_scheme="${public_url%%://*}"
if [ "$public_scheme" = "$public_url" ]; then
    public_scheme="http"
fi

public_authority="${public_url#*://}"
public_authority="${public_authority%%/*}"
public_host="${public_authority%%:*}"

if [ -z "$public_host" ]; then
    public_host="_"
fi

tls_enabled=$(printf '%s' "${TURBO_EA_TLS_ENABLED:-false}" | tr '[:upper:]' '[:lower:]')
ipv6_enabled=$(printf '%s' "${NGINX_ENABLE_IPV6:-false}" | tr '[:upper:]' '[:lower:]')

# Port the HTTP server block listens on. 8080 is what compose (HOST_PORT:8080)
# and the Helm chart (containerPort 8080) expect. A sidecar layout that runs the
# frontend image in the same network namespace (Container Apps, Cloud Run, ECS)
# has the frontend on 8080 already, so the edge moves to e.g. 8920 there.
http_port="${NGINX_HTTP_PORT:-8080}"
case "$http_port" in
    ''|*[!0-9]*)
        echo "Turbo EA nginx: NGINX_HTTP_PORT must be a port number, got: $http_port" >&2
        exit 1
        ;;
esac

nginx_http_ipv6_line=''
nginx_https_ipv6_line=''

case "$ipv6_enabled" in
    true|1|yes|on)
        nginx_http_ipv6_line="    listen [::]:${http_port};"
        nginx_https_ipv6_line='    listen [::]:8443 ssl;'
        ;;
    false|0|no|off|'')
        ;;
    *)
        echo "Turbo EA nginx: unsupported NGINX_ENABLE_IPV6 value: $ipv6_enabled" >&2
        exit 1
        ;;
esac

# Pick the DNS resolver for request-time upstream resolution. Docker publishes its
# embedded DNS at 127.0.0.11 and writes it into /etc/resolv.conf; Podman
# (netavark/aardvark-dns) uses a different address and does NOT answer at 127.0.0.11,
# so a hard-coded 127.0.0.11 makes every proxied request 502 under Podman (issue #789).
# Read the first nameserver from the container's own resolv.conf so one image works on
# both runtimes; allow an explicit NGINX_RESOLVER override.
if [ -n "${NGINX_RESOLVER:-}" ]; then
    resolver_addr="$NGINX_RESOLVER"
else
    resolver_addr=$(awk '$1 == "nameserver" { print $2; exit }' /etc/resolv.conf 2>/dev/null || true)
    [ -n "$resolver_addr" ] || resolver_addr="127.0.0.11"
fi
# nginx requires IPv6 resolver addresses in bracket form.
case "$resolver_addr" in
    \[*\]) ;;
    *:*) resolver_addr="[$resolver_addr]" ;;
esac
resolver_directive="resolver ${resolver_addr} valid=30s ipv6=off;"

# Upstream service addresses. Docker resolves the bare compose service names through
# its embedded DNS, but an orchestrator whose resolver ignores search domains
# (Kubernetes: nginx's own 'resolver' never consults /etc/resolv.conf search paths)
# needs fully-qualified names, e.g. http://turbo-ea-backend.turbo-ea.svc.cluster.local:8000.
# The defaults are the compose service names, so an install that does not set
# these is unchanged. Values land unquoted inside the generated nginx config, so
# refuse anything that is not a plain http(s) URL.
backend_upstream="${NGINX_BACKEND_UPSTREAM:-http://backend:8000}"
frontend_upstream="${NGINX_FRONTEND_UPSTREAM:-http://frontend:8080}"
mcp_upstream="${NGINX_MCP_UPSTREAM:-http://mcp-server:8001}"
for upstream in "$backend_upstream" "$frontend_upstream" "$mcp_upstream"; do
    case "$upstream" in
        http://*|https://*) ;;
        *)
            echo "Turbo EA nginx: upstream must start with http:// or https://: $upstream" >&2
            exit 1
            ;;
    esac
    stripped=$(printf '%s' "$upstream" | tr -d ' \t;{}$"'"'"'')
    if [ "$stripped" != "$upstream" ]; then
        echo "Turbo EA nginx: invalid characters in upstream address: $upstream" >&2
        exit 1
    fi
done

# Cross-origin embedding of published diagrams. OFF unless an operator names the
# sites allowed to frame them: the default value is exactly what every other
# route already sends, so an install that does not set this is unchanged.
# Comma-separated origins, e.g. "https://acme.atlassian.net https://wiki.acme.com".
embed_origins="${TURBO_EA_EMBED_ALLOWED_ORIGINS:-}"
if [ -n "$embed_origins" ]; then
    embed_ancestors="'self' $(printf '%s' "$embed_origins" | tr ',' ' ' | tr -s ' ')"
else
    embed_ancestors="'self'"
fi
export NGINX_EMBED_FRAME_ANCESTORS="$embed_ancestors"

# Real client address behind a load balancer or ingress. With nothing set,
# $remote_addr is whoever opened the TCP connection to this nginx: the browser
# on a plain compose install, but the load balancer or ingress controller in
# front of it everywhere else, so the security audit log and the per-client
# sign-in rate limit would see one address for every user. NGINX_TRUSTED_PROXIES
# names the addresses of those hops (comma- or space-separated IPs or CIDR
# ranges); X-Forwarded-For is then honoured only when the connection comes from
# one of them, and real_ip_recursive skips every trusted hop, so $remote_addr
# becomes the first untrusted address, i.e. the client. The X-Real-IP header
# every proxied location already sets from $remote_addr then carries it to the
# backend unchanged. Empty (the default) emits nothing, so an install that does
# not set it keeps its config as it was. The lines go into every server block
# (redirect, HTTPS and plain HTTP) right after server_tokens.
nginx_real_ip_lines=''
# Shape check for one entry: an IPv4 dotted quad (four octets of 1-3 digits,
# each at most 255) or an IPv6 address (hex and colons only, at least two and at
# most seven colons, at most one "::", groups of at most four hex digits), with
# an optional "/prefix" of digits at most 32 or 128. An IPv6 address may end in
# a dotted quad in place of its last two groups (the IPv4-mapped form
# "::ffff:10.0.0.1", which set_real_ip_from accepts); the quad is checked as an
# IPv4 address and the rest as IPv6 with "0:0" in its place. A zone id
# ("%eth0") is refused. The value lands unquoted in the generated config, so
# anything else is refused rather than passed through.
turboea_valid_ipv4() {
    case "$1" in
        *.*.*.*.*) return 1 ;;
        *.*.*.*) ;;
        *) return 1 ;;
    esac
    tp_ifs=$IFS
    IFS=.
    set -- $1
    IFS=$tp_ifs
    for tp_octet in "$@"; do
        case "$tp_octet" in
            ''|*[!0-9]*|????*) return 1 ;;
        esac
        [ "$tp_octet" -le 255 ] || return 1
    done
    return 0
}
turboea_valid_proxy() {
    tp_entry=$1
    case "$tp_entry" in
        ''|*[!0-9A-Fa-f.:/]*|*/*/*) return 1 ;;
    esac
    tp_addr=${tp_entry%%/*}
    [ -n "$tp_addr" ] || return 1
    case "$tp_addr" in
        *:*)
            tp_max=128
            case "$tp_addr" in
                *:*:*) ;;
                *) return 1 ;;
            esac
            case "$tp_addr" in
                *.*)
                    turboea_valid_ipv4 "${tp_addr##*:}" || return 1
                    tp_addr="${tp_addr%:*}:0:0"
                    ;;
            esac
            case "$tp_addr" in
                *[!0-9A-Fa-f:]*|*:::*|*::*::*) return 1 ;;
                *[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]*) return 1 ;;
            esac
            tp_colons=$(printf '%s' "$tp_addr" | tr -cd ':')
            [ "${#tp_colons}" -le 7 ] || return 1
            ;;
        *)
            tp_max=32
            turboea_valid_ipv4 "$tp_addr" || return 1
            ;;
    esac
    tp_addr=${tp_entry%%/*}
    if [ "$tp_entry" != "$tp_addr" ]; then
        tp_prefix=${tp_entry#*/}
        case "$tp_prefix" in
            ''|*[!0-9]*|????*) return 1 ;;
        esac
        [ "$tp_prefix" -le "$tp_max" ] || return 1
    fi
    return 0
}
trusted_proxies=$(printf '%s' "${NGINX_TRUSTED_PROXIES:-}" | tr ',' ' ')
set -f
for proxy in $trusted_proxies; do
    if ! turboea_valid_proxy "$proxy"; then
        echo "Turbo EA nginx: NGINX_TRUSTED_PROXIES entries must be IP addresses or CIDR ranges, got: $proxy" >&2
        exit 1
    fi
    nginx_real_ip_lines="${nginx_real_ip_lines}    set_real_ip_from ${proxy};
"
done
set +f
if [ -n "$nginx_real_ip_lines" ]; then
    nginx_real_ip_lines="${nginx_real_ip_lines}    real_ip_header X-Forwarded-For;
    real_ip_recursive on;"
fi

export NGINX_SERVER_NAME="${NGINX_SERVER_NAME:-$public_host}"
export NGINX_FORWARDED_PROTO="${NGINX_FORWARDED_PROTO:-$public_scheme}"

case "$tls_enabled" in
    true|1|yes|on)
        export NGINX_TLS_CERT_PATH="/certs/${TURBO_EA_TLS_CERT_FILE:-cert.pem}"
        export NGINX_TLS_KEY_PATH="/certs/${TURBO_EA_TLS_KEY_FILE:-key.pem}"
        if [ ! -r "$NGINX_TLS_CERT_PATH" ]; then
            echo "Turbo EA nginx: TLS enabled but certificate not found at $NGINX_TLS_CERT_PATH" >&2
            exit 1
        fi
        if [ ! -r "$NGINX_TLS_KEY_PATH" ]; then
            echo "Turbo EA nginx: TLS enabled but private key not found at $NGINX_TLS_KEY_PATH" >&2
            exit 1
        fi
        export NGINX_HTTP_SERVER_BLOCK="server {
    listen ${http_port};
${nginx_http_ipv6_line}
    server_name ${NGINX_SERVER_NAME};
    server_tokens off;
${nginx_real_ip_lines}
    # Same header buffers as the HTTPS server block below (#1445).
    large_client_header_buffers 4 16k;
    return 301 https://\$host:${NGINX_TLS_HOST_PORT}\$request_uri;
}"
        export NGINX_HTTPS_SERVER_BLOCK="server {
    listen 8443 ssl;
${nginx_https_ipv6_line}
    http2 on;
    server_name ${NGINX_SERVER_NAME};
    server_tokens off;
${nginx_real_ip_lines}
    # A list of card ids travels in the request line, just under 8 KB, and a
    # sign-in proxy in front adds large token headers and cookies to every
    # request. The default of four 8 KB buffers could not hold both, and the
    # request was refused here with a 400 (#1445). One 16 KB buffer takes the
    # longest request line and still has 8 KB to spare.
    large_client_header_buffers 4 16k;

    # Attachments are capped at 20 MB by the backend
    # (services/attachment_validation.py); the extra megabyte lets a slightly
    # oversized upload reach it, so the user gets its readable 400 instead of
    # a bare 413 from here.
    client_max_body_size 21m;

    # Workspace-transfer import bundles (admin-gated) can be large — a whole
    # workspace's cards, diagrams, and file attachments. Relax the body limit
    # for just this endpoint; everything else keeps the 21m default.
    #
    # proxy_request_buffering off streams the body straight to the backend,
    # which writes it to disk in chunks. Buffered, nginx would first spool the
    # whole 2 GB into client_body_temp (an unbounded emptyDir on Kubernetes).
    # The trade-off is that nginx can no longer retry another upstream — fine
    # for a one-shot admin upload, and it needs HTTP/1.1, which is set below.
    location /api/v1/admin/workspace/import {
        client_max_body_size 2g;
        proxy_pass \$backend_upstream\$request_uri;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto ${NGINX_FORWARDED_PROTO};
        proxy_set_header Connection '';
        proxy_buffering off;
        proxy_request_buffering off;
        proxy_cache off;
        chunked_transfer_encoding off;
        proxy_read_timeout 86400s;
    }

    ssl_certificate ${NGINX_TLS_CERT_PATH};
    ssl_certificate_key ${NGINX_TLS_KEY_PATH};

    ${resolver_directive}

    # Resolve service hostnames through the container DNS resolver (Docker or Podman)
    # at request time (the resolver above only re-resolves when the upstream is a variable).
    # A literal \"proxy_pass http://backend:8000\" caches the IP at startup, so
    # if backend/frontend are recreated (new IP) while this nginx keeps running
    # — e.g. after \"docker compose pull && up -d\" — every proxied request 502s
    # until nginx restarts. Variable upstreams + resolver avoid that.
    set \$backend_upstream ${backend_upstream};
    set \$frontend_upstream ${frontend_upstream};

    add_header X-Frame-Options \"SAMEORIGIN\" always;
    add_header X-Content-Type-Options \"nosniff\" always;
    add_header Referrer-Policy \"strict-origin-when-cross-origin\" always;
    add_header Permissions-Policy \"camera=(), microphone=(), geolocation=()\" always;
    add_header X-XSS-Protection \"1; mode=block\" always;
    add_header Strict-Transport-Security \"max-age=31536000; includeSubDomains\" always;

    location /api/ {
        proxy_pass \$backend_upstream\$request_uri;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto ${NGINX_FORWARDED_PROTO};
        proxy_set_header Connection '';
        proxy_buffering off;
        proxy_cache off;
        chunked_transfer_encoding off;
        proxy_read_timeout 86400s;
    }

    location = /api/docs {
        proxy_pass \$backend_upstream\$request_uri;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto ${NGINX_FORWARDED_PROTO};
        add_header X-Frame-Options \"SAMEORIGIN\" always;
        add_header X-Content-Type-Options \"nosniff\" always;
        add_header Referrer-Policy \"strict-origin-when-cross-origin\" always;
        add_header Permissions-Policy \"camera=(), microphone=(), geolocation=()\" always;
        add_header X-XSS-Protection \"1; mode=block\" always;
        add_header Strict-Transport-Security \"max-age=31536000; includeSubDomains\" always;
        add_header Content-Security-Policy \"default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'\" always;
    }

    # OAuth 2.1 discovery (RFC 9728 / RFC 8414). Standard MCP clients fetch these
    # at the host root, not under /mcp/, so they must be routed to the MCP server
    # explicitly — otherwise they fall through to the SPA catch-all and return
    # index.html, breaking discovery ('JSON Parse error: Unrecognized token <').
    # ^~ makes these prefixes win over the SPA regex; the rewrite collapses any
    # RFC 8414 resource suffix (e.g. .../oauth-authorization-server/mcp) to the
    # bare canonical path the MCP server serves.
    location ^~ /.well-known/oauth-authorization-server {
        set \$mcp_upstream ${mcp_upstream};
        rewrite ^ /.well-known/oauth-authorization-server break;
        proxy_pass \$mcp_upstream;
        proxy_set_header Host \$host;
    }

    location ^~ /.well-known/oauth-protected-resource {
        set \$mcp_upstream ${mcp_upstream};
        rewrite ^ /.well-known/oauth-protected-resource break;
        proxy_pass \$mcp_upstream;
        proxy_set_header Host \$host;
    }

    # OIDC-style discovery, the fallback some clients (Copilot Studio among
    # them) probe after the RFC 8414 path: /.well-known/openid-configuration/mcp
    # otherwise reached the SPA catch-all and answered index.html with a 200.
    location ^~ /.well-known/openid-configuration {
        set \$mcp_upstream ${mcp_upstream};
        rewrite ^ /.well-known/openid-configuration break;
        proxy_pass \$mcp_upstream;
        proxy_set_header Host \$host;
    }

    # Clean MCP endpoint URL. The MCP server serves its Streamable-HTTP endpoint
    # at internal /mcp; without this exact-match block a bare external /mcp would
    # miss 'location /mcp/' and hit the SPA catch-all, so clients had to use the
    # doubled /mcp/mcp. This maps external /mcp -> internal /mcp; /mcp/mcp still
    # works via the prefixed block below for already-configured clients.
    location = /mcp {
        set \$mcp_upstream ${mcp_upstream};
        rewrite ^ /mcp break;
        proxy_pass \$mcp_upstream;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto ${NGINX_FORWARDED_PROTO};
        proxy_set_header Connection '';
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 300s;
    }

    location /mcp/ {
        set \$mcp_upstream ${mcp_upstream};
        rewrite ^/mcp/(.*) /\$1 break;
        proxy_pass \$mcp_upstream;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto ${NGINX_FORWARDED_PROTO};
        proxy_set_header Connection '';
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 300s;
    }

    # ---- Published-diagram embedding -------------------------------------
    # These three paths are the ONLY ones that may be framed by another site.
    # add_header in a location replaces the inherited set, so each re-declares
    # the full header block minus X-Frame-Options (which has no allowlist form)
    # and carries frame-ancestors instead.
    # Never add Cross-Origin-Opener-Policy to 'location /': an SSO-gated
    # embedded diagram signs in through a popup whose /auth/callback page
    # relays the result to window.opener, and COOP would sever that link
    # (#1126).

    # The public embed page itself.
    location ^~ /embed/ {
        proxy_pass \$frontend_upstream\$request_uri;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto ${NGINX_FORWARDED_PROTO};
        add_header X-Content-Type-Options \"nosniff\" always;
        add_header Referrer-Policy \"strict-origin-when-cross-origin\" always;
        add_header Permissions-Policy \"camera=(), microphone=(), geolocation=()\" always;
        add_header Strict-Transport-Security \"max-age=31536000; includeSubDomains\" always;
        add_header Content-Security-Policy \"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors ${NGINX_EMBED_FRAME_ANCESTORS}\" always;
    }

    # The public read endpoint it fetches. Longer prefix than 'location /api/',
    # so nginx picks this one.
    location ^~ /api/v1/diagrams/public/ {
        proxy_pass \$backend_upstream\$request_uri;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto ${NGINX_FORWARDED_PROTO};
        add_header X-Content-Type-Options \"nosniff\" always;
        add_header Referrer-Policy \"strict-origin-when-cross-origin\" always;
        add_header Permissions-Policy \"camera=(), microphone=(), geolocation=()\" always;
        add_header Strict-Transport-Security \"max-age=31536000; includeSubDomains\" always;
        add_header Content-Security-Policy \"frame-ancestors ${NGINX_EMBED_FRAME_ANCESTORS}\" always;
    }

    # The DrawIO viewer bundle, served from a second path so that /drawio/ can
    # stay locked to 'self'. CSP frame-ancestors is checked against EVERY
    # ancestor, so the nested viewer needs its own allowance — and giving it
    # here rather than on /drawio/ keeps the authenticated editor un-framable.
    location ~ ^/drawio-embed/(?<drawio_embed_path>.*)\$ {
        proxy_pass \$frontend_upstream/drawio/\$drawio_embed_path\$is_args\$args;
        proxy_set_header Host \$host;
        add_header X-Robots-Tag \"noindex, nofollow\" always;
        add_header Cache-Control \"no-store, no-transform\" always;
        add_header X-Content-Type-Options \"nosniff\" always;
        add_header Referrer-Policy \"strict-origin-when-cross-origin\" always;
        add_header Permissions-Policy \"camera=(), microphone=(), geolocation=()\" always;
        add_header Strict-Transport-Security \"max-age=31536000; includeSubDomains\" always;
        add_header Content-Security-Policy \"default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors ${NGINX_EMBED_FRAME_ANCESTORS}\" always;
    }

    location = /drawio/index.html {
        proxy_pass \$frontend_upstream\$request_uri;
        proxy_set_header Host \$host;
        add_header X-Robots-Tag \"noindex, nofollow\" always;
        add_header Cache-Control \"no-store, no-transform\" always;
        add_header X-Frame-Options \"SAMEORIGIN\" always;
        add_header X-Content-Type-Options \"nosniff\" always;
        add_header Referrer-Policy \"strict-origin-when-cross-origin\" always;
        add_header Permissions-Policy \"camera=(), microphone=(), geolocation=()\" always;
        add_header Strict-Transport-Security \"max-age=31536000; includeSubDomains\" always;
        add_header Content-Security-Policy \"default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'\" always;
    }

    # add_header in a location replaces the inherited set, so this block
    # re-declares the response-level security headers; without them every
    # DrawIO script, stylesheet and image left the edge with none (ZAP 10021
    # and 10063 in the 2026-09-30 DAST run). It carries X-Frame-Options and the
    # CSP too, because this prefix serves pages as well as assets: /drawio/ is
    # the same index page as /drawio/index.html, and teams.html, open.html and
    # the others sit beside it. Without them any site could frame the editor.
    # Keep the policy equal to the one on /drawio/index.html above.
    location ^~ /drawio/ {
        proxy_pass \$frontend_upstream\$request_uri;
        proxy_set_header Host \$host;
        add_header X-Robots-Tag \"noindex, nofollow\" always;
        add_header Cache-Control \"no-cache, no-transform\" always;
        add_header X-Frame-Options \"SAMEORIGIN\" always;
        add_header X-Content-Type-Options \"nosniff\" always;
        add_header Referrer-Policy \"strict-origin-when-cross-origin\" always;
        add_header Permissions-Policy \"camera=(), microphone=(), geolocation=()\" always;
        add_header Strict-Transport-Security \"max-age=31536000; includeSubDomains\" always;
        add_header Content-Security-Policy \"default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'\" always;
    }

    location / {
        proxy_pass \$frontend_upstream\$request_uri;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto ${NGINX_FORWARDED_PROTO};
        add_header X-Frame-Options \"SAMEORIGIN\" always;
        add_header X-Content-Type-Options \"nosniff\" always;
        add_header Referrer-Policy \"strict-origin-when-cross-origin\" always;
        add_header Permissions-Policy \"camera=(), microphone=(), geolocation=()\" always;
        add_header X-XSS-Protection \"1; mode=block\" always;
        add_header Strict-Transport-Security \"max-age=31536000; includeSubDomains\" always;
        add_header Content-Security-Policy \"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'\" always;
    }
}"
        ;;
    false|0|no|off|'')
        export NGINX_HTTP_SERVER_BLOCK="server {
    listen ${http_port};
${nginx_http_ipv6_line}
    server_name ${NGINX_SERVER_NAME};
    server_tokens off;
${nginx_real_ip_lines}
    # A list of card ids travels in the request line, just under 8 KB, and a
    # sign-in proxy in front adds large token headers and cookies to every
    # request. The default of four 8 KB buffers could not hold both, and the
    # request was refused here with a 400 (#1445). One 16 KB buffer takes the
    # longest request line and still has 8 KB to spare.
    large_client_header_buffers 4 16k;

    # Attachments are capped at 20 MB by the backend
    # (services/attachment_validation.py); the extra megabyte lets a slightly
    # oversized upload reach it, so the user gets its readable 400 instead of
    # a bare 413 from here.
    client_max_body_size 21m;

    # Workspace-transfer import bundles (admin-gated) can be large — a whole
    # workspace's cards, diagrams, and file attachments. Relax the body limit
    # for just this endpoint; everything else keeps the 21m default.
    #
    # proxy_request_buffering off streams the body straight to the backend,
    # which writes it to disk in chunks. Buffered, nginx would first spool the
    # whole 2 GB into client_body_temp (an unbounded emptyDir on Kubernetes).
    # The trade-off is that nginx can no longer retry another upstream — fine
    # for a one-shot admin upload, and it needs HTTP/1.1, which is set below.
    location /api/v1/admin/workspace/import {
        client_max_body_size 2g;
        proxy_pass \$backend_upstream\$request_uri;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto ${NGINX_FORWARDED_PROTO};
        proxy_set_header Connection '';
        proxy_buffering off;
        proxy_request_buffering off;
        proxy_cache off;
        chunked_transfer_encoding off;
        proxy_read_timeout 86400s;
    }

    ${resolver_directive}

    # Resolve service hostnames through the container DNS resolver (Docker or Podman)
    # at request time (the resolver above only re-resolves when the upstream is a variable).
    # A literal \"proxy_pass http://backend:8000\" caches the IP at startup, so
    # if backend/frontend are recreated (new IP) while this nginx keeps running
    # — e.g. after \"docker compose pull && up -d\" — every proxied request 502s
    # until nginx restarts. Variable upstreams + resolver avoid that.
    set \$backend_upstream ${backend_upstream};
    set \$frontend_upstream ${frontend_upstream};

    add_header X-Frame-Options \"SAMEORIGIN\" always;
    add_header X-Content-Type-Options \"nosniff\" always;
    add_header Referrer-Policy \"strict-origin-when-cross-origin\" always;
    add_header Permissions-Policy \"camera=(), microphone=(), geolocation=()\" always;
    add_header X-XSS-Protection \"1; mode=block\" always;

    location /api/ {
        proxy_pass \$backend_upstream\$request_uri;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto ${NGINX_FORWARDED_PROTO};
        proxy_set_header Connection '';
        proxy_buffering off;
        proxy_cache off;
        chunked_transfer_encoding off;
        proxy_read_timeout 86400s;
    }

    location = /api/docs {
        proxy_pass \$backend_upstream\$request_uri;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto ${NGINX_FORWARDED_PROTO};
        add_header X-Frame-Options \"SAMEORIGIN\" always;
        add_header X-Content-Type-Options \"nosniff\" always;
        add_header Referrer-Policy \"strict-origin-when-cross-origin\" always;
        add_header Permissions-Policy \"camera=(), microphone=(), geolocation=()\" always;
        add_header X-XSS-Protection \"1; mode=block\" always;
        add_header Content-Security-Policy \"default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'\" always;
    }

    # OAuth 2.1 discovery (RFC 9728 / RFC 8414). Standard MCP clients fetch these
    # at the host root, not under /mcp/, so they must be routed to the MCP server
    # explicitly — otherwise they fall through to the SPA catch-all and return
    # index.html, breaking discovery ('JSON Parse error: Unrecognized token <').
    # ^~ makes these prefixes win over the SPA regex; the rewrite collapses any
    # RFC 8414 resource suffix (e.g. .../oauth-authorization-server/mcp) to the
    # bare canonical path the MCP server serves.
    location ^~ /.well-known/oauth-authorization-server {
        set \$mcp_upstream ${mcp_upstream};
        rewrite ^ /.well-known/oauth-authorization-server break;
        proxy_pass \$mcp_upstream;
        proxy_set_header Host \$host;
    }

    location ^~ /.well-known/oauth-protected-resource {
        set \$mcp_upstream ${mcp_upstream};
        rewrite ^ /.well-known/oauth-protected-resource break;
        proxy_pass \$mcp_upstream;
        proxy_set_header Host \$host;
    }

    # OIDC-style discovery, the fallback some clients (Copilot Studio among
    # them) probe after the RFC 8414 path: /.well-known/openid-configuration/mcp
    # otherwise reached the SPA catch-all and answered index.html with a 200.
    location ^~ /.well-known/openid-configuration {
        set \$mcp_upstream ${mcp_upstream};
        rewrite ^ /.well-known/openid-configuration break;
        proxy_pass \$mcp_upstream;
        proxy_set_header Host \$host;
    }

    # Clean MCP endpoint URL. The MCP server serves its Streamable-HTTP endpoint
    # at internal /mcp; without this exact-match block a bare external /mcp would
    # miss 'location /mcp/' and hit the SPA catch-all, so clients had to use the
    # doubled /mcp/mcp. This maps external /mcp -> internal /mcp; /mcp/mcp still
    # works via the prefixed block below for already-configured clients.
    location = /mcp {
        set \$mcp_upstream ${mcp_upstream};
        rewrite ^ /mcp break;
        proxy_pass \$mcp_upstream;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto ${NGINX_FORWARDED_PROTO};
        proxy_set_header Connection '';
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 300s;
    }

    location /mcp/ {
        set \$mcp_upstream ${mcp_upstream};
        rewrite ^/mcp/(.*) /\$1 break;
        proxy_pass \$mcp_upstream;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto ${NGINX_FORWARDED_PROTO};
        proxy_set_header Connection '';
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 300s;
    }

    # ---- Published-diagram embedding -------------------------------------
    # These three paths are the ONLY ones that may be framed by another site.
    # add_header in a location replaces the inherited set, so each re-declares
    # the full header block minus X-Frame-Options (which has no allowlist form)
    # and carries frame-ancestors instead.
    # Never add Cross-Origin-Opener-Policy to 'location /': an SSO-gated
    # embedded diagram signs in through a popup whose /auth/callback page
    # relays the result to window.opener, and COOP would sever that link
    # (#1126).

    # The public embed page itself.
    location ^~ /embed/ {
        proxy_pass \$frontend_upstream\$request_uri;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto ${NGINX_FORWARDED_PROTO};
        add_header X-Content-Type-Options \"nosniff\" always;
        add_header Referrer-Policy \"strict-origin-when-cross-origin\" always;
        add_header Permissions-Policy \"camera=(), microphone=(), geolocation=()\" always;
        add_header Strict-Transport-Security \"max-age=31536000; includeSubDomains\" always;
        add_header Content-Security-Policy \"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors ${NGINX_EMBED_FRAME_ANCESTORS}\" always;
    }

    # The public read endpoint it fetches. Longer prefix than 'location /api/',
    # so nginx picks this one.
    location ^~ /api/v1/diagrams/public/ {
        proxy_pass \$backend_upstream\$request_uri;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto ${NGINX_FORWARDED_PROTO};
        add_header X-Content-Type-Options \"nosniff\" always;
        add_header Referrer-Policy \"strict-origin-when-cross-origin\" always;
        add_header Permissions-Policy \"camera=(), microphone=(), geolocation=()\" always;
        add_header Strict-Transport-Security \"max-age=31536000; includeSubDomains\" always;
        add_header Content-Security-Policy \"frame-ancestors ${NGINX_EMBED_FRAME_ANCESTORS}\" always;
    }

    # The DrawIO viewer bundle, served from a second path so that /drawio/ can
    # stay locked to 'self'. CSP frame-ancestors is checked against EVERY
    # ancestor, so the nested viewer needs its own allowance — and giving it
    # here rather than on /drawio/ keeps the authenticated editor un-framable.
    location ~ ^/drawio-embed/(?<drawio_embed_path>.*)\$ {
        proxy_pass \$frontend_upstream/drawio/\$drawio_embed_path\$is_args\$args;
        proxy_set_header Host \$host;
        add_header X-Robots-Tag \"noindex, nofollow\" always;
        add_header Cache-Control \"no-store, no-transform\" always;
        add_header X-Content-Type-Options \"nosniff\" always;
        add_header Referrer-Policy \"strict-origin-when-cross-origin\" always;
        add_header Permissions-Policy \"camera=(), microphone=(), geolocation=()\" always;
        add_header Strict-Transport-Security \"max-age=31536000; includeSubDomains\" always;
        add_header Content-Security-Policy \"default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors ${NGINX_EMBED_FRAME_ANCESTORS}\" always;
    }

    location = /drawio/index.html {
        proxy_pass \$frontend_upstream\$request_uri;
        proxy_set_header Host \$host;
        add_header X-Robots-Tag \"noindex, nofollow\" always;
        add_header Cache-Control \"no-store, no-transform\" always;
        add_header X-Frame-Options \"SAMEORIGIN\" always;
        add_header X-Content-Type-Options \"nosniff\" always;
        add_header Referrer-Policy \"strict-origin-when-cross-origin\" always;
        add_header Permissions-Policy \"camera=(), microphone=(), geolocation=()\" always;
        add_header Content-Security-Policy \"default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'\" always;
    }

    # add_header in a location replaces the inherited set, so this block
    # re-declares the response-level security headers; without them every
    # DrawIO script, stylesheet and image left the edge with none (ZAP 10021
    # and 10063 in the 2026-09-30 DAST run). It carries X-Frame-Options and the
    # CSP too, because this prefix serves pages as well as assets: /drawio/ is
    # the same index page as /drawio/index.html, and teams.html, open.html and
    # the others sit beside it. Without them any site could frame the editor.
    # Keep the policy equal to the one on /drawio/index.html above.
    location ^~ /drawio/ {
        proxy_pass \$frontend_upstream\$request_uri;
        proxy_set_header Host \$host;
        add_header X-Robots-Tag \"noindex, nofollow\" always;
        add_header Cache-Control \"no-cache, no-transform\" always;
        add_header X-Frame-Options \"SAMEORIGIN\" always;
        add_header X-Content-Type-Options \"nosniff\" always;
        add_header Referrer-Policy \"strict-origin-when-cross-origin\" always;
        add_header Permissions-Policy \"camera=(), microphone=(), geolocation=()\" always;
        add_header Content-Security-Policy \"default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'\" always;
    }

    location / {
        proxy_pass \$frontend_upstream\$request_uri;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto ${NGINX_FORWARDED_PROTO};
        add_header X-Frame-Options \"SAMEORIGIN\" always;
        add_header X-Content-Type-Options \"nosniff\" always;
        add_header Referrer-Policy \"strict-origin-when-cross-origin\" always;
        add_header Permissions-Policy \"camera=(), microphone=(), geolocation=()\" always;
        add_header X-XSS-Protection \"1; mode=block\" always;
        add_header Content-Security-Policy \"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'\" always;
    }
}"
        export NGINX_HTTPS_SERVER_BLOCK=''
        ;;
    *)
        echo "Turbo EA nginx: unsupported TURBO_EA_TLS_ENABLED value: $tls_enabled" >&2
        exit 1
        ;;
esac

cp /etc/nginx/turboea-templates/default.conf.template /etc/nginx/templates/default.conf.template

exec /docker-entrypoint.sh nginx -g 'daemon off;'
EOF

RUN mkdir -p /etc/nginx/templates /etc/nginx/turboea-templates /var/cache/nginx /var/run && \
    touch /var/run/nginx.pid && \
    rm -f /docker-entrypoint.d/10-listen-on-ipv6-by-default.sh && \
    sed -i '/^user\s\+/d' /etc/nginx/nginx.conf && \
    chmod 755 /usr/local/bin/turboea-nginx-entrypoint && \
    chown -R ${APP_UID}:${APP_GID} /etc/nginx/conf.d /etc/nginx/turboea-templates /etc/nginx/templates /var/cache/nginx /var/log/nginx /run

USER ${APP_UID}:${APP_GID}

EXPOSE 8080
CMD ["/usr/local/bin/turboea-nginx-entrypoint"]


# Pinned to a release tag (never `:latest`): the tag is what Dependabot's
# docker entry bumps, what the Trivy gate in docker-publish.yml scans, and
# what cosign signs — a moving tag has none of the three.
FROM python:3.12-alpine AS mcp-server

ARG APP_UID
ARG APP_GID

RUN apk upgrade --no-cache && rm -rf /var/cache/apk/*

WORKDIR /app

COPY VERSION ./VERSION
COPY mcp-server/ ./
# Install the app, then remove pip from the image. Unlike the backend stage
# this stage does use pip at build time, so the uninstall happens in the same
# layer immediately afterwards. Rationale is identical to the backend stage:
# pip ships a CycloneDX SBOM of its vendored dependency tree
# (`pip/_vendor/bom.cdx.json`) that Trivy reads, so pip's vendored setuptools /
# msgpack CVEs surfaced on an image that never executes pip. Upgrading pip
# cannot fix it (pip 26.2 still vendors setuptools 70.3.0 / msgpack 1.1.2), so
# the former `--upgrade 'pip>=26.1'` step is gone. `python -m ensurepip`
# restores pip for debugging.
# Same self-verifying `import pip` check as the backend stage — see there.
RUN pip install --no-cache-dir . && \
    { python -m pip uninstall -y pip 2>/dev/null || true; } && \
    find /usr/local/lib -maxdepth 3 \( -name 'pip' -o -name 'pip-*.dist-info' \) \
        -prune -exec rm -rf {} + && \
    rm -f /usr/local/bin/pip /usr/local/bin/pip3 /usr/local/bin/pip3.* && \
    ! python -c 'import pip' 2>/dev/null

RUN addgroup -g ${APP_GID} -S appgroup && adduser -S -D -u ${APP_UID} -G appgroup appuser && \
    chown -R ${APP_UID}:${APP_GID} /app
USER ${APP_UID}:${APP_GID}

EXPOSE 8001
CMD ["python", "-m", "turbo_ea_mcp", "--host", "0.0.0.0", "--port", "8001"]
