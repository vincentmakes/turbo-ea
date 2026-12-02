import { afterEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";

import i18n from "@/i18n";
import { useStakeholderFilterFacets } from "./useStakeholderFilterFacets";
import type { StakeholderFilterFacetsInput } from "./useStakeholderFilterFacets";

const ROLES = [
  { key: "owner", label: "Business Owner", translations: { label: { de: "Geschäftsverantwortlicher" } } },
  { key: "lead", label: "Lead", translations: {} },
];
const PEOPLE = [
  { id: "u-ben", display_name: "Ben" },
  { id: "u-anna", display_name: "Anna" },
];
const ITEMS = [
  { stakeholders: { owner: ["u-ben", "u-anna"] } },
  { stakeholders: { lead: ["u-ben"] } },
  { stakeholders: null },
];

const input = (over: Partial<StakeholderFilterFacetsInput> = {}): StakeholderFilterFacetsInput => ({
  roles: ROLES,
  people: PEOPLE,
  items: ITEMS,
  picks: {},
  ...over,
});

afterEach(async () => {
  await act(async () => {
    await i18n.changeLanguage("en");
  });
});

describe("useStakeholderFilterFacets", () => {
  it("builds one facet per payload role, holders sorted by name", () => {
    const { result } = renderHook(() => useStakeholderFilterFacets(input()));
    expect(result.current.facets).toEqual([
      {
        roleKey: "owner",
        label: "Business Owner",
        options: [
          { key: "u-anna", label: "Anna" },
          { key: "u-ben", label: "Ben" },
        ],
      },
      { roleKey: "lead", label: "Lead", options: [{ key: "u-ben", label: "Ben" }] },
    ]);
    expect(result.current.roleKeys).toEqual(new Set(["owner", "lead"]));
  });

  it("resolves a role's label in the current locale", async () => {
    const { result } = renderHook(() => useStakeholderFilterFacets(input()));
    expect(result.current.facets[0].label).toBe("Business Owner");
    await act(async () => {
      await i18n.changeLanguage("de");
    });
    expect(result.current.facets.map((f) => f.label)).toEqual(["Geschäftsverantwortlicher", "Lead"]);
  });

  it("keeps a picked person who no longer holds the role, under the translated notice", () => {
    const { result } = renderHook(() =>
      useStakeholderFilterFacets(input({ picks: { lead: ["u-gone"] } })),
    );
    expect(result.current.facets[1].options).toEqual([
      { key: "u-ben", label: "Ben" },
      { key: "u-gone", label: i18n.t("reports:portfolio.stakeholderNoLongerAssigned") },
    ]);
  });

  it("offers nothing, and no role keys, without the payload's roles", () => {
    const { result } = renderHook(() => useStakeholderFilterFacets(input({ roles: undefined })));
    expect(result.current.facets).toEqual([]);
    expect(result.current.roleKeys).toBeUndefined();
  });

  it("follows the payload when it changes", () => {
    const { result, rerender } = renderHook((props: StakeholderFilterFacetsInput) =>
      useStakeholderFilterFacets(props), { initialProps: input() },
    );
    expect(result.current.facets).toHaveLength(2);
    rerender(input({ roles: [ROLES[1]], items: [{ stakeholders: { lead: ["u-anna"] } }] }));
    expect(result.current.facets).toEqual([
      { roleKey: "lead", label: "Lead", options: [{ key: "u-anna", label: "Anna" }] },
    ]);
    expect(result.current.roleKeys).toEqual(new Set(["lead"]));
  });
});
