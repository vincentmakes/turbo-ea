---
title: "The nginx images upgrade every package except nginx, because Alpine can publish its own nginx under the same version as the official image's and replace it"
author: Claude
date: 2026-12-01
branch: claude/sleepy-hamilton-3kckk8
cost: { minutes: 28, tokens: 360998 }
id: l-1d1ce4d0
scope: repo
status: active
src: agent
touches:
  - backend/tests/services/test_publish_image_matrix.py
  - Dockerfile
  - ".github/SECURITY_PIPELINE.md"
  - CHANGELOG.md
  - VERSION
  - frontend/nginx.conf
  - ".github/workflows/ci.yml"
---

## Decided
On 2026-12-01, minutes after 2.227.0 was merged, the edge `nginx` image stopped building and the `frontend` image built but could not start. Cause: the nginx inside `nginx:<version>-alpine` is nginx.org's package. The image pins it by version in `/etc/apk/world` (`nginx=1.30.8-r1`) but installs it from a repository it does not keep. Alpine 3.24 published its own `nginx 1.30.8-r1` at about 13:24 UTC, and from then on `apk upgrade` logged `Replacing nginx (1.30.8-r1 -> 1.30.8-r1)` and installed Alpine's build.

Both nginx-based stages now upgrade everything except nginx (`apk upgrade --no-cache --ignore nginx`) and fail their build if the binary is not the official one. nginx's version comes from the `FROM` tag alone; an nginx fix arrives by bumping that tag.

Shipped as 2.227.1, which also repairs the release: 2.227.0 had no `nginx` image, no Helm chart, and a `frontend` image (also tagged `latest`) that exits at start.
The Helm kind job used to build only the edge nginx from the checkout and pull the frontend, backend and MCP server from the registry as `latest`. Nothing on a pull request built or started the frontend image. Release 2.227.0's frontend was first built by the publish job, could not start, and went out under `latest`. From then on the kind job was red on every pull request, the fix's own included, until a new release replaced `latest`.

The owner merged the fix (2.227.1) with that one non-required check red, since no pull request could turn it green, and asked for this as a separate follow-up. The job now builds `nginx` and `frontend` from the checkout, loads both into the cluster and installs them with `pullPolicy=Never`, on install and on upgrade.

## Tried and ruled out
- Checking that `/etc/nginx/conf.d` exists and `nginx.conf` includes it: Alpine's `nginx.conf` also includes `conf.d`, only outside `http {}`, and the frontend stage's `COPY` recreates the directory. The check that tells the two builds apart is the configure prefix: `/etc/nginx` on nginx.org's, `/var/lib/nginx` on Alpine's.
- Docker Hub from a cloud session to fetch the base image: it answers 429. `mirror.gcr.io` serves the same index digest.
- Holding the fix until the kind job was green: it would have kept a broken `latest` published for another CI round, for a check the fix could not influence.
- Running the kind job on every `frontend/**` change: it would boot a cluster for each UI change. Only `frontend/nginx.conf` joined the path filter; a frontend build failure is already the Frontend Build job's.
- Building the backend and MCP server in the job too: not done. They still come from the registry as `latest`, so the same blind spot exists for them, at the cost of two more image builds per run.

## Watch out
- The frontend stage has no line that fails when nginx is swapped, so it published a broken image with a green build. Only the edge stage's `chown` on `conf.d` made the problem visible.
- The collision needs the exact same version and release, which is why years of `apk upgrade` never hit it. It stays in place until one side moves.
- A comment in the Dockerfile that contains the words `apk upgrade` ahead of the `RUN` breaks `test_the_removal_runs_before_the_upgrade`, which searches the stage text.
- The Helm chart for 2.227.0 failed for a different, transient reason: `curl: (22) error: 618` downloading cosign 2.6.3's signature in cosign-installer 4.1.2. Installer 4.1.4 (Dependabot PR 1471) retries on any error.

In the code:
- `Dockerfile`, stages `frontend` and `nginx`: the `RUN apk del … && apk upgrade --no-cache --ignore nginx … && nginx -V 2>&1 | grep -q -- '--prefix=/etc/nginx '`.
- `backend/tests/services/test_publish_image_matrix.py::TestNginxStagesKeepTheOfficialBuild`.
- `.claude/rules/deploy.md`, under the Dockerfile stage table.
- To reproduce without Docker: download the base image's layers from `mirror.gcr.io/v2/library/nginx`, unpack them into a directory, add the session's proxy CA and `resolv.conf`, and run the stage's `apk` line with `chroot`. `nginx -t` in the same chroot shows whether a config loads.
- The upgrade step needs the same image flags as the install step, or it swaps the published image back in.
- A stage name must equal the chart's key for that component (`frontend.image.*`, `nginx.image.*`), or the flags are silently ignored.
- On the merge commit of a release, the kind job on `main` can still be red once: it starts before the tag build has moved `latest` for the images it still pulls.

- `.github/workflows/ci.yml`, job `helm-kind-test` (the build step and both `helm` calls) and the `helm` path filter.
- `backend/tests/services/test_publish_image_matrix.py::TestKindJobBootsEveryNginxImage`.
- `.claude/rules/deploy.md`, the CI bullet under the Helm conventions.
