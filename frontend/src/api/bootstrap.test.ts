/**
 * `primeBootstrap` pushes `/settings/bootstrap` into the per-hook singleton
 * caches. These tests cover the retention windows the Audit log reads; each
 * test re-imports fresh modules because both the primer and the hooks memoise
 * at module level.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn() },
}));

import { api } from "@/api/client";

const BASE = {
  currency: "EUR",
  date_format: "YYYY-MM-DD",
  app_title: "Turbo EA",
  navbar_bg: "",
  navbar_fg: "",
  bpm_enabled: true,
  ppm_enabled: false,
  turbolens_enabled: false,
  grc_enabled: true,
  sponsor_button_enabled: true,
  gamification_enabled: false,
  file_uploads_enabled: true,
  enabled_locales: ["en"],
  fiscal_year_start: 1,
  archive_retention_days: 30,
  bpm_row_order: [],
  show_principles_tab: true,
  compliance_regulations: [],
  resource_types: [],
  login_tagline: "",
  login_tagline_hidden: false,
  login_help_text: "",
  login_help_link: "",
  smtp_configured: false,
};

async function fresh() {
  vi.resetModules();
  const boot = await import("./bootstrap");
  return { boot };
}

beforeEach(() => {
  vi.mocked(api.get).mockReset();
});

describe("primeBootstrap — audit-log retention", () => {
  it("primes both retention windows from one bootstrap read", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get).mockResolvedValueOnce({
      ...BASE,
      audit_log_retention_days: 180,
      mutation_batch_retention_days: 21,
    });
    await boot.primeBootstrap();
    expect(api.get).toHaveBeenCalledWith("/settings/bootstrap");

    // The hook is now primed: mounting it must not fetch its own endpoint.
    const { renderHook } = await import("@testing-library/react");
    const { useAuditLogRetentionDays } = await import("@/hooks/useAuditLogRetentionDays");
    const { result } = renderHook(() => useAuditLogRetentionDays());
    expect(result.current.auditLogRetentionDays).toBe(180);
    expect(result.current.mutationBatchRetentionDays).toBe(21);
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("keeps 0 (keep forever) rather than treating it as missing", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get).mockResolvedValueOnce({
      ...BASE,
      audit_log_retention_days: 0,
      mutation_batch_retention_days: 15,
    });
    await boot.primeBootstrap();
    const { renderHook } = await import("@testing-library/react");
    const { useAuditLogRetentionDays } = await import("@/hooks/useAuditLogRetentionDays");
    const { result } = renderHook(() => useAuditLogRetentionDays());
    expect(result.current.auditLogRetentionDays).toBe(0);
  });

  it("leaves the hook unprimed when an older backend sends neither field", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get).mockResolvedValueOnce({ ...BASE });
    await boot.primeBootstrap();
    vi.mocked(api.get).mockResolvedValueOnce({ days: 99 });
    const { renderHook, waitFor } = await import("@testing-library/react");
    const { useAuditLogRetentionDays } = await import("@/hooks/useAuditLogRetentionDays");
    const { result } = renderHook(() => useAuditLogRetentionDays());
    // Not primed, so the hook falls back to its own endpoint.
    await waitFor(() => expect(result.current.auditLogRetentionDays).toBe(99));
    expect(api.get).toHaveBeenLastCalledWith("/settings/audit-log-retention-days");
    expect(result.current.mutationBatchRetentionDays).toBe(15);
  });

  it("primes the batch window alone when only it is present", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get).mockResolvedValueOnce({ ...BASE, mutation_batch_retention_days: 3 });
    await boot.primeBootstrap();
    const { renderHook } = await import("@testing-library/react");
    const { useAuditLogRetentionDays } = await import("@/hooks/useAuditLogRetentionDays");
    const { result } = renderHook(() => useAuditLogRetentionDays());
    expect(result.current.mutationBatchRetentionDays).toBe(3);
    expect(result.current.auditLogRetentionDays).toBe(365);
  });

  it("a failed bootstrap read is swallowed and leaves the cache empty", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get).mockRejectedValueOnce(new Error("down"));
    await expect(boot.primeBootstrap()).resolves.toBeUndefined();
    vi.mocked(api.get).mockResolvedValueOnce({
      ...BASE,
      audit_log_retention_days: 12,
      mutation_batch_retention_days: 4,
    });
    // Not marked primed, so a second call reads again.
    await boot.primeBootstrap();
    expect(api.get).toHaveBeenCalledTimes(2);
  });
});

describe("primeBootstrap — card type categories", () => {
  it("primes the category registry so the hook does not fetch", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get).mockResolvedValueOnce({
      ...BASE,
      card_type_categories: [
        { id: "2", key: "B", label: "B", color: "#222222", sort_order: 1, built_in: false, translations: {} },
        { id: "1", key: "A", label: "A", color: "#111111", sort_order: 0, built_in: true, translations: {} },
      ],
    });
    await boot.primeBootstrap();
    const { renderHook } = await import("@testing-library/react");
    const { useCardTypeCategories } = await import("@/hooks/useCardTypeCategories");
    const { result } = renderHook(() => useCardTypeCategories());
    expect(result.current.loaded).toBe(true);
    expect(result.current.categories.map((c) => c.key)).toEqual(["A", "B"]);
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("leaves the hook to fetch when an older backend sends no registry", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get).mockResolvedValueOnce({ ...BASE });
    await boot.primeBootstrap();
    vi.mocked(api.get).mockResolvedValueOnce([]);
    const { renderHook, waitFor } = await import("@testing-library/react");
    const { useCardTypeCategories } = await import("@/hooks/useCardTypeCategories");
    const { result } = renderHook(() => useCardTypeCategories());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(api.get).toHaveBeenLastCalledWith("/metamodel/categories");
  });
});

describe("primeBootstrap — gamified data quality", () => {
  it("primes the toggle on so the hook never fetches its own endpoint", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get).mockResolvedValueOnce({ ...BASE, gamification_enabled: true });
    await boot.primeBootstrap();

    const { renderHook } = await import("@testing-library/react");
    const { useGamificationEnabled } = await import("@/hooks/useGamificationEnabled");
    const { result } = renderHook(() => useGamificationEnabled());
    expect(result.current).toBe(true);
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("primes the toggle off when the backend says false", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get).mockResolvedValueOnce({ ...BASE, gamification_enabled: false });
    await boot.primeBootstrap();

    const { renderHook } = await import("@testing-library/react");
    const { useGamificationEnabled } = await import("@/hooks/useGamificationEnabled");
    const { result } = renderHook(() => useGamificationEnabled());
    expect(result.current).toBe(false);
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("treats a backend without the key as off, still without a second fetch", async () => {
    const { boot } = await fresh();
    const legacy: Record<string, unknown> = { ...BASE };
    delete legacy.gamification_enabled;
    vi.mocked(api.get).mockResolvedValueOnce(legacy);
    await boot.primeBootstrap();

    const { renderHook } = await import("@testing-library/react");
    const { useGamificationEnabled } = await import("@/hooks/useGamificationEnabled");
    const { result } = renderHook(() => useGamificationEnabled());
    expect(result.current).toBe(false);
    expect(api.get).toHaveBeenCalledTimes(1);
  });
});

describe("primeBootstrap — lifecycle phase help", () => {
  it("primes the phase help so the hook does not fetch", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get).mockResolvedValueOnce({
      ...BASE,
      lifecycle_phase_help: { phaseOut: { en: "Being replaced." } },
    });
    await boot.primeBootstrap();
    const { renderHook } = await import("@testing-library/react");
    const { useLifecyclePhaseHelp } = await import("@/hooks/useLifecyclePhaseHelp");
    const { result } = renderHook(() => useLifecyclePhaseHelp());
    expect(result.current.help).toEqual({ phaseOut: { en: "Being replaced." } });
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("leaves the hook to fetch when an older backend sends no phase help", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get).mockResolvedValueOnce({ ...BASE });
    await boot.primeBootstrap();
    vi.mocked(api.get).mockResolvedValueOnce({ phases: { plan: { en: "An idea." } } });
    const { renderHook, waitFor } = await import("@testing-library/react");
    const { useLifecyclePhaseHelp } = await import("@/hooks/useLifecyclePhaseHelp");
    const { result } = renderHook(() => useLifecyclePhaseHelp());
    await waitFor(() => expect(result.current.help).toEqual({ plan: { en: "An idea." } }));
    expect(api.get).toHaveBeenLastCalledWith("/settings/lifecycle-phase-help");
  });

  it("does not prime from a malformed value", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get).mockResolvedValueOnce({ ...BASE, lifecycle_phase_help: ["plan"] });
    await boot.primeBootstrap();
    vi.mocked(api.get).mockResolvedValueOnce({ phases: {} });
    const { renderHook, waitFor } = await import("@testing-library/react");
    const { useLifecyclePhaseHelp } = await import("@/hooks/useLifecyclePhaseHelp");
    renderHook(() => useLifecyclePhaseHelp());
    await waitFor(() =>
      expect(api.get).toHaveBeenLastCalledWith("/settings/lifecycle-phase-help"),
    );
  });
});

describe("primeBootstrap — lifecycle phase help guard", () => {
  // The hook normalises whatever it is handed, so these tests mock it and
  // assert the guard itself: only a plain object reaches the invalidator.
  async function primeWith(extra: Record<string, unknown>) {
    vi.resetModules();
    const invalidate = vi.fn();
    vi.doMock("@/hooks/useLifecyclePhaseHelp", () => ({
      invalidateLifecyclePhaseHelp: invalidate,
    }));
    const boot = await import("./bootstrap");
    vi.mocked(api.get).mockResolvedValueOnce({ ...BASE, ...extra });
    await boot.primeBootstrap();
    vi.doUnmock("@/hooks/useLifecyclePhaseHelp");
    return invalidate;
  }

  it.each([
    ["null", { lifecycle_phase_help: null }],
    ["an array", { lifecycle_phase_help: ["plan"] }],
    ["absent", {}],
    ["a string", { lifecycle_phase_help: "plan" }],
  ])("does not call the invalidator when the value is %s", async (_label, extra) => {
    const invalidate = await primeWith(extra);
    expect(api.get).toHaveBeenCalledWith("/settings/bootstrap");
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("calls the invalidator with a plain object", async () => {
    const help = { plan: { en: "An idea." } };
    const invalidate = await primeWith({ lifecycle_phase_help: help });
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith(help);
  });
});

describe("primeBootstrap — custom languages", () => {
  const HEBREW = { code: "he", name: "עברית", rtl: true, hash: "h1" };

  it("primes the enabled custom languages, dropping a built-in code", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get).mockResolvedValueOnce({
      ...BASE,
      custom_locales: [HEBREW, { code: "de", name: "Deutsch", rtl: false, hash: "x" }],
    });
    await boot.primeBootstrap();
    const { renderHook } = await import("@testing-library/react");
    const { useCustomLocales } = await import("@/hooks/useCustomLocales");
    const { result } = renderHook(() => useCustomLocales());
    expect(result.current.customLocales).toEqual([HEBREW]);
    expect(api.get).toHaveBeenCalledTimes(1);
    const { isRtlLocale } = await import("@/i18n");
    expect(isRtlLocale("he")).toBe(true);
  });

  it("primes an empty list when the field is absent, so the hook does not read again", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get).mockResolvedValueOnce({ ...BASE });
    await boot.primeBootstrap();
    const { renderHook } = await import("@testing-library/react");
    const { useCustomLocales } = await import("@/hooks/useCustomLocales");
    const { result } = renderHook(() => useCustomLocales());
    expect(result.current.customLocales).toEqual([]);
    expect(api.get).toHaveBeenCalledTimes(1);
  });
});

describe("refreshBootstrap", () => {
  it("reads bootstrap again after it was primed and re-primes the caches", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get).mockResolvedValueOnce({ ...BASE, currency: "EUR" });
    await boot.primeBootstrap();
    await boot.primeBootstrap();
    expect(api.get).toHaveBeenCalledTimes(1);

    vi.mocked(api.get).mockResolvedValueOnce({
      ...BASE,
      currency: "CHF",
      custom_locales: [{ code: "th", name: "ไทย", rtl: false, hash: "t" }],
    });
    await boot.refreshBootstrap();
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(api.get).toHaveBeenLastCalledWith("/settings/bootstrap");

    const { renderHook } = await import("@testing-library/react");
    const { useCustomLocales } = await import("@/hooks/useCustomLocales");
    expect(renderHook(() => useCustomLocales()).result.current.customLocales).toEqual([
      { code: "th", name: "ไทย", rtl: false, hash: "t" },
    ]);
    // Primed again: a plain prime is a no-op once more.
    await boot.primeBootstrap();
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it("waits for a read in flight, then reads again so the newer values win", async () => {
    const { boot } = await fresh();
    let release!: (v: unknown) => void;
    vi.mocked(api.get).mockReturnValueOnce(
      new Promise<unknown>((r) => {
        release = r;
      }) as Promise<never>,
    );
    const first = boot.primeBootstrap();
    vi.mocked(api.get).mockResolvedValueOnce({
      ...BASE,
      custom_locales: [{ code: "hi", name: "हिन्दी", rtl: false, hash: "new" }],
    });
    const refreshed = boot.refreshBootstrap();
    expect(api.get).toHaveBeenCalledTimes(1);
    release({ ...BASE, custom_locales: [{ code: "hi", name: "old", rtl: false, hash: "old" }] });
    await first;
    await refreshed;
    expect(api.get).toHaveBeenCalledTimes(2);
    const { renderHook } = await import("@testing-library/react");
    const { useCustomLocales } = await import("@/hooks/useCustomLocales");
    expect(renderHook(() => useCustomLocales()).result.current.customLocales).toEqual([
      { code: "hi", name: "हिन्दी", rtl: false, hash: "new" },
    ]);
  });
});

describe("primeBootstrap — default diagram notation", () => {
  it("primes the notation so the hook never fetches its own endpoint", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get).mockResolvedValueOnce({ ...BASE, diagram_notation: "archimate" });
    await boot.primeBootstrap();

    const { renderHook } = await import("@testing-library/react");
    const { useDiagramNotation } = await import("@/hooks/useDiagramNotation");
    const { result } = renderHook(() => useDiagramNotation());
    expect(result.current).toBe("archimate");
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("reads an unknown value as the house style", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get).mockResolvedValueOnce({ ...BASE, diagram_notation: "uml" });
    await boot.primeBootstrap();

    const { renderHook } = await import("@testing-library/react");
    const { useDiagramNotation } = await import("@/hooks/useDiagramNotation");
    const { result } = renderHook(() => useDiagramNotation());
    expect(result.current).toBe("standard");
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("leaves the hook to its own read when an older backend omits the key", async () => {
    const { boot } = await fresh();
    vi.mocked(api.get)
      .mockResolvedValueOnce({ ...BASE })
      .mockResolvedValueOnce({ notation: "archimate" });
    await boot.primeBootstrap();

    const { renderHook, waitFor } = await import("@testing-library/react");
    const { useDiagramNotation } = await import("@/hooks/useDiagramNotation");
    const { result } = renderHook(() => useDiagramNotation());
    await waitFor(() => expect(result.current).toBe("archimate"));
    expect(api.get).toHaveBeenLastCalledWith("/settings/diagram-notation");
  });
});
