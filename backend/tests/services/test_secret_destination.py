"""Pure rules for when a moved address needs its secret entered again."""

from __future__ import annotations

import pytest

from app.services.secret_destination import (
    address_host,
    is_new_secret,
    needs_secret_again,
    refuse_kept_secret,
)


@pytest.mark.parametrize(
    ("address", "host"),
    [
        (None, ""),
        ("", ""),
        ("  ", ""),
        ("https://API.Example.com/v1", "api.example.com"),
        ("http://api.example.com:8443/other", "api.example.com"),
        (" smtp.example.com ", "smtp.example.com"),
        ("smtp.example.com:587", "smtp.example.com"),
        ("https://good.example@evil.example/", "evil.example"),
        ("//[broken", "//[broken"),
        ("https:///path", "https:///path"),
    ],
)
def test_address_host(address, host):
    assert address_host(address) == host


@pytest.mark.parametrize("value", [None, "", "••••••••", "--------"])
def test_not_a_new_secret(value):
    assert is_new_secret(value) is False


def test_a_new_secret():
    assert is_new_secret("pw-a") is True


@pytest.mark.parametrize(
    ("stored", "old", "new", "sent", "expected"),
    [
        (True, {"a"}, {"b"}, [""], True),
        (True, {"a"}, {"b"}, [], True),
        (True, {""}, {"b"}, [None], True),
        (True, {"a"}, {"a", "b"}, ["••••••••"], True),
        (True, {"a"}, {"b"}, ["pw-a"], False),
        (True, {"a"}, {"b"}, [None, "pw-a"], False),
        (True, {"a"}, {"a"}, [""], False),
        (True, {"a", "b"}, {"a"}, [""], False),
        (True, {"a"}, {""}, [""], False),
        (False, {"a"}, {"b"}, [""], False),
    ],
)
def test_needs_secret_again(stored, old, new, sent, expected):
    assert needs_secret_again(stored=stored, old=old, new=new, sent=sent) is expected


def test_the_refusal_names_the_secret_and_the_address():
    exc = refuse_kept_secret("API key", "provider URL")
    assert exc.status_code == 400
    assert exc.detail == (
        "The provider URL changed. Enter the API key again: "
        "a stored one is only ever sent to the address it was saved for."
    )
