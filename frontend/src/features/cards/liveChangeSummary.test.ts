import { describe, expect, it } from "vitest";
import type { Card, SectionDef } from "@/types";
import {
  MAX_NAMED_AREAS,
  formatAreaList,
  liveChangeAreas,
  liveChangeSubject,
  normalizeValue,
  sameValue,
  valueSignature,
  type LiveChangeView,
} from "./liveChangeSummary";
import { hierarchyChildrenSignature, relationListSignature } from "./liveListChange";

const COST: SectionDef = {
  section: "Cost & Ownership",
  translations: { de: "Kosten & Verantwortung" },
  fields: [
    { key: "owner", label: "Owner", type: "text" },
    { key: "totalCost", label: "Total cost", type: "cost" },
    { key: "score", label: "Score", type: "number" },
  ],
} as SectionDef;
const TECH: SectionDef = {
  section: "Technology",
  fields: [{ key: "stack", label: "Stack", type: "text" }],
} as SectionDef;
const DESC_EXTRA = [{ key: "purpose", label: "Purpose", type: "text" }] as SectionDef["fields"];

const ORDER = [
  "description",
  "eol",
  "lifecycle",
  "hierarchy",
  "successors",
  "tags",
  "custom:0",
  "custom:1",
  "relations",
];

function view(over: Partial<LiveChangeView> = {}): LiveChangeView {
  return {
    sectionOrder: ORDER,
    isSectionHidden: () => false,
    customSections: [COST, TECH],
    descriptionFields: DESC_EXTRA,
    hiddenFieldKeys: new Set(),
    derivedFieldKeys: new Set(),
    canViewCosts: true,
    hasHierarchy: true,
    labels: {
      name: "Name",
      subtype: "Subtype",
      description: "Description",
      lifecycle: "Lifecycle",
      hierarchy: "Hierarchy",
      tags: "Tags",
    },
    sectionTitle: (s) => `T:${s.section}`,
    ...over,
  };
}

const base = {
  id: "c1",
  type: "Application",
  name: "CRM",
  alias: "",
  subtype: "",
  description: "",
  status: "ACTIVE",
  approval_status: "DRAFT",
  data_quality: 40,
  lifecycle: { active: "2024-01-01" },
  attributes: { owner: "Ann", totalCost: 100, score: 3, stack: "Java" },
  tags: [
    { id: "t1", name: "A" },
    { id: "t2", name: "B" },
  ],
  stakeholders: [],
  updated_at: "2026-11-01T10:00:00Z",
} as unknown as Card;

const keys = (before: Card, after: Card, v = view()) =>
  liveChangeAreas(before, after, v).map((a) => a.key);
const changed = (patch: Partial<Card>) => ({ ...base, ...patch }) as Card;
const attrs = (patch: Record<string, unknown>) =>
  changed({ attributes: { ...base.attributes, ...patch } });

describe("normalizeValue / sameValue", () => {
  it("treats null, empty string, empty list, empty object and a missing key alike", () => {
    for (const v of [null, undefined, "", [], {}, { a: null, b: "" }]) {
      expect(normalizeValue(v)).toBeUndefined();
    }
    expect(sameValue(null, "")).toBe(true);
    expect(sameValue([], undefined)).toBe(true);
    expect(sameValue({ x: "" }, {})).toBe(true);
    expect(valueSignature(null)).toBe("");
  });

  it("ignores key order, and numeric formatting for a number, but not array order or text", () => {
    expect(sameValue({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(sameValue("10", 10, true)).toBe(true);
    expect(sameValue("10.50", 10.5, true)).toBe(true);
    expect(sameValue("-3", -3, true)).toBe(true);
    expect(sameValue(["1"], [1], true)).toBe(true);
    expect(sameValue("10", 11, true)).toBe(false);
    expect(sameValue("10a", 10, true)).toBe(false);
    // Text is compared verbatim: a numeric-looking string is still text.
    expect(sameValue("10", 10)).toBe(false);
    expect(sameValue("2.1", "2.10")).toBe(false);
    expect(sameValue("007", "7")).toBe(false);
    expect(normalizeValue("007")).toBe("007");
    expect(normalizeValue("007", true)).toBe(7);
    expect(sameValue([1, 2], [2, 1])).toBe(false);
    expect(sameValue("abc", "abd")).toBe(false);
    expect(sameValue("10a", 10)).toBe(false);
    expect(sameValue(true, false)).toBe(false);
    expect(valueSignature({ b: [1], a: "x" })).toBe('{"a":"x","b":[1]}');
  });
});

describe("liveChangeAreas", () => {
  it("compares a text field verbatim and a number, cost or percentage field as a number", () => {
    const v = view({
      customSections: [
        {
          section: "Figures",
          fields: [
            { key: "code", label: "Code", type: "text" },
            { key: "n", label: "N", type: "number" },
            { key: "share", label: "Share", type: "percentage" },
            { key: "price", label: "Price", type: "cost" },
          ],
        } as SectionDef,
      ],
      sectionOrder: ["custom:0"],
    });
    const before = changed({ attributes: { code: "2.1", n: 10, share: 5, price: 100 } });
    expect(
      keys(before, changed({ attributes: { code: "2.1", n: "10.0", share: "5", price: "100" } }), v),
    ).toEqual([]);
    expect(
      keys(before, changed({ attributes: { code: "2.10", n: 10, share: 5, price: 100 } }), v),
    ).toEqual(["custom:Figures"]);
    expect(keys(changed({ name: "007" }), changed({ name: "7" }), v)).toEqual(["name"]);
  });

  it("tolerates malformed schema entries", () => {
    const v = view({
      customSections: [
        { section: "No fields" } as unknown as SectionDef,
        null as unknown as SectionDef,
        { section: "Odd", fields: "x" } as unknown as SectionDef,
        "nope" as unknown as SectionDef,
        TECH,
      ],
      sectionOrder: ["custom:0", "custom:1", "custom:2", "custom:3", "custom:4", "description"],
      descriptionFields: undefined as unknown as SectionDef["fields"],
    });
    expect(keys(base, attrs({ stack: "Go" }), v)).toEqual(["custom:Technology"]);
    expect(keys(base, changed({ description: "new" }), v)).toEqual(["description"]);
  });

  it("finds nothing in an identical card or one that differs only in empty values", () => {
    expect(keys(base, { ...base })).toEqual([]);
    const blanked = changed({
      alias: null as unknown as string,
      subtype: undefined,
      description: undefined,
      attributes: { ...base.attributes, extra: "" },
    });
    expect(keys(base, blanked)).toEqual([]);
  });

  it("does not count derived changes: score, updated_at, status of the stream", () => {
    const after = changed({
      data_quality: 95,
      updated_at: "2026-11-02T10:00:00Z",
      updated_by_name: "Jane",
      updated_via: "web",
    });
    expect(keys(base, after)).toEqual([]);
  });

  it("does not count a calculated field", () => {
    expect(keys(base, attrs({ score: 9 }), view({ derivedFieldKeys: new Set(["score"]) }))).toEqual(
      [],
    );
    expect(keys(base, attrs({ score: 9 }))).toEqual(["custom:Cost & Ownership"]);
  });

  it.each([
    ["name", { name: "CRM 2" }],
    ["name", { alias: "Sales" }],
    ["subtype", { subtype: "saas" }],
    ["description", { description: "New text" }],
    ["lifecycle", { lifecycle: { active: "2024-01-01", phaseOut: "2027-01-01" } }],
    ["lifecycle", { lifecycle_maintained: { ext: "x", name: "X", phases: ["active"] } }],
    ["hierarchy", { parent_id: "p1" }],
    ["hierarchy", { parent_label: "part of" }],
    ["tags", { tags: [{ id: "t3", name: "C" }] }],
  ] as Array<[string, Partial<Card>]>)("detects %s alone (%o)", (key, patch) => {
    expect(keys(base, changed(patch))).toEqual([key]);
  });

  it.each(["APPROVED", "BROKEN", "REJECTED"])(
    "does not count an approval status change to %s on its own",
    (status) => {
      expect(liveChangeAreas(base, changed({ approval_status: status }), view())).toEqual([]);
    },
  );

  it("names only the edited areas when an edit also flips the approval status", () => {
    const approved = changed({ approval_status: "APPROVED" });
    const after = {
      ...approved,
      approval_status: "BROKEN",
      subtype: "saas",
      lifecycle: { active: "2024-01-01", phaseOut: "2027-01-01" },
    } as Card;
    expect(liveChangeAreas(approved, after, view()).map((a) => [a.key, a.label])).toEqual([
      ["subtype", "Subtype"],
      ["lifecycle", "Lifecycle"],
    ]);
  });

  it("counts one tag swapped for another", () => {
    expect(keys(base, changed({ tags: [{ id: "t1", name: "A" }, { id: "t3", name: "C" }] } as Partial<Card>))).toEqual([
      "tags",
    ]);
  });

  it("does not count tag order or a renamed tag", () => {
    expect(
      keys(
        base,
        changed({
          tags: [
            { id: "t2", name: "B" },
            { id: "t1", name: "renamed" },
          ],
        }),
      ),
    ).toEqual([]);
  });

  it("reports the Description section for its extra fields", () => {
    expect(keys(base, attrs({ purpose: "Sell" }))).toEqual(["description"]);
  });

  it("names an attribute section by its localized title and anchors it", () => {
    const areas = liveChangeAreas(base, attrs({ owner: "Bob" }), view());
    expect(areas).toEqual([
      {
        key: "custom:Cost & Ownership",
        anchor: "card-section-custom-cost-ownership",
        label: "T:Cost & Ownership",
      },
    ]);
  });

  it("gives every built-in area its anchor, header areas none", () => {
    const after = changed({
      name: "X",
      subtype: "s",
      approval_status: "APPROVED",
      description: "d",
      lifecycle: { plan: "2023-01-01" },
      parent_id: "p",
      tags: [],
    });
    expect(liveChangeAreas(base, after, view()).map((a) => [a.key, a.anchor, a.label])).toEqual([
      ["name", null, "Name"],
      ["subtype", null, "Subtype"],
      ["description", "card-section-description", "Description"],
      ["lifecycle", "card-section-lifecycle", "Lifecycle"],
      ["hierarchy", "card-section-hierarchy", "Hierarchy"],
      ["tags", "card-section-tags", "Tags"],
    ]);
  });

  it("orders the sections as the page shows them", () => {
    const after = changed({
      description: "d",
      tags: [],
      attributes: { ...base.attributes, stack: "Go", owner: "Bob" },
    });
    expect(keys(base, after)).toEqual([
      "description",
      "tags",
      "custom:Cost & Ownership",
      "custom:Technology",
    ]);
    const reordered = view({ sectionOrder: ["custom:1", "tags", "custom:0", "description"] });
    expect(keys(base, after, reordered)).toEqual([
      "custom:Technology",
      "tags",
      "custom:Cost & Ownership",
      "description",
    ]);
  });

  it("skips sections the type hides", () => {
    const after = changed({
      description: "d",
      lifecycle: {},
      tags: [],
      parent_id: "p",
      attributes: { ...base.attributes, stack: "Go" },
    });
    const hidden = new Set(["description", "lifecycle", "tags", "hierarchy", "custom:1"]);
    expect(keys(base, after, view({ isSectionHidden: (k) => hidden.has(k) }))).toEqual([]);
  });

  it("skips hidden fields, and cost fields for a viewer who may not see costs", () => {
    expect(keys(base, attrs({ owner: "Bob" }), view({ hiddenFieldKeys: new Set(["owner"]) }))).toEqual(
      [],
    );
    expect(keys(base, attrs({ totalCost: 5 }), view({ canViewCosts: false }))).toEqual([]);
    expect(keys(base, attrs({ totalCost: 5 }))).toEqual(["custom:Cost & Ownership"]);
    expect(keys(base, attrs({ purpose: "x" }), view({ descriptionFields: [] }))).toEqual([]);
  });

  it("ignores the parent on a type without a hierarchy", () => {
    expect(keys(base, changed({ parent_id: "p" }), view({ hasHierarchy: false }))).toEqual([]);
  });

  it("ignores attributes no visible section carries and a section index out of range", () => {
    expect(keys(base, attrs({ stray: "x" }))).toEqual([]);
    expect(
      keys(base, attrs({ owner: "Bob" }), view({ sectionOrder: ["custom:7"], customSections: [] })),
    ).toEqual([]);
  });
});

describe("formatAreaList", () => {
  const more = (n: number) => `${n} more`;
  it("joins in the UI language", () => {
    expect(formatAreaList(["Lifecycle"], "en", more)).toBe("Lifecycle");
    expect(formatAreaList(["Lifecycle", "Tags"], "en", more)).toBe("Lifecycle and Tags");
    expect(formatAreaList(["A", "B", "C"], "en", more)).toBe("A, B, and C");
    expect(formatAreaList(["A", "B"], "de", more)).toBe("A und B");
  });
  it(`names at most ${MAX_NAMED_AREAS}, then says how many more`, () => {
    expect(MAX_NAMED_AREAS).toBe(3);
    expect(formatAreaList(["A", "B", "C", "D"], "en", more)).toBe("A, B, C, and 1 more");
    expect(formatAreaList(["A", "B", "C", "D", "E"], "en", more)).toBe("A, B, C, and 2 more");
  });
  it("falls back to a comma list on a locale Intl refuses", () => {
    expect(formatAreaList(["A", "B"], "not a locale!", more)).toBe("A, B");
  });
});

describe("liveChangeSubject", () => {
  const subjects = {
    api: "An integration",
    mcp: "An AI assistant",
    ext: "An installed extension",
    system: "An automation",
  };
  const moved = (patch: Partial<Card>) =>
    changed({ updated_at: "2026-11-02T08:00:00Z", ...patch });

  it("names the person when updated_at moved", () => {
    expect(liveChangeSubject(base, moved({ updated_by_name: "Jane Doe", updated_by: "u-9" }), subjects)).toBe(
      "Jane Doe",
    );
    // A person acting through an extension is still the person.
    expect(liveChangeSubject(base, moved({ updated_by_name: "Jane Doe", updated_via: "ext" }), subjects)).toBe(
      "Jane Doe",
    );
  });

  it.each([
    ["api", "An integration"],
    ["mcp", "An AI assistant"],
    ["ext", "An installed extension"],
    ["system", "An automation"],
  ])("names the channel %s when no person is known", (via, expected) => {
    expect(liveChangeSubject(base, moved({ updated_via: via, updated_by_name: null }), subjects)).toBe(
      expected,
    );
  });

  it("has no subject when updated_at did not move, or nothing names anyone", () => {
    expect(liveChangeSubject(base, changed({ updated_by_name: "Jane" }), subjects)).toBeNull();
    // Same instant, different spelling.
    expect(
      liveChangeSubject(base, changed({ updated_at: "2026-11-01T10:00:00.000Z", updated_by_name: "Jane" }), subjects),
    ).toBeNull();
    expect(liveChangeSubject(base, moved({ updated_via: "web", updated_by_name: "  " }), subjects)).toBeNull();
    expect(liveChangeSubject(base, moved({ updated_via: null }), subjects)).toBeNull();
    expect(liveChangeSubject(base, changed({ updated_at: undefined, updated_by_name: "J" }), subjects)).toBeNull();
    expect(liveChangeSubject(base, changed({ updated_at: "garbage", updated_by_name: "J" }), subjects)).toBeNull();
  });

  it("counts a first updated_at as moved, and never returns an id", () => {
    const before = changed({ updated_at: undefined });
    expect(liveChangeSubject(before, moved({ updated_by_name: "Jane" }), subjects)).toBe("Jane");
    expect(liveChangeSubject(base, moved({ updated_by: "u-9", updated_by_name: null }), subjects)).toBeNull();
  });
});

describe("list signatures", () => {
  const rel = (id: string, patch: Record<string, unknown> = {}) => ({
    id,
    type: "uses",
    source_id: "c1",
    target_id: `t-${id}`,
    target: { id: `t-${id}`, type: "App", name: `T ${id}` },
    ...patch,
  });
  it("is the same list whatever the order or empty values", () => {
    expect(relationListSignature([rel("a"), rel("b")] as never)).toBe(
      relationListSignature([rel("b"), rel("a", { description: "", attributes: {} })] as never),
    );
    expect(relationListSignature([])).toBe("[]");
  });
  it("is the same list in every order of three", () => {
    const [a, b, c] = [rel("a"), rel("b"), rel("c")];
    const orders = [
      [a, b, c],
      [a, c, b],
      [b, a, c],
      [b, c, a],
      [c, a, b],
      [c, b, a],
    ];
    const relSigs = new Set(orders.map((o) => relationListSignature(o as never)));
    expect(relSigs.size).toBe(1);
    const h = (children: unknown[]) => ({ ancestors: [], children, level: 0 }) as never;
    const kid = (id: string) => ({ id, name: id, type: "App" });
    const kidOrders = orders.map((o) => o.map((r) => kid(r.id)));
    expect(new Set(kidOrders.map((o) => hierarchyChildrenSignature(h(o)))).size).toBe(1);
  });
  it("differs on a new, removed or edited relation", () => {
    const one = relationListSignature([rel("a")] as never);
    expect(relationListSignature([rel("a"), rel("b")] as never)).not.toBe(one);
    expect(relationListSignature([rel("a", { description: "x" })] as never)).not.toBe(one);
    expect(relationListSignature([rel("a", { lifecycle: { active: "2025-01-01" } })] as never)).not.toBe(one);
    expect(
      relationListSignature([rel("a", { target: { id: "t-a", type: "App", name: "Renamed" } })] as never),
    ).not.toBe(one);
  });
  it("compares hierarchy children", () => {
    const h = (children: unknown[]) => ({ ancestors: [], children, level: 0 }) as never;
    const c = (id: string, name = id) => ({ id, name, type: "App" });
    expect(hierarchyChildrenSignature(h([c("a"), c("b")]))).toBe(
      hierarchyChildrenSignature(h([c("b"), c("a")])),
    );
    expect(hierarchyChildrenSignature(h([]))).toBe("[]");
    expect(hierarchyChildrenSignature(h([c("a", "x")]))).not.toBe(hierarchyChildrenSignature(h([c("a")])));
    expect(hierarchyChildrenSignature(h([c("a")]))).not.toBe(hierarchyChildrenSignature(h([])));
  });
});
