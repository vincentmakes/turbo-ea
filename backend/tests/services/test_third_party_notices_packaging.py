"""The third-party notices travel with the images.

The map's city list is GeoNames data under CC BY 4.0, which asks for the
credit to go wherever the data goes. ``.dockerignore`` excludes ``*.md``
wholesale, so the file only ships because of an explicit negation and the
``COPY`` lines below. No pull-request job builds the backend image, hence
checking the build files themselves (the ``test_changelog`` precedent).
"""

from __future__ import annotations

import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[3]
NOTICES = "THIRD-PARTY-NOTICES.md"


def _lines(name: str) -> list[str]:
    text = (ROOT / name).read_text(encoding="utf-8")
    return [line.strip() for line in text.split("\n") if line.strip()]


def test_the_notices_credit_the_bundled_city_list():
    text = (ROOT / NOTICES).read_text(encoding="utf-8")
    assert "GeoNames" in text
    assert "CC BY 4.0" in text or "Creative Commons Attribution 4.0" in text


def test_dockerignore_readmits_the_notices_after_excluding_md():
    lines = [line for line in _lines(".dockerignore") if not line.startswith("#")]
    assert "*.md" in lines, "the broad markdown exclusion is gone — re-check this guard"
    assert f"!{NOTICES}" in lines, f"{NOTICES} is no longer re-admitted to the build context"
    # Docker applies the last matching pattern, so the negation must follow.
    assert lines.index(f"!{NOTICES}") > lines.index("*.md")


def test_the_backend_image_carries_the_notices():
    lines = _lines("Dockerfile")
    # Into the build stage, then on into the runtime stage.
    assert f"COPY {NOTICES} ./{NOTICES}" in lines
    assert f"COPY --from=backend-build /app/{NOTICES} ./{NOTICES}" in lines


def test_the_frontend_image_carries_the_notices_outside_the_web_root():
    lines = _lines("Dockerfile")
    copies = [line for line in lines if line.startswith(f"COPY {NOTICES} /")]
    assert copies == [f"COPY {NOTICES} /usr/share/licenses/turbo-ea/{NOTICES}"]
    start = next(i for i, line in enumerate(lines) if line.endswith(" AS frontend"))
    end = next(i for i, line in enumerate(lines) if i > start and line.startswith("FROM "))
    assert start < lines.index(copies[0]) < end, "the copy must sit in the frontend stage"
