import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn() },
}));

import { api } from "@/api/client";

// The hook caches at module level, so each test re-imports a fresh module.
describe("useDiagramNotation", () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset();
    vi.resetModules();
  });

  it("fetches the default notation when nothing primed it", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ notation: "archimate" });
    const { useDiagramNotation } = await import("./useDiagramNotation");
    const { result } = renderHook(() => useDiagramNotation());

    await waitFor(() => expect(result.current).toBe("archimate"));
    expect(api.get).toHaveBeenCalledWith("/settings/diagram-notation");
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("is the house style before the read lands", async () => {
    vi.mocked(api.get).mockReturnValue(new Promise(() => {}));
    const { useDiagramNotation } = await import("./useDiagramNotation");
    const { result } = renderHook(() => useDiagramNotation());
    expect(result.current).toBe("standard");
  });

  it("falls back to the house style on an error or an unknown value", async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error("boom"));
    const mod = await import("./useDiagramNotation");
    const { result } = renderHook(() => mod.useDiagramNotation());
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1));
    expect(result.current).toBe("standard");

    vi.resetModules();
    vi.mocked(api.get).mockResolvedValueOnce({ notation: "uml" });
    const mod2 = await import("./useDiagramNotation");
    const second = renderHook(() => mod2.useDiagramNotation());
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
    expect(second.result.current).toBe("standard");
  });

  it("fires one request for consumers that mount in the same tick", async () => {
    let resolve: (v: unknown) => void = () => {};
    vi.mocked(api.get).mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const { useDiagramNotation } = await import("./useDiagramNotation");
    const a = renderHook(() => useDiagramNotation());
    const b = renderHook(() => useDiagramNotation());
    expect(api.get).toHaveBeenCalledTimes(1);

    await act(async () => resolve({ notation: "archimate" }));
    await waitFor(() => expect(a.result.current).toBe("archimate"));
    expect(b.result.current).toBe("archimate");
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("skips the fetch when primed and follows later invalidations", async () => {
    const mod = await import("./useDiagramNotation");
    mod.invalidateDiagramNotation("archimate");

    const { result } = renderHook(() => mod.useDiagramNotation());
    expect(result.current).toBe("archimate");
    expect(api.get).not.toHaveBeenCalled();

    act(() => mod.invalidateDiagramNotation("standard"));
    expect(result.current).toBe("standard");
  });

  it("toDiagramNotation keeps the two known values and defaults the rest", async () => {
    const { toDiagramNotation } = await import("./useDiagramNotation");
    expect(toDiagramNotation("archimate")).toBe("archimate");
    expect(toDiagramNotation("standard")).toBe("standard");
    expect(toDiagramNotation(undefined)).toBe("standard");
    expect(toDiagramNotation("ARCHIMATE")).toBe("standard");
  });
});
