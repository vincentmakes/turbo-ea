import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MetamodelAdmin from "./MetamodelAdmin";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: vi.fn(),
}));

// Stub complex sub-components. `RelationTypesPanel` is deliberately NOT stubbed
// — the relation-type assertions below are its behaviour now, and running them
// through the real panel is what proves the page still wires it up.
vi.mock("./metamodel", () => ({
  TypeDetailDrawer: ({ open, onDeleted }: { open: boolean; onDeleted?: () => void }) =>
    open ? (
      <div data-testid="type-detail-drawer">
        <button onClick={onDeleted}>stub-type-deleted</button>
      </div>
    ) : null,
  MetamodelGraph: () => <div data-testid="metamodel-graph" />,
}));

vi.mock("./metamodel/RelationTypeValuesDialog", () => ({
  default: () => <div data-testid="relation-type-values-dialog" />,
}));

vi.mock("./metamodel/RelationTranslationDialog", () => ({
  default: () => <div data-testid="relation-translation-dialog" />,
}));

vi.mock("./metamodel/HierarchyLabelsDialog", () => ({
  default: () => <div data-testid="hierarchy-labels-dialog" />,
}));

vi.mock("./metamodel/constants", () => ({
  CARDINALITY_OPTIONS: ["1:1", "1:n", "n:m"],
}));

// The category registry, as the singleton hook serves it. The page reads it
// for the type cards' captions, the create dialog's default and combobox, and
// the Manage categories dialog.
vi.mock("@/hooks/useCardTypeCategories", () => {
  const categories = [
    {
      id: "c1",
      key: "Strategy & Transformation",
      label: "Strategy & Transformation",
      color: "#33cc58",
      sort_order: 0,
      built_in: true,
      translations: {},
    },
    {
      id: "c2",
      key: "Application & Data",
      label: "Application & Data",
      color: "#0f7eb5",
      sort_order: 1,
      built_in: true,
      translations: {},
    },
    {
      id: "c3",
      key: "Security",
      label: "Security Layer",
      color: "#ff0000",
      sort_order: 2,
      built_in: false,
      translations: {},
    },
  ];
  return {
    useCardTypeCategories: () => ({
      categories,
      loaded: true,
      refresh: () => Promise.resolve(),
    }),
    invalidateCardTypeCategories: vi.fn(),
  };
});

vi.mock("@/features/admin/CalculationsAdmin", () => ({
  default: () => <div data-testid="calculations-admin" />,
}));

vi.mock("@/features/admin/TagsAdmin", () => ({
  default: () => <div data-testid="tags-admin" />,
}));

vi.mock("@/features/admin/PrinciplesAdmin", () => ({
  default: () => <div data-testid="principles-admin" />,
}));

vi.mock("@/features/admin/RegulationsAdmin", () => ({
  default: () => <div data-testid="regulations-admin" />,
}));

vi.mock("@/features/admin/ResourceTypesAdmin", () => ({
  default: () => <div data-testid="resource-types-admin" />,
}));

vi.mock("@/components/ColorPicker", () => ({
  default: () => <div data-testid="color-picker" />,
}));

vi.mock("@/components/KeyInput", () => {
  const KeyInput = (props: { label: string; value: string; onChange: (v: string) => void; [k: string]: unknown }) => (
    <input
      data-testid="key-input"
      aria-label={props.label}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
    />
  );
  return {
    default: KeyInput,
    isValidKey: (key: string) => /^[a-z][a-z0-9_]*$/.test(key),
  };
});

import { api } from "@/api/client";
import { useMetamodel } from "@/hooks/useMetamodel";

// ---------------------------------------------------------------------------
// Test data
// ---------------------------------------------------------------------------

const MOCK_TYPES = [
  {
    key: "Application",
    label: "Application",
    icon: "apps",
    color: "#0f7eb5",
    category: "Application & Data",
    has_hierarchy: true,
    subtypes: [{ key: "business_app", label: "Business Application" }],
    fields_schema: [
      { section: "Details", fields: [{ key: "costTotalAnnual", label: "Cost", type: "cost" }] },
    ],
    built_in: true,
    is_hidden: false,
    sort_order: 0,
  },
  {
    key: "Objective",
    label: "Objective",
    icon: "flag",
    color: "#c7527d",
    category: "Strategy & Transformation",
    has_hierarchy: false,
    subtypes: [],
    fields_schema: [],
    built_in: true,
    is_hidden: false,
    sort_order: 1,
  },
];

const MOCK_RELATION_TYPES = [
  {
    key: "app_to_objective",
    label: "supports",
    reverse_label: "is supported by",
    source_type_key: "Application",
    target_type_key: "Objective",
    cardinality: "n:m",
    built_in: true,
    is_hidden: false,
    attributes_schema: [],
  },
];

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks();

  vi.mocked(useMetamodel).mockReturnValue({
    types: MOCK_TYPES,
    relationTypes: MOCK_RELATION_TYPES,
    loading: false,
    getType: (key: string) => MOCK_TYPES.find((t) => t.key === key),
    getRelationsForType: () => [],
    invalidateCache: vi.fn(),
  });

  vi.mocked(api.get).mockImplementation((path: string) => {
    if (path.includes("/metamodel/types")) return Promise.resolve(MOCK_TYPES);
    if (path.includes("/metamodel/relation-types")) return Promise.resolve(MOCK_RELATION_TYPES);
    return Promise.resolve({});
  });
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function renderMetamodel() {
  return render(<MetamodelAdmin />);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("MetamodelAdmin", () => {
  it("renders the page title", async () => {
    renderMetamodel();
    expect(screen.getByText("Metamodel Configuration")).toBeInTheDocument();
  });

  it("renders 5 tabs", async () => {
    renderMetamodel();
    expect(screen.getByRole("tab", { name: /card types/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^relations$/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /calculations/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /tags/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /metamodel graph/i })).toBeInTheDocument();
  });

  it("renders card type cards on the Card Types tab", async () => {
    renderMetamodel();

    await waitFor(() => {
      expect(screen.getByText("Application")).toBeInTheDocument();
      expect(screen.getByText("Objective")).toBeInTheDocument();
    });
  });

  it("shows field, subtype, and relation counts for types", async () => {
    renderMetamodel();

    await waitFor(() => {
      expect(screen.getByText("1 field")).toBeInTheDocument(); // Application has 1 field
      expect(screen.getByText("1 subtype")).toBeInTheDocument(); // Application has 1 subtype
      // Both types have 1 relation each (app_to_objective)
      const relationTexts = screen.getAllByText("1 relation");
      expect(relationTexts.length).toBe(2);
    });
  });

  it("shows Built-in chip for built-in types", async () => {
    renderMetamodel();

    await waitFor(() => {
      const chips = screen.getAllByText("Built-in");
      expect(chips.length).toBeGreaterThanOrEqual(1);
    });
  });

  it("shows Hierarchy chip for hierarchical types", async () => {
    renderMetamodel();

    await waitFor(() => {
      expect(screen.getByText("Hierarchy")).toBeInTheDocument();
    });
  });

  it("shows New Type button", async () => {
    renderMetamodel();
    expect(screen.getByRole("button", { name: /new type/i })).toBeInTheDocument();
  });

  it("opens Create Card Type dialog when New Type is clicked", async () => {
    const user = userEvent.setup();
    renderMetamodel();

    await user.click(screen.getByRole("button", { name: /new type/i }));

    await waitFor(() => {
      expect(screen.getByText("Create Card Type")).toBeInTheDocument();
    });
  });

  it("names each type's category through the registry", async () => {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path.includes("/metamodel/types"))
        return Promise.resolve([
          { ...MOCK_TYPES[0], category: "Security" },
          { ...MOCK_TYPES[1], category: null },
        ]);
      if (path.includes("/metamodel/relation-types")) return Promise.resolve([]);
      return Promise.resolve({});
    });
    renderMetamodel();
    // A renamed custom category shows its label, not the stored key.
    expect(await screen.findByText("Security Layer")).toBeInTheDocument();
    expect(screen.getByText("Uncategorized")).toBeInTheDocument();
  });

  it("starts a new type in Application & Data, not the first layer, and posts it", async () => {
    const user = userEvent.setup();
    vi.mocked(api.post).mockResolvedValueOnce({});
    renderMetamodel();
    await user.click(screen.getByRole("button", { name: /new type/i }));
    const combo = await screen.findByRole("combobox", { name: "Category" });
    // "Strategy & Transformation" sorts first; the default is still the
    // pre-registry one.
    expect(combo).toHaveValue("Application & Data");

    await user.click(combo);
    await user.click(await screen.findByRole("option", { name: "Security Layer" }));
    await user.type(screen.getByTestId("key-input"), "widget");
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Widget");
    await user.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.post).mock.calls[0]).toEqual([
      "/metamodel/types",
      expect.objectContaining({ key: "widget", label: "Widget", category: "Security" }),
    ]);
  });

  it("keeps the create dialog open with a translated error on an unknown category", async () => {
    const user = userEvent.setup();
    const { ApiError } = await vi.importActual<typeof import("@/api/client")>("@/api/client");
    vi.mocked(api.post).mockRejectedValueOnce(
      new ApiError("Unknown category", 400, { error: "unknown_category", category: "Gone" }),
    );
    renderMetamodel();
    await user.click(screen.getByRole("button", { name: /new type/i }));
    await user.type(screen.getByTestId("key-input"), "widget");
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Widget");
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(
      await screen.findByText(/The category “Gone” does not exist/),
    ).toBeInTheDocument();
    expect(screen.getByText("Create Card Type")).toBeInTheDocument();
  });

  it("opens the Manage categories dialog from the Card Types tab", async () => {
    const user = userEvent.setup();
    renderMetamodel();
    await user.click(screen.getByRole("button", { name: /manage categories/i }));
    expect(await screen.findByText("Categories (architecture layers)")).toBeInTheDocument();
    expect(screen.getByTestId("category-row-Security")).toBeInTheDocument();
  });

  it("shows Show hidden types toggle", async () => {
    renderMetamodel();
    expect(screen.getByText("Show hidden types")).toBeInTheDocument();
  });

  it("switches to Relation Types tab", async () => {
    const user = userEvent.setup();
    renderMetamodel();

    await user.click(screen.getByRole("tab", { name: /^relations$/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /new relation/i })).toBeInTheDocument();
    });
  });

  it("shows relation type entries on Relation Types tab", async () => {
    const user = userEvent.setup();
    renderMetamodel();

    await user.click(screen.getByRole("tab", { name: /^relations$/i }));

    await waitFor(() => {
      expect(screen.getByText("supports")).toBeInTheDocument();
      expect(screen.getByText("n:m")).toBeInTheDocument();
    });
  });

  it("switches to Calculations tab", async () => {
    const user = userEvent.setup();
    renderMetamodel();

    await user.click(screen.getByRole("tab", { name: /calculations/i }));

    await waitFor(() => {
      expect(screen.getByTestId("calculations-admin")).toBeInTheDocument();
    });
  });

  it("switches to Tags tab", async () => {
    const user = userEvent.setup();
    renderMetamodel();

    await user.click(screen.getByRole("tab", { name: /tags/i }));

    await waitFor(() => {
      expect(screen.getByTestId("tags-admin")).toBeInTheDocument();
    });
  });

  it("switches to Metamodel Graph tab", async () => {
    const user = userEvent.setup();
    renderMetamodel();

    await user.click(screen.getByRole("tab", { name: /metamodel graph/i }));

    await waitFor(() => {
      expect(screen.getByTestId("metamodel-graph")).toBeInTheDocument();
    });
  });

  it("lists the Lifecycle phases tab directly before the Metamodel Graph", () => {
    renderMetamodel();
    const names = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(names).toEqual([
      "Card Types",
      "Relations",
      "Calculations",
      "Tags",
      "Lifecycle phases",
      "Metamodel Graph",
      "EA Principles",
      "Regulations",
      "Resources",
    ]);
  });

  it("switches to the Lifecycle phases tab and renders its panel", async () => {
    const help = { phases: { active: { en: "In productive use and fully supported." } } };
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path.includes("/settings/lifecycle-phase-help")) return Promise.resolve(help);
      if (path.includes("/metamodel/types")) return Promise.resolve(MOCK_TYPES);
      if (path.includes("/metamodel/relation-types")) return Promise.resolve(MOCK_RELATION_TYPES);
      return Promise.resolve({});
    });
    const user = userEvent.setup();
    renderMetamodel();

    await user.click(screen.getByRole("tab", { name: "Lifecycle phases" }));

    expect(await screen.findByText("Lifecycle phase help")).toBeInTheDocument();
    expect(
      await screen.findByDisplayValue("In productive use and fully supported."),
    ).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith(
      "/settings/lifecycle-phase-help",
      expect.anything(),
    );
    expect(screen.queryByTestId("metamodel-graph")).not.toBeInTheDocument();
  });

  const TAB_CONTENT = [
    "calculations-admin",
    "tags-admin",
    "metamodel-graph",
    "principles-admin",
    "regulations-admin",
    "resource-types-admin",
  ];

  function expectOnlyTabContent(testId: string | null) {
    for (const id of TAB_CONTENT) {
      if (id === testId) expect(screen.getByTestId(id)).toBeInTheDocument();
      else expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    }
    // The Lifecycle phases panel belongs to its own tab only.
    expect(screen.queryByText("Lifecycle phase help")).not.toBeInTheDocument();
  }

  it("renders no other tab's content on the Card Types tab", async () => {
    renderMetamodel();
    await waitFor(() => expect(screen.getByText("Application")).toBeInTheDocument());
    expectOnlyTabContent(null);
  });

  it.each([
    ["Metamodel Graph", "metamodel-graph"],
    ["EA Principles", "principles-admin"],
    ["Regulations", "regulations-admin"],
    ["Resources", "resource-types-admin"],
  ])("renders only the %s tab's content when it is selected", async (name, testId) => {
    const user = userEvent.setup();
    renderMetamodel();

    await user.click(screen.getByRole("tab", { name }));

    await waitFor(() => expect(screen.getByTestId(testId)).toBeInTheDocument());
    expectOnlyTabContent(testId);
  });

  it("closes the type drawer and reloads the metamodel once a type was deleted", async () => {
    renderMetamodel();
    await waitFor(() => expect(screen.getByText("Application")).toBeInTheDocument());
    expect(screen.queryByTestId("type-detail-drawer")).not.toBeInTheDocument();
    const callsBefore = vi.mocked(api.get).mock.calls.length;

    fireEvent.click(screen.getByText("Application"));
    expect(screen.getByTestId("type-detail-drawer")).toBeInTheDocument();

    fireEvent.click(screen.getByText("stub-type-deleted"));
    await waitFor(() => {
      expect(screen.queryByTestId("type-detail-drawer")).not.toBeInTheDocument();
      expect(vi.mocked(api.get).mock.calls.length).toBeGreaterThan(callsBefore);
    });
    expect(api.get).toHaveBeenLastCalledWith(expect.stringContaining("/metamodel/relation-types"));
  });

  it("fetches types and relation types on mount", async () => {
    renderMetamodel();

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith("/metamodel/types?include_hidden=true");
      expect(api.get).toHaveBeenCalledWith("/metamodel/relation-types?include_hidden=true");
    });
  });

  it("shows an error and keeps the dialog open when creating a relation type fails", async () => {
    const user = userEvent.setup();
    vi.mocked(api.post).mockRejectedValueOnce(
      new Error("A relation type from 'Application' to 'Objective' already exists."),
    );
    renderMetamodel();

    // Open the create-relation dialog.
    await user.click(screen.getByRole("tab", { name: /^relations$/i }));
    await user.click(await screen.findByRole("button", { name: /new relation/i }));
    expect(await screen.findByText("Create Relation Type")).toBeInTheDocument();

    // Pick source + target types. MUI renders Select as a combobox with an
    // empty accessible name, so select by position: [source, target, cardinality].
    const sourceSelect = screen.getAllByRole("combobox")[0];
    await user.click(sourceSelect);
    await user.click(await screen.findByRole("option", { name: /application/i }));
    const targetSelect = screen.getAllByRole("combobox")[1];
    await user.click(targetSelect);
    await user.click(await screen.findByRole("option", { name: /objective/i }));

    // Provide a valid (lowercase) key and a label so Create is enabled. Set the
    // key directly (selecting the target auto-fills an uppercase key the mock
    // KeyInput rejects, and the controlled fallback fights clear()+type()).
    fireEvent.change(screen.getByTestId("key-input"), { target: { value: "owns" } });
    await user.type(screen.getByRole("textbox", { name: /label \(verb/i }), "owns");

    await user.click(screen.getByRole("button", { name: /^create$/i }));

    // Error surfaces and the dialog stays open (no silent failure).
    expect(await screen.findByText(/already exists/i)).toBeInTheDocument();
    expect(screen.getByText("Create Relation Type")).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Locale-aware relation verbs (#912)
//
// `translations[property][locale]` SHADOWS the raw `label` / `reverse_label`
// columns everywhere relation verbs render (`relationLabel` in
// useResolveLabel.ts), and every seeded relation type carries an `en` entry.
// Editing only the column therefore renamed nothing a user could see.
// ---------------------------------------------------------------------------

describe("MetamodelAdmin — locale-aware relation verbs (#912)", () => {
  // A relation type whose stored English translation has drifted from the
  // column — exactly the state a pre-fix rename left behind.
  const DRIFTED = [
    {
      ...MOCK_RELATION_TYPES[0],
      label: "enables",
      reverse_label: "is enabled by",
      translations: {
        label: { en: "supports", fr: "soutient" },
        reverse_label: { en: "is supported by", fr: "est soutenu par" },
      },
    },
  ];

  function renderDrifted() {
    vi.mocked(useMetamodel).mockReturnValue({
      types: MOCK_TYPES,
      relationTypes: DRIFTED,
      loading: false,
      getType: (key: string) => MOCK_TYPES.find((t) => t.key === key),
      getRelationsForType: () => [],
      invalidateCache: vi.fn(),
    });
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path.includes("/metamodel/types")) return Promise.resolve(MOCK_TYPES);
      if (path.includes("/metamodel/relation-types")) return Promise.resolve(DRIFTED);
      return Promise.resolve({});
    });
    return render(<MetamodelAdmin />);
  }

  async function openEditDialog(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole("tab", { name: /^relations$/i }));
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    expect(await screen.findByText("Edit Relation Type")).toBeInTheDocument();
  }

  it("renders the resolved verb in the list, not the raw column", async () => {
    const user = userEvent.setup();
    renderDrifted();

    await user.click(screen.getByRole("tab", { name: /^relations$/i }));

    expect(await screen.findByText("supports")).toBeInTheDocument();
    expect(screen.queryByText("enables")).not.toBeInTheDocument();
  });

  it("seeds the edit dialog from the current locale's translation", async () => {
    const user = userEvent.setup();
    renderDrifted();
    await openEditDialog(user);

    expect(screen.getByRole("textbox", { name: /^Name/ })).toHaveValue("supports");
    expect(screen.getByRole("textbox", { name: /^Reverse Label/ })).toHaveValue(
      "is supported by",
    );
  });

  it("writes a rename to both the column and translations[locale]", async () => {
    const user = userEvent.setup();
    vi.mocked(api.patch).mockResolvedValueOnce({});
    renderDrifted();
    await openEditDialog(user);

    const nameField = screen.getByRole("textbox", { name: /^Name/ });
    await user.clear(nameField);
    await user.type(nameField, "consumes");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(1));
    const [path, body] = vi.mocked(api.patch).mock.calls[0] as [
      string,
      { label: string; translations: Record<string, Record<string, string>> },
    ];
    expect(path).toBe("/metamodel/relation-types/app_to_objective");
    expect(body.label).toBe("consumes");
    // The English translation moves with the column; other locales survive.
    expect(body.translations.label).toEqual({ en: "consumes", fr: "soutient" });
    expect(body.translations.reverse_label).toEqual({
      en: "is supported by",
      fr: "est soutenu par",
    });
  });

  it("never sends translations: null (the column is NOT NULL)", async () => {
    const user = userEvent.setup();
    vi.mocked(api.patch).mockResolvedValueOnce({});
    render(<MetamodelAdmin />); // stock mock — no translations at all

    await user.click(screen.getByRole("tab", { name: /^relations$/i }));
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    await screen.findByText("Edit Relation Type");
    await user.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(1));
    const body = vi.mocked(api.patch).mock.calls[0][1] as { translations: unknown };
    expect(body.translations).not.toBeNull();
  });
});

/** Opens the Card Types bar's more-actions menu and picks one of its items. */
async function chooseFromMoreMenu(user: ReturnType<typeof userEvent.setup>, item: string) {
  await user.click(screen.getByRole("button", { name: "More actions" }));
  // The item's name also carries its icon's ligature text.
  await user.click(await screen.findByRole("menuitem", { name: new RegExp(`${item}$`) }));
}

describe("MetamodelAdmin — colour presets", () => {
  const MAPPED = [
    { ...MOCK_TYPES[0], archimate_element: "application-component", default_color: "#0f7eb5" },
    { ...MOCK_TYPES[1], archimate_element: "goal", default_color: "#c7527d" },
  ];

  beforeEach(() => {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path.includes("/metamodel/types")) return Promise.resolve(MAPPED);
      if (path.includes("/metamodel/relation-types")) return Promise.resolve(MOCK_RELATION_TYPES);
      return Promise.resolve({});
    });
    vi.mocked(api.patch).mockResolvedValue({});
  });

  it("keeps the bar to Manage categories, New Type and a more-actions button", async () => {
    renderMetamodel();
    await screen.findByText("Objective");
    const newType = screen.getByRole("button", { name: /new type/i });
    const bar = newType.parentElement as HTMLElement;
    expect(within(bar).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim())).toEqual([
      "layersManage categories",
      "addNew Type",
      "More actions",
    ]);
    expect(screen.queryByRole("button", { name: /Apply ArchiMate colours/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Restore default colours/ })).not.toBeInTheDocument();
  });

  it("lists exactly the two colour actions in the more-actions menu, each a direct menu item", async () => {
    const user = userEvent.setup();
    renderMetamodel();
    await screen.findByText("Objective");
    const more = screen.getByRole("button", { name: "More actions" });
    expect(more).toHaveAttribute("aria-haspopup", "menu");
    await user.click(more);
    const menu = await screen.findByRole("menu");
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual([
      "paletteApply ArchiMate colours",
      "restart_altRestore default colours",
    ]);
    // A wrapper between the list and an item breaks the menu's keyboard focus.
    expect([...menu.children].map((c) => c.tagName)).toEqual(["LI", "LI"]);
    expect(screen.queryByTestId("type-detail-drawer")).not.toBeInTheDocument();
  });

  it("works from the keyboard and closes once an item is chosen", async () => {
    const user = userEvent.setup();
    renderMetamodel();
    await screen.findByText("Objective");
    screen.getByRole("button", { name: "More actions" }).focus();
    await user.keyboard("{Enter}");
    const items = await screen.findAllByRole("menuitem");
    await waitFor(() => expect(items[0]).toHaveFocus());
    await user.keyboard("{ArrowDown}");
    expect(items[1]).toHaveFocus();
    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", { name: /Restore default colours$/ });
    expect(dialog).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });

  it("opens the ArchiMate palette dialog from its item and closes the menu", async () => {
    const user = userEvent.setup();
    renderMetamodel();
    await screen.findByText("Objective");
    await chooseFromMoreMenu(user, "Apply ArchiMate colours");
    expect(await screen.findByRole("dialog", { name: /Apply ArchiMate colours$/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });

  it("applies the ArchiMate colours to the loaded types, then refreshes the metamodel", async () => {
    const user = userEvent.setup();
    renderMetamodel();
    await screen.findByText("Objective");
    const getsBefore = vi.mocked(api.get).mock.calls.length;
    await chooseFromMoreMenu(user, "Apply ArchiMate colours");
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(2);

    await user.click(within(dialog).getByRole("button", { name: "Apply to 2 types" }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(2));
    expect(vi.mocked(api.patch).mock.calls.map((c) => c[0])).toEqual([
      "/metamodel/types/Application",
      "/metamodel/types/Objective",
    ]);
    // The existing invalidation path: the shared cache, then the page's own read.
    await waitFor(() =>
      expect(vi.mocked(useMetamodel).mock.results[0].value.invalidateCache).toHaveBeenCalled(),
    );
    await waitFor(() => expect(vi.mocked(api.get).mock.calls.length).toBeGreaterThan(getsBefore));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("opens Restore default colours, which says when nothing would change", async () => {
    const user = userEvent.setup();
    renderMetamodel();
    await screen.findByText("Objective");
    await chooseFromMoreMenu(user, "Restore default colours");
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText("Nothing to change: every card type already has this colour."),
    ).toBeInTheDocument();
    expect(api.patch).not.toHaveBeenCalled();
  });
});

describe("MetamodelAdmin — ArchiMate element of a type", () => {
  const typesWith = (application: string | null) => [
    { ...MOCK_TYPES[0], archimate_element: application },
    { ...MOCK_TYPES[1], archimate_element: null },
  ];

  function serve(types: unknown[]) {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path.includes("/metamodel/types")) return Promise.resolve(types);
      if (path.includes("/metamodel/relation-types")) return Promise.resolve(MOCK_RELATION_TYPES);
      return Promise.resolve({});
    });
  }

  beforeEach(() => serve(typesWith("application-component")));

  it("posts the element chosen in the New type dialog", async () => {
    const user = userEvent.setup();
    vi.mocked(api.post).mockResolvedValueOnce({});
    renderMetamodel();
    await user.click(screen.getByRole("button", { name: /new type/i }));
    const dialog = await screen.findByRole("dialog");
    const picker = within(dialog).getByRole("combobox", { name: "ArchiMate element" });
    await user.type(picker, "data obj");
    await user.click(await screen.findByRole("option", { name: "Data Object" }));
    await user.type(within(dialog).getByTestId("key-input"), "widget");
    await user.type(within(dialog).getByRole("textbox", { name: "Name" }), "Widget");
    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.post).mock.calls[0][1]).toMatchObject({ key: "widget", archimate_element: "data-object" });
  });

  it("posts null when no element was chosen, and the next dialog starts empty", async () => {
    const user = userEvent.setup();
    vi.mocked(api.post).mockResolvedValue({});
    renderMetamodel();
    await user.click(screen.getByRole("button", { name: /new type/i }));
    let dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("combobox", { name: "ArchiMate element" }), "goal");
    await user.click(await screen.findByRole("option", { name: "Goal" }));
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Create Card Type")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: /new type/i }));
    dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("combobox", { name: "ArchiMate element" })).toHaveValue("");
    await user.type(within(dialog).getByTestId("key-input"), "widget");
    await user.type(within(dialog).getByRole("textbox", { name: "Name" }), "Widget");
    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    const body = vi.mocked(api.post).mock.calls[0][1] as Record<string, unknown>;
    expect(body).toHaveProperty("archimate_element", null);
  });

  it("shows nothing ArchiMate on a type's tile, mapped or not", async () => {
    // Both types mapped: the element is assigned inside the card type, never on the list.
    serve([
      { ...MOCK_TYPES[0], archimate_element: "application-component" },
      { ...MOCK_TYPES[1], archimate_element: "goal" },
    ]);
    renderMetamodel();
    for (const name of ["Application", "Objective"]) {
      const tile = (await screen.findByText(name)).closest(".MuiCard-root") as HTMLElement;
      expect(tile).not.toBeNull();
      expect(tile.querySelector("img")).toBeNull();
      expect(tile.querySelector("[data-archimate-element]")).toBeNull();
      expect(tile).not.toHaveTextContent(/Application Component|Goal|ArchiMate/);
    }
  });
});

describe("MetamodelAdmin — the more-actions menu", () => {
  beforeEach(() => {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path.includes("/metamodel/types"))
        return Promise.resolve([
          // Drifted from its shipped colour: Restore has exactly one type to change.
          { ...MOCK_TYPES[0], color: "#000000", default_color: "#0f7eb5" },
          { ...MOCK_TYPES[1], default_color: "#c7527d" },
        ]);
      if (path.includes("/metamodel/relation-types")) return Promise.resolve(MOCK_RELATION_TYPES);
      return Promise.resolve({});
    });
  });

  it("explains its button on hover", async () => {
    const user = userEvent.setup();
    renderMetamodel();
    await screen.findByText("Objective");
    await user.hover(screen.getByRole("button", { name: "More actions" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("More actions");
  });

  it("reports itself expanded while open, and closes on Escape", async () => {
    const user = userEvent.setup();
    renderMetamodel();
    await screen.findByText("Objective");
    const more = screen.getByRole("button", { name: "More actions" });
    expect(more).not.toHaveAttribute("aria-expanded");
    await user.click(more);
    await screen.findByRole("menu");
    expect(more).toHaveAttribute("aria-expanded", "true");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(more).not.toHaveAttribute("aria-expanded");
  });

  it.each([
    ["Apply ArchiMate colours"],
    ["Restore default colours"],
  ])("closes the menu behind the dialog once %s is chosen", async (item) => {
    const user = userEvent.setup();
    renderMetamodel();
    await screen.findByText("Objective");
    await chooseFromMoreMenu(user, item);
    await screen.findByRole("dialog");
    // The open dialog hides the page from the accessibility tree: look past that.
    await waitFor(() => expect(screen.queryByRole("menu", { hidden: true })).toBeNull());
    expect(screen.getByRole("button", { name: "More actions", hidden: true })).not.toHaveAttribute(
      "aria-expanded",
    );
  });

  it("opens Restore default colours on the drifted types", async () => {
    const user = userEvent.setup();
    renderMetamodel();
    await screen.findByText("Objective");
    await chooseFromMoreMenu(user, "Restore default colours");
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(1);
    expect(within(dialog).getByRole("button", { name: "Restore 1 type" })).toBeEnabled();
  });
});

describe("MetamodelAdmin — New type dialog's ArchiMate element", () => {
  it("explains what the element is for and that it is optional", async () => {
    const user = userEvent.setup();
    renderMetamodel();
    await user.click(screen.getByRole("button", { name: /new type/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("combobox", { name: "ArchiMate element" })).toHaveAccessibleDescription(
      "How cards of this type are drawn on ArchiMate diagrams. Optional: you can set it later on the type.",
    );
  });
});
