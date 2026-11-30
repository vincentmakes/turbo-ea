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

  it("applies the ArchiMate colours to the loaded types, then refreshes the metamodel", async () => {
    const user = userEvent.setup();
    renderMetamodel();
    await screen.findByText("Objective");
    const getsBefore = vi.mocked(api.get).mock.calls.length;
    await user.click(screen.getByRole("button", { name: /Apply ArchiMate colours$/ }));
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
    await user.click(screen.getByRole("button", { name: /Restore default colours$/ }));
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

  const typeGets = () =>
    vi.mocked(api.get).mock.calls.filter(([p]) => String(p).startsWith("/metamodel/types")).length;

  /** The tile's chip: a mapped type's names its element, an unmapped one says so. */
  const chipOf = (name: RegExp) => screen.findByRole("button", { name });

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

  it("shows the element on a mapped tile and a muted chip on an unmapped one", async () => {
    renderMetamodel();
    const mapped = await chipOf(/ArchiMate element: Application Component/);
    expect(mapped).toHaveTextContent("Application Component");
    expect(mapped.querySelector("img")).toHaveAttribute("data-archimate-element", "application-component");
    const unmapped = await chipOf(/No ArchiMate element/);
    expect(unmapped).toHaveTextContent("No ArchiMate element");
    expect(unmapped.querySelector("img")).toBeNull();
  });

  it("opens the picker from the chip without opening the type drawer, also on a click inside it", async () => {
    const user = userEvent.setup();
    renderMetamodel();
    await user.click(await chipOf(/No ArchiMate element/));
    const popover = await screen.findByRole("dialog", { name: "ArchiMate element of Objective" });
    expect(screen.queryByTestId("type-detail-drawer")).not.toBeInTheDocument();
    // The popover is portaled, but React bubbles its clicks to the tile's onClick.
    await user.click(within(popover).getByRole("combobox", { name: "ArchiMate element" }));
    await user.click(popover);
    expect(screen.queryByTestId("type-detail-drawer")).not.toBeInTheDocument();
    // A click on the tile itself still opens it: the stop is the chip's, not a broken tile.
    await user.keyboard("{Escape}");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /ArchiMate element of/ })).not.toBeInTheDocument());
    await user.click(screen.getByText("Objective"));
    expect(await screen.findByTestId("type-detail-drawer")).toBeInTheDocument();
  });

  it("PATCHes the chosen element, then refreshes the list", async () => {
    const user = userEvent.setup();
    vi.mocked(api.patch).mockResolvedValue({});
    renderMetamodel();
    await user.click(await chipOf(/No ArchiMate element/));
    const popover = await screen.findByRole("dialog", { name: "ArchiMate element of Objective" });
    const before = typeGets();
    serve([typesWith("application-component")[0], { ...MOCK_TYPES[1], archimate_element: "goal" }]);
    await user.type(within(popover).getByRole("combobox", { name: "ArchiMate element" }), "goal");
    await user.click(await screen.findByRole("option", { name: "Goal" }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.patch).mock.calls[0]).toEqual(["/metamodel/types/Objective", { archimate_element: "goal" }]);
    expect(await chipOf(/ArchiMate element: Goal/)).toBeInTheDocument();
    expect(typeGets()).toBeGreaterThan(before);
    expect(vi.mocked(useMetamodel).mock.results[0].value.invalidateCache).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /ArchiMate element of/ })).not.toBeInTheDocument());
    expect(screen.queryByTestId("type-detail-drawer")).not.toBeInTheDocument();
  });

  it("PATCHes null when the element is cleared", async () => {
    const user = userEvent.setup();
    vi.mocked(api.patch).mockResolvedValue({});
    renderMetamodel();
    await user.click(await chipOf(/ArchiMate element: Application Component/));
    const popover = await screen.findByRole("dialog", { name: "ArchiMate element of Application" });
    await user.clear(within(popover).getByRole("combobox", { name: "ArchiMate element" }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.patch).mock.calls[0]).toEqual(["/metamodel/types/Application", { archimate_element: null }]);
  });

  it("sends no second request while the first save runs", async () => {
    const user = userEvent.setup();
    let settle: (v: unknown) => void = () => {};
    vi.mocked(api.patch).mockImplementation(() => new Promise((resolve) => (settle = resolve)));
    renderMetamodel();
    await user.click(await chipOf(/No ArchiMate element/));
    const popover = await screen.findByRole("dialog", { name: "ArchiMate element of Objective" });
    const field = within(popover).getByRole("combobox", { name: "ArchiMate element" });
    await user.type(field, "goal");
    await user.click(await screen.findByRole("option", { name: "Goal" }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(1));
    // Locked: the picker is disabled, and a choice that still reaches it is ignored.
    await waitFor(() => expect(field).toBeDisabled());
    fireEvent.keyDown(field, { key: "Backspace" });
    fireEvent.change(field, { target: { value: "" } });
    expect(api.patch).toHaveBeenCalledTimes(1);
    settle({});
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /ArchiMate element of/ })).not.toBeInTheDocument());
    expect(api.patch).toHaveBeenCalledTimes(1);
  });

  it("reports a failed save inside the popover and keeps it open", async () => {
    const user = userEvent.setup();
    vi.mocked(api.patch).mockRejectedValueOnce(new Error("archimate_element: unknown ArchiMate element"));
    renderMetamodel();
    await user.click(await chipOf(/No ArchiMate element/));
    const popover = await screen.findByRole("dialog", { name: "ArchiMate element of Objective" });
    await user.type(within(popover).getByRole("combobox", { name: "ArchiMate element" }), "goal");
    await user.click(await screen.findByRole("option", { name: "Goal" }));
    expect(await within(popover).findByText("archimate_element: unknown ArchiMate element")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "ArchiMate element of Objective" })).toBeInTheDocument();
    // Unlocked again for a retry.
    expect(within(popover).getByRole("combobox", { name: "ArchiMate element" })).not.toBeDisabled();
  });

  it("falls back to a sentence when a failure has no message", async () => {
    const user = userEvent.setup();
    vi.mocked(api.patch).mockRejectedValueOnce("boom");
    renderMetamodel();
    await user.click(await chipOf(/No ArchiMate element/));
    const popover = await screen.findByRole("dialog", { name: "ArchiMate element of Objective" });
    await user.type(within(popover).getByRole("combobox", { name: "ArchiMate element" }), "goal");
    await user.click(await screen.findByRole("option", { name: "Goal" }));
    expect(await within(popover).findByText("The ArchiMate element could not be saved.")).toBeInTheDocument();
  });

  it("opens from the keyboard and Escape returns focus to the chip", async () => {
    const user = userEvent.setup();
    renderMetamodel();
    const chip = await chipOf(/No ArchiMate element/);
    chip.focus();
    expect(chip).toHaveFocus();
    expect(chip).toHaveAttribute("aria-expanded", "false");
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("dialog", { name: "ArchiMate element of Objective" })).toBeInTheDocument();
    expect(chip).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByTestId("type-detail-drawer")).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /ArchiMate element of/ })).not.toBeInTheDocument());
    await waitFor(() => expect(chip).toHaveFocus());

    await user.keyboard(" ");
    expect(await screen.findByRole("dialog", { name: "ArchiMate element of Objective" })).toBeInTheDocument();
  });
});
