"""Organisations a step inherits from the pool or lane it sits in.

A pool (``participant``) or lane (``lane``) row can be linked to Organization
cards. A step's organisations are its own links plus those of its **nearest
linked container**: walk up ``lane_element_id`` (lane → parent lane → pool) and
stop at the first container holding at least one organisation. Nothing is
copied into the step, so moving a step to another lane changes what it
inherits at the next save.

Pure: no database, no card lookup. The caller passes the *stored* links and
applies the card read scope to the result — never the other way round.
Filtering first would walk past a lane whose only organisation is hidden from
the reader and show them the pool's organisations instead, i.e. a different
answer from the one every other reader gets.
"""

from __future__ import annotations

from collections.abc import Callable, Hashable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Generic, TypeVar

from app.services.bpmn_parser import ARTEFACT_TYPES, is_lane_type

T = TypeVar("T")


@dataclass(frozen=True)
class Inherited(Generic[T]):
    """What one step inherits, and the container it comes from."""

    from_element_id: str
    organizations: list[T]


def nearest_linked_container(
    start: str | None,
    containers: Mapping[str, str | None],
    orgs_of: Mapping[str, Sequence[T]],
) -> str | None:
    """The first container from ``start`` upwards that holds an organisation.

    ``containers`` maps each pool/lane id to its own container; an id that is
    not a pool or lane ends the walk. An explicit empty list on a lane is no
    link, so the walk goes on to its parent. A cycle (invalid, but the XML is
    user input) stops at the first repeat.
    """
    current = start
    visited: set[str] = set()
    while current is not None and current in containers and current not in visited:
        visited.add(current)
        if orgs_of.get(current):
            return current
        current = containers[current]
    return None


def _identity(value: T) -> Hashable:
    return value  # type: ignore[return-value]


def inherited_organizations(
    rows: Iterable[tuple[str, str, str | None]],
    orgs_of: Mapping[str, Sequence[T]],
    *,
    key: Callable[[T], Hashable] = _identity,
) -> dict[str, Inherited[T]]:
    """``bpmn_element_id`` → :class:`Inherited` for every step that inherits.

    ``rows`` are ``(bpmn_element_id, element_type, lane_element_id)``;
    ``orgs_of`` maps a ``bpmn_element_id`` to its stored organisations — the
    steps' own links as well as the containers'. Pools, lanes and data
    artefacts inherit nothing, and neither does a step with no linked container
    above it — such ids are absent from the result.

    An organisation the step holds itself (compared through ``key``) is never
    inherited as well: it is the step's own link. The container is still
    chosen on the stored links, so a step holding every organisation of its
    nearest linked lane inherits nothing — never the pool's instead — and is
    absent from the result.
    """
    rows = list(rows)
    containers = {bid: parent for bid, etype, parent in rows if is_lane_type(etype)}
    out: dict[str, Inherited[T]] = {}
    for bid, etype, parent in rows:
        if is_lane_type(etype) or etype in ARTEFACT_TYPES:
            continue
        source = nearest_linked_container(parent, containers, orgs_of)
        if source is None:
            continue
        own = {key(o) for o in orgs_of.get(bid, ())}
        organizations = [o for o in orgs_of[source] if key(o) not in own]
        if organizations:
            out[bid] = Inherited(source, organizations)
    return out
