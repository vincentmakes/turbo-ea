"""The offline gazetteer the dashboard map places cards with: how a
free-text location is normalised, split and matched (on a tiny hand-made
list, so every rule is pinned), and that the bundled file answers what the
demo Organizations hold."""

from __future__ import annotations

import pytest

from app.services import geo_gazetteer as geo
from app.services.geo_gazetteer import Gazetteer, Place, default_gazetteer

LINES = [
    "C\tDE\tDEU\t51.1\t10.4\tGermany|DE|DEU|Deutschland|Allemagne",
    "C\tUS\tUSA\t39.5\t-99.1\tUnited States|US|USA|America",
    "C\tFR\tFRA\t46.6\t2.4\tFrance|FR|FRA|Frankreich",
    "C\tXX\tXXX\t1\t2\t",  # no names: never matched, never fails the load
    "P\t1\tMunich\tDE\t48.1\t11.6\t1500000\tMünchen|Muenchen|慕尼黑",
    "P\t2\tBerlin\tDE\t52.5\t13.4\t3400000\t",
    "P\t3\tParis\tFR\t48.9\t2.3\t2100000\tParigi",
    "P\t4\tParis\tUS\t33.7\t-95.6\t25000\t",
    "P\t5\tFrankfurt\tDE\t50.1\t8.7\t700000\t",
    "P\t6\tTinyburg\tUS\t40\t-80\t16000\t",
    "P\t7\tTinyburg\tDE\t50\t9\t16000\t",
    "C\tbroken line",
    "P\t8\ttoo\tfew",
    "",
]


@pytest.fixture
def gaz() -> Gazetteer:
    return Gazetteer.from_lines(LINES)


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("München", "munchen"),
        ("  MÜNCHEN  ", "munchen"),
        ("Straße", "strasse"),
        ("São-Paulo", "sao paulo"),
        ("St. Gallen", "st gallen"),
        ("a__b", "a b"),
        ("慕尼黑", "慕尼黑"),
        ("", ""),
        ("  ,.  ", ""),
    ],
)
def test_normalize(text, expected):
    assert geo.normalize(text) == expected


def test_segments_drop_empty_parts():
    assert geo.segments(" Munich ,, Germany , ") == ["Munich", "Germany"]
    assert geo.segments("") == []
    assert geo.segments(" , ") == []


@pytest.mark.parametrize(
    ("segment", "first"),
    [
        ("Munich & Berlin", "Munich"),
        ("Paris / Lyon", "Paris"),
        ("Rome; Milan", "Rome"),
        ("Oslo and Bergen", "Oslo"),
        ("Oslo AND Bergen", "Oslo"),
        ("Basel + Zurich", "Basel"),
        ("Basel | Zurich", "Basel"),
        ("& Berlin", "Berlin"),
        ("Andorra", "Andorra"),
        ("Sandoval", "Sandoval"),  # "and" inside a word is not a separator
        ("  Munich  ", "Munich"),
        ("&", "&"),
    ],
)
def test_first_city(segment, first):
    assert geo.first_city(segment) == first


def _city(key: int, name: str, country: str, lat: float, lng: float) -> Place:
    return Place(f"city:{key}", name, country, lat, lng, "city")


class TestPlaceFor:
    def test_city_and_country(self, gaz):
        assert gaz.place_for("Munich, Germany") == _city(1, "Munich", "DE", 48.1, 11.6)

    def test_an_alternate_name_in_any_case_or_accent(self, gaz):
        for text in ("München", "MUENCHEN", "munchen, deutschland", "慕尼黑"):
            assert gaz.place_for(text).key == "city:1", text

    def test_several_cities_land_on_the_first(self, gaz):
        assert gaz.place_for("Munich & Berlin, Germany").key == "city:1"
        assert gaz.place_for("Berlin / Munich, Germany").key == "city:2"

    def test_the_named_country_decides_between_namesakes(self, gaz):
        assert gaz.place_for("Paris, France").key == "city:3"
        assert gaz.place_for("Paris, USA").key == "city:4"
        assert gaz.place_for("Paris, America").key == "city:4"

    def test_without_a_country_the_most_populous_namesake(self, gaz):
        assert gaz.place_for("Paris").key == "city:3"
        assert gaz.place_for("Parigi").key == "city:3"

    def test_an_equal_population_tie_goes_to_the_lower_id(self, gaz):
        assert gaz.place_for("Tinyburg").key == "city:6"
        assert gaz.place_for("Tinyburg, Germany").key == "city:7"

    def test_a_middle_segment_is_tried_as_a_city(self, gaz):
        assert gaz.place_for("Building 5, Frankfurt, Germany").key == "city:5"
        assert gaz.place_for("HQ, Munich").key == "city:1"

    def test_a_last_segment_that_is_no_country_is_a_city_candidate(self, gaz):
        """ "Austin, TX" names no country: each segment is tried as a city."""
        assert gaz.place_for("Campus North, Berlin").key == "city:2"

    def test_a_country_alone_lands_on_its_label_point(self, gaz):
        expected = Place("country:DE", "Germany", "DE", 51.1, 10.4, "country")
        assert gaz.place_for("Germany") == expected
        assert gaz.place_for("Allemagne") == expected
        assert gaz.place_for("DEU") == expected

    def test_an_unknown_city_in_a_known_country_lands_on_the_country(self, gaz):
        place = gaz.place_for("Nowhereville, France")
        assert (place.key, place.precision) == ("country:FR", "country")

    def test_a_city_of_another_country_is_not_taken(self, gaz):
        """Frankfurt is in Germany: "Frankfurt, France" is France."""
        assert gaz.place_for("Frankfurt, France").key == "country:FR"

    def test_a_country_named_first_is_still_found(self, gaz):
        assert gaz.place_for("Germany, Somewhere").key == "country:DE"

    @pytest.mark.parametrize("text", [None, "", "   ", ",", "Nowhere", "Atlantis, Mu"])
    def test_nothing_to_place(self, gaz, text):
        assert gaz.place_for(text) is None

    def test_a_country_without_names_is_never_matched(self, gaz):
        assert gaz.country("XX") is None
        assert gaz.country("") is None

    def test_a_city_lookup_within_a_country(self, gaz):
        assert gaz.city("Paris", "US").geonameid == 4
        assert gaz.city("Paris", "DE") is None
        assert gaz.city("Paris").geonameid == 3


def test_the_bundled_file_places_what_the_demo_organizations_hold():
    gaz = default_gazetteer()
    assert gaz is default_gazetteer()  # read once per process
    expected = {
        "Munich, Germany": ("Munich", "DE"),
        "Munich & Berlin, Germany": ("Munich", "DE"),
        "Stuttgart, Germany": ("Stuttgart", "DE"),
        "Berlin, Germany": ("Berlin", "DE"),
        "Chicago, USA": ("Chicago", "US"),
        "Shanghai, China": ("Shanghai", "CN"),
        "London, UK": ("London", "GB"),
        "Zürich, Schweiz": ("Zürich", "CH"),
    }
    for text, (name, country) in expected.items():
        place = gaz.place_for(text)
        assert (place.name, place.country, place.precision) == (name, country, "city"), text
    germany = gaz.place_for("Germany")
    assert germany.precision == "country"
    assert 47 < germany.lat < 55 and 6 < germany.lng < 15
