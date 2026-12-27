/** What makes a spreadsheet read a cell as a formula. Mirrors `_FORMULA_PREFIXES`
 *  in `backend/app/api/v1/audit_log.py`; keep the two alike. */
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * One cell of a CSV file built in the browser: nothing for a missing value, an
 * apostrophe before text a spreadsheet would run as a formula (the rule of the
 * backend's `csv_safe`), and quotes where the text holds a separator.
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  const safe = FORMULA_PREFIX.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
