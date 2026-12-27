"""Unit tests for the ServiceNow service layer.

Tests ServiceNowClient, FieldTransformer, SyncEngine, and credential helpers
WITHOUT requiring a database or external ServiceNow instance.
"""

from __future__ import annotations

import base64
import hashlib
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
from cryptography.fernet import Fernet

from app.config import settings
from app.core.encryption import decrypt_value, encrypt_value, is_encrypted
from app.services.servicenow_service import (
    INSTANCE_URL_PATTERN,
    FieldTransformer,
    ServiceNowClient,
    SyncEngine,
    _get_nested,
    _set_nested,
    decrypt_credentials,
    encrypt_credentials,
)

# ---------------------------------------------------------------------------
# Credential encryption helpers
# ---------------------------------------------------------------------------


class TestCredentialEncryption:
    def test_round_trip(self):
        """encrypt then decrypt returns original credentials."""
        creds = {"username": "admin", "password": "s3cret"}
        encrypted = encrypt_credentials(creds)
        assert set(encrypted) == {"_enc"}
        assert "s3cret" not in encrypted["_enc"]
        decrypted = decrypt_credentials(encrypted)
        assert decrypted == creds

    def test_new_row_is_enc_prefixed(self):
        """A new row goes through encrypt_value, so the generic scrubbers see it."""
        encrypted = encrypt_credentials({"username": "admin", "password": "s3cret"})
        assert encrypted["_enc"].startswith("enc:")
        assert is_encrypted(encrypted["_enc"])
        assert json.loads(decrypt_value(encrypted["_enc"])) == {
            "username": "admin",
            "password": "s3cret",
        }

    def test_row_written_by_the_old_helper_still_decrypts(self):
        """The pre-helper format: a bare Fernet token under the same derived key."""
        key = base64.urlsafe_b64encode(hashlib.sha256(settings.SECRET_KEY.encode()).digest())
        creds = {"username": "admin", "password": "old"}
        bare = Fernet(key).encrypt(json.dumps(creds).encode()).decode()
        assert not bare.startswith("enc:")
        assert decrypt_credentials({"_enc": bare}) == creds

    def test_old_row_under_a_different_key_is_empty(self):
        other = Fernet(Fernet.generate_key()).encrypt(b'{"username": "x"}').decode()
        assert decrypt_credentials({"_enc": other}) == {}

    def test_decrypt_empty_no_enc_key(self):
        """Decrypting a dict without _enc returns it unchanged (legacy path)."""
        legacy = {"username": "admin", "password": "plain"}
        assert decrypt_credentials(legacy) == legacy
        assert decrypt_credentials({}) == {}
        assert decrypt_credentials({"_enc": ""}) == {"_enc": ""}

    def test_decrypt_invalid_token(self):
        """Corrupted _enc returns empty dict, prefixed or not."""
        assert decrypt_credentials({"_enc": "not-valid-fernet-token"}) == {}
        assert decrypt_credentials({"_enc": "enc:not-valid-fernet-token"}) == {}

    def test_decrypt_non_json_payload(self):
        """A token that decrypts to something other than a JSON object yields {}."""
        assert decrypt_credentials({"_enc": encrypt_value("not json")}) == {}
        assert decrypt_credentials({"_enc": encrypt_value('["a", "b"]')}) == {}

    def test_rotated_secret_key_yields_empty(self, monkeypatch):
        encrypted = encrypt_credentials({"username": "admin"})
        monkeypatch.setattr(settings, "SECRET_KEY", settings.SECRET_KEY + "-rotated")
        assert decrypt_credentials(encrypted) == {}


# ---------------------------------------------------------------------------
# Instance URL validation
# ---------------------------------------------------------------------------


class TestInstanceUrlPattern:
    @pytest.mark.parametrize(
        "url",
        [
            "https://mycompany.service-now.com",
            "https://dev12345.service-now.com",
            "https://mycompany.servicenowservices.com",
            "https://mycompany.service-now.com/api/now",
            "https://mycompany.service-now.com:8443",
        ],
    )
    def test_valid_urls(self, url):
        assert INSTANCE_URL_PATTERN.match(url) is not None

    @pytest.mark.parametrize(
        "url",
        [
            "http://insecure.service-now.com",
            "https://evil.example.com",
            "ftp://mycompany.service-now.com",
            "https://",
            "",
        ],
    )
    def test_invalid_urls(self, url):
        assert INSTANCE_URL_PATTERN.match(url) is None


# ---------------------------------------------------------------------------
# Nested path helpers
# ---------------------------------------------------------------------------


class TestNestedHelpers:
    def test_set_nested_simple(self):
        d: dict = {}
        _set_nested(d, "name", "MyApp")
        assert d == {"name": "MyApp"}

    def test_set_nested_dotted(self):
        d: dict = {}
        _set_nested(d, "attributes.businessCriticality", "high")
        assert d == {"attributes": {"businessCriticality": "high"}}

    def test_set_nested_deep(self):
        d: dict = {}
        _set_nested(d, "a.b.c", 42)
        assert d == {"a": {"b": {"c": 42}}}

    def test_get_nested_simple(self):
        assert _get_nested({"name": "App"}, "name") == "App"

    def test_get_nested_dotted(self):
        d = {"attributes": {"cost": 100}}
        assert _get_nested(d, "attributes.cost") == 100

    def test_get_nested_missing_key(self):
        assert _get_nested({"a": 1}, "b") is None

    def test_get_nested_missing_intermediate(self):
        assert _get_nested({"a": 1}, "a.b") is None

    def test_get_nested_none_intermediate(self):
        assert _get_nested({}, "a.b.c") is None


# ---------------------------------------------------------------------------
# FieldTransformer
# ---------------------------------------------------------------------------


class TestFieldTransformerValues:
    """Tests for FieldTransformer.transform_value."""

    def test_direct_passthrough(self):
        assert FieldTransformer.transform_value("hello", "direct", None) == "hello"

    def test_none_transform_type(self):
        assert FieldTransformer.transform_value("hello", None, None) == "hello"

    def test_value_map_snow_to_turbo(self):
        config = {"mapping": {"1": "critical", "2": "high", "3": "medium"}}
        assert FieldTransformer.transform_value("1", "value_map", config) == "critical"
        assert FieldTransformer.transform_value("3", "value_map", config) == "medium"
        # Unknown key returns original value
        assert FieldTransformer.transform_value("99", "value_map", config) == "99"

    def test_value_map_turbo_to_snow(self):
        config = {"mapping": {"1": "critical", "2": "high"}}
        result = FieldTransformer.transform_value(
            "critical", "value_map", config, direction="turbo_to_snow"
        )
        assert result == "1"

    def test_value_map_turbo_to_snow_unknown(self):
        config = {"mapping": {"1": "critical"}}
        result = FieldTransformer.transform_value(
            "unknown", "value_map", config, direction="turbo_to_snow"
        )
        assert result == "unknown"

    def test_date_format_full_datetime(self):
        result = FieldTransformer.transform_value("2024-06-15 10:30:00", "date_format", {})
        assert result == "2024-06-15"

    def test_date_format_short_string(self):
        result = FieldTransformer.transform_value("2024-06", "date_format", {})
        assert result == "2024-06"

    def test_date_format_empty(self):
        assert FieldTransformer.transform_value("", "date_format", {}) is None
        assert FieldTransformer.transform_value(None, "date_format", {}) is None

    def test_boolean_snow_to_turbo(self):
        assert FieldTransformer.transform_value("true", "boolean", {}) is True
        assert FieldTransformer.transform_value("1", "boolean", {}) is True
        assert FieldTransformer.transform_value("yes", "boolean", {}) is True
        assert FieldTransformer.transform_value("false", "boolean", {}) is False
        assert FieldTransformer.transform_value("0", "boolean", {}) is False

    def test_boolean_turbo_to_snow(self):
        result = FieldTransformer.transform_value(True, "boolean", {}, direction="turbo_to_snow")
        assert result == "true"
        result = FieldTransformer.transform_value(False, "boolean", {}, direction="turbo_to_snow")
        assert result == "false"

    def test_unknown_transform_type(self):
        """Unknown transform types return value unchanged."""
        assert FieldTransformer.transform_value("x", "weird_type", {}) == "x"


class TestFieldTransformerMappings:
    """Tests for FieldTransformer.apply_mappings with mock SnowFieldMapping objects."""

    @staticmethod
    def _make_fm(
        snow_field: str,
        turbo_field: str,
        direction: str = "snow_leads",
        transform_type: str | None = None,
        transform_config: dict | None = None,
        default_value: object | None = None,
        is_identity: bool = False,
    ):
        """Create a mock SnowFieldMapping."""
        fm = SimpleNamespace()
        fm.snow_field = snow_field
        fm.turbo_field = turbo_field
        fm.direction = direction
        fm.transform_type = transform_type
        fm.transform_config = transform_config
        fm.default_value = default_value
        fm.is_identity = is_identity
        return fm

    def test_snow_to_turbo_basic(self):
        fms = [
            self._make_fm("name", "name"),
            self._make_fm("u_criticality", "attributes.businessCriticality"),
        ]
        record = {"name": "MyApp", "u_criticality": "high"}
        result = FieldTransformer.apply_mappings(record, fms, "snow_to_turbo")
        assert result == {"name": "MyApp", "attributes": {"businessCriticality": "high"}}

    def test_turbo_to_snow_basic(self):
        fms = [
            self._make_fm("name", "name", direction="turbo_leads"),
            self._make_fm("u_cost", "attributes.cost", direction="turbo_leads"),
        ]
        record = {"name": "MyApp", "attributes": {"cost": 5000}}
        result = FieldTransformer.apply_mappings(record, fms, "turbo_to_snow")
        assert result == {"name": "MyApp", "u_cost": 5000}

    def test_direction_filtering_snow_to_turbo(self):
        """turbo_leads fields are skipped when pulling snow_to_turbo."""
        fms = [
            self._make_fm("name", "name", direction="snow_leads"),
            self._make_fm("u_score", "attributes.score", direction="turbo_leads"),
        ]
        record = {"name": "App", "u_score": "99"}
        result = FieldTransformer.apply_mappings(record, fms, "snow_to_turbo")
        assert "attributes" not in result
        assert result == {"name": "App"}

    def test_direction_filtering_turbo_to_snow(self):
        """snow_leads fields are skipped when pushing turbo_to_snow."""
        fms = [
            self._make_fm("name", "name", direction="snow_leads"),
            self._make_fm("u_score", "attributes.score", direction="turbo_leads"),
        ]
        record = {"name": "App", "attributes": {"score": 99}}
        result = FieldTransformer.apply_mappings(record, fms, "turbo_to_snow")
        assert "name" not in result
        assert result == {"u_score": 99}

    def test_with_value_map_transform(self):
        fms = [
            self._make_fm(
                "priority",
                "attributes.priority",
                transform_type="value_map",
                transform_config={"mapping": {"1": "critical", "2": "high"}},
            ),
        ]
        record = {"priority": "1"}
        result = FieldTransformer.apply_mappings(record, fms, "snow_to_turbo")
        assert result == {"attributes": {"priority": "critical"}}

    def test_constant_default_no_snow_field(self):
        """A row with no snow_field always writes its default (a hardcoded constant)."""
        fms = [self._make_fm("", "subtype", default_value="hardware")]
        result = FieldTransformer.apply_mappings({}, fms, "snow_to_turbo")
        assert result == {"subtype": "hardware"}
        # subtype is a top-level target applied by _apply_create / _apply_update.

    def test_default_used_as_fallback_when_source_empty(self):
        """With a snow_field, the default only fills in when the source is empty."""
        fm = self._make_fm("u_env", "attributes.environment", default_value="production")
        # Missing key → default applies.
        assert FieldTransformer.apply_mappings({}, [fm], "snow_to_turbo") == {
            "attributes": {"environment": "production"}
        }
        # Empty string → default applies.
        assert FieldTransformer.apply_mappings({"u_env": ""}, [fm], "snow_to_turbo") == {
            "attributes": {"environment": "production"}
        }

    def test_source_value_overrides_default(self):
        """A present source value wins over the configured default."""
        fm = self._make_fm("u_env", "attributes.environment", default_value="production")
        result = FieldTransformer.apply_mappings({"u_env": "staging"}, [fm], "snow_to_turbo")
        assert result == {"attributes": {"environment": "staging"}}

    def test_the_last_of_two_rows_for_one_target_wins(self):
        a, b = self._make_fm("u_a", "description"), self._make_fm("u_b", "description")
        record = {"u_a": "A", "u_b": "B"}
        assert FieldTransformer.apply_mappings(record, [a, b]) == {"description": "B"}
        assert FieldTransformer.apply_mappings(record, [b, a]) == {"description": "A"}

    def test_list_default_written_verbatim(self):
        """A list-typed default (multiple_select) is written as a list, not stringified."""
        fm = self._make_fm("u_tags", "attributes.tags", default_value=["a", "b"])
        result = FieldTransformer.apply_mappings({}, [fm], "snow_to_turbo")
        assert result == {"attributes": {"tags": ["a", "b"]}}


# ---------------------------------------------------------------------------
# ServiceNowClient
# ---------------------------------------------------------------------------


class TestServiceNowClient:
    """Tests for the async HTTP client (mocking httpx)."""

    async def test_basic_auth_setup(self):
        client = ServiceNowClient(
            "https://test.service-now.com",
            {"username": "admin", "password": "pass"},
            auth_type="basic",
        )
        http_client = await client._get_client()
        assert http_client.auth is not None
        await client.close()

    async def test_oauth2_auth_setup(self):
        client = ServiceNowClient(
            "https://test.service-now.com",
            {"access_token": "my-token"},
            auth_type="oauth2",
        )
        http_client = await client._get_client()
        assert http_client.headers.get("Authorization") == "Bearer my-token"
        await client.close()

    async def test_test_connection_success(self):
        client = ServiceNowClient(
            "https://test.service-now.com",
            {"username": "admin", "password": "pass"},
        )
        mock_response = MagicMock()
        mock_response.status_code = 200

        with patch.object(client, "_get_client") as mock_get:
            mock_http = AsyncMock()
            mock_http.get = AsyncMock(return_value=mock_response)
            mock_get.return_value = mock_http
            ok, msg = await client.test_connection()

        assert ok is True
        assert msg == "Connection successful"

    async def test_test_connection_failure_http_error(self):
        client = ServiceNowClient(
            "https://test.service-now.com",
            {"username": "admin", "password": "pass"},
        )

        with patch.object(client, "_get_client") as mock_get:
            mock_http = AsyncMock()
            mock_http.get = AsyncMock(side_effect=httpx.ConnectError("refused"))
            mock_get.return_value = mock_http
            ok, msg = await client.test_connection()

        assert ok is False
        assert "Connection failed" in msg

    async def test_test_connection_failure_non_200(self):
        client = ServiceNowClient(
            "https://test.service-now.com",
            {"username": "admin", "password": "pass"},
        )
        mock_response = MagicMock()
        mock_response.status_code = 401
        mock_response.text = "Unauthorized"

        with patch.object(client, "_get_client") as mock_get:
            mock_http = AsyncMock()
            mock_http.get = AsyncMock(return_value=mock_response)
            mock_get.return_value = mock_http
            ok, msg = await client.test_connection()

        assert ok is False
        assert "401" in msg

    async def test_list_table_fields_invalid_table(self):
        """Invalid table name returns empty list without making HTTP call."""
        client = ServiceNowClient(
            "https://test.service-now.com",
            {"username": "admin", "password": "pass"},
        )
        result = await client.list_table_fields("'; DROP TABLE--")
        assert result == []

    async def test_fetch_records_invalid_table(self):
        """Invalid table name returns empty without HTTP call."""
        client = ServiceNowClient(
            "https://test.service-now.com",
            {"username": "admin", "password": "pass"},
        )
        records, total = await client.fetch_records("bad table!")
        assert records == []
        assert total == 0

    async def test_create_record_invalid_table(self):
        client = ServiceNowClient(
            "https://test.service-now.com",
            {"username": "admin", "password": "pass"},
        )
        with pytest.raises(ValueError, match="Invalid table name"):
            await client.create_record("bad table!", {})

    async def test_update_record_invalid_table(self):
        client = ServiceNowClient(
            "https://test.service-now.com",
            {"username": "admin", "password": "pass"},
        )
        with pytest.raises(ValueError, match="Invalid table name"):
            await client.update_record("bad!", "a" * 32, {})

    async def test_update_record_invalid_sys_id(self):
        client = ServiceNowClient(
            "https://test.service-now.com",
            {"username": "admin", "password": "pass"},
        )
        with pytest.raises(ValueError, match="Invalid sys_id"):
            await client.update_record("cmdb_ci", "not-a-valid-sysid", {})

    async def test_close_noop_when_no_client(self):
        """Closing a client that was never opened is safe."""
        client = ServiceNowClient(
            "https://test.service-now.com",
            {"username": "admin", "password": "pass"},
        )
        await client.close()  # Should not raise

    async def test_trailing_slash_stripped(self):
        client = ServiceNowClient(
            "https://test.service-now.com/",
            {"username": "admin", "password": "pass"},
        )
        assert client.instance_url == "https://test.service-now.com"


# ---------------------------------------------------------------------------
# SyncEngine._compute_diff
# ---------------------------------------------------------------------------


class TestSyncEngineComputeDiff:
    """Tests for _compute_diff (no DB needed — operates on card objects)."""

    @staticmethod
    def _make_card(name="App", description="Desc", lifecycle=None, attributes=None, subtype=None):
        card = SimpleNamespace()
        card.name = name
        card.description = description
        card.subtype = subtype
        card.lifecycle = lifecycle or {}
        card.attributes = attributes or {}
        return card

    def test_diff_subtype_change(self):
        engine = SyncEngine(db=None, client=None)
        card = self._make_card(subtype=None)
        transformed = {"subtype": "hardware"}
        diff = engine._compute_diff(card, transformed)
        assert diff == {"subtype": {"old": None, "new": "hardware"}}

    def test_no_diff_when_subtype_unchanged(self):
        engine = SyncEngine(db=None, client=None)
        card = self._make_card(subtype="hardware")
        transformed = {"subtype": "hardware"}
        assert engine._compute_diff(card, transformed) is None

    def test_no_diff_when_identical(self):
        engine = SyncEngine(db=None, client=None)
        card = self._make_card(name="App", attributes={"cost": 100})
        transformed = {"name": "App", "attributes": {"cost": 100}}
        assert engine._compute_diff(card, transformed) is None

    def test_diff_name_change(self):
        engine = SyncEngine(db=None, client=None)
        card = self._make_card(name="OldApp")
        transformed = {"name": "NewApp"}
        diff = engine._compute_diff(card, transformed)
        assert diff == {"name": {"old": "OldApp", "new": "NewApp"}}

    def test_diff_description_change(self):
        engine = SyncEngine(db=None, client=None)
        card = self._make_card(description="Old desc")
        transformed = {"description": "New desc"}
        diff = engine._compute_diff(card, transformed)
        assert diff == {"description": {"old": "Old desc", "new": "New desc"}}

    def test_diff_lifecycle_change(self):
        engine = SyncEngine(db=None, client=None)
        card = self._make_card(lifecycle={"startDate": "2024-01-01"})
        transformed = {"lifecycle": {"startDate": "2025-01-01"}}
        diff = engine._compute_diff(card, transformed)
        assert diff == {"lifecycle.startDate": {"old": "2024-01-01", "new": "2025-01-01"}}

    def test_diff_attribute_change(self):
        engine = SyncEngine(db=None, client=None)
        card = self._make_card(attributes={"cost": 100})
        transformed = {"attributes": {"cost": 200}}
        diff = engine._compute_diff(card, transformed)
        assert diff == {"attributes.cost": {"old": 100, "new": 200}}

    def test_diff_skips_empty_new_values(self):
        """Empty new values should not generate diffs."""
        engine = SyncEngine(db=None, client=None)
        card = self._make_card(name="App")
        transformed = {"name": ""}
        diff = engine._compute_diff(card, transformed)
        assert diff is None

    def test_diff_attribute_none_not_reported(self):
        """None attribute values should not generate diffs."""
        engine = SyncEngine(db=None, client=None)
        card = self._make_card(attributes={"cost": 100})
        transformed = {"attributes": {"cost": None}}
        diff = engine._compute_diff(card, transformed)
        assert diff is None

    def test_diff_multiple_changes(self):
        engine = SyncEngine(db=None, client=None)
        card = self._make_card(name="Old", attributes={"tier": "bronze"})
        transformed = {"name": "New", "attributes": {"tier": "gold"}}
        diff = engine._compute_diff(card, transformed)
        assert "name" in diff
        assert "attributes.tier" in diff
