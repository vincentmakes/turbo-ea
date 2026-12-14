"""The self-built extension sample (``examples/extensions/local-hello``) stays valid.

The sample is what a self-builder copies, so a core change that breaks it
breaks them. This test does what its README tells a person to do — lint it,
build the backend wheel, pack and sign it with a throwaway key — and then
checks that core accepts the result as a ``local`` bundle once the public key
is in ``EXTENSION_LOCAL_PUBLIC_KEYS``, refuses it otherwise, and loads its
backend code through the boot loader.

No network: the wheel is built with ``pip wheel --no-index
--no-build-isolation`` against the setuptools the backend's dev extras
install, into a copy of the sample under ``tmp_path`` so the repository
checkout is never written to.
"""

from __future__ import annotations

import base64
import importlib.util
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from app.services.extensions.bundle import BundleError, read_bundle
from app.services.extensions.installer import extract_bundle_to_dir
from app.services.extensions.loader import load_extensions
from app.services.extensions.registry import extension_registry
from app.services.extensions.sdk import SDK_VERSION, sdk_compatible
from tests.teax_helpers import trust_local_key

REPO_ROOT = Path(__file__).resolve().parents[3]
SAMPLE = REPO_ROOT / "examples" / "extensions" / "local-hello"
TEAX_PATH = REPO_ROOT / "scripts" / "extension-tools" / "teax.py"
UI_HOST = REPO_ROOT / "frontend" / "src" / "lib" / "extensionHost.tsx"
PACKAGE = "turbo_ext_local_hello"


@pytest.fixture(scope="module")
def teax():
    spec = importlib.util.spec_from_file_location("teax_cli_sample", TEAX_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def built(tmp_path_factory, teax):
    """A copy of the sample with its wheel built, and a bundle packed from it."""
    root = tmp_path_factory.mktemp("local-hello")
    src = root / "src"
    shutil.copytree(SAMPLE, src)
    result = subprocess.run(
        [
            sys.executable,
            "-m",
            "pip",
            "wheel",
            "--no-deps",
            "--no-index",
            "--no-build-isolation",
            "--quiet",
            "--wheel-dir",
            str(src / "wheels"),
            str(src / "backend"),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stderr

    private = Ed25519PrivateKey.generate()
    private_b64 = base64.b64encode(
        private.private_bytes(
            encoding=serialization.Encoding.Raw,
            format=serialization.PrivateFormat.Raw,
            encryption_algorithm=serialization.NoEncryption(),
        )
    ).decode()
    public_b64 = base64.b64encode(
        private.public_key().public_bytes(
            encoding=serialization.Encoding.Raw, format=serialization.PublicFormat.Raw
        )
    ).decode()
    bundle_path = root / "local-hello.teax"
    assert teax.main(["pack", str(src), "--key", private_b64, "--out", str(bundle_path)]) == 0
    return SimpleNamespace(src=src, bundle=bundle_path, public=public_b64)


@pytest.fixture
def clean_import():
    """Forget the sample package after a test imports it through the loader."""
    before = list(sys.path)
    yield
    sys.path[:] = before
    for name in [m for m in sys.modules if m == PACKAGE or m.startswith(PACKAGE + ".")]:
        del sys.modules[name]
    extension_registry.clear()


def test_sample_lints_clean_before_and_after_the_wheel_is_built(teax, built):
    manifest, files, problems, _ = teax._lint_source(built.src)
    assert problems == []
    assert manifest["key"].startswith(teax.LOCAL_KEY_PREFIX)
    # The SDK-import check read the real backend source, and found it clean.
    assert (SAMPLE / "backend" / PACKAGE / "__init__.py").is_file()
    assert teax.sdk_import_problems(SAMPLE) == []
    # The wheel build's in-tree debris is not packed.
    assert not any(".egg-info" in f or f.startswith("backend/build/") for f in files)
    assert f"wheels/{PACKAGE}-1.0.0-py3-none-any.whl" in files


def test_core_accepts_the_packed_sample_as_a_local_bundle(built, monkeypatch):
    trust_local_key(monkeypatch, built.public)
    bundle = read_bundle(built.bundle)
    assert bundle.origin == "local"
    assert bundle.key == "local-hello"
    assert bundle.capabilities == ["backend", "frontend", "metamodel"]
    assert "key_id" not in bundle.manifest
    assert bundle.manifest["frontend"]["entry"] in bundle.manifest["files"]
    assert bundle.logo == "logo.svg"


def test_core_refuses_the_sample_without_its_public_key(built, monkeypatch):
    trust_local_key(monkeypatch)
    with pytest.raises(BundleError, match="EXTENSION_LOCAL_PUBLIC_KEYS"):
        read_bundle(built.bundle)


def test_the_boot_loader_loads_the_sample_backend(built, monkeypatch, tmp_path, clean_import):
    trust_local_key(monkeypatch, built.public)
    extensions_dir = tmp_path / "extensions"
    extract_bundle_to_dir(read_bundle(built.bundle), extensions_dir / "local-hello")

    report = load_extensions(extensions_dir)
    assert [f.error for f in report.failed] == []
    [loaded] = report.loaded
    instance = loaded.instance
    assert instance is not None and instance.key == "local-hello"
    assert sdk_compatible(instance.sdk_version)
    assert instance.get_permissions() == {"ext.local-hello.view": "View the Hello sample page"}
    assert instance.get_migrations() == [] and instance.get_jobs() == []

    [route] = instance.get_router().routes
    assert route.path == "/hello" and route.methods == {"GET"}
    answer = __import__("asyncio").run(route.endpoint(user=SimpleNamespace(display_name="Ada")))
    assert answer == {"message": "Hello, Ada!"}


def test_manifest_and_code_agree(teax):
    manifest = json.loads((SAMPLE / "extension.json").read_text(encoding="utf-8"))
    code = (SAMPLE / "backend" / PACKAGE / "__init__.py").read_text(encoding="utf-8")
    assert manifest["backend"]["entrypoint"] == f"{PACKAGE}:extension"
    assert f'sdk_version = "{manifest["sdk_version"]}"' in code
    assert sdk_compatible(manifest["sdk_version"])
    assert manifest["sdk_version"].split(".")[0] == SDK_VERSION.split(".")[0]
    for perm in manifest["permissions"]:
        assert perm.startswith("ext.local-hello.")
        assert perm in code or 'f"ext.{KEY}.view"' in code


def test_ui_entry_registers_under_its_key_with_the_host_sdk_major():
    entry = (SAMPLE / "frontend" / "entry.js").read_text(encoding="utf-8")
    assert 'window.TurboEA.register("local-hello", {' in entry
    assert 'key: "local-hello"' in entry
    assert 'path: "/ext/local-hello/hello"' in entry
    host = re.search(r'UI_SDK_VERSION = "(\d+)\.\d+"', UI_HOST.read_text(encoding="utf-8"))
    declared = re.search(r'sdkVersion: "(\d+)\.\d+"', entry)
    assert host and declared and declared.group(1) == host.group(1)
