/**
 * Reads the start of a spreadsheet (CSV, XLSX, XLS, ODS) for the preview.
 *
 * Cells come back as the text the spreadsheet shows (a date as its formatted
 * date, not a serial number). Only the first rows and columns are read: a
 * preview is for recognising a file, and a 20 MB workbook parsed whole on the
 * main thread freezes the tab.
 */
import * as XLSX from "xlsx";

import { decodeText } from "@/lib/filePreview";

export const MAX_SHEET_ROWS = 1000;
export const MAX_SHEET_COLUMNS = 100;

export interface PreviewSheet {
  name: string;
  /** Row by row from the sheet's first row, every row `columnCount` long. */
  rows: string[][];
  columnCount: number;
  /** The sheet has more rows than `rows` holds. */
  moreRows: boolean;
  /** The sheet has more columns than `columnCount`. */
  moreColumns: boolean;
}

function readWorkbook(buffer: ArrayBuffer, mimeType: string): XLSX.WorkBook {
  // One row past the cap, so "there is more" needs no second read.
  const sheetRows = MAX_SHEET_ROWS + 1;
  if (mimeType === "text/csv") {
    // SheetJS reads CSV bytes as Latin-1 unless told otherwise; decode first.
    // `raw` keeps every field as typed ("007" stays "007").
    return XLSX.read(decodeText(buffer, buffer.byteLength).text, {
      type: "string",
      raw: true,
      sheetRows,
    });
  }
  return XLSX.read(buffer, { type: "array", sheetRows });
}

function readSheet(name: string, ws: XLSX.WorkSheet | undefined): PreviewSheet {
  const empty = { name, rows: [], columnCount: 0, moreRows: false, moreColumns: false };
  const ref = ws?.["!ref"];
  if (!ws || !ref) return empty;
  const range = XLSX.utils.decode_range(ref);
  const rowCount = range.e.r + 1;
  const totalColumns = range.e.c + 1;
  const columnCount = Math.min(totalColumns, MAX_SHEET_COLUMNS);
  const rows = XLSX.utils.sheet_to_json<string[]>(ws, {
    header: 1,
    raw: false,
    defval: "",
    blankrows: true,
    // From A1, so the row numbers and column letters shown are the sheet's own.
    range: {
      s: { r: 0, c: 0 },
      e: { r: Math.min(rowCount, MAX_SHEET_ROWS) - 1, c: columnCount - 1 },
    },
  });
  return {
    name,
    rows: rows.map((row) => row.map((cell) => String(cell))),
    columnCount,
    moreRows: rowCount > MAX_SHEET_ROWS,
    moreColumns: totalColumns > MAX_SHEET_COLUMNS,
  };
}

/** Every sheet of the file, in workbook order. Throws when the file cannot be read. */
export function readSheets(buffer: ArrayBuffer, mimeType: string): PreviewSheet[] {
  const wb = readWorkbook(buffer, mimeType);
  return wb.SheetNames.map((name) => readSheet(name, wb.Sheets[name]));
}

/** Spreadsheet column letters: 0 → A, 26 → AA. */
export function columnLetter(index: number): string {
  return XLSX.utils.encode_col(index);
}
