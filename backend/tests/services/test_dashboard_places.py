"""The map chart's rules, as plain functions: what a map query may hold, which
cards are leaves, how cards fold into one row per place, what is left
unplaced, and how ``beneath`` resolves."""

from __future__ import annotations

import uuid

import pytest

from app.services import dashboard_places as dp
from app.services.dashboard_query import DashboardQuery, DashboardQueryError
from app.services.geo_gazetteer import Place

MAP = DashboardQuery(card_type="Organization", group_by="card")
MUNICH = Place("city:1", "Munich", "DE", 48.1, 11.6, "city")
BERLIN = Place("city:2", "Berlin", "DE", 52.5, 13.4, "city")
GERMANY = Place("country:DE", "Germany", "DE", 51.1, 10.4, "country")


class TestPlacesProblem:
    def test_a_valid_map(self):
        assert dp.places_problem(MAP, "location", None) is None
        assert dp.places_problem(MAP, "location", "headCount", "Group / Sales") is None
        assert dp.places_problem(MAP, "location", None, "b" * dp.BENEATH_MAX) is None
        # One character is a name; the limit counts what is left once trimmed.
        assert dp.places_problem(MAP, "location", None, "b") is None
        assert dp.places_problem(MAP, "location", None, f"  {'b' * dp.BENEATH_MAX}  ") is None

    @pytest.mark.parametrize(
        ("query", "location", "size", "beneath", "code"),
        [
            (
                MAP.model_copy(update={"relation_type": "r"}),
                "l",
                None,
                None,
                "places_relation_type",
            ),
            (MAP.model_copy(update={"card_type": None}), "l", None, None, "places_need_card_type"),
            (MAP.model_copy(update={"card_type": ""}), "l", None, None, "places_need_card_type"),
            (
                MAP.model_copy(update={"group_by": "type"}),
                "l",
                None,
                None,
                "places_need_card_dimension",
            ),
            (
                MAP.model_copy(update={"group_by_2": "subtype"}),
                "l",
                None,
                None,
                "places_second_dimension",
            ),
            (MAP.model_copy(update={"metric": "sum"}), "l", None, None, "places_need_count"),
            (
                MAP.model_copy(update={"metric_field": "headCount"}),
                "l",
                None,
                None,
                "places_need_count",
            ),
            (MAP, None, None, None, "places_need_location"),
            (MAP, "", None, None, "places_need_location"),
            (MAP, "l", None, "", "places_invalid_beneath"),
            (MAP, "l", None, "   ", "places_invalid_beneath"),
            (MAP, "l", None, "b" * (dp.BENEATH_MAX + 1), "places_invalid_beneath"),
            (MAP, "l", "", None, "invalid_size_field"),
        ],
    )
    def test_codes(self, query, location, size, beneath, code):
        assert dp.places_problem(query, location, size, beneath) == code

    def test_the_size_query_is_checked_like_any_measure(self):
        assert dp.places_problem(MAP, "location", "@bogus") == "unknown_field"

    def test_the_size_query_sums_the_field(self):
        q = dp.size_query(MAP, "headCount")
        assert (q.metric, q.metric_field, q.card_type) == ("sum", "headCount", "Organization")
        assert MAP.metric == "count"  # the map query itself is untouched


def test_location_field_problem():
    schema = [
        {
            "fields": [
                {"key": "location", "type": "text"},
                {"key": "notes", "type": "multiline_text"},
                {"key": "headCount", "type": "number"},
            ]
        }
    ]
    assert dp.location_field_problem(schema, "location") is None
    for key in ("notes", "headCount", "nope"):
        assert dp.location_field_problem(schema, key) == "unknown_location_field"


@pytest.mark.parametrize(
    ("raw", "text"),
    [("  Munich  ", "Munich"), ("", None), ("   ", None), (None, None), (5, None), (["x"], None)],
)
def test_location_text(raw, text):
    assert dp.location_text(raw) == text


class _Answers:
    """A session that hands back one canned answer per statement, and fails
    the test when asked for more."""

    def __init__(self, *answers):
        self.answers = list(answers)
        self.asked = 0

    async def execute(self, _statement):
        self.asked += 1
        assert self.answers, "asked for the same parents again"
        rows = self.answers.pop(0)

        class _Result:
            def all(self):
                return rows

        return _Result()


class TestLoadTree:
    CHILD = uuid.UUID(int=1)
    PARENT = uuid.UUID(int=2)
    OTHER = uuid.UUID(int=3)

    async def test_reads_the_parents_level_by_level(self):
        db = _Answers(
            [(self.CHILD, self.PARENT, "Berlin", "Organization", "ACTIVE", "Berlin, DE")],
            [(self.PARENT, None, "Group", "Company", "ARCHIVED", None)],
        )
        tree = await dp._load_tree(db, "Organization", "location")
        assert db.asked == 2
        assert tree.parent_of == {str(self.CHILD): str(self.PARENT), str(self.PARENT): None}
        assert tree.names == {str(self.CHILD): "Berlin", str(self.PARENT): "Group"}
        assert tree.types == {str(self.CHILD): "Organization", str(self.PARENT): "Company"}
        assert tree.texts == {str(self.CHILD): "Berlin, DE", str(self.PARENT): None}
        assert tree.active == {str(self.CHILD)}

    async def test_asks_for_a_parent_once_whatever_comes_back(self):
        # The second answer is not the parent that was asked for: the loop
        # must end there, not ask for it again for ever.
        db = _Answers(
            [(self.CHILD, self.PARENT, "Berlin", "Organization", "ACTIVE", "Berlin, DE")],
            [(self.OTHER, None, "Elsewhere", "Organization", "ACTIVE", None)],
        )
        tree = await dp._load_tree(db, "Organization", "location")
        assert db.asked == 2
        assert set(tree.names) == {str(self.CHILD), str(self.OTHER)}

    async def test_asks_nothing_more_for_cards_without_parents(self):
        db = _Answers([(self.CHILD, None, "Berlin", "Organization", "ACTIVE", None)])
        tree = await dp._load_tree(db, "Organization", "location")
        assert db.asked == 1
        assert tree.parent_of == {str(self.CHILD): None}


class TestLeaves:
    PARENTS = {
        "group": None,
        "eng": "group",
        "berlin": "eng",
        "munich": "eng",
        "sales": "group",
        "hidden": "sales",
        "chicago": "hidden",
    }

    def test_ancestors_nearest_first(self):
        assert list(dp.ancestors("berlin", self.PARENTS)) == ["eng", "group"]
        assert list(dp.ancestors("group", self.PARENTS)) == []
        assert list(dp.ancestors("unknown", self.PARENTS)) == []

    def test_ancestors_stop_at_a_cycle(self):
        assert list(dp.ancestors("a", {"a": "b", "b": "c", "c": "a"})) == ["b", "c"]
        assert list(dp.ancestors("a", {"a": "a"})) == []
        # A loop above the card, not through it: each card above once.
        assert list(dp.ancestors("a", {"a": "b", "b": "c", "c": "b"})) == ["b", "c"]

    def test_ancestors_reach_the_top_of_a_chain_as_long_as_the_mapping(self):
        # The walk is bounded by the mapping's size; the bound must not cut a real chain.
        assert list(dp.ancestors("a", {"a": "b", "b": "c"})) == ["b", "c"]
        assert list(dp.ancestors("a", {"a": "b", "b": "c", "c": None})) == ["b", "c"]

    def test_a_card_with_a_member_beneath_is_not_a_leaf(self):
        cards = ["group", "eng", "berlin", "munich", "sales"]
        assert dp.leaf_ids(cards, self.PARENTS) == {"berlin", "munich", "sales"}

    def test_a_member_through_a_card_outside_the_set_still_counts(self):
        """Chicago sits under a hidden middle card: Sales is still above it."""
        assert dp.leaf_ids(["sales", "chicago"], self.PARENTS) == {"chicago"}

    def test_a_lone_card_is_its_own_leaf(self):
        assert dp.leaf_ids(["eng"], self.PARENTS) == {"eng"}
        assert dp.leaf_ids([], self.PARENTS) == set()


class TestAggregate:
    def test_merges_per_place_and_sums_the_leaves(self):
        placed = [
            dp.PlacedCard("group", MUNICH, 1000),
            dp.PlacedCard("eng", MUNICH, 300),
            dp.PlacedCard("munich", MUNICH, 200),
            dp.PlacedCard("berlin", BERLIN, 100.5),
            dp.PlacedCard("nosize", BERLIN, None),
        ]
        labels = {"group": "Group", "eng": "eng", "munich": "Eng Munich", "berlin": "B"}
        rows = dp.aggregate_places(placed, {"munich", "berlin", "nosize"}, labels, sized=True)
        assert [(r["key"], r["value"], r["count"]) for r in rows] == [
            ("city:1", 200, 3),
            ("city:2", 100.5, 2),
        ]
        munich = rows[0]
        assert {k: munich[k] for k in ("name", "country", "lat", "lng", "precision")} == {
            "name": "Munich",
            "country": "DE",
            "lat": 48.1,
            "lng": 11.6,
            "precision": "city",
        }
        # Sorted by name, case-insensitively.
        assert [c["name"] for c in munich["cards"]] == ["eng", "Eng Munich", "Group"]
        # A card with no label sorts first (its name is "").
        assert rows[1]["cards"] == [
            {"id": "nosize", "name": ""},
            {"id": "berlin", "name": "B"},
        ]

    def test_without_a_size_a_place_counts_every_card(self):
        placed = [
            dp.PlacedCard("group", MUNICH, None),
            dp.PlacedCard("eng", MUNICH, None),
            dp.PlacedCard("x", GERMANY, None),
        ]
        rows = dp.aggregate_places(placed, {"eng", "x"}, {}, sized=False)
        assert [(r["key"], r["value"], r["count"]) for r in rows] == [
            ("city:1", 2, 2),
            ("country:DE", 1, 1),
        ]
        assert rows[1]["precision"] == "country"

    def test_ties_go_by_count_then_name(self):
        """Germany (10 over two cards) beats Berlin and Munich (10 over one);
        those two go by name."""
        placed = [
            dp.PlacedCard("a", MUNICH, 10),
            dp.PlacedCard("b", BERLIN, 10),
            dp.PlacedCard("c", GERMANY, 5),
            dp.PlacedCard("d", GERMANY, 5),
        ]
        rows = dp.aggregate_places(placed, {"a", "b", "c", "d"}, {}, sized=True)
        assert [r["name"] for r in rows] == ["Germany", "Berlin", "Munich"]

    def test_a_place_names_at_most_ten_cards(self):
        placed = [dp.PlacedCard(f"c{i:02}", MUNICH, 1) for i in range(12)]
        labels = {f"c{i:02}": f"Card {i:02}" for i in range(12)}
        rows = dp.aggregate_places(placed, set(labels), labels, sized=True)
        assert rows[0]["count"] == 12
        assert rows[0]["value"] == 12
        assert len(rows[0]["cards"]) == dp.CARDS_PER_PLACE
        assert rows[0]["cards"][-1]["name"] == "Card 09"


class TestPlaceCards:
    def test_reads_each_distinct_text_once(self):
        calls: list[str] = []

        def place_for(text):
            calls.append(text)
            return {"Munich": MUNICH, "Berlin": BERLIN}.get(text)

        texts = {
            "a": "Munich",
            "b": " Munich ",
            "c": "Berlin",
            "d": "Zzz",
            "e": "aaa",
            "f": "Zzz",
            "g": None,
            "h": "  ",
        }
        sizes = {"a": 10, "b": "5", "c": None, "d": 3}
        placed, unplaced, no_location = dp.place_cards(texts, sizes, place_for)
        assert sorted(calls) == ["Berlin", "Munich", "Zzz", "aaa"]
        assert placed == [
            dp.PlacedCard("a", MUNICH, 10),
            dp.PlacedCard("b", MUNICH, 5),
            dp.PlacedCard("c", BERLIN, None),
        ]
        assert unplaced == {"count": 3, "samples": ["aaa", "Zzz"]}
        assert no_location == 2

    def test_without_sizes_every_size_is_none(self):
        placed, _, _ = dp.place_cards({"a": "x"}, None, lambda _t: MUNICH)
        assert placed == [dp.PlacedCard("a", MUNICH, None)]

    def test_a_long_unplaced_text_is_named_by_its_start(self):
        long = "Building 7 " + "x" * 200
        _, unplaced, _ = dp.place_cards({"a": long, "b": long}, None, lambda _t: None)
        (sample,) = unplaced["samples"]
        assert unplaced["count"] == 2
        assert sample == long[:79] + "…" and len(sample) == dp.SAMPLE_MAX == 80

    def test_a_sample_is_cut_only_past_the_limit(self):
        assert dp.sample_text("x" * 80) == "x" * 80
        assert dp.sample_text("x" * 81) == "x" * 79 + "…"
        # A cut that lands after a space does not leave it before the ellipsis.
        assert dp.sample_text("x" * 78 + " yyy") == "x" * 78 + "…"

    def test_at_most_ten_samples(self):
        texts = {str(i): f"t{i:02}" for i in range(15)}
        _, unplaced, _ = dp.place_cards(texts, None, lambda _t: None)
        assert unplaced["count"] == 15
        assert unplaced["samples"] == [f"t{i:02}" for i in range(10)]


class TestMatchBeneath:
    """A tree: Group ─ Sales ─ Europe ─ Sales (a nested namesake), Group ─
    Secret (a card the caller cannot read) ─ Ops, and a second root named
    "Sales"'s cousin "R/D"."""

    NAMES = {
        "g": "Group",
        "s": "Sales",
        "e": "Europe",
        "es": "Sales",
        "x": "Secret",
        "o": "Ops",
        "rd": "R/D",
    }
    PARENTS = {"g": None, "s": "g", "e": "s", "es": "e", "x": "g", "o": "x", "rd": None}
    VISIBLE = {"g", "s", "e", "es", "o", "rd"}

    def match(self, ref, candidates=None, visible=None):
        return dp.match_beneath(
            ref,
            self.VISIBLE if candidates is None else candidates,
            self.NAMES,
            self.PARENTS,
            self.VISIBLE if visible is None else visible,
        )

    def code(self, ref, **kw):
        with pytest.raises(DashboardQueryError) as exc:
            self.match(ref, **kw)
        return exc.value.code

    def test_a_path_names_its_card(self):
        assert self.match("Group / Sales") == "s"
        assert self.match(" group /  SALES ") == "s"
        assert self.match("Group / Sales / Europe / Sales") == "es"

    def test_an_exact_path_wins_over_a_namesake_at_another_depth(self):
        """The root "Group" is its bare name; nothing else is called Group."""
        assert self.match("Group") == "g"
        names = {**self.NAMES, "e": "Group"}
        found = dp.match_beneath("Group", self.VISIBLE, names, self.PARENTS, self.VISIBLE)
        assert found == "g"

    def test_a_bare_name_at_two_depths_is_ambiguous(self):
        assert self.code("Sales") == "places_parent_ambiguous"

    def test_a_bare_name_found_once_at_any_depth(self):
        assert self.match("Europe") == "e"
        # A trailing separator leaves one segment, still a name, not a literal.
        assert self.match("Europe / ") == "e"

    def test_a_hidden_ancestor_is_skipped_in_the_path(self):
        """Ops's path is Group / Ops for a caller who cannot read Secret, as
        the Hierarchy section shows it — and naming Secret matches nothing."""
        assert self.match("Group / Ops") == "o"
        assert self.code("Group / Secret / Ops") == "places_parent_not_found"

    def test_a_hidden_card_answers_as_a_missing_one(self):
        candidates = self.VISIBLE - {"e"}
        assert self.code("Europe", candidates=candidates) == "places_parent_not_found"
        assert self.code("Nope") == "places_parent_not_found"
        assert self.code("Secret") == "places_parent_not_found"

    def test_a_hand_typed_slash_in_a_name_reads_literally(self):
        assert self.match("R/D") == "rd"
        assert self.match("R\\/D") == "rd"

    def test_the_editor_s_encoded_path_reads_back(self):
        """The same strings as ``encodeNamePath``'s test in the frontend's
        ``widgetConfigModel.test.ts``: a name holding ``/`` or ``\\`` is
        escaped there and read back here."""
        names = {"a": "A/B", "c": "C\\D"}
        parents = {"a": None, "c": "a"}
        found = dp.match_beneath("A\\/B / C\\\\D", {"a", "c"}, names, parents, {"a", "c"})
        assert found == "c"
        assert dp.match_beneath("A\\/B", {"a", "c"}, names, parents, {"a", "c"}) == "a"

    def test_no_segments_is_not_found(self):
        assert self.code(" / ") == "places_parent_not_found"
        assert self.code("") == "places_parent_not_found"

    def test_the_visible_path_skips_what_the_caller_cannot_read(self):
        assert dp.visible_path("o", self.NAMES, self.PARENTS, self.VISIBLE) == ("group", "ops")
        assert dp.visible_path("o", self.NAMES, self.PARENTS, self.VISIBLE | {"x"}) == (
            "group",
            "secret",
            "ops",
        )
        assert dp.visible_path("g", self.NAMES, self.PARENTS, self.VISIBLE) == ("group",)

    def test_a_subtree_is_its_root_and_every_card_beneath(self):
        assert dp.subtree("s", self.PARENTS, self.PARENTS) == {"s", "e", "es"}
        assert dp.subtree("x", self.PARENTS, self.PARENTS) == {"x", "o"}
        assert dp.subtree("rd", self.PARENTS, self.PARENTS) == {"rd"}


def test_the_cost_gate_follows_the_size_measure():
    class _R:
        def __init__(self, cost):
            self.metric_is_cost = cost

    assert dp.ResolvedPlaces(cards=_R(True), location="l").metric_is_cost is False
    assert dp.ResolvedPlaces(cards=_R(False), location="l", size=_R(True)).metric_is_cost
    assert not dp.ResolvedPlaces(cards=_R(False), location="l", size=_R(False)).metric_is_cost
