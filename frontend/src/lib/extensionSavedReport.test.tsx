import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  ApiError: class extends Error {},
}));

import { api } from "@/api/client";
import { initExtensionHost, resetExtensionHost, useExtensionSavedReport } from "./extensionHost";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  resetExtensionHost();
  delete window.TurboEA;
});

describe("SDK saved-report participation (SDK 1.6)", () => {
  it("exposes the saved-report + report-building kit on window.TurboEA.sdk", () => {
    initExtensionHost();
    expect(window.TurboEA?.sdk.useSavedReport).toBeTypeOf("function");
    expect(window.TurboEA?.sdk.SaveReportDialog).toBeTypeOf("function");
    // SDK 1.7 — report-building kit (ReportShell/CardDetailSidePanel are lazy
    // wrappers with Suspense inside; FilterSelect is the plain component).
    expect(window.TurboEA?.sdk.ReportShell).toBeTypeOf("function");
    expect(window.TurboEA?.sdk.FilterSelect).toBeTypeOf("function");
    expect(window.TurboEA?.sdk.CardDetailSidePanel).toBeTypeOf("function");
  });

  it("exposes the SDK 1.19 select-option pill + label resolvers", () => {
    // An extension rendering a choice value must get core's exact pill —
    // colour, contrast foreground, uniform per-field width — and core's label
    // resolution, instead of hand-rolling a chip that drifts from the grid.
    initExtensionHost();
    const sdk = window.TurboEA?.sdk;
    expect(sdk?.OptionChip).toBeTypeOf("function");
    expect(sdk?.chipWidthForField).toBeTypeOf("function");
    expect(sdk?.readableTextColor).toBeTypeOf("function");
    expect(sdk?.SELECT_CHIP_BASE).toBeTypeOf("object");
    expect(sdk?.useOptionLabel).toBeTypeOf("function");
    expect(sdk?.useFieldLabel).toBeTypeOf("function");
    expect(sdk?.optionLabel).toBeTypeOf("function");
    expect(sdk?.fieldLabel).toBeTypeOf("function");
  });

  it("useSavedReport exposes the SDK 1.13 localStorage-persistence layer", () => {
    // consumeConfig / persistConfig / resetAll let an extension report keep its
    // filters + selection across a refresh exactly like a core report.
    function Probe() {
      const saved = useExtensionSavedReport("ext:daaf:quadrant");
      const ok =
        typeof saved.consumeConfig === "function" &&
        typeof saved.persistConfig === "function" &&
        typeof saved.resetAll === "function";
      return <div>{ok ? "has-persistence" : "missing"}</div>;
    }
    render(
      <MemoryRouter initialEntries={["/ext/daaf/quadrant"]}>
        <Probe />
      </MemoryRouter>,
    );
    expect(screen.getByText("has-persistence")).toBeInTheDocument();
  });

  it("useSavedReport loads the config for ?saved_report_id=", async () => {
    vi.mocked(api.get).mockResolvedValue({
      id: "r1",
      name: "Saved Quadrant",
      report_type: "ext:daaf:quadrant",
      config: { xAxis: "criticality", subtype: "SaaS" },
    });

    function Probe() {
      const { config, savedReportId, name } = useExtensionSavedReport("ext:daaf:quadrant");
      if (!config) return <div>no saved report</div>;
      return (
        <div>
          loaded:{savedReportId}:{name}:{String(config.xAxis)}
        </div>
      );
    }
    render(
      <MemoryRouter initialEntries={["/ext/daaf/quadrant?saved_report_id=r1"]}>
        <Probe />
      </MemoryRouter>,
    );
    expect(await screen.findByText("loaded:r1:Saved Quadrant:criticality")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/saved-reports/r1");
  });

  it("useSavedReport returns nulls without ?saved_report_id=", () => {
    function Probe() {
      const { config, savedReportId } = useExtensionSavedReport("ext:daaf:quadrant");
      return <div>{config === null && savedReportId === null ? "nulls" : "unexpected"}</div>;
    }
    render(
      <MemoryRouter initialEntries={["/ext/daaf/quadrant"]}>
        <Probe />
      </MemoryRouter>,
    );
    expect(screen.getByText("nulls")).toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });

  it("the SDK SaveReportDialog POSTs the namespaced report_type", async () => {
    const user = userEvent.setup();
    vi.mocked(api.post).mockResolvedValue({ id: "new-1" });
    initExtensionHost();
    const Dialog = window.TurboEA!.sdk.SaveReportDialog as React.ComponentType<{
      open: boolean;
      onClose: () => void;
      reportType: string;
      config: Record<string, unknown>;
    }>;

    render(
      <MemoryRouter>
        <Dialog
          open
          onClose={() => {}}
          reportType="ext:daaf:quadrant"
          config={{ xAxis: "criticality" }}
        />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Name/), "Autonomy Quadrant");
    // The button's accessible name includes the icon ligature ("save Save").
    await user.click(screen.getByRole("button", { name: /Save$/ }));

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post).toHaveBeenCalledWith(
      "/saved-reports",
      expect.objectContaining({
        report_type: "ext:daaf:quadrant",
        name: "Autonomy Quadrant",
        config: { xAxis: "criticality" },
        visibility: "private",
      }),
    );
  });
});

describe("SDK saved-report leave (SDK 1.46)", () => {
  const STORAGE_KEY = "turboea-report:ext:daaf:quadrant";
  const OWN_LAYOUT = JSON.stringify({ xAxis: "cost" });

  function Probe() {
    const saved = useExtensionSavedReport("ext:daaf:quadrant");
    const location = useLocation();
    return (
      <div>
        <div data-testid="state">
          {saved.savedReportId ?? "none"}|{saved.name ?? "none"}|
          {saved.config ? String(saved.config.xAxis) : "none"}|{location.search || "no-query"}
        </div>
        <button onClick={saved.resetSavedReport}>leave</button>
        <button onClick={saved.resetAll}>reset-all</button>
      </div>
    );
  }

  function renderOpenedSavedReport() {
    localStorage.setItem(STORAGE_KEY, OWN_LAYOUT);
    vi.mocked(api.get).mockResolvedValue({
      id: "r1",
      name: "Saved Quadrant",
      report_type: "ext:daaf:quadrant",
      config: { xAxis: "criticality" },
    });
    render(
      <MemoryRouter initialEntries={["/ext/daaf/quadrant?saved_report_id=r1"]}>
        <Probe />
      </MemoryRouter>,
    );
  }

  it("resetSavedReport leaves the saved report and keeps the viewer's auto-save", async () => {
    const user = userEvent.setup();
    renderOpenedSavedReport();
    expect(await screen.findByText("r1|Saved Quadrant|criticality|?saved_report_id=r1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "leave" }));

    expect(await screen.findByText("none|none|none|no-query")).toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(OWN_LAYOUT);
  });

  it("resetAll, in contrast, also deletes the viewer's auto-save", async () => {
    const user = userEvent.setup();
    renderOpenedSavedReport();
    expect(await screen.findByText("r1|Saved Quadrant|criticality|?saved_report_id=r1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "reset-all" }));

    expect(await screen.findByText("none|none|none|no-query")).toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});
