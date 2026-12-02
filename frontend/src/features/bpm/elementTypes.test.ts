import { describe, it, expect } from "vitest";

import {
  ARTEFACT_TYPES,
  ELEMENT_TYPE_ICONS,
  EVENT_DEFINITION_ICONS,
  UNKNOWN_ELEMENT_TYPE,
  elementTypeInfo,
  elementTypeLabelKey,
  eventDefinitionLabelKey,
  LANE_TYPES,
  isArtefactType,
  isLaneType,
  splitLaneRows,
} from "./elementTypes";
import en from "@/i18n/locales/en/bpm.json";
import { BPMN_ELEMENT_COLORS } from "@/theme/tokens";

// Mirrors EXTRACTABLE_TYPES in backend/app/services/bpmn_parser.py — every
// string the parser can emit must have an icon and an English label.
const PARSER_TYPES = [
  "task",
  "userTask",
  "serviceTask",
  "scriptTask",
  "businessRuleTask",
  "sendTask",
  "receiveTask",
  "manualTask",
  "callActivity",
  "subProcess",
  "transaction",
  "adHocSubProcess",
  "exclusiveGateway",
  "parallelGateway",
  "inclusiveGateway",
  "eventBasedGateway",
  "complexGateway",
  "startEvent",
  "endEvent",
  "intermediateCatchEvent",
  "intermediateThrowEvent",
  "boundaryEvent",
  "dataObjectReference",
  "dataStoreReference",
  // LANE_TYPES — pools and lanes, listed so they can link organisations.
  "participant",
  "lane",
];

// The `*EventDefinition` tags bpmn-moddle knows, minus the suffix.
const PARSER_DEFINITIONS = [
  "message",
  "timer",
  "signal",
  "error",
  "escalation",
  "conditional",
  "link",
  "compensate",
  "cancel",
  "terminate",
];

describe("element type vocabulary", () => {
  it("has an icon for every type the parser emits", () => {
    for (const type of PARSER_TYPES) {
      expect(ELEMENT_TYPE_ICONS[type], type).toBeDefined();
    }
  });

  it("has an English label for every type and definition", () => {
    const keys = en as Record<string, string>;
    for (const type of PARSER_TYPES) {
      expect(keys[elementTypeLabelKey(type)], type).toBeTruthy();
    }
    for (const def of PARSER_DEFINITIONS) {
      expect(keys[eventDefinitionLabelKey(def)], def).toBeTruthy();
      expect(EVENT_DEFINITION_ICONS[def], def).toBeTruthy();
    }
  });

  it("falls back to a neutral glyph for a type it does not know", () => {
    expect(elementTypeInfo("somethingNew")).toBe(UNKNOWN_ELEMENT_TYPE);
    expect(elementTypeInfo("userTask")).toBe(ELEMENT_TYPE_ICONS.userTask);
  });

  it("treats data objects and data stores — and nothing else — as artefacts", () => {
    expect([...ARTEFACT_TYPES].sort()).toEqual(["dataObjectReference", "dataStoreReference"]);
    expect(isArtefactType("dataObjectReference")).toBe(true);
    expect(isArtefactType("task")).toBe(false);
  });
});

describe("pools and lanes", () => {
  it("are exactly the participant and lane types", () => {
    expect([...LANE_TYPES].sort()).toEqual(["lane", "participant"]);
    expect(isLaneType("participant")).toBe(true);
    expect(isLaneType("lane")).toBe(true);
    expect(isLaneType("task")).toBe(false);
    expect(isLaneType("dataObjectReference")).toBe(false);
    expect(isLaneType(null)).toBe(false);
    expect(isLaneType(undefined)).toBe(false);
  });

  it("are labelled Pool and Lane, never by their raw type", () => {
    const keys = en as Record<string, string>;
    expect(keys[elementTypeLabelKey("participant")]).toBe("Pool");
    expect(keys[elementTypeLabelKey("lane")]).toBe("Lane");
    expect(elementTypeInfo("participant")).not.toBe(UNKNOWN_ELEMENT_TYPE);
    expect(elementTypeInfo("lane")).not.toBe(UNKNOWN_ELEMENT_TYPE);
  });

  it("splitLaneRows separates the containers from the steps, keeping each order", () => {
    const rows = [
      { id: "1", element_type: "startEvent" },
      { id: "2", element_type: "participant" },
      { id: "3", element_type: "task" },
      { id: "4", element_type: "lane" },
      { id: "5", element_type: "dataObjectReference" },
      { id: "6", element_type: "lane" },
    ];
    const { steps, lanes } = splitLaneRows(rows);
    expect(steps.map((r) => r.id)).toEqual(["1", "3", "5"]);
    expect(lanes.map((r) => r.id)).toEqual(["2", "4", "6"]);
    // The same row objects, not copies — a caller keys on identity.
    expect(steps[0]).toBe(rows[0]);
    expect(splitLaneRows([])).toEqual({ steps: [], lanes: [] });
  });
});

describe("element type colours", () => {
  it("colour each element family from BPMN_ELEMENT_COLORS", () => {
    const family: Record<string, keyof typeof BPMN_ELEMENT_COLORS> = {
      task: "task",
      userTask: "task",
      serviceTask: "service",
      scriptTask: "script",
      businessRuleTask: "rule",
      sendTask: "messaging",
      receiveTask: "messaging",
      manualTask: "manual",
      callActivity: "subprocess",
      subProcess: "subprocess",
      transaction: "subprocess",
      adHocSubProcess: "subprocess",
      exclusiveGateway: "gateway",
      parallelGateway: "gateway",
      inclusiveGateway: "gateway",
      eventBasedGateway: "gateway",
      complexGateway: "gateway",
      startEvent: "start",
      endEvent: "end",
      intermediateThrowEvent: "gateway",
      intermediateCatchEvent: "gateway",
      boundaryEvent: "rule",
      dataObjectReference: "data",
      dataStoreReference: "data",
      participant: "container",
      lane: "container",
    };
    expect(Object.keys(family).sort()).toEqual(Object.keys(ELEMENT_TYPE_ICONS).sort());
    for (const [type, key] of Object.entries(family)) {
      expect(elementTypeInfo(type).color, type).toBe(BPMN_ELEMENT_COLORS[key]);
    }
    expect(UNKNOWN_ELEMENT_TYPE.color).toBe(BPMN_ELEMENT_COLORS.unknown);
  });
});
