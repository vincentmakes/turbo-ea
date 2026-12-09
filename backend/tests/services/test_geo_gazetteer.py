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
    # Codes and names that are also a region's (REGIONS): CA, GA, Georgia.
    "C\tCA\tCAN\t56\t-106\tCanada|CA|CAN",
    "C\tGA\tGAB\t-0.8\t11.6\tGabon|GA|GAB",
    "C\tGE\tGEO\t42\t43.5\tGeorgia|GE|GEO",
    "C\tTT\tTTO\t10.4\t-61.3\tTrinidad and Tobago|TT",
    "C\tSG\tSGP\t1.4\t103.8\tSingapore|SG",
    "P\t9\tToronto\tCA\t43.7\t-79.4\t2700000\t",
    "P\t10\tLos Angeles\tUS\t34\t-118\t3900000\t",
    "P\t11\tAtlanta\tUS\t33.7\t-84.4\t500000\t",
    "P\t12\tLondon\tGB\t51.5\t-0.1\t9000000\t",
    "P\t13\tLondon\tCA\t43\t-81.2\t400000\t",
    "P\t14\tTrinidad\tBO\t-14.8\t-64.9\t100000\t",
    "P\t15\tSingapore\tSG\t1.29\t103.85\t5600000\t",
    "P\t16\tLibreville\tGA\t0.4\t9.4\t700000\t",
    # A city named like a country: the country, named alone, still wins.
    "P\t17\tGeorgia\tUS\t33\t-83\t9000000\t",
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
        """ "Campus North, Berlin" names no country: each segment is tried."""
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

    def test_a_region_code_reads_as_its_country(self, gaz):
        assert gaz.place_for("Paris, TX").key == "city:4"
        assert gaz.place_for("London, Ontario").key == "city:13"
        assert gaz.place_for("London, England").key == "city:12"

    def test_a_code_of_a_country_and_a_region_lets_the_city_decide(self, gaz):
        """ "CA" is Canada and California; "GA" Gabon and Georgia, US."""
        assert gaz.place_for("Toronto, CA").key == "city:9"
        assert gaz.place_for("Los Angeles, CA").key == "city:10"
        assert gaz.place_for("Atlanta, GA").key == "city:11"
        assert gaz.place_for("Libreville, GA").key == "city:16"
        assert gaz.place_for("Atlanta, Georgia").key == "city:11"

    def test_a_region_meaning_one_country_falls_back_to_its_point(self, gaz):
        assert gaz.place_for("Nowhereville, Texas").key == "country:US"
        assert gaz.place_for("Nowhereville, ON").key == "country:CA"

    def test_a_segment_meaning_several_countries_is_no_fallback(self, gaz):
        """Without the city, "CA" could be Canada or California: no dot."""
        assert gaz.place_for("Nowhereville, CA") is None
        assert gaz.place_for("Nowhereville, Georgia") is None

    def test_a_country_named_as_a_whole_is_not_read_as_cities(self, gaz):
        """ "Trinidad and Tobago" is not the city Trinidad (Bolivia)."""
        assert gaz.place_for("Trinidad and Tobago").key == "country:TT"
        assert gaz.place_for(" Trinidad and Tobago ").key == "country:TT"

    def test_a_country_alone_is_never_a_namesake_city_elsewhere(self, gaz):
        assert gaz.place_for("Georgia").key == "country:GE"

    def test_a_country_first_is_no_country_when_another_follows(self, gaz):
        """Only a text that is one country as a whole is that country."""
        assert gaz.place_for("Germany, France").key == "country:FR"

    def test_a_region_alone_is_not_placed(self, gaz):
        """ "Texas" alone is read as a city, and there is none of that name."""
        assert gaz.place_for("Texas") is None
        assert gaz.place_for("Ontario") is None

    def test_a_country_with_a_city_of_its_name_lands_on_the_city(self, gaz):
        assert gaz.place_for("Singapore") == _city(15, "Singapore", "SG", 1.29, 103.85)

    def test_readings_put_the_country_first_and_list_each_once(self, gaz):
        assert gaz.readings("GA") == ["GA", "US"]
        assert gaz.readings("georgia") == ["GE", "US"]
        assert gaz.readings("Ontario") == ["CA"]
        assert gaz.readings("CA") == ["CA", "US"]
        assert gaz.readings("Atlantis") == []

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


def test_a_file_line_s_end_of_line_is_not_part_of_its_last_name():
    """Lines read from the file end in a newline; a country with one name
    keeps that name whole (an "X" at its end included) as its label."""
    gaz = Gazetteer.from_lines(["C\tZZ\tZZZ\t1\t2\tLand X\n", "P\t1\tTown\tZZ\t1\t2\t9\tBurgX\n"])
    assert gaz.place_for("Land X").name == "Land X"
    assert gaz.place_for("BurgX, Land X").key == "city:1"


def test_the_region_index_lists_every_country_of_a_shared_code():
    index = geo._region_index({"US": "WA|Washington|wa", "AU": "WA|Western Australia"})
    assert index["wa"] == ("US", "AU")
    assert index["washington"] == ("US",)
    assert index["western australia"] == ("AU",)
    assert geo._region_index(geo.REGIONS)["nt"] == ("CA", "AU")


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


def test_the_bundled_country_points_sit_inside_their_countries():
    """Each label point is a real coordinate, and a country drawn across the
    antimeridian (Fiji, Russia) or made of many islands (Australia) lands on
    its mainland — not on a stray island or mid-ocean."""
    gaz = default_gazetteer()
    points = list(gaz._by_iso2.values())
    assert len(points) > 200
    for country in points:
        assert -90 <= country.lat <= 90 and -180 <= country.lng <= 180, country
    bounds = {
        "AU": (-39, -12, 113, 154),
        "FJ": (-21, -15, 176, 180.1),
        "RU": (45, 75, 30, 140),
        "US": (25, 49, -125, -67),
        "FR": (42, 51, -5, 8),
        "DE": (47, 55, 6, 15),
        "BR": (-30, 3, -70, -35),
        "CA": (45, 70, -140, -60),
    }
    for iso2, (south, north, west, east) in bounds.items():
        place = gaz.place_for(iso2)
        assert place.precision == "country", iso2
        assert south < place.lat < north and west < place.lng < east, (iso2, place)


@pytest.mark.parametrize(
    ("text", "name", "country"),
    [
        ("Austin, TX", "Austin", "US"),
        ("Los Angeles, CA", "Los Angeles", "US"),
        ("Toronto, CA", "Toronto", "CA"),
        ("Chicago, IL", "Chicago", "US"),
        ("Tel Aviv, IL", "Tel Aviv", "IL"),
        ("Atlanta, Georgia", "Atlanta", "US"),
        ("Tbilisi, Georgia", "Tbilisi", "GE"),
        ("Paris, TX", "Paris", "US"),
        ("London, Ontario", "London", "CA"),
        ("Perth, Scotland", "Perth", "GB"),
        ("Perth, WA", "Perth", "AU"),
        ("Seattle, WA", "Seattle", "US"),
        ("Dover, DE", "Dover", "US"),
        ("Berlin, DE", "Berlin", "DE"),
    ],
)
def test_the_bundled_file_reads_states_and_provinces(text, name, country):
    place = default_gazetteer().place_for(text)
    assert (place.name, place.country, place.precision) == (name, country, "city")
