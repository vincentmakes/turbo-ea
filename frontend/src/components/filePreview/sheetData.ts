/**
 * Reads the start of a spreadsheet (CSV, XLSX, XLS, ODS) for the preview.
 *
 * Cells come back as the text the spreadsheet shows (a date as its formatted
 * date, not a serial number). Only the first rows and columns are kept: a
 * preview is for recognising a file. A CSV is read no further than the cap;
 * a workbook is still unpacked whole by SheetJS before the cap applies, so a
 * very large one takes a few seconds to open.
 */
import * as XLSX from "xlsx";

import { decodeText } from "@/lib/filePreview";

import { parseDelimited } from "./delimitedText";

export const MAX_SHEET_ROWS = 1000;
export const MAX_SHEET_COLUMNS = 100;
/** A CSV is decoded this far; 1,000 rows that need more are cut as "more rows". */
export const MAX_DELIMITED_BYTES = 8 * 1024 * 1024;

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

/** Leading bytes of the two workbook containers: zip (XLSX, ODS) and OLE2 (XLS). */
const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
const OLE2_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return bytes.length >= signature.length && signature.every((byte, i) => bytes[i] === byte);
}

/**
 * Whether the bytes are a workbook container rather than delimited text.
 *
 * Decided from the bytes, not the stored MIME type: a `.csv` uploaded before
 * MIME types were canonical can be stored as `application/vnd.ms-excel` (what
 * Windows calls it), and SheetJS reads CSV bytes as Latin-1.
 */
export function isWorkbookContainer(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, OLE2_SIGNATURE.length));
  return startsWith(bytes, ZIP_SIGNATURE) || startsWith(bytes, OLE2_SIGNATURE);
}

function readDelimited(buffer: ArrayBuffer): PreviewSheet {
  const { text, truncated } = decodeText(buffer, MAX_DELIMITED_BYTES);
  const parsed = parseDelimited(text, MAX_SHEET_ROWS);
  // Cut mid-file, the last row read may be half a row.
  const rows = truncated && !parsed.more ? parsed.rows.slice(0, -1) : parsed.rows;
  const widest = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const columnCount = Math.min(widest, MAX_SHEET_COLUMNS);
  return {
    name: "",
    rows: rows.map((row) => Array.from({ length: columnCount }, (_, c) => row[c] ?? "")),
    columnCount,
    moreRows: parsed.more || truncated,
    moreColumns: widest > MAX_SHEET_COLUMNS,
  };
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
export function readSheets(buffer: ArrayBuffer): PreviewSheet[] {
  if (!isWorkbookContainer(buffer)) return [readDelimited(buffer)];
  // One row past the cap, so "there is more" needs no second read.
  const wb = XLSX.read(buffer, { type: "array", sheetRows: MAX_SHEET_ROWS + 1 });
  return wb.SheetNames.map((name) => readSheet(name, wb.Sheets[name]));
}

/** Spreadsheet column letters: 0 → A, 26 → AA. */
export function columnLetter(index: number): string {
  return XLSX.utils.encode_col(index);
}
