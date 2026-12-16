"""teax CLI mirror of the SDK 1.2 grants validation.

teax deliberately duplicates the backend's manifest constants so it stays
stdlib-vendorable; these tests pin the two copies together and exercise the
new grants lint."""

from __future__ import annotations

import base64
import importlib.util
import json
import zipfile
from pathlib import Path

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from app.services.extensions.bundle import _BUILTIN_FIELD_TYPES as BACKEND_FIELD_TYPES
from app.services.extensions.bundle import (
    DEFAULT_SECTION_PLACEMENT as BACKEND_DEFAULT_PLACEMENT,
)
from app.services.extensions.bundle import LOCAL_KEY_PREFIX as BACKEND_LOCAL_KEY_PREFIX
from app.services.extensions.bundle import LOGO_EXTENSIONS as BACKEND_LOGO_EXTENSIONS
from app.services.extensions.bundle import MAX_LOGO_BYTES as BACKEND_MAX_LOGO_BYTES
from app.services.extensions.bundle import (
    MAX_NOTIFICATION_TYPE_KEY_LENGTH as BACKEND_MAX_TYPE_KEY,
)
from app.services.extensions.bundle import (
    MAX_NOTIFICATION_TYPE_LABEL_LENGTH as BACKEND_MAX_TYPE_LABEL,
)
from app.services.extensions.bundle import (
    MAX_NOTIFICATION_TYPES_PER_EXTENSION as BACKEND_MAX_TYPES,
)
from app.services.extensions.bundle import NOTIFICATION_TYPE_GRANT as BACKEND_TYPE_GRANT
from app.services.extensions.bundle import SECTION_ANCHORS as BACKEND_SECTION_ANCHORS
from app.services.extensions.bundle import VALID_GRANTS as BACKEND_VALID_GRANTS
from app.services.extensions.bundle import (
    notification_types_error as backend_notification_types_error,
)
from app.services.extensions.bundle import placement_error as backend_placement_error

TEAX_PATH = Path(__file__).resolve().parents[3] / "scripts" / "extension-tools" / "teax.py"


@pytest.fixture(scope="module")
def teax():
    spec = importlib.util.spec_from_file_location("teax_cli", TEAX_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def write_source(tmp_path: Path, manifest: dict) -> Path:
    (tmp_path / "extension.json").write_text(json.dumps(manifest), encoding="utf-8")
    content_dir = tmp_path / "content"
    content_dir.mkdir()
    (content_dir / "pack.json").write_text(json.dumps({"Cards": []}), encoding="utf-8")
    return tmp_path


BASE_MANIFEST = {
    "key": "sample-ext",
    "name": "Sample",
    "version": "1.0.0",
    "capabilities": ["content"],
    "core": {"min": "0.0.1"},
}


class TestTeaxGrantsLint:
    def test_valid_grants_mirror_backend(self, teax):
        # The two deliberately-duplicated constants must never drift.
        assert set(teax.VALID_GRANTS) == set(BACKEND_VALID_GRANTS)

    def test_placement_constants_and_verdicts_mirror_backend(self, teax):
        # teax lints what the backend will accept: if these drift, an extension
        # passes lint and then fails verify on the customer's instance.
        assert set(teax.SECTION_ANCHORS) == set(BACKEND_SECTION_ANCHORS)
        assert teax.DEFAULT_SECTION_PLACEMENT == BACKEND_DEFAULT_PLACEMENT
        for value in (
            "start",
            "end",
            "before:relations",
            "after:lifecycle",
            "before:custom:0",  # positional — deliberately not addressable
            "beside:relations",
            "before:",
            "before:nope",
            "",
            None,
            7,
        ):
            assert (teax.placement_error(value) is None) == (
                backend_placement_error(value) is None
            ), value

    def test_field_type_constants_mirror_backend(self, teax):
        # A contributed field's type must be built-in or ext.{key}.*; teax and
        # bundle.py each hold the built-in list, so a type added to one (the
        # 2.142.0 `percentage`) and not the other would lint clean and fail
        # verify on the customer's instance.
        assert set(teax.BUILTIN_FIELD_TYPES) == set(BACKEND_FIELD_TYPES)

    def test_logo_constants_mirror_backend(self, teax):
        # Same reasoning: teax lints what the backend will accept, so the two
        # copies must agree or an extension passes lint and fails verify.
        assert set(teax.LOGO_EXTENSIONS) == set(BACKEND_LOGO_EXTENSIONS)
        assert teax.MAX_LOGO_BYTES == BACKEND_MAX_LOGO_BYTES

    def test_missing_logo_is_only_a_warning(self, teax, tmp_path):
        """A logo is recommended, never required — an extension that predates
        the field must still lint clean."""
        src = write_source(tmp_path, BASE_MANIFEST)
        _, _, problems, warnings = teax._lint_source(src)
        assert not problems
        assert any("no logo declared" in w for w in warnings)

    def test_declared_logo_that_is_missing_is_a_problem(self, teax, tmp_path):
        src = write_source(tmp_path, {**BASE_MANIFEST, "logo": "logo.png"})
        _, _, problems, _ = teax._lint_source(src)
        assert any("logo file listed but missing" in p for p in problems)

    def test_logo_with_a_non_image_suffix_is_a_problem(self, teax, tmp_path):
        src = write_source(tmp_path, {**BASE_MANIFEST, "logo": "content/pack.json"})
        _, _, problems, _ = teax._lint_source(src)
        assert any("logo must end in one of" in p for p in problems)

    def test_unsafe_logo_path_is_a_problem(self, teax, tmp_path):
        src = write_source(tmp_path, {**BASE_MANIFEST, "logo": "../evil.png"})
        _, _, problems, _ = teax._lint_source(src)
        assert any("unsafe logo path" in p for p in problems)

    def test_oversized_logo_is_a_problem(self, teax, tmp_path):
        src = write_source(tmp_path, {**BASE_MANIFEST, "logo": "logo.png"})
        (src / "logo.png").write_bytes(b"x" * (teax.MAX_LOGO_BYTES + 1))
        _, _, problems, _ = teax._lint_source(src)
        assert any("logo is larger than" in p for p in problems)

    def test_valid_logo_passes(self, teax, tmp_path):
        src = write_source(tmp_path, {**BASE_MANIFEST, "logo": "logo.png"})
        (src / "logo.png").write_bytes(b"\x89PNG\r\n\x1a\n")
        _, _, problems, warnings = teax._lint_source(src)
        assert not problems
        assert not any("logo" in w for w in warnings)

    def test_unknown_grant_is_a_problem(self, teax, tmp_path):
        # core.cards.delete stays the canonical rejected grant: the bridge
        # deliberately exposes no hard delete, so no such grant may exist.
        src = write_source(tmp_path, {**BASE_MANIFEST, "grants": ["core.cards.delete"]})
        _, _, problems, _ = teax._lint_source(src)
        assert any("unknown grant" in p for p in problems)

    def test_known_grants_pass(self, teax, tmp_path):
        src = write_source(
            tmp_path,
            {**BASE_MANIFEST, "grants": ["core.todos.write", "core.events.todo"]},
        )
        _, _, problems, _ = teax._lint_source(src)
        assert problems == []

    def test_core_grant_with_old_sdk_warns(self, teax, tmp_path):
        src = write_source(
            tmp_path,
            {**BASE_MANIFEST, "grants": ["core.todos.write"], "sdk_version": "1.1"},
        )
        _, _, problems, warnings = teax._lint_source(src)
        assert problems == []
        assert any("SDK 1.2" in w for w in warnings)

    def test_users_grant_with_pre_1_3_sdk_warns(self, teax, tmp_path):
        src = write_source(
            tmp_path,
            {**BASE_MANIFEST, "grants": ["core.users.read"], "sdk_version": "1.2"},
        )
        _, _, problems, warnings = teax._lint_source(src)
        assert problems == []
        assert any("SDK 1.3" in w for w in warnings)

    def test_users_grant_with_1_3_sdk_is_clean(self, teax, tmp_path):
        src = write_source(
            tmp_path,
            {**BASE_MANIFEST, "grants": ["core.users.read"], "sdk_version": "1.3"},
        )
        _, _, problems, warnings = teax._lint_source(src)
        assert problems == []
        # The logo advisory fires on any manifest shipping no artwork; this
        # case is pinning that the *grants* draw no complaint.
        assert [w for w in warnings if "logo" not in w] == []

    def test_cards_grant_with_pre_1_5_sdk_warns(self, teax, tmp_path):
        src = write_source(
            tmp_path,
            {**BASE_MANIFEST, "grants": ["core.cards.read"], "sdk_version": "1.4"},
        )
        _, _, problems, warnings = teax._lint_source(src)
        assert problems == []
        assert any("SDK 1.5" in w for w in warnings)

    def test_cards_grants_with_1_5_sdk_are_clean(self, teax, tmp_path):
        src = write_source(
            tmp_path,
            {
                **BASE_MANIFEST,
                "grants": ["core.cards.read", "core.cards.write", "core.events.card"],
                "sdk_version": "1.5",
            },
        )
        _, _, problems, warnings = teax._lint_source(src)
        assert problems == []
        # The logo advisory fires on any manifest shipping no artwork; this
        # case is pinning that the *grants* draw no complaint.
        assert [w for w in warnings if "logo" not in w] == []

    def test_adr_grant_with_pre_1_8_sdk_warns(self, teax, tmp_path):
        src = write_source(
            tmp_path,
            {**BASE_MANIFEST, "grants": ["core.adr.write"], "sdk_version": "1.7"},
        )
        _, _, problems, warnings = teax._lint_source(src)
        assert problems == []
        assert any("SDK 1.8" in w for w in warnings)

    def test_adr_grants_with_1_8_sdk_are_clean(self, teax, tmp_path):
        src = write_source(
            tmp_path,
            {
                **BASE_MANIFEST,
                "grants": ["core.adr.read", "core.adr.write"],
                "sdk_version": "1.8",
            },
        )
        _, _, problems, warnings = teax._lint_source(src)
        assert problems == []
        # The logo advisory fires on any manifest shipping no artwork; this
        # case is pinning that the *grants* draw no complaint.
        assert [w for w in warnings if "logo" not in w] == []

    def test_agent_tools_grant_is_valid_in_both_copies(self, teax):
        assert "core.agent.tools" in BACKEND_VALID_GRANTS
        assert "core.agent.tools" in teax.VALID_GRANTS

    def test_agent_tools_grant_with_pre_1_18_sdk_warns(self, teax, tmp_path):
        src = write_source(
            tmp_path,
            {**BASE_MANIFEST, "grants": ["core.agent.tools"], "sdk_version": "1.17"},
        )
        _, _, problems, warnings = teax._lint_source(src)
        assert problems == []
        assert any("core.agent.tools requires SDK 1.18" in w for w in warnings)

    def test_agent_tools_grant_with_1_18_sdk_is_clean(self, teax, tmp_path):
        src = write_source(
            tmp_path,
            {**BASE_MANIFEST, "grants": ["core.agent.tools"], "sdk_version": "1.18"},
        )
        _, _, problems, warnings = teax._lint_source(src)
        assert problems == []
        assert [w for w in warnings if "logo" not in w] == []

    def test_maintain_lifecycle_grant_is_valid_in_both_copies(self, teax):
        assert "core.cards.maintain_lifecycle" in BACKEND_VALID_GRANTS
        assert "core.cards.maintain_lifecycle" in teax.VALID_GRANTS

    def test_maintain_lifecycle_grant_with_pre_1_22_sdk_warns(self, teax, tmp_path):
        src = write_source(
            tmp_path,
            {
                **BASE_MANIFEST,
                "grants": ["core.cards.write", "core.cards.maintain_lifecycle"],
                "sdk_version": "1.21",
            },
        )
        _, _, problems, warnings = teax._lint_source(src)
        assert problems == []
        assert any("core.cards.maintain_lifecycle requires SDK 1.22" in w for w in warnings)

    def test_maintain_lifecycle_grant_without_write_grant_warns(self, teax, tmp_path):
        src = write_source(
            tmp_path,
            {**BASE_MANIFEST, "grants": ["core.cards.maintain_lifecycle"], "sdk_version": "1.22"},
        )
        _, _, problems, warnings = teax._lint_source(src)
        assert problems == []
        assert [w for w in warnings if "logo" not in w] == [
            "core.cards.maintain_lifecycle is only usable together with core.cards.write"
        ]

    def test_maintain_lifecycle_grant_with_1_22_sdk_is_clean(self, teax, tmp_path):
        src = write_source(
            tmp_path,
            {
                **BASE_MANIFEST,
                "grants": ["core.cards.write", "core.cards.maintain_lifecycle"],
                "sdk_version": "1.22",
            },
        )
        _, _, problems, warnings = teax._lint_source(src)
        assert problems == []
        assert [w for w in warnings if "logo" not in w] == []

    def test_non_list_grants_is_a_problem(self, teax, tmp_path):
        src = write_source(tmp_path, {**BASE_MANIFEST, "grants": "core.todos.write"})
        _, _, problems, _ = teax._lint_source(src)
        assert any("list of strings" in p for p in problems)


# ---------------------------------------------------------------------------
# SDK 1.11 — extension-declared notification types (manifest `notifications`)
# ---------------------------------------------------------------------------

SEND = "core.notifications.send"


def _type(name: str = "notice", key: str = "sample-ext", **extra) -> dict:
    return {"key": f"ext.{key}.{name}", "label": "Sample notices", **extra}


NOTIFICATION_BLOCKS = [
    ({"types": [_type()]}, [SEND]),
    ({"types": [_type(translations={"de": "Hinweise"}, in_app_default=True)]}, [SEND]),
    ({"types": [_type()]}, []),  # grant missing
    ({"types": [_type(key="other")]}, [SEND]),  # foreign namespace
    ({"types": [_type(name="Bad-Name")]}, [SEND]),  # name pattern
    ({"types": [_type(name=f"t{i}") for i in range(6)]}, [SEND]),  # over the cap
    ({"types": [_type(), _type()]}, [SEND]),  # duplicate key
    ({"types": [{"key": "ext.sample-ext.x", "label": "x" * 81}]}, [SEND]),  # label too long
    ({"types": [{"key": "ext.sample-ext." + "a" * 40, "label": "x"}]}, [SEND]),  # key too long
    ({"types": [_type(translations="de")]}, [SEND]),  # translations not a map
    ({"types": [_type(translations={"de": ""})]}, [SEND]),  # empty translation
    ({"types": [_type(in_app_default="yes")]}, [SEND]),  # flag not a bool
    ({"types": []}, [SEND]),
    ({"types": "ext.sample-ext.x"}, [SEND]),
    (["ext.sample-ext.x"], [SEND]),
    ({"types": [_type(), {"key": "ext.sample-ext.y"}]}, [SEND]),  # missing label
]


class TestTeaxNotificationTypesLint:
    def test_notification_type_constants_mirror_backend(self, teax):
        assert teax.MAX_NOTIFICATION_TYPES_PER_EXTENSION == BACKEND_MAX_TYPES
        assert teax.MAX_NOTIFICATION_TYPE_LABEL_LENGTH == BACKEND_MAX_TYPE_LABEL
        assert teax.MAX_NOTIFICATION_TYPE_KEY_LENGTH == BACKEND_MAX_TYPE_KEY
        assert teax.NOTIFICATION_TYPE_GRANT == BACKEND_TYPE_GRANT

    @pytest.mark.parametrize("block,grants", NOTIFICATION_BLOCKS)
    def test_notification_types_verdicts_mirror_backend(self, teax, block, grants):
        ours = backend_notification_types_error(block, "sample-ext", grants)
        theirs = teax.notification_types_error(block, "sample-ext", grants)
        assert (ours is None) == (theirs is None), (block, ours, theirs)
        assert ours == theirs

    def test_only_the_first_two_blocks_are_valid(self):
        verdicts = [
            backend_notification_types_error(block, "sample-ext", grants)
            for block, grants in NOTIFICATION_BLOCKS
        ]
        assert verdicts[0] is None and verdicts[1] is None
        assert all(v is not None for v in verdicts[2:])

    def test_lint_reports_a_bad_block(self, teax, tmp_path):
        src = write_source(
            tmp_path,
            {**BASE_MANIFEST, "grants": [SEND], "notifications": {"types": [_type(key="other")]}},
        )
        _, _, problems, _ = teax._lint_source(src)
        assert any("notifications.types[0]" in p for p in problems)

    def test_lint_warns_when_the_sdk_is_older_than_1_11(self, teax, tmp_path):
        base = {**BASE_MANIFEST, "grants": [SEND], "notifications": {"types": [_type()]}}
        _, _, problems, warnings = teax._lint_source(
            write_source(tmp_path, {**base, "sdk_version": "1.10"})
        )
        assert not [p for p in problems if "notifications" in p]
        assert any("notifications.types requires SDK 1.11+" in w for w in warnings)

    def test_lint_is_clean_on_sdk_1_11(self, teax, tmp_path):
        base = {**BASE_MANIFEST, "grants": [SEND], "notifications": {"types": [_type()]}}
        _, _, problems, warnings = teax._lint_source(
            write_source(tmp_path, {**base, "sdk_version": "1.11"})
        )
        assert not [p for p in problems if "notifications" in p]
        assert not any("notifications.types" in w for w in warnings)


def write_backend_module(src: Path, rel: str, code: str) -> Path:
    path = src / "backend" / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(code, encoding="utf-8")
    return path


class TestTeaxLocalExtensions:
    def test_local_key_prefix_mirrors_backend(self, teax):
        assert teax.LOCAL_KEY_PREFIX == BACKEND_LOCAL_KEY_PREFIX == "local-"

    def test_sdk_module_is_the_real_sdk(self, teax):
        import app.services.extensions.sdk as sdk

        assert teax.SDK_MODULE == sdk.__name__

    def test_local_key_gets_a_note_not_a_problem(self, teax, tmp_path):
        src = write_source(tmp_path, {**BASE_MANIFEST, "key": "local-sample"})
        manifest, _, problems, warnings = teax._lint_source(src)
        assert problems == []
        assert not any("EXTENSION_LOCAL_PUBLIC_KEYS" in w for w in warnings)
        notes = teax._lint_notes(manifest)
        assert len(notes) == 1
        assert "EXTENSION_LOCAL_PUBLIC_KEYS" in notes[0]

    def test_vendor_key_gets_no_note(self, teax, tmp_path):
        assert teax._lint_notes({"key": "sample-ext"}) == []
        assert teax._lint_notes({"key": "sample-local-ext"}) == []
        assert teax._lint_notes({}) == []

    def test_lint_command_prints_the_note(self, teax, tmp_path, capsys):
        src = write_source(tmp_path, {**BASE_MANIFEST, "key": "local-sample"})
        assert teax.main(["lint", str(src)]) == 0
        assert "lint: note:" in capsys.readouterr().out

    def test_keygen_explains_the_local_route_first(self, teax, capsys):
        assert teax.main(["keygen"]) == 0
        out = capsys.readouterr().out
        assert "EXTENSION_LOCAL_PUBLIC_KEYS" in out
        assert "'local-'" in out
        assert out.index("EXTENSION_LOCAL_PUBLIC_KEYS") < out.index("DEFAULT_VENDOR_PUBLIC_KEYS")
        assert "TEAX_PUBLIC_KEY=" in out and "TEAX_PRIVATE_KEY=" in out

    @pytest.mark.parametrize(
        ("key", "key_id_arg", "expected"),
        [
            ("local-sample", [], None),
            ("sample-ext", [], "vendor-1"),
            ("local-sample", ["--key-id", "mine"], "mine"),
            ("sample-ext", ["--key-id", "vendor-2"], "vendor-2"),
        ],
    )
    def test_pack_stamps_a_key_id_only_for_vendor_bundles(
        self, teax, tmp_path, key, key_id_arg, expected
    ):
        (tmp_path / "src").mkdir()
        src = write_source(tmp_path / "src", {**BASE_MANIFEST, "key": key})
        raw = Ed25519PrivateKey.generate().private_bytes(
            encoding=serialization.Encoding.Raw,
            format=serialization.PrivateFormat.Raw,
            encryption_algorithm=serialization.NoEncryption(),
        )
        out = tmp_path / "out.teax"
        args = ["pack", str(src), "--key", base64.b64encode(raw).decode(), "--out", str(out)]
        assert teax.main(args + key_id_arg) == 0
        manifest = json.loads(zipfile.ZipFile(out).read("manifest.json"))
        assert manifest.get("key_id") == expected


class TestTeaxSdkImportLint:
    """Extension backend code may import core only through the SDK."""

    @pytest.mark.parametrize(
        "code",
        [
            "from app.services.extensions.sdk import ExtensionContext\n",
            "from app.services.extensions.sdk.sub import thing\n",
            "import app.services.extensions.sdk\n",
            "import app.services.extensions.sdk as sdk\n",
            "from app.services.extensions import sdk\n",
            "from . import helpers\nfrom .models import Thing\n",
            "import fastapi\nfrom sqlalchemy import select\nimport application\n",
            "from apps.x import y\n",
        ],
        ids=[
            "from-sdk-import",
            "from-sdk-submodule",
            "import-sdk",
            "import-sdk-as",
            "from-extensions-import-sdk",
            "relative-imports",
            "third-party-and-lookalike",
            "apps-lookalike",
        ],
    )
    def test_allowed_imports_are_clean(self, teax, tmp_path, code):
        write_backend_module(tmp_path, "pkg/__init__.py", code)
        assert teax.sdk_import_problems(tmp_path) == []

    @pytest.mark.parametrize(
        ("code", "module"),
        [
            ("from app.models import Card\n", "app.models"),
            ("import app.models.card\n", "app.models.card"),
            ("import app\n", "app"),
            ("from app import models\n", "app"),
            ("from app.services.extensions import bundle\n", "app.services.extensions"),
            ("from app.services.extensions import sdk, bundle\n", "app.services.extensions"),
            ("from app.services.extensions.sdkx import y\n", "app.services.extensions.sdkx"),
            ("import app.services.extensions.sdkx\n", "app.services.extensions.sdkx"),
            ("def f():\n    from app.core import permissions\n", "app.core"),
        ],
        ids=[
            "from-app-models",
            "import-app-models-card",
            "import-app",
            "from-app-import-models",
            "from-extensions-import-bundle",
            "from-extensions-import-sdk-and-bundle",
            "from-sdkx-lookalike",
            "import-sdkx-lookalike",
            "nested-import-in-function",
        ],
    )
    def test_core_internals_are_a_problem(self, teax, tmp_path, code, module):
        write_backend_module(tmp_path, "pkg/mod.py", code)
        problems = teax.sdk_import_problems(tmp_path)
        assert len(problems) == 1
        assert problems[0].startswith("backend/pkg/mod.py:")
        assert repr(module) in problems[0]
        assert "app.services.extensions.sdk" in problems[0]

    def test_problem_names_the_line(self, teax, tmp_path):
        write_backend_module(tmp_path, "pkg/mod.py", "import os\n\nfrom app.models import X\n")
        assert teax.sdk_import_problems(tmp_path)[0].startswith("backend/pkg/mod.py:3:")

    def test_every_offending_import_is_reported(self, teax, tmp_path):
        write_backend_module(tmp_path, "a.py", "import app.models\nimport app.core\n")
        write_backend_module(tmp_path, "b.py", "from app.database import get_db\n")
        assert len(teax.sdk_import_problems(tmp_path)) == 3

    @pytest.mark.parametrize(
        "rel",
        [
            "build/lib/pkg/mod.py",
            "dist/pkg/mod.py",
            "tests/test_mod.py",
            "test/helpers.py",
            "pkg/tests/fixtures.py",
            "pkg/test_mod.py",
            "conftest.py",
            "pkg.egg-info/mod.py",
            ".venv/lib/mod.py",
            "__pycache__/mod.py",
            "node_modules/x/mod.py",
        ],
        ids=[
            "build-dir",
            "dist-dir",
            "tests-dir",
            "test-dir",
            "nested-tests-dir",
            "test-module",
            "conftest",
            "egg-info",
            "venv",
            "pycache",
            "node-modules",
        ],
    )
    def test_build_output_and_tests_are_not_scanned(self, teax, tmp_path, rel):
        write_backend_module(tmp_path, rel, "from app.models import Card\n")
        assert teax.sdk_import_problems(tmp_path) == []

    def test_unparseable_file_is_a_problem(self, teax, tmp_path):
        write_backend_module(tmp_path, "pkg/broken.py", "def (:\n")
        problems = teax.sdk_import_problems(tmp_path)
        assert len(problems) == 1 and "cannot be parsed" in problems[0]

    def test_no_backend_dir_is_clean(self, teax, tmp_path):
        assert teax.sdk_import_problems(tmp_path) == []

    def test_lint_source_reports_it(self, teax, tmp_path):
        src = write_source(tmp_path, BASE_MANIFEST)
        write_backend_module(src, "pkg/mod.py", "from app.models import Card\n")
        _, _, problems, _ = teax._lint_source(src)
        assert any("app.models" in p for p in problems)


class TestTeaxCollectFiles:
    def test_build_debris_is_not_packed(self, teax, tmp_path):
        src = write_source(tmp_path, BASE_MANIFEST)
        for rel in (
            "backend/pkg/__init__.py",
            "backend/pyproject.toml",
            "backend/build/lib/pkg/__init__.py",
            "backend/pkg.egg-info/PKG-INFO",
            "backend/pkg/__pycache__/x.cpython-312.pyc",
            "frontend/dist/entry.js",
            "frontend/build/entry.js",
        ):
            path = src / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("x", encoding="utf-8")
        assert sorted(teax._collect_files(src)) == [
            "backend/pkg/__init__.py",
            "backend/pyproject.toml",
            "content/pack.json",
            "frontend/build/entry.js",
            "frontend/dist/entry.js",
        ]


# ---------------------------------------------------------------------------
# Publisher and community keys
# ---------------------------------------------------------------------------


COMMUNITY_SOURCE = {
    "key": "community-alice--iso",
    "name": "ISO controls",
    "version": "1.0.0",
    "capabilities": ["content"],
    "core": {"min": "0.0.1"},
    "content": ["content/pack.json"],
}


class TestTeaxCommunityMirror:
    def test_constants_mirror_backend(self, teax):
        from app.services.extensions import bundle as backend
        from app.services.extensions.content_pack import CONTENT_ALLOWED_SHEETS

        assert teax.COMMUNITY_KEY_PREFIX == backend.COMMUNITY_KEY_PREFIX == "community-"
        assert teax.PUBLISHER_SEPARATOR == backend.PUBLISHER_SEPARATOR == "--"
        assert teax.PUBLISHER_PATTERN.pattern == backend.PUBLISHER_PATTERN.pattern
        assert teax.EXTENSION_NAME_PATTERN.pattern == backend.EXTENSION_NAME_PATTERN.pattern
        assert teax.COMMUNITY_CAPABILITIES == set(backend.COMMUNITY_CAPABILITIES)
        assert teax.COMMUNITY_MANIFEST_KEYS == set(backend.COMMUNITY_MANIFEST_KEYS)
        assert teax.COMMUNITY_EXTRA_MEMBERS == set(backend.COMMUNITY_EXTRA_MEMBERS)
        assert teax.COMMUNITY_CONTENT_PATH.pattern == backend.COMMUNITY_CONTENT_PATH.pattern
        assert teax.COMMUNITY_CONTENT_SHEETS == set(backend.COMMUNITY_CONTENT_SHEETS)
        assert teax.COMMUNITY_MAX_ROWS == backend.COMMUNITY_MAX_ROWS == 5000
        assert teax.COMMUNITY_MAX_UNPACKED_BYTES == backend.COMMUNITY_MAX_UNPACKED_BYTES
        # The community repository accepts 5 MiB of source: core is never lower.
        assert backend.COMMUNITY_MAX_UNPACKED_BYTES >= 5 * 1024 * 1024
        assert teax.COMMUNITY_REFUSED_VALUES == backend.COMMUNITY_REFUSED_VALUES
        assert teax.COMMUNITY_FIELD_KEY.pattern == backend.COMMUNITY_FIELD_KEY.pattern
        assert teax.HIDDEN_CHARACTERS == backend.HIDDEN_CHARACTERS
        for name in (
            "COMMUNITY_MAX_LABEL",
            "COMMUNITY_MAX_HELP",
            "COMMUNITY_MAX_NAME",
            "COMMUNITY_MAX_DESCRIPTION",
            "COMMUNITY_MAX_FIELDS",
            "COMMUNITY_MAX_OPTIONS",
            "COMMUNITY_MAX_SUBTYPES",
            "COMMUNITY_MAX_TRANSLATIONS",
        ):
            assert getattr(teax, name) == getattr(backend, name), name
        assert teax.COMMUNITY_CONTENT_SHEETS == set(CONTENT_ALLOWED_SHEETS) - {
            "Calculations",
            "Surveys",
        }

    def test_community_key_id_matches_the_signing_constant(self, teax):
        import inspect

        from tests.teax_helpers import trust_community_key

        default = inspect.signature(trust_community_key).parameters["key_id"].default
        assert teax.COMMUNITY_KEY_ID == default == "community-1"

    @pytest.mark.parametrize(
        ("key", "expected"),
        [
            ("community-alice--iso", ("alice", "iso")),
            ("community-a-b--c", ("a-b", "c")),
            ("community-alice-iso", None),
            ("community--iso", None),
            ("community-alice--a--b", None),
            ("community-Alice--iso", None),
            ("local-alice--iso", None),
            (7, None),
        ],
    )
    def test_split_scoped_key_mirrors_backend(self, teax, key, expected):
        from app.services.extensions.bundle import split_scoped_key

        assert teax.split_scoped_key(key, "community-") == expected
        assert split_scoped_key(key, "community-") == expected


def write_community(tmp_path: Path, manifest: dict, sheets: dict, extra: dict | None = None):
    (tmp_path / "extension.json").write_text(json.dumps(manifest), encoding="utf-8")
    (tmp_path / "content").mkdir()
    (tmp_path / "content" / "pack.json").write_text(json.dumps(sheets), encoding="utf-8")
    for rel, data in (extra or {}).items():
        path = tmp_path / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return tmp_path


COMMUNITY_CASES = [
    pytest.param({}, {"Cards": [{"type": "Application", "name": "A"}]}, {}, id="clean"),
    pytest.param({"grants": ["core.cards.read"]}, {"Cards": []}, {}, id="grants"),
    pytest.param({"capabilities": ["content", "backend"]}, {"Cards": []}, {}, id="backend"),
    pytest.param({"capabilities": []}, {"Cards": []}, {}, id="no-capability"),
    pytest.param({}, {"Calculations": []}, {}, id="calculations"),
    pytest.param({}, {"Surveys": []}, {}, id="surveys"),
    pytest.param({}, {"Cards": []}, {"docs/x.md": b"x"}, id="stray-member"),
    pytest.param({}, {"Cards": []}, {"README.md": b"r", "LICENSE": b"l"}, id="extras-ok"),
    pytest.param(
        {},
        {
            "Cards": [{"type": "Application", "name": "A"}],
            "Relations": [
                {
                    "type": "r",
                    "source_type": "Application",
                    "source_ref": "A",
                    "target_type": "Application",
                    "target_ref": "B",
                }
            ],
        },
        {},
        id="relation-to-foreign-card",
    ),
    pytest.param(
        {},
        {"CardTags": [{"card_type": "Application", "card_ref": "A", "group_name": "G"}]},
        {},
        id="card-tag-to-foreign-card",
    ),
    pytest.param(
        {
            "capabilities": ["metamodel"],
            "metamodel": {
                "field_sections": [
                    {
                        "card_type": "Application",
                        "section": "S",
                        "fields": [{"key": "a", "label": "A", "type": "ext.x.y"}],
                    }
                ]
            },
        },
        {"Cards": []},
        {},
        id="custom-field-type",
    ),
    pytest.param(
        {},
        {
            "Cards": [
                {"type": "Application", "name": "Root"},
                {"type": "Application", "name": "Mid", "parent_path": "Root"},
                {"type": "Application", "name": "Leaf", "parent_path": "Root / Mid"},
            ]
        },
        {},
        id="nested-parents-shipped",
    ),
    pytest.param(
        {},
        {"Cards": [{"type": "Application", "name": "Child", "parent_path": "Theirs"}]},
        {},
        id="parent-not-shipped",
    ),
    pytest.param(
        {},
        {
            "Cards": [
                {"type": "ITComponent", "name": "Root"},
                {"type": "Application", "name": "Leaf", "parent_path": "Root"},
                {"type": "Application", "name": "Deep", "parent_path": "Root / Gone"},
            ]
        },
        {},
        id="parent-of-another-type-or-missing",
    ),
    # Wrong-shaped content: a hostile pack may put any JSON value anywhere,
    # and both copies must report it rather than raise.
    pytest.param({}, {"Cards": {"type": "Application"}}, {}, id="sheet-is-an-object"),
    pytest.param({}, {"Cards": ["Application"], "Tags": [7]}, {}, id="rows-are-not-objects"),
    pytest.param(
        {},
        {"Cards": [{"type": ["Application"], "name": {"a": 1}, "parent_path": [1]}]},
        {},
        id="card-type-is-a-list",
    ),
    pytest.param(
        {},
        {
            "TagGroups": [{"name": ["G"]}, {"name": {"a": 1}}],
            "Tags": [{"group_name": ["G"]}],
            "CardTags": [{"card_type": [], "card_ref": {}, "group_name": {"a": 1}}],
        },
        {},
        id="tag-group-names-are-not-strings",
    ),
    pytest.param(
        {},
        {"Relations": [{"source_type": [1], "source_ref": {}, "target_type": None}]},
        {},
        id="relation-ends-are-not-strings",
    ),
    pytest.param(
        {
            "capabilities": ["metamodel"],
            "metamodel": {
                "field_sections": [
                    {"card_type": "Application", "section": "S", "fields": {"a": 1}},
                    {"card_type": "Application", "section": "T", "fields": [{"type": ["x"]}]},
                ]
            },
        },
        {"Cards": []},
        {},
        id="field-type-is-a-list",
    ),
    pytest.param(
        {"capabilities": ["metamodel"], "metamodel": {"field_sections": {"a": 1}}},
        {"Cards": []},
        {},
        id="field-sections-is-an-object",
    ),
    pytest.param({"capabilities": [["content"]]}, {"Cards": []}, {}, id="capability-is-a-list"),
    pytest.param({"content": {"a": 1}}, {"Cards": []}, {}, id="content-is-an-object"),
    # Columns with workspace-wide effect (B): refused, readable; the two flags
    # that are clamped only (is_active, is_enabled) are not.
    pytest.param(
        {},
        {
            "CardTypes": [{"key": "T", "label": "T", "built_in": True, "role_permissions": {}}],
            "RelationTypes": [{"key": "r", "source_mandatory": True, "target_mandatory": 1}],
            "TagGroups": [{"name": "G", "mandatory": True}],
            "StakeholderRoles": [{"card_type_key": "T", "key": "o", "required": True}],
            "Cards": [{"type": "T", "name": "A", "approval_status": "APPROVED"}],
            "CardTypeCategories": [{"key": "c", "built_in": True}],
            "ComplianceRegs": [{"key": "k", "is_enabled": True, "built_in": True}],
            "ResourceTypes": [{"key": "k", "built_in": True}],
            "Principles": [{"title": "P", "is_active": True}],
        },
        {},
        id="workspace-wide-columns",
    ),
    pytest.param(
        {},
        {"Cards": [{"type": "Application", "name": f"c{i}"} for i in range(5001)]},
        {},
        id="too-many-rows",
    ),
    # Field contributions (C).
    pytest.param(
        {
            "capabilities": ["metamodel"],
            "metamodel": {
                "field_sections": [
                    {
                        "card_type": "Application",
                        "section": "Visit https://evil.example",
                        "placement": "start",
                        "columns": 9,
                        "translations": {"xx-not-a-locale!": "x", "de": "www.evil.example"},
                        "fields": [
                            {
                                "key": "x",
                                "label": "Pay here",
                                "type": "single_select",
                                "required": True,
                                "weight": 100,
                                "help": "https://evil.example",
                                "options": [{"key": "a b", "label": "\u202eA", "color": "red"}],
                                "config": {"a": [1]},
                                "column": 7,
                            },
                            {"key": "comm_ok", "label": "L" * 81, "type": "text", "weight": 0},
                        ],
                    }
                ],
                "subtypes": [
                    {"card_type": "Application", "subtypes": [{"key": "s", "label": "a\u200bb"}]}
                ],
            },
        },
        {"Cards": []},
        {},
        id="field-contribution-limits",
    ),
    # Manifest text (I).
    pytest.param(
        {
            "version": "1.0.0\n2026-12-14 CRITICAL",
            "name": "Turbo EA \u202eetadpU" + "A" * 200,
            "description": "d" * 2001,
            "vendor": "line\nbreak",
            "homepage": "http://example.com",
            "entitlement_key": "community-alice--other",
            "key_id": "vendor-1",
            "sdk_version": "x",
            "core": {"min": "0.0.1", "other": 1},
        },
        {"Cards": []},
        {},
        id="manifest-text",
    ),
]


class TestTeaxCommunityLint:
    @pytest.mark.parametrize(("overrides", "sheets", "extra"), COMMUNITY_CASES)
    def test_problems_match_the_backend(self, teax, tmp_path, overrides, sheets, extra):
        from app.services.extensions.bundle import community_problems as backend_problems

        manifest = {**COMMUNITY_SOURCE, **overrides}
        src = write_community(tmp_path, manifest, sheets, extra)
        files = teax._collect_files(src)
        expected = backend_problems(
            manifest,
            list(files) + ["manifest.json", "manifest.sig"],
            lambda r: files[r].read_bytes(),
        )
        assert teax.community_problems(src, manifest) == expected
        # ``lint`` reports exactly those, on top of the general checks.
        _, _, problems, _ = teax._lint_source(src)
        for p in expected:
            assert p in problems

    def test_a_clean_pack_lints_clean_without_a_logo_warning(self, teax, tmp_path):
        src = write_community(
            tmp_path, COMMUNITY_SOURCE, {"Cards": [{"type": "Application", "name": "A"}]}
        )
        _, _, problems, warnings = teax._lint_source(src)
        assert problems == []
        assert not any("logo" in w for w in warnings)
        (note,) = teax._lint_notes(COMMUNITY_SOURCE)
        assert "community-1" in note and "append-only" in note

    def test_a_card_under_a_parent_the_pack_does_not_ship_is_a_problem(self, teax, tmp_path):
        sheets = {"Cards": [{"type": "Application", "name": "Child", "parent_path": "Theirs"}]}
        src = write_community(tmp_path, COMMUNITY_SOURCE, sheets)
        _, _, problems, _ = teax._lint_source(src)
        assert (
            "Cards row 1: the parent card 'Theirs' (Application) is not a card this pack ships"
            in problems
        )

    def test_a_badly_scoped_community_key_is_a_problem(self, teax, tmp_path):
        manifest = {**COMMUNITY_SOURCE, "key": "community-iso"}
        src = write_community(tmp_path, manifest, {"Cards": []})
        _, _, problems, _ = teax._lint_source(src)
        assert any("community-<publisher>--<name>" in p for p in problems)

    def test_pack_stamps_the_community_key_id(self, teax, tmp_path):
        (tmp_path / "src").mkdir()
        src = write_community(tmp_path / "src", COMMUNITY_SOURCE, {"Cards": []})
        raw = Ed25519PrivateKey.generate().private_bytes(
            encoding=serialization.Encoding.Raw,
            format=serialization.PrivateFormat.Raw,
            encryption_algorithm=serialization.NoEncryption(),
        )
        out = tmp_path / "out.teax"
        args = ["pack", str(src), "--key", base64.b64encode(raw).decode(), "--out", str(out)]
        assert teax.main(args) == 0
        manifest = json.loads(zipfile.ZipFile(out).read("manifest.json"))
        assert manifest["key_id"] == "community-1"
        from app.services.extensions.bundle import COMMUNITY_MANIFEST_KEYS

        assert set(manifest) <= set(COMMUNITY_MANIFEST_KEYS)


FULL_SOURCE = {
    "name": "Full",
    "version": "1.0.0",
    "capabilities": ["content", "frontend", "metamodel"],
    "core": {"min": "0.0.1"},
    "sdk_version": "1.23",
    "grants": sorted(BACKEND_VALID_GRANTS),
    "frontend": {"entry": "frontend/entry.js"},
    "metamodel": {
        "field_sections": [
            {
                "card_type": "Application",
                "section": "Extra",
                "fields": [{"key": "score", "label": "Score", "type": "number"}],
            }
        ]
    },
}


class TestTeaxPublisherIsLocal:
    """§1a: ``local-<publisher>--<name>`` lints exactly like ``local-<name>``."""

    def lint(self, teax, tmp_path, key):
        src = tmp_path / key
        src.mkdir()
        write_source(src, {**FULL_SOURCE, "key": key})
        (src / "content" / "pack.json").write_text(
            json.dumps({"Calculations": [], "Cards": []}), encoding="utf-8"
        )
        (src / "frontend").mkdir()
        (src / "frontend" / "entry.js").write_text("export default {};", encoding="utf-8")
        (src / "notes").mkdir()
        (src / "notes" / "anything.md").write_text("x", encoding="utf-8")
        _, _, problems, warnings = teax._lint_source(src)
        # The one difference: a warning that the scoped shape is reserved for
        # its named publisher (F) — a warning, never a problem.
        reserved = [w for w in warnings if "reserved for a named publisher" in w]
        assert len(reserved) == (1 if "--" in key else 0)
        warnings = [w for w in warnings if w not in reserved]
        return problems, warnings, teax._lint_notes({"key": key})

    def test_same_verdict_as_a_plain_local_key(self, teax, tmp_path):
        local = self.lint(teax, tmp_path, "local-full")
        published = self.lint(teax, tmp_path, "local-alice--full")

        def neutral(verdict):
            return [[s.replace(key, "K") for s in part] for part, key in verdict]

        assert neutral((p, "local-full") for p in local) == neutral(
            (p, "local-alice--full") for p in published
        )
        assert local[0] == []
