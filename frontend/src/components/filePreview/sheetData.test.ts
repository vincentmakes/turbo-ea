import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";

import { MAX_SHEET_COLUMNS, MAX_SHEET_ROWS, columnLetter, readSheets } from "./sheetData";

const CSV = "text/csv";
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const XLS_MIME = "application/vnd.ms-excel";
const ODS_MIME = "application/vnd.oasis.opendocument.spreadsheet";

const utf8 = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

function workbook(sheets: Record<string, unknown[][]>, bookType: XLSX.BookType = "xlsx") {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  }
  return XLSX.write(wb, { type: "array", bookType }) as ArrayBuffer;
}

describe("readSheets — CSV", () => {
  it("reads the rows as text, in order", () => {
    const [sheet, ...rest] = readSheets(utf8('id,name\n1,"Müller, A"\n2,Zoë\n'), CSV);
    expect(rest).toEqual([]);
    expect(sheet.rows).toEqual([
      ["id", "name"],
      ["1", "Müller, A"],
      ["2", "Zoë"],
    ]);
    expect(sheet.columnCount).toBe(2);
    expect(sheet.moreRows).toBe(false);
    expect(sheet.moreColumns).toBe(false);
  });

  it("keeps a field as typed: no number, date or leading-zero conversion", () => {
    const [sheet] = readSheets(utf8("007,2026-01-02,1e5,TRUE\n"), CSV);
    expect(sheet.rows).toEqual([["007", "2026-01-02", "1e5", "TRUE"]]);
  });

  it("decodes a UTF-16 file by its byte order mark", () => {
    const text = "a,b\né,ü\n";
    const buf = new Uint8Array(2 + text.length * 2);
    buf.set([0xff, 0xfe]);
    for (let i = 0; i < text.length; i++) buf[2 + i * 2] = text.charCodeAt(i);
    expect(readSheets(buf.buffer, CSV)[0].rows).toEqual([
      ["a", "b"],
      ["é", "ü"],
    ]);
  });

  it("reads the whole file, not just the first megabyte of text", () => {
    // 200 rows of ~6 KB each: past the text preview's cut, still under the row cap.
    const line = `${"x".repeat(6000)},end\n`;
    const [sheet] = readSheets(utf8(line.repeat(200)), CSV);
    expect(sheet.rows).toHaveLength(200);
    expect(sheet.rows[199][1]).toBe("end");
  });

  it("pads a short row to the sheet's width", () => {
    const [sheet] = readSheets(utf8("a,b,c\n1\n"), CSV);
    expect(sheet.rows).toEqual([
      ["a", "b", "c"],
      ["1", "", ""],
    ]);
  });
});

describe("readSheets — row and column caps", () => {
  const csvRows = (n: number) => Array.from({ length: n }, (_, i) => `r${i + 1}`).join("\n");

  it("keeps a sheet exactly at the row cap whole", () => {
    const [sheet] = readSheets(utf8(csvRows(MAX_SHEET_ROWS)), CSV);
    expect(sheet.rows).toHaveLength(MAX_SHEET_ROWS);
    expect(sheet.rows[MAX_SHEET_ROWS - 1]).toEqual([`r${MAX_SHEET_ROWS}`]);
    expect(sheet.moreRows).toBe(false);
  });

  it("cuts a sheet one row past the cap and says so", () => {
    const [sheet] = readSheets(utf8(csvRows(MAX_SHEET_ROWS + 1)), CSV);
    expect(sheet.rows).toHaveLength(MAX_SHEET_ROWS);
    expect(sheet.rows[MAX_SHEET_ROWS - 1]).toEqual([`r${MAX_SHEET_ROWS}`]);
    expect(sheet.moreRows).toBe(true);
  });

  it("cuts a long workbook sheet too", () => {
    const rows = Array.from({ length: MAX_SHEET_ROWS + 500 }, (_, i) => [i + 1]);
    const [sheet] = readSheets(workbook({ Long: rows }), XLSX_MIME);
    expect(sheet.rows).toHaveLength(MAX_SHEET_ROWS);
    expect(sheet.rows[0]).toEqual(["1"]);
    expect(sheet.moreRows).toBe(true);
  });

  it("keeps a sheet exactly at the column cap whole", () => {
    const header = Array.from({ length: MAX_SHEET_COLUMNS }, (_, i) => `c${i + 1}`);
    const [sheet] = readSheets(workbook({ Wide: [header] }), XLSX_MIME);
    expect(sheet.columnCount).toBe(MAX_SHEET_COLUMNS);
    expect(sheet.rows[0]).toHaveLength(MAX_SHEET_COLUMNS);
    expect(sheet.rows[0][MAX_SHEET_COLUMNS - 1]).toBe(`c${MAX_SHEET_COLUMNS}`);
    expect(sheet.moreColumns).toBe(false);
  });

  it("cuts a sheet one column past the cap and says so", () => {
    const header = Array.from({ length: MAX_SHEET_COLUMNS + 1 }, (_, i) => `c${i + 1}`);
    const [sheet] = readSheets(workbook({ Wide: [header] }), XLSX_MIME);
    expect(sheet.columnCount).toBe(MAX_SHEET_COLUMNS);
    expect(sheet.rows[0]).toHaveLength(MAX_SHEET_COLUMNS);
    expect(sheet.rows[0][MAX_SHEET_COLUMNS - 1]).toBe(`c${MAX_SHEET_COLUMNS}`);
    expect(sheet.moreColumns).toBe(true);
  });

  it("caps at 1,000 rows and 100 columns", () => {
    expect(MAX_SHEET_ROWS).toBe(1000);
    expect(MAX_SHEET_COLUMNS).toBe(100);
  });
});

describe("readSheets — workbooks", () => {
  it("returns every sheet in workbook order, cells as the text shown", () => {
    const sheets = readSheets(
      workbook({
        People: [
          ["Name", "Age", "Active"],
          ["Ann", 31, true],
        ],
        Second: [["only"]],
      }),
      XLSX_MIME,
    );
    expect(sheets.map((s) => s.name)).toEqual(["People", "Second"]);
    expect(sheets[0].rows).toEqual([
      ["Name", "Age", "Active"],
      ["Ann", "31", "TRUE"],
    ]);
    expect(sheets[0].columnCount).toBe(3);
    expect(sheets[1].rows).toEqual([["only"]]);
  });

  it("shows a date cell as its formatted date, not a serial number", () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([[new Date(Date.UTC(2026, 2, 5))]], { dateNF: "yyyy-mm-dd" });
    XLSX.utils.book_append_sheet(wb, ws, "Dates");
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    expect(readSheets(buf, XLSX_MIME)[0].rows).toEqual([["2026-03-05"]]);
  });

  it("starts at the sheet's first row and column even when the data does not", () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([["x"]], { origin: "B3" });
    XLSX.utils.book_append_sheet(wb, ws, "Offset");
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const [sheet] = readSheets(buf, XLSX_MIME);
    // Row 3, column B: the grid's own numbering stays the spreadsheet's.
    expect(sheet.rows).toEqual([
      ["", ""],
      ["", ""],
      ["", "x"],
    ]);
    expect(sheet.columnCount).toBe(2);
  });

  it("reads an empty sheet as no rows", () => {
    const [sheet] = readSheets(workbook({ Empty: [] }), XLSX_MIME);
    expect(sheet).toEqual({
      name: "Empty",
      rows: [],
      columnCount: 0,
      moreRows: false,
      moreColumns: false,
    });
  });

  it.each([
    ["xls", XLS_MIME],
    ["ods", ODS_MIME],
  ] as const)("reads a legacy .%s workbook", (bookType, mime) => {
    const sheets = readSheets(workbook({ Old: [["a", 1]], Two: [["b"]] }, bookType), mime);
    expect(sheets.map((s) => s.name)).toEqual(["Old", "Two"]);
    expect(sheets[0].rows).toEqual([["a", "1"]]);
  });
});

describe("columnLetter", () => {
  it("names columns the way a spreadsheet does", () => {
    expect(columnLetter(0)).toBe("A");
    expect(columnLetter(25)).toBe("Z");
    expect(columnLetter(26)).toBe("AA");
    expect(columnLetter(99)).toBe("CV");
  });
});
