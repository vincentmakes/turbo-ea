/**
 * The mandatory built-ins still empty on a card (#1527), as the server lists
 * them: asked only for a type that marks one, asked again on every new card
 * object, and never shown for another card.
 */
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  ApiError: class extends Error {},
  isAbortError: () => false,
}));

import { api } from "@/api/client";
import type { Card, CardType, DataQualityBreakdown } from "@/types";
import { useBlockedBuiltins } from "./useBlockedBuiltins";

const REQUIRING = { key: "Application", section_config: { __required: ["description"] } } as unknown as CardType;
const NOT_REQUIRING = { key: "Application", section_config: {} } as unknown as CardType;

const card = (id: string) => ({ id, type: "Application" }) as unknown as Card;

function dq(builtins: string[]): DataQualityBreakdown {
  return {
    score: 0,
    ungated_score: 0,
    total_weight: 1,
    filled_weight: 0,
    blocked_by_required: [],
    blocked_by_required_builtins: builtins,
    factors: [],
  };
}

type Props = { card: Card; type: CardType | undefined };
const setup = (initial: Props) =>
  renderHook((p: Props) => useBlockedBuiltins(p.card, p.type), { initialProps: initial });

beforeEach(() => {
  vi.mocked(api.get).mockReset();
  vi.mocked(api.get).mockResolvedValue(dq(["description"]));
});

describe("useBlockedBuiltins", () => {
  it("asks nothing for a type that marks no built-in, or an unknown type", () => {
    for (const type of [NOT_REQUIRING, undefined]) {
      const { result } = setup({ card: card("a"), type });
      expect(result.current).toEqual([]);
    }
    expect(api.get).not.toHaveBeenCalled();
  });

  it("asks nothing when every listed built-in can never apply on the type", () => {
    const inapplicable = {
      key: "Application",
      section_config: {
        __required: ["description", "lifecycle", "subtype"],
        description: { hidden: true },
        lifecycle: { hidden: true },
      },
      subtypes: [],
    } as unknown as CardType;
    const { result } = setup({ card: card("a"), type: inapplicable });
    expect(result.current).toEqual([]);
    expect(api.get).not.toHaveBeenCalled();
  });

  it.each([
    ["Description with its section shown", { __required: ["description"], lifecycle: { hidden: true } }, []],
    ["Lifecycle with its section shown", { __required: ["lifecycle"], description: { hidden: true } }, []],
    ["Subtype on a type with subtypes", { __required: ["subtype"] }, [{ key: "a", label: "A" }]],
    ["Stakeholders, whatever is hidden", { __required: ["stakeholders"], description: { hidden: true } }, []],
    [
      "one applicable among inapplicable ones",
      { __required: ["description", "lifecycle", "subtype"], description: { hidden: true } },
      [],
    ],
  ])("asks the server when at least one applies: %s", async (_name, sectionConfig, subtypes) => {
    const type = { key: "Application", section_config: sectionConfig, subtypes } as unknown as CardType;
    const { result } = setup({ card: card("a"), type });
    await waitFor(() => expect(result.current).toEqual(["description"]));
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.get).mock.calls[0][0]).toBe("/cards/a/data-quality");
  });

  it("returns the server's list for the card", async () => {
    const { result } = setup({ card: card("a"), type: REQUIRING });
    await waitFor(() => expect(result.current).toEqual(["description"]));
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.get).mock.calls[0][0]).toBe("/cards/a/data-quality");
  });

  it("asks again for every new card object, not for a re-render with the same one", async () => {
    const first = card("a");
    const { result, rerender } = setup({ card: first, type: REQUIRING });
    await waitFor(() => expect(result.current).toEqual(["description"]));
    rerender({ card: first, type: REQUIRING });
    expect(api.get).toHaveBeenCalledTimes(1);

    vi.mocked(api.get).mockResolvedValue(dq([]));
    rerender({ card: card("a"), type: REQUIRING });
    await waitFor(() => expect(result.current).toEqual([]));
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.get).mock.calls[1][0]).toBe("/cards/a/data-quality");
  });

  it("never shows one card's list on another while the other's is loading", async () => {
    const { result, rerender } = setup({ card: card("a"), type: REQUIRING });
    await waitFor(() => expect(result.current).toEqual(["description"]));
    let resolve: (v: DataQualityBreakdown) => void = () => {};
    vi.mocked(api.get).mockReturnValue(new Promise((r) => (resolve = r)));
    rerender({ card: card("b"), type: REQUIRING });
    expect(result.current).toEqual([]);
    resolve(dq(["description"]));
    await waitFor(() => expect(result.current).toEqual(["description"]));
    expect(vi.mocked(api.get).mock.calls[1][0]).toBe("/cards/b/data-quality");
  });

  it("drops the list once the type stops requiring any built-in", async () => {
    const { result, rerender } = setup({ card: card("a"), type: REQUIRING });
    await waitFor(() => expect(result.current).toEqual(["description"]));
    rerender({ card: card("a"), type: NOT_REQUIRING });
    expect(result.current).toEqual([]);
  });

  it("reads an answer without the key as none", async () => {
    const old: Partial<DataQualityBreakdown> = dq(["x"]);
    delete old.blocked_by_required_builtins;
    vi.mocked(api.get).mockResolvedValue(old);
    const { result } = setup({ card: card("a"), type: REQUIRING });
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current).toEqual([]));
  });
});
