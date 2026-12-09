/**
 * The start of a delimited text file (CSV) as rows of fields.
 *
 * Written here rather than handed to SheetJS: given text, SheetJS first guesses
 * a format from the opening characters, so a CSV whose header starts with
 * `TABLE_NAME` is read as a DIF file (and comes back empty) and one that starts
 * with `<` as HTML. A file stored as CSV is CSV. Every field stays the text
 * that was typed ("007" stays "007"), and reading stops at the row cap.
 */

const DELIMITERS = [",", ";", "\t", "|"] as const;

/** Excel's own hint, on a first line of its own: `sep=;`. */
const SEPARATOR_HINT = /^sep=(.)(\r\n|\n|\r|$)/;

/**
 * The delimiter of a file, from its first record: whichever candidate occurs
 * most often outside quotes, a comma when none does.
 */
export function detectDelimiter(text: string): string {
  const counts = new Map<string, number>(DELIMITERS.map((d) => [d, 0]));
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (quoted) continue;
    else if (ch === "\n" || ch === "\r") break;
    else if (counts.has(ch)) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  let best: string = DELIMITERS[0];
  for (const candidate of DELIMITERS) {
    if ((counts.get(candidate) ?? 0) > (counts.get(best) ?? 0)) best = candidate;
  }
  return best;
}

export interface DelimitedRows {
  rows: string[][];
  /** The text holds more rows than `maxRows`. */
  more: boolean;
}

/**
 * Up to `maxRows` records of `text`. A quoted field may hold the delimiter, a
 * line break and a doubled quote; a line ends with LF, CRLF or CR; a final
 * line break starts no extra row.
 */
export function parseDelimited(text: string, maxRows: number): DelimitedRows {
  let start = 0;
  let delimiter: string;
  const hint = SEPARATOR_HINT.exec(text);
  if (hint) {
    delimiter = hint[1];
    start = hint[0].length;
  } else {
    delimiter = detectDelimiter(text);
  }

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  /** Something of the current record has been read (so it counts as a row). */
  let open = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
      continue;
    }
    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      if (rows.length === maxRows) return { rows, more: true };
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      open = false;
      continue;
    }
    open = true;
    if (ch === '"' && field === "") quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else field += ch;
  }
  if (open) {
    if (rows.length === maxRows) return { rows, more: true };
    row.push(field);
    rows.push(row);
  }
  return { rows, more: false };
}
