"""The address this instance puts in a link it sends (``services/public_url.py``).

The order is a security rule as much as a convenience: the address comes from
what the admin or the deployment configured, never from a request. No database.
"""

from __future__ import annotations

import inspect

import pytest

from app.config import settings
from app.services import public_url
from app.services.public_url import public_base_url


def configure(monkeypatch, *, app_base_url="", deployed="", origins=("http://localhost:8920",)):
    monkeypatch.setattr(settings, "_app_base_url", app_base_url, raising=False)
    monkeypatch.setattr(settings, "PUBLIC_URL", deployed, raising=False)
    monkeypatch.setattr(settings, "ALLOWED_ORIGINS", list(origins), raising=False)


def test_it_takes_no_request():
    """Nothing a caller could pass in can carry a Host header."""
    assert inspect.signature(public_base_url).parameters == {}


class TestAppBaseUrl:
    def test_the_admins_value_wins_over_everything(self, monkeypatch):
        configure(
            monkeypatch,
            app_base_url="https://ea.corp.example",
            deployed="https://deployed.example",
            origins=["https://origin.example"],
        )
        assert public_base_url() == "https://ea.corp.example"

    def test_only_the_trailing_slash_and_outer_blanks_go(self, monkeypatch):
        configure(monkeypatch, app_base_url="  https://ea.exampleX/sub/  ")
        assert public_base_url() == "https://ea.exampleX/sub"

    def test_a_name_ending_in_x_loses_only_the_slash(self, monkeypatch):
        configure(monkeypatch, app_base_url="https://ea.exampleX/")
        assert public_base_url() == "https://ea.exampleX"

    @pytest.mark.parametrize("empty", ["", None, "   "])
    def test_an_empty_value_falls_through(self, monkeypatch, empty):
        configure(monkeypatch, app_base_url=empty, deployed="https://deployed.example")
        assert public_base_url() == "https://deployed.example"


class TestDeploymentUrl:
    def test_it_is_used_as_given_without_the_trailing_slash(self, monkeypatch):
        configure(monkeypatch, deployed=" https://ea.example.org/ ", origins=[])
        assert public_base_url() == "https://ea.example.org"

    def test_a_name_ending_in_x_loses_only_the_slash(self, monkeypatch):
        configure(monkeypatch, deployed="http://hostX/", origins=[])
        assert public_base_url() == "http://hostX"

    def test_no_scheme_means_http_as_the_edge_nginx_reads_it(self, monkeypatch):
        configure(monkeypatch, deployed="ea.example.org", origins=[])
        assert public_base_url() == "http://ea.example.org"

    def test_a_real_host_wins_over_a_real_origin(self, monkeypatch):
        configure(monkeypatch, deployed="https://ea.example.org", origins=["https://other.example"])
        assert public_base_url() == "https://ea.example.org"

    @pytest.mark.parametrize(
        "local", ["http://localhost", "http://127.0.0.1:8920", "http://[::1]:8920"]
    )
    def test_a_local_value_yields_to_a_single_real_origin(self, monkeypatch, local):
        configure(monkeypatch, deployed=local, origins=["https://ea.example.org"])
        assert public_base_url() == "https://ea.example.org"

    def test_a_local_value_stays_when_the_origin_is_local_too(self, monkeypatch):
        configure(monkeypatch, deployed="http://localhost", origins=["http://localhost:8920"])
        assert public_base_url() == "http://localhost"

    def test_a_local_value_stays_when_several_origins_name_no_single_address(self, monkeypatch):
        configure(
            monkeypatch,
            deployed="http://localhost",
            origins=["https://a.example", "https://b.example"],
        )
        assert public_base_url() == "http://localhost"


class TestAllowedOrigin:
    def test_the_single_origin_is_used_when_nothing_else_is_set(self, monkeypatch):
        configure(monkeypatch, origins=["https://ea.example.org:8443"])
        assert public_base_url() == "https://ea.example.org:8443"

    def test_only_its_origin_is_kept(self, monkeypatch):
        configure(monkeypatch, origins=["  https://ea.example.org/some/path?x=1 "])
        assert public_base_url() == "https://ea.example.org"

    def test_an_empty_entry_from_a_trailing_comma_does_not_count(self, monkeypatch):
        configure(monkeypatch, origins=["https://ea.example.org", ""])
        assert public_base_url() == "https://ea.example.org"

    def test_a_local_origin_is_still_an_answer(self, monkeypatch):
        configure(monkeypatch, origins=["http://localhost:5173"])
        assert public_base_url() == "http://localhost:5173"

    @pytest.mark.parametrize(
        "origins",
        [
            [],
            ["https://a.example", "https://b.example"],
            ["*"],
            ["ftp://ea.example.org"],
            ["https://"],
            ["https://ea.example.org@attacker.example"],
            ["ea.example.org"],
        ],
    )
    def test_anything_that_names_no_single_web_address_gives_the_default(
        self, monkeypatch, origins
    ):
        configure(monkeypatch, origins=origins)
        assert public_base_url() == "http://localhost:8920"


def test_the_default_is_the_bundled_stacks_local_address():
    assert public_url.DEFAULT_PUBLIC_URL == "http://localhost:8920"


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        ("http://localhost", True),
        ("https://localhost:8443/x", True),
        ("http://127.0.0.1:8920", True),
        ("http://[::1]", True),
        ("https://ea.example.org", False),
        ("http://localhost.example.org", False),
        ("http://127.0.0.2", False),
    ],
)
def test_what_counts_as_a_local_address(url, expected):
    assert public_url._is_loopback(url) is expected
