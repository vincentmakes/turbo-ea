import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";

import {
  MAX_DELIMITED_BYTES,
  MAX_SHEET_COLUMNS,
  MAX_SHEET_ROWS,
  columnLetter,
  isWorkbookContainer,
  readSheets,
} from "./sheetData";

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
    const [sheet, ...rest] = readSheets(utf8('id,name\n1,"Müller, A"\n2,Zoë\n'));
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
    const [sheet] = readSheets(utf8("007,2026-01-02,1e5,TRUE\n"));
    expect(sheet.rows).toEqual([["007", "2026-01-02", "1e5", "TRUE"]]);
  });

  it("decodes a UTF-16 file by its byte order mark", () => {
    const text = "a,b\né,ü\n";
    const buf = new Uint8Array(2 + text.length * 2);
    buf.set([0xff, 0xfe]);
    for (let i = 0; i < text.length; i++) buf[2 + i * 2] = text.charCodeAt(i);
    expect(readSheets(buf.buffer)[0].rows).toEqual([
      ["a", "b"],
      ["é", "ü"],
    ]);
  });

  it("reads the whole file, not just the first megabyte of text", () => {
    // 200 rows of ~6 KB each: past the text preview's cut, still under the row cap.
    const line = `${"x".repeat(6000)},end\n`;
    const [sheet] = readSheets(utf8(line.repeat(200)));
    expect(sheet.rows).toHaveLength(200);
    expect(sheet.rows[199][1]).toBe("end");
  });

  it("pads a short row to the sheet's width", () => {
    const [sheet] = readSheets(utf8("a,b,c\n1\n"));
    expect(sheet.rows).toEqual([
      ["a", "b", "c"],
      ["1", "", ""],
    ]);
    expect(sheet.columnCount).toBe(3);
  });

  it("takes the widest row as the sheet's width, wherever it is", () => {
    const [sheet] = readSheets(utf8("a\n1,2,3\nx,y\n"));
    expect(sheet.columnCount).toBe(3);
    expect(sheet.rows).toEqual([
      ["a", "", ""],
      ["1", "2", "3"],
      ["x", "y", ""],
    ]);
  });

  // SheetJS guesses a format from the opening characters of text it is given:
  // "TABL" is a DIF file (read as empty), "<" is HTML. A CSV is never handed to it.
  it.each([
    ["TABLE_NAME,COLUMN_NAME\norders,id\n", [["TABLE_NAME", "COLUMN_NAME"], ["orders", "id"]]],
    ["<tag>,b\n1,2\n", [["<tag>", "b"], ["1", "2"]]],
    ["ID,name\n1,x\n", [["ID", "name"], ["1", "x"]]],
  ])("reads a CSV whose first cell looks like another format: %j", (text, rows) => {
    expect(readSheets(utf8(text))[0].rows).toEqual(rows);
  });

  it("is one unnamed sheet", () => {
    const sheets = readSheets(utf8("a\n"));
    expect(sheets).toHaveLength(1);
    expect(sheets[0].name).toBe("");
  });

  it("reads an empty file as no rows", () => {
    expect(readSheets(new ArrayBuffer(0))).toEqual([
      { name: "", rows: [], columnCount: 0, moreRows: false, moreColumns: false },
    ]);
  });

  it("cuts a CSV wider than the column cap and says so", () => {
    const wide = (n: number) => Array.from({ length: n }, (_, i) => `c${i + 1}`).join(",");
    const [atCap] = readSheets(utf8(wide(MAX_SHEET_COLUMNS)));
    expect(atCap.columnCount).toBe(MAX_SHEET_COLUMNS);
    expect(atCap.moreColumns).toBe(false);

    const [past] = readSheets(utf8(wide(MAX_SHEET_COLUMNS + 1)));
    expect(past.columnCount).toBe(MAX_SHEET_COLUMNS);
    expect(past.rows[0]).toHaveLength(MAX_SHEET_COLUMNS);
    expect(past.rows[0][MAX_SHEET_COLUMNS - 1]).toBe(`c${MAX_SHEET_COLUMNS}`);
    expect(past.moreColumns).toBe(true);
  });

  it("stops decoding at the byte cap, drops the half row there and says there is more", () => {
    expect(MAX_DELIMITED_BYTES).toBe(8 * 1024 * 1024);
    // Three rows of 3 MB each: the cap falls inside the third.
    const line = `${"x".repeat(3 * 1024 * 1024 - 5)},end\n`;
    const [sheet] = readSheets(utf8(line.repeat(3)));
    expect(sheet.rows).toHaveLength(2);
    expect(sheet.rows[1][1]).toBe("end");
    expect(sheet.moreRows).toBe(true);
  });

  it("keeps the last row of a file exactly at the byte cap", () => {
    const line = `${"x".repeat(4 * 1024 * 1024 - 5)},end\n`;
    const [sheet] = readSheets(utf8(line.repeat(2)));
    expect(sheet.rows).toHaveLength(2);
    expect(sheet.moreRows).toBe(false);
  });
});

describe("readSheets — a CSV stored under a workbook type", () => {
  // A .csv uploaded before MIME types were canonical can be stored as
  // application/vnd.ms-excel. The bytes decide, so its accents survive.
  it("reads text as delimited text whatever the file was called", () => {
    const [sheet] = readSheets(utf8("Größe;Ort\n12;München\n"));
    expect(sheet.rows).toEqual([
      ["Größe", "Ort"],
      ["12", "München"],
    ]);
  });
});

describe("isWorkbookContainer", () => {
  const bytes = (...values: number[]) => new Uint8Array(values).buffer as ArrayBuffer;

  it("recognises a zip (XLSX, ODS) and an OLE2 file (XLS) by their leading bytes", () => {
    expect(isWorkbookContainer(bytes(0x50, 0x4b, 0x03, 0x04, 0x14))).toBe(true);
    expect(isWorkbookContainer(bytes(0x50, 0x4b, 0x03, 0x04))).toBe(true);
    expect(isWorkbookContainer(bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00))).toBe(
      true,
    );
    expect(isWorkbookContainer(workbook({ A: [["a"]] }))).toBe(true);
    expect(isWorkbookContainer(workbook({ A: [["a"]] }, "xls"))).toBe(true);
    expect(isWorkbookContainer(workbook({ A: [["a"]] }, "ods"))).toBe(true);
  });

  it("takes anything else for text", () => {
    expect(isWorkbookContainer(new ArrayBuffer(0))).toBe(false);
    expect(isWorkbookContainer(utf8("PK,price\n"))).toBe(false);
    // Every byte of the signature counts, and a cut-off one is not a match.
    expect(isWorkbookContainer(bytes(0x50, 0x4b, 0x03))).toBe(false);
    expect(isWorkbookContainer(bytes(0x50, 0x4b, 0x03, 0x05))).toBe(false);
    expect(isWorkbookContainer(bytes(0x51, 0x4b, 0x03, 0x04))).toBe(false);
    expect(isWorkbookContainer(bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a))).toBe(false);
    expect(isWorkbookContainer(bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe2))).toBe(false);
  });
});

describe("readSheets — row and column caps", () => {
  const csvRows = (n: number) => Array.from({ length: n }, (_, i) => `r${i + 1}`).join("\n");

  it("keeps a sheet exactly at the row cap whole", () => {
    const [sheet] = readSheets(utf8(csvRows(MAX_SHEET_ROWS)));
    expect(sheet.rows).toHaveLength(MAX_SHEET_ROWS);
    expect(sheet.rows[MAX_SHEET_ROWS - 1]).toEqual([`r${MAX_SHEET_ROWS}`]);
    expect(sheet.moreRows).toBe(false);
  });

  it("cuts a sheet one row past the cap and says so", () => {
    const [sheet] = readSheets(utf8(csvRows(MAX_SHEET_ROWS + 1)));
    expect(sheet.rows).toHaveLength(MAX_SHEET_ROWS);
    expect(sheet.rows[MAX_SHEET_ROWS - 1]).toEqual([`r${MAX_SHEET_ROWS}`]);
    expect(sheet.moreRows).toBe(true);
  });

  it("cuts a long workbook sheet too", () => {
    const rows = Array.from({ length: MAX_SHEET_ROWS + 500 }, (_, i) => [i + 1]);
    const [sheet] = readSheets(workbook({ Long: rows }));
    expect(sheet.rows).toHaveLength(MAX_SHEET_ROWS);
    expect(sheet.rows[0]).toEqual(["1"]);
    expect(sheet.moreRows).toBe(true);
  });

  it("keeps a sheet exactly at the column cap whole", () => {
    const header = Array.from({ length: MAX_SHEET_COLUMNS }, (_, i) => `c${i + 1}`);
    const [sheet] = readSheets(workbook({ Wide: [header] }));
    expect(sheet.columnCount).toBe(MAX_SHEET_COLUMNS);
    expect(sheet.rows[0]).toHaveLength(MAX_SHEET_COLUMNS);
    expect(sheet.rows[0][MAX_SHEET_COLUMNS - 1]).toBe(`c${MAX_SHEET_COLUMNS}`);
    expect(sheet.moreColumns).toBe(false);
  });

  it("cuts a sheet one column past the cap and says so", () => {
    const header = Array.from({ length: MAX_SHEET_COLUMNS + 1 }, (_, i) => `c${i + 1}`);
    const [sheet] = readSheets(workbook({ Wide: [header] }));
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
    expect(readSheets(buf)[0].rows).toEqual([["2026-03-05"]]);
  });

  it("starts at the sheet's first row and column even when the data does not", () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([["x"]], { origin: "B3" });
    XLSX.utils.book_append_sheet(wb, ws, "Offset");
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const [sheet] = readSheets(buf);
    // Row 3, column B: the grid's own numbering stays the spreadsheet's.
    expect(sheet.rows).toEqual([
      ["", ""],
      ["", ""],
      ["", "x"],
    ]);
    expect(sheet.columnCount).toBe(2);
  });

  it("reads an empty sheet as no rows", () => {
    const [sheet] = readSheets(workbook({ Empty: [] }));
    expect(sheet).toEqual({
      name: "Empty",
      rows: [],
      columnCount: 0,
      moreRows: false,
      moreColumns: false,
    });
  });

  it.each(["xls", "ods"] as const)("reads a .%s workbook", (bookType) => {
    const sheets = readSheets(workbook({ Old: [["a", 1]], Two: [["b"]] }, bookType));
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
