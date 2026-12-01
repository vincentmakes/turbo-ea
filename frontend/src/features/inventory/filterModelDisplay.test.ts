import { describe, it, expect } from "vitest";
import {
  DISPLAY_FILTER_MARK,
  buildInventoryFilterVocabulary,
  isPartOfFilterModel,
  markDisplayFilterModel,
  readStoredFilterModel,
  storableFilterModel,
  translateStoredFilterModel,
  type FilterVocabulary,
} from "./filterModelDisplay";

const VOCAB: FilterVocabulary = {
  core_subtype: { kind: "labels", labels: { business_app: "Business Application", saas: "Software as a Service" } },
  core_approval_status: { kind: "labels", labels: { DRAFT: "Draft", BROKEN: "Broken" } },
  attr_hosting: {
    kind: "labels",
    multi: true,
    labels: { onPrem: "On-Premise", cloud: "Cloud", hybrid: "Hybrid Setup" },
  },
  attr_flag: { kind: "labels", labels: { true: "Yes", false: "No" } },
  meta_created_by: { kind: "labels", labels: { "u-1": "Jane Doe" } },
  core_data_quality: { kind: "number" },
};

const text = (type: string, filter: string) => ({ filterType: "text", type, filter });
const run = (model: Record<string, unknown>) => translateStoredFilterModel(model, VOCAB);

describe("translateStoredFilterModel", () => {
  it("returns a missing model as it is", () => {
    expect(translateStoredFilterModel(null, VOCAB)).toBeNull();
    expect(translateStoredFilterModel(undefined, VOCAB)).toBeUndefined();
  });

  it("returns the same object when nothing needs translating", () => {
    const model = { core_name: text("contains", "erp"), core_subtype: text("contains", "app") };
    expect(run(model)).toBe(model);
    const empty = {};
    expect(run(empty)).toBe(empty);
  });

  it("rewrites an equals on a raw key into the label, keeping the rest of the entry", () => {
    expect(run({ core_subtype: text("equals", "business_app") })).toEqual({
      core_subtype: text("equals", "Business Application"),
    });
    expect(run({ core_subtype: text("notEqual", "saas") })).toEqual({
      core_subtype: text("notEqual", "Software as a Service"),
    });
  });

  it("matches the key whatever its letter case", () => {
    expect(run({ core_approval_status: text("equals", "broken") })).toEqual({
      core_approval_status: text("equals", "broken"),
    });
    expect(run({ core_subtype: text("equals", "BUSINESS_APP") })).toEqual({
      core_subtype: text("equals", "Business Application"),
    });
  });

  it("leaves a text that already reads like a label, even when it is also a key", () => {
    // "DRAFT" is the key and, ignoring case, the label: the filter already matches.
    const model = { core_approval_status: text("equals", "DRAFT") };
    expect(run(model)).toBe(model);
    const clash: FilterVocabulary = { col: { kind: "labels", labels: { a: "b", b: "Other" } } };
    const clashing = { col: text("equals", "b") };
    expect(translateStoredFilterModel(clashing, clash)).toBe(clashing);
  });

  it("is idempotent", () => {
    const once = run({ core_subtype: text("equals", "business_app") });
    expect(run(once)).toBe(once);
  });

  it("leaves a partial match some label contains, and a blank, on a single-valued column", () => {
    // "DRAFT" is a key, but the label "Draft" contains it: it still matches as typed.
    const model = {
      core_approval_status: text("startsWith", "DRAFT"),
      meta_created_by: { filterType: "text", type: "blank" },
    };
    expect(run(model)).toBe(model);
  });

  describe("a partial match on a single-valued column", () => {
    it.each(["contains", "notContains", "startsWith", "endsWith"])(
      "translates a %s on a whole key no label contains",
      (type) => {
        // "saas" is the key of "Software as a Service", which does not contain "saas".
        expect(run({ core_subtype: text(type, "saas") })).toEqual({
          core_subtype: text(type, "Software as a Service"),
        });
        expect(run({ core_subtype: text(type, "Business_App") })).toEqual({
          core_subtype: text(type, "Business Application"),
        });
      },
    );

    it("leaves a partial key, and a text some label contains", () => {
      const partial = { core_subtype: text("contains", "business") };
      expect(run(partial)).toBe(partial);
      const notAKey = { core_subtype: text("contains", "busi_app") };
      expect(run(notAKey)).toBe(notAKey);
      // A whole key that a label contains ("SaaS" contains "saas") still works as typed.
      const vocab: FilterVocabulary = { col: { kind: "labels", labels: { saas: "SaaS", app: "Application" } } };
      const saas = { col: text("contains", "saas") };
      expect(translateStoredFilterModel(saas, vocab)).toBe(saas);
      // ...and so does a key another label contains.
      const other: FilterVocabulary = { col: { kind: "labels", labels: { app: "Apex", x: "Mobile app" } } };
      const app = { col: text("endsWith", "app") };
      expect(translateStoredFilterModel(app, other)).toBe(app);
    });

    it("leaves an operator that is not a partial match", () => {
      const model = { core_subtype: text("lessThan", "saas") };
      expect(run(model)).toBe(model);
    });

    it("is idempotent", () => {
      const once = run({ core_subtype: text("contains", "saas") });
      expect(once).toEqual({ core_subtype: text("contains", "Software as a Service") });
      expect(run(once)).toBe(once);
    });
  });

  it("does not touch a column it has no vocabulary for, or an inherited property name", () => {
    const model = { core_name: text("equals", "business_app"), toString: text("equals", "saas") };
    expect(run(model)).toBe(model);
  });

  it("translates a user id into the name", () => {
    expect(run({ meta_created_by: text("equals", "u-1") })).toEqual({
      meta_created_by: text("equals", "Jane Doe"),
    });
  });

  it("translates a stored boolean", () => {
    expect(run({ attr_flag: text("equals", "true") })).toEqual({ attr_flag: text("equals", "Yes") });
    expect(run({ attr_flag: text("notEqual", "false") })).toEqual({ attr_flag: text("notEqual", "No") });
  });

  describe("a multi-valued column", () => {
    it("translates the per-value contains the cell menu wrote", () => {
      expect(run({ attr_hosting: text("contains", "onPrem") })).toEqual({
        attr_hosting: text("contains", "On-Premise"),
      });
      expect(run({ attr_hosting: text("notContains", "hybrid") })).toEqual({
        attr_hosting: text("notContains", "Hybrid Setup"),
      });
      // "cloud" is the key and, ignoring case, the label: it already matches.
      const same = { attr_hosting: text("contains", "cloud") };
      expect(run(same)).toBe(same);
    });

    it("leaves a contains that is not exactly one key", () => {
      const model = { attr_hosting: text("contains", "on") };
      expect(run(model)).toBe(model);
      const starts = { attr_hosting: text("startsWith", "onPrem") };
      expect(run(starts)).toBe(starts);
    });

    it("translates the comma-joined keys of an entire-cell filter", () => {
      expect(run({ attr_hosting: text("equals", "onPrem,cloud") })).toEqual({
        attr_hosting: text("equals", "On-Premise, Cloud"),
      });
      expect(run({ attr_hosting: text("equals", "hybrid") })).toEqual({
        attr_hosting: text("equals", "Hybrid Setup"),
      });
      // Already the labels, with or without the space after the comma.
      const settled = { attr_hosting: text("equals", "On-Premise, Cloud") };
      expect(run(settled)).toBe(settled);
      expect(run({ attr_hosting: text("equals", "On-Premise,Cloud") })).toEqual(settled);
    });

    it("leaves a joined text when any part is not a key", () => {
      const model = { attr_hosting: text("equals", "onPrem,nope") };
      expect(run(model)).toBe(model);
    });
  });

  it("does not split a single-valued column's text on commas", () => {
    const vocab: FilterVocabulary = { col: { kind: "labels", labels: { a: "Alpha", b: "Beta" } } };
    const model = { col: text("equals", "a,b") };
    expect(translateStoredFilterModel(model, vocab)).toBe(model);
  });

  it("translates inside a two-condition filter and keeps the untouched condition", () => {
    const keep = text("contains", "x");
    const model = {
      core_subtype: {
        filterType: "text",
        operator: "OR",
        conditions: [text("equals", "saas"), keep],
      },
    };
    const out = run(model) as typeof model;
    expect(out.core_subtype).toEqual({
      filterType: "text",
      operator: "OR",
      conditions: [text("equals", "Software as a Service"), keep],
    });
    expect(out.core_subtype.conditions[1]).toBe(keep);
    // A two-condition filter with nothing to translate is returned as it is.
    const settled = {
      core_subtype: { filterType: "text", operator: "AND", conditions: [keep, text("contains", "y")] },
    };
    expect(run(settled)).toBe(settled);
  });

  it("ignores an entry that is not a text filter, or has no text", () => {
    const model = {
      core_subtype: { filterType: "date", type: "equals", dateFrom: "2026-01-01 00:00:00" },
      core_approval_status: { filterType: "text", type: "equals" },
      attr_flag: "true",
      meta_created_by: { filterType: "text", type: 7, filter: "u-1" },
    };
    expect(run(model)).toBe(model);
  });

  describe("a column that is now a number filter", () => {
    it("turns a text equality on a number into the rounded number", () => {
      expect(run({ core_data_quality: text("equals", "84.6") })).toEqual({
        core_data_quality: { filterType: "number", type: "equals", filter: 85 },
      });
      expect(run({ core_data_quality: text("notEqual", " 20 ") })).toEqual({
        core_data_quality: { filterType: "number", type: "notEqual", filter: 20 },
      });
    });

    it("drops a text entry it cannot express as a number", () => {
      expect(run({ core_data_quality: text("contains", "8"), core_name: text("contains", "a") })).toEqual({
        core_name: text("contains", "a"),
      });
      expect(run({ core_data_quality: text("equals", "high") })).toEqual({});
      expect(run({ core_data_quality: text("equals", "") })).toEqual({});
      expect(run({ core_data_quality: text("equals", "Infinity") })).toEqual({});
      expect(run({ core_data_quality: { filterType: "text", type: 1, filter: "5" } })).toEqual({});
    });

    it("turns a blank or not-blank text entry into the number filter's own", () => {
      expect(run({ core_data_quality: { filterType: "text", type: "blank" } })).toEqual({
        core_data_quality: { filterType: "number", type: "blank" },
      });
      expect(run({ core_data_quality: { filterType: "text", type: "notBlank", filter: "x" } })).toEqual({
        core_data_quality: { filterType: "number", type: "notBlank" },
      });
    });

    it("keeps an entry that is already a number filter", () => {
      const model = { core_data_quality: { filterType: "number", type: "greaterThan", filter: 50 } };
      expect(run(model)).toBe(model);
    });
  });
});

describe("buildInventoryFilterVocabulary", () => {
  const upper = (p: { value?: unknown }) => `<${String(p.value)}>`;
  const INPUT = {
    typeKeys: ["App"],
    subtypeKeys: ["saas"],
    userIds: ["u-1"],
    fields: [
      { key: "crit", type: "single_select", options: [{ key: "high" }, { key: "low" }] },
      { key: "host", type: "multiple_select", options: [{ key: "cloud" }] },
      { key: "flag", type: "boolean" },
      { key: "cover", type: "percentage" },
      { key: "notes", type: "text" },
      { key: "bare", type: "single_select" },
    ],
  };
  const COLUMNS = [
    { colId: "core_type", valueFormatter: upper },
    { colId: "core_subtype", valueFormatter: upper },
    { colId: "core_lifecycle", valueFormatter: upper },
    { colId: "core_approval_status", valueFormatter: upper },
    { colId: "core_status", valueFormatter: upper },
    { colId: "meta_created_via", valueFormatter: upper },
    { colId: "meta_updated_via", valueFormatter: upper },
    { colId: "meta_created_by", valueFormatter: upper },
    { colId: "meta_updated_by", valueFormatter: upper },
    { field: "attr_crit", valueFormatter: upper },
    { field: "attr_host", valueFormatter: (p: { value?: unknown }) => `[${(p.value as string[]).join("|")}]` },
    { field: "attr_flag", valueFormatter: (p: { value?: unknown }) => (p.value ? "Yes" : "No") },
    { field: "attr_bare", valueFormatter: upper },
    { field: "attr_notes", valueFormatter: upper },
    { field: "attr_cover", valueFormatter: upper },
  ];
  const vocab = buildInventoryFilterVocabulary(COLUMNS, INPUT);

  it("reads each known key through the column's own formatter", () => {
    expect(vocab.core_type).toEqual({ kind: "labels", labels: { App: "<App>" }, multi: undefined });
    expect(vocab.core_subtype).toEqual({ kind: "labels", labels: { saas: "<saas>" }, multi: undefined });
    expect(vocab.meta_created_by).toEqual({ kind: "labels", labels: { "u-1": "<u-1>" }, multi: undefined });
    expect(vocab.meta_updated_by).toEqual(vocab.meta_created_by);
    expect(vocab.attr_crit).toEqual({
      kind: "labels",
      labels: { high: "<high>", low: "<low>" },
      multi: undefined,
    });
  });

  it("knows the fixed vocabularies: phases, approval, status and origins", () => {
    const keys = (colId: string) => Object.keys((vocab[colId] as { labels: object }).labels);
    expect(keys("core_lifecycle")).toEqual(["plan", "phaseIn", "active", "phaseOut", "endOfLife"]);
    expect(keys("core_approval_status")).toEqual(["DRAFT", "APPROVED", "BROKEN", "REJECTED"]);
    expect(keys("core_status")).toEqual(["ACTIVE", "ARCHIVED"]);
    expect(keys("meta_created_via")).toEqual(["web", "mcp", "api", "ext", "system"]);
    expect(keys("meta_updated_via")).toEqual(keys("meta_created_via"));
  });

  it("formats a multi-select key as a one-value list, and marks the column multi", () => {
    expect(vocab.attr_host).toEqual({ kind: "labels", labels: { cloud: "[cloud]" }, multi: true });
  });

  it("keys a boolean by its stored text", () => {
    expect(vocab.attr_flag).toEqual({
      kind: "labels",
      labels: { true: "Yes", false: "No" },
      multi: undefined,
    });
  });

  it("gives a select field without options an empty vocabulary, and other fields none", () => {
    expect(vocab.attr_bare).toEqual({ kind: "labels", labels: {}, multi: undefined });
    expect(vocab.attr_notes).toBeUndefined();
  });

  it("marks data quality and percentage columns as number filters", () => {
    expect(vocab.core_data_quality).toEqual({ kind: "number" });
    expect(vocab.attr_cover).toEqual({ kind: "number" });
  });

  it("skips a column that is absent or has no formatter, and a key it shows as nothing", () => {
    const sparse = buildInventoryFilterVocabulary(
      [
        { colId: "core_type" },
        { colId: "core_subtype", valueFormatter: () => "" },
        { colId: "core_status", valueFormatter: () => undefined },
      ],
      { ...INPUT, fields: [] },
    );
    expect(sparse.core_type).toBeUndefined();
    expect(sparse.core_lifecycle).toBeUndefined();
    expect(sparse.core_subtype).toEqual({ kind: "labels", labels: {}, multi: undefined });
    expect(sparse.core_status).toEqual({ kind: "labels", labels: {}, multi: undefined });
    expect(Object.keys(sparse).sort()).toEqual(["core_data_quality", "core_status", "core_subtype"]);
  });

  it("feeds translateStoredFilterModel", () => {
    const stored = {
      attr_crit: { filterType: "text", type: "equals", filter: "high" },
      attr_host: { filterType: "text", type: "contains", filter: "cloud" },
      attr_flag: { filterType: "text", type: "equals", filter: "true" },
    };
    expect(translateStoredFilterModel(stored, vocab)).toEqual({
      attr_crit: { filterType: "text", type: "equals", filter: "<high>" },
      attr_host: { filterType: "text", type: "contains", filter: "[cloud]" },
      attr_flag: { filterType: "text", type: "equals", filter: "Yes" },
    });
  });
});

describe("isPartOfFilterModel", () => {
  const a = { filterType: "text", type: "equals", filter: "A" };
  const b = { filterType: "text", type: "contains", filter: "B" };

  it("is true for the same entries, fewer entries and no entries", () => {
    expect(isPartOfFilterModel({ x: { ...a }, y: { ...b } }, { x: a, y: b })).toBe(true);
    expect(isPartOfFilterModel({ x: { ...a } }, { x: a, y: b })).toBe(true);
    expect(isPartOfFilterModel({}, { x: a })).toBe(true);
    expect(isPartOfFilterModel({}, {})).toBe(true);
  });

  it("is false for an entry that changed", () => {
    expect(isPartOfFilterModel({ x: { ...a, filter: "Z" } }, { x: a })).toBe(false);
  });

  it("is false for an entry on a column the stored model does not filter", () => {
    expect(isPartOfFilterModel({ x: a, z: b }, { x: a })).toBe(false);
    expect(isPartOfFilterModel({ toString: undefined }, {})).toBe(false);
  });
});

describe("the display-text marker on a stored model", () => {
  it("is a key no Inventory column id can be", () => {
    expect(DISPLAY_FILTER_MARK).toBe("__displayText");
  });

  it("marks a non-empty model for storing, without touching the input", () => {
    const model = { core_name: text("contains", "sap") };
    const marked = markDisplayFilterModel(model);
    expect(marked).toEqual({ core_name: text("contains", "sap"), __displayText: 1 });
    expect(marked).not.toBe(model);
    expect(model).toEqual({ core_name: text("contains", "sap") });
  });

  it("leaves an empty or missing model unmarked", () => {
    const empty = {};
    expect(markDisplayFilterModel(empty)).toBe(empty);
    expect(markDisplayFilterModel(empty)).toEqual({});
    expect(markDisplayFilterModel(null)).toBeNull();
    expect(markDisplayFilterModel(undefined)).toBeUndefined();
  });

  it("strips the marker on load and says the model is display text", () => {
    const stored = { core_name: text("contains", "sap"), __displayText: 1 };
    const read = readStoredFilterModel(stored);
    expect(read).toEqual({ model: { core_name: text("contains", "sap") }, isDisplayText: true });
    expect(Object.keys(read.model)).toEqual(["core_name"]);
    // The stored object is not mutated.
    expect(stored).toEqual({ core_name: text("contains", "sap"), __displayText: 1 });
  });

  it("returns an unmarked model as the same object, not display text", () => {
    const legacy = { core_subtype: text("equals", "business_app") };
    const read = readStoredFilterModel(legacy);
    expect(read.model).toBe(legacy);
    expect(read.isDisplayText).toBe(false);
    expect(readStoredFilterModel(null)).toEqual({ model: null, isDisplayText: false });
    expect(readStoredFilterModel(undefined)).toEqual({ model: undefined, isDisplayText: false });
  });

  it("strips a marker with any other value but does not trust it", () => {
    expect(readStoredFilterModel({ core_name: text("contains", "x"), __displayText: true })).toEqual({
      model: { core_name: text("contains", "x") },
      isDisplayText: false,
    });
  });

  it("round-trips: what is marked reads back as the same model, display text", () => {
    const model = { attr_tool: text("contains", "sap") };
    expect(readStoredFilterModel(markDisplayFilterModel(model))).toEqual({
      model,
      isDisplayText: true,
    });
  });
});

describe("storableFilterModel", () => {
  it("is null for a model holding only the marker, an empty model or none", () => {
    expect(storableFilterModel({ [DISPLAY_FILTER_MARK]: 1 })).toBeNull();
    expect(storableFilterModel({})).toBeNull();
    expect(storableFilterModel(null)).toBeNull();
    expect(storableFilterModel(undefined)).toBeNull();
  });

  it("returns a model with a real entry as the same object, marked or not", () => {
    const plain = { core_name: text("contains", "a") };
    expect(storableFilterModel(plain)).toBe(plain);
    const marked = { [DISPLAY_FILTER_MARK]: 1, core_name: text("contains", "a") };
    expect(storableFilterModel(marked)).toBe(marked);
  });
});
