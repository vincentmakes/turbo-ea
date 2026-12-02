"""Unit tests for the BPMN 2.0 XML parser.

These tests do NOT require a database — they test pure XML parsing only.
"""

from __future__ import annotations

import pathlib

import pytest

from app.services.bpmn_parser import (
    LANE_TYPES,
    TURBO_NS,
    is_lane_type,
    parse_bpmn,
    parse_bpmn_xml,
)

# ---------------------------------------------------------------------------
# Sample BPMN XML fixtures
# ---------------------------------------------------------------------------

MINIMAL_BPMN = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
             id="definitions_1">
  <process id="Process_1" isExecutable="false">
    <startEvent id="start_1" name="Start" />
    <endEvent id="end_1" name="End" />
  </process>
</definitions>
"""

TASKS_BPMN = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
             id="definitions_1">
  <process id="Process_1" isExecutable="false">
    <task id="task_1" name="Review Request" />
    <userTask id="ut_1" name="Approve Order" />
    <serviceTask id="st_1" name="Send Email" />
    <scriptTask id="sct_1" name="Run Script" />
    <businessRuleTask id="brt_1" name="Check Policy" />
    <sendTask id="send_1" name="Notify" />
    <receiveTask id="recv_1" name="Wait for Response" />
    <manualTask id="man_1" name="Physical Check" />
  </process>
</definitions>
"""

GATEWAYS_BPMN = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
             id="definitions_1">
  <process id="Process_1" isExecutable="false">
    <exclusiveGateway id="gw_exc" name="Is Approved?" />
    <parallelGateway id="gw_par" name="Split" />
    <inclusiveGateway id="gw_inc" name="Options" />
    <eventBasedGateway id="gw_evt" name="Wait" />
  </process>
</definitions>
"""

LANES_BPMN = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
             id="definitions_1">
  <process id="Process_1" isExecutable="false">
    <laneSet id="ls_1">
      <lane id="lane_mgr" name="Manager">
        <flowNodeRef>task_approve</flowNodeRef>
      </lane>
      <lane id="lane_sys" name="System">
        <flowNodeRef>st_send</flowNodeRef>
      </lane>
    </laneSet>
    <task id="task_approve" name="Approve" />
    <serviceTask id="st_send" name="Send Notification" />
    <task id="task_unassigned" name="Unassigned Task" />
  </process>
</definitions>
"""

DOCUMENTATION_BPMN = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
             id="definitions_1">
  <process id="Process_1" isExecutable="false">
    <task id="task_doc" name="Documented Task">
      <documentation>This task does important work.</documentation>
    </task>
    <task id="task_nodoc" name="Undocumented Task" />
  </process>
</definitions>
"""

# Two-pool purchase-request model from issue #978. Mixed task types, a message
# flow in each direction, an exclusive gateway and a rework loop — and the
# elements are declared in an order that is neither flow order nor type order.
FLOW_ORDER_BPMN = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="definitions_1">
  <collaboration id="Collab_1">
    <participant id="Part_Req" name="Requester" processRef="Process_Req" />
    <participant id="Part_Proc" name="Procurement Officer" processRef="Process_Proc" />
    <messageFlow id="MF_1" sourceRef="Task_Submit" targetRef="Start_Received" />
    <messageFlow id="MF_2" sourceRef="Task_SendApproval" targetRef="Task_ReceiveApproval" />
  </collaboration>
  <process id="Process_Req" isExecutable="false">
    <laneSet id="ls_req">
      <lane id="Lane_Req" name="Requester">
        <flowNodeRef>Start_Need</flowNodeRef>
        <flowNodeRef>Task_Discuss</flowNodeRef>
        <flowNodeRef>Task_Create</flowNodeRef>
        <flowNodeRef>Task_Submit</flowNodeRef>
        <flowNodeRef>Task_ReceiveApproval</flowNodeRef>
        <flowNodeRef>End_RequestCompleted</flowNodeRef>
      </lane>
    </laneSet>
    <startEvent id="Start_Need" name="Need identified" />
    <manualTask id="Task_Discuss" name="Discuss purchasing need" />
    <userTask id="Task_Create" name="Create purchase request" />
    <sendTask id="Task_Submit" name="Submit purchase request" />
    <receiveTask id="Task_ReceiveApproval" name="Receive approval" />
    <endEvent id="End_RequestCompleted" name="Request completed" />
    <sequenceFlow id="sf_r1" sourceRef="Start_Need" targetRef="Task_Discuss" />
    <sequenceFlow id="sf_r2" sourceRef="Task_Discuss" targetRef="Task_Create" />
    <sequenceFlow id="sf_r3" sourceRef="Task_Create" targetRef="Task_Submit" />
    <sequenceFlow id="sf_r4" sourceRef="Task_Submit" targetRef="Task_ReceiveApproval" />
    <sequenceFlow id="sf_r5" sourceRef="Task_ReceiveApproval" targetRef="End_RequestCompleted" />
  </process>
  <process id="Process_Proc" isExecutable="false">
    <laneSet id="ls_proc">
      <lane id="Lane_Proc" name="Procurement Officer">
        <flowNodeRef>Start_Received</flowNodeRef>
        <flowNodeRef>Task_Review</flowNodeRef>
        <flowNodeRef>GW_Acceptable</flowNodeRef>
        <flowNodeRef>Task_SendApproval</flowNodeRef>
        <flowNodeRef>End_ProcessingCompleted</flowNodeRef>
        <flowNodeRef>Task_Rework</flowNodeRef>
      </lane>
    </laneSet>
    <startEvent id="Start_Received" name="Purchase request received" />
    <userTask id="Task_Review" name="Review purchase request" />
    <exclusiveGateway id="GW_Acceptable" name="Request acceptable?" />
    <sendTask id="Task_SendApproval" name="Send approval" />
    <endEvent id="End_ProcessingCompleted" name="Processing completed" />
    <manualTask id="Task_Rework" name="Rework assessment" />
    <sequenceFlow id="sf_p1" sourceRef="Start_Received" targetRef="Task_Review" />
    <sequenceFlow id="sf_p2" sourceRef="Task_Review" targetRef="GW_Acceptable" />
    <sequenceFlow id="sf_p3" sourceRef="GW_Acceptable" targetRef="Task_SendApproval" />
    <sequenceFlow id="sf_p4" sourceRef="GW_Acceptable" targetRef="Task_Rework" />
    <sequenceFlow id="sf_p5" sourceRef="Task_Rework" targetRef="Task_Review" />
    <sequenceFlow id="sf_p6" sourceRef="Task_SendApproval" targetRef="End_ProcessingCompleted" />
  </process>
</definitions>
"""

# The order the reporter expects, and the one the process actually reads in.
FLOW_ORDER_EXPECTED = [
    "Need identified",
    "Discuss purchasing need",
    "Create purchase request",
    "Submit purchase request",
    "Purchase request received",
    "Review purchase request",
    "Request acceptable?",
    "Rework assessment",
    "Send approval",
    "Receive approval",
    "Processing completed",
    "Request completed",
]

SCRAMBLED_LINEAR_BPMN = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="Process_1" isExecutable="false">
    <endEvent id="e_end" name="End" />
    <sendTask id="t_notify" name="Notify" />
    <userTask id="t_approve" name="Approve" />
    <manualTask id="t_collect" name="Collect" />
    <startEvent id="e_start" name="Start" />
    <sequenceFlow id="f1" sourceRef="e_start" targetRef="t_collect" />
    <sequenceFlow id="f2" sourceRef="t_collect" targetRef="t_approve" />
    <sequenceFlow id="f3" sourceRef="t_approve" targetRef="t_notify" />
    <sequenceFlow id="f4" sourceRef="t_notify" targetRef="e_end" />
  </process>
</definitions>
"""

SUBPROCESS_FLOW_BPMN = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="Process_1" isExecutable="false">
    <task id="before" name="Before" />
    <subProcess id="sub" name="Sub Process">
      <task id="inner_1" name="Inner One" />
      <task id="inner_2" name="Inner Two" />
      <sequenceFlow id="fi" sourceRef="inner_1" targetRef="inner_2" />
    </subProcess>
    <task id="after" name="After" />
    <sequenceFlow id="f1" sourceRef="before" targetRef="sub" />
    <sequenceFlow id="f2" sourceRef="sub" targetRef="after" />
  </process>
</definitions>
"""


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------


class TestParseMinimal:
    def test_extracts_start_and_end_events(self):
        elements = parse_bpmn_xml(MINIMAL_BPMN)
        types = {e.element_type for e in elements}
        assert "startEvent" in types
        assert "endEvent" in types

    def test_element_count(self):
        elements = parse_bpmn_xml(MINIMAL_BPMN)
        assert len(elements) == 2

    def test_names_populated(self):
        elements = parse_bpmn_xml(MINIMAL_BPMN)
        names = {e.name for e in elements}
        assert "Start" in names
        assert "End" in names

    def test_events_not_automated(self):
        elements = parse_bpmn_xml(MINIMAL_BPMN)
        for e in elements:
            assert e.is_automated is False


class TestParseTasks:
    def test_extracts_all_task_types(self):
        elements = parse_bpmn_xml(TASKS_BPMN)
        types = {e.element_type for e in elements}
        assert "task" in types
        assert "userTask" in types
        assert "serviceTask" in types
        assert "scriptTask" in types
        assert "businessRuleTask" in types
        assert "sendTask" in types
        assert "receiveTask" in types
        assert "manualTask" in types

    def test_automation_flags(self):
        elements = parse_bpmn_xml(TASKS_BPMN)
        by_id = {e.bpmn_element_id: e for e in elements}
        # Automated types
        assert by_id["st_1"].is_automated is True
        assert by_id["sct_1"].is_automated is True
        assert by_id["brt_1"].is_automated is True
        # Non-automated types
        assert by_id["task_1"].is_automated is False
        assert by_id["ut_1"].is_automated is False
        assert by_id["send_1"].is_automated is False
        assert by_id["man_1"].is_automated is False


class TestParseGateways:
    def test_extracts_all_gateway_types(self):
        elements = parse_bpmn_xml(GATEWAYS_BPMN)
        types = {e.element_type for e in elements}
        assert "exclusiveGateway" in types
        assert "parallelGateway" in types
        assert "inclusiveGateway" in types
        assert "eventBasedGateway" in types

    def test_gateway_names(self):
        elements = parse_bpmn_xml(GATEWAYS_BPMN)
        by_id = {e.bpmn_element_id: e for e in elements}
        assert by_id["gw_exc"].name == "Is Approved?"
        assert by_id["gw_par"].name == "Split"


class TestParseLanes:
    def test_lane_assignment(self):
        elements = parse_bpmn_xml(LANES_BPMN)
        by_id = {e.bpmn_element_id: e for e in elements}
        assert by_id["task_approve"].lane_name == "Manager"
        assert by_id["st_send"].lane_name == "System"

    def test_element_not_in_lane(self):
        elements = parse_bpmn_xml(LANES_BPMN)
        by_id = {e.bpmn_element_id: e for e in elements}
        assert by_id["task_unassigned"].lane_name is None


class TestParseDocumentation:
    def test_documentation_extracted(self):
        elements = parse_bpmn_xml(DOCUMENTATION_BPMN)
        by_id = {e.bpmn_element_id: e for e in elements}
        assert by_id["task_doc"].documentation == "This task does important work."

    def test_no_documentation_is_none(self):
        elements = parse_bpmn_xml(DOCUMENTATION_BPMN)
        by_id = {e.bpmn_element_id: e for e in elements}
        assert by_id["task_nodoc"].documentation is None


class TestSequenceOrder:
    def test_order_is_contiguous_from_zero(self):
        # Deliberately stricter than «monotonic and unique», which the old
        # type-grouped counter also satisfied. Contiguity is what the `#`
        # column and `ORDER BY sequence_order` actually depend on.
        elements = parse_bpmn_xml(TASKS_BPMN)
        orders = [e.sequence_order for e in elements]
        assert orders == list(range(len(elements)))

    def test_sequence_order_matches_list_position(self):
        # `/draft-elements` returns the parser's list verbatim while the
        # persisted tables are re-read with ORDER BY sequence_order. The two
        # only agree while this invariant holds.
        elements = parse_bpmn_xml(FLOW_ORDER_BPMN)
        for position, element in enumerate(elements):
            assert element.sequence_order == position


class TestEdgeCases:
    def test_empty_process(self):
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="Process_1" isExecutable="false" />
</definitions>
"""
        elements = parse_bpmn_xml(xml)
        assert elements == []

    def test_element_without_id_is_skipped(self):
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="Process_1" isExecutable="false">
    <task name="No ID" />
    <task id="has_id" name="Has ID" />
  </process>
</definitions>
"""
        elements = parse_bpmn_xml(xml)
        assert len(elements) == 1
        assert elements[0].bpmn_element_id == "has_id"

    def test_element_without_name(self):
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="Process_1" isExecutable="false">
    <task id="nameless" />
  </process>
</definitions>
"""
        elements = parse_bpmn_xml(xml)
        assert len(elements) == 1
        assert elements[0].name is None

    def test_malformed_xml_raises(self):
        with pytest.raises(Exception):
            parse_bpmn_xml("this is not xml")

    def test_subprocess_extracted(self):
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="Process_1" isExecutable="false">
    <subProcess id="sub_1" name="Sub Process" />
    <callActivity id="call_1" name="Call Activity" />
  </process>
</definitions>
"""
        elements = parse_bpmn_xml(xml)
        types = {e.element_type for e in elements}
        assert "subProcess" in types
        assert "callActivity" in types

    def test_intermediate_events(self):
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="Process_1" isExecutable="false">
    <intermediateCatchEvent id="ice_1" name="Timer" />
    <intermediateThrowEvent id="ite_1" name="Signal" />
    <boundaryEvent id="be_1" name="Error" />
  </process>
</definitions>
"""
        elements = parse_bpmn_xml(xml)
        types = {e.element_type for e in elements}
        assert "intermediateCatchEvent" in types
        assert "intermediateThrowEvent" in types
        assert "boundaryEvent" in types


class TestFlowOrder:
    """Regression tests for issue #978 — `sequence_order` follows the process,
    not the element-type table."""

    def test_two_pool_model_matches_expected_reading_order(self):
        elements = parse_bpmn_xml(FLOW_ORDER_BPMN)
        assert [e.name for e in elements] == FLOW_ORDER_EXPECTED

    def test_start_event_comes_first_not_last(self):
        # The symptom the issue leads with: iterating EXTRACTABLE_TYPES put
        # every task ahead of the start event that begins the process.
        elements = parse_bpmn_xml(FLOW_ORDER_BPMN)
        assert elements[0].element_type == "startEvent"
        assert elements[-1].element_type == "endEvent"

    def test_flow_beats_both_document_and_type_order(self):
        elements = parse_bpmn_xml(SCRAMBLED_LINEAR_BPMN)
        assert [e.name for e in elements] == ["Start", "Collect", "Approve", "Notify", "End"]

    def test_no_sequence_flows_degrades_to_document_order(self):
        # TASKS_BPMN has no connections at all, so there is no causal
        # information to use — document order is the honest fallback, and it is
        # still an improvement on grouping by element type.
        elements = parse_bpmn_xml(TASKS_BPMN)
        assert [e.bpmn_element_id for e in elements] == [
            "task_1",
            "ut_1",
            "st_1",
            "sct_1",
            "brt_1",
            "send_1",
            "recv_1",
            "man_1",
        ]

    def test_loop_does_not_strand_downstream_elements(self):
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="Process_1" isExecutable="false">
    <task id="a" /><task id="b" /><task id="c" /><task id="d" />
    <sequenceFlow id="f1" sourceRef="a" targetRef="b" />
    <sequenceFlow id="f2" sourceRef="b" targetRef="c" />
    <sequenceFlow id="f3" sourceRef="c" targetRef="b" />
    <sequenceFlow id="f4" sourceRef="c" targetRef="d" />
  </process>
</definitions>
"""
        assert [e.bpmn_element_id for e in parse_bpmn_xml(xml)] == ["a", "b", "c", "d"]

    def test_subprocess_children_follow_their_parent(self):
        elements = parse_bpmn_xml(SUBPROCESS_FLOW_BPMN)
        assert [e.bpmn_element_id for e in elements] == [
            "before",
            "sub",
            "inner_1",
            "inner_2",
            "after",
        ]

    def test_nested_subprocess_bodies_stay_contiguous(self):
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="Process_1" isExecutable="false">
    <task id="before" />
    <subProcess id="outer">
      <task id="o1" />
      <subProcess id="inner">
        <task id="i1" /><task id="i2" />
        <sequenceFlow id="fi" sourceRef="i1" targetRef="i2" />
      </subProcess>
      <sequenceFlow id="fo" sourceRef="o1" targetRef="inner" />
    </subProcess>
    <task id="after" />
    <sequenceFlow id="f1" sourceRef="before" targetRef="outer" />
    <sequenceFlow id="f2" sourceRef="outer" targetRef="after" />
  </process>
</definitions>
"""
        assert [e.bpmn_element_id for e in parse_bpmn_xml(xml)] == [
            "before",
            "outer",
            "o1",
            "inner",
            "i1",
            "i2",
            "after",
        ]

    def test_boundary_event_follows_the_activity_it_is_attached_to(self):
        # A boundary event has no incoming sequence flow. Without the
        # attachedToRef edge it ranks as a source and floats to the top.
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="Process_1" isExecutable="false">
    <startEvent id="start" />
    <boundaryEvent id="timeout" attachedToRef="work" />
    <task id="work" />
    <task id="escalate" />
    <endEvent id="done" />
    <sequenceFlow id="f1" sourceRef="start" targetRef="work" />
    <sequenceFlow id="f2" sourceRef="work" targetRef="done" />
    <sequenceFlow id="f3" sourceRef="timeout" targetRef="escalate" />
  </process>
</definitions>
"""
        order = [e.bpmn_element_id for e in parse_bpmn_xml(xml)]
        assert order.index("timeout") > order.index("work")
        assert order.index("escalate") > order.index("timeout")

    def test_unrelated_processes_stay_in_blocks(self):
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="P1" isExecutable="false">
    <task id="p1a" /><task id="p1b" />
    <sequenceFlow id="f1" sourceRef="p1a" targetRef="p1b" />
  </process>
  <process id="P2" isExecutable="false">
    <task id="p2a" /><task id="p2b" />
    <sequenceFlow id="f2" sourceRef="p2a" targetRef="p2b" />
  </process>
</definitions>
"""
        assert [e.bpmn_element_id for e in parse_bpmn_xml(xml)] == ["p1a", "p1b", "p2a", "p2b"]

    def test_deterministic_across_parses(self):
        first = [e.bpmn_element_id for e in parse_bpmn_xml(FLOW_ORDER_BPMN)]
        second = [e.bpmn_element_id for e in parse_bpmn_xml(FLOW_ORDER_BPMN)]
        assert first == second

    def test_lane_and_documentation_survive_reordering(self):
        by_id = {e.bpmn_element_id: e for e in parse_bpmn_xml(FLOW_ORDER_BPMN)}
        assert by_id["Start_Need"].lane_name == "Requester"
        assert by_id["Task_Review"].lane_name == "Procurement Officer"


class TestFlowOrderRobustness:
    """Malformed or exotic references must never raise — the parser runs on
    whatever a third-party modeller produced."""

    def test_dangling_and_non_node_refs_are_ignored(self):
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="Process_1" isExecutable="false">
    <task id="a" /><task id="b" />
    <dataObjectReference id="dor" />
    <sequenceFlow id="f1" sourceRef="a" targetRef="dor" />
    <sequenceFlow id="f2" sourceRef="ghost" targetRef="b" />
    <sequenceFlow id="f3" sourceRef="a" targetRef="b" />
  </process>
</definitions>
"""
        # The data object is extracted (it can be linked to a DataObject card)
        # but it is an artefact, not a step: it lands after the flow nodes and
        # the sequence flow pointing at it is not an ordering constraint.
        assert [e.bpmn_element_id for e in parse_bpmn_xml(xml)] == ["a", "b", "dor"]

    def test_self_loop_does_not_raise(self):
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="Process_1" isExecutable="false">
    <task id="a" /><task id="b" />
    <sequenceFlow id="f1" sourceRef="a" targetRef="a" />
    <sequenceFlow id="f2" sourceRef="a" targetRef="b" />
  </process>
</definitions>
"""
        assert [e.bpmn_element_id for e in parse_bpmn_xml(xml)] == ["a", "b"]

    def test_duplicate_sequence_flows_change_nothing(self):
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="Process_1" isExecutable="false">
    <task id="b" /><task id="a" />
    <sequenceFlow id="f1" sourceRef="a" targetRef="b" />
    <sequenceFlow id="f2" sourceRef="a" targetRef="b" />
  </process>
</definitions>
"""
        assert [e.bpmn_element_id for e in parse_bpmn_xml(xml)] == ["a", "b"]

    def test_message_flow_to_a_black_box_pool_is_dropped(self):
        # A black-box participant contributes no elements, so there is nothing
        # to order it against — the edge is simply not a constraint.
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <collaboration id="c1">
    <participant id="Participant_2" name="Supplier" />
    <messageFlow id="mf1" sourceRef="a" targetRef="Participant_2" />
  </collaboration>
  <process id="Process_1" isExecutable="false">
    <task id="a" /><task id="b" />
    <sequenceFlow id="f1" sourceRef="a" targetRef="b" />
  </process>
</definitions>
"""
        assert [e.bpmn_element_id for e in parse_bpmn_xml(xml)] == ["a", "b"]

    def test_duplicate_element_ids_keep_the_first_occurrence(self):
        # Invalid BPMN, but it happens. The persistence layer upserts on
        # bpmn_element_id, so first-wins is what would be stored anyway.
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="Process_1" isExecutable="false">
    <task id="dup" name="First" />
    <task id="dup" name="Second" />
  </process>
</definitions>
"""
        elements = parse_bpmn_xml(xml)
        assert len(elements) == 1
        assert elements[0].name == "First"

    def test_long_chain_does_not_hit_the_recursion_limit(self):
        size = 2000
        nodes = "".join(f'<task id="t{i}" />' for i in range(size))
        flows = "".join(
            f'<sequenceFlow id="f{i}" sourceRef="t{i}" targetRef="t{i + 1}" />'
            for i in range(size - 1)
        )
        xml = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">'
            f'<process id="Process_1" isExecutable="false">{nodes}{flows}</process>'
            "</definitions>"
        )
        elements = parse_bpmn_xml(xml)
        assert len(elements) == size
        assert elements[0].bpmn_element_id == "t0"
        assert elements[-1].bpmn_element_id == f"t{size - 1}"


# ---------------------------------------------------------------------------
# Event definitions, data artefacts and message flows
# ---------------------------------------------------------------------------

COLLABORATION_BPMN = (
    pathlib.Path(__file__).resolve().parents[2] / "bpmn_templates" / "collaboration.bpmn"
).read_text()


class TestEventDefinitions:
    def test_plain_events_have_no_definition(self):
        elements = {e.bpmn_element_id: e for e in parse_bpmn_xml(MINIMAL_BPMN)}
        assert elements["start_1"].event_definition_type is None
        assert elements["start_1"].definition_name is None

    def test_message_event_resolves_the_root_message_name(self):
        elements = {e.bpmn_element_id: e for e in parse_bpmn_xml(COLLABORATION_BPMN)}
        start = elements["StartEvent_RequestReceived"]
        assert start.element_type == "startEvent"
        assert start.event_definition_type == "message"
        assert start.definition_name == "Request"
        end = elements["EndEvent_Confirmed"]
        assert end.event_definition_type == "message"
        assert end.definition_name == "Confirmation"

    def test_send_and_receive_tasks_resolve_their_message(self):
        elements = {e.bpmn_element_id: e for e in parse_bpmn_xml(COLLABORATION_BPMN)}
        assert elements["Task_SendRequest"].definition_name == "Request"
        assert elements["Task_SendRequest"].event_definition_type is None
        assert elements["Task_ReceiveConfirmation"].definition_name == "Confirmation"

    def test_every_definition_kind(self):
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <signal id="sig_1" name="Shutdown" />
  <error id="err_1" errorCode="E42" />
  <escalation id="esc_1" name="Manager" />
  <process id="Process_1" isExecutable="false">
    <startEvent id="s_timer"><timerEventDefinition id="td" /></startEvent>
    <intermediateCatchEvent id="ice_signal">
      <signalEventDefinition id="sd" signalRef="sig_1" />
    </intermediateCatchEvent>
    <intermediateThrowEvent id="ite_link">
      <linkEventDefinition id="ld" name="To page 2" />
    </intermediateThrowEvent>
    <intermediateThrowEvent id="ite_esc">
      <escalationEventDefinition id="ed" escalationRef="esc_1" />
    </intermediateThrowEvent>
    <intermediateCatchEvent id="ice_cond">
      <conditionalEventDefinition id="cd"><condition>x</condition></conditionalEventDefinition>
    </intermediateCatchEvent>
    <task id="t1" />
    <boundaryEvent id="be_error" attachedToRef="t1">
      <errorEventDefinition id="eed" errorRef="err_1" />
    </boundaryEvent>
    <boundaryEvent id="be_comp" attachedToRef="t1">
      <compensateEventDefinition id="ced" />
    </boundaryEvent>
    <endEvent id="e_term"><terminateEventDefinition id="tmd" /></endEvent>
    <endEvent id="e_cancel"><cancelEventDefinition id="cnd" /></endEvent>
    <endEvent id="e_msg_unresolved">
      <messageEventDefinition id="md" messageRef="ghost" />
    </endEvent>
  </process>
</definitions>
"""
        elements = {e.bpmn_element_id: e for e in parse_bpmn_xml(xml)}
        assert (elements["s_timer"].event_definition_type, elements["s_timer"].definition_name) == (
            "timer",
            None,
        )
        assert elements["ice_signal"].event_definition_type == "signal"
        assert elements["ice_signal"].definition_name == "Shutdown"
        assert elements["ite_link"].event_definition_type == "link"
        assert elements["ite_link"].definition_name == "To page 2"
        assert elements["ite_esc"].event_definition_type == "escalation"
        assert elements["ite_esc"].definition_name == "Manager"
        assert elements["ice_cond"].event_definition_type == "conditional"
        # An error without a name is known by its code.
        assert elements["be_error"].event_definition_type == "error"
        assert elements["be_error"].definition_name == "E42"
        assert elements["be_comp"].event_definition_type == "compensate"
        assert elements["e_term"].event_definition_type == "terminate"
        assert elements["e_cancel"].event_definition_type == "cancel"
        # A dangling ref keeps the type but yields no name — never raises.
        assert elements["e_msg_unresolved"].event_definition_type == "message"
        assert elements["e_msg_unresolved"].definition_name is None

    def test_non_event_elements_never_carry_a_definition(self):
        for e in parse_bpmn_xml(TASKS_BPMN) + parse_bpmn_xml(GATEWAYS_BPMN):
            assert e.event_definition_type is None


class TestArtefacts:
    def test_data_objects_and_stores_are_extracted_after_the_flow(self):
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="Process_1" isExecutable="false">
    <dataStoreReference id="ds" name="CRM" />
    <startEvent id="s" />
    <dataObjectReference id="do" name="Order" dataObjectRef="do_1">
      <documentation>The order record</documentation>
    </dataObjectReference>
    <dataObject id="do_1" />
    <task id="t" />
    <endEvent id="e" />
    <sequenceFlow id="f1" sourceRef="s" targetRef="t" />
    <sequenceFlow id="f2" sourceRef="t" targetRef="e" />
  </process>
</definitions>
"""
        elements = parse_bpmn_xml(xml)
        assert [e.bpmn_element_id for e in elements] == ["s", "t", "e", "ds", "do"]
        assert [e.sequence_order for e in elements] == [0, 1, 2, 3, 4]
        by_id = {e.bpmn_element_id: e for e in elements}
        assert by_id["ds"].element_type == "dataStoreReference"
        assert by_id["do"].element_type == "dataObjectReference"
        assert by_id["do"].documentation == "The order record"
        assert by_id["do"].is_automated is False

    def test_transaction_and_ad_hoc_sub_process_are_containers(self):
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="Process_1" isExecutable="false">
    <transaction id="tx" name="Book trip">
      <task id="inner" name="Reserve" />
    </transaction>
    <adHocSubProcess id="adhoc"><task id="inner2" /></adHocSubProcess>
    <complexGateway id="cg" />
  </process>
</definitions>
"""
        elements = parse_bpmn_xml(xml)
        assert [e.bpmn_element_id for e in elements] == ["tx", "inner", "adhoc", "inner2", "cg"]
        assert elements[0].element_type == "transaction"
        assert elements[2].element_type == "adHocSubProcess"
        assert elements[4].element_type == "complexGateway"


class TestCallActivities:
    def test_called_element_is_kept_on_call_activities_only(self):
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <process id="Process_1" isExecutable="false">
    <callActivity id="ca" name="Credit check" calledElement="  Process_Credit  " />
    <callActivity id="ca_empty" name="Unlinked" calledElement="" />
    <callActivity id="ca_none" name="Also unlinked" />
    <task id="t" name="Not a call" />
  </process>
</definitions>
"""
        by_id = {e.bpmn_element_id: e for e in parse_bpmn_xml(xml)}
        assert by_id["ca"].called_element == "Process_Credit"
        assert by_id["ca_empty"].called_element is None
        assert by_id["ca_none"].called_element is None
        assert by_id["t"].called_element is None


class TestProcessRef:
    """`turboea:processRef` — the process link any step may carry."""

    XML = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
             xmlns:turboea="http://turbo-ea.io/schema/bpmn/1.0" id="d1">
  <process id="Process_1" isExecutable="false">
    <startEvent id="s" turboea:processRef=" ev-ref " />
    <userTask id="t" name="Task" turboea:processRef="task-ref" />
    <exclusiveGateway id="g" turboea:processRef="gw-ref" />
    <callActivity id="both" calledElement="Process_X" turboea:processRef="pr-ref" />
    <callActivity id="only_ref" turboea:processRef="pr-only" />
    <dataObjectReference id="do" dataObjectRef="do_1" turboea:processRef="ignored" />
    <dataObject id="do_1" />
    <task id="plain" />
  </process>
</definitions>
"""

    def test_is_read_on_every_flow_node_but_never_on_an_artefact(self):
        by_id = {e.bpmn_element_id: e for e in parse_bpmn_xml(self.XML)}
        assert by_id["s"].process_ref == "ev-ref"
        assert by_id["t"].process_ref == "task-ref"
        assert by_id["g"].process_ref == "gw-ref"
        assert by_id["do"].process_ref is None
        assert by_id["plain"].process_ref is None
        # calledElement stays call-activity-only.
        assert by_id["t"].called_element is None

    def test_effective_reference_prefers_a_call_activity_called_element(self):
        by_id = {e.bpmn_element_id: e for e in parse_bpmn_xml(self.XML)}
        assert by_id["both"].process_reference == "Process_X"
        assert by_id["only_ref"].process_reference == "pr-only"
        assert by_id["t"].process_reference == "task-ref"
        assert by_id["plain"].process_reference is None
        assert by_id["do"].process_reference is None

    def test_namespace_matches_the_modeler_extension(self):
        """The frontend moddle descriptor's `uri` must be this exact string,
        or the attribute the modeler writes is invisible to the parser."""
        descriptor = (
            pathlib.Path(__file__).resolve().parents[3]
            / "frontend/src/features/bpm/turboeaModdle.ts"
        )
        assert f'"{TURBO_NS}"' in descriptor.read_text(encoding="utf-8")


class TestMessageFlows:
    def test_collaboration_template_message_flows(self):
        parsed = parse_bpmn(COLLABORATION_BPMN)
        assert [f.bpmn_element_id for f in parsed.message_flows] == [
            "MessageFlow_Request",
            "MessageFlow_Confirmation",
        ]
        request = parsed.message_flows[0]
        assert request.name == "Request"
        assert request.source_ref == "Task_SendRequest"
        assert request.target_ref == "StartEvent_RequestReceived"
        assert request.source_name == "Send request"
        assert request.target_name == "Request received"
        assert request.sequence_order == 0
        assert parsed.message_flows[1].sequence_order == 1
        # The artefact in the template lands last.
        assert parsed.elements[-1].element_type == "dataObjectReference"
        assert parsed.elements[-1].name == "Request record"

    def test_pool_level_flow_resolves_the_participant_name(self):
        xml = """\
<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="d1">
  <collaboration id="c1">
    <participant id="P_Supplier" name="Supplier" />
    <participant id="P_Us" name="Us" processRef="Process_1" />
    <messageFlow id="mf1" name="Order" sourceRef="a" targetRef="P_Supplier" />
    <messageFlow id="mf2" sourceRef="P_Supplier" targetRef="P_Us" />
    <messageFlow id="mf_dangling" sourceRef="a" />
  </collaboration>
  <process id="Process_1" isExecutable="false">
    <task id="a" name="Place order" /><task id="b" />
    <sequenceFlow id="f1" sourceRef="a" targetRef="b" />
  </process>
</definitions>
"""
        parsed = parse_bpmn(xml)
        # Ordering is untouched by the black-box flow (existing contract).
        assert [e.bpmn_element_id for e in parsed.elements] == ["a", "b"]
        assert [
            (f.bpmn_element_id, f.source_name, f.target_name) for f in parsed.message_flows
        ] == [
            ("mf1", "Place order", "Supplier"),
            ("mf2", "Supplier", "Us"),
        ]
        assert parsed.message_flows[1].name is None

    def test_no_collaboration_means_no_flows(self):
        assert parse_bpmn(MINIMAL_BPMN).message_flows == []


# ---------------------------------------------------------------------------
# Pools and lanes (ParsedBpmn.lanes, lane_element_id)
# ---------------------------------------------------------------------------

_NS = 'xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"'

NESTED_LANES_BPMN = f"""\
<definitions {_NS} id="d">
  <collaboration id="Collab">
    <participant id="Pool_A" name="Company" processRef="Proc_A" />
    <participant id="Pool_Ext" name="Customer" />
  </collaboration>
  <process id="Proc_A">
    <laneSet id="ls">
      <lane id="Lane_Ops" name="Operations">
        <flowNodeRef>task_outer</flowNodeRef>
        <flowNodeRef>task_inner</flowNodeRef>
        <flowNodeRef>sub_1</flowNodeRef>
        <childLaneSet id="cls">
          <lane id="Lane_Ship" name="Shipping">
            <flowNodeRef>task_inner</flowNodeRef>
          </lane>
          <lane id="Lane_Empty">
            <flowNodeRef>task_unnamed_lane</flowNodeRef>
          </lane>
        </childLaneSet>
      </lane>
      <lane id="Lane_Fin" name="Finance">
        <flowNodeRef>task_fin</flowNodeRef>
      </lane>
    </laneSet>
    <startEvent id="start" />
    <task id="task_outer" name="Outer" />
    <task id="task_inner" name="Inner" />
    <task id="task_unnamed_lane" name="Somewhere" />
    <task id="task_fin" name="Pay" />
    <task id="task_free" name="Free" />
    <subProcess id="sub_1" name="Sub">
      <task id="sub_child" name="Child" />
      <subProcess id="sub_2" name="Deeper">
        <task id="deep_child" name="Deep" />
      </subProcess>
    </subProcess>
    <dataObjectReference id="data_1" name="Doc" />
    <sequenceFlow id="f1" sourceRef="start" targetRef="task_outer" />
  </process>
</definitions>
"""


class TestPoolsAndLanes:
    def _parsed(self, xml: str = NESTED_LANES_BPMN):
        return parse_bpmn(xml)

    def test_lanes_never_reach_elements(self):
        parsed = self._parsed()
        types = {e.element_type for e in parsed.elements}
        assert not types & LANE_TYPES
        assert all(e.element_type in LANE_TYPES for e in parsed.lanes)
        # The wrapper the shipped migrations import returns the same list.
        assert [e.bpmn_element_id for e in parse_bpmn_xml(NESTED_LANES_BPMN)] == [
            e.bpmn_element_id for e in parsed.elements
        ]

    def test_order_and_containers(self):
        parsed = self._parsed()
        rows = [
            (r.bpmn_element_id, r.element_type, r.name, r.lane_element_id) for r in parsed.lanes
        ]
        assert rows == [
            ("Pool_A", "participant", "Company", None),
            ("Lane_Ops", "lane", "Operations", "Pool_A"),
            ("Lane_Ship", "lane", "Shipping", "Lane_Ops"),
            ("Lane_Empty", "lane", None, "Lane_Ops"),
            ("Lane_Fin", "lane", "Finance", "Pool_A"),
            ("Pool_Ext", "participant", "Customer", None),
        ]

    def test_sequence_order_continues_after_the_artefacts(self):
        parsed = self._parsed()
        last = max(e.sequence_order for e in parsed.elements)
        assert parsed.elements[-1].element_type == "dataObjectReference"
        assert [r.sequence_order for r in parsed.lanes] == list(
            range(last + 1, last + 1 + len(parsed.lanes))
        )

    def test_lane_rows_carry_no_step_attributes(self):
        for row in self._parsed().lanes:
            assert row.lane_name is None
            assert row.is_automated is False
            assert row.process_reference is None
            assert row.called_element is None

    def test_innermost_lane_wins_and_names_agree(self):
        by_id = {e.bpmn_element_id: e for e in self._parsed().elements}
        assert by_id["task_inner"].lane_element_id == "Lane_Ship"
        assert by_id["task_inner"].lane_name == "Shipping"
        assert by_id["task_outer"].lane_element_id == "Lane_Ops"
        assert by_id["task_outer"].lane_name == "Operations"
        assert by_id["task_fin"].lane_element_id == "Lane_Fin"
        # An unnamed lane still reads "" as before.
        assert by_id["task_unnamed_lane"].lane_element_id == "Lane_Empty"
        assert by_id["task_unnamed_lane"].lane_name == ""

    def test_a_step_in_no_lane_falls_back_to_its_pool(self):
        by_id = {e.bpmn_element_id: e for e in self._parsed().elements}
        assert by_id["task_free"].lane_element_id == "Pool_A"
        assert by_id["task_free"].lane_name is None
        assert by_id["start"].lane_element_id == "Pool_A"

    def test_a_sub_process_child_sits_in_its_sub_process_lane(self):
        by_id = {e.bpmn_element_id: e for e in self._parsed().elements}
        for node in ("sub_child", "sub_2", "deep_child"):
            assert by_id[node].lane_element_id == "Lane_Ops", node
            assert by_id[node].lane_name == "Operations", node

    def test_artefacts_have_no_container(self):
        by_id = {e.bpmn_element_id: e for e in self._parsed().elements}
        assert by_id["data_1"].lane_element_id is None
        assert by_id["data_1"].lane_name is None

    def test_a_pool_without_lanes(self):
        xml = f"""<definitions {_NS}>
          <collaboration id="c"><participant id="P" name="Only" processRef="Pr" /></collaboration>
          <process id="Pr"><task id="t" name="T" /></process>
        </definitions>"""
        parsed = parse_bpmn(xml)
        assert [(r.bpmn_element_id, r.lane_element_id) for r in parsed.lanes] == [("P", None)]
        assert parsed.elements[0].lane_element_id == "P"
        assert parsed.elements[0].lane_name is None

    def test_a_black_box_pool_is_a_row_without_a_container(self):
        parsed = self._parsed()
        ext = next(r for r in parsed.lanes if r.bpmn_element_id == "Pool_Ext")
        assert ext.element_type == "participant"
        assert ext.lane_element_id is None

    def test_a_process_without_a_collaboration(self):
        parsed = parse_bpmn(LANES_BPMN)
        rows = [(r.bpmn_element_id, r.element_type, r.lane_element_id) for r in parsed.lanes]
        assert rows == [("lane_mgr", "lane", None), ("lane_sys", "lane", None)]
        by_id = {e.bpmn_element_id: e for e in parsed.elements}
        assert by_id["task_approve"].lane_element_id == "lane_mgr"
        assert by_id["task_unassigned"].lane_element_id is None

    def test_pools_come_before_pool_less_lanes(self):
        xml = f"""<definitions {_NS}>
          <process id="Loose">
            <laneSet id="l1"><lane id="L_loose" name="Loose" /></laneSet>
          </process>
          <collaboration id="c"><participant id="P" processRef="Pr" /></collaboration>
          <process id="Pr"><laneSet id="l2"><lane id="L_in" name="In" /></laneSet></process>
        </definitions>"""
        parsed = parse_bpmn(xml)
        assert [r.bpmn_element_id for r in parsed.lanes] == ["P", "L_in", "L_loose"]
        assert [r.lane_element_id for r in parsed.lanes] == [None, "P", None]

    def test_two_pools_on_one_process_first_wins(self):
        xml = f"""<definitions {_NS}>
          <collaboration id="c">
            <participant id="P1" processRef="Pr" /><participant id="P2" processRef="Pr" />
          </collaboration>
          <process id="Pr"><laneSet id="l"><lane id="L"><flowNodeRef>t</flowNodeRef></lane>
          </laneSet><task id="t" /><task id="u" /></process>
        </definitions>"""
        parsed = parse_bpmn(xml)
        assert [(r.bpmn_element_id, r.lane_element_id) for r in parsed.lanes] == [
            ("P1", None),
            ("L", "P1"),
            ("P2", None),
        ]
        by_id = {e.bpmn_element_id: e for e in parsed.elements}
        assert by_id["u"].lane_element_id == "P1"

    def test_duplicate_and_missing_ids_are_skipped(self):
        xml = f"""<definitions {_NS}>
          <collaboration id="c">
            <participant id="P" processRef="Pr" />
            <participant id="t" name="Clashes with a task" />
            <participant name="No id" />
            <participant id="P" name="Second P" />
          </collaboration>
          <process id="Pr">
            <laneSet id="l">
              <lane id="L" name="First"><flowNodeRef>t</flowNodeRef></lane>
              <lane id="L" name="Duplicate" />
              <lane id="P" name="Clashes with the pool" />
            </laneSet>
            <task id="t" name="T" />
          </process>
        </definitions>"""
        parsed = parse_bpmn(xml)
        assert [(r.bpmn_element_id, r.name) for r in parsed.lanes] == [("P", None), ("L", "First")]
        assert parsed.elements[0].lane_element_id == "L"

    def test_a_lane_without_an_id_is_transparent(self):
        xml = f"""<definitions {_NS}>
          <collaboration id="c"><participant id="P" processRef="Pr" /></collaboration>
          <process id="Pr">
            <laneSet id="l">
              <lane id="Outer" name="Outer">
                <childLaneSet id="cl">
                  <lane name="Ghost">
                    <flowNodeRef>t</flowNodeRef>
                    <childLaneSet id="cl2"><lane id="Inner" name="Inner" /></childLaneSet>
                  </lane>
                </childLaneSet>
              </lane>
              <lane name="Top ghost"><flowNodeRef>u</flowNodeRef></lane>
            </laneSet>
            <task id="t" /><task id="u" />
          </process>
        </definitions>"""
        parsed = parse_bpmn(xml)
        assert [(r.bpmn_element_id, r.lane_element_id) for r in parsed.lanes] == [
            ("P", None),
            ("Outer", "P"),
            ("Inner", "Outer"),
        ]
        by_id = {e.bpmn_element_id: e for e in parsed.elements}
        # The ghost's ref resolves to its container lane for inheritance, but
        # the Lane column keeps the ghost's own name, as it always read.
        assert by_id["t"].lane_element_id == "Outer"
        assert by_id["t"].lane_name == "Ghost"
        # A top-level ghost has no container lane: the step falls back to the
        # pool, and still reads its lane's name.
        assert by_id["u"].lane_element_id == "P"
        assert by_id["u"].lane_name == "Top ghost"

    def test_lane_name_does_not_depend_on_the_lane_being_a_row(self):
        """The ``id`` attribute is optional on a lane, and a duplicate id is
        skipped as a row — neither may blank the Lane column of its steps."""
        xml = f"""<definitions {_NS}>
          <process id="Pr">
            <laneSet id="l">
              <lane name="Sales"><flowNodeRef>T1</flowNodeRef></lane>
              <lane id="L" name="First"><flowNodeRef>T2</flowNodeRef></lane>
              <lane id="L" name="Duplicate"><flowNodeRef>T3</flowNodeRef></lane>
              <lane><flowNodeRef>T4</flowNodeRef></lane>
            </laneSet>
            <task id="T1" /><task id="T2" /><task id="T3" /><task id="T4" /><task id="T5" />
          </process>
        </definitions>"""
        by_id = {e.bpmn_element_id: e for e in parse_bpmn(xml).elements}
        assert by_id["T1"].lane_name == "Sales"
        assert by_id["T1"].lane_element_id is None
        assert by_id["T2"].lane_name == "First"
        assert by_id["T3"].lane_name == "Duplicate"
        assert by_id["T3"].lane_element_id is None
        assert by_id["T4"].lane_name == ""
        assert by_id["T5"].lane_name is None

    def test_lane_name_matches_the_previous_parser_on_top_level_nodes(self):
        """``lane_name`` of a top-level flow node is exactly what the parser
        returned before pools and lanes became rows: the innermost lane that
        lists it, whatever its id."""

        def old_lane_map(xml: str) -> dict[str, str]:
            import defusedxml.ElementTree as DET  # noqa: N814

            bpmn = "http://www.omg.org/spec/BPMN/20100524/MODEL"
            out: dict[str, str] = {}
            for lane in DET.fromstring(xml).iter(f"{{{bpmn}}}lane"):
                for ref in lane.findall(f"{{{bpmn}}}flowNodeRef"):
                    if ref.text:
                        out[ref.text.strip()] = lane.get("name", "")
            return out

        ghost_xml = f"""<definitions {_NS}>
          <process id="Pr"><laneSet id="l">
            <lane name="Outer"><flowNodeRef>a</flowNodeRef><childLaneSet id="c">
              <lane name="Inner"><flowNodeRef>a</flowNodeRef><flowNodeRef>b</flowNodeRef></lane>
            </childLaneSet></lane>
          </laneSet><task id="a" /><task id="b" /><task id="c" /></process>
        </definitions>"""
        for xml in (NESTED_LANES_BPMN, LANES_BPMN, COLLABORATION_BPMN, ghost_xml):
            parsed = parse_bpmn(xml)
            old = old_lane_map(xml)
            for element in parsed.elements:
                if element.bpmn_element_id in old or element.lane_name is None:
                    assert element.lane_name == old.get(element.bpmn_element_id), (
                        element.bpmn_element_id
                    )

    def test_a_lane_inside_a_sub_process_sits_in_the_sub_process_lane(self):
        xml = f"""<definitions {_NS}>
          <collaboration id="c"><participant id="Pool" processRef="Pr" /></collaboration>
          <process id="Pr">
            <laneSet id="l">
              <lane id="A" name="Alpha"><flowNodeRef>S</flowNodeRef></lane>
            </laneSet>
            <subProcess id="S" name="Sub">
              <laneSet id="sl">
                <lane id="SL" name="Inner team">
                  <flowNodeRef>T2</flowNodeRef>
                  <childLaneSet id="scl"><lane id="SL2" name="Deeper" /></childLaneSet>
                </lane>
              </laneSet>
              <task id="T2" name="Two" />
              <task id="T3" name="Three" />
            </subProcess>
          </process>
        </definitions>"""
        parsed = parse_bpmn(xml)
        lanes = {r.bpmn_element_id: r.lane_element_id for r in parsed.lanes}
        assert lanes == {"Pool": None, "A": "Pool", "SL": "A", "SL2": "SL"}
        by_id = {e.bpmn_element_id: e for e in parsed.elements}
        assert by_id["T2"].lane_element_id == "SL"
        assert by_id["T2"].lane_name == "Inner team"
        assert by_id["T3"].lane_element_id == "A"
        assert by_id["T3"].lane_name == "Alpha"

    def test_a_sub_process_lane_listing_its_own_sub_process_does_not_loop(self):
        xml = f"""<definitions {_NS}>
          <collaboration id="c"><participant id="Pool" processRef="Pr" /></collaboration>
          <process id="Pr">
            <subProcess id="S">
              <laneSet id="sl"><lane id="SL"><flowNodeRef>S</flowNodeRef></lane></laneSet>
              <task id="T" />
            </subProcess>
          </process>
        </definitions>"""
        parsed = parse_bpmn(xml)
        lanes = {r.bpmn_element_id: r.lane_element_id for r in parsed.lanes}
        assert lanes == {"Pool": None, "SL": "Pool"}
        by_id = {e.bpmn_element_id: e for e in parsed.elements}
        assert by_id["T"].lane_element_id == "SL"

    def test_an_empty_or_blank_flow_node_ref_assigns_nothing(self):
        xml = f"""<definitions {_NS}>
          <collaboration id="c"><participant id="P" processRef="Pr" /></collaboration>
          <process id="Pr">
            <laneSet id="l">
              <lane id="L" name="Team">
                <flowNodeRef/>
                <flowNodeRef>   </flowNodeRef>
                <flowNodeRef>t</flowNodeRef>
              </lane>
            </laneSet>
            <task id="t" /><task id="u" />
          </process>
        </definitions>"""
        parsed = parse_bpmn(xml)
        assert [(r.bpmn_element_id, r.lane_element_id) for r in parsed.lanes] == [
            ("P", None),
            ("L", "P"),
        ]
        by_id = {e.bpmn_element_id: e for e in parsed.elements}
        assert (by_id["t"].lane_element_id, by_id["t"].lane_name) == ("L", "Team")
        assert (by_id["u"].lane_element_id, by_id["u"].lane_name) == ("P", None)

    def test_a_black_box_pool_listed_first_does_not_hide_the_pools_after_it(self):
        xml = f"""<definitions {_NS}>
          <collaboration id="c">
            <participant id="Ext" name="Customer" />
            <participant id="P1" name="Company" processRef="Pr" />
            <participant id="P2" name="Same process" processRef="Pr" />
          </collaboration>
          <process id="Pr">
            <laneSet id="l">
              <lane id="L" name="Sales">
                <flowNodeRef>t</flowNodeRef>
                <childLaneSet id="cl"><lane id="L2" name="Desk" /></childLaneSet>
              </lane>
            </laneSet>
            <task id="t" /><task id="u" />
          </process>
        </definitions>"""
        parsed = parse_bpmn(xml)
        assert [
            (r.bpmn_element_id, r.element_type, r.name, r.lane_element_id) for r in parsed.lanes
        ] == [
            ("Ext", "participant", "Customer", None),
            ("P1", "participant", "Company", None),
            ("L", "lane", "Sales", "P1"),
            ("L2", "lane", "Desk", "L"),
            ("P2", "participant", "Same process", None),
        ]
        by_id = {e.bpmn_element_id: e for e in parsed.elements}
        assert by_id["t"].lane_element_id == "L"
        assert by_id["u"].lane_element_id == "P1"

    def test_lanes_of_a_process_drawn_without_a_pool(self):
        xml = f"""<definitions {_NS}>
          <process id="Pr">
            <laneSet id="l">
              <lane id="Top" name="Top lane">
                <childLaneSet id="cl">
                  <lane id="Kid" name="Kid lane">
                    <flowNodeRef>S</flowNodeRef><flowNodeRef>t</flowNodeRef>
                  </lane>
                </childLaneSet>
              </lane>
            </laneSet>
            <task id="t" />
            <subProcess id="S" name="Sub">
              <laneSet id="sl">
                <lane id="SubL" name="Sub lane">
                  <flowNodeRef>st</flowNodeRef>
                  <childLaneSet id="scl"><lane id="SubKid" name="Sub kid" /></childLaneSet>
                </lane>
              </laneSet>
              <task id="st" /><task id="su" />
            </subProcess>
          </process>
        </definitions>"""
        parsed = parse_bpmn(xml)
        assert [
            (r.bpmn_element_id, r.element_type, r.name, r.lane_element_id) for r in parsed.lanes
        ] == [
            ("Top", "lane", "Top lane", None),
            ("Kid", "lane", "Kid lane", "Top"),
            ("SubL", "lane", "Sub lane", "Kid"),
            ("SubKid", "lane", "Sub kid", "SubL"),
        ]
        by_id = {e.bpmn_element_id: e for e in parsed.elements}
        assert (by_id["t"].lane_element_id, by_id["t"].lane_name) == ("Kid", "Kid lane")
        assert (by_id["S"].lane_element_id, by_id["S"].lane_name) == ("Kid", "Kid lane")
        assert (by_id["st"].lane_element_id, by_id["st"].lane_name) == ("SubL", "Sub lane")
        assert (by_id["su"].lane_element_id, by_id["su"].lane_name) == ("Kid", "Kid lane")

    # A sub-process nested in a sub-process, each with its own lane set.
    _NESTED_SUB_LANES = """<definitions {ns}>
      <collaboration id="c"><participant id="P" processRef="Pr" /></collaboration>
      <process id="Pr">
        <laneSet id="l"><lane id="A" name="Alpha"><flowNodeRef>S1</flowNodeRef></lane></laneSet>
        <subProcess id="S1" name="Outer">
          <laneSet id="l1">
            <lane id="B" name="Bravo">
              <flowNodeRef>S2</flowNodeRef><flowNodeRef>t1</flowNodeRef>
            </lane>
          </laneSet>
          <task id="t1" />
          <subProcess id="S2" name="Inner">
            <laneSet id="l2">
              <lane id="C" name="Charlie">
                <flowNodeRef>t2</flowNodeRef>{extra}
                <childLaneSet id="cl2">
                  <lane id="C1" name="Charlie one"><flowNodeRef>t3</flowNodeRef></lane>
                </childLaneSet>
              </lane>
            </laneSet>
            <task id="t2" /><task id="t3" /><task id="t4" />
          </subProcess>
        </subProcess>
      </process>
    </definitions>"""

    def test_a_sub_process_nested_in_a_sub_process_with_lanes_in_each(self):
        parsed = parse_bpmn(self._NESTED_SUB_LANES.format(ns=_NS, extra=""))
        assert [(r.bpmn_element_id, r.lane_element_id) for r in parsed.lanes] == [
            ("P", None),
            ("A", "P"),
            ("B", "A"),
            ("C", "B"),
            ("C1", "C"),
        ]
        by_id = {e.bpmn_element_id: e for e in parsed.elements}
        expected = {
            "S1": ("A", "Alpha"),
            "t1": ("B", "Bravo"),
            "S2": ("B", "Bravo"),
            "t2": ("C", "Charlie"),
            "t3": ("C1", "Charlie one"),
            # Listed nowhere: sits where its sub-process sits.
            "t4": ("B", "Bravo"),
        }
        for node, (container, lane_name) in expected.items():
            assert (by_id[node].lane_element_id, by_id[node].lane_name) == (
                container,
                lane_name,
            ), node

    def test_a_lane_deep_inside_a_sub_process_is_never_that_sub_process_container(self):
        """C sits in S2's lane set, inside S1, and lists S1 (invalid, but it is
        what the guard exists for). It replaces A as S1's innermost lane, and it
        is inside S1, so S1's own top lane B falls back to the pool — never C,
        which would make B and C each other's container."""
        xml = self._NESTED_SUB_LANES.format(ns=_NS, extra="<flowNodeRef>S1</flowNodeRef>")
        lanes = {r.bpmn_element_id: r.lane_element_id for r in parse_bpmn(xml).lanes}
        assert lanes == {"P": None, "A": "P", "B": "P", "C": "B", "C1": "C"}

    def test_data_artefacts_keep_the_name_of_the_lane_listing_them(self):
        """As on the parser before pools and lanes: an artefact listed in a
        lane reads that lane's name, and it has no container."""
        xml = f"""<definitions {_NS}>
          <collaboration id="c"><participant id="P" processRef="Pr" /></collaboration>
          <process id="Pr">
            <laneSet id="l">
              <lane id="L1" name="First">
                <flowNodeRef>d1</flowNodeRef><flowNodeRef>t</flowNodeRef>
              </lane>
              <lane id="L2" name="Second"><flowNodeRef>d2</flowNodeRef></lane>
            </laneSet>
            <dataObjectReference id="d1" name="Doc" />
            <task id="t" />
            <dataStoreReference id="d2" name="Store" />
          </process>
        </definitions>"""
        by_id = {e.bpmn_element_id: e for e in parse_bpmn(xml).elements}
        assert (by_id["t"].lane_element_id, by_id["t"].lane_name) == ("L1", "First")
        assert (by_id["d1"].lane_element_id, by_id["d1"].lane_name) == (None, "First")
        assert (by_id["d2"].lane_element_id, by_id["d2"].lane_name) == (None, "Second")

    def test_a_duplicate_or_id_less_sub_process_does_not_own_a_lane_set(self):
        """First occurrence wins, as in the flow-node walk: the second ``S`` is
        not a container there (its children are top-level), so its lane set
        is the process's, under the pool — not under ``A``, which lists the
        first ``S``. A sub-process without an id is not a container either."""
        xml = f"""<definitions {_NS}>
          <collaboration id="c"><participant id="P" processRef="Pr" /></collaboration>
          <process id="Pr">
            <laneSet id="l"><lane id="A" name="Alpha"><flowNodeRef>S</flowNodeRef></lane></laneSet>
            <subProcess id="S"><task id="t1" /></subProcess>
            <subProcess id="S">
              <laneSet id="dl"><lane id="D"><flowNodeRef>t2</flowNodeRef></lane></laneSet>
              <task id="t2" />
            </subProcess>
            <subProcess name="No id">
              <laneSet id="nl"><lane id="E"><flowNodeRef>t3</flowNodeRef></lane></laneSet>
              <task id="t3" />
            </subProcess>
          </process>
        </definitions>"""
        parsed = parse_bpmn(xml)
        lanes = {r.bpmn_element_id: r.lane_element_id for r in parsed.lanes}
        assert lanes == {"P": None, "A": "P", "D": "P", "E": "P"}
        by_id = {e.bpmn_element_id: e for e in parsed.elements}
        assert by_id["t1"].lane_element_id == "A"
        assert by_id["t2"].lane_element_id == "D"
        assert by_id["t3"].lane_element_id == "E"

    def test_is_lane_type(self):
        assert is_lane_type("lane") and is_lane_type("participant")
        assert not is_lane_type("task")
        assert not is_lane_type(None)
        assert LANE_TYPES == frozenset({"lane", "participant"})

    def test_the_collaboration_template(self):
        parsed = parse_bpmn(COLLABORATION_BPMN)
        pools = [r for r in parsed.lanes if r.element_type == "participant"]
        assert [p.bpmn_element_id for p in pools] == ["Participant_Customer", "Participant_Company"]
