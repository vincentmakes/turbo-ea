"""Publisher and community bundles: the key ⇔ signer rule and the data-only limits.

No database: bundles are verified from disk, installed directories are loaded
by the boot loader, and the registry is driven directly.
"""

from __future__ import annotations

import json

import pytest

from app.services.extensions.bundle import (
    COMMUNITY_CONTENT_SHEETS,
    COMMUNITY_KEY_PREFIX,
    VALID_GRANTS,
    BundleError,
    check_community_limits,
    check_origin,
    community_problems,
    is_community_key,
    key_origin,
    read_bundle,
    split_scoped_key,
)
from app.services.extensions.content_pack import CONTENT_ALLOWED_SHEETS
from app.services.extensions.installer import extract_bundle_to_dir
from app.services.extensions.loader import load_extensions
from app.services.extensions.registry import ExtensionInfo, ExtensionRegistry
from tests.teax_helpers import (
    build_manifest,
    build_teax,
    build_wheel,
    make_keypair,
    trust_community_key,
    trust_publisher_key,
    trust_test_key,
)

CORE_VERSION = "9.0.0"
COMMUNITY_KEY = "community-alice--iso-controls"

CARDS = [
    {"type": "Application", "name": "Vault"},
    {"type": "Application", "name": "Child", "parent_path": "Vault"},
    {"type": "ITComponent", "name": "Postgres"},
]
GOOD_CONTENT = {
    "TagGroups": [{"name": "ISO"}],
    "Tags": [{"group_name": "ISO", "name": "A.5"}],
    "Cards": CARDS,
    "Relations": [
        {
            "type": "relAppToITC",
            "source_type": "Application",
            "source_ref": "Vault / Child",
            "target_type": "ITComponent",
            "target_ref": "Postgres",
        }
    ],
    "CardTags": [
        {"card_type": "Application", "card_ref": "Vault", "group_name": "ISO", "tag_name": "A.5"}
    ],
}


def content_bytes(payload: dict | None = None) -> bytes:
    return json.dumps(GOOD_CONTENT if payload is None else payload).encode()


@pytest.fixture
def signers(monkeypatch):
    """A vendor key, a community key, an unnamed operator key and two publishers."""
    keys = {name: make_keypair() for name in ("vendor", "community", "local", "alice", "carol")}
    trust_test_key(monkeypatch, keys["vendor"][1])
    trust_community_key(monkeypatch, keys["community"][1])
    trust_publisher_key(monkeypatch, "alice", keys["alice"][1], keys["local"][1])
    # Two named entries: carol as well.
    from app.config import settings

    monkeypatch.setattr(
        settings,
        "EXTENSION_LOCAL_PUBLIC_KEYS",
        f"{keys['local'][1]},alice={keys['alice'][1]},carol={keys['carol'][1]}",
    )
    return {name: pair[0] for name, pair in keys.items()}


def write(tmp_path, raw: bytes, name: str = "bundle.teax"):
    path = tmp_path / name
    path.write_bytes(raw)
    return path


def community_teax(private, *, files=None, **kw) -> bytes:
    files = {"content/pack.json": content_bytes()} if files is None else files
    return build_teax(private, files=files, key=kw.pop("key", COMMUNITY_KEY), **kw)


# ---------------------------------------------------------------------------
# Key shapes
# ---------------------------------------------------------------------------


class TestKeyShapes:
    @pytest.mark.parametrize(
        ("key", "prefix", "expected"),
        [
            ("community-alice--iso", COMMUNITY_KEY_PREFIX, ("alice", "iso")),
            ("community-a-b--c-d", COMMUNITY_KEY_PREFIX, ("a-b", "c-d")),
            ("local-alice--x", "local-", ("alice", "x")),
            ("community-alice-iso", COMMUNITY_KEY_PREFIX, None),
            ("community--iso", COMMUNITY_KEY_PREFIX, None),
            ("community-alice--", COMMUNITY_KEY_PREFIX, None),
            ("community-alice--a--b", COMMUNITY_KEY_PREFIX, None),
            ("community-Alice--x", COMMUNITY_KEY_PREFIX, None),
            ("community-alice--x-", COMMUNITY_KEY_PREFIX, None),
            ("community-alice--" + "x" * 60, COMMUNITY_KEY_PREFIX, None),
            ("local-alice--x", COMMUNITY_KEY_PREFIX, None),
            (None, COMMUNITY_KEY_PREFIX, None),
        ],
        ids=[
            "community-key",
            "community-key-with-hyphens",
            "local-prefix",
            "no-separator",
            "empty-publisher",
            "empty-name",
            "two-separators",
            "upper-case",
            "trailing-hyphen",
            "name-too-long",
            "wrong-prefix",
            "none",
        ],
    )
    def test_split_scoped_key(self, key, prefix, expected):
        assert split_scoped_key(key, prefix) == expected

    def test_key_origin(self):
        assert key_origin("sample") == ("vendor", None)
        assert key_origin("local-x") == ("local", None)
        # The scoped shape is reserved for its publisher, configured or not.
        assert key_origin("local-bob--x") == ("publisher", "bob")
        assert key_origin("local-alice--x") == ("publisher", "alice")
        # A malformed scoped shape is nobody's: no signer verifies it.
        assert key_origin("local-a--b--c") == ("publisher", None)
        assert key_origin("community-alice--x") == ("community", "alice")
        assert key_origin("community-bad") == ("community", None)
        assert is_community_key("community-x") and not is_community_key("local-x")


# ---------------------------------------------------------------------------
# check_origin: every prefix × signer
# ---------------------------------------------------------------------------

KEYS = [
    "vendor-a",
    "local-a",
    "local-alice--x",
    "local-bob--x",
    "community-alice--x",
    "community-bad",
]
SIGNERS = [
    ("vendor", None),
    ("local", None),
    ("publisher", "alice"),
    ("publisher", "carol"),
    ("community", None),
]
ALLOWED = {
    ("vendor-a", ("vendor", None)),
    ("local-a", ("local", None)),
    ("local-alice--x", ("publisher", "alice")),
    # local-bob--x is reserved for publisher bob whether or not bob is
    # configured: no signer here may sign it (an unnamed key never does).
    ("community-alice--x", ("community", None)),
}


class TestCheckOriginMatrix:
    @pytest.mark.parametrize("key", KEYS)
    @pytest.mark.parametrize("signer", SIGNERS)
    def test_every_prefix_against_every_signer(self, signers, key, signer):
        tier, publisher = signer
        if (key, signer) in ALLOWED:
            check_origin({"key": key}, tier, publisher)
        else:
            with pytest.raises(BundleError):
                check_origin({"key": key}, tier, publisher)

    def test_matrix_has_one_signer_per_valid_key(self):
        for key in KEYS:
            assert sum(1 for k, _ in ALLOWED if k == key) <= 1


class TestScopedVerification:
    """The real verification: each signer against each kind of bundle."""

    @pytest.mark.parametrize(
        ("signer", "key", "origin", "publisher"),
        [
            ("alice", "local-alice--x", "publisher", "alice"),
            ("local", "local-plain", "local", None),
            ("community", COMMUNITY_KEY, "community", None),
            ("vendor", "sample-ext", "vendor", None),
        ],
    )
    def test_accepted(self, tmp_path, signers, signer, key, origin, publisher):
        files = {"content/pack.json": content_bytes()}
        raw = build_teax(signers[signer], files=files, key=key)
        bundle = read_bundle(write(tmp_path, raw), core_version=CORE_VERSION)
        assert (bundle.origin, bundle.publisher) == (origin, publisher)

    @pytest.mark.parametrize(
        ("signer", "key", "message"),
        [
            ("local", "local-alice--x", "only the key listed as alice="),
            # Reserved for publisher bob although bob is not configured here.
            ("local", "local-bob--x", "only the key listed as bob="),
            ("local", "local-alice--a--b", "reserved for local-<publisher>--<name>"),
            ("alice", "local-alice--a--b", "publisher 'alice'"),
            ("carol", "local-alice--x", "publisher 'carol'"),
            ("alice", "local-plain", "publisher 'alice'"),
            ("alice", COMMUNITY_KEY, "reserved for packs signed by the community"),
            ("vendor", COMMUNITY_KEY, "reserved for packs signed by the community"),
            ("local", COMMUNITY_KEY, "reserved for packs signed by the community"),
            ("community", "local-alice--x", "must be community-<publisher>--<name>"),
            ("community", "sample-ext", "must be community-<publisher>--<name>"),
            ("vendor", "local-alice--x", "reserved for self-built"),
        ],
        ids=[
            "local-signs-alice",
            "local-signs-bob",
            "local-signs-scoped-two-names",
            "alice-signs-two-names",
            "carol-signs-alice",
            "alice-signs-plain-local",
            "alice-signs-community",
            "vendor-signs-community",
            "local-signs-community",
            "community-signs-local",
            "community-signs-vendor-key",
            "vendor-signs-local",
        ],
    )
    def test_refused(self, tmp_path, signers, signer, key, message):
        raw = build_teax(signers[signer], files={"content/pack.json": content_bytes()}, key=key)
        with pytest.raises(BundleError, match=message):
            read_bundle(write(tmp_path, raw), core_version=CORE_VERSION)


# ---------------------------------------------------------------------------
# §1a: a publisher extension is a self-built extension in every other respect
# ---------------------------------------------------------------------------


def full_bundle(private, key: str) -> bytes:
    wheel = build_wheel("turbo_ext_full", "extension = None\n")
    files = {
        "wheels/turbo_ext_full-1.0.0-py3-none-any.whl": wheel,
        "frontend/entry.js": b"export default {};",
        "content/pack.json": json.dumps(
            {"Calculations": [{"name": "Score", "target_type_key": "Application"}]}
        ).encode(),
        "logo.svg": b"<svg xmlns='http://www.w3.org/2000/svg'/>",
    }
    return build_teax(
        private,
        files=files,
        key=key,
        capabilities=["backend", "frontend", "content", "metamodel"],
        backend={
            "entrypoint": "turbo_ext_full:extension",
            "wheels": ["wheels/turbo_ext_full-1.0.0-py3-none-any.whl"],
        },
        frontend={"entry": "frontend/entry.js"},
        content=["content/pack.json"],
        metamodel={
            "field_sections": [
                {
                    "card_type": "Application",
                    "section": "S",
                    "fields": [{"key": "f", "label": "F", "type": f"ext.{key}.widget"}],
                }
            ]
        },
        grants=sorted(VALID_GRANTS),
        sdk_version="1.23",
        logo="logo.svg",
        permissions={f"ext.{key}.view": "View"},
        notifications={"types": [{"key": f"ext.{key}.n", "label": "N"}]},
    )


class TestPublisherIsAsCapableAsLocal:
    @pytest.mark.parametrize(
        ("signer", "key"), [("alice", "local-alice--full"), ("local", "local-full")]
    )
    def test_full_bundle_verifies_and_runs_with_every_grant(self, tmp_path, signers, signer, key):
        bundle = read_bundle(
            write(tmp_path, full_bundle(signers[signer], key)), core_version=CORE_VERSION
        )
        check_origin(bundle.manifest, bundle.origin, bundle.publisher)
        registry = ExtensionRegistry()
        registry.load_installed(
            [
                ExtensionInfo(
                    key=key,
                    name="Full",
                    version="1.0.0",
                    status="installed",
                    enabled=True,
                    capabilities=bundle.capabilities,
                    manifest=bundle.manifest,
                )
            ]
        )
        assert registry.entitlement(key).state == "free"
        assert set(registry.grants_for(key)) == set(VALID_GRANTS)
        assert bundle.logo == "logo.svg"

    def test_publisher_bundle_is_not_held_to_the_community_limits(self, tmp_path, signers):
        bundle = read_bundle(
            write(tmp_path, full_bundle(signers["alice"], "local-alice--full")),
            core_version=CORE_VERSION,
        )
        assert bundle.origin == "publisher"
        # The same manifest would break most of the community limits.
        assert len(community_problems(bundle.manifest, [], lambda _: b"{}")) >= 3

    def test_community_key_is_entitled_free(self):
        assert ExtensionRegistry().entitlement(COMMUNITY_KEY).state == "free"


# ---------------------------------------------------------------------------
# Community limits
# ---------------------------------------------------------------------------


class TestCommunitySheets:
    def test_sheets_are_the_content_sheets_minus_calculations_and_surveys(self):
        assert COMMUNITY_CONTENT_SHEETS == set(CONTENT_ALLOWED_SHEETS) - {"Calculations", "Surveys"}


class TestCommunityProblems:
    """``community_problems`` on its own: each allow-list, one breach at a time."""

    def manifest(self, **extra):
        m = build_manifest(
            key=COMMUNITY_KEY,
            files={"content/pack.json": content_bytes()},
            capabilities=["content"],
        )
        m.update(extra)
        return m

    def problems(self, manifest, members=None, files=None):
        files = {"content/pack.json": content_bytes()} if files is None else files
        members = list(files) if members is None else members
        return community_problems(manifest, members, lambda rel: files[rel])

    def test_a_good_pack_has_none(self):
        assert self.problems(self.manifest()) == []

    def test_readme_licence_and_changelog_are_allowed(self):
        files = {
            "content/pack.json": content_bytes(),
            "README.md": b"r",
            "LICENSE": b"l",
            "CHANGELOG.md": b"c",
        }
        assert self.problems(self.manifest(), files=files) == []

    @pytest.mark.parametrize(
        "extra",
        [
            {"grants": ["core.cards.read"]},
            {"backend": {"entrypoint": "x:y"}},
            {"frontend": {"entry": "a.js"}},
            {"permissions": {}},
            {"notifications": {}},
            {"logo": "logo.png"},
            {"free": True},
            {"something_new": 1},
        ],
    )
    def test_manifest_keys_outside_the_allow_list(self, extra):
        (problem,) = self.problems(self.manifest(**extra))
        assert problem.startswith("manifest keys not allowed") and next(iter(extra)) in problem

    @pytest.mark.parametrize("caps", [["backend"], ["content", "frontend"]])
    def test_capabilities_outside_content_and_metamodel(self, caps):
        problems = self.problems(self.manifest(capabilities=caps))
        assert any(p.startswith("capabilities not allowed") for p in problems)

    @pytest.mark.parametrize("caps", [[], None, "content"])
    def test_capabilities_must_be_a_non_empty_list(self, caps):
        problems = self.problems(self.manifest(capabilities=caps))
        assert "must declare the content and/or metamodel capability" in problems[0]

    def test_a_stray_member(self):
        files = {"content/pack.json": content_bytes(), "docs/x.md": b"x", "logo.png": b"p"}
        (problem,) = self.problems(self.manifest(), files=files)
        assert problem == "files not allowed in a community pack: ['docs/x.md', 'logo.png']"

    def test_content_outside_content_dir(self):
        files = {"data/pack.json": content_bytes()}
        problems = self.problems(self.manifest(content=["data/pack.json"]), files=files)
        assert "content files must be JSON under content/: ['data/pack.json']" in problems

    def test_content_must_be_a_list_of_paths(self):
        assert "content must be a list of file paths" in self.problems(self.manifest(content="x"))

    @pytest.mark.parametrize("sheet", ["Calculations", "Surveys", "Users", "Settings"])
    def test_a_sheet_outside_the_community_set(self, sheet):
        files = {"content/pack.json": content_bytes({sheet: []})}
        (problem,) = self.problems(self.manifest(), files=files)
        assert problem == f"content/pack.json: sheet {sheet!r} is not allowed in a community pack"

    def test_unreadable_content(self):
        files = {"content/pack.json": b"{not json"}
        assert self.problems(self.manifest(), files=files) == [
            "content/pack.json is not a readable JSON file"
        ]

    def test_content_that_is_not_an_object(self):
        files = {"content/pack.json": b"[]"}
        assert self.problems(self.manifest(), files=files) == [
            "content/pack.json must be an object of sheet -> rows"
        ]

    def test_custom_field_type_is_refused(self):
        metamodel = {
            "field_sections": [
                {
                    "card_type": "Application",
                    "section": "S",
                    "fields": [
                        {"key": "comm_a", "label": "A", "type": "text"},
                        {"key": "comm_b", "label": "B", "type": f"ext.{COMMUNITY_KEY}.x"},
                    ],
                }
            ]
        }
        problems = self.problems(self.manifest(capabilities=["metamodel"], metamodel=metamodel))
        assert problems == [
            "metamodel.field_sections[0].fields[1]: a community pack may only use built-in "
            f"field types, not 'ext.{COMMUNITY_KEY}.x'"
        ]

    def test_relation_to_a_card_the_pack_does_not_ship(self):
        payload = dict(GOOD_CONTENT)
        payload["Relations"] = [
            {
                "type": "relAppToITC",
                "source_type": "Application",
                "source_ref": "Vault",
                "target_type": "ITComponent",
                "target_ref": "SAP",
            }
        ]
        (problem,) = self.problems(
            self.manifest(), files={"content/pack.json": content_bytes(payload)}
        )
        assert problem == (
            "Relations row 1: the target card 'SAP' (ITComponent) is not a card this pack ships"
        )

    def test_relation_type_mismatch_is_not_the_shipped_card(self):
        payload = dict(GOOD_CONTENT)
        payload["Relations"] = [
            {
                "type": "x",
                "source_type": "ITComponent",
                "source_ref": "Vault",
                "target_type": "ITComponent",
                "target_ref": "Postgres",
            }
        ]
        (problem,) = self.problems(
            self.manifest(), files={"content/pack.json": content_bytes(payload)}
        )
        assert problem.startswith("Relations row 1: the source card 'Vault' (ITComponent)")

    def cards_problems(self, cards):
        return self.problems(
            self.manifest(), files={"content/pack.json": content_bytes({"Cards": cards})}
        )

    def test_a_child_of_a_shipped_parent(self):
        assert (
            self.cards_problems(
                [
                    {"type": "Application", "name": "Vault"},
                    {"type": "Application", "name": "Child", "parent_path": "Vault"},
                ]
            )
            == []
        )

    def test_two_levels_with_every_ancestor_shipped(self):
        cards = [
            {"type": "Application", "name": "Root"},
            {"type": "Application", "name": "Mid", "parent_path": "Root"},
            {"type": "Application", "name": "Leaf", "parent_path": "Root / Mid"},
            {"type": "Application", "name": "Mod", "parent_path": "SAP S\\/4"},
            {"type": "Application", "name": "SAP S/4"},
        ]
        assert self.cards_problems(cards) == []

    def test_a_parent_the_pack_does_not_ship(self):
        (problem,) = self.cards_problems(
            [{"type": "Application", "name": "Child", "parent_path": "Admin's app"}]
        )
        assert problem == (
            'Cards row 1: the parent card "Admin\'s app" (Application) is not a card this '
            "pack ships"
        )

    def test_a_missing_middle_ancestor(self):
        (problem,) = self.cards_problems(
            [
                {"type": "Application", "name": "Root"},
                {"type": "Application", "name": "Leaf", "parent_path": "Root / Mid"},
            ]
        )
        assert problem.startswith("Cards row 2: the parent card 'Root / Mid' (Application)")

    def test_a_parent_of_another_type_does_not_count(self):
        (problem,) = self.cards_problems(
            [
                {"type": "ITComponent", "name": "Vault"},
                {"type": "Application", "name": "Child", "parent_path": "Vault"},
            ]
        )
        assert problem.startswith("Cards row 2: the parent card 'Vault' (Application)")

    def test_card_tags_and_tags_need_the_packs_own_cards_and_groups(self):
        payload = dict(GOOD_CONTENT)
        payload["CardTags"] = [
            {"card_type": "Application", "card_ref": "Other", "group_name": "Admin"}
        ]
        payload["Tags"] = [{"group_name": "Admin", "name": "t"}]
        problems = self.problems(
            self.manifest(), files={"content/pack.json": content_bytes(payload)}
        )
        assert problems == [
            "CardTags row 1: the card 'Other' (Application) is not a card this pack ships",
            "CardTags row 1: the tag group 'Admin' is not a tag group this pack ships",
            "Tags row 1: the tag group 'Admin' is not a tag group this pack ships",
        ]

    def test_escaped_names_match_the_importers_references(self):
        payload = {
            "Cards": [
                {"type": "Application", "name": "SAP S/4HANA"},
                {"type": "Application", "name": "Mod", "parent_path": "SAP S\\/4HANA"},
            ],
            "Relations": [
                {
                    "type": "r",
                    "source_type": "Application",
                    "source_ref": "SAP S\\/4HANA / Mod",
                    "target_type": "Application",
                    "target_ref": "SAP S\\/4HANA",
                }
            ],
        }
        assert (
            self.problems(self.manifest(), files={"content/pack.json": content_bytes(payload)})
            == []
        )

    def test_check_names_the_problems_and_caps_them(self):
        files = {f"x{i}.md": b"" for i in range(3)} | {"content/pack.json": b"{}"}
        manifest = self.manifest(a=1, b=2, capabilities=["backend"])
        payload = {"Calculations": [], "Surveys": [], "Users": [], "Roles": []}
        files["content/pack.json"] = content_bytes(payload)
        with pytest.raises(BundleError) as err:
            check_community_limits(manifest, list(files), lambda rel: files[rel])
        text = str(err.value)
        assert text.startswith(f"Community pack {COMMUNITY_KEY!r} is outside the data-only limits")
        assert text.endswith("(and 2 more)")


class TestCommunityAtInstall:
    def test_good_pack_verifies_as_community(self, tmp_path, signers):
        bundle = read_bundle(
            write(tmp_path, community_teax(signers["community"])), core_version=CORE_VERSION
        )
        assert (bundle.key, bundle.origin, bundle.publisher) == (COMMUNITY_KEY, "community", None)

    def test_a_signed_pack_outside_the_limits_is_refused(self, tmp_path, signers):
        raw = community_teax(
            signers["community"],
            files={"content/pack.json": content_bytes({"Calculations": []})},
        )
        with pytest.raises(BundleError, match="sheet 'Calculations' is not allowed"):
            read_bundle(write(tmp_path, raw), core_version=CORE_VERSION)

    def test_a_signed_pack_with_grants_is_refused(self, tmp_path, signers):
        raw = community_teax(signers["community"], grants=["core.cards.read"])
        with pytest.raises(BundleError, match="manifest keys not allowed"):
            read_bundle(write(tmp_path, raw), core_version=CORE_VERSION)

    def test_a_card_under_a_parent_it_does_not_ship_is_refused(self, tmp_path, signers):
        payload = {"Cards": [{"type": "Application", "name": "Child", "parent_path": "Theirs"}]}
        raw = community_teax(
            signers["community"], files={"content/pack.json": content_bytes(payload)}
        )
        with pytest.raises(BundleError, match="the parent card 'Theirs'"):
            read_bundle(write(tmp_path, raw), core_version=CORE_VERSION)

    def test_without_a_community_key_nothing_verifies(self, tmp_path, signers, monkeypatch):
        trust_community_key(monkeypatch, "")
        with pytest.raises(BundleError, match="signature verification failed"):
            read_bundle(
                write(tmp_path, community_teax(signers["community"])), core_version=CORE_VERSION
            )


class TestCommunityAtBoot:
    def install(self, tmp_path, private, **kw):
        bundle = read_bundle(
            write(tmp_path, community_teax(private, **kw)), core_version=CORE_VERSION
        )
        root = tmp_path / "extensions"
        extract_bundle_to_dir(bundle, root / bundle.key)
        return root, root / bundle.key

    def test_an_installed_pack_loads(self, tmp_path, signers):
        root, _ = self.install(tmp_path, signers["community"])
        report = load_extensions(root)
        assert [e.key for e in report.loaded] == [COMMUNITY_KEY]
        assert report.failed == []

    def test_a_file_dropped_beside_it_quarantines_it(self, tmp_path, signers):
        root, ext_dir = self.install(tmp_path, signers["community"])
        (ext_dir / "content" / "extra.json").write_text('{"Calculations": []}')
        report = load_extensions(root)
        assert report.loaded == []
        assert report.failed[0].key == COMMUNITY_KEY
        assert (
            "files not allowed in a community pack: ['content/extra.json']"
            in report.failed[0].error
        )

    def test_a_tampered_content_file_quarantines_it(self, tmp_path, signers):
        root, ext_dir = self.install(tmp_path, signers["community"])
        (ext_dir / "content" / "pack.json").write_text('{"Calculations": []}')
        report = load_extensions(root)
        assert report.loaded == [] and "hash mismatch" in report.failed[0].error

    def test_removing_the_community_key_quarantines_it(self, tmp_path, signers, monkeypatch):
        root, _ = self.install(tmp_path, signers["community"])
        trust_community_key(monkeypatch, "")
        report = load_extensions(root)
        assert report.loaded == [] and "signature re-verification" in report.failed[0].error

    def test_a_publisher_extension_loses_its_trust_with_its_entry(
        self, tmp_path, signers, monkeypatch
    ):
        from app.config import settings

        raw = build_teax(
            signers["alice"], files={"content/pack.json": content_bytes()}, key="local-alice--x"
        )
        bundle = read_bundle(write(tmp_path, raw), core_version=CORE_VERSION)
        root = tmp_path / "extensions"
        extract_bundle_to_dir(bundle, root / bundle.key)
        assert [e.key for e in load_extensions(root).loaded] == ["local-alice--x"]
        # The publisher's entry is removed: no other key may vouch for it.
        monkeypatch.setattr(settings, "EXTENSION_LOCAL_PUBLIC_KEYS", "")
        assert load_extensions(root).loaded == []
