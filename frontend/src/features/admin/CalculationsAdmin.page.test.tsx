/**
 * Page-level tests for the Calculated Fields admin: the list, the four inner
 * dialogs (edit, test, recalculation results, delete confirm) and the formula
 * editor's autocomplete and highlighter.
 *
 * The sibling `CalculationsAdmin.test.tsx` covers `formatRunReport`, the
 * recalculate flow with a failing report and the active toggle against a bare
 * api mock; this file drives everything else through the shared kit.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, screen, within, waitFor, fireEvent } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useMetamodel", () => import("@/test/hooks").then((m) => m.useMetamodelModule()));
vi.mock("@/hooks/useDateFormat", () => import("@/test/hooks").then((m) => m.useDateFormatModule()));
vi.mock("@/hooks/useCalculatedFields", () =>
  import("@/test/hooks").then((m) => m.useCalculatedFieldsModule()),
);

import i18n from "@/i18n";
import adminDe from "@/i18n/locales/de/admin.json";
import { mockApi } from "@/test/apiMock";
import { hookState, withMetamodel } from "@/test/hooks";
import { renderWithProviders } from "@/test/render";
import { installClipboard } from "@/test/dom";
import { CARDS, CARD_IDS, CARD_TYPES, RELATION_TYPES, cardPage } from "@/test/fixtures/metamodel";
import { invalidateCalculatedFields } from "@/hooks/useCalculatedFields";
import type { Calculation, CalculationRunReport } from "@/types";
import CalculationsAdmin from "./CalculationsAdmin";
import { formatRunReport } from "./calculationRunReport";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const COST_CALC: Calculation = {
  id: "calc-1",
  name: "Doubled cost",
  description: "See https://example.com/docs",
  target_type_key: "Application",
  target_field_key: "costTotalAnnual",
  formula: "data.costTotalAnnual * 2",
  is_active: true,
  execution_order: 1,
  blanks_as_zero: true,
  warnings: ["PLUCK key is missing the attributes. prefix"],
  last_run_at: "2026-09-30T10:00:00Z",
};

const LICENSE_CALC: Calculation = {
  id: "calc-2",
  name: "License total",
  target_type_key: "ITComponent",
  target_field_key: "licenseCost",
  formula: "1",
  is_active: false,
  execution_order: 2,
  recalculate_daily: true,
  last_run_at: "2026-09-29T08:00:00Z",
  last_error: "division by zero",
};

/** A calculation whose type the metamodel no longer carries. */
const GHOST_CALC: Calculation = {
  id: "calc-3",
  name: "Orphan",
  target_type_key: "Ghost",
  target_field_key: "nowhere",
  formula: "0",
  is_active: true,
  execution_order: 3,
};

const CALCS = [COST_CALC, LICENSE_CALC, GHOST_CALC];

const CLEAN_REPORT: CalculationRunReport = {
  cards_processed: 3,
  calculations_succeeded: 3,
  calculations_failed: 0,
  calculations: [
    {
      calculation_id: "calc-1",
      name: "Doubled cost",
      target_field: "costTotalAnnual",
      succeeded: 3,
      failed: 0,
      failures: [],
    },
  ],
};

const MIXED_REPORT: CalculationRunReport = {
  cards_processed: 2,
  calculations_succeeded: 1,
  calculations_failed: 1,
  calculations: [
    {
      calculation_id: "calc-1",
      name: "Doubled cost",
      target_field: "costTotalAnnual",
      succeeded: 1,
      failed: 1,
      failures: [
        {
          error: "Field(s) 'costTotalAnnual' are empty on this card",
          count: 1,
          cards: [{ id: CARD_IDS.crm, name: "CRM Cloud" }],
          cards_truncated: false,
        },
      ],
    },
  ],
};

/** What a run returns when no calculation of the type is active (#1487). */
const NOTHING_RAN_REPORT: CalculationRunReport = {
  cards_processed: 5,
  calculations_succeeded: 0,
  calculations_failed: 0,
  calculations: [],
};

const INACTIVE_RECALCULATE = "Switch this calculation to Active to recalculate";

const TEXTAREA_ID = "formula-editor-textarea";
const INSERT_HINT = "Tab or Enter to insert · Esc to dismiss";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function editorTextarea(): HTMLTextAreaElement {
  const el = document.getElementById(TEXTAREA_ID);
  if (!(el instanceof HTMLTextAreaElement)) throw new Error("formula editor is not mounted");
  return el;
}

/** The highlighter's `<pre>`, rendered by the editor right before its textarea. */
function editorHighlight(): string {
  const pre = editorTextarea().previousElementSibling;
  if (!(pre instanceof HTMLPreElement)) throw new Error("highlight layer is not mounted");
  return pre.innerHTML;
}

function rowOf(name: string): HTMLElement {
  const row = screen.getByText(name).closest("tr");
  if (!row) throw new Error(`no table row for ${name}`);
  return row;
}

async function renderPage() {
  const utils = renderWithProviders(<CalculationsAdmin />);
  await screen.findByText(COST_CALC.name);
  return utils;
}

async function openNewDialog(user: UserEvent): Promise<HTMLElement> {
  await user.click(screen.getByRole("button", { name: /New Calculation$/ }));
  return screen.getByRole("dialog");
}

async function openEditDialog(user: UserEvent, calcName: string): Promise<HTMLElement> {
  await user.click(within(rowOf(calcName)).getByRole("button", { name: "Edit" }));
  return screen.getByRole("dialog");
}

/** Pick an option in a MUI `Select` and wait for its menu to unmount. */
async function pickOption(user: UserEvent, combobox: HTMLElement, option: string) {
  await user.click(combobox);
  const listbox = await screen.findByRole("listbox");
  await user.click(within(listbox).getByRole("option", { name: option }));
  await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
}

/** A new-calculation dialog with the target type already chosen. */
async function openEditorFor(user: UserEvent, typeLabel = "Application") {
  const dialog = await openNewDialog(user);
  await pickOption(user, within(dialog).getAllByRole("combobox")[0], typeLabel);
  return dialog;
}

/** The open suggestion list (the Popper's paper), found through its footer hint. */
async function suggestionList() {
  const hint = await screen.findByText(INSERT_HINT);
  const paper = hint.closest(".MuiPaper-root");
  if (!(paper instanceof HTMLElement)) throw new Error("suggestion list is not open");
  return within(paper);
}

async function expectNoDialog() {
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
}

beforeEach(() => {
  mockApi.reset();
  hookState.reset();
  withMetamodel(CARD_TYPES, RELATION_TYPES);
  mockApi.on("get", "/calculations", CALCS);
  vi.mocked(invalidateCalculatedFields).mockClear();
});

// ---------------------------------------------------------------------------
// The list
// ---------------------------------------------------------------------------

describe("CalculationsAdmin list", () => {
  it("renders every calculation with its type and field labels, run status and a linkified description", async () => {
    await renderPage();
    expect(mockApi.callsOf("get", "/calculations")).toHaveLength(1);

    const cost = rowOf("Doubled cost");
    expect(within(cost).getByText("Application")).toBeInTheDocument();
    // The field label comes from the metamodel, never the key.
    expect(within(cost).getByText("Total Annual Cost")).toBeInTheDocument();
    expect(within(cost).queryByText("costTotalAnnual")).not.toBeInTheDocument();
    expect(within(cost).getByText("Warning")).toBeInTheDocument();
    expect(within(cost).getByText("OK")).toBeInTheDocument();
    expect(within(cost).queryByText("Never")).not.toBeInTheDocument();
    expect(within(cost).getByRole("link", { name: "https://example.com/docs" })).toHaveAttribute(
      "href",
      "https://example.com/docs",
    );
    expect(within(cost).getByRole("checkbox")).toBeChecked();

    const license = rowOf("License total");
    expect(within(license).getByText("IT Component")).toBeInTheDocument();
    expect(within(license).getByText("License Cost")).toBeInTheDocument();
    // A calculation recalculated every night says so beside its name; the others do not.
    expect(within(license).getByText("Nightly")).toBeInTheDocument();
    expect(
      within(license).getByLabelText("Recalculated every night on every active card of the type"),
    ).toBeInTheDocument();
    expect(within(cost).queryByText("Nightly")).not.toBeInTheDocument();
    // The chip sits on the name's own line, centred on it, not underneath.
    const nameLine = within(license).getByText("License total").parentElement;
    expect(nameLine).toContainElement(within(license).getByText("Nightly"));
    expect(nameLine).toHaveStyle({ display: "flex", alignItems: "center" });
    expect(within(license).getByText("Error")).toBeInTheDocument();
    expect(within(license).queryByText("OK")).not.toBeInTheDocument();
    expect(within(license).getByRole("checkbox")).not.toBeChecked();

    // A type the metamodel does not know falls back to the raw keys.
    const ghost = rowOf("Orphan");
    expect(within(ghost).getByText("Ghost")).toBeInTheDocument();
    expect(within(ghost).getByText("nowhere")).toBeInTheDocument();
    expect(within(ghost).getByText("Never")).toBeInTheDocument();
  });

  it("filters the table by target type, offering only visible types", async () => {
    const { user } = await renderPage();

    const filter = screen.getByRole("combobox");
    await user.click(filter);
    const listbox = await screen.findByRole("listbox");
    expect(within(listbox).getByRole("option", { name: "All types" })).toBeInTheDocument();
    expect(within(listbox).getByRole("option", { name: "Application" })).toBeInTheDocument();
    expect(within(listbox).queryByRole("option", { name: "Secret" })).not.toBeInTheDocument();
    await user.click(within(listbox).getByRole("option", { name: "IT Component" }));

    await waitFor(() => expect(screen.queryByText("Doubled cost")).not.toBeInTheDocument());
    expect(screen.getByText("License total")).toBeInTheDocument();
    expect(screen.queryByText("Orphan")).not.toBeInTheDocument();

    await pickOption(user, filter, "All types");
    expect(await screen.findByText("Doubled cost")).toBeInTheDocument();
    expect(screen.getByText("Orphan")).toBeInTheDocument();
  });

  it("shows the empty state when the filter matches nothing", async () => {
    const { user } = await renderPage();
    await pickOption(user, screen.getByRole("combobox"), "Provider");
    expect(await screen.findByText("No calculations defined")).toBeInTheDocument();
    expect(
      screen.getByText("Create a calculation to auto-populate card fields based on formulas."),
    ).toBeInTheDocument();
  });

  it("reports a failed list fetch in a dismissible alert", async () => {
    mockApi.fail("get", "/calculations");
    const { user } = renderWithProviders(<CalculationsAdmin />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("ApiError: GET /calculations failed");
    expect(screen.getByText("No calculations defined")).toBeInTheDocument();

    await user.click(within(alert).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("activates an inactive calculation, drops the calculated-fields cache and reloads", async () => {
    mockApi.on("post", "/calculations/calc-2/activate", {});
    const { user } = await renderPage();

    await user.click(within(rowOf("License total")).getByRole("checkbox"));

    await waitFor(() => expect(mockApi.callsOf("post", "/calculations/calc-2/activate")).toHaveLength(1));
    expect(invalidateCalculatedFields).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockApi.callsOf("get", "/calculations")).toHaveLength(2));
  });

  it("reports a failed toggle in the page alert", async () => {
    mockApi.fail("post", "/calculations/calc-2/activate");
    const { user } = await renderPage();

    await user.click(within(rowOf("License total")).getByRole("checkbox"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "ApiError: POST /calculations/calc-2/activate failed",
    );
    expect(invalidateCalculatedFields).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------

describe("CalculationsAdmin delete", () => {
  it("asks for confirmation, cancels, then deletes and reloads", async () => {
    mockApi.on("delete", "/calculations/calc-1", {});
    const { user } = await renderPage();

    await user.click(within(rowOf("Doubled cost")).getByRole("button", { name: "Delete" }));
    let dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Delete Calculation")).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'Are you sure you want to delete "Doubled cost"? This cannot be undone.',
      ),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await expectNoDialog();
    expect(mockApi.callsOf("delete")).toHaveLength(0);

    // Escape is the dialog's own way out and deletes nothing either.
    await user.click(within(rowOf("Doubled cost")).getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await expectNoDialog();
    expect(mockApi.callsOf("delete")).toHaveLength(0);

    await user.click(within(rowOf("Doubled cost")).getByRole("button", { name: "Delete" }));
    dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(mockApi.callsOf("delete", "/calculations/calc-1")).toHaveLength(1));
    await expectNoDialog();
    expect(invalidateCalculatedFields).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockApi.callsOf("get", "/calculations")).toHaveLength(2));
  });

  it("reports a failed delete in the page alert", async () => {
    mockApi.fail("delete", "/calculations/calc-3", 409, "in use");
    const { user } = await renderPage();

    await user.click(within(rowOf("Orphan")).getByRole("button", { name: "Delete" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));

    // The confirm dialog stays open on failure, so the page alert sits behind
    // the modal (aria-hidden) until it is cancelled.
    expect(
      await screen.findByText("ApiError: DELETE /calculations/calc-3 failed"),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await expectNoDialog();
    expect(screen.getByRole("alert")).toHaveTextContent("ApiError: DELETE /calculations/calc-3 failed");
    expect(invalidateCalculatedFields).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Recalculate + result dialog
// ---------------------------------------------------------------------------

describe("CalculationsAdmin recalculate", () => {
  let clipboard: ReturnType<typeof installClipboard>;

  beforeEach(() => {
    // Before `userEvent.setup()` (which `renderWithProviders` runs), as the kit requires.
    clipboard = installClipboard();
  });
  afterEach(() => clipboard());

  it("runs the type's calculations, reloads the list and offers the detail dialog with a copyable report", async () => {
    mockApi.on("post", "/calculations/recalculate/Application", CLEAN_REPORT);
    const { user } = await renderPage();
    // `userEvent.setup()` swaps in its own clipboard stub after the kit's, so
    // spy on whichever object is live rather than on the kit's mock.
    const writeText = vi.spyOn(navigator.clipboard, "writeText");

    await user.click(within(rowOf("Doubled cost")).getByRole("button", { name: "Recalculate all" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Application:");
    expect(alert).toHaveTextContent("Processed 3 cards: 3 succeeded, 0 failed");
    expect(alert).toHaveClass("MuiAlert-standardSuccess");
    await waitFor(() => expect(mockApi.callsOf("get", "/calculations")).toHaveLength(2));

    await user.click(within(alert).getByRole("button", { name: "View details" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Recalculation results — Application")).toBeInTheDocument();
    expect(within(dialog).getByText("3 cards ok")).toBeInTheDocument();
    expect(within(dialog).getByText("Every card computed cleanly.")).toBeInTheDocument();

    // A refused clipboard leaves the button as it was; a granted one flips it.
    writeText.mockRejectedValueOnce(new Error("denied"));
    await user.click(within(dialog).getByRole("button", { name: /Copy report$/ }));
    expect(within(dialog).getByRole("button", { name: /Copy report$/ })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /Copy report$/ }));
    expect(await within(dialog).findByRole("button", { name: /Copied$/ })).toBeInTheDocument();
    expect(writeText).toHaveBeenLastCalledWith(formatRunReport(CLEAN_REPORT, "Application"));

    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    await expectNoDialog();
  });

  it("warns when some cards failed and lists the failing card without an overflow note", async () => {
    mockApi.on("post", "/calculations/recalculate/Application", MIXED_REPORT);
    const { user } = await renderPage();

    await user.click(within(rowOf("Doubled cost")).getByRole("button", { name: "Recalculate all" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveClass("MuiAlert-standardWarning");
    expect(alert).toHaveTextContent("Processed 2 cards: 1 succeeded, 1 failed");

    await user.click(within(alert).getByRole("button", { name: "View details" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("1 card ok")).toBeInTheDocument();
    expect(within(dialog).getByText("1 card failed")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "CRM Cloud" })).toHaveAttribute(
      "href",
      `/cards/${CARD_IDS.crm}`,
    );
    expect(within(dialog).queryByText(/more/)).not.toBeInTheDocument();
  });

  it("locks the rows of the type being recalculated, with a progress indicator, until the run ends", async () => {
    let finish: (report: CalculationRunReport) => void = () => {};
    mockApi.on(
      "post",
      "/calculations/recalculate/Application",
      () =>
        new Promise<CalculationRunReport>((resolve) => {
          finish = resolve;
        }),
    );
    const { user } = await renderPage();
    const recalculate = (name: string) =>
      within(rowOf(name)).getByRole("button", { name: "Recalculate all" });

    await user.click(recalculate("Doubled cost"));

    // In flight: a second run of the same type cannot be started.
    await waitFor(() => expect(recalculate("Doubled cost")).toBeDisabled());
    expect(within(recalculate("Doubled cost")).getByRole("progressbar")).toBeInTheDocument();
    // Another type's row is untouched.
    expect(recalculate("Orphan")).toBeEnabled();
    expect(within(recalculate("Orphan")).queryByRole("progressbar")).not.toBeInTheDocument();

    finish(CLEAN_REPORT);
    await screen.findByRole("alert");
    await waitFor(() => expect(recalculate("Doubled cost")).toBeEnabled());
    expect(within(recalculate("Doubled cost")).queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("offers no recalculation on an inactive calculation and says why (#1487)", async () => {
    mockApi.on("post", "/calculations/recalculate/ITComponent", CLEAN_REPORT);
    const { user } = await renderPage();

    // A run skips an inactive calculation, so its row cannot start one.
    const license = within(rowOf("License total"));
    const inactive = license.getByRole("button", { name: INACTIVE_RECALCULATE });
    expect(inactive).toBeDisabled();
    expect(license.queryByRole("button", { name: "Recalculate all" })).not.toBeInTheDocument();
    fireEvent.click(inactive);
    expect(mockApi.callsOf("post", "/calculations/recalculate/ITComponent")).toHaveLength(0);

    // A disabled button gets no hover, so the reason hangs on its wrapper.
    const wrapper = inactive.parentElement;
    if (!wrapper) throw new Error("the recalculate button has no wrapper");
    await user.hover(wrapper);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(INACTIVE_RECALCULATE);

    // The active rows keep the action under its usual name.
    for (const name of ["Doubled cost", "Orphan"]) {
      const row = within(rowOf(name));
      expect(row.getByRole("button", { name: "Recalculate all" })).toBeEnabled();
      expect(row.queryByRole("button", { name: INACTIVE_RECALCULATE })).not.toBeInTheDocument();
    }
  });

  it("warns, rather than reporting success, when no calculation of the type ran (#1487)", async () => {
    mockApi.on("post", "/calculations/recalculate/Application", NOTHING_RAN_REPORT);
    const { user } = await renderPage();

    await user.click(within(rowOf("Doubled cost")).getByRole("button", { name: "Recalculate all" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveClass("MuiAlert-standardWarning");
    expect(alert).toHaveTextContent(
      "Application: Nothing was recalculated: no calculation for this card type is active. " +
        "Switch one on with the Active toggle first.",
    );
    // "0 succeeded, 0 failed" is what read as a run that had worked.
    expect(alert).not.toHaveTextContent("Processed");
    expect(within(alert).queryByRole("button", { name: "View details" })).not.toBeInTheDocument();
  });

  it("says a type has no cards when a run found none", async () => {
    mockApi.on("post", "/calculations/recalculate/Application", {
      ...NOTHING_RAN_REPORT,
      cards_processed: 0,
    });
    const { user } = await renderPage();

    await user.click(within(rowOf("Doubled cost")).getByRole("button", { name: "Recalculate all" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveClass("MuiAlert-standardInfo");
    expect(alert).toHaveTextContent(
      "Application: Nothing to recalculate: this card type has no active cards.",
    );
    expect(alert).not.toHaveTextContent("Processed");
    expect(within(alert).queryByRole("button", { name: "View details" })).not.toBeInTheDocument();
  });

  it("reports a failed run as an error without a details button", async () => {
    mockApi.fail("post", "/calculations/recalculate/Ghost");
    const { user } = await renderPage();

    await user.click(within(rowOf("Orphan")).getByRole("button", { name: "Recalculate all" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveClass("MuiAlert-standardError");
    expect(alert).toHaveTextContent("Ghost:");
    expect(alert).toHaveTextContent("Error: ApiError: POST /calculations/recalculate/Ghost failed");
    expect(within(alert).queryByRole("button", { name: "View details" })).not.toBeInTheDocument();
    // The list is not re-read after a failed run.
    expect(mockApi.callsOf("get", "/calculations")).toHaveLength(1);

    await user.click(within(alert).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });
});

// ---------------------------------------------------------------------------
// Edit dialog
// ---------------------------------------------------------------------------

describe("CalculationsAdmin edit dialog", () => {
  it("creates a calculation: required-field guard, eligible targets, every control, validate, save", async () => {
    mockApi.on("post", "/calculations/validate", {
      valid: true,
      preview_result: 42,
      warnings: ["Formula references no relation"],
    });
    mockApi.on("post", "/calculations", { ...COST_CALC, id: "calc-9" });
    const { user } = await renderPage();

    const dialog = await openNewDialog(user);
    expect(within(dialog).getByText("New Calculation")).toBeInTheDocument();
    // Nothing to validate yet, and nothing to reference either.
    expect(within(dialog).getByRole("button", { name: "Validate" })).toBeDisabled();
    expect(within(dialog).queryByText("Available Fields (data.<fieldKey>)")).not.toBeInTheDocument();
    expect(within(dialog).queryByText("Relation Types")).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    expect(
      within(dialog).getByText("Name, target type, target field, and formula are required."),
    ).toBeInTheDocument();
    expect(mockApi.callsOf("post")).toHaveLength(0);

    await user.type(within(dialog).getByRole("textbox", { name: /^Name/ }), "Margin");
    await user.type(within(dialog).getByRole("textbox", { name: "Description" }), "Cost × 2");

    const [typeSelect, fieldSelect] = within(dialog).getAllByRole("combobox");
    expect(fieldSelect).toHaveAttribute("aria-disabled", "true");
    await user.click(typeSelect);
    let listbox = await screen.findByRole("listbox");
    expect(within(listbox).queryByRole("option", { name: "Secret" })).not.toBeInTheDocument();
    await user.click(within(listbox).getByRole("option", { name: "Application" }));
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());

    // Only number / cost / percentage / text / single_select / boolean fields may be targets.
    await user.click(fieldSelect);
    listbox = await screen.findByRole("listbox");
    const offered = within(listbox)
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(offered).toEqual([
      "Alias (text)",
      "Business Criticality (single_select)",
      "Total Annual Cost (cost)",
      "Cloud Hosted (boolean)",
      "Test Coverage (percentage)",
      "Vendor Score (number)",
    ]);
    await user.click(within(listbox).getByRole("option", { name: "Total Annual Cost (cost)" }));
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());

    const order = within(dialog).getByRole("spinbutton", { name: "Execution Order" });
    expect(order).toHaveValue(0);
    await user.clear(order);
    await user.type(order, "5");
    expect(order).toHaveValue(5);

    const blanks = within(dialog).getByRole("checkbox", { name: "Treat blank numbers as zero" });
    expect(blanks).not.toBeChecked();
    await user.click(blanks);
    expect(blanks).toBeChecked();

    const nightly = within(dialog).getByRole("checkbox", { name: "Recalculate every night" });
    expect(nightly).not.toBeChecked();
    expect(
      within(dialog).getByText(/^Re-runs this calculation once a day on every active card/),
    ).toBeInTheDocument();
    await user.click(nightly);
    expect(nightly).toBeChecked();

    await user.type(editorTextarea(), "data.costTotalAnnual * 2");
    expect(editorTextarea()).toHaveValue("data.costTotalAnnual * 2");

    await user.click(within(dialog).getByRole("button", { name: "Validate" }));
    expect(await within(dialog).findByText("Valid")).toBeInTheDocument();
    expect(within(dialog).getByText("Preview: 42")).toBeInTheDocument();
    expect(within(dialog).getByText("Formula references no relation")).toBeInTheDocument();
    expect(mockApi.callsOf("post", "/calculations/validate")[0].body).toEqual({
      formula: "data.costTotalAnnual * 2",
      target_type_key: "Application",
      recalculate_daily: true,
    });

    await user.click(within(dialog).getByRole("button", { name: "Create" }));
    await waitFor(() => expect(mockApi.callsOf("post", "/calculations")).toHaveLength(1));
    expect(mockApi.callsOf("post", "/calculations")[0].body).toEqual({
      name: "Margin",
      description: "Cost × 2",
      target_type_key: "Application",
      target_field_key: "costTotalAnnual",
      formula: "data.costTotalAnnual * 2",
      execution_order: 5,
      blanks_as_zero: true,
      recalculate_daily: true,
    });
    expect(invalidateCalculatedFields).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockApi.callsOf("get", "/calculations")).toHaveLength(2));
    await expectNoDialog();
  });

  it("edits an existing calculation and resets the form for the next new one", async () => {
    mockApi.on("patch", "/calculations/calc-1", COST_CALC);
    const { user } = await renderPage();

    const dialog = await openEditDialog(user, "Doubled cost");
    expect(within(dialog).getByText("Edit Calculation")).toBeInTheDocument();
    const name = within(dialog).getByRole("textbox", { name: /^Name/ });
    expect(name).toHaveValue("Doubled cost");
    expect(within(dialog).getByRole("textbox", { name: "Description" })).toHaveValue(
      "See https://example.com/docs",
    );
    const [typeSelect, fieldSelect] = within(dialog).getAllByRole("combobox");
    expect(typeSelect).toHaveTextContent("Application");
    expect(fieldSelect).toHaveTextContent("Total Annual Cost (cost)");
    expect(within(dialog).getByRole("spinbutton", { name: "Execution Order" })).toHaveValue(1);
    expect(within(dialog).getByRole("checkbox", { name: "Treat blank numbers as zero" })).toBeChecked();
    expect(within(dialog).getByRole("checkbox", { name: "Recalculate every night" })).not.toBeChecked();
    expect(editorTextarea()).toHaveValue("data.costTotalAnnual * 2");

    await user.clear(name);
    await user.type(name, "Tripled cost");
    await user.clear(within(dialog).getByRole("textbox", { name: "Description" }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(mockApi.callsOf("patch", "/calculations/calc-1")).toHaveLength(1));
    expect(mockApi.callsOf("patch", "/calculations/calc-1")[0].body).toEqual({
      name: "Tripled cost",
      description: null,
      target_type_key: "Application",
      target_field_key: "costTotalAnnual",
      formula: "data.costTotalAnnual * 2",
      execution_order: 1,
      blanks_as_zero: true,
      recalculate_daily: false,
    });
    expect(invalidateCalculatedFields).toHaveBeenCalledTimes(1);
    await expectNoDialog();

    // Opening "New" afterwards starts from a blank form, not the edited one.
    const fresh = await openNewDialog(user);
    expect(within(fresh).getByText("New Calculation")).toBeInTheDocument();
    expect(within(fresh).getByRole("textbox", { name: /^Name/ })).toHaveValue("");
    expect(within(fresh).getByRole("spinbutton", { name: "Execution Order" })).toHaveValue(0);
    expect(within(fresh).getByRole("checkbox", { name: "Treat blank numbers as zero" })).not.toBeChecked();
    expect(within(fresh).getByRole("checkbox", { name: "Recalculate every night" })).not.toBeChecked();
    expect(editorTextarea()).toHaveValue("");
  });

  it("opens a nightly calculation with the switch on, and saves it switched off", async () => {
    mockApi.on("patch", "/calculations/calc-2", LICENSE_CALC);
    const { user } = await renderPage();
    const dialog = await openEditDialog(user, "License total");

    const nightly = within(dialog).getByRole("checkbox", { name: "Recalculate every night" });
    expect(nightly).toBeChecked();
    // The other switch is independent of it.
    expect(within(dialog).getByRole("checkbox", { name: "Treat blank numbers as zero" })).not.toBeChecked();
    await user.click(nightly);
    expect(nightly).not.toBeChecked();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(mockApi.callsOf("patch", "/calculations/calc-2")).toHaveLength(1));
    expect(mockApi.callsOf("patch", "/calculations/calc-2")[0].body).toEqual({
      name: "License total",
      description: null,
      target_type_key: "ITComponent",
      target_field_key: "licenseCost",
      formula: "1",
      execution_order: 2,
      blanks_as_zero: false,
      recalculate_daily: false,
    });
  });

  it("validates with the nightly switch as the dialog has it, and a change of the switch discards the verdict", async () => {
    mockApi.on("post", "/calculations/validate", { valid: true, preview_result: 3, warnings: [] });
    const { user } = await renderPage();
    const dialog = await openEditDialog(user, "Doubled cost");

    await user.click(within(dialog).getByRole("button", { name: "Validate" }));
    expect(await within(dialog).findByText("Valid")).toBeInTheDocument();
    expect(mockApi.callsOf("post", "/calculations/validate")[0].body).toEqual({
      formula: "data.costTotalAnnual * 2",
      target_type_key: "Application",
      recalculate_daily: false,
    });

    // The warnings depend on the switch, so the verdict shown is no longer the one for this form.
    await user.click(within(dialog).getByRole("checkbox", { name: "Recalculate every night" }));
    expect(within(dialog).queryByText("Valid")).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Validate" }));
    expect(await within(dialog).findByText("Valid")).toBeInTheDocument();
    expect(mockApi.callsOf("post", "/calculations/validate")[1].body).toEqual({
      formula: "data.costTotalAnnual * 2",
      target_type_key: "Application",
      recalculate_daily: true,
    });
  });

  it("changing the target type clears the target field", async () => {
    const { user } = await renderPage();
    const dialog = await openEditDialog(user, "Doubled cost");
    const [typeSelect, fieldSelect] = within(dialog).getAllByRole("combobox");

    await pickOption(user, typeSelect, "IT Component");
    expect(fieldSelect).not.toHaveTextContent("Total Annual Cost");
    await user.click(fieldSelect);
    const listbox = await screen.findByRole("listbox");
    expect(within(listbox).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Version (text)",
      "License Cost (cost)",
    ]);
  });

  it("shows the backend's validation error, and a failed request as invalid", async () => {
    mockApi.on("post", "/calculations/validate", { valid: false, error: "Unknown field 'foo'" });
    const { user } = await renderPage();
    const dialog = await openEditDialog(user, "Doubled cost");

    await user.click(within(dialog).getByRole("button", { name: "Validate" }));
    expect(await within(dialog).findByText("Invalid")).toBeInTheDocument();
    expect(within(dialog).getByText("Unknown field 'foo'")).toBeInTheDocument();

    // Editing the formula discards the previous verdict.
    await user.type(editorTextarea(), "1");
    expect(within(dialog).queryByText("Invalid")).not.toBeInTheDocument();

    mockApi.fail("post", "/calculations/validate", 500, "boom");
    await user.click(within(dialog).getByRole("button", { name: "Validate" }));
    expect(await within(dialog).findByText("Invalid")).toBeInTheDocument();
    expect(
      within(dialog).getByText("ApiError: POST /calculations/validate failed"),
    ).toBeInTheDocument();
  });

  it("keeps the dialog open and shows the error when saving fails", async () => {
    mockApi.fail("patch", "/calculations/calc-1", 422, "bad formula");
    const { user } = await renderPage();
    const dialog = await openEditDialog(user, "Doubled cost");

    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(
      await within(dialog).findByText("ApiError: PATCH /calculations/calc-1 failed"),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(invalidateCalculatedFields).not.toHaveBeenCalled();
  });

  it("cancels without saving", async () => {
    const { user } = await renderPage();
    const dialog = await openEditDialog(user, "License total");

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await expectNoDialog();
    expect(mockApi.callsOf("patch")).toHaveLength(0);
    expect(mockApi.callsOf("post")).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Formula editor — autocomplete
// ---------------------------------------------------------------------------

describe("FormulaEditor suggestions", () => {
  it("suggests context variables after two characters, inserts with Enter, then lists the type's fields after data.", async () => {
    const { user } = await renderPage();
    await openEditorFor(user);
    const textarea = editorTextarea();

    await user.type(textarea, "d");
    await waitFor(() => expect(screen.queryByText(INSERT_HINT)).not.toBeInTheDocument());
    await user.type(textarea, "a");
    let list = await suggestionList();
    expect(list.getByText("data")).toBeInTheDocument();
    expect(list.getByText("Card fields object")).toBeInTheDocument();

    await user.keyboard("{Enter}");
    expect(textarea).toHaveValue("data");
    await waitFor(() => expect(screen.queryByText(INSERT_HINT)).not.toBeInTheDocument());

    await user.clear(textarea);
    await user.type(textarea, "data.");
    list = await suggestionList();
    expect(list.getByText("Card name (text)")).toBeInTheDocument();
    // The chosen type's own fields, labelled from the metamodel.
    expect(list.getByText("Total Annual Cost (cost)")).toBeInTheDocument();
    expect(list.getByText("Alias (text)")).toBeInTheDocument();
    expect(list.getAllByText("Business Information").length).toBeGreaterThan(0);

    await user.type(textarea, "cost");
    await waitFor(() => expect(screen.queryByText("Card name (text)")).not.toBeInTheDocument());
    list = await suggestionList();
    expect(list.getByText("costTotalAnnual")).toBeInTheDocument();

    await user.keyboard("{Tab}");
    expect(textarea).toHaveValue("data.costTotalAnnual");
    expect(textarea).toHaveFocus();
  });

  it("describes the functions in the new language after a language change", async () => {
    const { user } = await renderPage();
    await openEditorFor(user);
    const textarea = editorTextarea();
    try {
      await act(async () => {
        await i18n.changeLanguage("de");
      });
      await user.type(textarea, "TODA");
      expect(
        await screen.findByText(`TODAY() — ${adminDe["calculations.fnToday"]}`),
      ).toBeInTheDocument();
    } finally {
      await act(async () => {
        await i18n.changeLanguage("en");
      });
    }
  });

  // Regression (2.157.0): `applySuggestion` used to set a flag meant to swallow
  // an onChange echo the editor never sends (react-simple-code-editor only
  // calls `onValueChange` on a real input event), so the flag survived until
  // the user's NEXT keystroke and swallowed that one instead: typing "." right
  // after accepting "data" showed no field list until a second character.
  it("lists the fields as soon as a dot follows an accepted suggestion", async () => {
    const { user } = await renderPage();
    await openEditorFor(user);
    const textarea = editorTextarea();

    await user.type(textarea, "da");
    await suggestionList();
    await user.keyboard("{Enter}");
    expect(textarea).toHaveValue("data");

    await user.type(textarea, ".");
    const list = await suggestionList();
    expect(list.getByText("Card name (text)")).toBeInTheDocument();
  });

  it("lists relation keys after relations. and relation_count., PPM measures after ppm., nothing deeper", async () => {
    const { user } = await renderPage();
    await openEditorFor(user);
    const textarea = editorTextarea();

    await user.type(textarea, "relations.");
    let list = await suggestionList();
    expect(list.getByText("uses (Application → ITComponent)")).toBeInTheDocument();
    expect(list.getByText("relAppToBC")).toBeInTheDocument();
    expect(list.getByText("relAppToApp")).toBeInTheDocument();
    expect(list.queryByText("relProviderToITC")).not.toBeInTheDocument();

    await user.type(textarea, "relAppToITC.");
    await waitFor(() => expect(screen.queryByText(INSERT_HINT)).not.toBeInTheDocument());

    await user.clear(textarea);
    await user.type(textarea, "relation_count.relAppToB");
    list = await suggestionList();
    expect(list.getByText("relAppToBC")).toBeInTheDocument();
    expect(list.getByText("supports (Application → BusinessCapability)")).toBeInTheDocument();
    expect(list.queryByText("relAppToITC")).not.toBeInTheDocument();
    expect(list.queryByText("relAppToApp")).not.toBeInTheDocument();

    await user.clear(textarea);
    await user.type(textarea, "ppm.");
    list = await suggestionList();
    expect(list.getByText("Planned budget (capex)")).toBeInTheDocument();
    expect(list.getByText("Amounts per fiscal year (list)")).toBeInTheDocument();
    // Only the first twenty are listed after a bare dot.
    expect(list.getByText("tasksTodo")).toBeInTheDocument();
    expect(list.queryByText("tasksInProgress")).not.toBeInTheDocument();

    await user.type(textarea, "risk");
    await waitFor(() => expect(screen.queryByText("tasksTodo")).not.toBeInTheDocument());
    list = await suggestionList();
    expect(list.getByText("riskScoreMax")).toBeInTheDocument();
    expect(list.getAllByText("PPM risks — all, open, and the highest risk score")).toHaveLength(3);
    // Four multi-segment paths typed keystroke by keystroke take ~6 s on their
    // own, so the global 15 s is too tight on a loaded CI shard.
  }, 30_000);

  it("lists the five lifecycle dates after data.lifecycle. and inserts the picked one", async () => {
    const { user } = await renderPage();
    await openEditorFor(user);
    const textarea = editorTextarea();

    await user.type(textarea, "DAYS_BETWEEN(TODAY(), data.lifecycle.");
    let list = await suggestionList();
    // Every phase, by its key, with the label a card shows for it.
    for (const [key, label] of [
      ["plan", "Plan (date)"],
      ["phaseIn", "Phase In (date)"],
      ["active", "Active (date)"],
      ["phaseOut", "Phase Out (date)"],
      ["endOfLife", "End of Life (date)"],
    ]) {
      expect(list.getByText(key)).toBeInTheDocument();
      expect(list.getByText(label)).toBeInTheDocument();
    }
    // Each is filed under its own heading, as the card's fields are under theirs.
    expect(list.getAllByText("Lifecycle")).toHaveLength(5);
    // The card's own fields belong to data., not to data.lifecycle.
    expect(list.queryByText("Total Annual Cost (cost)")).not.toBeInTheDocument();

    await user.type(textarea, "end");
    await waitFor(() => expect(screen.queryByText("Plan (date)")).not.toBeInTheDocument());
    list = await suggestionList();
    expect(list.getByText("End of Life (date)")).toBeInTheDocument();
    await user.keyboard("{Tab}");
    expect(textarea).toHaveValue("DAYS_BETWEEN(TODAY(), data.lifecycle.endOfLife");

    // Nothing is offered one level deeper.
    await user.type(textarea, ".");
    await waitFor(() => expect(screen.queryByText(INSERT_HINT)).not.toBeInTheDocument());
  }, 30_000);

  it("offers EARLIEST and LATEST among the functions", async () => {
    const { user } = await renderPage();
    await openEditorFor(user);
    const textarea = editorTextarea();

    await user.type(textarea, "EARL");
    const earliest = await screen.findByText(
      "EARLIEST(list) — Earliest date in a list; empty when the list has no date",
    );
    fireEvent.mouseDown(earliest);
    expect(textarea).toHaveValue("EARLIEST(");
    await waitFor(() => expect(screen.queryByText(INSERT_HINT)).not.toBeInTheDocument());

    await user.clear(textarea);
    await user.type(textarea, "LATE");
    expect(
      await screen.findByText("LATEST(list) — Latest date in a list; empty when the list has no date"),
    ).toBeInTheDocument();
  });

  it("navigates with the arrow keys, clamping at both ends", async () => {
    const { user } = await renderPage();
    await openEditorFor(user);
    const textarea = editorTextarea();

    await user.type(textarea, "su");
    expect(await screen.findByText("SUM(list) — Sum numbers")).toBeInTheDocument();
    expect(screen.getByText("Python sum()")).toBeInTheDocument();

    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{Enter}");
    expect(textarea).toHaveValue("sum(");

    await user.clear(textarea);
    await user.type(textarea, "su");
    expect(await screen.findByText("Python sum()")).toBeInTheDocument();
    await user.keyboard("{ArrowDown}{ArrowUp}{ArrowUp}{Enter}");
    expect(textarea).toHaveValue("SUM(");
  });

  it("inserts a suggestion on mouse down and closes the list 200 ms after blur", async () => {
    const { user } = await renderPage();
    await openEditorFor(user);
    const textarea = editorTextarea();

    await user.type(textarea, "COA");
    const item = await screen.findByText("COALESCE(v1, v2, ...) — First non-null");
    fireEvent.mouseDown(item);
    expect(textarea).toHaveValue("COALESCE(");
    await waitFor(() => expect(screen.queryByText(INSERT_HINT)).not.toBeInTheDocument());

    // The two date functions are offered like the others; TODAY takes no argument.
    await user.type(textarea, "TOD");
    const today = await screen.findByText("TODAY() — Today's date (UTC), as a date field stores it");
    fireEvent.mouseDown(today);
    expect(textarea).toHaveValue("COALESCE(TODAY(");
    await waitFor(() => expect(screen.queryByText(INSERT_HINT)).not.toBeInTheDocument());
    await user.type(textarea, "), DAYS_");
    const between = await screen.findByText(
      "DAYS_BETWEEN(start, end) — Whole days from start to end; empty when either is not a date",
    );
    fireEvent.mouseDown(between);
    expect(textarea).toHaveValue("COALESCE(TODAY(), DAYS_BETWEEN(");
    await waitFor(() => expect(screen.queryByText(INSERT_HINT)).not.toBeInTheDocument());

    // … and the three parts of a date.
    await user.type(textarea, "YEA");
    const year = await screen.findByText("YEAR(date) — Year of a date; empty when it is not a date");
    fireEvent.mouseDown(year);
    expect(textarea).toHaveValue("COALESCE(TODAY(), DAYS_BETWEEN(YEAR(");
    await waitFor(() => expect(screen.queryByText(INSERT_HINT)).not.toBeInTheDocument());
    await user.type(textarea, "MON");
    expect(
      await screen.findByText("MONTH(date) — Month of a date (1-12); empty when it is not a date"),
    ).toBeInTheDocument();
    await user.clear(textarea);
    await user.type(textarea, "DAY");
    expect(
      await screen.findByText(
        "DAY(date) — Day of the month of a date (1-31); empty when it is not a date",
      ),
    ).toBeInTheDocument();
    // DAYS_BETWEEN starts with the same letters and is offered beside it.
    expect(
      screen.getByText(
        "DAYS_BETWEEN(start, end) — Whole days from start to end; empty when either is not a date",
      ),
    ).toBeInTheDocument();
    await user.clear(textarea);
    await waitFor(() => expect(screen.queryByText(INSERT_HINT)).not.toBeInTheDocument());

    await user.type(textarea, "da");
    expect(await screen.findByText("Card fields object")).toBeInTheDocument();
    fireEvent.blur(textarea);
    expect(screen.getByText("Card fields object")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Card fields object")).not.toBeInTheDocument());
  });

  it("shows nothing for a short or unmatched token and ignores navigation keys then", async () => {
    const { user } = await renderPage();
    await openEditorFor(user);
    const textarea = editorTextarea();

    await user.type(textarea, "x");
    await user.keyboard("{ArrowDown}{ArrowUp}");
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(INSERT_HINT)).not.toBeInTheDocument();

    await user.type(textarea, "zq");
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(INSERT_HINT)).not.toBeInTheDocument();
    expect(textarea).toHaveValue("xzq");
  });

  it("dismisses the suggestions on Escape", async () => {
    const { user } = await renderPage();
    await openEditorFor(user);
    const textarea = editorTextarea();

    await user.type(textarea, "da");
    expect(await screen.findByText("Card fields object")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText("Card fields object")).not.toBeInTheDocument());
    expect(textarea).toHaveValue("da");
  });

  // Regression (2.157.0): the hint says "Esc to dismiss", but the Escape keydown
  // was not stopped from bubbling, so MUI's Dialog also handled it as
  // "escapeKeyDown" and closed the whole edit dialog, discarding the form.
  it("keeps the edit dialog open when Escape only dismisses the suggestions", async () => {
    const { user } = await renderPage();
    await openEditorFor(user);
    const textarea = editorTextarea();

    await user.type(textarea, "da");
    expect(await screen.findByText("Card fields object")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText("Card fields object")).not.toBeInTheDocument());

    await new Promise((r) => setTimeout(r, 400));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(editorTextarea()).toHaveValue("da");
  });
});

// ---------------------------------------------------------------------------
// Formula editor — highlighter
// ---------------------------------------------------------------------------

describe("FormulaEditor highlighter", () => {
  it("marks builtins, functions, context, properties, strings, numbers, keywords, constants, comments and punctuation", async () => {
    const { user } = await renderPage();
    await openEditorFor(user);

    const formula = [
      'len(data.name) # trailing',
      "# full comment",
      "\"a#b\" + 'it\\'s' >= 12.5 and None",
      "IF(x, children_count) < 3",
      "1 @",
    ].join("\n");
    fireEvent.change(editorTextarea(), { target: { value: formula } });
    expect(editorTextarea()).toHaveValue(formula);

    const html = editorHighlight();
    expect(html).toContain('<span class="hl-builtin">len</span><span class="hl-punct">(</span>');
    expect(html).toContain(
      '<span class="hl-context">data</span><span class="hl-punct">.</span><span class="hl-property">name</span>',
    );
    expect(html).toContain('<span class="hl-comment"># trailing</span>');
    expect(html).toContain('<span class="hl-comment"># full comment</span>');
    // A hash inside a string is not a comment, and an escaped quote does not end one.
    expect(html).toContain('<span class="hl-string">"a#b"</span>');
    expect(html).toContain("<span class=\"hl-string\">'it\\'s'</span>");
    expect(html).toContain('<span class="hl-punct">&gt;=</span>');
    expect(html).toContain('<span class="hl-number">12.5</span>');
    expect(html).toContain('<span class="hl-keyword">and</span>');
    expect(html).toContain('<span class="hl-constant">None</span>');
    expect(html).toContain('<span class="hl-function">IF</span>');
    expect(html).toContain('<span class="hl-context">children_count</span>');
    expect(html).toContain('<span class="hl-punct">&lt;</span>');
    // Text that matches no token is escaped and kept in place.
    expect(html).toContain('<span class="hl-number">1</span> @');
    // The gutter counts the lines.
    const gutter = editorTextarea().parentElement?.parentElement?.previousElementSibling;
    expect(gutter?.textContent).toBe("12345");
  });
});

// ---------------------------------------------------------------------------
// Formula reference
// ---------------------------------------------------------------------------

describe("FormulaReference", () => {
  it("lists the chosen type's fields, its relation types, the context variables, the functions and the examples", async () => {
    const { user } = await renderPage();
    const dialog = await openEditorFor(user);

    await user.click(within(dialog).getByRole("button", { name: /^Formula Reference/ }));

    expect(within(dialog).getByText("Available Fields (data.<fieldKey>)")).toBeInTheDocument();
    expect(within(dialog).getByText("data.costTotalAnnual")).toBeInTheDocument();
    expect(within(dialog).getByTitle("Total Annual Cost (cost)")).toBeInTheDocument();
    expect(within(dialog).getByText("data.vendorScore")).toBeInTheDocument();
    // The card's five lifecycle dates are fields too, titled as a card labels them.
    for (const [phase, label] of [
      ["plan", "Plan"],
      ["phaseIn", "Phase In"],
      ["active", "Active"],
      ["phaseOut", "Phase Out"],
      ["endOfLife", "End of Life"],
    ]) {
      expect(within(dialog).getByTitle(`${label} (date)`)).toHaveTextContent(
        `data.lifecycle.${phase}`,
      );
    }

    expect(within(dialog).getByText("Relation Types")).toBeInTheDocument();
    expect(within(dialog).getByText("relations.relAppToITC")).toBeInTheDocument();
    expect(within(dialog).getByTitle("uses (Application → ITComponent)")).toBeInTheDocument();
    expect(within(dialog).getByText("relations.relAppToApp")).toBeInTheDocument();
    expect(within(dialog).queryByText("relations.relProviderToITC")).not.toBeInTheDocument();
    expect(within(dialog).getByText("Also: relation_count.<key>")).toBeInTheDocument();

    expect(within(dialog).getByText("Context Variables")).toBeInTheDocument();
    expect(within(dialog).getByText("Depth in the hierarchy (1 = root)")).toBeInTheDocument();
    expect(within(dialog).getByText("The parent card, or None for a root card")).toBeInTheDocument();
    // Lifecycle dates of the cards around this one, and of the relations themselves.
    for (const [name, desc] of [
      [
        "parent.lifecycle.<phase>",
        "A lifecycle date of the parent card: plan, phaseIn, active, phaseOut or endOfLife",
      ],
      [
        'PLUCK(relations.<key>, "lifecycle.<phase>")',
        "The same lifecycle date of every related card (also works on children)",
      ],
      [
        'PLUCK(relations.<key>, "rel_lifecycle.<phase>")',
        "A date of the relation itself, for the relations in effect today",
      ],
    ]) {
      expect(within(dialog).getByText(name)).toBeInTheDocument();
      expect(within(dialog).getByText(desc)).toBeInTheDocument();
    }

    expect(within(dialog).getByText("Built-in Functions")).toBeInTheDocument();
    expect(within(dialog).getByText("COALESCE(v1, v2, ...)")).toBeInTheDocument();
    expect(within(dialog).getByText("First non-null value")).toBeInTheDocument();
    expect(within(dialog).getByText("TODAY()")).toBeInTheDocument();
    expect(within(dialog).getByText("Today's date (UTC), as a date field stores it")).toBeInTheDocument();
    expect(within(dialog).getByText("DAYS_BETWEEN(start, end)")).toBeInTheDocument();
    expect(
      within(dialog).getByText("Whole days from start to end; empty when either is not a date"),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("YEAR(date) / MONTH(date) / DAY(date)")).toBeInTheDocument();
    expect(
      within(dialog).getByText("Year, month (1-12) or day of the month (1-31) of a date"),
    ).toBeInTheDocument();

    expect(within(dialog).getByText("Example Formulas")).toBeInTheDocument();
    const example = within(dialog).getByText("Example Formulas").parentElement?.querySelector("pre");
    expect(example?.innerHTML).toContain('<span class="hl-comment"># Total Budget</span>');
    expect(example?.innerHTML).toContain('<span class="hl-function">MAP_SCORE</span>');
    // The days-left example, with both date functions highlighted as functions.
    expect(example?.textContent).toContain("DAYS_BETWEEN(TODAY(), data.endDate)");
    expect(example?.innerHTML).toContain('<span class="hl-function">DAYS_BETWEEN</span>');
    expect(example?.innerHTML).toContain('<span class="hl-function">TODAY</span>');
    expect(example?.textContent).toContain("YEAR(data.endDate) == YEAR(TODAY())");
    expect(example?.innerHTML).toContain('<span class="hl-function">YEAR</span>');
    expect(within(dialog).getByText("EARLIEST(list) / LATEST(list)")).toBeInTheDocument();
    expect(
      within(dialog).getByText("Earliest / latest date in a list; blanks are skipped"),
    ).toBeInTheDocument();
    expect(example?.textContent).toContain(
      'EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife"))',
    );
    expect(example?.innerHTML).toContain('<span class="hl-function">EARLIEST</span>');
  });

  it("builds the TIME Model example on the built-in suitability fields, so it saves on a stock install", async () => {
    const { user } = await renderPage();
    const dialog = await openEditorFor(user);

    await user.click(within(dialog).getByRole("button", { name: /^Formula Reference/ }));

    const text =
      within(dialog).getByText("Example Formulas").parentElement?.querySelector("pre")?.textContent ?? "";
    expect(text).toContain("# Target: Application → TIME Model.");
    expect(text).toContain(
      'ff = MAP_SCORE(data.functionalSuitability, {"perfect": 4, "appropriate": 3, "insufficient": 2, "unreasonable": 1})',
    );
    expect(text).toContain(
      'tf = MAP_SCORE(data.technicalSuitability, {"fullyAppropriate": 4, "adequate": 3, "unreasonable": 2, "inappropriate": 1})',
    );
    expect(text).toContain(
      'IF(ff is None or tf is None, None, IF(ff >= 2.5, IF(tf >= 2.5, "invest", "migrate"), IF(tf >= 2.5, "tolerate", "eliminate")))',
    );
    // The previous example read two fields no built-in type has, so the backend refused to save it.
    expect(text).not.toContain("businessFit");
    expect(text).not.toContain("technicalFit");
  });
});

// ---------------------------------------------------------------------------
// Test dialog
// ---------------------------------------------------------------------------

describe("TestDialog", () => {
  it("searches after two characters with a debounce, runs the test on the picked card and clears", async () => {
    mockApi.on(
      "get",
      /^\/cards\?/,
      cardPage(CARDS.filter((c) => c.type === "Application" && c.name.startsWith("ERP"))),
    );
    mockApi.on("post", "/calculations/calc-1/test", {
      success: true,
      computed_value: 500000,
      card_name: "ERP Core",
    });
    const { user } = await renderPage();

    await user.click(within(rowOf("Doubled cost")).getByRole("button", { name: "Test with card" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Test Calculation: Doubled cost")).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "Search for a Application to test this formula against. The result will not be saved.",
      ),
    ).toBeInTheDocument();
    const testButton = within(dialog).getByRole("button", { name: "Test" });
    expect(testButton).toBeDisabled();

    const input = within(dialog).getByRole("combobox", { name: "Search Application" });
    expect(input).toHaveAttribute("placeholder", "Type a application name...");

    await user.type(input, "E");
    expect(await screen.findByText("Type to search...")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 400));
    expect(mockApi.callsOf("get", /^\/cards/)).toHaveLength(0);

    await user.type(input, "R");
    await waitFor(() => expect(mockApi.callsOf("get", /^\/cards/)).toHaveLength(1));
    expect(mockApi.callsOf("get", /^\/cards/)[0].path).toBe(
      "/cards?type=Application&search=ER&page_size=15",
    );
    const listbox = await screen.findByRole("listbox");
    expect(within(listbox).getByText("ERP Core")).toBeInTheDocument();
    expect(within(listbox).getByText("Business Application")).toBeInTheDocument();
    expect(within(listbox).getByText("ERP Legacy")).toBeInTheDocument();

    await user.click(within(listbox).getByText("ERP Core"));
    expect(input).toHaveValue("ERP Core");
    expect(testButton).toBeEnabled();

    // Reopening marks the picked card as selected, matched by id.
    await user.click(within(dialog).getByTitle("Open"));
    const reopened = await screen.findByRole("listbox");
    expect(within(reopened).getByRole("option", { name: /ERP Core/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(within(reopened).getByRole("option", { name: /ERP Legacy/ })).toHaveAttribute(
      "aria-selected",
      "false",
    );
    await user.click(within(dialog).getByTitle("Close"));
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());

    await user.click(testButton);
    expect(await within(dialog).findByText(/Computed value for "ERP Core":/)).toBeInTheDocument();
    expect(within(dialog).getByText("500000")).toBeInTheDocument();
    expect(mockApi.callsOf("post", "/calculations/calc-1/test")[0].body).toEqual({
      card_id: CARD_IDS.erp,
    });

    await user.click(within(dialog).getByTitle("Clear"));
    expect(input).toHaveValue("");
    expect(testButton).toBeDisabled();
    await waitFor(() => expect(within(dialog).queryByText("500000")).not.toBeInTheDocument());

    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    await expectNoDialog();
  });

  it("shows the backend's failure, a thrown request, and an empty search", async () => {
    mockApi.on("get", /^\/cards\?/, cardPage([CARDS[4]]));
    mockApi.on("post", "/calculations/calc-1/test", { success: false, error: "division by zero" });
    const { user } = await renderPage();

    await user.click(within(rowOf("Doubled cost")).getByRole("button", { name: "Test with card" }));
    const dialog = screen.getByRole("dialog");
    const input = within(dialog).getByRole("combobox");

    await user.type(input, "ERP");
    await user.click(await screen.findByText("ERP Core"));
    await user.click(within(dialog).getByRole("button", { name: "Test" }));
    expect(await within(dialog).findByText("division by zero")).toBeInTheDocument();

    mockApi.fail("post", "/calculations/calc-1/test", 500, "boom");
    await user.click(within(dialog).getByRole("button", { name: "Test" }));
    expect(
      await within(dialog).findByText("ApiError: POST /calculations/calc-1/test failed"),
    ).toBeInTheDocument();

    // A failed search is an empty list, not a crash.
    mockApi.fail("get", /^\/cards\?/, 500, "boom");
    await user.clear(input);
    await user.type(input, "ZZ");
    expect(await screen.findByText("No cards found")).toBeInTheDocument();
    expect(mockApi.callsOf("get", /^\/cards\?/).at(-1)?.path).toContain("search=ZZ");
  });

  it("falls back to the raw type key when the metamodel does not know the type", async () => {
    const { user } = await renderPage();
    await user.click(within(rowOf("Orphan")).getByRole("button", { name: "Test with card" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Test Calculation: Orphan")).toBeInTheDocument();
    expect(
      within(dialog).getByText("Search for a Ghost to test this formula against. The result will not be saved."),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("combobox", { name: "Search Ghost" })).toBeInTheDocument();
  });
});
