// Translating a STORED column-filter model to the text the grid now filters on.
//
// Until 2.227.0 a column filter matched a cell's raw value, so the models kept
// in the browser's preferences and in saved views hold keys and ids:
// `core_subtype equals "business_app"`, `attr_hosting contains "onPrem"`,
// `meta_created_by equals "<user id>"`. Every column now filters on the text
// its cell shows (`components/grid/displayColumns.ts`), so such a model would
// match nothing and an old saved view would open empty.
//
// `translateStoredFilterModel` rewrites exactly those entries, from an
// explicit key → label vocabulary the page builds per column. It is a lookup,
// never a formatter run: several of the grid's formatters are catch-alls
// ("anything that is not ARCHIVED is Active") and would corrupt a model.
//
// What it changes, and nothing else:
//   - a text `equals` / `notEqual` whose text is a raw key of that column and
//     is not already one of its labels (the cell menu's Show matching / Filter
//     out wrote these);
//   - on a multi-valued column, the comma-joined keys of an "entire cell"
//     filter, and a `contains` / `notContains` on exactly one key (the cell
//     menu's per-value filter);
//   - on a single-valued column, a `contains` / `notContains` / `startsWith` /
//     `endsWith` (the header filter's default is `contains`) whose text is
//     exactly one raw key and which no label of the column contains, so it
//     can match nothing the column shows any more (`contains "phaseOut"`
//     becomes `contains "Phase Out"`); a text some label contains still works
//     as typed and is left alone (`contains "app"`);
//   - a text entry on a column that is now a number filter: an equality on a
//     number becomes that number, a `blank` / `notBlank` becomes the number
//     filter's own, anything else is dropped.
// It is idempotent, and returns the model it was given when nothing changes,
// so callers can compare identities.
//
// Which stored models still need it is recorded where a model is STORED: a
// model already in display form (the user typed or edited a filter on this
// version) is stored with the reserved entry `DISPLAY_FILTER_MARK` beside its
// column entries (`markDisplayFilterModel`) — in the browser's preferences, in
// a saved view and in the snapshot a query draft restores on Cancel — and
// `readStoredFilterModel` takes the entry off again where a model is LOADED.
// A marked model is never translated: its text is what the user typed, and
// translating it again could narrow it ("contains sap" matched "SAP BW" too;
// translated it would become "contains SAP S/4HANA"). An unmarked model is a
// legacy one (or one still being translated) and goes through the lookup. The
// marker never reaches the grid or the page's in-memory model.

import { modelsEqual } from "@/components/grid/facetColumnSync";
import { ORIGIN_META } from "@/components/originMeta";
import { PHASES } from "@/lib/lifecyclePhases";
import { APPROVAL_STATUS_COLORS } from "@/theme/tokens";

export type ColumnVocabulary =
  | {
      kind: "labels";
      /** Raw key → the label the cell shows. */
      labels: Record<string, string>;
      /** The cell holds several values, shown joined with ", ". */
      multi?: boolean;
    }
  | { kind: "number" };

/** Vocabulary per column id; a column without an entry is left alone. */
export type FilterVocabulary = Record<string, ColumnVocabulary>;

type Json = Record<string, unknown>;
type Labels = Record<string, string>;

const EQUALITY = new Set(["equals", "notEqual"]);
const CONTAINMENT = new Set(["contains", "notContains"]);
/** The partial-match operators of a text filter. */
const PARTIAL = new Set(["contains", "notContains", "startsWith", "endsWith"]);
const BLANKNESS = new Set(["blank", "notBlank"]);

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * What a stored text names in a column: one of its labels already (the text
 * filter ignores case, so "draft" already finds "Draft"), or a raw key and the
 * label that key now shows as. Undefined when it names neither.
 */
function lookup(text: string, labels: Labels): { label: string; isKey: boolean } | undefined {
  const wanted = text.toLowerCase();
  let fromKey: string | undefined;
  for (const [key, value] of Object.entries(labels)) {
    if (value.toLowerCase() === wanted) return { label: value, isKey: false };
    if (key.toLowerCase() === wanted) fromKey = value;
  }
  return fromKey === undefined ? undefined : { label: fromKey, isKey: true };
}

/** The label for a text that is a raw key and not already a label; else the text. */
function keyToLabel(text: string, labels: Labels): string {
  const found = lookup(text, labels);
  return found?.isKey ? found.label : text;
}

/**
 * The label for a partial-match text that is exactly one raw key and that no
 * label contains (it cannot match any cell any more); else the text. A label
 * contains itself, so a translated text is left alone the next time.
 */
function staleKeyToLabel(text: string, labels: Labels): string {
  const wanted = text.toLowerCase();
  const values = Object.values(labels);
  if (values.some((value) => value.toLowerCase().includes(wanted))) return text;
  const found = lookup(text, labels);
  return found ? found.label : text;
}

function translateText(text: string, type: unknown, labels: Labels, multi: boolean): string {
  if (typeof type !== "string") return text;
  if (EQUALITY.has(type)) {
    if (!multi) return keyToLabel(text, labels);
    // An "entire cell" filter on a multi-valued column stored `String(keys)`:
    // "a,b". The cell shows the labels joined with ", ".
    const parts = text.split(",").map((part) => lookup(part.trim(), labels));
    if (parts.some((part) => part === undefined)) return text;
    return parts.map((part) => part?.label).join(", ");
  }
  if (multi && CONTAINMENT.has(type)) return keyToLabel(text, labels);
  if (!multi && PARTIAL.has(type)) return staleKeyToLabel(text, labels);
  return text;
}

function translateCondition(condition: unknown, labels: Labels, multi: boolean): unknown {
  if (!isRecord(condition) || condition.filterType !== "text") return condition;
  if (Array.isArray(condition.conditions)) {
    const conditions = condition.conditions.map((c) => translateCondition(c, labels, multi));
    return conditions.some((c, i) => c !== (condition.conditions as unknown[])[i])
      ? { ...condition, conditions }
      : condition;
  }
  if (typeof condition.filter !== "string") return condition;
  const filter = translateText(condition.filter, condition.type, labels, multi);
  return filter === condition.filter ? condition : { ...condition, filter };
}

/** A text entry left on a column that now has a number filter. */
function toNumberEntry(entry: unknown): unknown {
  if (!isRecord(entry) || entry.filterType !== "text") return entry;
  // The number filter has the same two blank options.
  if (BLANKNESS.has(String(entry.type))) {
    return { filterType: "number", type: entry.type };
  }
  const text = typeof entry.filter === "string" ? entry.filter.trim() : "";
  const value = text === "" ? Number.NaN : Number(text);
  if (typeof entry.type !== "string" || !EQUALITY.has(entry.type) || !Number.isFinite(value)) {
    return undefined;
  }
  return { filterType: "number", type: entry.type, filter: Math.round(value) };
}

/**
 * The reserved entry a STORED column-filter model carries when its text is
 * already display text (see the header). Grid column ids on this page all
 * carry a prefix (`core_`, `attr_`, `rel_`, `meta_`, `stakeholder_`, `via:`),
 * so a key with a double underscore and no prefix can never name a column.
 * Its value is always `1`.
 */
export const DISPLAY_FILTER_MARK = "__displayText";

/**
 * The form of a display-text model to store: the model with the marker added.
 * An empty or missing model is returned as it is (there is nothing to mark,
 * and an empty model must stay empty for every "has filters" check). Never
 * mutates its input.
 */
export function markDisplayFilterModel<M extends Json | null | undefined>(model: M): M {
  if (!model || Object.keys(model).length === 0) return model;
  return { ...model, [DISPLAY_FILTER_MARK]: 1 } as M;
}

/**
 * A stored model as loaded: the model without the marker, and whether the
 * marker said it is display text. A model without the marker comes back as
 * the same object, with `isDisplayText: false`.
 */
export function readStoredFilterModel<M extends Json | null | undefined>(
  model: M,
): { model: M; isDisplayText: boolean } {
  if (!model || !Object.prototype.hasOwnProperty.call(model, DISPLAY_FILTER_MARK)) {
    return { model, isDisplayText: false };
  }
  const { [DISPLAY_FILTER_MARK]: mark, ...rest } = model as Json;
  return { model: rest as M, isDisplayText: mark === 1 };
}

/**
 * A filter model as it may be stored on a view: the model when it holds at
 * least one column entry besides the marker, else null (so a model reduced to
 * the marker alone, once stale entries were stripped, stores as "no filters").
 */
export function storableFilterModel<M extends Json>(model: M | null | undefined): M | null {
  if (!model) return null;
  return Object.keys(model).some((key) => key !== DISPLAY_FILTER_MARK) ? model : null;
}

export function translateStoredFilterModel<M extends Json | null | undefined>(
  model: M,
  vocabulary: FilterVocabulary,
): M {
  if (!model) return model;
  let changed = false;
  const out: Json = {};
  for (const [colId, entry] of Object.entries(model)) {
    const vocab = Object.prototype.hasOwnProperty.call(vocabulary, colId)
      ? vocabulary[colId]
      : undefined;
    const next = !vocab
      ? entry
      : vocab.kind === "number"
        ? toNumberEntry(entry)
        : translateCondition(entry, vocab.labels, vocab.multi === true);
    if (next !== entry) changed = true;
    if (next !== undefined) out[colId] = next;
  }
  return changed ? (out as M) : model;
}

/* ---- The Inventory grid's vocabulary ------------------------------------ */

/** The slice of a column def the vocabulary reads. */
interface VocabularyColumn {
  colId?: string;
  field?: string;
  valueFormatter?: unknown;
}

/** The slice of a metamodel field the vocabulary reads. */
interface VocabularyField {
  key: string;
  type: string;
  options?: { key: string }[];
}

export interface InventoryVocabularyInput {
  typeKeys: string[];
  subtypeKeys: string[];
  userIds: string[];
  /** The attribute fields the grid shows columns for. */
  fields: VocabularyField[];
}

const STATUS_KEYS = ["ACTIVE", "ARCHIVED"];
const ORIGIN_KEYS = ["web", ...Object.keys(ORIGIN_META)];
const APPROVAL_KEYS = Object.keys(APPROVAL_STATUS_COLORS);

interface Source {
  colId: string;
  keys: readonly unknown[];
  multi?: boolean;
}

function fieldSource(field: VocabularyField): Source[] {
  const colId = `attr_${field.key}`;
  const optionKeys = (field.options ?? []).map((o) => o.key);
  if (field.type === "single_select") return [{ colId, keys: optionKeys }];
  if (field.type === "multiple_select") return [{ colId, keys: optionKeys, multi: true }];
  if (field.type === "boolean") return [{ colId, keys: [true, false] }];
  return [];
}

/**
 * The key → label vocabulary of the Inventory grid's label columns, read off
 * the column defs themselves: each known key goes through the column's own
 * `valueFormatter`, so a label here is by construction the text the cell
 * shows. (Running a formatter on a KNOWN key is safe; running one on arbitrary
 * stored text is what `translateStoredFilterModel` exists to avoid.)
 */
export function buildInventoryFilterVocabulary(
  columns: VocabularyColumn[],
  input: InventoryVocabularyInput,
): FilterVocabulary {
  const sources: Source[] = [
    { colId: "core_type", keys: input.typeKeys },
    { colId: "core_subtype", keys: input.subtypeKeys },
    { colId: "core_lifecycle", keys: PHASES },
    { colId: "core_approval_status", keys: APPROVAL_KEYS },
    { colId: "core_status", keys: STATUS_KEYS },
    { colId: "meta_created_via", keys: ORIGIN_KEYS },
    { colId: "meta_updated_via", keys: ORIGIN_KEYS },
    { colId: "meta_created_by", keys: input.userIds },
    { colId: "meta_updated_by", keys: input.userIds },
    ...input.fields.flatMap(fieldSource),
  ];
  const byId = new Map(columns.map((col) => [col.colId ?? col.field, col]));
  const vocabulary: FilterVocabulary = {};
  for (const source of sources) {
    const formatter = byId.get(source.colId)?.valueFormatter;
    if (typeof formatter !== "function") continue;
    const labels: Labels = {};
    for (const key of source.keys) {
      const label = formatter({ value: source.multi ? [key] : key });
      if (typeof label === "string" && label !== "") labels[String(key)] = label;
    }
    vocabulary[source.colId] = { kind: "labels", labels, multi: source.multi };
  }
  // These two kinds of column moved to a number filter.
  vocabulary.core_data_quality = { kind: "number" };
  for (const field of input.fields) {
    if (field.type === "percentage") vocabulary[`attr_${field.key}`] = { kind: "number" };
  }
  return vocabulary;
}

/**
 * True when every entry of `part` is, unchanged, an entry of `whole` — what
 * the grid reports after a stored model was applied to it (the grid drops the
 * entries of columns it does not hold yet) or after a column's filter was
 * cleared. Anything else is an edit: a new entry, or an entry that changed.
 */
export function isPartOfFilterModel(part: Json, whole: Json): boolean {
  return Object.entries(part).every(
    ([colId, entry]) =>
      Object.prototype.hasOwnProperty.call(whole, colId) && modelsEqual(entry, whole[colId]),
  );
}
