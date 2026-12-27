"""Rendering a cell of a CSV export so that a spreadsheet shows it as text.

Every CSV the app writes passes its cells through :func:`csv_safe`: whatever a
user typed (a card's name, the address of a failed sign-in) is opened by someone
else in Excel or Sheets.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

# A cell starting with one of these is read as a formula by Excel / Sheets.
_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def csv_safe(value: Any) -> str:
    """Render one CSV cell: ``None`` as empty, a formula-looking string
    prefixed with ``'`` so a spreadsheet shows it as text."""
    if value is None:
        return ""
    text = value.isoformat() if isinstance(value, datetime) else str(value)
    if text.startswith(_FORMULA_PREFIXES):
        return "'" + text
    return text
