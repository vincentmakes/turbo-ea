/**
 * The inventory's Excel import dialog, driven with real workbooks: a file is
 * built with the vendored `xlsx`, handed to the hidden file input (or dropped
 * on the zone), parsed and validated by the real `excelImport` pipeline
 * against the kit's fixed inventory, and then applied through the scripted API
 * client. The four steps — upload, report, progress, done — are each pinned
 * with the strings the user reads and the calls the server receives.
 */
import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";
import { act, screen, within, fireEvent, waitFor } from "@testing-library/react";
import * as XLSX from "xlsx";

vi.mock("@/api/client", () => import("@/test/apiMock").then((m) => m.apiClientModule()));
vi.mock("@/hooks/useCalculatedFields", () =>
  import("@/test/hooks").then((m) => m.useCalculatedFieldsModule()),
);

import { mockApi } from "@/test/apiMock";
import { STATUS_COLORS } from "@/theme/tokens";
import { hookState } from "@/test/hooks";
import { renderWithProviders, userWith, wrapWithProviders } from "@/test/render";
import {
  CARDS,
  CARD_IDS,
  CARD_TYPES,
  RELATION_TYPES,
  TAG_GROUPS,
  USERS,
  makeField,
  makeSection,
} from "@/test/fixtures/metamodel";
import type { Card, User } from "@/types";
import ImportDialog from "./ImportDialog";

type Props = React.ComponentProps<typeof ImportDialog>;
type Row = Record<string, unknown>;

/* ------------------------------------------------------------------------- */
/*  Workbook + file helpers                                                    */
/* ------------------------------------------------------------------------- */

/** A workbook with one sheet per entry (sheet name → rows) plus an optional `_Meta` sheet. */
function workbook(
  sheets: Record<string, Row[]>,
  meta?: Record<string, string>,
  fileName = "cards.xlsx",
): File {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name);
  }
  if (meta) {
    const rows = Object.entries(meta).map(([key, value]) => ({ key, value }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "_Meta");
  }
  const bytes = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new File([bytes], fileName, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

const app = (over: Row = {}): Row => ({
  type: "Application",
  name: "Billing Portal",
  attr_businessCriticality: "businessOperational",
  ...over,
});
const erp = (over: Row = {}): Row => ({
  id: CARD_IDS.erp,
  type: "Application",
  name: "ERP Core",
  ...over,
});

const fileInput = () => document.querySelector('input[type="file"]') as HTMLInputElement;
const upload = (file: File) => fireEvent.change(fileInput(), { target: { files: [file] } });
const importButton = () => screen.getByRole("button", { name: /Import \d+ row\(s\)/ });

/* ------------------------------------------------------------------------- */
/*  API scripting                                                             */
/* ------------------------------------------------------------------------- */

/** `POST /cards/resolve-refs` over the kit inventory: a bare name resolves when unique within its type. */
function resolveRefs(_path: string, body: unknown) {
  const refs = (body as { refs: { row: number; column: string; type: string; ref: string }[] }).refs;
  return {
    results: refs.map(({ row, column, type, ref }) => {
      const hits = CARDS.filter(
        (c) => c.type === type && c.name.toLowerCase() === ref.trim().toLowerCase(),
      );
      if (hits.length === 1) return { row, column, status: "resolved", id: hits[0].id };
      if (hits.length > 1) {
        return {
          row,
          column,
          status: "ambiguous",
          candidates: hits.map((c) => ({ id: c.id, path: c.name })),
        };
      }
      return { row, column, status: "missing" };
    }),
  };
}

/** Query parameter `name` of an API path, decoded. */
function param(path: string, name: string): string {
  return new URLSearchParams(path.slice(path.indexOf("?") + 1)).get(name) ?? "";
}

/** `GET /cards?type=…` the way the server answers it: active cards of the types. */
function cardsOfTypes(cards: Card[]) {
  return (path: string) => {
    const types = param(path, "type").split(",");
    const items = cards.filter((c) => types.includes(c.type) && c.status === "ACTIVE");
    return { items, total: items.length, page: 1, page_size: 10000 };
  };
}

/** `GET /cards?ids=…` the way the server answers it: those cards, whatever their status. */
function cardsByIds(cards: Card[]) {
  return (path: string) => {
    const ids = param(path, "ids").split(",");
    const items = cards.filter((c) => ids.includes(c.id));
    return { items, total: items.length, page: 1, page_size: 10000 };
  };
}

/** One held request: `release()` answers it, `fail()` rejects it. */
interface Held {
  release: () => void;
  fail: () => void;
}

/**
 * Hold the first `count` requests to `matcher` open, each until its own
 * `release()` / `fail()`; later requests answer at once with `answer`.
 */
function holdRequests(
  matcher: string,
  count: number,
  answer: (path: string) => unknown,
): Held[] {
  const held: Held[] = [];
  const gates: Promise<void>[] = [];
  for (let i = 0; i < count; i++) {
    gates.push(
      new Promise<void>((resolve, reject) => {
        held.push({ release: () => resolve(), fail: () => reject(new Error("held request failed")) });
      }),
    );
  }
  let calls = 0;
  mockApi.on("get", matcher, async (path: string) => {
    const gate = gates[calls++];
    if (gate) await gate;
    return answer(path);
  });
  return held;
}

const referenceLoads = (count: number) => holdRequests("/cards?type=*", count, cardsOfTypes(CARDS));
const listedPaths = () => mockApi.callsOf("get", "/cards?type=*").map((c) => c.path);

/** Let a released request's continuation run to its end. */
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));

/** The import's reference cards are `cards` (the server's inventory). */
function serverHolds(cards: Card[]) {
  mockApi.on("get", "/cards?type=*", cardsOfTypes(cards));
  mockApi.on("get", "/cards?ids=*", cardsByIds(cards));
}

type BulkCreateBody = { cards: { row_index: number; name: string }[] };
type BulkRelBody = { operations: { row_index: number; action: string }[] };

function scriptDefaults() {
  serverHolds(CARDS);
  mockApi.on("get", "/relations?types=*", []);
  mockApi.on("get", "/users", USERS);
  mockApi.on("get", "/stakeholder-roles?type_key=*", []);
  mockApi.on("post", "/cards/resolve-refs", resolveRefs);
  mockApi.on("post", "/cards/bulk-create", (_p, body) => ({
    results: (body as BulkCreateBody).cards.map((c, i) => ({
      row_index: c.row_index,
      status: "created",
      id: `00000000-0000-4000-8000-00000000ff${String(i).padStart(2, "0")}`,
    })),
  }));
  mockApi.on("patch", "/cards/*", {});
  mockApi.on("post", "/relations/bulk", (_p, body) => ({
    results: (body as BulkRelBody).operations.map((o) => ({
      row_index: o.row_index,
      status: o.action === "delete" ? "deleted" : "upserted",
    })),
  }));
}

function renderDialog(overrides: Partial<Props> = {}, user?: User) {
  const onClose = vi.fn();
  const onComplete = vi.fn();
  const result = renderWithProviders(
    <ImportDialog
      open
      onClose={onClose}
      onComplete={onComplete}
      allTypes={CARD_TYPES}
      relationTypes={RELATION_TYPES}
      tagGroups={TAG_GROUPS}
      {...overrides}
    />,
    { user },
  );
  return { ...result, onClose, onComplete };
}

/** Upload `file` and wait for the report step. */
async function uploadAndReport(file: File) {
  upload(file);
  expect(await screen.findByText(/File: cards\.xlsx/)).toBeInTheDocument();
}

beforeAll(() => {
  // jsdom's Blob has no `arrayBuffer()`; the dialog reads the file through it.
  if (typeof Blob.prototype.arrayBuffer !== "function") {
    Blob.prototype.arrayBuffer = function (this: Blob) {
      return new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = () => reject(reader.error);
        reader.readAsArrayBuffer(this);
      });
    };
  }
});

beforeEach(() => {
  mockApi.reset();
  hookState.reset();
  scriptDefaults();
});

/* ------------------------------------------------------------------------- */
/*  Tests                                                                     */
/* ------------------------------------------------------------------------- */

describe("ImportDialog — upload step", () => {
  it("opens on the drop zone and Cancel closes without completing", async () => {
    const { user, onClose, onComplete } = renderDialog();
    expect(screen.getByText("Import Cards")).toBeInTheDocument();
    expect(screen.getByText("Drop an Excel file here or click to browse")).toBeInTheDocument();
    expect(screen.getByText(/Export your current inventory first/)).toBeInTheDocument();
    expect(fileInput()).toHaveAttribute("accept", ".xlsx,.xls");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("opens the file picker when the zone is clicked", async () => {
    const { user } = renderDialog();
    const click = vi.spyOn(fileInput(), "click").mockImplementation(() => {});
    await user.click(screen.getByText("Drop an Excel file here or click to browse"));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("reports a file it cannot read", async () => {
    renderDialog();
    const broken = new File([new Uint8Array([1, 2, 3])], "broken.xlsx");
    Object.defineProperty(broken, "arrayBuffer", {
      value: () => Promise.reject(new Error("unreadable")),
    });
    upload(broken);
    expect(
      await screen.findByText("Failed to parse the file. Make sure it is a valid .xlsx or .xls file."),
    ).toBeInTheDocument();
    expect(screen.getByText("broken.xlsx")).toBeInTheDocument();
  });

  it("refuses a workbook holding a type this role may not create", async () => {
    const member = userWith("inventory.view", "inventory.create");
    member.type_permissions = { Application: { "inventory.create": false } };
    renderDialog({}, member);
    upload(workbook({ Application: [app()] }));
    expect(
      await screen.findByText("You are not allowed to create cards of these types: Application"),
    ).toBeInTheDocument();
    // Still on the upload step: nothing was fetched for the validation.
    expect(mockApi.calls).toHaveLength(0);
    expect(screen.getByText("cards.xlsx")).toBeInTheDocument();
  });

  it("accepts a dropped file", async () => {
    renderDialog();
    const zone = screen.getByText("Drop an Excel file here or click to browse").parentElement!;
    fireEvent.dragOver(zone);
    fireEvent.drop(zone, { dataTransfer: { files: [workbook({ Application: [app()] })] } });
    expect(await screen.findByText(/File: cards\.xlsx/)).toBeInTheDocument();
  });
});

describe("ImportDialog — report and import", () => {
  it("validates a create workbook, scopes the lookups to its types and imports it", async () => {
    const { user, onClose, onComplete } = renderDialog();
    await uploadAndReport(workbook({ Application: [app({ "rel:relAppToBC": "Finance" })] }));

    // The lookups the validation made: the reference cards of the workbook's
    // type, relations of the types touching Application, the users and the
    // per-type stakeholder roles.
    expect(mockApi.callsOf("get").map((c) => c.path)).toEqual([
      "/cards?type=Application&page_size=10000&page=1",
      "/relations?types=relAppToITC%2CrelAppToBC%2CrelAppToApp",
      "/users",
      "/stakeholder-roles?type_key=Application",
    ]);
    expect(mockApi.callsOf("post", "/cards/resolve-refs")).toHaveLength(1);

    expect(screen.getByText("File: cards.xlsx — 1 row(s)")).toBeInTheDocument();
    expect(screen.getByText("1 to create")).toBeInTheDocument();
    expect(screen.getByText("0 to update")).toBeInTheDocument();
    expect(screen.getByText("1 relation to add")).toBeInTheDocument();
    expect(screen.getByText("Validation passed — ready to import.")).toBeInTheDocument();
    expect(screen.queryByText(/error/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Import 2 row\(s\)/ }));
    expect(await screen.findByText("Import Complete")).toBeInTheDocument();

    const created = mockApi.callsOf("post", "/cards/bulk-create")[0].body as BulkCreateBody;
    expect(created.cards).toHaveLength(1);
    expect(created.cards[0]).toMatchObject({
      type: "Application",
      name: "Billing Portal",
      attributes: { businessCriticality: "businessOperational" },
    });
    const rels = mockApi.callsOf("post", "/relations/bulk")[0].body as BulkRelBody;
    expect(rels.operations[0]).toMatchObject({
      action: "upsert",
      type: "relAppToBC",
      // The same-batch source was swapped for the id bulk-create handed out.
      source: { id: "00000000-0000-4000-8000-00000000ff00" },
      target: { id: CARD_IDS.finance },
    });

    expect(screen.getByText("1 created")).toBeInTheDocument();
    expect(screen.getByText("1 relation added")).toBeInTheDocument();
    expect(screen.queryByText(/failed/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("previews every changed field of an update and patches the card", async () => {
    const { user } = renderDialog();
    await uploadAndReport(
      workbook({
        Application: [
          // An export-shaped row: lifecycle columns present, one of them
          // newly filled (an absent column would leave its date untouched).
          erp({
            attr_businessCriticality: "businessCritical",
            attr_regions: "emea",
            lifecycle_plan: "2019-01-01",
            lifecycle_phaseIn: "2019-06-01",
            lifecycle_active: "2020-06-01",
            lifecycle_endOfLife: "2030-12-31",
          }),
        ],
      }),
    );
    expect(screen.getByText("0 to create")).toBeInTheDocument();
    expect(screen.getByText("1 to update")).toBeInTheDocument();

    const toggle = screen.getByText("Changes to review (1)");
    expect(toggle).toHaveTextContent("expand_more");
    await user.click(toggle);
    expect(toggle).toHaveTextContent("expand_less");

    const table = screen.getByRole("table");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(3);
    // The card name spans its rows; the field keys lose their storage prefix.
    expect(rows[0]).toHaveTextContent("ERP Core");
    const fields = rows.map((r) => within(r).getAllByRole("cell").map((c) => c.textContent));
    expect(fields).toEqual([
      ["ERP Core", "lifecycle: phaseIn", "(empty)", "2019-06-01"],
      ["businessCriticality", "missionCritical", "businessCritical"],
      ["regions", "emea, amer", "emea"],
    ]);

    await user.click(screen.getByRole("button", { name: /Import 1 row\(s\)/ }));
    expect(await screen.findByText("Import Complete")).toBeInTheDocument();
    const patch = mockApi.callsOf("patch", `/cards/${CARD_IDS.erp}`)[0].body as Row;
    expect(patch).toMatchObject({
      attributes: expect.objectContaining({ businessCriticality: "businessCritical", regions: ["emea"] }),
      lifecycle: expect.objectContaining({ phaseIn: "2019-06-01" }),
    });
    expect(screen.getByText("1 updated")).toBeInTheDocument();
  });

  it("previews emptied lifecycle cells as cleared dates and patches them away (#1393)", async () => {
    const { user } = renderDialog();
    await uploadAndReport(
      workbook({
        Application: [
          erp({
            lifecycle_plan: "",
            lifecycle_phaseIn: "",
            lifecycle_active: "",
            lifecycle_phaseOut: "",
            lifecycle_endOfLife: "",
          }),
        ],
      }),
    );
    expect(screen.getByText("1 to update")).toBeInTheDocument();

    await user.click(screen.getByText("Changes to review (1)"));
    const table = screen.getByRole("table");
    const rows = within(table).getAllByRole("row").slice(1);
    const fields = rows.map((r) => within(r).getAllByRole("cell").map((c) => c.textContent));
    expect(fields).toEqual([
      ["ERP Core", "lifecycle: plan", "2019-01-01", "(empty)"],
      ["lifecycle: active", "2020-06-01", "(empty)"],
      ["lifecycle: endOfLife", "2030-12-31", "(empty)"],
    ]);

    await user.click(screen.getByRole("button", { name: /Import 1 row\(s\)/ }));
    expect(await screen.findByText("Import Complete")).toBeInTheDocument();
    expect(mockApi.callsOf("patch", `/cards/${CARD_IDS.erp}`).map((c) => c.body)).toEqual([
      { lifecycle: {} },
    ]);
  });

  it("blocks the import on validation errors and lets the user start over", async () => {
    const { user } = renderDialog();
    await uploadAndReport(workbook({ Sheet1: [{ type: "Spaceship", name: "Rocket" }] }));
    expect(screen.getByText("1 error")).toBeInTheDocument();
    expect(screen.getByText("Errors (1) — fix these before importing")).toBeInTheDocument();
    // Validation messages carry the originating sheet as a prefix.
    expect(screen.getByText(/^Sheet1: Row 2: unknown type "Spaceship"$/)).toBeInTheDocument();
    expect(screen.queryByText("Validation passed — ready to import.")).not.toBeInTheDocument();
    expect(importButton()).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Drop an Excel file here or click to browse")).toBeInTheDocument();
    expect(screen.queryByText(/File: cards\.xlsx/)).not.toBeInTheDocument();
  });

  it("lists warnings behind a toggle without blocking the import", async () => {
    const { user } = renderDialog();
    await uploadAndReport(workbook({ Application: [app({ bogus: "x" })] }));
    expect(screen.getByText("1 warning")).toBeInTheDocument();
    const toggle = screen.getByText("Warnings (1)");
    expect(toggle).toHaveTextContent("expand_more");
    await user.click(toggle);
    expect(toggle).toHaveTextContent("expand_less");
    expect(
      screen.getByText(/^Application: Column "bogus" is not recognised and will be ignored$/),
    ).toBeInTheDocument();
    expect(importButton()).toBeEnabled();
  });

  it("reports an unchanged row as skipped with nothing to import", async () => {
    renderDialog();
    await uploadAndReport(workbook({ Application: [erp()] }));
    expect(
      screen.getByText("File: cards.xlsx — 1 row(s), 1 unchanged/empty row(s) skipped"),
    ).toBeInTheDocument();
    expect(screen.getByText("No rows to import.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Import 0 row\(s\)/ })).toBeDisabled();
  });

  it("matches an unchanged row against the server, not the grid's filter (#1488)", async () => {
    // The grid is filtered to IT components; the workbook was exported under
    // another filter and carries an Application the grid does not show.
    renderDialog({ preSelectedType: "ITComponent" });
    await uploadAndReport(workbook({ Application: [erp()] }));
    // The grid's type is not listed: no sheet of this workbook falls back to it.
    expect(mockApi.callsOf("get", "/cards?type=*").map((c) => c.path)).toEqual([
      "/cards?type=Application&page_size=10000&page=1",
    ]);
    expect(
      await screen.findByText("File: cards.xlsx — 1 row(s), 1 unchanged/empty row(s) skipped"),
    ).toBeInTheDocument();
    expect(screen.getByText("0 to create")).toBeInTheDocument();
    expect(screen.getByText("0 to update")).toBeInTheDocument();
    expect(screen.queryByText(/doesn't exist in this instance/)).not.toBeInTheDocument();
    expect(screen.queryByText(/warning/i)).not.toBeInTheDocument();
    // Every id the workbook names was in the type listing: nothing fetched by id.
    expect(mockApi.callsOf("get", "/cards?ids=*")).toHaveLength(0);
  });

  it("matches an archived card by its id and says it stays archived", async () => {
    const { user } = renderDialog();
    await uploadAndReport(
      workbook({
        Application: [{ id: CARD_IDS.erpArchived, type: "Application", name: "ERP Retired" }],
      }),
    );
    // Not in the active listing, so it was fetched by id.
    expect(mockApi.callsOf("get", "/cards?ids=*").map((c) => c.path)).toEqual([
      `/cards?ids=${CARD_IDS.erpArchived}`,
    ]);
    expect(await screen.findByText("1 to update")).toBeInTheDocument();
    expect(screen.getByText("0 to create")).toBeInTheDocument();
    await user.click(screen.getByText("Warnings (1)"));
    expect(
      screen.getByText(
        /Row 2: "ERP Legacy" is archived — changes apply to the archived card/,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/doesn't exist in this instance/)).not.toBeInTheDocument();
  });

  it("stays on the upload step when the reference cards cannot be loaded", async () => {
    mockApi.fail("get", "/cards?type=*", 500);
    renderDialog();
    upload(workbook({ Application: [erp()] }));
    expect(
      await screen.findByText(
        "Couldn't load the existing cards to compare the file against. Nothing was imported — try again.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Failed to parse the file. Make sure it is a valid .xlsx or .xls file."),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/File: cards\.xlsx/)).not.toBeInTheDocument();
    expect(screen.getByText("Drop an Excel file here or click to browse")).toBeInTheDocument();
    // Nothing after the failed load was asked for.
    expect(mockApi.callsOf("get", "/relations?types=*")).toHaveLength(0);
  });

  it("lists the grid's selected type only for a sheet that falls back to it", async () => {
    renderDialog({ preSelectedType: "Provider" });
    // A sheet named after no type, with a row whose type cell is blank.
    await uploadAndReport(
      workbook({ Sheet1: [{ type: " ", name: "Globex" }, app({ name: "Typed App" })] }),
    );
    expect(mockApi.callsOf("get", "/cards?type=*").map((c) => c.path)).toEqual([
      "/cards?type=Application%2CProvider&page_size=10000&page=1",
    ]);
  });

  it("does not list the grid's type for a typeless row on a sheet named after a type", async () => {
    renderDialog({ preSelectedType: "Provider" });
    await uploadAndReport(
      workbook({ Application: [{ name: "Billing Portal", attr_businessCriticality: "x" }] }),
    );
    expect(mockApi.callsOf("get", "/cards?type=*").map((c) => c.path)).toEqual([
      "/cards?type=Application&page_size=10000&page=1",
    ]);
  });

  it("does not list the grid's type when every row of a generic sheet names its type", async () => {
    renderDialog({ preSelectedType: "Provider" });
    await uploadAndReport(workbook({ Sheet1: [app()] }));
    expect(mockApi.callsOf("get", "/cards?type=*").map((c) => c.path)).toEqual([
      "/cards?type=Application&page_size=10000&page=1",
    ]);
  });

  it("loads the same file again after a failed reference load", async () => {
    mockApi.fail("get", "/cards?type=*", 500);
    const { user } = renderDialog();
    const file = workbook({ Application: [erp({ name: "ERP Next" })] });
    await user.upload(fileInput(), file);
    expect(
      await screen.findByText(
        "Couldn't load the existing cards to compare the file against. Nothing was imported — try again.",
      ),
    ).toBeInTheDocument();
    serverHolds(CARDS);
    await user.upload(fileInput(), file);
    expect(await screen.findByText(/File: cards\.xlsx/)).toBeInTheDocument();
    expect(screen.getByText("1 to update")).toBeInTheDocument();
  });

  it("shows the report of the last file picked, not of one still loading", async () => {
    const [{ release }] = referenceLoads(1);
    renderDialog();
    upload(workbook({ Application: [app({ name: "Alpha" })] }, undefined, "a.xlsx"));
    await waitFor(() => expect(mockApi.callsOf("get", "/cards?type=*")).toHaveLength(1));
    upload(
      workbook({ Application: [app({ name: "Beta" }), app({ name: "Gamma" })] }, undefined, "b.xlsx"),
    );
    expect(await screen.findByText("File: b.xlsx — 2 row(s)")).toBeInTheDocument();
    release();
    await settle();
    expect(screen.getByText("File: b.xlsx — 2 row(s)")).toBeInTheDocument();
    expect(screen.getByText("2 to create")).toBeInTheDocument();
    expect(screen.queryByText(/a\.xlsx/)).not.toBeInTheDocument();
    // The first file stopped at its reference load: one user lookup, B's.
    expect(mockApi.callsOf("get", "/users")).toHaveLength(1);
  });

  it("drops a load that was still running when the dialog was cancelled", async () => {
    const [{ release }] = referenceLoads(1);
    const { user, onClose } = renderDialog();
    upload(workbook({ Application: [app()] }));
    await waitFor(() => expect(mockApi.callsOf("get", "/cards?type=*")).toHaveLength(1));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    release();
    await settle();
    expect(screen.getByText("Drop an Excel file here or click to browse")).toBeInTheDocument();
    expect(screen.queryByText(/File: cards\.xlsx/)).not.toBeInTheDocument();
    expect(screen.queryByText("cards.xlsx")).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(mockApi.callsOf("get", "/users")).toHaveLength(0);
  });

  it("shows a busy indicator while the file loads", async () => {
    const [{ release }] = referenceLoads(1);
    renderDialog();
    upload(workbook({ Application: [app()] }));
    expect(await screen.findByRole("progressbar")).toBeInTheDocument();
    expect(screen.getByText("Loading...")).toBeInTheDocument();
    release();
    expect(await screen.findByText(/File: cards\.xlsx/)).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText("Loading...")).not.toBeInTheDocument();
  });

  it("clears the busy indicator when the reference load fails", async () => {
    mockApi.fail("get", "/cards?type=*", 500);
    renderDialog();
    upload(workbook({ Application: [app()] }));
    expect(await screen.findByText(/Couldn't load the existing cards/)).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("shows no busy indicator before a file is picked", () => {
    renderDialog();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText("Loading...")).not.toBeInTheDocument();
  });

  it("keeps a load cancelled before the next file from becoming current again", async () => {
    const [a] = referenceLoads(1);
    const { user } = renderDialog();
    upload(workbook({ Application: [app({ name: "Alpha" })] }, undefined, "a.xlsx"));
    await waitFor(() => expect(listedPaths()).toHaveLength(1));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    upload(
      workbook({ Application: [app({ name: "Beta" }), app({ name: "Gamma" })] }, undefined, "b.xlsx"),
    );
    expect(await screen.findByText("File: b.xlsx — 2 row(s)")).toBeInTheDocument();
    a.release();
    await settle();
    expect(screen.getByText("File: b.xlsx — 2 row(s)")).toBeInTheDocument();
    expect(screen.getByText("2 to create")).toBeInTheDocument();
    expect(mockApi.callsOf("get", "/users")).toHaveLength(1);
  });

  it("stays busy while the last file loads, whatever an older load does", async () => {
    const [a, b] = referenceLoads(2);
    renderDialog();
    upload(workbook({ Application: [app({ name: "Alpha" })] }, undefined, "a.xlsx"));
    await waitFor(() => expect(listedPaths()).toHaveLength(1));
    upload(workbook({ Application: [app({ name: "Beta" })] }, undefined, "b.xlsx"));
    await waitFor(() => expect(listedPaths()).toHaveLength(2));
    a.release();
    await settle();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(screen.getByText("Loading...")).toBeInTheDocument();
    b.release();
    expect(await screen.findByText("File: b.xlsx — 1 row(s)")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("says nothing when an older file's reference load fails", async () => {
    const [a, b] = referenceLoads(2);
    renderDialog();
    upload(workbook({ Application: [app({ name: "Alpha" })] }, undefined, "a.xlsx"));
    await waitFor(() => expect(listedPaths()).toHaveLength(1));
    upload(workbook({ Application: [app({ name: "Beta" })] }, undefined, "b.xlsx"));
    await waitFor(() => expect(listedPaths()).toHaveLength(2));
    a.fail();
    await settle();
    // Still on the upload step (b.xlsx is loading), where an error would show.
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(screen.queryByText(/Couldn't load the existing cards/)).not.toBeInTheDocument();
    b.release();
    expect(await screen.findByText("File: b.xlsx — 1 row(s)")).toBeInTheDocument();
  });

  it("drops a report whose lookups were still running when the dialog was cancelled", async () => {
    const [users] = holdRequests("/users", 1, () => USERS);
    const { user, rerender, onClose } = renderDialog();
    upload(workbook({ Application: [app()] }));
    await waitFor(() => expect(mockApi.callsOf("get", "/users")).toHaveLength(1));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    users.release();
    await settle();
    const props = {
      onClose,
      onComplete: vi.fn(),
      allTypes: CARD_TYPES,
      relationTypes: RELATION_TYPES,
      tagGroups: TAG_GROUPS,
    };
    rerender(wrapWithProviders(<ImportDialog open={false} {...props} />));
    rerender(wrapWithProviders(<ImportDialog open {...props} />));
    expect(screen.getByText("Drop an Excel file here or click to browse")).toBeInTheDocument();
    expect(screen.queryByText(/File: cards\.xlsx/)).not.toBeInTheDocument();
  });

  it("shows no parse error for an unreadable file replaced at once by another", async () => {
    const [good] = referenceLoads(1);
    renderDialog();
    const broken = new File([new Uint8Array([1, 2, 3])], "broken.xlsx");
    Object.defineProperty(broken, "arrayBuffer", {
      value: () => Promise.reject(new Error("unreadable")),
    });
    // Same tick: the second pick is current before the first one's read fails.
    upload(broken);
    upload(workbook({ Application: [app()] }));
    await waitFor(() => expect(listedPaths()).toHaveLength(1));
    await settle();
    // Still on the upload step (the good file is loading), where an error would show.
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(screen.queryByText(/Failed to parse the file/)).not.toBeInTheDocument();
    good.release();
    expect(await screen.findByText(/File: cards\.xlsx/)).toBeInTheDocument();
  });

  it("shows no permission refusal for a file replaced at once by another", async () => {
    const [good] = referenceLoads(1);
    const member = userWith("inventory.view", "inventory.create");
    member.type_permissions = { Provider: { "inventory.create": false } };
    renderDialog({}, member);
    // Same tick: the second pick is current before the first one is refused.
    upload(workbook({ Provider: [{ name: "Globex" }] }, undefined, "refused.xlsx"));
    upload(workbook({ Application: [app()] }));
    await waitFor(() => expect(listedPaths()).toHaveLength(1));
    await settle();
    // Still on the upload step (the good file is loading), where a refusal would show.
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(screen.queryByText(/not allowed to create cards/)).not.toBeInTheDocument();
    good.release();
    expect(await screen.findByText(/File: cards\.xlsx/)).toBeInTheDocument();
    expect(screen.getByText("1 to create")).toBeInTheDocument();
  });

  it("lists the grid's type when any sheet falls back to it, not only when all do", async () => {
    renderDialog({ preSelectedType: "Provider" });
    await uploadAndReport(
      workbook({ Application: [app()], Sheet1: [{ type: "", name: "Globex" }] }),
    );
    expect(listedPaths()).toEqual(["/cards?type=Application%2CProvider&page_size=10000&page=1"]);
  });

  it("reads a capitalised Type column before deciding a sheet falls back", async () => {
    renderDialog({ preSelectedType: "Provider" });
    await uploadAndReport(workbook({ Sheet1: [{ Type: "Application", name: "Billing Portal" }] }));
    expect(listedPaths()).toEqual(["/cards?type=Application&page_size=10000&page=1"]);
  });

  it("lists the grid's type for a generic sheet with no type column at all", async () => {
    renderDialog({ preSelectedType: "Provider" });
    await uploadAndReport(workbook({ Sheet1: [{ name: "Globex" }] }));
    expect(listedPaths()).toEqual(["/cards?type=Provider&page_size=10000&page=1"]);
  });

  it("flags a workbook exported in another format version", async () => {
    renderDialog();
    await uploadAndReport(workbook({ Application: [app()] }, { format_version: "2" }));
    expect(
      screen.getByText(/exported with a different workbook format \(version 2\)/),
    ).toBeInTheDocument();
    expect(screen.getByText("1 warning")).toBeInTheDocument();
    expect(importButton()).toBeEnabled();
  });

  it("applies the pre-selected type to a sheet without a type column", async () => {
    renderDialog({ preSelectedType: "Provider" });
    await uploadAndReport(workbook({ Sheet1: [{ name: "Globex" }] }));
    expect(screen.getByText("1 to create")).toBeInTheDocument();
    expect(mockApi.callsOf("get").map((c) => c.path)).toContain(
      "/stakeholder-roles?type_key=Provider",
    );
  });

  it("still validates when the lookups fail", async () => {
    mockApi.fail("get", "/relations?types=*", 500);
    mockApi.fail("get", "/users", 500);
    mockApi.fail("get", "/stakeholder-roles?type_key=*", 500);
    renderDialog();
    await uploadAndReport(workbook({ Application: [app()] }));
    expect(screen.getByText("1 to create")).toBeInTheDocument();
    expect(importButton()).toBeEnabled();
  });

  it("cannot be closed while the import runs", async () => {
    let finish!: (value: unknown) => void;
    mockApi.on("post", "/cards/bulk-create", () => new Promise((resolve) => (finish = resolve)));
    const { user, onClose } = renderDialog();
    await uploadAndReport(workbook({ Application: [app()] }));
    await user.click(importButton());
    expect(await screen.findByText("Importing...")).toBeInTheDocument();
    expect(screen.getByText("0 / 1 (0%)")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();

    finish({
      results: [{ row_index: 1, status: "created", id: "00000000-0000-4000-8000-00000000ff00" }],
    });
    expect(await screen.findByText("Import Complete")).toBeInTheDocument();
  });

  it("lists the rows the server refused behind a toggle", async () => {
    mockApi.on("post", "/cards/bulk-create", (_p, body) => ({
      results: (body as BulkCreateBody).cards.map((c) => ({
        row_index: c.row_index,
        status: "failed",
        error: "name taken",
      })),
    }));
    const { user, onComplete } = renderDialog();
    await uploadAndReport(workbook({ Application: [app()] }));
    await user.click(importButton());
    expect(await screen.findByText("Import Complete")).toBeInTheDocument();
    expect(screen.getByText("1 failed")).toBeInTheDocument();
    expect(screen.queryByText(/created/)).not.toBeInTheDocument();

    const toggle = screen.getByText("Failed rows (1)");
    await user.click(toggle);
    expect(toggle).toHaveTextContent("expand_less");
    expect(screen.getByText("Row 2: Application: name taken")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("counts a relation the server refused as failed", async () => {
    mockApi.fail("post", "/relations/bulk", 500, "boom");
    const { user } = renderDialog();
    await uploadAndReport(workbook({ Application: [app({ "rel:relAppToBC": "Finance" })] }));
    await user.click(importButton());
    expect(await screen.findByText("Import Complete")).toBeInTheDocument();
    expect(screen.getByText("1 created")).toBeInTheDocument();
    expect(screen.getByText("1 failed")).toBeInTheDocument();
    expect(screen.queryByText(/relation added/)).not.toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------------- */
/*  Details: what each step shows, which lookups a workbook triggers          */
/* ------------------------------------------------------------------------- */

const ERP_TO_FINANCE = {
  id: "5e1a0000-0000-4000-8000-000000000001",
  type: "relAppToBC",
  source_id: CARD_IDS.erp,
  target_id: CARD_IDS.finance,
};

const getPaths = () => mockApi.callsOf("get").map((c) => c.path);
const APP_LOOKUPS = [
  // The reference cards: every active card of the workbook's type, no filter (#1488).
  "/cards?type=Application&page_size=10000&page=1",
  "/relations?types=relAppToITC%2CrelAppToBC%2CrelAppToApp",
  "/users",
  "/stakeholder-roles?type_key=Application",
];
const validationPassed = () => screen.queryByText("Validation passed — ready to import.");
const noRows = () => screen.queryByText("No rows to import.");

function deferred<T = unknown>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("ImportDialog — upload step details", () => {
  it("starts with no file name, no error and no other step's content", () => {
    renderDialog();
    expect(screen.getByText(".xlsx or .xls")).toBeInTheDocument();
    expect(screen.getByText("Tip:")).toBeInTheDocument();
    expect(screen.queryByText(/Selected/)).not.toBeInTheDocument();
    // Only the tip is an alert.
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.queryByText("Importing...")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
  });

  it("names the picked file and shows the parse error under it", async () => {
    renderDialog();
    const broken = new File([new Uint8Array([1])], "broken.xlsx");
    Object.defineProperty(broken, "arrayBuffer", { value: () => Promise.reject(new Error("x")) });
    upload(broken);
    expect(await screen.findByText(/Failed to parse the file/)).toBeInTheDocument();
    expect(screen.getByText("broken.xlsx").parentElement).toHaveTextContent("Selected: broken.xlsx");
  });

  it("clears the previous error as soon as another file is picked", async () => {
    const users = deferred();
    mockApi.on("get", "/users", () => users.promise);
    renderDialog();
    const broken = new File([new Uint8Array([1])], "broken.xlsx");
    Object.defineProperty(broken, "arrayBuffer", { value: () => Promise.reject(new Error("x")) });
    upload(broken);
    expect(await screen.findByText(/Failed to parse the file/)).toBeInTheDocument();
    upload(workbook({ Application: [app()] }));
    await waitFor(() => expect(mockApi.callsOf("get", "/users")).toHaveLength(1));
    expect(screen.queryByText(/Failed to parse the file/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    users.resolve(USERS);
    expect(await screen.findByText(/File: cards\.xlsx/)).toBeInTheDocument();
  });

  it("ignores a pick or a drop that carries no file", async () => {
    renderDialog();
    const broken = new File([new Uint8Array([1])], "broken.xlsx");
    Object.defineProperty(broken, "arrayBuffer", { value: () => Promise.reject(new Error("x")) });
    upload(broken);
    expect(await screen.findByText(/Failed to parse the file/)).toBeInTheDocument();
    fireEvent.change(fileInput(), { target: { files: [] } });
    const zone = screen.getByText("Drop an Excel file here or click to browse").parentElement!;
    fireEvent.drop(zone, { dataTransfer: { files: [] } });
    // Nothing was read: the earlier error and file name stay.
    expect(screen.getByText(/Failed to parse the file/)).toBeInTheDocument();
    expect(screen.getByText("broken.xlsx")).toBeInTheDocument();
  });

  it("claims drag-over and drop so the browser does not open the file", () => {
    renderDialog();
    const zone = screen.getByText("Drop an Excel file here or click to browse").parentElement!;
    // fireEvent returns false once the handler called preventDefault().
    expect(fireEvent.dragOver(zone)).toBe(false);
    expect(fireEvent.drop(zone, { dataTransfer: { files: [] } })).toBe(false);
  });

  it("works without a tag group list", async () => {
    renderDialog({ tagGroups: undefined });
    await uploadAndReport(workbook({ Application: [app()] }));
    expect(screen.getByText("1 to create")).toBeInTheDocument();
  });

  it("lets a role holding inventory.create import", async () => {
    renderDialog({}, userWith("inventory.view", "inventory.create"));
    await uploadAndReport(workbook({ Application: [app()] }));
    expect(screen.getByText("1 to create")).toBeInTheDocument();
  });

  it("lists every refused type, sorted", async () => {
    const member = userWith("inventory.view", "inventory.create");
    member.type_permissions = {
      Provider: { "inventory.create": false },
      Application: { "inventory.create": false },
    };
    renderDialog({}, member);
    upload(workbook({ Provider: [{ name: "Globex" }], Application: [app()] }));
    expect(
      await screen.findByText(
        "You are not allowed to create cards of these types: Application, Provider",
      ),
    ).toBeInTheDocument();
  });
});

describe("ImportDialog — which types a workbook names", () => {
  it("takes the type from a sheet named after it", async () => {
    renderDialog();
    await uploadAndReport(workbook({ Application: [{ name: "Billing Portal" }] }));
    expect(getPaths()).toEqual(APP_LOOKUPS);
  });

  it("takes the type from the rows' type column on a generic sheet", async () => {
    renderDialog();
    await uploadAndReport(workbook({ Sheet1: [app()] }));
    expect(getPaths()).toEqual(APP_LOOKUPS);
  });

  it("reads a capitalised Type column too", async () => {
    renderDialog();
    await uploadAndReport(workbook({ Sheet1: [{ Type: "Application", name: "Billing Portal" }] }));
    expect(getPaths()).toEqual(APP_LOOKUPS);
  });

  it("trims the type cell before matching it", async () => {
    renderDialog();
    await uploadAndReport(workbook({ Sheet1: [app({ type: " Application " })] }));
    expect(getPaths()).toEqual(APP_LOOKUPS);
  });

  it("looks nothing up for a type the metamodel does not know", async () => {
    renderDialog();
    await uploadAndReport(workbook({ Sheet1: [{ type: "Spaceship", name: "Rocket" }] }));
    // No known type: no reference-card, relation or stakeholder-role lookups at all.
    expect(getPaths()).toEqual(["/users"]);
  });

  it("warns about a stakeholder role the type does not define", async () => {
    mockApi.on("get", "/stakeholder-roles?type_key=Application", [
      { key: "applicationOwner", label: "Application Owner" },
    ]);
    const { user } = renderDialog();
    await uploadAndReport(workbook({ Application: [app({ "stakeholder:bogusRole": "" })] }));
    await user.click(screen.getByText("Warnings (1)"));
    expect(
      screen.getByText(/Unknown stakeholder role "bogusRole" for type Application/),
    ).toBeInTheDocument();
  });
});

describe("ImportDialog — report states", () => {
  it("shows only the create chip and the ready note for a plain create", async () => {
    renderDialog();
    await uploadAndReport(workbook({ Application: [app()] }));
    expect(screen.getByText("1 to create")).toBeInTheDocument();
    expect(screen.queryByText(/relations? to (add|remove)/)).not.toBeInTheDocument();
    expect(screen.queryByText(/warning/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/errors? /i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Changes to review/)).not.toBeInTheDocument();
    expect(validationPassed()).toBeInTheDocument();
    expect(noRows()).not.toBeInTheDocument();
    // The report replaces the drop zone, and its actions replace Cancel-only.
    expect(screen.queryByText("Drop an Excel file here or click to browse")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
    expect(screen.queryByText("Importing...")).not.toBeInTheDocument();
    expect(importButton()).toBeEnabled();
  });

  it("is ready for an update-only workbook", async () => {
    renderDialog();
    await uploadAndReport(workbook({ Application: [erp({ attr_businessCriticality: "businessCritical" })] }));
    expect(screen.getByText("1 to update")).toBeInTheDocument();
    expect(validationPassed()).toBeInTheDocument();
    expect(noRows()).not.toBeInTheDocument();
  });

  it("is ready when only a relation changes", async () => {
    renderDialog();
    await uploadAndReport(workbook({ Application: [erp({ "rel:relAppToBC": "Finance" })] }));
    expect(screen.getByText("0 to create")).toBeInTheDocument();
    expect(screen.getByText("0 to update")).toBeInTheDocument();
    expect(screen.getByText("1 relation to add")).toBeInTheDocument();
    expect(screen.queryByText(/to remove/)).not.toBeInTheDocument();
    expect(validationPassed()).toBeInTheDocument();
    expect(noRows()).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Import 1 row\(s\)/ })).toBeEnabled();
  });

  it("does not call an unchanged workbook ready", async () => {
    renderDialog();
    await uploadAndReport(workbook({ Application: [erp()] }));
    expect(noRows()).toBeInTheDocument();
    expect(validationPassed()).not.toBeInTheDocument();
  });

  it("blocks a workbook that mixes a valid row with an invalid one", async () => {
    renderDialog();
    await uploadAndReport(
      workbook({ Application: [app()], Sheet1: [{ type: "Spaceship", name: "Rocket" }] }),
    );
    expect(screen.getByText("1 to create")).toBeInTheDocument();
    expect(screen.getByText("1 error")).toBeInTheDocument();
    expect(validationPassed()).not.toBeInTheDocument();
    expect(noRows()).not.toBeInTheDocument();
    expect(importButton()).toBeDisabled();
  });

  it("shows neither note for a workbook with only errors", async () => {
    renderDialog();
    await uploadAndReport(workbook({ Sheet1: [{ type: "Spaceship", name: "Rocket" }] }));
    expect(validationPassed()).not.toBeInTheDocument();
    expect(noRows()).not.toBeInTheDocument();
  });

  it("previews and applies a relation removed from an inline cell", async () => {
    mockApi.on("get", "/relations?types=*", [ERP_TO_FINANCE]);
    const { user } = renderDialog();
    await uploadAndReport(workbook({ Application: [erp({ "rel:relAppToBC": "" })] }));
    expect(screen.getByText("1 relation to remove")).toBeInTheDocument();
    expect(screen.queryByText(/to add/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Import 1 row\(s\)/ }));
    expect(await screen.findByText("Import Complete")).toBeInTheDocument();
    const rels = mockApi.callsOf("post", "/relations/bulk")[0].body as BulkRelBody;
    expect(rels.operations[0]).toMatchObject({ action: "delete", type: "relAppToBC" });
    expect(screen.getByText("1 relation removed")).toBeInTheDocument();
    expect(screen.queryByText(/relations? added/)).not.toBeInTheDocument();
    expect(screen.getByText("check_circle")).toBeInTheDocument();
  });

  it("names the card by its current name and shows cleared values as empty", async () => {
    const existing = CARDS.map((c) =>
      c.id === CARD_IDS.erp ? { ...c, attributes: { ...c.attributes, regions: [] } } : c,
    );
    serverHolds(existing);
    const { user } = renderDialog();
    await uploadAndReport(workbook({ Application: [erp({ name: "ERP Next", attr_regions: "emea" })] }));
    await user.click(screen.getByText("Changes to review (1)"));
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    const cells = rows.map((r) => within(r).getAllByRole("cell").map((c) => c.textContent));
    expect(cells).toEqual([
      ["ERP Core", "name", "ERP Core", "ERP Next"],
      ["regions", "(empty)", "emea"],
    ]);
  });

  it("labels an attribute whose key looks like a lifecycle or stakeholder column by its key alone", async () => {
    const types = CARD_TYPES.map((tp) =>
      tp.key === "Application"
        ? {
            ...tp,
            fields_schema: [
              ...tp.fields_schema,
              makeSection({
                section: "Extra",
                fields: [
                  makeField({ key: "lifecycle_stage", label: "Stage", type: "text" }),
                  makeField({ key: "stakeholder_notes", label: "Notes", type: "text" }),
                ],
              }),
            ],
          }
        : tp,
    );
    const { user } = renderDialog({ allTypes: types });
    await uploadAndReport(
      workbook({ Application: [erp({ attr_lifecycle_stage: "pilot", attr_stakeholder_notes: "ok" })] }),
    );
    await user.click(screen.getByText("Changes to review (1)"));
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    const cells = rows.map((r) => within(r).getAllByRole("cell").map((c) => c.textContent));
    expect(cells).toEqual([
      ["ERP Core", "lifecycle_stage", "(empty)", "pilot"],
      ["stakeholder_notes", "(empty)", "ok"],
    ]);
  });

  it("previews and syncs stakeholder columns", async () => {
    mockApi.on("get", "/stakeholder-roles?type_key=Application", [
      { key: "applicationOwner", label: "Application Owner" },
      { key: "technicalOwner", label: "Technical Owner" },
    ]);
    mockApi.on("post", "/stakeholders/bulk", (_p, body) => ({
      results: (body as { operations: { row_index: number; action: string }[] }).operations.map(
        (o) => ({ row_index: o.row_index, status: o.action === "add" ? "added" : "removed" }),
      ),
    }));
    const { user } = renderDialog();
    await uploadAndReport(
      workbook({
        Application: [
          erp({ "stakeholder:applicationOwner": "", "stakeholder:technicalOwner": "admin@test.local" }),
        ],
      }),
    );
    await user.click(screen.getByText("Changes to review (1)"));
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    const cells = rows.map((r) => within(r).getAllByRole("cell").map((c) => c.textContent));
    expect(cells).toEqual([
      ["ERP Core", "stakeholder: applicationOwner", "Test Member", "(empty)"],
      ["stakeholder: technicalOwner", "(empty)", "Test Admin"],
    ]);
    await user.click(screen.getByRole("button", { name: /Import 1 row\(s\)/ }));
    expect(await screen.findByText("Import Complete")).toBeInTheDocument();
    expect(screen.getByText("1 stakeholder assigned")).toBeInTheDocument();
    expect(screen.getByText("1 stakeholder removed")).toBeInTheDocument();
    expect(screen.queryByText(/updated/)).not.toBeInTheDocument();
  });

  it("counts a refused stakeholder assignment as failed", async () => {
    mockApi.on("get", "/stakeholder-roles?type_key=Application", [
      { key: "technicalOwner", label: "Technical Owner" },
    ]);
    mockApi.on("post", "/stakeholders/bulk", (_p, body) => ({
      results: (body as { operations: { row_index: number }[] }).operations.map((o) => ({
        row_index: o.row_index,
        status: "error",
        error: "not allowed",
      })),
    }));
    const { user } = renderDialog();
    await uploadAndReport(
      workbook({ Application: [erp({ "stakeholder:technicalOwner": "admin@test.local" })] }),
    );
    await user.click(screen.getByRole("button", { name: /Import 1 row\(s\)/ }));
    expect(await screen.findByText("Import Complete")).toBeInTheDocument();
    expect(screen.getByText("1 failed")).toBeInTheDocument();
    expect(screen.queryByText(/stakeholders? assigned/)).not.toBeInTheDocument();
  });
});

describe("ImportDialog — progress and done details", () => {
  it("starts the bar at zero of every operation the report queued", async () => {
    mockApi.on("post", "/cards/bulk-create", () => new Promise(() => {}));
    const { user } = renderDialog();
    await uploadAndReport(
      workbook({
        Application: [
          app({ "rel:relAppToBC": "Finance" }),
          erp({ attr_businessCriticality: "businessCritical" }),
        ],
      }),
    );
    await user.click(screen.getByRole("button", { name: /Import 3 row\(s\)/ }));
    expect(await screen.findByText("0 / 3 (0%)")).toBeInTheDocument();
    expect(screen.queryByText(/File: cards\.xlsx/)).not.toBeInTheDocument();
    expect(screen.queryByText("Drop an Excel file here or click to browse")).not.toBeInTheDocument();
  });

  it("advances the bar as each phase finishes", async () => {
    const rels = deferred();
    mockApi.on("post", "/relations/bulk", () => rels.promise);
    const { user } = renderDialog();
    await uploadAndReport(workbook({ Application: [app({ "rel:relAppToBC": "Finance" })] }));
    await user.click(screen.getByRole("button", { name: /Import 2 row\(s\)/ }));
    expect(await screen.findByText("1 / 2 (50%)")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
    rels.resolve({ results: [{ row_index: 1, status: "upserted" }] });
    expect(await screen.findByText("Import Complete")).toBeInTheDocument();
  });

  it("can be dismissed on the report step but not while importing", async () => {
    let finish!: (value: unknown) => void;
    mockApi.on("post", "/cards/bulk-create", () => new Promise((resolve) => (finish = resolve)));
    const { user, onClose } = renderDialog();
    await uploadAndReport(workbook({ Application: [app()] }));
    await user.click(importButton());
    expect(await screen.findByText("Importing...")).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText("Importing...")).toBeInTheDocument();
    finish({
      results: [{ row_index: 1, status: "created", id: "00000000-0000-4000-8000-00000000ff00" }],
    });
    expect(await screen.findByText("Import Complete")).toBeInTheDocument();
  });

  it("shows only the chips that carry a count once done", async () => {
    const { user } = renderDialog();
    await uploadAndReport(workbook({ Application: [app()] }));
    await user.click(importButton());
    expect(await screen.findByText("Import Complete")).toBeInTheDocument();
    expect(screen.getByText("1 created")).toBeInTheDocument();
    expect(screen.getByText("check_circle")).toHaveStyle({ color: STATUS_COLORS.success });
    expect(screen.queryByText("warning")).not.toBeInTheDocument();
    for (const absent of [/updated/, /relations? added/, /relations? removed/, /stakeholder/, /failed/i]) {
      expect(screen.queryByText(absent)).not.toBeInTheDocument();
    }
    expect(screen.queryByText(/File: cards\.xlsx/)).not.toBeInTheDocument();
    expect(screen.queryByText("Importing...")).not.toBeInTheDocument();
  });

  it("marks a done step with failures with a warning icon and a collapsed list", async () => {
    mockApi.on("post", "/cards/bulk-create", (_p, body) => ({
      results: (body as BulkCreateBody).cards.map((c) => ({
        row_index: c.row_index,
        status: "failed",
        error: "name taken",
      })),
    }));
    const { user } = renderDialog();
    await uploadAndReport(workbook({ Application: [app()] }));
    await user.click(importButton());
    expect(await screen.findByText("Import Complete")).toBeInTheDocument();
    expect(screen.getByText("warning")).toHaveStyle({ color: STATUS_COLORS.warning });
    expect(screen.queryByText("check_circle")).not.toBeInTheDocument();
    expect(screen.getByText("Failed rows (1)")).toHaveTextContent("expand_more");
  });
});

describe("ImportDialog — starting over", () => {
  it("collapses the warning and change lists again after Back", async () => {
    const { user } = renderDialog();
    const file = workbook({
      Application: [erp({ attr_businessCriticality: "businessCritical", bogus: "x" })],
    });
    await uploadAndReport(file);
    await user.click(screen.getByText("Warnings (1)"));
    await user.click(screen.getByText("Changes to review (1)"));
    expect(screen.getByText("Warnings (1)")).toHaveTextContent("expand_less");
    expect(screen.getByText("Changes to review (1)")).toHaveTextContent("expand_less");

    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.queryByText(/Selected/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("alert")).toHaveLength(1);

    await uploadAndReport(file);
    expect(screen.getByText("Warnings (1)")).toHaveTextContent("expand_more");
    expect(screen.getByText("Changes to review (1)")).toHaveTextContent("expand_more");
  });

  it("collapses the failed-rows list for the next import", async () => {
    mockApi.on("post", "/cards/bulk-create", (_p, body) => ({
      results: (body as BulkCreateBody).cards.map((c) => ({
        row_index: c.row_index,
        status: "failed",
        error: "name taken",
      })),
    }));
    const { user } = renderDialog();
    await uploadAndReport(workbook({ Application: [app()] }));
    await user.click(importButton());
    await user.click(await screen.findByText("Failed rows (1)"));
    expect(screen.getByText("Failed rows (1)")).toHaveTextContent("expand_less");
    await user.click(screen.getByRole("button", { name: "Done" }));

    await uploadAndReport(workbook({ Application: [app()] }));
    await user.click(importButton());
    expect(await screen.findByText("Failed rows (1)")).toHaveTextContent("expand_more");
  });

  it("reopens on the upload step after a Cancel from the report", async () => {
    const { user, onClose, rerender } = renderDialog();
    await uploadAndReport(workbook({ Application: [app()] }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    const props = {
      onClose,
      onComplete: vi.fn(),
      allTypes: CARD_TYPES,
      relationTypes: RELATION_TYPES,
      tagGroups: TAG_GROUPS,
    };
    rerender(wrapWithProviders(<ImportDialog open={false} {...props} />));
    rerender(wrapWithProviders(<ImportDialog open {...props} />));
    expect(screen.getByText("Drop an Excel file here or click to browse")).toBeInTheDocument();
    expect(screen.queryByText(/File: cards\.xlsx/)).not.toBeInTheDocument();
  });
});
