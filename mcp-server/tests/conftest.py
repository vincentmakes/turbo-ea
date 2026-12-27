"""Suite-wide fixtures."""

from __future__ import annotations

from unittest.mock import AsyncMock

import pytest

from tests.refresh_tokens import KEY
from turbo_ea_mcp import api_client, oauth


@pytest.fixture(autouse=True)
def _refresh_token_key(monkeypatch):
    """Verify refresh tokens with the key ``tests.refresh_tokens`` signs
    with, as a process given SECRET_KEY would; a test of the keyless case
    sets ``oauth._refresh_token_key`` to ``None`` itself."""
    monkeypatch.setattr(oauth, "_refresh_token_key", KEY)


@pytest.fixture(autouse=True)
def mcp_status(monkeypatch):
    """MCP is switched on, and no answer is remembered from another test. The
    sign-in pages and the bearer gate ask the backend for it, so without this
    every test of theirs would reach for a network. Returns the mock: set its
    ``return_value`` or ``side_effect`` for another answer."""
    status = AsyncMock(return_value={"enabled": True, "sso_configured": True})
    monkeypatch.setattr(api_client, "get_mcp_status", status)
    monkeypatch.setattr(oauth, "_mcp_status_cache", None)
    return status
