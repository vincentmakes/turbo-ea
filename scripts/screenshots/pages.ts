/**
 * Screenshot page definitions.
 *
 * Each entry describes one screenshot: where to navigate, what to wait for,
 * optional interactions (scroll, click), and the output filenames per locale.
 *
 * Filenames follow the existing `NN_description.png` convention used in
 * `docs/assets/img/{locale}/`.
 */

import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ScreenshotAction =
  // `align: "start"` puts the target element at the top of its scroll area
  // (just under the app bar) instead of wherever scrollIntoViewIfNeeded lands.
  | { type: "scroll"; target: "bottom" | "top" | string; pixels?: number; align?: "start" }
  | { type: "click"; selector: string; nth?: number }
  // Right-click (context menu) — used to capture the grid cell menu.
  | { type: "rightClick"; selector: string; nth?: number }
  | { type: "wait"; ms: number }
  | { type: "hover"; selector: string }
  // Type text into a field one key at a time (via pressSequentially) so
  // keystroke-driven widgets like MUI Autocomplete open their option popup.
  | { type: "type"; selector: string; text: string }
  // Wait until any of the comma-separated selectors is visible — for state
  // that takes an unpredictable time to appear (an LLM answer, DrawIO booting
  // inside its iframe). A timeout only warns, like the page-level `waitFor`.
  | { type: "waitFor"; selector: string; timeout?: number };

export interface PageDef {
  /** Unique identifier (used as fallback filename when locale name is missing). */
  id: string;

  /**
   * Route to navigate to. Placeholders are replaced at runtime with ids looked
   * up in the demo data: `{{cardId:<key>}}` (CARD_LOOKUPS), `{{draftId:<key>}}`
   * (a draft flow version of that process card), `{{diagramId:<key>}}`
   * (DIAGRAM_LOOKUPS), `{{riskId:<key>}}` (RISK_LOOKUPS) and
   * `{{bookmarkId:<key>}}` (BOOKMARK_LOOKUPS).
   */
  route: string;

  /** CSS selector to wait for before capturing. */
  waitFor?: string;

  /** Ordered actions to perform after the page loads. */
  actions?: ScreenshotAction[];

  /**
   * Clip the screenshot to a specific element instead of the full viewport.
   * Useful for menu popups or sections.
   */
  clipSelector?: string;

  /** Per-locale filenames (without `.png`).  Locales not listed use `id`. */
  filenames: Record<string, string>;

  /**
   * Viewport override for this specific screenshot.
   * Defaults to the global viewport (1280x800).
   */
  viewport?: { width: number; height: number };
}

// ---------------------------------------------------------------------------
// Card lookup helpers — resolved at runtime via the API
// ---------------------------------------------------------------------------

/** Cards that will be looked up by name at runtime.  Key → search name. */
export const CARD_LOOKUPS = {
  sampleApp: { name: "SAP S/4HANA", type: "Application" },
  sampleInitiative: { name: "SAP S/4HANA Migration", type: "Initiative" },
  sampleProcess: { name: "Order to Cash", type: "BusinessProcess" },
  // An L1 capability whose sub-capabilities carry the relations — used for the
  // "+N in sub-items" roll-up shots. Chosen because its descendants span two
  // application subtypes, so the drawer shows real grouping rather than one
  // undifferentiated list.
  sampleParentCapability: { name: "Service & After-Sales", type: "BusinessCapability" },
  // The demo Application whose IT components carry their own dates in every
  // state (seed_demo.py) — the card Lifecycle section's relation lifecycles.
  relationLifecycleApp: { name: "NexaCloud IoT Platform", type: "Application" },
} as const;

/** Demo diagrams looked up by exact name at runtime (`{{diagramId:<key>}}`). */
export const DIAGRAM_LOOKUPS = {
  // Eight Application cards — seed_demo_extras.py. The 99b shot saves a colour
  // view onto it, which is what gives view mode a legend to show.
  landscape: "Application Landscape Overview",
} as const;

/** Demo risks looked up by reference at runtime (`{{riskId:<key>}}`). */
export const RISK_LOOKUPS = {
  // NIS2 OT playbook risk (seed_demo.py): a completed one-shot mitigation task
  // plus a quarterly recurring one with completed cycles — so the mitigation
  // panel shows both kinds and a real occurrence history.
  nis2Playbook: "R-000006",
} as const;

/** Demo saved inventory views looked up by exact name at runtime (`{{bookmarkId:<key>}}`). */
export const BOOKMARK_LOOKUPS = {
  // Public view carrying a multi-hop query, marked as saved through MCP —
  // seed_demo_extras.py. The 98d shot shows its path strip above the grid.
  mcpQueryView: "Organizations using active apps in flight",
  // Public view carrying a stacked query (an Application AND group, OR an
  // Organization line) — seed_demo_extras.py. The 98f shot opens it in the
  // query builder.
  stackedQueryView: "Active apps on aging tech, and the organizations using apps",
  // Public view saved with its two matched-cards columns on (Applications and
  // IT Components behind each Organization) — seed_demo_extras.py. The 98g
  // shot shows the filled pills and the columns after Name.
  matchedColumnsView: "Organizations on applications with components at or near end of life",
} as const;

// ---------------------------------------------------------------------------
// Locale-aware label lookup
// ---------------------------------------------------------------------------

/**
 * Locales the capture pipeline covers.
 *
 * Keep in sync with `SUPPORTED_LOCALES` (frontend/src/i18n/index.ts), the
 * backend allow-lists in api/v1/{users,settings}.py, and the `locales` default
 * in capture.ts.
 */
export const LOCALES = [
  "en", "de", "fr", "es", "it", "pt", "zh", "ru", "da", "ar",
] as const;

const I18N_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "frontend",
  "src",
  "i18n",
  "locales"
);

const nsCache = new Map<string, Record<string, string>>();

/** Load (and memoise) one locale's translation namespace.  Keys are flat/dotted. */
function loadNamespace(locale: string, ns: string): Record<string, string> {
  const cacheKey = `${locale}/${ns}`;
  let parsed = nsCache.get(cacheKey);
  if (!parsed) {
    const file = path.join(I18N_ROOT, locale, `${ns}.json`);
    parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, string>;
    nsCache.set(cacheKey, parsed);
  }
  return parsed;
}

/**
 * Every distinct translation of one or more `namespace:key` refs, across all
 * supported locales.
 *
 * Selectors OR every variant together, so the capture never needs to know which
 * locale is active — and adding a locale to `LOCALES` is all it takes for its
 * labels to be matched. The previous approach hardcoded the strings, which meant
 * a new locale's tabs silently failed to click (the click is only a WARNING) and
 * the screenshot captured whatever tab happened to be open.
 */
function i18nLabels(...refs: string[]): string[] {
  const out = new Set<string>();
  for (const ref of refs) {
    const sep = ref.indexOf(":");
    const ns = ref.slice(0, sep);
    const key = ref.slice(sep + 1);
    for (const locale of LOCALES) {
      const value = loadNamespace(locale, ns)[key];
      if (value) out.add(value);
    }
  }
  return [...out];
}

// ---------------------------------------------------------------------------
// Shared click-selector helpers (all locale variants for tab/button labels)
// ---------------------------------------------------------------------------

/**
 * Escape a label for use inside a double-quoted Playwright `:has-text("…")`.
 * Escape \ before " — the order matters so a trailing backslash can't turn into
 * \\" and close the string literal early.
 */
function hasTextArg(label: string): string {
  return label.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/** Build a comma-separated has-text selector chain for a tab across locales. */
function tabSelector(...labels: string[]): string {
  // Scope to [role='tablist'] to avoid matching navbar buttons with the same text.
  // Use double-quoted :has-text(...) so labels containing apostrophes
  // (e.g. "Vue d'ensemble", "Décisions d'architecture") parse correctly.
  return labels
    .flatMap((l) => [
      `[role='tablist'] [role='tab']:has-text("${hasTextArg(l)}")`,
      `[role='tablist'] button:has-text("${hasTextArg(l)}")`,
    ])
    .join(", ");
}

const TAB_COMMENTS = tabSelector(...i18nLabels("cards:tabs.comments"));
const TAB_TODOS = tabSelector(
  ...i18nLabels("cards:tabs.todos", "common:todos.tabs.todos")
);
const TAB_STAKEHOLDERS = tabSelector(...i18nLabels("cards:tabs.stakeholders"));
const TAB_HISTORY = tabSelector(...i18nLabels("cards:tabs.history"));
const TAB_BPM_DASHBOARD = tabSelector(...i18nLabels("bpm:tabs.dashboard"));
const TAB_METAMODEL_GRAPH = tabSelector(...i18nLabels("admin:metamodel.tabs.graph"));
const MANAGE_CATEGORIES_BUTTON = buttonSelector(...i18nLabels("admin:metamodel.categories.manage"));
const TAB_ROLES = tabSelector(...i18nLabels("admin:users.tabs.roles"));
const TAB_EOL_CUSTOM = tabSelector(...i18nLabels("admin:eol.tabs.customProducts"));
const TAB_RESOURCES = tabSelector(
  ...i18nLabels(
    "cards:tabs.resources",
    "admin:settings.tabs.resources",
    "admin:metamodel.tabs.resources"
  )
);
const TAB_SOAW = tabSelector(...i18nLabels("cards:tabs.soaw", "delivery:soaw.label"));
const TAB_COMPLIANCE = tabSelector(
  ...i18nLabels("cards:tabs.compliance", "admin:compliance_tab_compliance")
);
const TAB_PPM_OVERVIEW = tabSelector(...i18nLabels("ppm:overview"));
const TAB_PPM_STATUS_REPORTS = tabSelector(...i18nLabels("ppm:statusReports"));
const TAB_PPM_BUDGET = tabSelector(...i18nLabels("ppm:budgetAndCosts"));
const TAB_PPM_RISK = tabSelector(...i18nLabels("ppm:riskManagement"));
const TAB_PPM_TASKS = tabSelector(...i18nLabels("ppm:tasks"));
const TAB_PPM_GANTT = tabSelector(...i18nLabels("ppm:gantt"));
const BTN_CREATE = i18nLabels("common:actions.create", "nav:create")
  .map((l) => `button:has-text("${hasTextArg(l)}")`)
  .join(", ");
/** Build a has-text selector chain for a MUI menu item across locales. */
function menuItemSelector(...labels: string[]): string {
  return labels
    .map((l) => `li[role='menuitem']:has-text("${hasTextArg(l)}")`)
    .join(", ");
}

/** Build a has-text selector chain for a plain button across locales. */
function buttonSelector(...labels: string[]): string {
  return labels.map((l) => `button:has-text("${hasTextArg(l)}")`).join(", ");
}

/**
 * Build an aria-label selector chain across locales.
 *
 * An icon-only button has no text to match on — MUI stamps its Tooltip's
 * string title as the child's `aria-label` — and so does a toggle button whose
 * label is a glyph. Same reason `tabSelector` exists: the label still comes
 * from the locale files, never hardcoded.
 */
function ariaSelector(tag: string, ...labels: string[]): string {
  return labels.map((l) => `${tag}[aria-label="${hasTextArg(l)}"]`).join(", ");
}

const TAB_MM_RELATIONS = tabSelector(...i18nLabels("admin:metamodel.tabs.relationTypes"));
const EXPAND_ALL_RELATIONS = ariaSelector(
  "button",
  ...i18nLabels("reports:lifecycle.expandAllRelations"),
);
const TAB_MM_CALCULATIONS = tabSelector(...i18nLabels("admin:metamodel.tabs.calculations"));
const TAB_MM_TAGS = tabSelector(...i18nLabels("admin:metamodel.tabs.tags"));
// The card-type drawer's Permissions tab (per-card-type RBAC, discussion #1068).
const TAB_TYPE_PERMISSIONS = tabSelector(
  ...i18nLabels("admin:metamodel.permissionsPanel.title"),
);

/** Top navbar "Reports" menu button, across locales. */
const NAV_REPORTS = i18nLabels("nav:reports")
  .map((l) => `.MuiToolbar-root button:has-text("${hasTextArg(l)}")`)
  .join(", ");

/** DrawIO has booted inside the editor's iframe and drawn its canvas. */
const DRAWIO_READY = "iframe >> internal:control=enter-frame >> .geDiagramContainer";

/** DrawIO's own "Save & Exit" button (DrawIO is not translated by us). */
const DRAWIO_SAVE_AND_EXIT =
  "iframe >> internal:control=enter-frame >> button:has-text(\"Save & Exit\"), " +
  "iframe >> internal:control=enter-frame >> a:has-text(\"Save & Exit\")";

/**
 * Colour the diagram's Application cards by business criticality via the
 * editor's palette menu (the demo diagram's eight apps span three criticality
 * levels, whereas they are all "Invest" on TIME model). Rows are picked by
 * position because field labels come from the metamodel, not the locale files:
 * 0 = card colours (resets any saved rule, so the toggle below always switches
 * the rule ON), 3 = Application › Business Criticality (after approval status
 * and hosting type).
 */
const COLOR_BY_CRITICALITY: ScreenshotAction[] = [
  { type: "click", selector: "button:has(span.material-symbols-outlined:text-is('palette'))" },
  { type: "wait", ms: 400 },
  { type: "click", selector: ".MuiMenu-list li[role='menuitem']", nth: 0 },
  { type: "wait", ms: 400 },
  { type: "click", selector: ".MuiMenu-list li[role='menuitem']", nth: 3 },
  { type: "wait", ms: 600 },
  { type: "click", selector: ".MuiPopover-root .MuiBackdrop-root" },
];

// ---------------------------------------------------------------------------
// Docs screenshots (docs/assets/img/{locale}/)
// ---------------------------------------------------------------------------

export const DOC_PAGES: PageDef[] = [
  // ── Dashboard ──────────────────────────────────────────────────────────
  {
    id: "01_dashboard",
    route: "/",
    // The homepage is a react-grid-layout grid of widgets; charts are ECharts
    // canvases.
    waitFor: ".react-grid-item canvas",
    actions: [{ type: "wait", ms: 800 }],
    filenames: {
      en: "01_dashboard",
      de: "01_dashboard",
      fr: "01_tableau_de_bord",
      es: "01_panel_de_control",
      it: "01_dashboard",
      pt: "01_painel",
      zh: "01_dashboard",
      ru: "01_panel_upravleniya",
    },
  },
  {
    id: "02_dashboard_bottom",
    route: "/",
    waitFor: ".react-grid-item canvas",
    // Scroll partway down so the chart row (Cards by Type, Approval Status,
    // Data Quality, Lifecycle) is the focal point — going all the way to
    // "bottom" lands on the activity feed alone, which is not what the doc
    // page promises ("Dashboard - Bottom View with Charts").
    actions: [
      { type: "wait", ms: 800 },
      { type: "scroll", target: "", pixels: 360 },
      { type: "wait", ms: 400 },
    ],
    filenames: {
      en: "02_dashboard_bottom",
      de: "02_dashboard_unten",
      fr: "02_tableau_de_bord_bas",
      es: "02_panel_inferior",
      it: "02_dashboard_inferiore",
      pt: "02_painel_inferior",
      zh: "02_dashboard_bottom",
      ru: "02_panel_upravleniya_nizhniy",
    },
  },
  {
    // Customize mode: the admin toggle next to the dashboard tabs turns on the
    // drag handles, resize corners and per-widget configure / remove buttons.
    id: "03_dashboard_customize",
    route: "/",
    waitFor: ".react-grid-item canvas",
    actions: [
      { type: "wait", ms: 800 },
      {
        type: "click",
        selector: [
          buttonSelector(...i18nLabels("common:dashboard.customize.customize")),
          ariaSelector("button", ...i18nLabels("common:dashboard.customize.customize")),
        ].join(", "),
      },
      { type: "wait", ms: 800 },
    ],
    filenames: {
      en: "03_dashboard_customize",
      de: "03_dashboard_anpassen",
      fr: "03_tableau_de_bord_personnaliser",
      es: "03_panel_personalizar",
      it: "03_dashboard_personalizza",
      pt: "03_painel_personalizar",
      zh: "03_dashboard_customize",
      ru: "03_panel_upravleniya_nastroyka",
    },
  },
  {
    // The Data quality leaderboard ships at the bottom of the Overview
    // dashboard; scroll to it and clip to its grid cell.
    id: "04_dashboard_quality_leaderboard",
    route: "/",
    waitFor: '[data-testid="quality-leaderboard"]',
    actions: [
      { type: "scroll", target: '[data-testid="quality-leaderboard"]' },
      { type: "wait", ms: 600 },
    ],
    clipSelector: '.react-grid-item:has([data-testid="quality-leaderboard"])',
    filenames: {
      en: "04_dashboard_quality_leaderboard",
      de: "04_dashboard_qualitaets_rangliste",
      fr: "04_tableau_de_bord_classement_qualite",
      es: "04_panel_clasificacion_calidad",
      it: "04_dashboard_classifica_qualita",
      pt: "04_painel_classificacao_qualidade",
      zh: "04_dashboard_quality_leaderboard",
      ru: "04_panel_reyting_kachestva",
    },
  },
  {
    // The Inventory views widget is on no shipped dashboard, so it is added to
    // the Workspace dashboard in Customize mode and captured as an unsaved
    // draft: nothing is saved, the next page load discards it, and the run is
    // idempotent on any instance.
    id: "04b_dashboard_inventory_views",
    route: "/?tab=workspace",
    waitFor: ".react-grid-item",
    actions: [
      { type: "wait", ms: 800 },
      {
        type: "click",
        selector: [
          buttonSelector(...i18nLabels("common:dashboard.customize.customize")),
          ariaSelector("button", ...i18nLabels("common:dashboard.customize.customize")),
        ].join(", "),
      },
      { type: "wait", ms: 500 },
      {
        type: "click",
        selector: buttonSelector(...i18nLabels("common:dashboard.customize.addWidget")),
      },
      { type: "wait", ms: 500 },
      { type: "click", selector: '[data-testid="catalogue-inventory_views"]' },
      { type: "waitFor", selector: '[data-testid="inventory-views"]' },
      { type: "scroll", target: '[data-testid="inventory-views"]' },
      { type: "wait", ms: 600 },
    ],
    clipSelector: '.react-grid-item:has([data-testid="inventory-views"])',
    filenames: {
      en: "04b_dashboard_inventory_views",
      de: "04b_dashboard_inventarsichten",
      fr: "04b_tableau_de_bord_vues_inventaire",
      es: "04b_panel_vistas_inventario",
      it: "04b_dashboard_viste_inventario",
      pt: "04b_painel_vistas_inventario",
      zh: "04b_dashboard_inventory_views",
      ru: "04b_panel_predstavleniya_inventarya",
    },
  },

  // ── Inventory ──────────────────────────────────────────────────────────
  // NOTE: the plain `03_inventory` grid shot was removed — `23_inventory_filters`
  // shows the same grid *plus* the filter sidebar and is what the Inventory guide
  // actually embeds, so `03` was captured in every locale but referenced nowhere,
  // violating the two-way pages.ts ↔ docs contract in CLAUDE.md.

  // ── Card Detail ────────────────────────────────────────────────────────
  {
    id: "04_card_detail",
    route: "/cards/{{cardId:sampleApp}}",
    waitFor: "[data-testid='card-detail'], [class*='CardDetail'], h5, h4",
    actions: [{ type: "wait", ms: 600 }],
    filenames: {
      en: "04_card_detail",
      de: "04_karten_detail",
      fr: "04_detail_fiche",
      es: "04_detalle_ficha",
      it: "04_dettaglio_scheda",
      pt: "04_detalhe_ficha",
      zh: "04_card_detail",
      ru: "04_detali_kartochki",
    },
  },
  {
    // The Lifecycle section's relation lifecycles: NexaCloud's IT components
    // dated in every state (seed_demo.py), on one axis with the card itself.
    id: "106_card_relation_lifecycles",
    route: "/cards/{{cardId:relationLifecycleApp}}",
    waitFor: "[data-testid='card-detail'], [class*='CardDetail'], h5, h4",
    actions: [
      { type: "waitFor", selector: "[data-testid='relation-lifecycles']", timeout: 15000 },
      { type: "scroll", target: "#card-section-lifecycle", align: "start" },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "106_card_relation_lifecycles",
      de: "106_karte_beziehungslebenszyklen",
      fr: "106_fiche_cycles_vie_relations",
      es: "106_ficha_ciclos_vida_relaciones",
      it: "106_scheda_cicli_vita_relazioni",
      pt: "106_ficha_ciclos_vida_relacoes",
      zh: "106_card_relation_lifecycles",
      ru: "106_kartochka_zhiznennye_tsikly_svyazey",
    },
  },
  {
    id: "05_card_comments",
    route: "/cards/{{cardId:sampleApp}}",
    waitFor: "[data-testid='card-detail'], [class*='CardDetail'], h5, h4",
    actions: [
      { type: "wait", ms: 400 },
      { type: "click", selector: TAB_COMMENTS },
      { type: "wait", ms: 400 },
    ],
    filenames: {
      en: "05_card_comments",
      de: "05_karten_kommentare",
      fr: "05_fiche_commentaires",
      es: "05_ficha_comentarios",
      it: "05_scheda_commenti",
      pt: "05_ficha_comentarios",
      zh: "05_card_comments",
      ru: "05_kartochka_kommentarii",
    },
  },
  {
    id: "06_card_todos",
    route: "/cards/{{cardId:sampleApp}}",
    waitFor: "[data-testid='card-detail'], [class*='CardDetail'], h5, h4",
    actions: [
      { type: "wait", ms: 400 },
      { type: "click", selector: TAB_TODOS },
      { type: "wait", ms: 400 },
    ],
    filenames: {
      en: "06_card_todos",
      de: "06_karten_aufgaben",
      fr: "06_fiche_taches",
      es: "06_ficha_tareas",
      it: "06_scheda_attivita",
      pt: "06_ficha_tarefas",
      zh: "06_card_todos",
      ru: "06_kartochka_zadachi",
    },
  },
  {
    id: "07_card_stakeholders",
    route: "/cards/{{cardId:sampleApp}}",
    waitFor: "[data-testid='card-detail'], [class*='CardDetail'], h5, h4",
    actions: [
      { type: "wait", ms: 400 },
      { type: "click", selector: TAB_STAKEHOLDERS },
      { type: "wait", ms: 400 },
    ],
    filenames: {
      en: "07_card_stakeholders",
      de: "07_karten_stakeholder",
      fr: "07_fiche_parties_prenantes",
      es: "07_ficha_partes_interesadas",
      it: "07_scheda_stakeholder",
      pt: "07_ficha_partes_interessadas",
      zh: "07_card_stakeholders",
      ru: "07_kartochka_zainteresovannye",
    },
  },
  {
    id: "08_card_history",
    route: "/cards/{{cardId:sampleApp}}",
    waitFor: "[data-testid='card-detail'], [class*='CardDetail'], h5, h4",
    actions: [
      { type: "wait", ms: 400 },
      { type: "click", selector: TAB_HISTORY },
      { type: "wait", ms: 400 },
    ],
    filenames: {
      en: "08_card_history",
      de: "08_karten_historie",
      fr: "08_fiche_historique",
      es: "08_ficha_historial",
      it: "08_scheda_cronologia",
      pt: "08_ficha_historico",
      zh: "08_card_history",
      ru: "08_kartochka_istoriya",
    },
  },

  // ── Reports ────────────────────────────────────────────────────────────
  {
    id: "09_reports_menu",
    route: "/reports/portfolio",
    waitFor: ".echart-container, .MuiPaper-root",
    actions: [
      { type: "wait", ms: 600 },
      // Click the Reports dropdown button in the nav bar to show the menu
      { type: "click", selector: NAV_REPORTS },
      { type: "wait", ms: 400 },
    ],
    filenames: {
      en: "09_reports_menu",
      de: "09_berichte_menu",
      fr: "09_menu_rapports",
      es: "09_menu_informes",
      it: "09_menu_report",
      pt: "09_menu_relatorios",
      zh: "09_reports_menu",
      ru: "09_menu_otchety",
    },
  },
  {
    id: "10_report_portfolio",
    route: "/reports/portfolio",
    waitFor: "[role='combobox']",
    // Configure the two Select dropdowns: Group by → Organization,
    // Color apps by → TIME Model. MUI Select menu items carry the option
    // value on `data-value`, which lets us click them without depending on
    // the translated label.
    actions: [
      { type: "wait", ms: 800 },
      // Open Group by (first combobox in the toolbar)
      { type: "click", selector: "[role='combobox']", nth: 0 },
      { type: "wait", ms: 300 },
      { type: "click", selector: "li[data-value='rel:Organization']" },
      { type: "wait", ms: 300 },
      // Open Color apps by (second combobox)
      { type: "click", selector: "[role='combobox']", nth: 1 },
      { type: "wait", ms: 300 },
      { type: "click", selector: "li[data-value='timeModel']" },
      { type: "wait", ms: 1800 },
    ],
    filenames: {
      en: "10_report_portfolio",
      de: "10_bericht_portfolio",
      fr: "10_rapport_portfolio",
      es: "10_informe_portafolio",
      it: "10_report_portfolio",
      pt: "10_relatorio_portfolio",
      zh: "10_report_portfolio",
      ru: "10_otchet_portfel",
    },
  },
  {
    id: "11_capability_map",
    route: "/reports/capability-map",
    waitFor: "[class*='CapabilityMap'], [data-testid='capability-map'], .MuiPaper-root",
    actions: [{ type: "wait", ms: 800 }],
    filenames: {
      en: "11_capability_map",
      de: "11_faehigkeiten_karte",
      fr: "11_carte_capacites",
      es: "11_mapa_capacidades",
      it: "11_mappa_capacita",
      pt: "11_mapa_capacidades",
      zh: "11_capability_map",
      ru: "11_karta_vozmozhnostey",
    },
  },
  {
    id: "12_lifecycle",
    // Filter to IT Components — the lifecycle view is more visually
    // meaningful for tech assets that actually carry end-of-life dates.
    // The page doesn't read `?type=` from the URL (config comes from saved
    // reports / localStorage), so drive the Card Type Select widget directly.
    route: "/reports/lifecycle",
    waitFor: "[role='combobox']",
    actions: [
      { type: "wait", ms: 800 },
      { type: "click", selector: "[role='combobox']" },
      { type: "wait", ms: 300 },
      { type: "click", selector: "li[data-value='ITComponent']" },
      { type: "wait", ms: 1800 },
    ],
    filenames: {
      en: "12_lifecycle",
      de: "12_lebenszyklus",
      fr: "12_cycle_de_vie",
      es: "12_ciclo_vida",
      it: "12_ciclo_vita",
      pt: "12_ciclo_vida",
      zh: "12_lifecycle",
      ru: "12_zhiznennyy_tsikl",
    },
  },
  {
    // Applications with every card's dated relations unfolded; the demo's four
    // parents (NexaCloud, the Commerce Portal, the Engagement Hub, Outreach)
    // sit together alphabetically, so the shot starts at the first of them.
    id: "105_lifecycle_relations",
    route: "/reports/lifecycle",
    waitFor: "[role='combobox']",
    actions: [
      { type: "wait", ms: 800 },
      { type: "click", selector: "[role='combobox']" },
      { type: "wait", ms: 300 },
      { type: "click", selector: "li[data-value='Application']" },
      { type: "waitFor", selector: EXPAND_ALL_RELATIONS, timeout: 15000 },
      { type: "click", selector: EXPAND_ALL_RELATIONS },
      { type: "wait", ms: 800 },
      { type: "scroll", target: "[data-export-row]:has(+ [data-relation-row])", align: "start" },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "105_lifecycle_relations",
      de: "105_lebenszyklus_beziehungen",
      fr: "105_cycle_de_vie_relations",
      es: "105_ciclo_vida_relaciones",
      it: "105_ciclo_vita_relazioni",
      pt: "105_ciclo_vida_relacoes",
      zh: "105_lifecycle_relations",
      ru: "105_zhiznennyy_tsikl_svyazi",
    },
  },
  {
    id: "13_dependencies",
    route: "/reports/dependencies",
    waitFor: "canvas, svg, [class*='Dependency']",
    actions: [{ type: "wait", ms: 1000 }],
    filenames: {
      en: "13_dependencies",
      de: "13_abhaengigkeiten",
      fr: "13_dependances",
      es: "13_dependencias",
      it: "13_dipendenze",
      pt: "13_dependencias",
      zh: "13_dependencies",
      ru: "13_zavisimosti",
    },
  },
  {
    id: "13b_dependencies_c4",
    route: "/reports/dependencies",
    // Wait for the toggle group, not `.react-flow` — the latter only mounts
    // after the LDV toggle is clicked.
    waitFor: "[value='c4']",
    // Switch to the Layered Dependency View, then center on SAP S/4HANA
    // (the demo seed's flagship Application with rich relations) so the
    // screenshot actually shows the diagram, not the empty picker.
    actions: [
      { type: "click", selector: "[value='c4']" },
      { type: "wait", ms: 800 },
      // The empty-state picker no longer takes a plain text click (its long
      // virtualized list makes the row unactionable). Drive the "Center on"
      // Autocomplete instead: focus it, type the card name so its option
      // popup opens, then pick the first (exact-prefix) match. Selecting an
      // Autocomplete option closes the popup cleanly — no dropdown lingers
      // over the diagram.
      { type: "type", selector: "input[role='combobox']", text: "SAP S/4HANA" },
      { type: "wait", ms: 700 },
      { type: "click", selector: "[role='option']" },
      // React Flow runs an auto-layout + fit-view animation; allow it to settle.
      { type: "wait", ms: 2500 },
    ],
    filenames: {
      en: "13b_dependencies_c4",
      de: "13b_abhaengigkeiten_c4",
      fr: "13b_dependances_c4",
      es: "13b_dependencias_c4",
      it: "13b_dipendenze_c4",
      pt: "13b_dependencias_c4",
      zh: "13b_dependencies_c4",
      ru: "13b_zavisimosti_c4",
    },
  },

  {
    id: "13c_dependencies_aggregate",
    route: "/reports/dependencies",
    waitFor: "[value='c4']",
    // Same path into the Layered Dependency View as 13b, then aggregate the
    // relations so the shot shows the boxes-and-counts reading of the same
    // landscape (discussion #1117).
    actions: [
      { type: "click", selector: "[value='c4']" },
      { type: "wait", ms: 800 },
      { type: "type", selector: "input[role='combobox']", text: "SAP S/4HANA" },
      { type: "wait", ms: 700 },
      { type: "click", selector: "[role='option']" },
      { type: "wait", ms: 2500 },
      // View options → Aggregate relations → By card type. Both controls are
      // reached by aria-label: the first is an icon button, the second a
      // toggle button inside the popover.
      {
        type: "click",
        selector: ariaSelector("button", ...i18nLabels("reports:dependency.viewSettings")),
      },
      { type: "wait", ms: 400 },
      {
        type: "click",
        selector: ariaSelector("button", ...i18nLabels("reports:dependency.aggregateBy_type")),
      },
      { type: "wait", ms: 400 },
      // Close the popover so it does not sit over the diagram. There is no
      // key-press action, so click its backdrop.
      { type: "click", selector: ".MuiPopover-root .MuiBackdrop-root" },
      // React Flow re-lays out and re-fits after the switch; let it settle.
      { type: "wait", ms: 2500 },
    ],
    filenames: {
      en: "13c_dependencies_aggregate",
      de: "13c_abhaengigkeiten_aggregiert",
      fr: "13c_dependances_agregees",
      es: "13c_dependencias_agregadas",
      it: "13c_dipendenze_aggregate",
      pt: "13c_dependencias_agregadas",
      zh: "13c_dependencies_aggregate",
      ru: "13c_zavisimosti_agregirovannye",
    },
  },
  {
    id: "13d_dependencies_archimate",
    route: "/reports/dependencies",
    waitFor: "[value='c4']",
    // Same path into the Layered Dependency View as 13b, then switch the
    // notation to ArchiMate so the shot shows the mapped cards as ArchiMate
    // elements and the mapped lines as ArchiMate relationships.
    actions: [
      { type: "click", selector: "[value='c4']" },
      { type: "wait", ms: 800 },
      { type: "type", selector: "input[role='combobox']", text: "SAP S/4HANA" },
      { type: "wait", ms: 700 },
      { type: "click", selector: "[role='option']" },
      { type: "wait", ms: 2500 },
      // View options → Notation → ArchiMate. The notation buttons carry text,
      // not an aria-label, so the ArchiMate one is reached by its value, which
      // no other control in the popover uses.
      {
        type: "click",
        selector: ariaSelector("button", ...i18nLabels("reports:dependency.viewSettings")),
      },
      { type: "wait", ms: 400 },
      { type: "click", selector: ".MuiPopover-root button[value='archimate']" },
      { type: "wait", ms: 400 },
      // Close the popover so it does not sit over the diagram. There is no
      // key-press action, so click its backdrop.
      { type: "click", selector: ".MuiPopover-root .MuiBackdrop-root" },
      { type: "wait", ms: 1500 },
    ],
    filenames: {
      en: "13d_dependencies_archimate",
      de: "13d_abhaengigkeiten_archimate",
      fr: "13d_dependances_archimate",
      es: "13d_dependencias_archimate",
      it: "13d_dipendenze_archimate",
      pt: "13d_dependencias_archimate",
      zh: "13d_dependencies_archimate",
      ru: "13d_zavisimosti_archimate",
    },
  },

  // ── BPM ────────────────────────────────────────────────────────────────
  {
    id: "14_bpm_navigator",
    route: "/bpm",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 600 }],
    filenames: {
      en: "14_bpm_navigator",
      de: "14_bpm_navigator",
      fr: "14_bpm_navigateur",
      es: "14_bpm_navegador",
      it: "14_bpm_navigatore",
      pt: "14_bpm_navegador",
      zh: "14_bpm_navigator",
      ru: "14_bpm_navigator",
    },
  },
  {
    id: "15_bpm_dashboard",
    route: "/bpm",
    // Wait for the tablist itself: the page paints Papers before its async
    // load renders the Tabs, so a Paper wait can fire first and the tab
    // click then finds nothing — a silent WARNING and a duplicate shot.
    waitFor: "[role='tablist']",
    actions: [
      { type: "wait", ms: 1200 },
      { type: "click", selector: TAB_BPM_DASHBOARD },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "15_bpm_dashboard",
      de: "15_bpm_dashboard",
      fr: "15_bpm_tableau_de_bord",
      es: "15_bpm_panel_control",
      it: "15_bpm_dashboard",
      pt: "15_bpm_painel",
      zh: "15_bpm_dashboard",
      ru: "15_bpm_panel_upravleniya",
    },
  },

  // ── Diagrams ───────────────────────────────────────────────────────────
  {
    id: "16_diagrams",
    route: "/diagrams",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 600 }],
    filenames: {
      en: "16_diagrams",
      de: "16_diagramme",
      fr: "16_diagrammes",
      es: "16_diagramas",
      it: "16_diagrammi",
      pt: "16_diagramas",
      zh: "16_diagrams",
      ru: "16_diagrammy",
    },
  },

  // ── EA Delivery ────────────────────────────────────────────────────────
  {
    id: "17_ea_delivery",
    // Deep-link to a specific initiative so the right pane shows the
    // workspace (deliverables, children, details) instead of the empty CTA.
    // EA Delivery is reached at /reports/ea-delivery (legacy /ea-delivery
    // redirects here). The page is a single two-pane workspace and ignores
    // ?tab=, so we only pass ?initiative=.
    route: "/reports/ea-delivery?initiative={{cardId:sampleInitiative}}",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 800 }],
    filenames: {
      en: "17_ea_delivery",
      de: "17_ea_lieferung",
      fr: "17_livraison_ea",
      es: "17_entrega_ea",
      it: "17_consegna_ea",
      pt: "17_entrega_ea",
      zh: "17_ea_delivery",
      ru: "17_postavka_ea",
    },
  },

  // ── Card Detail — Resources Tab ────────────────────────────────────
  {
    id: "17c_card_resources",
    route: "/cards/{{cardId:sampleApp}}",
    waitFor: "[data-testid='card-detail'], [class*='CardDetail'], h5, h4",
    actions: [
      { type: "wait", ms: 400 },
      { type: "click", selector: TAB_RESOURCES },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "17c_card_resources",
      de: "17c_karten_ressourcen",
      fr: "17c_fiche_ressources",
      es: "17c_ficha_recursos",
      it: "17c_scheda_risorse",
      pt: "17c_ficha_recursos",
      zh: "17c_card_resources",
      ru: "17c_kartochka_resursy",
    },
  },

  // ── Tasks ──────────────────────────────────────────────────────────────
  {
    id: "18_tasks",
    route: "/todos",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 400 }],
    filenames: {
      en: "18_tasks",
      de: "18_aufgaben",
      fr: "18_taches",
      es: "18_tareas",
      it: "18_attivita",
      pt: "18_tarefas",
      zh: "18_tasks",
      ru: "18_zadachi",
    },
  },

  // ── User Menu ──────────────────────────────────────────────────────────
  {
    id: "19_user_menu",
    route: "/",
    waitFor: ".echart-container",
    actions: [
      { type: "wait", ms: 400 },
      // Click the user avatar / profile button in the top-right
      { type: "click", selector: ".MuiToolbar-root button:has-text('account_circle')" },
      { type: "wait", ms: 400 },
    ],
    filenames: {
      en: "19_user_menu",
      de: "19_benutzer_menu",
      fr: "19_menu_utilisateur",
      es: "19_menu_usuario",
      it: "19_menu_utente",
      pt: "19_menu_usuario",
      zh: "19_user_menu",
      ru: "19_menu_polzovatelya",
    },
  },

  // ── Admin pages ────────────────────────────────────────────────────────
  {
    id: "20_admin_metamodel",
    route: "/admin/metamodel",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 600 }],
    filenames: {
      en: "20_admin_metamodel",
      de: "20_admin_metamodell",
      fr: "20_admin_metamodele",
      es: "20_admin_metamodelo",
      it: "20_admin_metamodello",
      pt: "20_admin_metamodelo",
      zh: "20_admin_metamodel",
      ru: "20_admin_metamodel",
    },
  },
  {
    // The relation list's Track lifecycle switches, on the first relation
    // type the demo dates (switched on by the demo seed).
    id: "104_admin_relation_track_lifecycle",
    route: "/admin/metamodel",
    waitFor: ".MuiPaper-root",
    actions: [
      { type: "waitFor", selector: TAB_MM_RELATIONS, timeout: 15000 },
      { type: "click", selector: TAB_MM_RELATIONS },
      { type: "waitFor", selector: ".MuiCard-root input[aria-describedby]:checked" },
      {
        type: "scroll",
        target: ".MuiCard-root:has(input[aria-describedby]:checked)",
        align: "start",
      },
      // Off the switches, so no tooltip covers the rows.
      { type: "hover", selector: "header" },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "104_admin_relation_track_lifecycle",
      de: "104_admin_beziehung_lebenszyklus_verfolgen",
      fr: "104_admin_relation_suivre_cycle_vie",
      es: "104_admin_relacion_seguir_ciclo_vida",
      it: "104_admin_relazione_traccia_ciclo_vita",
      pt: "104_admin_relacao_acompanhar_ciclo_vida",
      zh: "104_admin_relation_track_lifecycle",
      ru: "104_admin_svyaz_otslezhivat_tsikl",
    },
  },
  {
    // The category registry (EA layers): opened from the Card Types tab.
    id: "100_admin_metamodel_categories",
    route: "/admin/metamodel",
    waitFor: ".MuiPaper-root",
    actions: [
      // The page is lazy: the app bar is a Paper too, so wait for the button.
      { type: "waitFor", selector: MANAGE_CATEGORIES_BUTTON, timeout: 15000 },
      { type: "wait", ms: 600 },
      { type: "click", selector: MANAGE_CATEGORIES_BUTTON },
      { type: "waitFor", selector: ".MuiDialog-paper" },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "100_admin_metamodel_categories",
      de: "100_admin_metamodell_kategorien",
      fr: "100_admin_metamodele_categories",
      es: "100_admin_metamodelo_categorias",
      it: "100_admin_metamodello_categorie",
      pt: "100_admin_metamodelo_categorias",
      zh: "100_admin_metamodel_categories",
      ru: "100_admin_metamodel_kategorii",
    },
  },
  {
    id: "21_admin_users",
    route: "/admin/users",
    waitFor: ".MuiPaper-root, .MuiTable-root, .ag-root",
    actions: [{ type: "wait", ms: 600 }],
    filenames: {
      en: "21_admin_users",
      de: "21_admin_benutzer",
      fr: "21_admin_utilisateurs",
      es: "21_admin_usuarios",
      it: "21_admin_utenti",
      pt: "21_admin_usuarios",
      zh: "21_admin_users",
      ru: "21_admin_polzovateli",
    },
  },

  // ── Create Card Dialog ─────────────────────────────────────────────────
  {
    id: "22_create_card",
    route: "/inventory",
    waitFor: ".ag-root",
    actions: [
      { type: "wait", ms: 400 },
      { type: "click", selector: BTN_CREATE },
      { type: "wait", ms: 500 },
    ],
    filenames: {
      en: "22_create_card",
      de: "22_karte_erstellen",
      fr: "22_creer_fiche",
      es: "22_crear_ficha",
      it: "22_crea_scheda",
      pt: "22_criar_ficha",
      zh: "22_create_card",
      ru: "22_sozdanie_kartochki",
    },
  },

  // ── Inventory Filters ──────────────────────────────────────────────────
  {
    id: "23_inventory_filters",
    route: "/inventory",
    waitFor: ".ag-root",
    actions: [
      { type: "wait", ms: 600 },
      // Click the "Application" type-filter row in the sidebar. Match on the
      // Material Symbol ligature "apps" (the row's icon) rather than the type
      // label — the label is metamodel-translated per locale ("Anwendung",
      // "Приложение", …) but the icon ligature is language-independent and
      // uniquely identifies the Application row.
      { type: "click", selector: ".MuiListItemButton-root:has-text('apps')" },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "23_inventory_filters",
      de: "23_inventar_filter",
      fr: "23_inventaire_filtres",
      es: "23_inventario_filtros",
      it: "23_inventario_filtri",
      pt: "23_inventario_filtros",
      zh: "23_inventory_filters",
      ru: "23_inventarizatsiya_filtry",
    },
  },

  // ── Login Page ──────────────────────────────────────────────────────────
  {
    id: "24_login",
    route: "/login",
    waitFor: "form, [class*='Login'], .MuiPaper-root",
    actions: [{ type: "wait", ms: 400 }],
    filenames: {
      en: "24_login",
      de: "24_anmeldung",
      fr: "24_connexion",
      es: "24_inicio_sesion",
      it: "24_accesso",
      pt: "24_login",
      zh: "24_login",
      ru: "24_vkhod",
    },
  },

  // ── Admin Settings: Authentication / SSO ────────────────────────────────
  {
    id: "25_admin_settings_auth",
    route: "/admin/settings?tab=authentication",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 600 }],
    filenames: {
      en: "25_admin_settings_auth",
      de: "25_admin_einstellungen_auth",
      fr: "25_admin_parametres_auth",
      es: "25_admin_config_autenticacion",
      it: "25_admin_impostazioni_auth",
      pt: "25_admin_config_autenticacao",
      zh: "25_admin_settings_auth",
      ru: "25_admin_nastroyki_auth",
    },
  },

  // ── Admin Settings: AI Suggestions ──────────────────────────────────────
  {
    id: "26_admin_settings_ai",
    route: "/admin/settings?tab=ai",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 600 }],
    filenames: {
      en: "26_admin_settings_ai",
      de: "26_admin_einstellungen_ki",
      fr: "26_admin_parametres_ia",
      es: "26_admin_config_ia",
      it: "26_admin_impostazioni_ia",
      pt: "26_admin_config_ia",
      zh: "26_admin_settings_ai",
      ru: "26_admin_nastroyki_ii",
    },
  },

  // ── AI Suggest Panel on Card Detail ─────────────────────────────────────
  {
    id: "27_ai_suggest_panel",
    route: "/cards/{{cardId:sampleApp}}",
    waitFor: "[data-testid='card-detail'], [class*='CardDetail'], h5, h4",
    actions: [
      { type: "wait", ms: 400 },
      // Click the AI suggest sparkle button — see DescriptionSection.tsx.
      // The button only renders when /ai/status reports BOTH enabled and
      // configured (aiSuggestEnabledFor in hooks/useAiStatus.ts), so the
      // capture instance needs a provider URL + model set, or this click is a
      // silent WARNING and the shot is plain card detail — which is exactly
      // how this file shipped as a byte-identical copy of 04_card_detail.png.
      { type: "click", selector: "[data-testid='ai-suggest-button']" },
      // A small local model on CPU plus the web search takes anywhere from a
      // few seconds to a minute; wait for the answer rather than a fixed time.
      {
        type: "waitFor",
        selector: buttonSelector(
          ...i18nLabels("common:ai.applyDescription", "common:ai.applySuggestions")
        ),
        timeout: 120000,
      },
      { type: "wait", ms: 500 },
    ],
    filenames: {
      en: "27_ai_suggest_panel",
      de: "27_ki_vorschlag_panel",
      fr: "27_panneau_suggestion_ia",
      es: "27_panel_sugerencia_ia",
      it: "27_pannello_suggerimento_ia",
      pt: "27_painel_sugestao_ia",
      zh: "27_ai_suggest_panel",
      ru: "27_panel_predlozheniy_ii",
    },
  },

  // ── Admin Settings: General ─────────────────────────────────────────────
  {
    id: "28_admin_settings_general",
    route: "/admin/settings?tab=general",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 600 }],
    filenames: {
      en: "28_admin_settings_general",
      de: "28_admin_einstellungen_allgemein",
      fr: "28_admin_parametres_general",
      es: "28_admin_config_general",
      it: "28_admin_impostazioni_generali",
      pt: "28_admin_config_geral",
      zh: "28_admin_settings_general",
      ru: "28_admin_nastroyki_obshchie",
    },
  },

  // ── Admin Settings: EOL ─────────────────────────────────────────────────
  {
    id: "29_admin_settings_eol",
    route: "/admin/settings?tab=eol",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 600 }],
    filenames: {
      en: "29_admin_settings_eol",
      de: "29_admin_einstellungen_eol",
      fr: "29_admin_parametres_eol",
      es: "29_admin_config_eol",
      it: "29_admin_impostazioni_eol",
      pt: "29_admin_config_eol",
      zh: "29_admin_settings_eol",
      ru: "29_admin_nastroyki_eol",
    },
  },
  {
    id: "29b_admin_settings_eol_custom",
    route: "/admin/settings?tab=eol",
    waitFor: "[role='tablist']",
    actions: [
      { type: "wait", ms: 600 },
      { type: "click", selector: TAB_EOL_CUSTOM },
      { type: "wait", ms: 1000 },
    ],
    filenames: {
      en: "29b_admin_settings_eol_custom",
      de: "29b_admin_einstellungen_eol_eigene",
      fr: "29b_admin_parametres_eol_personnalises",
      es: "29b_admin_config_eol_personalizados",
      it: "29b_admin_impostazioni_eol_personalizzati",
      pt: "29b_admin_config_eol_personalizados",
      zh: "29b_admin_settings_eol_custom",
      ru: "29b_admin_nastroyki_eol_sobstvennye",
    },
  },
  {
    id: "29c_admin_settings_eol_custom_panel",
    route: "/admin/settings?tab=eol&eolTab=custom",
    waitFor: ".ag-row",
    actions: [
      { type: "wait", ms: 800 },
      { type: "click", selector: ".ag-grid-scrolling-container .ag-row" },
      { type: "waitFor", selector: ".MuiDrawer-paper" },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "29c_admin_settings_eol_custom_panel",
      de: "29c_admin_einstellungen_eol_eigene_panel",
      fr: "29c_admin_parametres_eol_personnalises_panneau",
      es: "29c_admin_config_eol_personalizados_panel",
      it: "29c_admin_impostazioni_eol_personalizzati_pannello",
      pt: "29c_admin_config_eol_personalizados_painel",
      zh: "29c_admin_settings_eol_custom_panel",
      ru: "29c_admin_nastroyki_eol_sobstvennye_panel",
    },
  },

  // ── Admin Settings: Web Portals ─────────────────────────────────────────
  {
    id: "30_admin_settings_web_portals",
    route: "/admin/settings?tab=web-portals",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 600 }],
    filenames: {
      en: "30_admin_settings_web_portals",
      de: "30_admin_einstellungen_webportale",
      fr: "30_admin_parametres_portails_web",
      es: "30_admin_config_portales_web",
      it: "30_admin_impostazioni_portali_web",
      pt: "30_admin_config_portais_web",
      zh: "30_admin_settings_web_portals",
      ru: "30_admin_nastroyki_veb_portaly",
    },
  },
  // The edit dialog of the demo's card-list portal (the Application Catalogue,
  // seeded first and so listed last), scrolled to its card filters.
  {
    id: "102_admin_web_portal_card_filters",
    route: "/admin/settings?tab=web-portals",
    waitFor: ".MuiPaper-root",
    actions: [
      { type: "waitFor", selector: "button:has(span.material-symbols-outlined:text-is('edit'))" },
      // Open the "Application Catalogue" demo portal (seed_demo_workspace.py;
      // a data name, the same in every locale) by its row: the seeded portals
      // share one created_at, so their list order — and "the last edit
      // button" — is arbitrary on a fresh database.
      {
        type: "click",
        selector:
          ".MuiCard-root:has-text(\"Application Catalogue\") button:has(span.material-symbols-outlined:text-is('edit'))",
      },
      { type: "waitFor", selector: ".MuiDialog-root span.material-symbols-outlined:text-is('filter_alt')" },
      {
        type: "scroll",
        target: ".MuiDialog-root span.material-symbols-outlined:text-is('filter_alt')",
        align: "start",
      },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "102_admin_web_portal_card_filters",
      de: "102_admin_webportal_kartenfilter",
      fr: "102_admin_portail_web_filtres_fiches",
      es: "102_admin_portal_web_filtros_tarjetas",
      it: "102_admin_portale_web_filtri_schede",
      pt: "102_admin_portal_web_filtros_cartoes",
      zh: "102_admin_web_portal_card_filters",
      ru: "102_admin_veb_portal_filtry_kartochek",
    },
  },

  // ── Admin Settings: ServiceNow ──────────────────────────────────────────
  {
    id: "31_admin_settings_servicenow",
    route: "/admin/settings?tab=servicenow",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 600 }],
    filenames: {
      en: "31_admin_settings_servicenow",
      de: "31_admin_einstellungen_servicenow",
      fr: "31_admin_parametres_servicenow",
      es: "31_admin_config_servicenow",
      it: "31_admin_impostazioni_servicenow",
      pt: "31_admin_config_servicenow",
      zh: "31_admin_settings_servicenow",
      ru: "31_admin_nastroyki_servicenow",
    },
  },

  // ── EOL Report ──────────────────────────────────────────────────────────
  {
    id: "32_report_eol",
    route: "/reports/eol",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 600 }],
    filenames: {
      en: "32_report_eol",
      de: "32_bericht_eol",
      fr: "32_rapport_eol",
      es: "32_informe_eol",
      it: "32_report_eol",
      pt: "32_relatorio_eol",
      zh: "32_report_eol",
      ru: "32_otchet_eol",
    },
  },

  // ── Data Quality Report ─────────────────────────────────────────────────
  {
    id: "33_report_data_quality",
    route: "/reports/data-quality",
    waitFor: ".MuiPaper-root, .echart-container",
    actions: [{ type: "wait", ms: 800 }],
    filenames: {
      en: "33_report_data_quality",
      de: "33_bericht_datenqualitaet",
      fr: "33_rapport_qualite_donnees",
      es: "33_informe_calidad_datos",
      it: "33_report_qualita_dati",
      pt: "33_relatorio_qualidade_dados",
      zh: "33_report_data_quality",
      ru: "33_otchet_kachestvo_dannykh",
    },
  },

  // ── Cost Report ─────────────────────────────────────────────────────────
  {
    id: "34_report_cost",
    route: "/reports/cost",
    waitFor: ".echart-container, [class*='Cost']",
    actions: [{ type: "wait", ms: 800 }],
    filenames: {
      en: "34_report_cost",
      de: "34_bericht_kosten",
      fr: "34_rapport_couts",
      es: "34_informe_costos",
      it: "34_report_costi",
      pt: "34_relatorio_custos",
      zh: "34_report_cost",
      ru: "34_otchet_stoimost",
    },
  },

  // ── Matrix Report ───────────────────────────────────────────────────────
  {
    id: "35_report_matrix",
    route: "/reports/matrix",
    waitFor: ".MuiPaper-root",
    // Longer than most: the filter bar and the gap tiles settle after the
    // metamodel and the matrix payload have both landed.
    actions: [{ type: "wait", ms: 1200 }],
    filenames: {
      en: "35_report_matrix",
      de: "35_bericht_matrix",
      fr: "35_rapport_matrice",
      es: "35_informe_matriz",
      it: "35_report_matrice",
      pt: "35_relatorio_matriz",
      zh: "35_report_matrix",
      ru: "35_otchet_matritsa",
    },
  },
  // ── Saved Reports ───────────────────────────────────────────────────────
  {
    id: "36_saved_reports",
    route: "/reports/saved",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 600 }],
    filenames: {
      en: "36_saved_reports",
      de: "36_gespeicherte_berichte",
      fr: "36_rapports_sauvegardes",
      es: "36_informes_guardados",
      it: "36_report_salvati",
      pt: "36_relatorios_salvos",
      zh: "36_saved_reports",
      ru: "36_sokhranennye_otchety",
    },
  },

  // ── Admin Surveys ───────────────────────────────────────────────────────
  {
    id: "37_admin_surveys",
    route: "/admin/surveys",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 600 }],
    filenames: {
      en: "37_admin_surveys",
      de: "37_admin_umfragen",
      fr: "37_admin_enquetes",
      es: "37_admin_encuestas",
      it: "37_admin_sondaggi",
      pt: "37_admin_pesquisas",
      zh: "37_admin_surveys",
      ru: "37_admin_oprosy",
    },
  },

  // ── Metamodel Graph ─────────────────────────────────────────────────────
  {
    id: "38_metamodel_graph",
    route: "/admin/metamodel",
    // Wait for the tablist itself: the page paints Papers before its async
    // load renders the Tabs, so a Paper wait can fire first and the tab
    // click then finds nothing — a silent WARNING and a duplicate shot.
    waitFor: "[role='tablist']",
    actions: [
      { type: "wait", ms: 1200 },
      { type: "click", selector: TAB_METAMODEL_GRAPH },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "38_metamodel_graph",
      de: "38_metamodell_graph",
      fr: "38_graphe_metamodele",
      es: "38_grafo_metamodelo",
      it: "38_grafo_metamodello",
      pt: "38_grafo_metamodelo",
      zh: "38_metamodel_graph",
      ru: "38_graf_metamodeli",
    },
  },

  // ── Roles Admin ─────────────────────────────────────────────────────────
  {
    id: "39_admin_roles",
    route: "/admin/users",
    // Wait for the tablist itself: the page paints Papers before its async
    // load renders the Tabs, so a Paper wait can fire first and the tab
    // click then finds nothing — a silent WARNING and a duplicate shot.
    waitFor: "[role='tablist']",
    actions: [
      { type: "wait", ms: 1200 },
      { type: "click", selector: TAB_ROLES },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "39_admin_roles",
      de: "39_admin_rollen",
      fr: "39_admin_roles",
      es: "39_admin_roles",
      it: "39_admin_ruoli",
      pt: "39_admin_papeis",
      zh: "39_admin_roles",
      ru: "39_admin_roli",
    },
  },

  // ── PPM (Project Portfolio Management) ──────────────────────────────────
  {
    id: "40_ppm_portfolio",
    route: "/ppm",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 800 }],
    filenames: {
      en: "40_ppm_portfolio",
      de: "40_ppm_portfolio",
      fr: "40_ppm_portefeuille",
      es: "40_ppm_portafolio",
      it: "40_ppm_portafoglio",
      pt: "40_ppm_portfolio",
      zh: "40_ppm_portfolio",
      ru: "40_ppm_portfel",
    },
  },
  {
    // The board with the Initiative hierarchy switched on. Grouped by
    // Platform, the demo's programs and their projects share a group, so the
    // tree nests; grouped by Organization they mostly sit in different ones.
    id: "101_ppm_portfolio_hierarchy",
    route: "/ppm?groupBy=Platform&hierarchy=1",
    waitFor: "[data-depth]",
    actions: [{ type: "wait", ms: 800 }],
    filenames: {
      en: "101_ppm_portfolio_hierarchy",
      de: "101_ppm_portfolio_hierarchie",
      fr: "101_ppm_portefeuille_hierarchie",
      es: "101_ppm_portafolio_jerarquia",
      it: "101_ppm_portafoglio_gerarchia",
      pt: "101_ppm_portfolio_hierarquia",
      zh: "101_ppm_portfolio_hierarchy",
      ru: "101_ppm_portfel_ierarkhiya",
    },
  },
  {
    id: "41_ppm_overview",
    route: "/ppm/{{cardId:sampleInitiative}}",
    // Wait for the tablist itself: the page paints Papers before its async
    // load renders the Tabs, so a Paper wait can fire first and the tab
    // click then finds nothing — a silent WARNING and a duplicate shot.
    waitFor: "[role='tablist']",
    actions: [
      { type: "wait", ms: 1200 },
      { type: "click", selector: TAB_PPM_OVERVIEW },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "41_ppm_overview",
      de: "41_ppm_uebersicht",
      fr: "41_ppm_vue_ensemble",
      es: "41_ppm_resumen",
      it: "41_ppm_panoramica",
      pt: "41_ppm_visao_geral",
      zh: "41_ppm_overview",
      ru: "41_ppm_obzor",
    },
  },
  {
    id: "42_ppm_status_reports",
    route: "/ppm/{{cardId:sampleInitiative}}",
    // Wait for the tablist itself: the page paints Papers before its async
    // load renders the Tabs, so a Paper wait can fire first and the tab
    // click then finds nothing — a silent WARNING and a duplicate shot.
    waitFor: "[role='tablist']",
    actions: [
      { type: "wait", ms: 1200 },
      { type: "click", selector: TAB_PPM_STATUS_REPORTS },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "42_ppm_status_reports",
      de: "42_ppm_statusberichte",
      fr: "42_ppm_rapports_statut",
      es: "42_ppm_informes_estado",
      it: "42_ppm_rapporti_stato",
      pt: "42_ppm_relatorios_estado",
      zh: "42_ppm_status_reports",
      ru: "42_ppm_otchety_statusa",
    },
  },
  {
    id: "43_ppm_budget_costs",
    route: "/ppm/{{cardId:sampleInitiative}}",
    // Wait for the tablist itself: the page paints Papers before its async
    // load renders the Tabs, so a Paper wait can fire first and the tab
    // click then finds nothing — a silent WARNING and a duplicate shot.
    waitFor: "[role='tablist']",
    actions: [
      { type: "wait", ms: 1200 },
      { type: "click", selector: TAB_PPM_BUDGET },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "43_ppm_budget_costs",
      de: "43_ppm_budget_kosten",
      fr: "43_ppm_budget_couts",
      es: "43_ppm_presupuesto_costes",
      it: "43_ppm_budget_costi",
      pt: "43_ppm_orcamento_custos",
      zh: "43_ppm_budget_costs",
      ru: "43_ppm_byudzhet_zatraty",
    },
  },
  {
    id: "44_ppm_risk_management",
    route: "/ppm/{{cardId:sampleInitiative}}",
    // Wait for the tablist itself: the page paints Papers before its async
    // load renders the Tabs, so a Paper wait can fire first and the tab
    // click then finds nothing — a silent WARNING and a duplicate shot.
    waitFor: "[role='tablist']",
    actions: [
      { type: "wait", ms: 1200 },
      { type: "click", selector: TAB_PPM_RISK },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "44_ppm_risk_management",
      de: "44_ppm_risikomanagement",
      fr: "44_ppm_gestion_risques",
      es: "44_ppm_gestion_riesgos",
      it: "44_ppm_gestione_rischi",
      pt: "44_ppm_gestao_riscos",
      zh: "44_ppm_risk_management",
      ru: "44_ppm_upravlenie_riskami",
    },
  },
  {
    id: "45_ppm_task_board",
    route: "/ppm/{{cardId:sampleInitiative}}",
    // Wait for the tablist itself: the page paints Papers before its async
    // load renders the Tabs, so a Paper wait can fire first and the tab
    // click then finds nothing — a silent WARNING and a duplicate shot.
    waitFor: "[role='tablist']",
    actions: [
      { type: "wait", ms: 1200 },
      { type: "click", selector: TAB_PPM_TASKS },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "45_ppm_task_board",
      de: "45_ppm_aufgaben_board",
      fr: "45_ppm_tableau_taches",
      es: "45_ppm_tablero_tareas",
      it: "45_ppm_board_attivita",
      pt: "45_ppm_quadro_tarefas",
      zh: "45_ppm_task_board",
      ru: "45_ppm_doska_zadach",
    },
  },
  {
    id: "46_ppm_gantt",
    route: "/ppm/{{cardId:sampleInitiative}}",
    // Wait for the tablist itself: the page paints Papers before its async
    // load renders the Tabs, so a Paper wait can fire first and the tab
    // click then finds nothing — a silent WARNING and a duplicate shot.
    waitFor: "[role='tablist']",
    actions: [
      { type: "wait", ms: 1200 },
      { type: "click", selector: TAB_PPM_GANTT },
      { type: "wait", ms: 800 },
    ],
    filenames: {
      en: "46_ppm_gantt",
      de: "46_ppm_gantt",
      fr: "46_ppm_gantt",
      es: "46_ppm_gantt",
      it: "46_ppm_gantt",
      pt: "46_ppm_gantt",
      zh: "46_ppm_gantt",
      ru: "46_ppm_gantt",
    },
  },
  {
    // The Initiative Report page. It shows a spinner until its data has
    // loaded and only then renders the sections, each a
    // `<section data-report-section>`, so the wait cannot fire on the spinner.
    // The spend charts load lazily: give them time to draw.
    id: "103_ppm_initiative_report",
    route: "/ppm/{{cardId:sampleInitiative}}/report",
    waitFor: "[data-report-section]",
    actions: [{ type: "wait", ms: 1500 }],
    filenames: {
      en: "103_ppm_initiative_report",
      de: "103_ppm_initiativbericht",
      fr: "103_ppm_rapport_initiative",
      es: "103_ppm_informe_iniciativa",
      it: "103_ppm_report_iniziativa",
      pt: "103_ppm_relatorio_iniciativa",
      zh: "103_ppm_initiative_report",
      ru: "103_ppm_otchet_initsiativy",
    },
  },

  // ── BPM Process Flow Editor ──────────────────────────────────────────────
  {
    id: "47_bpm_process_flow",
    route: "/bpm/processes/{{cardId:sampleProcess}}/flow",
    // Wait for actual BPMN lane/task elements to render (not just the container)
    waitFor: ".bjs-container .djs-group, .bjs-container .djs-layer, .bjs-container",
    actions: [
      { type: "wait", ms: 2000 },
      // Trigger Fit-to-Screen so the auto-fit zoom settles before capture —
      // see BpmnModeler.tsx (data-testid added for stable targeting).
      { type: "click", selector: "[data-testid='bpmn-fit-to-screen']" },
      { type: "wait", ms: 800 },
    ],
    filenames: {
      en: "47_bpm_process_flow",
      de: "47_bpm_prozessfluss",
      fr: "47_bpm_flux_processus",
      es: "47_bpm_flujo_proceso",
      it: "47_bpm_flusso_processo",
      pt: "47_bpm_fluxo_processo",
      zh: "47_bpm_process_flow",
      ru: "47_bpm_potok_protsessa",
    },
  },

  // ── BPMN modeler — Create element menu ───────────────────────────────────
  {
    id: "89_bpm_create_element_menu",
    route: "/bpm/processes/{{cardId:sampleProcess}}/flow",
    waitFor: ".djs-palette",
    actions: [
      { type: "wait", ms: 2000 },
      // The `…` palette entry from bpmn-js-create-append-anything. Its action
      // name is `create`, which is what the module's own positioning code
      // queries for — see BpmnModeler.tsx.
      { type: "click", selector: '.djs-palette [data-action="create"]' },
      { type: "wait", ms: 800 },
    ],
    filenames: {
      en: "89_bpm_create_element_menu",
      de: "89_bpm_menue_element_erstellen",
      fr: "89_bpm_menu_creer_element",
      es: "89_bpm_menu_crear_elemento",
      it: "89_bpm_menu_crea_elemento",
      pt: "89_bpm_menu_criar_elemento",
      zh: "89_bpm_create_element_menu",
      ru: "89_bpm_menyu_sozdat_element",
    },
  },

  // ── BPMN modeler — Properties panel on a message start event ─────────────
  {
    id: "90_bpm_properties_panel",
    route: "/bpm/processes/{{cardId:sampleProcess}}/flow",
    waitFor: '[data-testid="bpmn-properties-panel"]',
    actions: [
      { type: "wait", ms: 2000 },
      // A step in the middle of the canvas: the leftmost shapes of the demo
      // flow sit behind the palette, which swallows the click that selects
      // them. This one carries real documentation in the demo data, which is
      // the panel's headline capability — nothing else in the app can author
      // an element's documentation.
      { type: "click", selector: '[data-element-id="Task_CreditCheck"]' },
      { type: "wait", ms: 500 },
      // bpmn-js's own panel is English-only (localising it is a follow-up),
      // so the group header matches in every locale.
      {
        type: "click",
        selector: '.bio-properties-panel-group-header:has-text("Documentation")',
      },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "90_bpm_properties_panel",
      de: "90_bpm_eigenschaftenpanel",
      fr: "90_bpm_panneau_proprietes",
      es: "90_bpm_panel_propiedades",
      it: "90_bpm_pannello_proprieta",
      pt: "90_bpm_painel_propriedades",
      zh: "90_bpm_properties_panel",
      ru: "90_bpm_panel_svoystv",
    },
  },

  // ── BPMN modeler — Linked process group on a step ───────────────────────
  {
    id: "92_bpm_called_process",
    // A *draft*, not the published flow: the four card links are stored on the
    // draft, so the group only carries its five rows when one is open.
    route: "/bpm/processes/{{cardId:sampleProcess}}/flow?versionId={{draftId:sampleProcess}}",
    waitFor: '[data-testid="bpmn-properties-panel"]',
    actions: [
      { type: "wait", ms: 2500 },
      // The demo Order-to-Cash flow's credit check is a call activity whose
      // calledElement is the Credit Check process — the "Linked cards" group
      // shows the resolved name with Open / Choose / Clear on its Business
      // Process row, above the four card rows. The same group is on every
      // step; a call activity is the clearest example.
      { type: "click", selector: '[data-element-id="Task_CreditCheck"]' },
      { type: "wait", ms: 800 },
      // Expand the group — keyed on its id, since its label is localised.
      {
        type: "click",
        selector: '[data-group-id="group-turboea__calledProcess"] .bio-properties-panel-group-header',
      },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "92_bpm_called_process",
      de: "92_bpm_aufgerufener_prozess",
      fr: "92_bpm_processus_appele",
      es: "92_bpm_proceso_invocado",
      it: "92_bpm_processo_richiamato",
      pt: "92_bpm_processo_invocado",
      zh: "92_bpm_called_process",
      ru: "92_bpm_vyzyvaemyy_protsess",
    },
  },

  // ── BPMN starter templates, incl. the two-pool Collaboration template ────
  {
    id: "91_bpm_collaboration_template",
    route: "/cards/{{cardId:sampleProcess}}?tab=1&subtab=1",
    waitFor: ".MuiPaper-root",
    actions: [
      { type: "wait", ms: 1500 },
      {
        type: "click",
        selector: buttonSelector(...i18nLabels("bpm:flowTab.newDraftFromTemplate")),
      },
      { type: "wait", ms: 800 },
    ],
    filenames: {
      en: "91_bpm_collaboration_template",
      de: "91_bpm_kollaborationsvorlage",
      fr: "91_bpm_modele_collaboration",
      es: "91_bpm_plantilla_colaboracion",
      it: "91_bpm_template_collaborazione",
      pt: "91_bpm_template_colaboracao",
      zh: "91_bpm_collaboration_template",
      ru: "91_bpm_shablon_kollaboratsiya",
    },
  },

  // ── Reference Catalogues — Process Catalogue ────────────────────────────
  {
    id: "48_process_catalogue",
    route: "/process-catalogue",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 1200 }],
    filenames: {
      en: "48_process_catalogue",
      de: "48_prozesskatalog",
      fr: "48_catalogue_processus",
      es: "48_catalogo_procesos",
      it: "48_catalogo_processi",
      pt: "48_catalogo_processos",
      zh: "48_process_catalogue",
      ru: "48_katalog_protsessov",
    },
  },

  // ── Reference Catalogues — Value Stream Catalogue ────────────────────────
  {
    id: "49_value_stream_catalogue",
    route: "/value-stream-catalogue",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 1200 }],
    filenames: {
      en: "49_value_stream_catalogue",
      de: "49_wertstrom_katalog",
      fr: "49_catalogue_chaines_valeur",
      es: "49_catalogo_cadenas_valor",
      it: "49_catalogo_flussi_valore",
      pt: "49_catalogo_cadeias_valor",
      zh: "49_value_stream_catalogue",
      ru: "49_katalog_potokov_tsennosti",
    },
  },

  // ── Reference Catalogues — Principles Catalogue ──────────────────────────
  {
    id: "50_principles_catalogue",
    route: "/principles-catalogue",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 1200 }],
    filenames: {
      en: "50_principles_catalogue",
      de: "50_prinzipienkatalog",
      fr: "50_catalogue_principes",
      es: "50_catalogo_principios",
      it: "50_catalogo_principi",
      pt: "50_catalogo_principios",
      zh: "50_principles_catalogue",
      ru: "50_katalog_printsipov",
    },
  },

  // ── Reference Catalogues — Capability Catalogue ──────────────────────────
  {
    id: "51_capability_catalogue",
    route: "/capability-catalogue",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 1200 }],
    filenames: {
      en: "51_capability_catalogue",
      de: "51_capability_katalog",
      fr: "51_catalogue_capacites",
      es: "51_catalogo_capacidades",
      it: "51_catalogo_capacita",
      pt: "51_catalogo_capacidades",
      zh: "51_capability_catalogue",
      ru: "51_katalog_vozmozhnostey",
    },
  },

  // ── GRC — Governance tab ─────────────────────────────────────────────────
  {
    id: "52_grc_governance",
    route: "/grc?tab=governance",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 800 }],
    filenames: {
      en: "52_grc_governance",
      de: "52_grc_governance",
      fr: "52_grc_gouvernance",
      es: "52_grc_gobernanza",
      it: "52_grc_governance",
      pt: "52_grc_governanca",
      zh: "52_grc_governance",
      ru: "52_grc_upravlenie",
    },
  },

  // ── GRC — Governance → Decisions sub-tab (master ADR registry) ──────────
  {
    id: "52a_grc_decisions",
    route: "/grc?tab=governance&sub=decisions",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 800 }],
    filenames: {
      en: "52a_grc_decisions",
      de: "52a_grc_entscheidungen",
      fr: "52a_grc_decisions",
      es: "52a_grc_decisiones",
      it: "52a_grc_decisioni",
      pt: "52a_grc_decisoes",
      zh: "52a_grc_decisions",
      ru: "52a_grc_resheniya",
    },
  },

  // ── GRC — Risk Register tab ──────────────────────────────────────────────
  {
    id: "53_grc_risk_register",
    route: "/grc?tab=risk",
    waitFor: ".MuiPaper-root",
    // Scroll past the KPI tiles + matrix so the actual register table is
    // the centerpiece of the screenshot — the user-facing "Risk Register"
    // is the list of risks, not just the header summary.
    actions: [
      { type: "wait", ms: 1000 },
      { type: "scroll", target: "", pixels: 420 },
      { type: "wait", ms: 400 },
    ],
    filenames: {
      en: "53_grc_risk_register",
      de: "53_grc_risikoregister",
      fr: "53_grc_registre_risques",
      es: "53_grc_registro_riesgos",
      it: "53_grc_registro_rischi",
      pt: "53_grc_registo_riscos",
      zh: "53_grc_risk_register",
      ru: "53_grc_reestr_riskov",
    },
  },

  // ── GRC — Compliance register ───────────────────────────────────────────
  // The Compliance tab is AI-gated, but the demo seed already ships six
  // pre-existing findings + an AI provider configured at boot, so the
  // register itself renders. We click the inner "Compliance" sub-tab to
  // skip the KPI/overview pane and land on the actual register grid.
  //
  // `[role="tab"]` matches every Tab on the page; the inner Compliance tab
  // sits at index 4 (3 GRC outer tabs + Overview + Compliance — the
  // dedicated CVEs sub-tab was removed with the TurboLens CVE scanner).
  {
    id: "54_grc_compliance",
    route: "/grc?tab=compliance",
    waitFor: "[role='tab']",
    actions: [
      { type: "wait", ms: 1000 },
      { type: "click", selector: "[role='tab']", nth: 4 },
      { type: "wait", ms: 1500 },
    ],
    filenames: {
      en: "54_grc_compliance",
      de: "54_grc_compliance",
      fr: "54_grc_conformite",
      es: "54_grc_cumplimiento",
      it: "54_grc_conformita",
      pt: "54_grc_conformidade",
      zh: "54_grc_compliance",
      ru: "54_grc_sootvetstvie",
    },
  },

  // ── Initiative card — SoAW tab ───────────────────────────────────────────
  {
    id: "55_initiative_soaw_tab",
    route: "/cards/{{cardId:sampleInitiative}}",
    waitFor: "[data-testid='card-detail'], [class*='CardDetail'], h5, h4",
    actions: [
      { type: "wait", ms: 400 },
      { type: "click", selector: TAB_SOAW },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "55_initiative_soaw_tab",
      de: "55_initiative_soaw_tab",
      fr: "55_initiative_soaw_tab",
      es: "55_iniciativa_soaw_tab",
      it: "55_iniziativa_soaw_tab",
      pt: "55_iniciativa_soaw_tab",
      zh: "55_initiative_soaw_tab",
      ru: "55_initsiativa_soaw_tab",
    },
  },

  // ── Card detail — Compliance tab ─────────────────────────────────────────
  {
    id: "56_card_compliance_tab",
    route: "/cards/{{cardId:sampleApp}}",
    waitFor: "[data-testid='card-detail'], [class*='CardDetail'], h5, h4",
    actions: [
      { type: "wait", ms: 400 },
      { type: "click", selector: TAB_COMPLIANCE },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "56_card_compliance_tab",
      de: "56_karte_compliance_tab",
      fr: "56_fiche_conformite_tab",
      es: "56_ficha_cumplimiento_tab",
      it: "56_scheda_conformita_tab",
      pt: "56_ficha_conformidade_tab",
      zh: "56_card_compliance_tab",
      ru: "56_kartochka_sootvetstvie_tab",
    },
  },
  {
    // Flexible Portfolio — companion to entry 10 (Application Portfolio).
    // Showcases the card-type picker: Data Object portfolio grouped by
    // Application, coloured by Data Sensitivity.
    id: "57_report_flexible_portfolio",
    route: "/reports/flexible-portfolio",
    waitFor: "[role='combobox']",
    actions: [
      { type: "wait", ms: 800 },
      // 1. Card type → DataObject (1st combobox; only present on the
      //    Flexible Portfolio, not the Application Portfolio).
      { type: "click", selector: "[role='combobox']", nth: 0 },
      { type: "wait", ms: 300 },
      { type: "click", selector: "li[data-value='DataObject']" },
      { type: "wait", ms: 1200 },
      // 2. Group by → rel:Application (now the 2nd combobox).
      { type: "click", selector: "[role='combobox']", nth: 1 },
      { type: "wait", ms: 300 },
      { type: "click", selector: "li[data-value='rel:Application']" },
      { type: "wait", ms: 300 },
      // 3. Color by → dataSensitivity (3rd combobox).
      { type: "click", selector: "[role='combobox']", nth: 2 },
      { type: "wait", ms: 300 },
      { type: "click", selector: "li[data-value='dataSensitivity']" },
      { type: "wait", ms: 1800 },
    ],
    filenames: {
      en: "57_report_flexible_portfolio",
      de: "57_bericht_flexibles_portfolio",
      fr: "57_rapport_portefeuille_flexible",
      es: "57_informe_portafolio_flexible",
      it: "57_report_portfolio_flessibile",
      pt: "57_relatorio_portfolio_flexivel",
      zh: "57_report_flexible_portfolio",
      ru: "57_otchet_gibkoe_portfolio",
    },
  },

  // ── Admin Settings: Migration → Workspace Transfer ──────────────────────
  {
    id: "58_workspace_transfer",
    route: "/admin/settings?tab=migration",
    waitFor: "[role='tablist']",
    actions: [
      { type: "wait", ms: 500 },
      // Switch from the default "Platform migration" sub-tab to "Workspace transfer".
      {
        type: "click",
        selector: tabSelector(
          ...i18nLabels("admin:settings.tabs.workspaceTransfer")
        ),
      },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "58_workspace_transfer",
      de: "58_workspace_transfer",
      fr: "58_transfert_espace_travail",
      es: "58_transferencia_espacio_trabajo",
      it: "58_trasferimento_workspace",
      pt: "58_transferencia_workspace",
      zh: "58_workspace_transfer",
      ru: "58_perenos_rabochey_oblasti",
    },
  },

  // ── Card Detail: relations rolled up from sub-items ─────────────────────
  // Both shots use locale-independent selectors: the Relations accordion is
  // found by its Material Symbols ligature ("hub" is the icon's text content),
  // and the roll-up chip by its `info` colour class — the only info-coloured
  // chip in the section. Label text would need all 8 locales.
  {
    id: "59_card_subitem_chip",
    route: "/cards/{{cardId:sampleParentCapability}}",
    waitFor: "[data-testid='card-detail'], [class*='CardDetail'], h5, h4",
    actions: [
      { type: "wait", ms: 600 },
      {
        type: "click",
        selector:
          ".MuiAccordionSummary-root:has(span.material-symbols-outlined:text-is('hub'))",
      },
      { type: "wait", ms: 800 },
      {
        type: "scroll",
        target: ".MuiAccordionSummary-root:has(span.material-symbols-outlined:text-is('hub'))",
      },
      { type: "wait", ms: 400 },
    ],
    filenames: {
      en: "59_card_subitem_chip",
      de: "59_karte_unterelemente_chip",
      fr: "59_fiche_sous_elements_puce",
      es: "59_ficha_subelementos_etiqueta",
      it: "59_scheda_sottoelementi_chip",
      pt: "59_ficha_subelementos_chip",
      zh: "59_card_subitem_chip",
      ru: "59_kartochka_podelementy_chip",
    },
  },
  {
    id: "60_card_subitem_relations",
    route: "/cards/{{cardId:sampleParentCapability}}",
    waitFor: "[data-testid='card-detail'], [class*='CardDetail'], h5, h4",
    actions: [
      { type: "wait", ms: 600 },
      {
        type: "click",
        selector:
          ".MuiAccordionSummary-root:has(span.material-symbols-outlined:text-is('hub'))",
      },
      { type: "wait", ms: 800 },
      // Info-coloured chips are the roll-ups, one per relation group, in group
      // order: Objective, Initiative, Application, … — index 2 is the
      // Applications roll-up, the richest one on this demo card.
      { type: "click", selector: ".MuiChip-outlinedInfo", nth: 2 },
      { type: "wait", ms: 900 },
    ],
    filenames: {
      en: "60_card_subitem_relations",
      de: "60_karte_unterelemente_beziehungen",
      fr: "60_fiche_sous_elements_relations",
      es: "60_ficha_subelementos_relaciones",
      it: "60_scheda_sottoelementi_relazioni",
      pt: "60_ficha_subelementos_relacoes",
      zh: "60_card_subitem_relations",
      ru: "60_kartochka_podelementy_svyazi",
    },
  },

  // ── Admin Settings: Resources (repository-wide file & link management) ──
  // Wait for the AG Grid root rather than a Paper: the grid mounts after the
  // /resources + /resources/stats round-trips, and the stat tiles above it
  // are Papers that would satisfy a `.MuiPaper-root` wait too early.
  {
    id: "61_admin_settings_resources",
    route: "/admin/settings?tab=resources",
    waitFor: ".ag-root",
    actions: [{ type: "wait", ms: 900 }],
    filenames: {
      en: "61_admin_settings_resources",
      de: "61_admin_einstellungen_ressourcen",
      fr: "61_admin_parametres_ressources",
      es: "61_admin_config_recursos",
      it: "61_admin_impostazioni_risorse",
      pt: "61_admin_config_recursos",
      zh: "61_admin_settings_resources",
      ru: "61_admin_nastroyki_resursy",
    },
  },

  // ── Audit log → Security & admin sub-tab (sign-ins, failures, lockouts) ──
  {
    id: "62_admin_audit_log_security",
    route: "/admin/settings?tab=audit-log&view=security",
    waitFor: ".ag-root",
    actions: [{ type: "wait", ms: 900 }],
    filenames: {
      en: "62_admin_audit_log_security",
      de: "62_admin_audit_log_sicherheit",
      fr: "62_admin_journal_audit_securite",
      es: "62_admin_registro_auditoria_seguridad",
      it: "62_admin_registro_audit_sicurezza",
      pt: "62_admin_registro_auditoria_seguranca",
      zh: "62_admin_audit_log_security",
      ru: "62_admin_zhurnal_audita_bezopasnost",
    },
  },

  // ── Inventory cell context menu (Show matching / Filter out) ────────────
  {
    id: "62_inventory_cell_menu",
    route: "/inventory?type=Application",
    waitFor: ".ag-root",
    actions: [
      { type: "wait", ms: 900 },
      // Right-click a Name cell on the second row — opens the cell context
      // menu (Show matching / Filter out / Copy value).
      {
        type: "rightClick",
        selector: ".ag-row[row-index='1'] .ag-cell[col-id='core_name']",
      },
      { type: "wait", ms: 500 },
    ],
    filenames: {
      en: "62_inventory_cell_menu",
      de: "62_inventar_kontextmenue",
      fr: "62_inventaire_menu_contextuel",
      es: "62_inventario_menu_contextual",
      it: "62_inventario_menu_contestuale",
      pt: "62_inventario_menu_contextual",
      zh: "62_inventory_cell_menu",
      ru: "62_inventarizatsiya_kontekstnoe_menyu",
    },
  },

  // ── TurboLens: Dashboard ────────────────────────────────────────────────
  // /turbolens honours ?tab=, so no locale-dependent click is needed. The
  // overview KPIs are computed from card data — no AI run required.
  // The data quality breakdown panel (#1334): a click on the header's
  // score pill docks it, found by its test id so no label text is needed.
  {
    id: "63_card_data_quality_breakdown",
    route: "/cards/{{cardId:sampleApp}}",
    waitFor: "[data-testid='data-quality-pill']",
    actions: [
      { type: "wait", ms: 600 },
      { type: "click", selector: "[data-testid='data-quality-pill']" },
      { type: "wait", ms: 900 },
    ],
    filenames: {
      en: "63_card_data_quality_breakdown",
      de: "63_karte_datenqualitaet_aufschluesselung",
      fr: "63_fiche_qualite_donnees_detail",
      es: "63_ficha_calidad_datos_desglose",
      it: "63_scheda_qualita_dati_dettaglio",
      pt: "63_ficha_qualidade_dados_detalhamento",
      zh: "63_card_data_quality_breakdown",
      ru: "63_kartochka_kachestvo_dannyh_detalizatsiya",
    },
  },
  {
    id: "75_turbolens_dashboard",
    route: "/turbolens?tab=dashboard",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 1200 }],
    filenames: {
      en: "75_turbolens_dashboard",
      de: "75_turbolens_uebersicht",
      fr: "75_turbolens_tableau_de_bord",
      es: "75_turbolens_panel",
      it: "75_turbolens_dashboard",
      pt: "75_turbolens_painel",
      zh: "75_turbolens_dashboard",
      ru: "75_turbolens_panel_upravleniya",
    },
  },

  // ── TurboLens: Architecture AI (phase 0) ────────────────────────────────
  // Phase 0 is a plain form (requirement + objective picker), rendered before
  // any AI call, so this is deterministic without a provider.
  {
    id: "76_turbolens_architect",
    route: "/turbolens?tab=architect",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 1500 }],
    filenames: {
      en: "76_turbolens_architect",
      de: "76_turbolens_architekt",
      fr: "76_turbolens_architecte",
      es: "76_turbolens_arquitecto",
      it: "76_turbolens_architetto",
      pt: "76_turbolens_arquiteto",
      zh: "76_turbolens_architect",
      ru: "76_turbolens_arkhitektor",
    },
  },

  // ── TurboLens: Analysis history ─────────────────────────────────────────
  // seed_demo_security seeds a completed analysis run, so the table is not empty.
  {
    id: "77_turbolens_history",
    route: "/turbolens?tab=history",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 1200 }],
    filenames: {
      en: "77_turbolens_history",
      de: "77_turbolens_historie",
      fr: "77_turbolens_historique",
      es: "77_turbolens_historial",
      it: "77_turbolens_cronologia",
      pt: "77_turbolens_historico",
      zh: "77_turbolens_history",
      ru: "77_turbolens_istoriya",
    },
  },

  // ── GRC: Risk matrix ────────────────────────────────────────────────────
  // Complements 53_grc_risk_register, which deliberately scrolls 420px PAST
  // the KPI tiles and the matrix to reach the grid. This captures the top.
  {
    id: "78_risk_matrix",
    route: "/grc?tab=risk",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 1200 }],
    filenames: {
      en: "78_risk_matrix",
      de: "78_risikomatrix",
      fr: "78_matrice_risques",
      es: "78_matriz_riesgos",
      it: "78_matrice_rischi",
      pt: "78_matriz_riscos",
      zh: "78_risk_matrix",
      ru: "78_matritsa_riskov",
    },
  },

  // ── Notification preferences dialog ─────────────────────────────────────
  // Opened from the user menu. The avatar button is matched by its Material
  // Symbols ligature, which is locale-independent (same trick as 19_user_menu).
  {
    id: "81_notification_preferences",
    route: "/",
    waitFor: ".echart-container, .MuiPaper-root",
    actions: [
      { type: "wait", ms: 600 },
      {
        type: "click",
        selector:
          ".MuiToolbar-root button:has(span.material-symbols-outlined:text-is('account_circle'))",
      },
      { type: "wait", ms: 500 },
      {
        type: "click",
        selector: menuItemSelector(
          ...i18nLabels("nav:userMenu.notificationSettings")
        ),
      },
      { type: "wait", ms: 900 },
    ],
    filenames: {
      en: "81_notification_preferences",
      de: "81_benachrichtigungseinstellungen",
      fr: "81_preferences_notifications",
      es: "81_preferencias_notificaciones",
      it: "81_preferenze_notifiche",
      pt: "81_preferencias_notificacoes",
      zh: "81_notification_preferences",
      ru: "81_nastroyki_uvedomleniy",
    },
  },

  // ── Admin: Calculation editor ───────────────────────────────────────────
  // Deliberately the editor dialog, not the list: nothing seeds Calculation
  // rows, so the list renders its empty state. The dialog is what the
  // 300-line admin/calculations.md actually explains.
  {
    id: "83_admin_calculation_editor",
    route: "/admin/metamodel",
    // Wait for the tablist, not a Paper: the metamodel page paints Papers
    // before its async type load renders the Tabs, so a Paper wait fires too
    // early and the tab click finds nothing (a silent WARNING).
    waitFor: "[role='tablist']",
    actions: [
      { type: "wait", ms: 1200 },
      { type: "click", selector: TAB_MM_CALCULATIONS },
      { type: "wait", ms: 700 },
      {
        type: "click",
        selector: buttonSelector(...i18nLabels("admin:calculations.newCalculation")),
      },
      { type: "wait", ms: 900 },
    ],
    filenames: {
      en: "83_admin_calculation_editor",
      de: "83_admin_berechnung_editor",
      fr: "83_admin_editeur_calcul",
      es: "83_admin_editor_calculo",
      it: "83_admin_editor_calcolo",
      pt: "83_admin_editor_calculo",
      zh: "83_admin_calculation_editor",
      ru: "83_admin_redaktor_vychisleniy",
    },
  },

  // ── Admin: Tags ─────────────────────────────────────────────────────────
  {
    id: "84_admin_tags",
    route: "/admin/metamodel",
    waitFor: "[role='tablist']",
    actions: [
      { type: "wait", ms: 1200 },
      { type: "click", selector: TAB_MM_TAGS },
      { type: "wait", ms: 900 },
    ],
    filenames: {
      en: "84_admin_tags",
      de: "84_admin_tags",
      fr: "84_admin_etiquettes",
      es: "84_admin_etiquetas",
      it: "84_admin_tag",
      pt: "84_admin_etiquetas",
      zh: "84_admin_tags",
      ru: "84_admin_tegi",
    },
  },

  // ── Admin: per-card-type permissions ───────────────────────────────────
  {
    id: "85_admin_card_type_permissions",
    route: "/admin/metamodel",
    // Same reasoning as 83: wait for the tablist, not a Paper — the type cards
    // render only after the async metamodel load.
    waitFor: "[role='tablist']",
    actions: [
      { type: "wait", ms: 1200 },
      // Open the first card type's drawer. Clicking by position rather than by
      // name keeps the entry locale-independent.
      { type: "click", selector: ".MuiCard-root", nth: 0 },
      { type: "wait", ms: 700 },
      { type: "click", selector: TAB_TYPE_PERMISSIONS },
      { type: "wait", ms: 700 },
    ],
    filenames: {
      en: "85_admin_card_type_permissions",
      de: "85_admin_kartentyp_berechtigungen",
      fr: "85_admin_autorisations_type_fiche",
      es: "85_admin_permisos_tipo_ficha",
      it: "85_admin_autorizzazioni_tipo_scheda",
      pt: "85_admin_permissoes_tipo_card",
      zh: "85_admin_card_type_permissions",
      ru: "85_admin_razresheniya_tipa_kartochki",
    },
  },

  // ── Admin: Extensions (Store + Installed) ──────────────────────────────
  {
    id: "93_admin_extensions_store",
    // Store is the default tab once localStorage is cleared (capturePage does
    // that), so no click is needed. The catalogue is fetched server-side from
    // the public store; an air-gapped instance shows the offline hint instead.
    route: "/admin/extensions",
    waitFor: ".MuiCardActionArea-root, .MuiAlert-root",
    actions: [
      { type: "wait", ms: 2500 },
      // Scroll past the page intro so the tabs, category chips and the first
      // sections of tiles are in frame (anchored on the tab bar, since the
      // intro's height varies with the language).
      { type: "scroll", target: "[role='tablist']", align: "start" },
      { type: "wait", ms: 400 },
    ],
    filenames: {
      en: "93_admin_extensions_store",
      de: "93_admin_erweiterungen_store",
      fr: "93_admin_extensions_boutique",
      es: "93_admin_extensiones_tienda",
      it: "93_admin_estensioni_store",
      pt: "93_admin_extensoes_loja",
      zh: "93_admin_extensions_store",
      ru: "93_admin_rasshireniya_magazin",
    },
  },
  {
    id: "93a_admin_extensions_installed",
    // The instance-ID chip sits in the page header, above both tabs.
    route: "/admin/extensions?tab=installed",
    waitFor: "[role='tablist']",
    actions: [{ type: "wait", ms: 1500 }],
    filenames: {
      en: "93a_admin_extensions_installed",
      de: "93a_admin_erweiterungen_installiert",
      fr: "93a_admin_extensions_installees",
      es: "93a_admin_extensiones_instaladas",
      it: "93a_admin_estensioni_installate",
      pt: "93a_admin_extensoes_instaladas",
      zh: "93a_admin_extensions_installed",
      ru: "93a_admin_rasshireniya_ustanovlennye",
    },
  },

  // ── Admin: platform migration (LeanIX importer) ─────────────────────────
  {
    id: "94_admin_migration_leanix",
    route: "/admin/settings?tab=migration",
    waitFor: "[role='tablist']",
    actions: [
      // The New-migration button stays disabled until GET /migration/sources
      // has answered.
      { type: "wait", ms: 1500 },
      { type: "click", selector: buttonSelector(...i18nLabels("admin:migration.newButton")) },
      { type: "wait", ms: 800 },
    ],
    filenames: {
      en: "94_admin_migration_leanix",
      de: "94_admin_migration_leanix",
      fr: "94_admin_migration_leanix",
      es: "94_admin_migracion_leanix",
      it: "94_admin_migrazione_leanix",
      pt: "94_admin_migracao_leanix",
      zh: "94_admin_migration_leanix",
      ru: "94_admin_migratsiya_leanix",
    },
  },

  // ── Admin Settings: modules, email, MCP ─────────────────────────────────
  {
    id: "95_admin_settings_modules",
    route: "/admin/settings",
    waitFor: ".MuiPaper-root",
    actions: [
      { type: "wait", ms: 800 },
      // Centre the PPM toggle so BPM sits above it and GRC below.
      {
        type: "scroll",
        target: i18nLabels("admin:settings.ppm.title")
          .map((l) => `h6:has-text("${hasTextArg(l)}")`)
          .join(", "),
      },
      { type: "wait", ms: 400 },
    ],
    filenames: {
      en: "95_admin_settings_modules",
      de: "95_admin_einstellungen_module",
      fr: "95_admin_parametres_modules",
      es: "95_admin_config_modulos",
      it: "95_admin_impostazioni_moduli",
      pt: "95_admin_config_modulos",
      zh: "95_admin_settings_modules",
      ru: "95_admin_nastroyki_moduli",
    },
  },
  // The Gamified data quality toggle (#1334 follow-up), centred like the
  // modules shot; the capture run turns the setting on first so the chip reads On.
  {
    id: "95c_admin_settings_gamification",
    route: "/admin/settings",
    waitFor: ".MuiPaper-root",
    actions: [
      { type: "wait", ms: 800 },
      {
        type: "scroll",
        target: i18nLabels("admin:settings.gamification.title")
          .map((l) => `h6:has-text("${hasTextArg(l)}")`)
          .join(", "),
      },
      { type: "wait", ms: 400 },
    ],
    filenames: {
      en: "95c_admin_settings_gamification",
      de: "95c_admin_einstellungen_gamification",
      fr: "95c_admin_parametres_gamification",
      es: "95c_admin_config_gamificacion",
      it: "95c_admin_impostazioni_gamification",
      pt: "95c_admin_config_gamificacao",
      zh: "95c_admin_settings_gamification",
      ru: "95c_admin_nastroyki_gamifikatsiya",
    },
  },
  {
    id: "95a_admin_settings_email",
    route: "/admin/settings",
    waitFor: ".MuiPaper-root",
    actions: [
      { type: "wait", ms: 800 },
      {
        type: "scroll",
        target: i18nLabels("admin:settings.email.title")
          .map((l) => `h6:has-text("${hasTextArg(l)}")`)
          .join(", "),
      },
      { type: "wait", ms: 300 },
      // Open the sending-method select (SMTP / SMTP OAuth / Microsoft Graph).
      {
        type: "click",
        selector: i18nLabels("admin:settings.email.method.smtpBasic")
          .map((l) => `[role='combobox']:has-text("${hasTextArg(l)}")`)
          .join(", "),
      },
      { type: "wait", ms: 500 },
    ],
    filenames: {
      en: "95a_admin_settings_email",
      de: "95a_admin_einstellungen_email",
      fr: "95a_admin_parametres_email",
      es: "95a_admin_config_correo",
      it: "95a_admin_impostazioni_email",
      pt: "95a_admin_config_email",
      zh: "95a_admin_settings_email",
      ru: "95a_admin_nastroyki_pochta",
    },
  },
  {
    id: "95b_admin_settings_mcp",
    // The MCP block is the last section of the AI tab. Without SSO configured
    // (the demo has none) it shows the SSO prerequisite and a disabled switch —
    // which is the state the MCP guide's step 4 describes.
    route: "/admin/settings?tab=ai",
    waitFor: i18nLabels("admin:settings.mcp.title")
      .map((l) => `h6:has-text("${hasTextArg(l)}")`)
      .join(", "),
    actions: [
      { type: "scroll", target: "bottom" },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "95b_admin_settings_mcp",
      de: "95b_admin_einstellungen_mcp",
      fr: "95b_admin_parametres_mcp",
      es: "95b_admin_config_mcp",
      it: "95b_admin_impostazioni_mcp",
      pt: "95b_admin_config_mcp",
      zh: "95b_admin_settings_mcp",
      ru: "95b_admin_nastroyki_mcp",
    },
  },

  // ── Saving a report ─────────────────────────────────────────────────────
  {
    id: "96_save_report_dialog",
    route: "/reports/portfolio",
    waitFor: "[role='combobox']",
    // Same configuration as 10_report_portfolio, then the Save-report icon
    // button (an IconButton whose Tooltip title becomes its aria-label).
    actions: [
      { type: "wait", ms: 800 },
      { type: "click", selector: "[role='combobox']", nth: 0 },
      { type: "wait", ms: 300 },
      { type: "click", selector: "li[data-value='rel:Organization']" },
      { type: "wait", ms: 300 },
      { type: "click", selector: "[role='combobox']", nth: 1 },
      { type: "wait", ms: 300 },
      { type: "click", selector: "li[data-value='timeModel']" },
      { type: "wait", ms: 1200 },
      { type: "click", selector: ariaSelector("button", ...i18nLabels("reports:shell.saveReport")) },
      // The dialog renders a thumbnail of the report before it settles.
      { type: "wait", ms: 1500 },
    ],
    filenames: {
      en: "96_save_report_dialog",
      de: "96_bericht_speichern_dialog",
      fr: "96_dialogue_enregistrer_rapport",
      es: "96_dialogo_guardar_informe",
      it: "96_dialogo_salva_report",
      pt: "96_dialogo_salvar_relatorio",
      zh: "96_save_report_dialog",
      ru: "96_dialog_sokhraneniya_otcheta",
    },
  },

  // ── Risk detail: mitigation tasks ───────────────────────────────────────
  {
    id: "97_risk_mitigation_tasks",
    route: "/grc/risks/{{riskId:nis2Playbook}}",
    waitFor: i18nLabels("grc:risks.tasks.section.title")
      .map((l) => `h6:has-text("${hasTextArg(l)}")`)
      .join(", "),
    actions: [
      { type: "wait", ms: 1000 },
      // Expand the recurring task's occurrence history (tasks are listed with
      // the open recurring one first).
      {
        type: "click",
        selector: ariaSelector("button", ...i18nLabels("grc:risks.tasks.actions.showHistory")),
        nth: 0,
      },
      { type: "wait", ms: 600 },
      // Move the pointer off the button so its tooltip is not in the shot.
      { type: "hover", selector: "h6" },
      {
        type: "scroll",
        target: i18nLabels("grc:risks.tasks.section.title")
          .map((l) => `h6:has-text("${hasTextArg(l)}")`)
          .join(", "),
        align: "start",
      },
      { type: "wait", ms: 400 },
    ],
    filenames: {
      en: "97_risk_mitigation_tasks",
      de: "97_risiko_massnahmen",
      fr: "97_risque_taches_attenuation",
      es: "97_riesgo_tareas_mitigacion",
      it: "97_rischio_attivita_mitigazione",
      pt: "97_risco_tarefas_mitigacao",
      zh: "97_risk_mitigation_tasks",
      ru: "97_risk_zadachi_snizheniya",
    },
  },

  // ── Inventory: mass edit, grouping, import ──────────────────────────────
  {
    id: "98_inventory_mass_edit",
    route: "/inventory?type=Application",
    waitFor: ".ag-root",
    actions: [
      { type: "wait", ms: 1200 },
      { type: "click", selector: ".ag-row[row-index='0'] .ag-selection-checkbox input" },
      { type: "click", selector: ".ag-row[row-index='1'] .ag-selection-checkbox input" },
      { type: "click", selector: ".ag-row[row-index='2'] .ag-selection-checkbox input" },
      { type: "wait", ms: 400 },
      { type: "click", selector: buttonSelector(...i18nLabels("inventory:massEdit.title")) },
      { type: "wait", ms: 600 },
      // Pick TIME model as the field, then open its value list — the dialog
      // stays readable behind the short menu (the field list is taller than
      // the viewport and would hide it).
      { type: "click", selector: ".MuiDialog-root [role='combobox']" },
      { type: "wait", ms: 400 },
      { type: "click", selector: "li[data-value='attr_timeModel']" },
      { type: "wait", ms: 500 },
      { type: "click", selector: ".MuiDialog-root [role='combobox']", nth: 1 },
      { type: "wait", ms: 500 },
    ],
    filenames: {
      en: "98_inventory_mass_edit",
      de: "98_inventar_massenbearbeitung",
      fr: "98_inventaire_modification_masse",
      es: "98_inventario_edicion_masiva",
      it: "98_inventario_modifica_massiva",
      pt: "98_inventario_edicao_massa",
      zh: "98_inventory_mass_edit",
      ru: "98_inventarizatsiya_massovoe_redaktirovanie",
    },
  },
  {
    id: "98a_inventory_group_by",
    // Grouping comes from the URL; expand_group opens one group and leaves the
    // others collapsed with their counts. Migrate is small enough (4 demo
    // apps) that every group header stays in frame.
    route: "/inventory?type=Application&group_by=attr_timeModel&expand_group=migrate",
    waitFor: ".ag-root",
    actions: [{ type: "wait", ms: 1500 }],
    filenames: {
      en: "98a_inventory_group_by",
      de: "98a_inventar_gruppierung",
      fr: "98a_inventaire_regroupement",
      es: "98a_inventario_agrupacion",
      it: "98a_inventario_raggruppamento",
      pt: "98a_inventario_agrupamento",
      zh: "98a_inventory_group_by",
      ru: "98a_inventarizatsiya_gruppirovka",
    },
  },
  {
    id: "98c_inventory_group_by_parents",
    // The demo seed gives parents to Business Processes (not to
    // Applications); grouping by Process Type on top shows the two layers
    // together, which is the point of the option.
    route: "/inventory?type=BusinessProcess&group_by=attr_processType&group_tree=1",
    waitFor: ".ag-root",
    actions: [{ type: "wait", ms: 1500 }],
    filenames: {
      en: "98c_inventory_group_by_parents",
      de: "98c_inventar_gruppierung_eltern",
      fr: "98c_inventaire_regroupement_parents",
      es: "98c_inventario_agrupacion_padres",
      it: "98c_inventario_raggruppamento_genitori",
      pt: "98c_inventario_agrupamento_pais",
      zh: "98c_inventory_group_by_parents",
      ru: "98c_inventarizatsiya_gruppirovka_roditeli",
    },
  },
  {
    id: "98b_inventory_import",
    route: "/inventory?type=Application",
    waitFor: ".ag-root",
    actions: [
      { type: "wait", ms: 800 },
      {
        type: "click",
        selector: [
          buttonSelector(...i18nLabels("common:actions.import")),
          ariaSelector("button", ...i18nLabels("common:actions.import")),
        ].join(", "),
      },
      { type: "wait", ms: 600 },
    ],
    filenames: {
      en: "98b_inventory_import",
      de: "98b_inventar_import",
      fr: "98b_inventaire_import",
      es: "98b_inventario_importacion",
      it: "98b_inventario_importazione",
      pt: "98b_inventario_importacao",
      zh: "98b_inventory_import",
      ru: "98b_inventarizatsiya_import",
    },
  },
  {
    id: "98d_inventory_mcp_view",
    // A saved view whose filters are a multi-hop query (the demo one was
    // created through MCP): the path strip above the grid shows the chain.
    route: "/inventory?view={{bookmarkId:mcpQueryView}}",
    waitFor: '[data-testid="query-path-strip"]',
    actions: [{ type: "wait", ms: 1200 }],
    filenames: {
      en: "98d_inventory_mcp_view",
      de: "98d_inventar_mcp_ansicht",
      fr: "98d_inventaire_vue_mcp",
      es: "98d_inventario_vista_mcp",
      it: "98d_inventario_vista_mcp",
      pt: "98d_inventario_visao_mcp",
      zh: "98d_inventory_mcp_view",
      ru: "98d_inventarizatsiya_predstavlenie_mcp",
    },
  },
  {
    id: "98e_inventory_query_builder",
    // The same query view switched into the in-place query builder via the
    // pencil on the path strip. The demo view is owned by the demo admin the
    // capture logs in as, so the pencil is shown.
    route: "/inventory?view={{bookmarkId:mcpQueryView}}",
    waitFor: '[data-testid="query-path-strip"]',
    actions: [
      { type: "click", selector: '[data-testid="query-path-edit"]' },
      { type: "wait", ms: 800 },
    ],
    filenames: {
      en: "98e_inventory_query_builder",
      de: "98e_inventar_abfrage_editor",
      fr: "98e_inventaire_editeur_requete",
      es: "98e_inventario_editor_consulta",
      it: "98e_inventario_editor_query",
      pt: "98e_inventario_editor_consulta",
      zh: "98e_inventory_query_builder",
      ru: "98e_inventarizatsiya_konstruktor_zaprosa",
    },
  },
  {
    id: "98f_inventory_query_stack",
    // A view stacking several query lines (an Application AND group, OR an
    // Organization group), opened in the query builder via the pencil so the
    // AND markers, the OR divider and the per-group plus are shown.
    route: "/inventory?view={{bookmarkId:stackedQueryView}}",
    waitFor: '[data-testid="query-path-strip"]',
    actions: [
      { type: "click", selector: '[data-testid="query-path-edit"]' },
      { type: "wait", ms: 800 },
      // Sort by Type so the one matching Application is listed above the
      // Organizations instead of below the fold (the view sorts by name).
      { type: "click", selector: '.ag-header-cell[col-id="core_type"] .ag-header-cell-label' },
      { type: "wait", ms: 800 },
    ],
    filenames: {
      en: "98f_inventory_query_stack",
      de: "98f_inventar_abfragen_kombiniert",
      fr: "98f_inventaire_requetes_combinees",
      es: "98f_inventario_consultas_combinadas",
      it: "98f_inventario_query_combinate",
      pt: "98f_inventario_consultas_combinadas",
      zh: "98f_inventory_query_stack",
      ru: "98f_inventarizatsiya_kombinirovannye_zaprosy",
    },
  },
  {
    id: "98g_inventory_query_matches",
    // A query view saved with matched-cards columns: clicking a card type in
    // the query string adds a column after Name listing the cards at that
    // step that made each row match. The demo view opens with both on, so
    // the pills are filled and no click is needed.
    route: "/inventory?view={{bookmarkId:matchedColumnsView}}",
    waitFor: '[data-testid="query-path-match-switch"][aria-pressed="true"]',
    actions: [
      { type: "waitFor", selector: '.ag-header-cell[col-id="via:0:0.0"]', timeout: 15000 },
      { type: "wait", ms: 1500 },
    ],
    filenames: {
      en: "98g_inventory_query_matches",
      de: "98g_inventar_abfrage_treffer",
      fr: "98g_inventaire_correspondances_requete",
      es: "98g_inventario_coincidencias_consulta",
      it: "98g_inventario_corrispondenze_query",
      pt: "98g_inventario_correspondencias_consulta",
      zh: "98g_inventory_query_matches",
      ru: "98g_inventarizatsiya_sovpadeniya_zaprosa",
    },
  },

  // ── Diagram editor, sync drawer, view mode with legend ──────────────────
  // These need DrawIO served same-origin at /drawio/ (the nginx image does;
  // see README for a vite-preview setup). DrawIO's own UI follows the browser
  // language, so its chrome stays English in every locale.
  {
    id: "99_diagram_editor",
    route: "/diagrams/{{diagramId:landscape}}/edit",
    waitFor: "iframe",
    actions: [
      { type: "waitFor", selector: DRAWIO_READY, timeout: 30000 },
      { type: "wait", ms: 2500 },
      ...COLOR_BY_CRITICALITY,
      { type: "wait", ms: 2500 },
    ],
    filenames: {
      en: "99_diagram_editor",
      de: "99_diagramm_editor",
      fr: "99_editeur_diagramme",
      es: "99_editor_diagrama",
      it: "99_editor_diagramma",
      pt: "99_editor_diagrama",
      zh: "99_diagram_editor",
      ru: "99_redaktor_diagramm",
    },
  },
  {
    id: "99a_diagram_sync_drawer",
    route: "/diagrams/{{diagramId:landscape}}/edit",
    waitFor: "iframe",
    actions: [
      { type: "waitFor", selector: DRAWIO_READY, timeout: 30000 },
      { type: "wait", ms: 2500 },
      {
        type: "click",
        selector: buttonSelector(...i18nLabels("diagrams:editor.toolbar.sync")),
      },
      { type: "wait", ms: 2000 },
    ],
    filenames: {
      en: "99a_diagram_sync_drawer",
      de: "99a_diagramm_synchronisierung",
      fr: "99a_diagramme_synchronisation",
      es: "99a_diagrama_sincronizacion",
      it: "99a_diagramma_sincronizzazione",
      pt: "99a_diagrama_sincronizacao",
      zh: "99a_diagram_sync_drawer",
      ru: "99a_diagramma_sinkhronizatsiya",
    },
  },
  {
    id: "99b_diagram_viewer_legend",
    // View mode shows a legend only for a colour view that was saved with the
    // diagram, so this entry applies the view in the editor, saves through
    // DrawIO's own Save & Exit and lands in the viewer. It therefore writes to
    // the demo diagram — run it once (`--only 99b`) before a full capture so
    // 16_diagrams shows the same thumbnail in every locale.
    route: "/diagrams/{{diagramId:landscape}}/edit",
    waitFor: "iframe",
    actions: [
      { type: "waitFor", selector: DRAWIO_READY, timeout: 30000 },
      { type: "wait", ms: 2500 },
      ...COLOR_BY_CRITICALITY,
      { type: "wait", ms: 1500 },
      { type: "click", selector: DRAWIO_SAVE_AND_EXIT },
      {
        type: "waitFor",
        selector: i18nLabels("diagrams:viewer.title")
          .map((l) => `iframe[title="${hasTextArg(l)}"]`)
          .join(", "),
        timeout: 20000,
      },
      { type: "wait", ms: 5000 },
    ],
    filenames: {
      en: "99b_diagram_viewer_legend",
      de: "99b_diagramm_ansicht_legende",
      fr: "99b_diagramme_vue_legende",
      es: "99b_diagrama_vista_leyenda",
      it: "99b_diagramma_vista_legenda",
      pt: "99b_diagrama_visualizacao_legenda",
      zh: "99b_diagram_viewer_legend",
      ru: "99b_diagramma_prosmotr_legenda",
    },
  },
  {
    id: "99c_diagram_version_history",
    // The version history opened from view mode. The demo diagram has versions
    // only once it has been saved: 99b saves it just before this entry, which
    // leaves the canvas as it was before version history and that save.
    route: "/diagrams/{{diagramId:landscape}}",
    waitFor: "iframe",
    actions: [
      { type: "wait", ms: 2500 },
      {
        type: "click",
        selector: ariaSelector("button", ...i18nLabels("diagrams:versions.openTooltip")),
      },
      { type: "waitFor", selector: "[data-testid^='diagram-version-']", timeout: 10000 },
      { type: "wait", ms: 800 },
    ],
    filenames: {
      en: "99c_diagram_version_history",
      de: "99c_diagramm_versionsverlauf",
      fr: "99c_diagramme_historique_versions",
      es: "99c_diagrama_historial_versiones",
      it: "99c_diagramma_cronologia_versioni",
      pt: "99c_diagrama_historico_versoes",
      zh: "99c_diagram_version_history",
      ru: "99c_diagramma_istoriya_versiy",
    },
  },

];

// ---------------------------------------------------------------------------
// Marketing screenshots (marketing-site/assets/screenshots/)
// ---------------------------------------------------------------------------

export const MARKETING_PAGES: PageDef[] = [
  // Hero
  {
    id: "dashboard",
    route: "/",
    waitFor: ".echart-container",
    actions: [{ type: "wait", ms: 800 }],
    viewport: { width: 1200, height: 700 },
    filenames: { en: "dashboard" },
  },

  // Product Showcase
  {
    id: "inventory",
    route: "/inventory",
    waitFor: ".ag-root",
    actions: [{ type: "wait", ms: 600 }],
    viewport: { width: 1100, height: 600 },
    filenames: { en: "inventory" },
  },
  {
    id: "card-detail",
    route: "/cards/{{cardId:sampleApp}}",
    waitFor: "[data-testid='card-detail'], [class*='CardDetail'], h5, h4",
    actions: [{ type: "wait", ms: 600 }],
    viewport: { width: 1100, height: 800 },
    filenames: { en: "card-detail" },
  },
  {
    id: "diagram-editor",
    route: "/diagrams",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 600 }],
    viewport: { width: 1100, height: 800 },
    filenames: { en: "diagram-editor" },
  },
  {
    id: "end-of-life",
    route: "/reports/eol",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 600 }],
    viewport: { width: 1100, height: 800 },
    filenames: { en: "end-of-life" },
  },

  // PPM
  {
    id: "ppm-portfolio-dashboard",
    route: "/ppm",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 800 }],
    viewport: { width: 1200, height: 800 },
    filenames: {
      en: "ppm-portfolio-dashboard",
      es: "ppm-panel-portafolio",
      de: "ppm-portfolio-dashboard",
      fr: "ppm-tableau-portefeuille",
      it: "ppm-dashboard-portafoglio",
      pt: "ppm-painel-portfolio",
      zh: "ppm-portfolio-dashboard",
      ru: "ppm-portfolio-dashboard",
    },
  },
  {
    id: "ppm-gantt-chart",
    route: "/ppm/{{cardId:sampleInitiative}}?tab=gantt",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 1000 }],
    viewport: { width: 1200, height: 700 },
    filenames: {
      en: "ppm-gantt-chart",
      es: "ppm-diagrama-gantt",
      de: "ppm-gantt-diagramm",
      fr: "ppm-diagramme-gantt",
      it: "ppm-diagramma-gantt",
      pt: "ppm-diagrama-gantt",
      zh: "ppm-gantt-chart",
      ru: "ppm-gantt-chart",
    },
  },
  {
    id: "ppm-task-board",
    route: "/ppm/{{cardId:sampleInitiative}}?tab=tasks",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 800 }],
    viewport: { width: 1200, height: 700 },
    filenames: {
      en: "ppm-task-board",
      es: "ppm-tablero-tareas",
      de: "ppm-aufgaben-board",
      fr: "ppm-tableau-taches",
      it: "ppm-board-attivita",
      pt: "ppm-quadro-tarefas",
      zh: "ppm-task-board",
      ru: "ppm-task-board",
    },
  },

  // BPM
  {
    id: "bpm-process-navigator",
    route: "/bpm",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 600 }],
    viewport: { width: 1100, height: 600 },
    filenames: { en: "bpm-process-navigator" },
  },
  {
    id: "bpm-capability-heatmap",
    route: "/reports/capability-map",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 800 }],
    viewport: { width: 1100, height: 800 },
    filenames: { en: "bpm-capability-heatmap" },
  },

  // Reports
  {
    id: "portfolio-report",
    route: "/reports/portfolio",
    waitFor: ".echart-container",
    actions: [{ type: "wait", ms: 800 }],
    viewport: { width: 800, height: 500 },
    filenames: { en: "portfolio-report" },
  },
  {
    id: "capability-heatmap",
    route: "/reports/capability-map",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 800 }],
    viewport: { width: 800, height: 500 },
    filenames: { en: "capability-heatmap" },
  },
  {
    id: "lifecycle-roadmap",
    route: "/reports/lifecycle",
    waitFor: ".echart-container, [class*='Lifecycle']",
    actions: [{ type: "wait", ms: 800 }],
    viewport: { width: 800, height: 500 },
    filenames: { en: "lifecycle-roadmap" },
  },
  {
    id: "dependency-graph",
    route: "/reports/dependencies",
    waitFor: "canvas, svg, [class*='Dependency']",
    actions: [{ type: "wait", ms: 1000 }],
    viewport: { width: 800, height: 500 },
    filenames: { en: "dependency-graph" },
  },
  {
    id: "cost-treemap",
    route: "/reports/cost",
    waitFor: ".echart-container, [class*='Cost']",
    actions: [{ type: "wait", ms: 800 }],
    viewport: { width: 800, height: 500 },
    filenames: { en: "cost-treemap" },
  },
  {
    id: "matrix-report",
    route: "/reports/matrix",
    waitFor: ".MuiPaper-root",
    actions: [{ type: "wait", ms: 800 }],
    viewport: { width: 800, height: 500 },
    filenames: { en: "matrix-report" },
  },
  {
    id: "data-quality",
    route: "/reports/data-quality",
    waitFor: ".MuiPaper-root, .echart-container",
    actions: [{ type: "wait", ms: 800 }],
    viewport: { width: 800, height: 500 },
    filenames: { en: "data-quality" },
  },
];
