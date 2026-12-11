import fs from "node:fs";
import path from "node:path";

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn(), upload: vi.fn() },
}));

import { api } from "@/api/client";
import { AuthProvider } from "@/hooks/AuthContext";
import { useMetamodel } from "@/hooks/useMetamodel";
import {
  relationLabel,
  subtypeLabel,
  typeLabel,
  useRelationLabel,
  useSubtypeLabel,
  useTypeLabel,
} from "@/hooks/useResolveLabel";
import { isAliveAtDate } from "@/lib/lifecycleAtDate";
import { isPpmCostField } from "@/lib/ppmCostFields";
import { todayLifecycleMs } from "@/lib/relationLifecycle";
import { itSourceScan } from "@/test/sourceScan";
import type { User } from "@/types";
import ColumnsResetMenu from "@/components/grid/ColumnsResetMenu";
import TruncatedText from "@/components/grid/TruncatedText";
import { titleWhenTruncated } from "@/components/grid/truncatedTitle";
import { useColumnWidths } from "@/components/grid/useColumnWidths";
import {
  ExtensionBoundary,
  ExtensionSlot,
  canOpenExtensionPath,
  getExtensionDisplayName,
  setExtensionDisplayName,
  EXTENSION_NAV_GROUPS,
  getExtensionAdrExportSections,
  getExtensionAdrGridColumns,
  getExtensionAdrPanels,
  extensionFieldHasText,
  extensionFieldText,
  getExtensionFieldTypes,
  getExtensionFieldVisibilityProviders,
  getExtensionIntegrationPanels,
  getExtensionLoadErrors,
  getExtensionRoutes,
  getExtensionRoutesForGroup,
  getExtensionSlots,
  getExtensionSurveyTemplates,
  getRegisteredExtensions,
  initExtensionHost,
  loadUiExtensions,
  registerExtension,
  resetExtensionHost,
  UI_SDK_VERSION,
  type ExtensionNavGroup,
} from "./extensionHost";

const mockGet = api.get as ReturnType<typeof vi.fn>;

describe("extensionHost", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetExtensionHost();
    delete window.TurboEA;
  });

  it("exposes the SDK global with register()", () => {
    initExtensionHost();
    expect(window.TurboEA).toBeDefined();
    expect(window.TurboEA?.sdk.React).toBeDefined();
    expect(window.TurboEA?.sdk.api).toBeDefined();
    expect(typeof window.TurboEA?.register).toBe("function");
  });

  it("exposes the SDK 1.6–1.8 report/dashboard surface", () => {
    initExtensionHost();
    const sdk = window.TurboEA?.sdk as Record<string, unknown>;
    // SDK 1.6 — saved reports
    expect(typeof sdk.useSavedReport).toBe("function");
    expect(sdk.SaveReportDialog).toBeDefined();
    // SDK 1.7 — report-building kit
    expect(sdk.ReportShell).toBeDefined();
    expect(sdk.FilterSelect).toBeDefined();
    expect(sdk.CardDetailSidePanel).toBeDefined();
    // SDK 1.8 — dashboard-building additions
    expect(typeof sdk.useCurrency).toBe("function");
    expect(sdk.MetricCard).toBeDefined();
    expect(sdk.ReportLegend).toBeDefined();
    expect(sdk.UserMultiSelect).toBeDefined();
    expect(typeof sdk.useThumbnailCapture).toBe("function");
    // The 1.8 chart loader and the 1.9 chart theme hook — removed at UI SDK
    // 1.33; `loadECharts` is the only chart stack.
    expect(sdk.loadRecharts).toBeUndefined();
    expect(sdk.useChartTheme).toBeUndefined();
    // SDK 1.14 — shared card scope picker
    expect(sdk.CardScopeDialog).toBeDefined();
    expect(typeof sdk.dedupeScopeRoots).toBe("function");
    // SDK 1.15 — the rest of the report-scoping kit
    expect(sdk.CardScopeFilter).toBeDefined();
    expect(typeof sdk.useCardScope).toBe("function");
    expect(typeof sdk.applyScope).toBe("function");
    // SDK 1.17 — data-grid loader + create-card dialog
    expect(typeof sdk.loadAgGrid).toBe("function");
    expect(sdk.CreateCardDialog).toBeDefined();
    // SDK 1.20 — workspace date format + in-app navigation. Without these an
    // extension can only approximate core: a hand-rolled date ignores the
    // workspace setting, and an <a href> to a core route reloads the SPA.
    expect(typeof sdk.useDateFormat).toBe("function");
    expect(typeof sdk.useNavigate).toBe("function");
    // SDK 1.23 — the shared commit-on-blur native date input.
    expect(sdk.DateField).toBeDefined();
    // SDK 1.24 — the full card browser, for anything wider than the
    // single-type scope control CardScopeDialog covers.
    expect(sdk.CardMultiPicker).toBeDefined();
    // SDK 1.27 — the single-select card picker, for a dialog that links
    // ONE card without hand-rolling an Autocomplete.
    expect(sdk.CardPicker).toBeDefined();
    // SDK 1.29 — the linkifier and the one stored-HTML sanitiser, so an
    // extension's free text and rich text link the way core's do.
    expect(sdk.LinkifiedText).toBeDefined();
    expect(typeof sdk.sanitizeRichHtml).toBe("function");
    // SDK 1.35 — the same sanitiser keeps a document picture and removes
    // any other picture.
    const picture = `<img src="/api/v1/document-images/soaw/0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d" width="40">`;
    const sanitize = sdk.sanitizeRichHtml as (html: string) => string;
    expect(sanitize(`${picture}<img src="https://cdn.example.com/x.png">`)).toBe(picture);
    // ...and removes a style element and any inline style outside a table's
    // pixel widths and a cell's alignment.
    expect(
      sanitize('<p style="color: red">x</p><style>p { display: none }</style>'),
    ).toBe("<p>x</p>");
    expect(sanitize('<table style="width: 150px"><tbody><tr><td style="text-align: left">y</td></tr></tbody></table>')).toBe(
      '<table style="width: 150px"><tbody><tr><td style="text-align: left">y</td></tr></tbody></table>',
    );
    // SDK 1.21 — timeline + dependency-view loaders and the filter-sidebar
    // primitives. Without these an extension timeline/graph/sidebar can only
    // be a drifting lookalike of core's.
    expect(typeof sdk.loadTimeline).toBe("function");
    expect(typeof sdk.loadDependencyView).toBe("function");
    expect(sdk.FilterSectionHeader).toBeDefined();
    expect(sdk.FilterCheckboxList).toBeDefined();
    expect(sdk.ColumnFreezeToggle).toBeDefined();
    // 1.47 — the Columns tab's Reset menu (Reset columns / Reset widths), the
    // same component core sidebars use.
    expect(sdk.ColumnsResetMenu).toBe(ColumnsResetMenu);
    expect(typeof sdk.loadReportExport).toBe("function");
    // 1.25 — the card-detail lifecycle line plus gantt arrow routing.
    expect(sdk.LifecycleSection).toBeTruthy();
    expect(sdk.PHASES).toEqual(["plan", "phaseIn", "active", "phaseOut", "endOfLife"]);
    expect(typeof sdk.getPhaseLabels).toBe("function");
    expect(typeof sdk.buildGanttArrowPath).toBe("function");
    // SDK 1.32 — the ECharts stack core's dashboards and reports draw with,
    // and since 1.33 the only one.
    expect(typeof sdk.loadECharts).toBe("function");
  });

  it("loadECharts resolves core's chart wrapper, theme chrome and option helpers", async () => {
    initExtensionHost();
    const sdk = window.TurboEA?.sdk as Record<string, unknown>;
    const loaded = (await (sdk.loadECharts as () => Promise<Record<string, unknown>>)()) ?? {};
    expect(typeof loaded.EChart).toBe("function");
    expect(typeof loaded.useEChartsTheme).toBe("function");
    expect(typeof loaded.buildEChartsChrome).toBe("function");
    // Report charts render at this backing-store scale so a PNG export at
    // pixelRatio 2 stays crisp; the class is what print/export CSS targets.
    expect(loaded.EXPORT_DPR).toBe(2);
    expect(loaded.ECHART_CLASS).toBe("echart-container");
    const chrome = loaded.chrome as Record<string, unknown>;
    expect(typeof chrome.tooltip).toBe("function");
    expect(typeof chrome.escapeHtml).toBe("function");
  });

  // A static import would drag ECharts into the eager main bundle.
  itSourceScan("never imports the chart layer statically", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "extensionHost.tsx"), "utf-8");
    expect(source).not.toMatch(/^\s*import\s[^;]*?from\s+["']@\/components\/charts/m);
    expect(source).not.toMatch(/^\s*import\s+["']@\/components\/charts/m);
    // The loader is there, as a dynamic import.
    expect(source).toContain('import("@/components/charts/EChart")');
  });

  it("loadReportExport resolves core's own report exporters", async () => {
    // An extension that wants a deck must reuse this rather than bundling a
    // presentation library — so the entry point has to actually resolve.
    initExtensionHost();
    const sdk = window.TurboEA?.sdk as Record<string, unknown>;
    const loaded =
      (await (sdk.loadReportExport as () => Promise<Record<string, unknown>>)()) ?? {};
    expect(typeof loaded.exportReportToPptx).toBe("function");
    expect(typeof loaded.exportReportToXlsx).toBe("function");
    expect(typeof loaded.extractSheetsFromDOM).toBe("function");
  });

  it("loadTimeline resolves the time-travel slider and its helpers", async () => {
    initExtensionHost();
    const sdk = window.TurboEA?.sdk as Record<string, unknown>;
    const loaded = (await (sdk.loadTimeline as () => Promise<Record<string, unknown>>)()) ?? {};
    expect(loaded.TimelineSlider).toBeDefined();
    expect(typeof loaded.useTimeline).toBe("function");
    expect(typeof loaded.computeTimelineRange).toBe("function");
    expect(typeof loaded.classifyTimelineChange).toBe("function");
    expect(typeof loaded.isPresentAtDate).toBe("function");
    expect(typeof loaded.isVisibleAtDate).toBe("function");
    expect(typeof loaded.computeTimelineMilestones).toBe("function");
    expect(typeof loaded.cardsChangingBetween).toBe("function");
    // SDK 1.38 — relation dates in time travel.
    expect(typeof loaded.computeConnectionChanges).toBe("function");
    expect(typeof loaded.relationAtDate).toBe("function");
    const relationAtDate = loaded.relationAtDate as (
      lc: Record<string, string>,
      at: number,
      v: { persistRetired: boolean; previewPlanned: boolean },
    ) => { visible: boolean; state?: string };
    expect(
      relationAtDate({ active: "2030-01-01" }, Date.parse("2026-01-01"), {
        persistRetired: true,
        previewPlanned: false,
      }),
    ).toEqual({ visible: false, state: "planned" });
  });

  it("loadDependencyView resolves the layered dependency view and layout engine", async () => {
    initExtensionHost();
    const sdk = window.TurboEA?.sdk as Record<string, unknown>;
    const loaded =
      (await (sdk.loadDependencyView as () => Promise<Record<string, unknown>>)()) ?? {};
    expect(loaded.LayeredDependencyView).toBeDefined();
    const layout = loaded.layeredDependencyLayout as Record<string, unknown>;
    expect(layout).toBeDefined();
    expect(typeof layout.filterEndOfLifeNodes).toBe("function");
    expect(layout.LDV_NODE_W).toBeDefined();
  });

  it("loadAgGrid resolves core's AG Grid module and themes", async () => {
    initExtensionHost();
    const sdk = window.TurboEA?.sdk as Record<string, unknown>;
    const loaded = (await (sdk.loadAgGrid as () => Promise<Record<string, unknown>>)()) ?? {};
    expect(loaded.AgGridReact).toBeDefined();
    expect(loaded.gridThemeLight).toBeDefined();
    expect(loaded.gridThemeDark).toBeDefined();
    // SDK 1.18 — the documented grid-template hooks ride the same chunk.
    expect(typeof loaded.useColumnFreeze).toBe("function");
    expect(typeof loaded.useColumnOrder).toBe("function");
    // SDK 1.22 — the shared cell context-menu hook rides it too.
    expect(typeof loaded.useCellContextMenu).toBe("function");
    // SDK 1.30 — the drag-fill hook, so an extension grid with editable
    // cells offers the Inventory's fill-down instead of a lookalike. SDK 1.44
    // (behaviour change) — it skips rows whose cell is not editable for that
    // row; pinned in `components/grid/useDragFill.integration.test.tsx`.
    expect(typeof loaded.useDragFill).toBe("function");
    // SDK 1.43 — the display-text mapper core grids pass their columns through.
    const displayColumns = loaded.displayColumns as (cols: unknown[]) => Record<string, unknown>[];
    expect(typeof displayColumns).toBe("function");
    const [col] = displayColumns([
      { field: "k", filter: "agTextColumnFilter", valueFormatter: () => "Label" },
    ]);
    expect((col.filterValueGetter as (p: unknown) => unknown)({ data: { k: "key" } })).toBe(
      "Label",
    );
    // SDK 1.47 — lasting widths and a renderer cell's full text on hover.
    expect(loaded.useColumnWidths).toBe(useColumnWidths);
    expect(loaded.TruncatedText).toBe(TruncatedText);
    expect(loaded.titleWhenTruncated).toBe(titleWhenTruncated);
  });

  it("loadSpreadsheet resolves core's current-view Excel export and workbook readers", async () => {
    initExtensionHost();
    const sdk = window.TurboEA?.sdk as Record<string, unknown>;
    const loaded =
      (await (sdk.loadSpreadsheet as () => Promise<Record<string, unknown>>)()) ?? {};
    expect(typeof loaded.exportCurrentViewToExcel).toBe("function");
    expect(typeof loaded.buildCurrentViewWorkbook).toBe("function");
    expect(typeof loaded.parseWorkbook).toBe("function");
    expect(typeof loaded.readWorkbookSheets).toBe("function");
    // The vendored library itself, for appending a machine sheet.
    const xlsx = loaded.xlsx as Record<string, unknown>;
    expect(xlsx).toBeDefined();
    expect(typeof (xlsx.utils as Record<string, unknown>).json_to_sheet).toBe("function");
  });

  it("registers a plugin and lists its routes", () => {
    const Page = () => <div>ext page</div>;
    registerExtension("sample-ext", {
      key: "sample-ext",
      sdkVersion: UI_SDK_VERSION,
      routes: [
        { id: "main", path: "/ext/sample-ext", label: "Sample", icon: "extension", component: Page },
      ],
    });
    expect(getRegisteredExtensions()).toHaveLength(1);
    expect(getExtensionRoutes()).toHaveLength(1);
    expect(getExtensionRoutes()[0].route.path).toBe("/ext/sample-ext");
  });

  it("rejects a plugin with a mismatched key or incompatible SDK major", () => {
    registerExtension("a", { key: "b", sdkVersion: UI_SDK_VERSION });
    expect(getRegisteredExtensions()).toHaveLength(0);
    expect(getExtensionLoadErrors()["a"]).toMatch(/key mismatch/);

    registerExtension("c", { key: "c", sdkVersion: "9.0" });
    expect(getRegisteredExtensions()).toHaveLength(0);
    expect(getExtensionLoadErrors()["c"]).toMatch(/SDK/);
  });

  it("re-registration replaces the previous plugin", () => {
    registerExtension("x", { key: "x", sdkVersion: UI_SDK_VERSION, routes: [] });
    registerExtension("x", {
      key: "x",
      sdkVersion: UI_SDK_VERSION,
      routes: [
        { id: "r", path: "/ext/x", label: "X", icon: "star", component: () => null },
      ],
    });
    expect(getRegisteredExtensions()).toHaveLength(1);
    expect(getExtensionRoutes()).toHaveLength(1);
  });

  it("swallows a failing ui-manifest fetch (no extensions, no crash)", async () => {
    mockGet.mockRejectedValue(new Error("404"));
    await loadUiExtensions();
    expect(getRegisteredExtensions()).toHaveLength(0);
  });

  it("records an import failure per extension without throwing", async () => {
    mockGet.mockResolvedValue([
      {
        key: "broken-ext",
        version: "1.0.0",
        entry: "/api/v1/ext-assets/broken-ext/1.0.0/entry.js",
        entitlement_state: "active",
      },
    ]);
    await loadUiExtensions();
    expect(getExtensionLoadErrors()["broken-ext"]).toBeTruthy();
    expect(getRegisteredExtensions()).toHaveLength(0);
  });

  it("registers namespaced field types and drops mis-namespaced ones", () => {
    const Rating = () => <div>rating</div>;
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    registerExtension("plus", {
      key: "plus",
      sdkVersion: UI_SDK_VERSION,
      fieldTypes: [
        { type: "ext.plus.rating", label: "Rating", display: Rating, editor: Rating },
        // Wrong namespace — must be ignored.
        { type: "ext.other.bad", label: "Bad", display: Rating },
        { type: "rating", label: "Unqualified", display: Rating },
      ],
    });
    spy.mockRestore();
    const types = getExtensionFieldTypes();
    expect(Object.keys(types)).toEqual(["ext.plus.rating"]);
    expect(types["ext.plus.rating"].extKey).toBe("plus");
    expect(types["ext.plus.rating"].contribution.label).toBe("Rating");
  });

  describe("extensionFieldText (SDK 1.43)", () => {
    const field = (type: string, config?: Record<string, unknown>) => ({
      key: "score",
      label: "Score",
      type,
      config,
    });
    const register = (text: unknown, defaultConfig?: Record<string, unknown>) =>
      registerExtension("plus", {
        key: "plus",
        sdkVersion: UI_SDK_VERSION,
        fieldTypes: [
          { type: "ext.plus.rating", label: "Rating", display: () => null },
          {
            type: "ext.plus.stars",
            label: "Stars",
            display: () => null,
            text: text as never,
            defaultConfig,
          },
        ],
      });

    it("returns the field type's text, given the value, the field and its config", () => {
      const text = vi.fn((value: unknown) => `${String(value)} stars`);
      register(text, { max: 5 });
      expect(extensionFieldText(field("ext.plus.stars", { max: 3 }), 2)).toBe("2 stars");
      expect(text).toHaveBeenLastCalledWith(
        2,
        { key: "score", label: "Score", type: "ext.plus.stars", config: { max: 3 } },
        { max: 3 },
      );
      // No per-field config: the type's default config is handed over.
      extensionFieldText(field("ext.plus.stars"), 4);
      expect(text).toHaveBeenLastCalledWith(
        4,
        { key: "score", label: "Score", type: "ext.plus.stars", config: undefined },
        { max: 5 },
      );
      // An empty string is still the extension's answer.
      text.mockReturnValueOnce("");
      expect(extensionFieldText(field("ext.plus.stars"), 0)).toBe("");
    });

    it("is null when no registered type supplies text", () => {
      register(() => "x");
      expect(extensionFieldText(field("ext.plus.rating"), 2)).toBeNull();
      expect(extensionFieldText(field("ext.gone.type"), 2)).toBeNull();
    });

    it("is null when the extension's text throws", () => {
      register(() => {
        throw new Error("boom");
      });
      expect(extensionFieldText(field("ext.plus.stars"), 2)).toBeNull();
    });

    it("is null when the extension's text returns something other than a string", () => {
      register(() => 42);
      expect(extensionFieldText(field("ext.plus.stars"), 2)).toBeNull();
      resetExtensionHost();
      register(() => null);
      expect(extensionFieldText(field("ext.plus.stars"), 2)).toBeNull();
    });

    it("extensionFieldHasText says whether the registered type supplies text", () => {
      expect(extensionFieldHasText(field("ext.plus.stars"))).toBe(false);
      register(() => "x");
      expect(extensionFieldHasText(field("ext.plus.stars"))).toBe(true);
      expect(extensionFieldHasText(field("ext.plus.rating"))).toBe(false);
      expect(extensionFieldHasText(field("ext.gone.type"))).toBe(false);
      resetExtensionHost();
      register("not a function");
      expect(extensionFieldHasText(field("ext.plus.stars"))).toBe(false);
    });
  });

  it("returns a stable field-type snapshot until the registry changes", () => {
    registerExtension("plus", {
      key: "plus",
      sdkVersion: UI_SDK_VERSION,
      fieldTypes: [{ type: "ext.plus.rating", label: "Rating", display: () => null }],
    });
    // Same reference across calls (required for useSyncExternalStore).
    expect(getExtensionFieldTypes()).toBe(getExtensionFieldTypes());
    resetExtensionHost();
    expect(getExtensionFieldTypes()).toEqual({});
  });

  it("returns only routes that requested a given nav group", () => {
    registerExtension("rep", {
      key: "rep",
      sdkVersion: UI_SDK_VERSION,
      routes: [
        {
          id: "grouped",
          path: "/ext/rep/report",
          label: "Report",
          icon: "insights",
          navGroup: "reports",
          component: () => null,
        },
        { id: "top", path: "/ext/rep/page", label: "Page", icon: "star", component: () => null },
        // Unrecognised group — must not surface under "reports".
        {
          id: "bad",
          path: "/ext/rep/bad",
          label: "Bad",
          icon: "warning",
          navGroup: "bogus" as ExtensionNavGroup,
          component: () => null,
        },
      ],
    });
    const inReports = getExtensionRoutesForGroup("reports");
    expect(inReports).toHaveLength(1);
    expect(inReports[0].route.path).toBe("/ext/rep/report");
    // All three routes are still registered/renderable via the wildcard outlet.
    expect(getExtensionRoutes()).toHaveLength(3);
  });

  it("aggregates survey templates in order and drops invalid ones", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    registerExtension("daaf", {
      key: "daaf",
      sdkVersion: UI_SDK_VERSION,
      surveyTemplates: [
        { id: "quarterly", label: "Quarterly review", icon: "event",
          build: () => ({ name: "Q review", target_type_key: "Application" }) },
        // invalid: no build
        { id: "bad", label: "Bad" } as never,
      ],
    });
    spy.mockRestore();
    const tpls = getExtensionSurveyTemplates();
    expect(tpls).toHaveLength(1);
    expect(tpls[0].extKey).toBe("daaf");
    expect(tpls[0].contribution.id).toBe("quarterly");
    expect(tpls[0].contribution.build()).toEqual({
      name: "Q review",
      target_type_key: "Application",
    });
    // Stable snapshot until the registry changes.
    expect(getExtensionSurveyTemplates()).toBe(getExtensionSurveyTemplates());
    resetExtensionHost();
    expect(getExtensionSurveyTemplates()).toEqual([]);
  });

  it("aggregates integration panels in order and drops invalid ones (SDK 1.16)", () => {
    const Panel = () => <div>integration panel</div>;
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    registerExtension("conn", {
      key: "conn",
      sdkVersion: UI_SDK_VERSION,
      integrationPanels: [
        {
          id: "settings",
          label: "Tracker sync",
          icon: "sync",
          permission: "ext.conn.admin",
          component: Panel,
        },
        // invalid: no component
        { id: "bad", label: "Bad" } as never,
        // invalid: no label
        { id: "worse", component: Panel } as never,
      ],
    });
    spy.mockRestore();
    const panels = getExtensionIntegrationPanels();
    expect(panels).toHaveLength(1);
    expect(panels[0].extKey).toBe("conn");
    expect(panels[0].contribution.id).toBe("settings");
    expect(panels[0].contribution.permission).toBe("ext.conn.admin");
    // Stable snapshot until the registry changes (useSyncExternalStore contract).
    expect(getExtensionIntegrationPanels()).toBe(getExtensionIntegrationPanels());
    resetExtensionHost();
    expect(getExtensionIntegrationPanels()).toEqual([]);
  });

  it("aggregates field-visibility providers in registration order and drops invalid ones", () => {
    const ProviderA = () => null;
    const ProviderB = () => null;
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    registerExtension("aaa", { key: "aaa", sdkVersion: UI_SDK_VERSION, fieldVisibility: ProviderA });
    // Invalid: not a function → dropped.
    registerExtension("bad", {
      key: "bad",
      sdkVersion: UI_SDK_VERSION,
      fieldVisibility: {} as never,
    });
    registerExtension("bbb", { key: "bbb", sdkVersion: UI_SDK_VERSION, fieldVisibility: ProviderB });
    spy.mockRestore();

    const providers = getExtensionFieldVisibilityProviders();
    expect(providers.map((p) => p.extKey)).toEqual(["aaa", "bbb"]);
    expect(providers[0].provider).toBe(ProviderA);
    expect(providers[1].provider).toBe(ProviderB);
    // Extensions without a provider contribute nothing.
    registerExtension("plain", { key: "plain", sdkVersion: UI_SDK_VERSION });
    expect(getExtensionFieldVisibilityProviders().map((p) => p.extKey)).toEqual(["aaa", "bbb"]);
    // Stable snapshot until the registry changes.
    expect(getExtensionFieldVisibilityProviders()).toBe(getExtensionFieldVisibilityProviders());
    resetExtensionHost();
    expect(getExtensionFieldVisibilityProviders()).toEqual([]);
  });

  it("aggregates ADR panels in order and drops invalid ones", () => {
    const Panel = () => <div>panel</div>;
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    registerExtension("daaf", {
      key: "daaf",
      sdkVersion: UI_SDK_VERSION,
      adrPanels: [
        { id: "savings", permission: "ext.daaf.view", component: Panel },
        // invalid: no component
        { id: "bad" } as never,
      ],
    });
    spy.mockRestore();
    const panels = getExtensionAdrPanels();
    expect(panels).toHaveLength(1);
    expect(panels[0].extKey).toBe("daaf");
    expect(panels[0].contribution.id).toBe("savings");
    expect(panels[0].contribution.permission).toBe("ext.daaf.view");
    resetExtensionHost();
    expect(getExtensionAdrPanels()).toEqual([]);
  });

  it("aggregates ADR export sections and drops invalid ones", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    registerExtension("daaf", {
      key: "daaf",
      sdkVersion: UI_SDK_VERSION,
      adrExportSections: [
        {
          id: "savings",
          build: () => [{ heading: "Savings", paragraphs: ["Total: 50k"] }],
        },
        // invalid: no build
        { id: "bad" } as never,
      ],
    });
    spy.mockRestore();
    const builders = getExtensionAdrExportSections();
    expect(builders).toHaveLength(1);
    expect(builders[0].extKey).toBe("daaf");
    expect(builders[0].contribution.build({})).toEqual([
      { heading: "Savings", paragraphs: ["Total: 50k"] },
    ]);
    // Stable snapshot until the registry changes.
    expect(getExtensionAdrExportSections()).toBe(getExtensionAdrExportSections());
    resetExtensionHost();
    expect(getExtensionAdrExportSections()).toEqual([]);
  });

  it("aggregates ADR grid columns and drops invalid ones", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    registerExtension("vs", {
      key: "vs",
      sdkVersion: UI_SDK_VERSION,
      adrGridColumns: [
        {
          id: "savings",
          label: "Savings",
          align: "right",
          value: (adr) => (adr.attributes?.["ext.vs.total"] as string) ?? null,
          sortValue: () => 1200,
        },
        // invalid: no value()
        { id: "bad", label: "Bad" } as never,
        // invalid: no label
        { id: "worse", value: () => "x" } as never,
      ],
    });
    spy.mockRestore();
    const cols = getExtensionAdrGridColumns();
    expect(cols).toHaveLength(1);
    expect(cols[0].extKey).toBe("vs");
    expect(cols[0].contribution.id).toBe("savings");
    expect(cols[0].contribution.align).toBe("right");
    expect(
      cols[0].contribution.value({ attributes: { "ext.vs.total": "€1.2k" } } as never),
    ).toBe("€1.2k");
    expect(cols[0].contribution.sortValue?.({} as never)).toBe(1200);
    // Stable snapshot until the registry changes.
    expect(getExtensionAdrGridColumns()).toBe(getExtensionAdrGridColumns());
    resetExtensionHost();
    expect(getExtensionAdrGridColumns()).toEqual([]);
  });

  it("pins the current UI SDK version", () => {
    expect(UI_SDK_VERSION).toBe("1.47");
  });

  it("exposes the SDK 1.45 metamodel hook, label resolvers and in-effect rule", () => {
    initExtensionHost();
    const sdk = window.TurboEA?.sdk as Record<string, unknown>;
    // Core's own functions, not lookalikes.
    expect(sdk.useMetamodel).toBe(useMetamodel);
    expect(sdk.useTypeLabel).toBe(useTypeLabel);
    expect(sdk.typeLabel).toBe(typeLabel);
    expect(sdk.useRelationLabel).toBe(useRelationLabel);
    expect(sdk.relationLabel).toBe(relationLabel);
    expect(sdk.useSubtypeLabel).toBe(useSubtypeLabel);
    expect(sdk.subtypeLabel).toBe(subtypeLabel);
    expect(sdk.isAliveAtDate).toBe(isAliveAtDate);
    expect(sdk.todayLifecycleMs).toBe(todayLifecycleMs);
    expect(sdk.isPpmCostField).toBe(isPpmCostField);

    // The relation verb, forward and reverse.
    const relLabel = sdk.relationLabel as (rt: unknown, locale?: string, reverse?: boolean) => string;
    const rt = {
      key: "relAppToComponent",
      label: "uses",
      reverse_label: "is used by",
      translations: { label: { de: "nutzt" } },
    };
    expect(relLabel(rt, "en")).toBe("uses");
    expect(relLabel(rt, "en", true)).toBe("is used by");
    expect(relLabel(rt, "de")).toBe("nutzt");

    // A card type's translated label, else its own label — never its key.
    const tLabel = sdk.typeLabel as (entity: unknown, locale?: string) => string;
    const type = { key: "itAsset", label: "IT Asset", translations: { label: { de: "IT-Anlage" } } };
    expect(tLabel(type, "fr")).toBe("IT Asset");
    expect(tLabel(type, "de")).toBe("IT-Anlage");

    // A subtype's inline translation, else its own label.
    const sLabel = sdk.subtypeLabel as (entity: unknown, locale?: string) => string;
    const subtype = { key: "saas", label: "SaaS", translations: { de: "SaaS-Dienst" } };
    expect(sLabel(subtype, "de")).toBe("SaaS-Dienst");
    expect(sLabel(subtype, "fr")).toBe("SaaS");

    // The PPM-fed cost fields are the Initiative's, and only theirs.
    const ppmCost = sdk.isPpmCostField as (typeKey: string, fieldKey: string) => boolean;
    expect(ppmCost("Initiative", "costBudget")).toBe(true);
    expect(ppmCost("Application", "costTotalAnnual")).toBe(false);

    // "Today" is the UTC calendar day, at UTC midnight.
    const today = sdk.todayLifecycleMs as (now?: Date) => number;
    expect(today(new Date("2026-03-05T17:00:00Z"))).toBe(Date.UTC(2026, 2, 5));

    // In effect up to the day before end of life; the end-of-life day itself
    // and every day after it are out.
    const alive = sdk.isAliveAtDate as (lifecycle: unknown, dateMs: number) => boolean;
    const lifecycle = { active: "2025-01-01", endOfLife: "2026-03-05" };
    expect(alive(lifecycle, Date.UTC(2026, 2, 4))).toBe(true);
    expect(alive(lifecycle, Date.UTC(2026, 2, 5))).toBe(false);
    expect(alive(lifecycle, Date.UTC(2026, 2, 6))).toBe(false);
    // ...and not before its go-live date.
    expect(alive(lifecycle, Date.UTC(2024, 11, 31))).toBe(false);
  });

  it("whitelists the nav groups an extension route may request", () => {
    // A route can only land in a sanctioned core menu — never an arbitrary
    // one. Extend deliberately; this pins the current set. `admin` is the
    // user menu's Admin section, not a top-bar dropdown.
    expect([...EXTENSION_NAV_GROUPS]).toEqual(["reports", "grc", "admin"]);
  });

  it("returns routes for the grc nav group independently of reports", () => {
    registerExtension("gov", {
      key: "gov",
      sdkVersion: UI_SDK_VERSION,
      routes: [
        {
          id: "register",
          path: "/ext/gov/register",
          label: "Register",
          icon: "gavel",
          navGroup: "grc",
          component: () => null,
        },
        {
          id: "report",
          path: "/ext/gov/report",
          label: "Report",
          icon: "insights",
          navGroup: "reports",
          component: () => null,
        },
      ],
    });
    expect(getExtensionRoutesForGroup("grc").map((r) => r.route.path)).toEqual([
      "/ext/gov/register",
    ]);
    expect(getExtensionRoutesForGroup("reports").map((r) => r.route.path)).toEqual([
      "/ext/gov/report",
    ]);
  });

  it("aggregates generic slots (component + data), sorts by order, drops invalid ones", () => {
    const Panel = () => <div>panel</div>;
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    registerExtension("vs", {
      key: "vs",
      sdkVersion: UI_SDK_VERSION,
      slots: [
        { slot: "risk.detail.panel", id: "savings", component: Panel, order: 2 },
        { slot: "risk.detail.panel", id: "early", component: Panel, order: 1 },
        { slot: "adr.export.extra", id: "data", build: () => ({ heading: "S" }) },
        // invalid: neither component nor build
        { slot: "risk.detail.panel", id: "bad" } as never,
        // invalid: both component and build (must be XOR)
        { slot: "risk.detail.panel", id: "both", component: Panel, build: () => 1 } as never,
        // invalid: no id
        { slot: "risk.detail.panel", component: Panel } as never,
      ],
    });
    spy.mockRestore();
    // Only the two valid component slots survive, sorted by `order`.
    const panels = getExtensionSlots("risk.detail.panel");
    expect(panels.map((s) => s.contribution.id)).toEqual(["early", "savings"]);
    expect(panels[0].extKey).toBe("vs");
    // Data slot on a different name resolves independently and its build() runs.
    const data = getExtensionSlots("adr.export.extra");
    expect(data).toHaveLength(1);
    expect(data[0].contribution.build?.({})).toEqual({ heading: "S" });
    // Unknown slot name → empty.
    expect(getExtensionSlots("nope")).toEqual([]);
    // Stable snapshot per name until the registry changes (useSyncExternalStore).
    expect(getExtensionSlots("risk.detail.panel")).toBe(getExtensionSlots("risk.detail.panel"));
    resetExtensionHost();
    expect(getExtensionSlots("risk.detail.panel")).toEqual([]);
  });

  it("ExtensionSlot renders permitted, matching component slots and hides the rest", () => {
    const Chip = () => <div>slot-chip</div>;
    registerExtension("vs", {
      key: "vs",
      sdkVersion: UI_SDK_VERSION,
      slots: [
        { slot: "card.detail.header", id: "open", component: Chip },
        // Hidden: viewer lacks the permission.
        { slot: "card.detail.header", id: "gated", permission: "ext.vs.view", component: Chip },
        // Hidden: appliesTo does not match the context card type.
        { slot: "card.detail.header", id: "typed", appliesTo: ["Application"], component: Chip },
      ],
    });
    const user = { permissions: {} } as unknown as User;
    render(
      <AuthProvider user={user} refreshUser={async () => {}}>
        <ExtensionSlot name="card.detail.header" context={{ cardType: "DataObject" }} />
      </AuthProvider>,
    );
    // Only the ungated, type-agnostic "open" slot renders.
    expect(screen.getAllByText("slot-chip")).toHaveLength(1);
  });

  it("renders contributions at the seeded adr.header and adr.signature.footer slots", () => {
    // Guards the two ADR slot names ADREditor/ADRPreview drop; a contribution
    // receives the location's context (adrId/signed/attributes) as props.
    const Seen = (props: { signed?: boolean }) => (
      <div>{props.signed ? "signed-footer" : "footer"}</div>
    );
    const Jump = () => <div>jump</div>;
    registerExtension("vs", {
      key: "vs",
      sdkVersion: UI_SDK_VERSION,
      slots: [
        { slot: "adr.header", id: "jump", component: Jump },
        { slot: "adr.signature.footer", id: "realization", component: Seen },
      ],
    });
    const user = { permissions: {} } as unknown as User;
    render(
      <AuthProvider user={user} refreshUser={async () => {}}>
        <ExtensionSlot name="adr.header" context={{ adrId: "a1", signed: true }} />
        <ExtensionSlot
          name="adr.signature.footer"
          context={{ adrId: "a1", signed: true, attributes: {} }}
        />
      </AuthProvider>,
    );
    expect(screen.getByText("jump")).toBeInTheDocument();
    expect(screen.getByText("signed-footer")).toBeInTheDocument();
  });

  it("ExtensionBoundary catches a crashing component", () => {
    const Bomb = () => {
      throw new Error("kaboom");
    };
    // Silence React's error logging for the expected throw.
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ExtensionBoundary extensionKey="sample-ext">
        <Bomb />
      </ExtensionBoundary>,
    );
    spy.mockRestore();
    expect(screen.getByText(/failed to render/)).toBeInTheDocument();
    expect(screen.getByText(/kaboom/)).toBeInTheDocument();
  });
});

describe("notification details (SDK 1.11 host helpers)", () => {
  it("canOpenExtensionPath fails closed without a matching route", () => {
    resetExtensionHost();
    expect(canOpenExtensionPath("/ext/rules?tab=runs", { "*": true })).toBe(false);
    expect(canOpenExtensionPath("/cards/c1", { "*": true })).toBe(false);
  });

  it("canOpenExtensionPath honours the route's permission and ignores query/hash", () => {
    resetExtensionHost();
    registerExtension("rules", {
      key: "rules",
      sdkVersion: UI_SDK_VERSION,
      routes: [
        {
          id: "r",
          path: "/ext/rules",
          label: "R",
          permission: "ext.rules.view",
          component: () => null,
        },
      ],
    });
    expect(canOpenExtensionPath("/ext/rules?tab=runs#x", { "ext.rules.view": true })).toBe(true);
    expect(canOpenExtensionPath("/ext/rules/runs/1", { "ext.rules.view": true })).toBe(true);
    expect(canOpenExtensionPath("/ext/rules", { "*": true })).toBe(true);
    expect(canOpenExtensionPath("/ext/rules", {})).toBe(false);
    expect(canOpenExtensionPath("/ext/rules", undefined)).toBe(false);
    // A prefix match needs a "/" boundary: /ext/rulesX is not /ext/rules.
    expect(canOpenExtensionPath("/ext/rulesX", { "*": true })).toBe(false);
  });

  it("canOpenExtensionPath allows an ungated route to anyone", () => {
    resetExtensionHost();
    registerExtension("rules", {
      key: "rules",
      sdkVersion: UI_SDK_VERSION,
      routes: [{ id: "open", path: "/ext/rules/public", label: "P", component: () => null }],
    });
    expect(canOpenExtensionPath("/ext/rules/public", {})).toBe(true);
  });

  it("getExtensionDisplayName falls back to the key until the manifest names it", () => {
    resetExtensionHost();
    expect(getExtensionDisplayName("rules")).toBe("rules");
    setExtensionDisplayName("rules", "Rules Engine");
    expect(getExtensionDisplayName("rules")).toBe("Rules Engine");
    resetExtensionHost();
    expect(getExtensionDisplayName("rules")).toBe("rules");
  });

  it("loadUiExtensions records the display names the manifest carries", async () => {
    resetExtensionHost();
    mockGet.mockResolvedValueOnce([
      { key: "rules", name: "Rules Engine", version: "1.0.0", entry: "/nope.js", entitlement_state: "active" },
    ]);
    await loadUiExtensions();
    expect(getExtensionDisplayName("rules")).toBe("Rules Engine");
  });

  it("ExtensionSlot with ownerExtKey renders only that extension's contributions", () => {
    resetExtensionHost();
    const Mine = () => <div>mine</div>;
    const Theirs = () => <div>theirs</div>;
    registerExtension("a", {
      key: "a",
      sdkVersion: UI_SDK_VERSION,
      slots: [{ slot: "notification.detail", id: "x", component: Mine }],
    });
    registerExtension("b", {
      key: "b",
      sdkVersion: UI_SDK_VERSION,
      slots: [{ slot: "notification.detail", id: "y", component: Theirs }],
    });
    const user = { permissions: {} } as unknown as User;
    render(
      <AuthProvider user={user} refreshUser={async () => {}}>
        <ExtensionSlot name="notification.detail" ownerExtKey="a" context={{}} />
      </AuthProvider>,
    );
    expect(screen.getByText("mine")).toBeInTheDocument();
    expect(screen.queryByText("theirs")).toBeNull();
  });
});

