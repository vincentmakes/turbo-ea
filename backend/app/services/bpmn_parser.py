"""Parse BPMN 2.0 XML and extract elements for EA cross-referencing."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import defusedxml.ElementTree as ET  # noqa: N817
from defusedxml import DefusedXmlException

from app.services.bpmn_flow_order import order_flow_nodes

BPMN_NS = "http://www.omg.org/spec/BPMN/20100524/MODEL"
# Turbo EA's own BPMN extension namespace. `turboea:processRef` on any flow
# node carries the BusinessProcess card the step links to; the modeler writes
# it through a moddle extension whose `uri` must be this exact string
# (`frontend/src/features/bpm/turboeaModdle.ts`, pinned by a test).
TURBO_NS = "http://turbo-ea.io/schema/bpmn/1.0"

# What :func:`parse_bpmn` raises on XML it cannot read: malformed XML
# (``ParseError``) or a construct defusedxml refuses (an entity, a DTD, an
# external reference). A caller that can carry on without the parse catches
# exactly these.
BPMN_PARSE_ERRORS: tuple[type[Exception], ...] = (ET.ParseError, DefusedXmlException)

# BPMN element types we extract for EA linking
EXTRACTABLE_TYPES = {
    f"{{{BPMN_NS}}}task": "task",
    f"{{{BPMN_NS}}}userTask": "userTask",
    f"{{{BPMN_NS}}}serviceTask": "serviceTask",
    f"{{{BPMN_NS}}}scriptTask": "scriptTask",
    f"{{{BPMN_NS}}}businessRuleTask": "businessRuleTask",
    f"{{{BPMN_NS}}}sendTask": "sendTask",
    f"{{{BPMN_NS}}}receiveTask": "receiveTask",
    f"{{{BPMN_NS}}}manualTask": "manualTask",
    f"{{{BPMN_NS}}}callActivity": "callActivity",
    f"{{{BPMN_NS}}}subProcess": "subProcess",
    f"{{{BPMN_NS}}}transaction": "transaction",
    f"{{{BPMN_NS}}}adHocSubProcess": "adHocSubProcess",
    f"{{{BPMN_NS}}}exclusiveGateway": "exclusiveGateway",
    f"{{{BPMN_NS}}}parallelGateway": "parallelGateway",
    f"{{{BPMN_NS}}}inclusiveGateway": "inclusiveGateway",
    f"{{{BPMN_NS}}}eventBasedGateway": "eventBasedGateway",
    f"{{{BPMN_NS}}}complexGateway": "complexGateway",
    f"{{{BPMN_NS}}}startEvent": "startEvent",
    f"{{{BPMN_NS}}}endEvent": "endEvent",
    f"{{{BPMN_NS}}}intermediateCatchEvent": "intermediateCatchEvent",
    f"{{{BPMN_NS}}}intermediateThrowEvent": "intermediateThrowEvent",
    f"{{{BPMN_NS}}}boundaryEvent": "boundaryEvent",
    f"{{{BPMN_NS}}}dataObjectReference": "dataObjectReference",
    f"{{{BPMN_NS}}}dataStoreReference": "dataStoreReference",
}

# Flow node types that can contain other flow nodes.
CONTAINER_TYPES = frozenset({"subProcess", "transaction", "adHocSubProcess"})

# Data artefacts. They are extracted so a data object drawn on the diagram can
# be linked to a DataObject card, but they are not *steps*: nothing flows into
# or out of them, so they take no part in the causal ordering and are listed
# after the last flow node instead (a data object ranked as a source would
# float to the top of every element table).
ARTEFACT_TYPES = frozenset({"dataObjectReference", "dataStoreReference"})

# Pools (`bpmn:Participant`) and lanes (`bpmn:Lane`). They are not steps: they
# are extracted into ``ParsedBpmn.lanes`` — never into ``elements``, which the
# shipped backfill migrations and ``save_diagram``'s element count read — so an
# Organization card can be linked to the swimlane itself, and every step inside
# it inherits that link (``process_lane_orgs``). They take the Organization
# link only, never one of the four single card links.
LANE_TYPES = frozenset({"participant", "lane"})


def is_lane_type(element_type: str | None) -> bool:
    """Whether a ``process_elements`` row is a pool or a lane rather than a
    step. The one predicate every guard on the four single links asks."""
    return element_type in LANE_TYPES


EVENT_TYPES = frozenset(
    {
        "startEvent",
        "endEvent",
        "intermediateCatchEvent",
        "intermediateThrowEvent",
        "boundaryEvent",
    }
)

# Element types that carry a `messageRef` directly rather than through an
# event definition.
_MESSAGE_TASK_TYPES = frozenset({"sendTask", "receiveTask"})

_EVENT_DEFINITION_SUFFIX = "EventDefinition"

# Event definitions that point at a root-level definition element via a `*Ref`
# attribute. The referenced element's `name` is what a reader calls the
# message/signal/error — the event itself is usually unnamed.
_DEFINITION_REF_ATTRS = {
    "message": "messageRef",
    "signal": "signalRef",
    "error": "errorRef",
    "escalation": "escalationRef",
}

# Root-level definition elements (children of <definitions>) that the refs
# above resolve against.
_ROOT_DEFINITION_TAGS = ("message", "signal", "error", "escalation")


@dataclass
class ExtractedElement:
    bpmn_element_id: str
    element_type: str
    name: str | None
    documentation: str | None
    lane_name: str | None
    is_automated: bool
    sequence_order: int
    # Sub-type of an event (`message`, `timer`, `signal`, `error`, `escalation`,
    # `conditional`, `link`, `compensation`, `cancel`, `terminate`) — `None` on
    # a plain event and on every non-event element.
    event_definition_type: str | None = None
    # The name of the Message / Signal / Error / Escalation the element refers
    # to, resolved from the root definitions. Also set on send/receive tasks.
    definition_name: str | None = None
    # A call activity's `calledElement` — the raw reference string. Turbo EA
    # writes the called BusinessProcess card's UUID there; a diagram imported
    # from another tool carries whatever process id that tool used. Resolving
    # it to a card needs the database, so it happens in `process_element_sync`.
    called_element: str | None = None
    # `turboea:processRef` — the BusinessProcess card any step links to, on
    # every flow node but never on a data artefact. BPMN has no native slot for
    # "this task belongs to that process", so it is a Turbo EA attribute.
    process_ref: str | None = None
    # BPMN id of the step's direct container: the lane row it sits in (the lane
    # of its enclosing sub-process for a sub-process child), else the pool of
    # its process, else ``None``. ``None`` on every data artefact. A lane with
    # no id (or a duplicate one) is not a row and is skipped here, while
    # ``lane_name`` still names it — the one case where the two differ.
    lane_element_id: str | None = None

    @property
    def process_reference(self) -> str | None:
        """The step's effective process reference: a call activity's
        ``calledElement`` when set (BPMN's own construct, what other tools
        read), else ``turboea:processRef``. The one place the rule lives."""
        return self.called_element or self.process_ref


@dataclass
class ExtractedLane:
    """A pool (``participant``) or a lane (``lane``).

    Carries the same attribute names as :class:`ExtractedElement` so the one
    upsert writes both; the step-only ones are fixed. ``lane_element_id`` is the
    BPMN id of the direct container: a lane's enclosing lane, else the pool of
    its process, else ``None`` (a pool, or a lane of a process drawn without a
    pool).
    """

    bpmn_element_id: str
    element_type: str
    name: str | None
    lane_element_id: str | None
    sequence_order: int = 0
    documentation: str | None = None
    lane_name: str | None = None
    is_automated: bool = False
    event_definition_type: str | None = None
    definition_name: str | None = None
    called_element: str | None = None
    process_ref: str | None = None

    @property
    def process_reference(self) -> str | None:
        return None


@dataclass
class ExtractedMessageFlow:
    """A message flow between two pools (or between nodes of two pools)."""

    bpmn_element_id: str
    name: str | None
    source_ref: str
    target_ref: str
    # Resolved display names: the flow node's name when the ref is a node,
    # else the participant's name, else the raw ref.
    source_name: str | None
    target_name: str | None
    sequence_order: int


@dataclass
class ParsedBpmn:
    elements: list[ExtractedElement] = field(default_factory=list)
    message_flows: list[ExtractedMessageFlow] = field(default_factory=list)
    # Pools and lanes, each pool followed by its lanes in document pre-order,
    # then the lanes of processes drawn without a pool. Never in ``elements``.
    lanes: list[ExtractedLane] = field(default_factory=list)


def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _walk_flow_nodes(
    root: Any,
) -> tuple[list[tuple[str, str, Any]], dict[str, str | None], dict[str, str | None]]:
    """Depth-first pre-order walk returning extractable nodes in document order.

    Also returns, per node, the id of the enclosing sub-process (``None`` at the
    top level) and the id of the enclosing ``bpmn:process`` (``None`` outside
    one) — ElementTree has no parent pointer, so the containment has to be
    tracked during the walk rather than recovered afterwards.

    An id seen twice wins on first occurrence. Duplicate ids are invalid BPMN
    but do occur in the wild, and the callers already upsert `ProcessElement`
    rows on `bpmn_element_id`, so first-wins is what actually gets persisted.
    """
    nodes: list[tuple[str, str, Any]] = []
    parent_of: dict[str, str | None] = {}
    process_of: dict[str, str | None] = {}
    seen: set[str] = set()
    process_tag = f"{{{BPMN_NS}}}process"

    # (element, enclosing sub-process id, enclosing process id). Children are
    # pushed reversed so they pop in document order. Iterative so deep nesting
    # can't hit the recursion limit.
    stack: list[tuple[Any, str | None, str | None]] = [(root, None, None)]
    while stack:
        elem, container, process = stack.pop()
        child_container = container
        if elem.tag == process_tag:
            process = elem.get("id") or None

        element_type = EXTRACTABLE_TYPES.get(elem.tag)
        if element_type is not None:
            elem_id = elem.get("id", "")
            if elem_id and elem_id not in seen:
                seen.add(elem_id)
                nodes.append((elem_id, element_type, elem))
                parent_of[elem_id] = container
                process_of[elem_id] = process
                if element_type in CONTAINER_TYPES:
                    child_container = elem_id

        for child in reversed(list(elem)):
            stack.append((child, child_container, process))

    return nodes, parent_of, process_of


@dataclass
class _LaneWalk:
    """What :func:`_walk_lanes` found, before containers are resolved."""

    # Pool ids in document order → (name, processRef).
    participants: dict[str, tuple[str | None, str | None]] = field(default_factory=dict)
    # Lane ids in document pre-order → (name, enclosing lane id, process id,
    # enclosing sub-process id — ``None`` for a lane of the process's own
    # lane set).
    lanes: dict[str, tuple[str | None, str | None, str | None, str | None]] = field(
        default_factory=dict
    )
    # Flow node id → the lane ROW that lists it (last wins in pre-order: the
    # innermost lane, since a child lane set follows its parent's refs). A lane
    # that is not a row is transparent here: its refs go to its container lane.
    node_lane: dict[str, str] = field(default_factory=dict)
    # Flow node id → the NAME of the innermost lane listing it, row or not
    # (``""`` for an unnamed lane). This is the Lane column, and it is what the
    # parser has always returned: a lane's ``id`` is optional in BPMN, so the
    # name must not depend on the lane being accepted as a row.
    node_lane_name: dict[str, str] = field(default_factory=dict)


def _walk_lanes(root: Any, taken: set[str]) -> _LaneWalk:
    """One iterative pre-order walk collecting pools, lanes and lane membership.

    ``taken`` holds the ids already extracted as flow nodes or artefacts; a pool
    or lane whose id collides with one of them — or with an earlier pool or lane
    — is skipped, as is one without an id. A skipped lane is *transparent* for
    containment (its child lanes and its ``flowNodeRef``s resolve to its own
    container) but still names its steps' Lane column (``node_lane_name``).
    """
    found = _LaneWalk()
    seen = set(taken)
    # Sub-processes already met: the first occurrence of an id is the one the
    # flow-node walk extracted, so a duplicate does not become a container.
    subprocesses: set[str] = set()
    participant_tag = f"{{{BPMN_NS}}}participant"
    lane_tag = f"{{{BPMN_NS}}}lane"
    process_tag = f"{{{BPMN_NS}}}process"
    ref_tag = f"{{{BPMN_NS}}}flowNodeRef"

    # (element, enclosing lane id, enclosing process id, enclosing sub-process)
    stack: list[tuple[Any, str | None, str | None, str | None]] = [(root, None, None, None)]
    while stack:
        elem, lane, process, subprocess = stack.pop()
        child_lane = lane
        child_subprocess = subprocess
        if elem.tag == process_tag:
            process = elem.get("id") or None
        elif elem.tag == participant_tag:
            pid = elem.get("id")
            if pid and pid not in seen:
                seen.add(pid)
                process_ref = elem.get("processRef")
                if process_ref is not None:
                    process_ref = process_ref.strip() or None
                found.participants[pid] = (elem.get("name"), process_ref)
        elif elem.tag == lane_tag:
            lid = elem.get("id")
            if lid and lid not in seen:
                seen.add(lid)
                found.lanes[lid] = (elem.get("name"), lane, process, subprocess)
                child_lane = lid
            # The lane's own refs: direct children only, the nested lane set's
            # refs are reached when the walk gets there (and win, being later).
            lane_name = elem.get("name", "")
            for ref in elem.findall(ref_tag):
                if ref.text and ref.text.strip():
                    node = ref.text.strip()
                    found.node_lane_name[node] = lane_name
                    if child_lane is not None:
                        found.node_lane[node] = child_lane
        elif EXTRACTABLE_TYPES.get(elem.tag) in CONTAINER_TYPES:
            # An id is always in ``taken``: the flow-node walk extracted this
            # element, or an earlier one with the same id.
            sid = elem.get("id")
            if sid and sid not in subprocesses:
                subprocesses.add(sid)
                # A sub-process's own lane set starts afresh: its lanes are
                # not children of the lane the sub-process is drawn in.
                child_subprocess = sid
                child_lane = None

        for child in reversed(list(elem)):
            stack.append((child, child_lane, process, child_subprocess))

    return found


def _resolve_lanes(
    found: _LaneWalk, first_order: int, parent_of: dict[str, str | None]
) -> tuple[list[ExtractedLane], dict[str, str]]:
    """The pool/lane rows in output order, plus ``process id → pool id``.

    Each pool is followed by its lanes in pre-order, then the lanes of a process
    no pool refers to. Two pools naming the same process: the first one wins.

    A lane's container is its parent lane; else, for a top lane of a
    sub-process's own lane set, the container of that sub-process (the lane it
    is drawn in, climbing enclosing sub-processes); else the pool of its process.
    """
    participant_of_process: dict[str, str] = {}
    for pid, (_name, process_ref) in found.participants.items():
        if process_ref is not None:
            participant_of_process.setdefault(process_ref, pid)

    def container_of(
        parent_lane: str | None, pool: str | None, subprocess: str | None
    ) -> str | None:
        if parent_lane is not None:
            return parent_lane
        if subprocess is not None:
            # Only lanes outside the sub-process may hold it: a lane of its own
            # lane set (or deeper) listing the sub-process would be a cycle.
            outside = {
                node: lane
                for node, lane in found.node_lane.items()
                if not _lane_is_inside(lane, subprocess, found, parent_of)
            }
            return _node_container(subprocess, outside, parent_of, pool)
        return pool

    rows: list[ExtractedLane] = []
    placed: set[str] = set()
    for pid, (name, process_ref) in found.participants.items():
        rows.append(ExtractedLane(pid, "participant", name, None))
        if process_ref is None or participant_of_process.get(process_ref) != pid:
            continue
        for lid, (lane_name, parent_lane, process, subprocess) in found.lanes.items():
            if process == process_ref:
                placed.add(lid)
                rows.append(
                    ExtractedLane(
                        lid, "lane", lane_name, container_of(parent_lane, pid, subprocess)
                    )
                )
    # The rest belong to a process no pool refers to, so they have no pool.
    for lid, (lane_name, parent_lane, _process, subprocess) in found.lanes.items():
        if lid not in placed:
            rows.append(
                ExtractedLane(lid, "lane", lane_name, container_of(parent_lane, None, subprocess))
            )

    for offset, row in enumerate(rows):
        row.sequence_order = first_order + offset
    return rows, participant_of_process


def _lane_is_inside(
    lane: str, subprocess: str, found: _LaneWalk, parent_of: dict[str, str | None]
) -> bool:
    """Whether ``lane`` belongs to the lane set of ``subprocess`` or of a
    sub-process nested in it.

    ``lane`` is a lane row (``node_lane`` holds rows only). Every lane of a
    lane set, nested ones included, records the sub-process whose lane set it
    is, so no climb up the lane chain is needed; ``parent_of`` points from a
    node to a sub-process extracted before it, so the climb ends.
    """
    current = found.lanes[lane][3]
    while current is not None:
        if current == subprocess:
            return True
        current = parent_of.get(current)
    return False


def _collect_edges(root: Any, known: set[str]) -> set[tuple[str, str]]:
    """Ordering constraints between extracted flow nodes.

    Both endpoints are filtered against ``known``, which silently drops the refs
    that are not orderable nodes: a dangling ref, a `dataObjectReference`, or a
    message flow that lands on a black-box `participant`. A black-box pool
    contributes no elements, so dropping the edge is correct — resolving
    `participant → processRef → its nodes` would fan one edge out into N and
    distort every rank downstream of it.
    """
    edges: set[tuple[str, str]] = set()

    for tag in ("sequenceFlow", "messageFlow"):
        for flow in root.iter(f"{{{BPMN_NS}}}{tag}"):
            source = flow.get("sourceRef")
            target = flow.get("targetRef")
            if source in known and target in known:
                edges.add((source, target))

    # A boundary event has no incoming sequence flow; without this it would rank
    # as a source and float to the very top of the table.
    for event in root.iter(f"{{{BPMN_NS}}}boundaryEvent"):
        host = event.get("attachedToRef")
        event_id = event.get("id")
        if host in known and event_id in known:
            edges.add((host, event_id))

    return edges


def _root_definition_names(root: Any) -> dict[str, str]:
    """id → display name for the root-level Message / Signal / Error /
    Escalation elements. An error without a name falls back to its code."""
    names: dict[str, str] = {}
    for tag in _ROOT_DEFINITION_TAGS:
        for elem in root.findall(f"{{{BPMN_NS}}}{tag}"):
            elem_id = elem.get("id")
            if not elem_id:
                continue
            name = elem.get("name") or (elem.get("errorCode") if tag == "error" else None)
            if name:
                names[elem_id] = name
    return names


def _event_definition(elem: Any) -> tuple[str | None, Any]:
    """The first `*EventDefinition` child of an event, as ``(type, element)``.

    ``type`` is the tag without its suffix (`messageEventDefinition` →
    `message`). A multiple-definition event is rare and reads as its first
    definition — that is also how bpmn-js picks the icon it draws.
    """
    for child in elem:
        local = _local_name(child.tag)
        if local.endswith(_EVENT_DEFINITION_SUFFIX) and child.tag.startswith(f"{{{BPMN_NS}}}"):
            return local[: -len(_EVENT_DEFINITION_SUFFIX)] or None, child
    return None, None


def _resolve_definition_name(
    element_type: str, elem: Any, definition_names: dict[str, str]
) -> tuple[str | None, str | None]:
    """``(event_definition_type, definition_name)`` for one element."""
    if element_type in _MESSAGE_TASK_TYPES:
        ref = elem.get("messageRef")
        return None, definition_names.get(ref) if ref else None

    if element_type not in EVENT_TYPES:
        return None, None

    definition_type, definition = _event_definition(elem)
    if definition_type is None:
        return None, None

    ref_attr = _DEFINITION_REF_ATTRS.get(definition_type)
    if ref_attr is not None:
        ref = definition.get(ref_attr)
        return definition_type, definition_names.get(ref) if ref else None

    if definition_type == "link":
        return definition_type, definition.get("name") or None

    return definition_type, None


def parse_bpmn(bpmn_xml: str) -> ParsedBpmn:
    """Parse BPMN 2.0 XML into flow nodes, artefacts and message flows.

    ``elements`` is ordered causally — a step follows the steps that lead to
    it — with the data artefacts appended after the last flow node, and
    `sequence_order` is the position in that list. Callers rely on both:
    `/draft-elements` returns the list verbatim, while the persisted element
    tables are re-read with `ORDER BY sequence_order`.

    ``message_flows`` is in document order; its names are resolved against the
    flow nodes first and the participants second, so a flow drawn pool-to-pool
    still reads "Customer → Company".
    """
    root = ET.fromstring(bpmn_xml)

    definition_names = _root_definition_names(root)

    nodes, parent_of, process_of = _walk_flow_nodes(root)
    found = _walk_lanes(root, {elem_id for elem_id, _, _ in nodes})
    flow_node_ids = [
        elem_id for elem_id, element_type, _ in nodes if element_type not in ARTEFACT_TYPES
    ]
    artefact_ids = [elem_id for elem_id, element_type, _ in nodes if element_type in ARTEFACT_TYPES]
    known = set(flow_node_ids)
    edges = _collect_edges(root, known)

    by_id: dict[str, ExtractedElement] = {}
    for elem_id, element_type, elem in nodes:
        name = elem.get("name")

        # Extract documentation
        doc_elem = elem.find(f"{{{BPMN_NS}}}documentation")
        documentation = doc_elem.text if doc_elem is not None and doc_elem.text else None

        # Determine if automated (serviceTask, scriptTask, businessRuleTask)
        is_automated = element_type in ("serviceTask", "scriptTask", "businessRuleTask")

        event_definition_type, definition_name = _resolve_definition_name(
            element_type, elem, definition_names
        )
        called_element = (elem.get("calledElement") or "").strip() or None
        if element_type != "callActivity":
            called_element = None
        process_ref = (elem.get(f"{{{TURBO_NS}}}processRef") or "").strip() or None
        if element_type in ARTEFACT_TYPES:
            process_ref = None

        by_id[elem_id] = ExtractedElement(
            bpmn_element_id=elem_id,
            element_type=element_type,
            name=name,
            documentation=documentation,
            lane_name=None,
            is_automated=is_automated,
            sequence_order=0,
            event_definition_type=event_definition_type,
            definition_name=definition_name,
            called_element=called_element,
            process_ref=process_ref,
        )

    ordered_ids = order_flow_nodes(flow_node_ids, edges, parent_of) + artefact_ids

    elements: list[ExtractedElement] = []
    for order, elem_id in enumerate(ordered_ids):
        element = by_id[elem_id]
        element.sequence_order = order
        elements.append(element)

    lanes, participant_of_process = _resolve_lanes(found, len(elements), parent_of)
    for element in elements:
        if element.element_type in ARTEFACT_TYPES:
            # Not a step: no container. Its Lane column is what it always was,
            # the lane listing it directly (none, in a valid diagram).
            element.lane_name = found.node_lane_name.get(element.bpmn_element_id)
            continue
        element.lane_element_id = _node_container(
            element.bpmn_element_id,
            found.node_lane,
            parent_of,
            _pool_of(process_of.get(element.bpmn_element_id), participant_of_process),
        )
        # The Lane column: the innermost lane listing the node, climbing to its
        # enclosing sub-process when the node itself is not listed. It names
        # the same lane as ``lane_element_id`` except when that lane is not a
        # row (no id, or a duplicate id): the step then inherits from the
        # lane's container but keeps the lane's own name. An unnamed lane
        # reads "".
        element.lane_name = _node_lane_name(
            element.bpmn_element_id, found.node_lane_name, parent_of
        )

    return ParsedBpmn(
        elements=elements,
        message_flows=_collect_message_flows(root, by_id),
        lanes=lanes,
    )


def _pool_of(process: str | None, participant_of_process: dict[str, str]) -> str | None:
    """The pool drawing ``process``, else ``None``."""
    if process is None:
        return None
    return participant_of_process.get(process)


def _node_container(
    node_id: str,
    node_lane: dict[str, str],
    parent_of: dict[str, str | None],
    pool: str | None,
) -> str | None:
    """The BPMN id of a flow node's direct container.

    Climbs the sub-process chain from the node itself and takes the first lane
    that lists one of them (a sub-process child sits in its sub-process's lane),
    else ``pool`` (the pool of the node's process, or ``None``).

    No cycle guard: ``parent_of`` comes from XML nesting, and a node's parent is
    always a sub-process extracted before it (``_walk_flow_nodes``).
    """
    current: str | None = node_id
    while current is not None:
        lane = node_lane.get(current)
        if lane is not None:
            return lane
        current = parent_of.get(current)
    return pool


def _node_lane_name(
    node_id: str, node_lane_name: dict[str, str], parent_of: dict[str, str | None]
) -> str | None:
    """The name of the innermost lane listing the node, or its nearest
    enclosing sub-process when the node itself is listed nowhere. Acyclic, as
    in :func:`_node_container`."""
    current: str | None = node_id
    while current is not None:
        name = node_lane_name.get(current)
        if name is not None:
            return name
        current = parent_of.get(current)
    return None


def _collect_message_flows(
    root: Any, by_id: dict[str, ExtractedElement]
) -> list[ExtractedMessageFlow]:
    participant_names: dict[str, str] = {}
    for participant in root.iter(f"{{{BPMN_NS}}}participant"):
        pid = participant.get("id")
        if pid:
            participant_names[pid] = participant.get("name") or ""

    def resolve(ref: str | None) -> str | None:
        if not ref:
            return None
        element = by_id.get(ref)
        if element is not None:
            return element.name or None
        return participant_names.get(ref) or None

    flows: list[ExtractedMessageFlow] = []
    seen: set[str] = set()
    for flow in root.iter(f"{{{BPMN_NS}}}messageFlow"):
        flow_id = flow.get("id", "")
        source = flow.get("sourceRef")
        target = flow.get("targetRef")
        if not flow_id or flow_id in seen or not source or not target:
            continue
        seen.add(flow_id)
        flows.append(
            ExtractedMessageFlow(
                bpmn_element_id=flow_id,
                name=flow.get("name") or None,
                source_ref=source,
                target_ref=target,
                source_name=resolve(source),
                target_name=resolve(target),
                sequence_order=len(flows),
            )
        )
    return flows


def parse_bpmn_xml(bpmn_xml: str) -> list[ExtractedElement]:
    """Parse BPMN 2.0 XML and return extracted elements in process-flow order.

    Thin wrapper over :func:`parse_bpmn` kept for the callers (and the
    backfill migrations) that only need the element list.
    """
    return parse_bpmn(bpmn_xml).elements
