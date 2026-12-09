import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as XLSX from "xlsx";

import SheetPreview from "./SheetPreview";
import { MAX_SHEET_COLUMNS, MAX_SHEET_ROWS } from "./sheetData";

const CSV = "text/csv";
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function workbookBlob(sheets: Record<string, unknown[][]>): Blob {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  }
  return new Blob([XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer]);
}

/** The grid as text, row by row, headers included. */
function gridText(): string[][] {
  const table = screen.getByTestId("file-preview-sheet");
  return within(table)
    .getAllByRole("row")
    .map((row) => Array.from(row.children, (cell) => cell.textContent ?? ""));
}

describe("SheetPreview", () => {
  it("shows a CSV as a grid with the sheet's column letters and row numbers", async () => {
    render(<SheetPreview blob={new Blob(["id,name\n7,Ann\n"])} mimeType={CSV} />);
    expect(screen.getByRole("progressbar", { name: "Loading preview" })).toBeInTheDocument();
    await screen.findByTestId("file-preview-sheet");
    expect(gridText()).toEqual([
      ["", "A", "B"],
      ["1", "id", "name"],
      ["2", "7", "Ann"],
    ]);
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    // One sheet: no tabs, and nothing was cut.
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("marks the letters as column headers and the numbers as row headers", async () => {
    render(<SheetPreview blob={new Blob(["a\n"])} mimeType={CSV} />);
    const table = await screen.findByTestId("file-preview-sheet");
    expect(within(table).getByRole("columnheader", { name: "A" })).toHaveAttribute("scope", "col");
    expect(within(table).getByRole("rowheader", { name: "1" })).toHaveAttribute("scope", "row");
    expect(within(table).getByRole("cell", { name: "a" })).toHaveAttribute("title", "a");
  });

  it("gives an empty cell no tooltip", async () => {
    render(<SheetPreview blob={new Blob(["a,,c\n"])} mimeType={CSV} />);
    const table = await screen.findByTestId("file-preview-sheet");
    const cells = within(table).getAllByRole("cell");
    expect(cells.map((c) => c.getAttribute("title"))).toEqual(["a", null, "c"]);
  });

  it("keeps the grid left-to-right whatever the page's direction", async () => {
    render(<SheetPreview blob={new Blob(["a\n"])} mimeType={CSV} />);
    expect(await screen.findByTestId("file-preview-sheet")).toHaveAttribute("dir", "ltr");
  });

  it("offers one tab per sheet and switches between them", async () => {
    const user = userEvent.setup();
    render(
      <SheetPreview
        blob={workbookBlob({ People: [["Ann"]], Costs: [["Total", 42]] })}
        mimeType={XLSX_MIME}
      />,
    );
    const tabs = await screen.findByRole("tablist", { name: "Sheets" });
    expect(within(tabs).getAllByRole("tab").map((t) => t.textContent)).toEqual(["People", "Costs"]);
    expect(within(tabs).getByRole("tab", { name: "People" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(gridText()).toEqual([
      ["", "A"],
      ["1", "Ann"],
    ]);

    await user.click(within(tabs).getByRole("tab", { name: "Costs" }));
    expect(within(tabs).getByRole("tab", { name: "Costs" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(gridText()).toEqual([
      ["", "A", "B"],
      ["1", "Total", "42"],
    ]);
  });

  it("says a sheet is empty instead of drawing an empty grid", async () => {
    const user = userEvent.setup();
    render(
      <SheetPreview blob={workbookBlob({ Data: [["x"]], Blank: [] })} mimeType={XLSX_MIME} />,
    );
    await user.click(await screen.findByRole("tab", { name: "Blank" }));
    expect(screen.getByText("This sheet is empty.")).toBeInTheDocument();
    expect(screen.queryByTestId("file-preview-sheet")).not.toBeInTheDocument();
  });

  it("says when rows were cut", async () => {
    const csv = Array.from({ length: MAX_SHEET_ROWS + 1 }, (_, i) => `r${i}`).join("\n");
    render(<SheetPreview blob={new Blob([csv])} mimeType={CSV} />);
    await screen.findByTestId("file-preview-sheet");
    expect(screen.getByRole("alert").textContent).toBe("Only the first 1,000 rows are shown.");
    expect(gridText()).toHaveLength(MAX_SHEET_ROWS + 1);
  });

  it("says when columns were cut", async () => {
    const header = Array.from({ length: MAX_SHEET_COLUMNS + 1 }, (_, i) => `c${i}`);
    render(<SheetPreview blob={workbookBlob({ Wide: [header] })} mimeType={XLSX_MIME} />);
    await screen.findByTestId("file-preview-sheet");
    expect(screen.getByRole("alert").textContent).toBe("Only the first 100 columns are shown.");
    expect(gridText()[0]).toHaveLength(MAX_SHEET_COLUMNS + 1);
  });

  it("says both when rows and columns were cut", async () => {
    const rows = Array.from({ length: MAX_SHEET_ROWS + 1 }, () =>
      Array.from({ length: MAX_SHEET_COLUMNS + 1 }, () => 1),
    );
    render(<SheetPreview blob={workbookBlob({ Big: rows })} mimeType={XLSX_MIME} />);
    await screen.findByTestId("file-preview-sheet", undefined, { timeout: 10_000 });
    expect(screen.getByRole("alert").textContent).toBe(
      "Only the first 1,000 rows are shown. Only the first 100 columns are shown.",
    );
  });

  it("goes back to the first sheet when another file is shown", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <SheetPreview blob={workbookBlob({ One: [["a"]], Two: [["b"]] })} mimeType={XLSX_MIME} />,
    );
    await user.click(await screen.findByRole("tab", { name: "Two" }));
    rerender(
      <SheetPreview blob={workbookBlob({ First: [["c"]], Last: [["d"]] })} mimeType={XLSX_MIME} />,
    );
    expect(await screen.findByRole("tab", { name: "First" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(gridText()[1]).toEqual(["1", "c"]);
  });

  it("says the file cannot be shown when it is not a spreadsheet after all", async () => {
    // A zip signature with nothing behind it: SheetJS refuses it.
    const notAWorkbook = new Blob([new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0])]);
    render(<SheetPreview blob={notAWorkbook} mimeType={XLSX_MIME} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This file cannot be shown here. Download it to open it.",
    );
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
});
