"""Every image compose pulls from GHCR is built, signed, scanned and reconciled.

The ``ollama`` image spent two years outside ``docker-publish.yml``'s matrix as a
"thin patch over ``ollama/ollama:latest``, republished by hand" — never
cosign-signed, never Trivy-gated, never rescanned by the daily job, and never
tagged with the release version ``docker-compose.yml`` asked for. Nothing
noticed, because the three matrices were hand-maintained lists that nothing
compared. 2.154.0 put it in the matrix; 2.155.0 dropped the image altogether,
because the patch added nothing but a non-root user and in exchange the repo
was signing and scanning a Go binary it cannot rebuild (75 upstream-toolchain
alerts on day one). Compose now pins upstream's own tag.

These tests read the workflows and the compose file as text (the pattern of
``test_publish_workflow_signing``) and pin: the three matrices are one set, that
set is exactly the images ``docker-compose.yml`` references on GHCR, every
image compose pulls from elsewhere is pinned to a release tag, and the
Dockerfile pins every ``FROM`` to a tag rather than ``:latest``.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

_ROOT = Path(__file__).resolve().parents[3]
_WORKFLOWS = _ROOT / ".github" / "workflows"
_MATRIX_WORKFLOWS = (
    "docker-publish.yml",
    "security-scan-published.yml",
    "trivy-reconcile.yml",
)
_MATRIX_RE = re.compile(r"^\s*image:\s*\[([^\]]+)\]\s*$", re.MULTILINE)
_COMPOSE_IMAGE_RE = re.compile(r"ghcr\.io/vincentmakes/turbo-ea/([a-z-]+):\$\{TURBO_EA_TAG")
_COMPOSE_ANY_IMAGE_RE = re.compile(r"^\s*image:\s*(\S+)\s*$", re.MULTILINE)
_FROM_RE = re.compile(r"^FROM\s+(\S+)\s+AS\s+(\S+)\s*$", re.MULTILINE)


def _matrix_of(name: str) -> set[str]:
    text = (_WORKFLOWS / name).read_text(encoding="utf-8")
    matches = _MATRIX_RE.findall(text)
    assert len(matches) == 1, f"{name}: expected one `image: [...]` matrix, found {len(matches)}"
    return {item.strip() for item in matches[0].split(",")}


def _compose_text() -> str:
    return (_ROOT / "docker-compose.yml").read_text(encoding="utf-8")


def _compose_images() -> set[str]:
    return set(_COMPOSE_IMAGE_RE.findall(_compose_text()))


class TestImageMatrices:
    @pytest.mark.parametrize("name", _MATRIX_WORKFLOWS)
    def test_matrix_covers_every_image_compose_pulls(self, name: str):
        assert _matrix_of(name) == _compose_images(), (
            f"{name} builds/scans a different set of images than docker-compose.yml pulls; "
            "an image outside the matrix is unsigned, unscanned and has no release tag"
        )

    def test_the_three_matrices_are_one_set(self):
        matrices = {name: _matrix_of(name) for name in _MATRIX_WORKFLOWS}
        assert len({frozenset(m) for m in matrices.values()}) == 1, matrices


class TestUpstreamComposeImagesArePinned:
    def test_every_non_ghcr_image_carries_a_release_tag(self):
        upstream = [
            ref
            for ref in _COMPOSE_ANY_IMAGE_RE.findall(_compose_text())
            if not ref.startswith("ghcr.io/vincentmakes/turbo-ea/")
        ]
        assert upstream, "expected at least the upstream ollama/ollama image in docker-compose.yml"
        floating = [ref for ref in upstream if ":" not in ref or ref.endswith(":latest")]
        assert not floating, (
            f"{floating}: an upstream image compose pulls must be pinned to a release tag — "
            "a moving tag is invisible to Dependabot's docker-compose entry"
        )


class TestDockerfileBasesArePinned:
    def test_no_stage_builds_from_a_latest_tag(self):
        text = (_ROOT / "Dockerfile").read_text(encoding="utf-8")
        stages = _FROM_RE.findall(text)
        assert stages, "no `FROM ... AS ...` stages found"
        floating = [
            (base, stage) for base, stage in stages if base.endswith(":latest") or ":" not in base
        ]
        assert not floating, (
            f"{floating}: a moving tag is invisible to Dependabot's docker entry and cannot be "
            "reproduced from a signature; pin a release tag"
        )

    def test_no_ollama_stage_is_built_here(self):
        text = (_ROOT / "Dockerfile").read_text(encoding="utf-8")
        assert "AS ollama" not in text, (
            "the ollama image is upstream's, pinned in docker-compose.yml; do not reintroduce "
            "a patched copy the repo would have to sign and scan"
        )


_NGINX_BASE_RE = re.compile(r"^nginx:[^\s]*-alpine$")
_UNUSED_NGINX_PACKAGES = (
    "nginx-module-image-filter",
    "nginx-module-xslt",
    "nginx-module-geoip",
    "nginx-module-njs",
    "nginx-module-acme",
    "curl",
)


def _stage_bodies(text: str) -> dict[str, tuple[str, str]]:
    """``{stage: (base, body)}`` with backslash continuations joined, so a
    ``RUN`` spread over several lines reads as one."""
    joined = re.sub(r"\\\n\s*", " ", text)
    parts = re.split(r"(?m)^(?=FROM\s)", joined)
    stages: dict[str, tuple[str, str]] = {}
    for part in parts:
        match = _FROM_RE.match(part)
        if match:
            stages[match.group(2)] = (match.group(1), part)
    return stages


class TestNginxStagesDropUnusedModules:
    """The official nginx image ships five optional module packages and curl.
    Nothing here loads a module or calls curl, and their dependency tree
    (libgd, tiff, libX11, fontconfig/libexpat, libxslt, geoip) is where the
    recurring libtiff, libexpat and libX11 findings on the frontend and edge
    images came from. A base bump or a copied stage must not bring them back."""

    def _nginx_stages(self) -> dict[str, str]:
        text = (_ROOT / "Dockerfile").read_text(encoding="utf-8")
        return {
            stage: body
            for stage, (base, body) in _stage_bodies(text).items()
            if _NGINX_BASE_RE.match(base)
        }

    def test_both_published_nginx_images_are_covered(self):
        assert {"frontend", "nginx"} <= set(self._nginx_stages())

    def test_every_nginx_stage_removes_the_unused_packages(self):
        for stage, body in self._nginx_stages().items():
            del_lines = [line for line in body.splitlines() if "apk del" in line]
            assert del_lines, f"stage {stage!r} has no `apk del` of nginx's unused modules"
            removed = set(" ".join(del_lines).split())
            missing = [pkg for pkg in _UNUSED_NGINX_PACKAGES if pkg not in removed]
            assert not missing, f"stage {stage!r} keeps {missing}"

    def test_the_removal_runs_before_the_upgrade(self):
        """Removing first means the upgrade never fetches fixes for packages
        about to go, and the layer never holds them."""
        for stage, body in self._nginx_stages().items():
            assert body.index("apk del") < body.index("apk upgrade"), stage


_APK_UPGRADE_RE = re.compile(r"apk upgrade\b[^&;\n]*")
_OFFICIAL_BUILD_CHECK = "nginx -V 2>&1 | grep -q -- '--prefix=/etc/nginx '"


class TestNginxStagesKeepTheOfficialBuild:
    """The nginx in ``nginx:<version>-alpine`` is nginx.org's package. The
    image pins it in ``/etc/apk/world`` (``nginx=1.30.8-r1``) but installs it
    from a repository it does not keep, so to ``apk upgrade`` any Alpine
    package named ``nginx`` with that exact version is the one to have.

    On 2026-12-01 Alpine 3.24 published its own ``nginx 1.30.8-r1``. A plain
    ``apk upgrade`` logged ``Replacing nginx (1.30.8-r1 -> 1.30.8-r1)`` and put
    Alpine's build in both images: no ``/etc/nginx/conf.d``, a different
    ``nginx.conf``. The edge stage stopped building at its ``chown``, which is
    how release 2.227.0 went out without an nginx image; the frontend stage
    has no such line and built an image whose nginx cannot read its config.

    So the upgrade leaves nginx alone (its version is the ``FROM`` tag's,
    which ``TestNginxBaseIsPatched`` holds to the advisories), and each stage
    fails its build when the binary is not the official one. The check reads
    the configure prefix: ``/etc/nginx`` on nginx.org's build,
    ``/var/lib/nginx`` on Alpine's."""

    def _upgrade_runs(self) -> dict[str, list[str]]:
        """Per nginx-based stage, every instruction that upgrades packages.
        Comment lines are left out: a note about the upgrade is not one."""
        text = (_ROOT / "Dockerfile").read_text(encoding="utf-8")
        return {
            stage: [
                line
                for line in body.splitlines()
                if "apk upgrade" in line and not line.lstrip().startswith("#")
            ]
            for stage, (base, body) in _stage_bodies(text).items()
            if _NGINX_BASE_RE.match(base)
        }

    def test_both_published_nginx_images_are_covered(self):
        runs = self._upgrade_runs()
        assert {"frontend", "nginx"} <= set(runs)
        for stage, lines in runs.items():
            assert lines, f"stage {stage!r} runs no `apk upgrade`"

    def test_no_upgrade_may_replace_nginx(self):
        for stage, lines in self._upgrade_runs().items():
            for upgrade in _APK_UPGRADE_RE.findall("\n".join(lines)):
                assert "--ignore nginx" in upgrade, (
                    f"stage {stage!r} runs `{upgrade.strip()}`, which swaps Alpine's "
                    "nginx in for nginx.org's whenever the two share a version"
                )

    def test_the_build_fails_on_another_nginx_right_after_the_upgrade(self):
        """Same ``RUN`` as the upgrade and after it: in a later instruction a
        cached upgrade layer would never be re-checked, and ahead of the
        upgrade the check would only read the untouched base image."""
        for stage, lines in self._upgrade_runs().items():
            for run in lines:
                assert _OFFICIAL_BUILD_CHECK in run, stage
                assert run.rindex("apk upgrade") < run.index(_OFFICIAL_BUILD_CHECK), stage


_KIND_JOB_RE = re.compile(r"(?ms)^  helm-kind-test:\n(.*?)(?=^  [a-z][a-z0-9-]*:\n|\Z)")
_HELM_RELEASE_RE = re.compile(r"(?m)^\s*helm (?:install|upgrade) turbo-ea\b(?:.*\\\n)*.*$")
_PATH_FILTER_RE = re.compile(r"(?m)^            helm:\n((?:              .*\n)+)")


class TestKindJobBootsEveryNginxImage:
    """A pull request that changes the Dockerfile builds and starts both
    nginx-based images before it can merge.

    The Helm kind job used to build only the edge nginx and pull every other
    image as ``latest``. So nothing on a pull request ever built the frontend
    stage, let alone started it: 2.227.0's frontend image was built for the
    first time by the publish job, with a server that rejected its config, and
    went out under ``latest``. From then on the job was red on every pull
    request, the one carrying the fix included, because the broken image it
    installed was the published one.

    The job now builds each nginx-based stage from the checkout, loads it into
    the cluster and tells the chart to use it and never pull — on install and
    on upgrade, since the upgrade step would otherwise swap the published image
    back in."""

    def _job(self) -> str:
        text = (_WORKFLOWS / "ci.yml").read_text(encoding="utf-8")
        match = _KIND_JOB_RE.search(text)
        assert match, "ci.yml has no `helm-kind-test` job"
        return match.group(1)

    def _nginx_stages(self) -> list[str]:
        text = (_ROOT / "Dockerfile").read_text(encoding="utf-8")
        return sorted(
            stage
            for stage, (base, _body) in _stage_bodies(text).items()
            if _NGINX_BASE_RE.match(base)
        )

    def test_both_published_nginx_images_are_covered(self):
        assert {"frontend", "nginx"} <= set(self._nginx_stages())

    def test_every_nginx_stage_is_built_from_the_checkout(self):
        job = self._job()
        for stage in self._nginx_stages():
            assert f"docker build --target {stage} -t turbo-ea-ci/{stage}:ci ." in job, stage

    def test_every_built_image_is_loaded_into_the_cluster(self):
        loads = [line for line in self._job().splitlines() if "kind load docker-image" in line]
        assert loads, "the kind job loads no image into the cluster"
        loaded = set(" ".join(loads).split())
        for stage in self._nginx_stages():
            assert f"turbo-ea-ci/{stage}:ci" in loaded, stage

    def test_install_and_upgrade_both_use_the_built_images(self):
        releases = _HELM_RELEASE_RE.findall(self._job())
        assert len(releases) == 2, "expected one `helm install` and one `helm upgrade`"
        for release in releases:
            for stage in self._nginx_stages():
                for flag in (
                    f"--set {stage}.image.registry=docker.io",
                    f"--set {stage}.image.repository=turbo-ea-ci",
                    f"--set {stage}.image.tag=ci",
                    f"--set {stage}.image.pullPolicy=Never",
                ):
                    assert flag in release, f"{release.split()[1]}: missing `{flag}`"

    def test_the_chart_has_an_image_block_for_every_stage(self):
        """The flags above are silently ignored if a stage's name is not the
        chart's key for that component."""
        values = (_ROOT / "charts" / "turbo-ea" / "values.yaml").read_text(encoding="utf-8")
        for stage in self._nginx_stages():
            assert re.search(rf"(?m)^{stage}:\n  image:\n    name: {stage}$", values), stage

    def test_the_job_runs_when_a_file_either_image_starts_from_changes(self):
        text = (_WORKFLOWS / "ci.yml").read_text(encoding="utf-8")
        match = _PATH_FILTER_RE.search(text)
        assert match, "ci.yml has no `helm` path filter"
        paths = set(re.findall(r"- '([^']+)'", match.group(1)))
        assert {"Dockerfile", "nginx/**", "frontend/nginx.conf"} <= paths


class TestFrontendImageLoadsItsConfigAtBuildTime:
    """The 2.227.0 frontend image built without an error and could not start:
    nginx refused the server block the stage had copied in. ``nginx -t`` in
    the stage loads that config during the build, so an image that cannot
    start is never published, whatever the reason.

    Only the frontend stage can do this. The edge stage renders its config
    from a template when the container starts and names upstream hosts a
    build cannot resolve."""

    _CONFIG_COPY = "COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf"

    def _frontend(self) -> str:
        text = (_ROOT / "Dockerfile").read_text(encoding="utf-8")
        return _stage_bodies(text)["frontend"][1]

    def _config_test_runs(self) -> list[str]:
        return [
            line
            for line in self._frontend().splitlines()
            if line.startswith("RUN ") and re.search(r"\bnginx -t\b", line)
        ]

    def test_the_stage_tests_its_config(self):
        assert len(self._config_test_runs()) == 1

    def test_the_config_is_in_place_before_it_is_tested(self):
        body = self._frontend()
        assert self._CONFIG_COPY in body
        assert body.index(self._CONFIG_COPY) < body.index(self._config_test_runs()[0])

    def test_the_test_runs_as_root_and_before_the_chown(self):
        """As root ``nginx -t`` creates its temp directories for uid 101 and an
        empty pid file. The ``chown`` after it, in the same ``RUN``, gives them
        to the app user; the other way round, the non-root nginx could not
        write a request body to disk."""
        body = self._frontend()
        run = self._config_test_runs()[0]
        assert run.index("nginx -t") < run.index("chown -R")
        assert "/var/cache/nginx" in run[run.index("chown -R") :]
        assert "/run" in run[run.index("chown -R") :].split()
        assert body.index(run) < body.index("\nUSER ")


_NGINX_PINNED_RE = re.compile(r"^nginx:(\d+)\.(\d+)\.(\d+)-alpine$")
# nginx2root (nginx.org, 2026-11-18): 1.30.6 and earlier, and 1.31.8 and
# earlier, carry CVE-2026-123007 (HTTP/2 flow-control memory corruption,
# unauthenticated code execution), CVE-2026-123633 (HTTP/2 use-after-free),
# CVE-2026-123634 (resolver use-after-free), CVE-2026-121810 (HTTP/3),
# CVE-2026-113425 (mail proxy), CVE-2026-118899 (endless loop reading a body
# over TLS 1.3), CVE-2026-125283 (try_files with alias), CVE-2026-120967 and
# CVE-2026-123640 (stream). Each branch has its own first fixed release; a
# branch newer than the last listed one was cut after the fix.
#
# On 2026-11-25 nginx.org published CVE-2026-132779 (excessive CPU usage in
# TLS 1.3 with ``ssl_early_data``), fixed in 1.30.8 and 1.31.10, which moved
# both floors. Neither nginx config here turns ``ssl_early_data`` on.
#
# On 2026-12-09 nginx.org published CVE-2026-137663 (use-after-free when a
# subrequest is created while discarding a request body), CVE-2026-141128
# (TLS 1.3 keepalive segfault with a pending write), CVE-2026-141132
# (``underscores_in_headers`` buffer overflow proxying to FastCGI, SCGI or
# uwsgi), CVE-2026-141133 (memory disclosure via ``$document_root`` when
# ``root`` / ``alias`` use variables), CVE-2026-141135 (HTTP/3 use-after-free
# with OCSP) and CVE-2026-141138 (``ngx_http_mp4_module`` buffer overflow),
# fixed in 1.30.9 and 1.31.11, which moved both floors.
_NGINX_FIRST_FIXED = {(1, 30): 9, (1, 31): 11}


def _nginx_is_patched(major: int, minor: int, patch: int) -> bool:
    branch = (major, minor)
    if branch > max(_NGINX_FIRST_FIXED):
        return True
    return branch in _NGINX_FIRST_FIXED and patch >= _NGINX_FIRST_FIXED[branch]


class TestNginxBaseIsPatched:
    """The nginx binary both published nginx images run is whatever their
    ``FROM nginx:...`` tag holds. A moving tag (``nginx:alpine``) is how
    CVE-2026-42945 shipped unnoticed in May 2026, and the edge config turns on
    ``http2`` with built-in TLS, which made the nginx2root HTTP/2 bugs
    reachable. So: an exact pin, the same in every nginx stage, and never a
    release an advisory above names. Raise the floors when a later advisory
    moves them; never lower them."""

    def _nginx_bases(self) -> dict[str, str]:
        text = (_ROOT / "Dockerfile").read_text(encoding="utf-8")
        return {
            stage: base
            for stage, (base, _body) in _stage_bodies(text).items()
            if base.startswith("nginx:")
        }

    def test_both_published_nginx_images_are_covered(self):
        assert {"frontend", "nginx"} <= set(self._nginx_bases())

    def test_every_nginx_stage_is_an_exact_alpine_pin(self):
        for stage, base in self._nginx_bases().items():
            assert _NGINX_PINNED_RE.match(base), f"stage {stage!r} uses a moving tag: {base}"

    def test_every_nginx_stage_pins_the_same_release(self):
        bases = self._nginx_bases()
        assert len(set(bases.values())) == 1, bases

    def test_every_nginx_stage_is_past_the_advisories(self):
        for stage, base in self._nginx_bases().items():
            match = _NGINX_PINNED_RE.match(base)
            assert match, base
            version = tuple(int(part) for part in match.groups())
            assert _nginx_is_patched(*version), (
                f"stage {stage!r} runs {base}; the advisories above are fixed from "
                "1.30.9 (stable) and 1.31.11 (mainline)"
            )

    def test_the_floor_is_per_branch(self):
        """A mainline release between the two fixes is still vulnerable."""
        assert _nginx_is_patched(1, 30, 9)
        assert _nginx_is_patched(1, 31, 11)
        assert _nginx_is_patched(1, 32, 0)
        assert not _nginx_is_patched(1, 30, 8)
        assert not _nginx_is_patched(1, 31, 10)
        assert not _nginx_is_patched(1, 29, 9)
        assert not _nginx_is_patched(0, 31, 11)


class TestCacheUploadCannotFailThePublish:
    """The build cache is exported after the images are pushed.

    On 2026-11-24 the Actions cache service answered 503 twice during that export
    (``backend`` on ``main``, ``nginx`` on the ``v2.213.0`` tag). The tags were
    already on GHCR, but the failed step skipped signing, the signature check and
    the Trivy gate, so ``nginx:2.213.0`` and ``:latest`` were published unsigned
    and unscanned. ``ignore-error=true`` makes a cache upload failure a warning.
    """

    _CACHE_TO_RE = re.compile(r"^\s*cache-to:\s*(.+?)\s*$", re.MULTILINE)

    def _cache_to(self) -> list[str]:
        text = (_WORKFLOWS / "docker-publish.yml").read_text(encoding="utf-8")
        return self._CACHE_TO_RE.findall(text)

    def test_the_publish_exports_its_cache_once(self):
        assert len(self._cache_to()) == 1, self._cache_to()

    def test_a_failed_cache_upload_is_ignored(self):
        options = [option.strip() for option in self._cache_to()[0].split(",")]
        assert "ignore-error=true" in options, (
            "docker-publish.yml: `cache-to` must carry `ignore-error=true`, or an "
            "Actions-cache outage fails the publish after the push and skips signing"
        )
