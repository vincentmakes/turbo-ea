import { describe, it, expect } from "vitest";
import type { Filters } from "./InventoryFilterSidebar";
import {
  EMPTY_VALUE,
  eolColumnApplies,
  filtersAfterTypeToggle,
  filtersWithTypes,
  hierarchyLabelColumnApplies,
  normalizeRelationFilterKeys,
  normalizeSelectAttributeFilters,
  tagEmptyToken,
  tagsToFilterText,
  valueIsEmpty,
} from "./InventoryFilterSidebar";
import type { CardType, FieldDef } from "@/types";

const baseFilters: Filters = {
  types: ["Application"],
  search: "",
  subtypes: ["business_app"],
  lifecyclePhases: ["active"],
  dataQualityBands: ["partial"],
  orphanedOnly: false,
  staleOnly: false,
  eolStatuses: [],
  linkTypes: ["commercial"],
  approvalStatuses: ["APPROVED"],
  showArchived: false,
  attributes: { vendor: ["SAP"] },
  relations: { relAppToItComponent: ["PostgreSQL"] },
  tagIds: ["t1"],
  mineScope: null,
};

describe("valueIsEmpty", () => {
  it("treats null, undefined, empty string and empty array as empty", () => {
    expect(valueIsEmpty(null)).toBe(true);
    expect(valueIsEmpty(undefined)).toBe(true);
    expect(valueIsEmpty("")).toBe(true);
    expect(valueIsEmpty([])).toBe(true);
  });

  it("treats any actual value as non-empty", () => {
    expect(valueIsEmpty("active")).toBe(false);
    expect(valueIsEmpty(0)).toBe(false);
    expect(valueIsEmpty(false)).toBe(false);
    expect(valueIsEmpty(["a"])).toBe(false);
  });
});

describe("tagEmptyToken", () => {
  it("scopes the empty sentinel per group", () => {
    expect(tagEmptyToken("grp-1")).toBe(`${EMPTY_VALUE}:grp-1`);
    expect(tagEmptyToken("grp-1")).not.toBe(tagEmptyToken("grp-2"));
  });

  it("can be parsed back to its group id with the shared prefix", () => {
    const token = tagEmptyToken("grp-42");
    const prefix = `${EMPTY_VALUE}:`;
    expect(token.startsWith(prefix)).toBe(true);
    expect(token.slice(prefix.length)).toBe("grp-42");
  });
});

describe("tagsToFilterText", () => {
  it("joins tag names so AG Grid's text filter can match them (issue #728)", () => {
    const text = tagsToFilterText([
      { name: "R&D" },
      { name: "Critical" },
    ]);
    expect(text).toBe("R&D, Critical");
    // A typed tag-name fragment must be a substring of the filter text.
    expect(text.toLowerCase().includes("r&".toLowerCase())).toBe(true);
  });

  it("handles empty / undefined tag lists", () => {
    expect(tagsToFilterText([])).toBe("");
    expect(tagsToFilterText(undefined)).toBe("");
  });
});

describe("normalizeSelectAttributeFilters", () => {
  const fields: FieldDef[] = [
    {
      key: "timeModel",
      label: "TIME Model",
      type: "single_select",
      options: [{ key: "invest", label: "Invest" }],
    },
    {
      key: "platforms",
      label: "Platforms",
      type: "multiple_select",
      options: [{ key: "aws", label: "AWS" }],
    },
    { key: "vendor", label: "Vendor", type: "text" },
    { key: "costTotalAnnual", label: "Annual Cost", type: "cost" },
  ] as FieldDef[];

  it("promotes URL-seeded scalar values on select fields to arrays (issue: sidebar highlight)", () => {
    const next = normalizeSelectAttributeFilters(
      { timeModel: "invest", platforms: "aws" },
      fields,
    );
    expect(next).toEqual({ timeModel: ["invest"], platforms: ["aws"] });
  });

  it("promotes the (empty) sentinel too, so Not-set deep-links highlight", () => {
    const next = normalizeSelectAttributeFilters({ timeModel: EMPTY_VALUE }, fields);
    expect(next).toEqual({ timeModel: [EMPTY_VALUE] });
  });

  it("leaves non-select scalars and unknown keys untouched", () => {
    const attributes = { vendor: "sap", costTotalAnnual: "1000", mystery: "x" };
    expect(normalizeSelectAttributeFilters(attributes, fields)).toBe(attributes);
  });

  it("leaves already-normalized arrays untouched and returns the same reference when nothing changes", () => {
    const attributes: Filters["attributes"] = { timeModel: ["invest"] };
    expect(normalizeSelectAttributeFilters(attributes, fields)).toBe(attributes);
    expect(normalizeSelectAttributeFilters({}, fields)).toEqual({});
  });

  describe("a yes/no field", () => {
    const withBool = [...fields, { key: "isCloud", label: "Cloud", type: "boolean" }] as FieldDef[];

    it("turns a one-value array into the scalar its Any / Yes / No select shows", () => {
      const next = normalizeSelectAttributeFilters({ isCloud: ["true"], vendor: "sap" }, withBool);
      expect(next).toEqual({ isCloud: "true", vendor: "sap" });
      expect(normalizeSelectAttributeFilters({ isCloud: [EMPTY_VALUE] }, withBool)).toEqual({
        isCloud: EMPTY_VALUE,
      });
    });

    it("drops two or more values, which that select cannot show", () => {
      const next = normalizeSelectAttributeFilters(
        { isCloud: ["true", "false"], timeModel: ["invest"] },
        withBool,
      );
      expect(next).toEqual({ timeModel: ["invest"] });
      expect("isCloud" in next).toBe(false);
      expect(normalizeSelectAttributeFilters({ isCloud: [] }, withBool)).toEqual({});
    });

    it("keeps a scalar as it is, returning the same reference", () => {
      const attributes: Filters["attributes"] = { isCloud: "false" };
      expect(normalizeSelectAttributeFilters(attributes, withBool)).toBe(attributes);
      const none: Filters["attributes"] = { vendor: "x" };
      expect(normalizeSelectAttributeFilters(none, withBool)).toBe(none);
    });
  });
});

describe("normalizeRelationFilterKeys", () => {
  const relTypeKeys = new Set(["relAppToProvider", "relAppToItComponent"]);
  const cardTypeToRelTypes = new Map([
    ["Provider", ["relAppToProvider"]],
    ["ITComponent", ["relAppToItComponent", "relItComponentToApp"]],
  ]);

  it("remaps a related-card-type key to its relation-type key (deep-link bug: rel_Provider matched nothing)", () => {
    expect(
      normalizeRelationFilterKeys({ Provider: ["Altium"] }, relTypeKeys, cardTypeToRelTypes),
    ).toEqual({ relAppToProvider: ["Altium"] });
  });

  it("keeps the card-type key when several relation types reach that type", () => {
    // Collapsing to the first would filter by ONE relationship when the report
    // meant "related to this card type at all"; spreading it across the group
    // would AND them. The key survives and the matcher unions across the group.
    expect(
      normalizeRelationFilterKeys({ ITComponent: ["PostgreSQL"] }, relTypeKeys, cardTypeToRelTypes),
    ).toEqual({ ITComponent: ["PostgreSQL"] });
  });

  it("merges names when a multi-type card-type key appears twice", () => {
    expect(
      normalizeRelationFilterKeys(
        { ITComponent: ["PostgreSQL", "Redis"] },
        relTypeKeys,
        cardTypeToRelTypes,
      ),
    ).toEqual({ ITComponent: ["PostgreSQL", "Redis"] });
  });

  it("keeps keys that already are relation-type keys, same reference when nothing changes", () => {
    const relations = { relAppToProvider: ["Altium"] };
    expect(normalizeRelationFilterKeys(relations, relTypeKeys, cardTypeToRelTypes)).toBe(relations);
    expect(normalizeRelationFilterKeys({}, relTypeKeys, cardTypeToRelTypes)).toEqual({});
  });

  it("merges when both spellings of the same relation are present", () => {
    expect(
      normalizeRelationFilterKeys(
        { relAppToProvider: ["Altium"], Provider: ["Siemens", "Altium"] },
        relTypeKeys,
        cardTypeToRelTypes,
      ),
    ).toEqual({ relAppToProvider: ["Altium", "Siemens"] });
  });

  it("drops unresolvable keys — a deep link may show more items, never a silent zero", () => {
    expect(
      normalizeRelationFilterKeys(
        { Nonsense: ["x"], Provider: ["Altium"] },
        relTypeKeys,
        cardTypeToRelTypes,
      ),
    ).toEqual({ relAppToProvider: ["Altium"] });
  });
});

describe("filtersAfterTypeToggle", () => {
  it("clears type-specific filters (subtypes, attributes, relations) when switching type (issue #686)", () => {
    // Switch from Application to Organization: deselect the old, select the new.
    const deselected = filtersAfterTypeToggle(baseFilters, "Application");
    expect(deselected.types).toEqual([]);
    const next = filtersAfterTypeToggle(deselected, "Organization");

    expect(next.types).toEqual(["Organization"]);
    // The stale Application relationship filter must not survive the type change,
    // otherwise it silently empties the Organization result list.
    expect(next.relations).toEqual({});
    expect(next.subtypes).toEqual([]);
    expect(next.attributes).toEqual({});
    // A link type is a key in the OLD type's vocabulary, so it is as
    // type-specific as a subtype and must not survive either (#1100).
    expect(next.linkTypes).toEqual([]);
  });

  it("preserves non-type-specific filters across a type change", () => {
    const next = filtersAfterTypeToggle(baseFilters, "Objective");
    expect(next.types).toEqual(["Application", "Objective"]);
    expect(next.search).toBe(baseFilters.search);
    expect(next.lifecyclePhases).toEqual(["active"]);
    expect(next.dataQualityBands).toEqual(["partial"]);
    expect(next.approvalStatuses).toEqual(["APPROVED"]);
    expect(next.tagIds).toEqual(["t1"]);
  });

  it("does not mutate the input filters", () => {
    filtersAfterTypeToggle(baseFilters, "Application");
    expect(baseFilters.types).toEqual(["Application"]);
    expect(baseFilters.relations).toEqual({ relAppToItComponent: ["PostgreSQL"] });
  });
});

describe("filtersWithTypes", () => {
  it("is what unticking the last type gives — the Types section's clear relies on it", () => {
    expect(filtersWithTypes(baseFilters, [])).toEqual(
      filtersAfterTypeToggle(baseFilters, "Application"),
    );
  });

  it("sets the given types, resets every type-specific facet and keeps the rest", () => {
    const next = filtersWithTypes(
      { ...baseFilters, eolStatuses: ["eol"], stakeholders: { responsible: ["u1"] } },
      ["Organization", "Objective"],
    );
    expect(next).toEqual({
      ...baseFilters,
      types: ["Organization", "Objective"],
      subtypes: [],
      attributes: {},
      relations: {},
      stakeholders: {},
      eolStatuses: [],
      linkTypes: [],
    });
    expect(baseFilters.subtypes).toEqual(["business_app"]);
  });
});

/**
 * The gate behind BOTH the Link type column and its sidebar facet (#1100), so
 * the two can never appear apart — the divergence that shipped was the facet
 * missing entirely while the column was there.
 */
describe("hierarchyLabelColumnApplies", () => {
  const ORG = {
    key: "Organization",
    has_hierarchy: true,
    hierarchy_labels: [{ key: "commercial", label: "Commercial" }],
  } as unknown as CardType;
  const FLAT = { key: "Objective", has_hierarchy: false, hierarchy_labels: [] } as unknown as CardType;
  const EMPTY_VOCAB = { key: "Application", has_hierarchy: true, hierarchy_labels: [] } as unknown as CardType;
  const types = [ORG, FLAT, EMPTY_VOCAB];

  it("applies to a single hierarchical type with a vocabulary", () => {
    expect(hierarchyLabelColumnApplies(types, ["Organization"])).toBe(true);
  });

  it("does not apply across several types", () => {
    // The vocabulary is per card type, so a mixed grid has no single list to
    // colour by or to offer in the editor.
    expect(hierarchyLabelColumnApplies(types, ["Organization", "Application"])).toBe(false);
  });

  it("does not apply with no type selected", () => {
    expect(hierarchyLabelColumnApplies(types, [])).toBe(false);
  });

  it("does not apply to a type with no hierarchy or an empty vocabulary", () => {
    expect(hierarchyLabelColumnApplies(types, ["Objective"])).toBe(false);
    expect(hierarchyLabelColumnApplies(types, ["Application"])).toBe(false);
  });
});

describe("eolColumnApplies", () => {
  const types = [
    { key: "Application" },
    { key: "ITComponent", section_config: { eol: { hidden: true } } },
    { key: "Platform", section_config: { eol: { hidden: false } } },
    { key: "BusinessCapability" },
  ] as unknown as Parameters<typeof eolColumnApplies>[0];

  it("offers the End of life column for exactly one selected type that tracks EOL", () => {
    expect(eolColumnApplies(types, ["Application"])).toBe(true);
    expect(eolColumnApplies(types, ["Platform"])).toBe(true);
  });

  it("withholds it with no type filter, two types, or a type that does not track EOL", () => {
    expect(eolColumnApplies(types, [])).toBe(false);
    expect(eolColumnApplies(types, ["Application", "Platform"])).toBe(false);
    expect(eolColumnApplies(types, ["BusinessCapability"])).toBe(false);
    expect(eolColumnApplies(types, ["ITComponent"])).toBe(false);
  });
});
