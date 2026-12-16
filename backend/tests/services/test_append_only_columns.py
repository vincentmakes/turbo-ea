"""Every column an append-only (community) run applies is classified.

``workspace_io.append_only.COLUMN_CLASSES`` sorts each column of each sheet a
community pack may ship into plain data, a reference to an instance (held by
the ledger), a reference to a type (an existing one is fine) and a flag whose
effect reaches beyond the row (clamped). A column the engine gains later fails
here until someone classifies it on purpose. No database.
"""

from __future__ import annotations

from app.services.extensions.bundle import COMMUNITY_CONTENT_SHEETS, COMMUNITY_REFUSED_VALUES
from app.services.workspace_io import append_only as ao
from app.services.workspace_io import exporter, schema

BESPOKE = {
    schema.SHEET_CARD_TYPES: exporter.CARD_TYPE_COLUMNS,
    schema.SHEET_RELATION_TYPES: exporter.RELATION_TYPE_COLUMNS,
    schema.SHEET_TAG_GROUPS: exporter.TAG_GROUP_COLUMNS,
    schema.SHEET_TAGS: exporter.TAG_SHEET_COLUMNS,
    schema.SHEET_CARDS: exporter.CARD_SHEET_COLUMNS,
    schema.SHEET_CARD_TAGS: exporter.CARD_TAG_COLUMNS,
    schema.SHEET_RELATIONS: exporter.RELATION_SHEET_COLUMNS,
}


def engine_columns() -> dict[str, set[str]]:
    columns = {sheet: set(cols) for sheet, cols in BESPOKE.items()}
    for section in schema.CONFIG_SECTIONS:
        if section.sheet in COMMUNITY_CONTENT_SHEETS:
            columns[section.sheet] = set(section.columns)
    return columns


def test_every_community_sheet_is_classified():
    assert set(ao.COLUMN_CLASSES) == set(COMMUNITY_CONTENT_SHEETS) == ao.APPEND_ONLY_SECTIONS
    assert set(engine_columns()) == set(COMMUNITY_CONTENT_SHEETS)


def test_every_engine_column_is_classified_and_nothing_else():
    engine = engine_columns()
    for sheet, classes in ao.COLUMN_CLASSES.items():
        assert set(classes) == engine[sheet], sheet


def test_only_the_four_classes():
    used = {cls for classes in ao.COLUMN_CLASSES.values() for cls in classes.values()}
    assert used == {ao.DATA, ao.INSTANCE, ao.TYPE, ao.CLAMP}


def test_every_clamp_column_is_clamped_by_the_engine():
    for sheet, classes in ao.COLUMN_CLASSES.items():
        clamped = {col for col, cls in classes.items() if cls == ao.CLAMP}
        assert clamped == set(ao.APPEND_ONLY_CLAMPS.get(sheet, {})), sheet


def test_every_refused_column_is_also_clamped():
    """The checker's readable refusal is backed by the engine's clamp."""
    for sheet, columns in COMMUNITY_REFUSED_VALUES.items():
        assert set(columns) <= set(ao.APPEND_ONLY_CLAMPS[sheet]), sheet
        for col, allowed in columns.items():
            clamp = ao.APPEND_ONLY_CLAMPS[sheet][col]
            assert clamp in allowed or clamp in (None, {}), (sheet, col)


def test_the_instance_columns_of_config_sheets_are_held_by_the_ledger():
    for sheet, references in ao.CONFIG_REFERENCES.items():
        instance = {c for c, cls in ao.COLUMN_CLASSES[sheet].items() if cls == ao.INSTANCE}
        assert instance == set(references), sheet
