// One rule for every AG Grid in the app: typing what a cell SHOWS into its
// header filter finds the row, and sorting a column follows what it shows.
//
// AG Grid does neither by itself. Its text filter, its quick filter and its
// sort all read a column's raw value (`field` / `valueGetter`) and never the
// `valueFormatter` or the `cellRenderer`, so a column that holds a key or an id
// and displays a label filters on text the user cannot see (#1470: "Created
// by" held a user id; "Contains Jane" matched nothing).
//
// `displayColumns` closes that gap once, for every column of a grid: a
// column's `valueFormatter` is its display text, and this mapper points the
// filter, the quick filter and the sort at it. Every grid passes its column
// defs through it (`displayColumns.sourceScan.test.ts` fails one that does
// not), innermost: `applyOrder(applyFrozen(displayColumns(cols)))`.
//
// What a column may still declare itself, and it always wins:
//   - `filterValueGetter`  when the filter text is more than the cell text
//                          (stakeholders: names AND emails);
//   - `comparator`         when the order is a rank or a separate sort key
//                          (lifecycle phases, severities, an extension's
//                          `sortValue`) rather than the text;
//   - `getQuickFilterText`.
import type { ColDef } from "ag-grid-community";

export interface DisplayColumnsOptions {
  /**
   * The server pages and orders the rows (Resources). A client comparator on
   * the label would reorder each loaded page against the server's order, so
   * none is installed.
   */
  serverSorted?: boolean;
  /** UI locale, for collation. Defaults to the page's language (`<html lang>`). */
  locale?: string;
}

/** The slice of a row AG Grid hands a getter; tests pass `{ data }` alone. */
interface RowParams {
  data?: unknown;
  node?: unknown;
  colDef?: unknown;
  column?: unknown;
  api?: unknown;
  context?: unknown;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- AG Grid's own callback params are generic over row and value
type AnyFn = (params: any) => any;

/** Filters that compare a typed value: their input must stay the raw value. */
const TEXT_FILTER = "agTextColumnFilter";

const collators = new Map<string, Intl.Collator>();

/**
 * The language the app is shown in: App.tsx keeps `<html lang>` on it. Empty
 * when it is unset, which `collatorFor` reads as the runtime's own locale.
 */
function pageLocale(): string {
  return document.documentElement.lang;
}

function collatorFor(locale: string): Intl.Collator {
  let collator = collators.get(locale);
  if (!collator) {
    // Built here rather than at module level, so it is evaluated when a
    // comparator is made (and a test can see it), not when the module loads.
    const collation: Intl.CollatorOptions = { numeric: true, sensitivity: "base" };
    try {
      collator = new Intl.Collator(locale || undefined, collation);
    } catch {
      // An admin-added language code the runtime cannot parse: the runtime's
      // own collation is still a sound order.
      collator = new Intl.Collator(undefined, collation);
    }
    collators.set(locale, collator);
  }
  return collator;
}

export function isBlankValue(value: unknown): boolean {
  if (value === null || value === undefined || value === "") return true;
  return Array.isArray(value) && value.length === 0;
}

/**
 * A column filters as text unless it names a typed filter or its own component.
 * `filter: false` answers true on purpose: a column with no header filter still
 * feeds the quick filter and the cell menu's Copy / filter text through
 * `filterValueGetter`, so it needs the display text all the same.
 */
export function usesTextFilter(col: ColDef): boolean {
  const filter = col.filter;
  if (filter === undefined || filter === null || typeof filter === "boolean") return true;
  return filter === TEXT_FILTER;
}

function fieldValue(data: unknown, field: string): unknown {
  let current: unknown = data;
  for (const part of field.split(".")) {
    if (current === null || current === undefined) return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

/** The column's raw value for a row: its `valueGetter`, else its `field`. */
export function rawColumnValue(col: ColDef, params: RowParams): unknown {
  if (typeof col.valueGetter === "function") return (col.valueGetter as AnyFn)(params);
  if (typeof col.field === "string") return fieldValue(params.data, col.field);
  return undefined;
}

function formatted(col: ColDef, value: unknown, params: RowParams): string {
  const out = (col.valueFormatter as AnyFn)({
    value,
    data: params.data,
    node: params.node,
    colDef: params.colDef ?? col,
    column: params.column,
    api: params.api,
    context: params.context,
  });
  return out === null || out === undefined ? String(value) : String(out);
}

/**
 * The text a column shows for a row: its formatter over the raw value, the
 * raw value as text when it has no formatter, and "" for a blank cell.
 */
export function columnDisplayText(col: ColDef, params: RowParams): string {
  const raw = rawColumnValue(col, params);
  if (isBlankValue(raw)) return "";
  if (typeof col.valueFormatter !== "function") return String(raw);
  return formatted(col, raw, params);
}

/**
 * A raw value that already orders correctly without its label: a number, a
 * boolean, or a string that starts with an ISO date (`YYYY-MM-DD`).
 */
function isOrdered(value: unknown): boolean {
  const kind = typeof value;
  if (kind === "number" || kind === "boolean") return true;
  return kind === "string" && /^\d{4}-\d{2}-\d{2}/.test(value as string);
}

function displayComparator(col: ColDef, collator: Intl.Collator) {
  return (a: unknown, b: unknown, nodeA?: { data?: unknown }, nodeB?: { data?: unknown }) => {
    const blankA = isBlankValue(a);
    const blankB = isBlankValue(b);
    if (blankA || blankB) return Number(blankB) - Number(blankA);
    if (typeof a === typeof b && isOrdered(a) && isOrdered(b)) {
      if (a === b) return 0;
      return (a as number) < (b as number) ? -1 : 1;
    }
    return collator.compare(
      formatted(col, a, { data: nodeA?.data, node: nodeA }),
      formatted(col, b, { data: nodeB?.data, node: nodeB }),
    );
  };
}

/**
 * The comparator for a column whose VALUE is a sort key that its text does
 * not order by — an extension column's `sortValue` beside its display text.
 * Declaring it keeps the mapper from sorting such a column by its label.
 * Blanks first, numbers numerically, anything else as text.
 */
export function compareSortKeys(a: unknown, b: unknown): number {
  const blankA = isBlankValue(a);
  const blankB = isBlankValue(b);
  if (blankA || blankB) return Number(blankB) - Number(blankA);
  if (typeof a === "number" && typeof b === "number") return a - b;
  return collatorFor("").compare(String(a), String(b));
}

function displayColumn<C extends ColDef>(col: C, options: DisplayColumnsOptions): C {
  if (typeof col.valueFormatter !== "function") return col;
  // A string `valueGetter` is an expression only the grid can evaluate.
  if (typeof col.valueGetter === "string") return col;

  const out: ColDef = { ...col };
  const text = usesTextFilter(col);

  if (text) {
    if (!col.filterValueGetter) {
      out.filterValueGetter = (params: RowParams) => {
        const raw = rawColumnValue(col, params);
        if (!isBlankValue(raw)) return formatted(col, raw, params);
        // An empty list is an empty cell: AG Grid's "Blank" would not see `[]`.
        return Array.isArray(raw) ? "" : raw;
      };
      // AG Grid infers a column's data type from its first row and then picks
      // a number or date filter for `filter: true`; that filter would be fed
      // the label. Pinning "no data type" keeps the text filter.
      if (col.cellDataType === undefined) out.cellDataType = false;
    }
    if (!col.comparator && !options.serverSorted) {
      out.comparator = displayComparator(col, collatorFor(options.locale ?? pageLocale()));
    }
  } else if (!col.getQuickFilterText) {
    // A number or date filter keeps the raw value; the quick filter (which
    // would otherwise match the raw ISO string) reads the text shown. It
    // already reads `filterValueGetter` on a text column, so never both.
    out.getQuickFilterText = (params: RowParams) => columnDisplayText(col, params);
  }
  return out as C;
}

/**
 * Point every column's filter, quick filter and sort at the text it shows.
 * Columns without a `valueFormatter` are returned as they are.
 */
export function displayColumns<C extends ColDef>(
  cols: C[],
  options: DisplayColumnsOptions = {},
): C[] {
  return cols.map((col) => displayColumn(col, options));
}
