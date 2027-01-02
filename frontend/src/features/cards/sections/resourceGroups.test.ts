import { describe, expect, it } from "vitest";
import type { ResourceSort } from "@/lib/resourceSortPrefs";
import type { ResourceType, ResourceTypeKind } from "@/types";
import { fileCategoryKey, groupResources, linkHost, linkTypeKey } from "./resourceGroups";

const row = (id: string, name: string, type: string | null = null, created_at: string | null = null) => ({
  id,
  name,
  type,
  created_at,
});

function registry(
  ...types: [kind: ResourceTypeKind, key: string, label: string, sort_order: number, enabled?: boolean][]
): Record<string, ResourceType> {
  return Object.fromEntries(
    types.map(([kind, key, label, sort_order, is_enabled = true]) => [
      `${kind}:${key}`,
      {
        id: key,
        kind,
        key,
        label,
        description: null,
        icon: null,
        is_enabled,
        built_in: false,
        sort_order,
        translations: {},
      },
    ]),
  );
}

const group = (
  rows: ReturnType<typeof row>[],
  types: Record<string, ResourceType> = {},
  sort: ResourceSort = "name",
  locale = "en",
) => groupResources(rows, (r) => r.type, types, "link_type", sort, locale);

const keys = (...args: Parameters<typeof group>) => group(...args).map((g) => g.key);
const ids = (...args: Parameters<typeof group>) => group(...args).flatMap((g) => g.rows.map((r) => r.id));

/** Every order the keys can arrive in gives the same groups. */
function expectOrder(types: Record<string, ResourceType>, expected: (string | null)[]) {
  const rows = expected.map((key, i) => row(`r${i}`, "x", key));
  expect(keys(rows, types)).toEqual(expected);
  expect(keys([...rows].reverse(), types)).toEqual(expected);
}

describe("groupResources — groups", () => {
  it("returns nothing for no rows", () => {
    expect(group([])).toEqual([]);
  });

  it("keeps every row of a type in one group", () => {
    const rows = [row("1", "a", "x"), row("2", "b"), row("3", "c", "x")];
    expect(group(rows)).toEqual([
      { key: "x", rows: [rows[0], rows[2]] },
      { key: null, rows: [rows[1]] },
    ]);
  });

  it("follows the admin's sort order, not the labels", () => {
    expectOrder(registry(["link_type", "a", "Alpha", 20], ["link_type", "z", "Zulu", 10]), ["z", "a"]);
  });

  it("settles equal sort orders by label, then key", () => {
    expectOrder(
      registry(
        ["link_type", "a", "Zulu", 10],
        ["link_type", "b", "Same", 10],
        ["link_type", "c", "Same", 10],
      ),
      ["b", "c", "a"],
    );
  });

  it("keeps a disabled type in its slot", () => {
    expectOrder(
      registry(
        ["link_type", "one", "One", 1],
        ["link_type", "two", "Two", 2, false],
        ["link_type", "three", "Three", 3],
      ),
      ["one", "two", "three"],
    );
  });

  it("puts keys the registry no longer knows after it, and untyped rows last", () => {
    expectOrder(registry(["link_type", "zulu", "Zulu", 99]), ["zulu", "alpha", "beta", null]);
  });

  it("does not take a type of the other kind for its own", () => {
    expectOrder(
      registry(["file_category", "b", "B", 1], ["link_type", "c", "C", 2]),
      ["c", "a", "b"],
    );
  });
});

describe("groupResources — rows", () => {
  const OLD = "2026-01-01T00:00:00Z";
  const NEW = "2026-01-02T00:00:00Z";

  it("sorts names the way people read them: numbers by value, case ignored", () => {
    const rows = [row("1", "Doc 10"), row("2", "doc 2"), row("3", "DOC 1")];
    expect(ids(rows)).toEqual(["3", "2", "1"]);
  });

  it("collates in the interface language", () => {
    const rows = [row("z", "Zebra"), row("a", "Århus")];
    expect(ids(rows, {}, "name", "en")).toEqual(["a", "z"]);
    expect(ids(rows, {}, "name", "da")).toEqual(["z", "a"]);
  });

  it("sorts by the date added, in both directions", () => {
    const rows = [row("1", "a", null, OLD), row("2", "b", null, NEW), row("3", "c", null, null)];
    expect(ids(rows, {}, "newest")).toEqual(["2", "1", "3"]);
    expect(ids(rows, {}, "oldest")).toEqual(["3", "1", "2"]);
  });

  it("settles equal names by newest, then id", () => {
    const rows = [row("3", "a", null, OLD), row("2", "a", null, OLD), row("9", "a", null, NEW)];
    expect(ids(rows)).toEqual(["9", "2", "3"]);
  });

  it.each(["newest", "oldest"] as const)("settles equal dates by name, then id (%s)", (sort) => {
    const rows = [row("1", "b", null, OLD), row("3", "a", null, OLD), row("2", "a", null, OLD)];
    expect(ids(rows, {}, sort)).toEqual(["2", "3", "1"]);
  });

  it("leaves the caller's list as it was", () => {
    const rows = [row("2", "b"), row("1", "a")];
    group(rows);
    expect(rows.map((r) => r.id)).toEqual(["2", "1"]);
  });
});

describe("type keys", () => {
  it("reads an empty link type and the legacy default as no type", () => {
    expect(linkTypeKey({ type: "" })).toBeNull();
    expect(linkTypeKey({ type: "link" })).toBeNull();
    expect(linkTypeKey({ type: "contract" })).toBe("contract");
  });

  it("reads a missing or empty category as none", () => {
    expect(fileCategoryKey({ category: null })).toBeNull();
    expect(fileCategoryKey({ category: "" })).toBeNull();
    expect(fileCategoryKey({ category: "design" })).toBe("design");
  });
});

describe("linkHost", () => {
  it.each([
    ["https://wiki.example.com/a/b?c=d", "wiki.example.com"],
    ["https://www.example.com", "example.com"],
    ["https://awww.example.com", "awww.example.com"],
    ["https://docs.www.example.com", "docs.www.example.com"],
    ["http://intranet:8080/x", "intranet:8080"],
    ["mailto:owner@example.com?subject=Hi", "owner@example.com"],
    ["mailto:", null],
    ["wiki.example.com", null],
    ["", null],
    [null, null],
  ])("%s → %s", (url, host) => {
    expect(linkHost(url)).toBe(host);
  });
});
