/**
 * What a live re-read changed on an open card, and who changed it — the words
 * of the toast `CardDetailContent` shows when another user, an integration or
 * an automation edits the card the viewer has open.
 *
 * Everything here is computed in the browser from the card as it was on
 * screen and the card the re-read brought: no extra request. Pure, so the
 * rules are unit-tested without React (`liveChangeSummary.test.ts`).
 */
import type {
  Card,
  LiveChangeArea,
  LiveChangeSubjects,
  LiveChangeView,
  SectionDef,
} from "@/types";
import { customSectionAnchor, sectionAnchor } from "@/features/cards/dataQualityJump";

const NUMERIC = /^-?\d+(\.\d+)?$/;

/** Field types whose value is a number, however the payload spells it. */
export const NUMERIC_FIELD_TYPES: ReadonlySet<string> = new Set(["number", "cost", "percentage"]);

/**
 * A value in the one shape two payloads that show the same thing share:
 * `null`, `""`, `[]`, `{}` and a missing key are all "nothing" (`undefined`);
 * object keys drop their empty values. Array order is kept — it is what the
 * page shows. With `numeric` (a field whose type is a number), a numeric
 * string is its number (`"10"` = `10` = `"10.0"`); anything else keeps its
 * text verbatim, so `"2.1"` → `"2.10"` in a text field is a change.
 */
export function normalizeValue(value: unknown, numeric = false): unknown {
  if (value === null || value === undefined || value === "") return undefined;
  if (typeof value === "string") {
    return numeric && NUMERIC.test(value.trim()) ? Number(value) : value;
  }
  if (Array.isArray(value)) {
    const items = value.map((v) => normalizeValue(v, numeric));
    return items.length === 0 ? undefined : items;
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = normalizeValue((value as Record<string, unknown>)[key], numeric);
      if (v !== undefined) out[key] = v;
    }
    return Object.keys(out).length === 0 ? undefined : out;
  }
  return value;
}

/** A canonical string of `value` (key order and empty values do not matter). */
export function valueSignature(value: unknown, numeric = false): string {
  const normalized = normalizeValue(value, numeric);
  return normalized === undefined ? "" : JSON.stringify(normalized);
}

/** Whether `a` and `b` show the same thing (`normalizeValue`). */
export function sameValue(a: unknown, b: unknown, numeric = false): boolean {
  return valueSignature(a, numeric) === valueSignature(b, numeric);
}

/** A schema's field list, or none when the entry is malformed. */
const fieldsOf = (section: unknown): SectionDef["fields"] => {
  if (!section || typeof section !== "object") return [];
  const fields = (section as { fields?: unknown }).fields;
  return Array.isArray(fields) ? (fields as SectionDef["fields"]) : [];
};

function fieldsChanged(
  fields: SectionDef["fields"],
  before: Card,
  after: Card,
  view: LiveChangeView,
): boolean {
  return (Array.isArray(fields) ? fields : []).some(
    (f) =>
      !!f &&
      typeof f.key === "string" &&
      !view.hiddenFieldKeys.has(f.key) &&
      !view.derivedFieldKeys.has(f.key) &&
      !(f.type === "cost" && !view.canViewCosts) &&
      !sameValue(
        before.attributes?.[f.key],
        after.attributes?.[f.key],
        NUMERIC_FIELD_TYPES.has(f.type),
      ),
  );
}

const tagIds = (card: Card) => (card.tags ?? []).map((t) => t.id).sort();

/**
 * The areas of the page a live re-read changed, in the order the page shows
 * them: the header (name or alias, subtype, approval status), then the Card
 * tab's sections in their configured order. Only what the viewer sees counts:
 * a section the type hides, a field the subtype or an extension hides, a cost
 * field for a viewer who may not see costs. Derived values never count on
 * their own — the data-quality score, `updated_at`, calculated fields. A
 * malformed schema entry (a section with no `fields` list) counts for nothing.
 *
 * Relations, Hierarchy children and Lineage are not part of the card object;
 * the page reports those separately (`liveListChange.ts`).
 */
export function liveChangeAreas(before: Card, after: Card, view: LiveChangeView): LiveChangeArea[] {
  const areas: LiveChangeArea[] = [];
  const { labels } = view;
  if (!sameValue(before.name, after.name) || !sameValue(before.alias, after.alias)) {
    areas.push({ key: "name", anchor: null, label: labels.name });
  }
  if (!sameValue(before.subtype, after.subtype)) {
    areas.push({ key: "subtype", anchor: null, label: labels.subtype });
  }
  if (!sameValue(before.approval_status, after.approval_status)) {
    areas.push({ key: "approval", anchor: null, label: labels.approval });
  }
  for (const key of view.sectionOrder) {
    if (view.isSectionHidden(key)) continue;
    if (key === "description") {
      if (
        !sameValue(before.description, after.description) ||
        fieldsChanged(view.descriptionFields, before, after, view)
      ) {
        areas.push({ key, anchor: sectionAnchor("description"), label: labels.description });
      }
    } else if (key === "lifecycle") {
      if (
        !sameValue(before.lifecycle, after.lifecycle) ||
        !sameValue(before.lifecycle_maintained, after.lifecycle_maintained)
      ) {
        areas.push({ key, anchor: sectionAnchor("lifecycle"), label: labels.lifecycle });
      }
    } else if (key === "hierarchy") {
      if (
        view.hasHierarchy &&
        (!sameValue(before.parent_id, after.parent_id) ||
          !sameValue(before.parent_label, after.parent_label))
      ) {
        areas.push({ key, anchor: sectionAnchor("hierarchy"), label: labels.hierarchy });
      }
    } else if (key === "tags") {
      if (!sameValue(tagIds(before), tagIds(after))) {
        areas.push({ key, anchor: sectionAnchor("tags"), label: labels.tags });
      }
    } else if (key.startsWith("custom:")) {
      const section = view.customSections[parseInt(key.split(":")[1], 10)];
      if (!section || typeof section !== "object") continue;
      if (fieldsChanged(fieldsOf(section), before, after, view)) {
        areas.push({
          key: `custom:${section.section}`,
          anchor: customSectionAnchor(section.section),
          label: view.sectionTitle(section),
        });
      }
    }
  }
  return areas;
}

/** How many areas the toast names before it says "and N more". */
export const MAX_NAMED_AREAS = 3;

/**
 * The area names as one phrase in the UI language — "Lifecycle, Tags and
 * Cost & Ownership" — at most `MAX_NAMED_AREAS`, then `more(n)` as the last
 * item ("2 more"). `Intl.ListFormat` where the browser has it, a comma list
 * otherwise.
 */
export function formatAreaList(
  labels: string[],
  locale: string,
  more: (count: number) => string,
): string {
  const items =
    labels.length > MAX_NAMED_AREAS
      ? [...labels.slice(0, MAX_NAMED_AREAS), more(labels.length - MAX_NAMED_AREAS)]
      : labels;
  // Not in this project's TypeScript lib (ES2021); every supported browser has it.
  const ListFormat = (Intl as unknown as { ListFormat?: ListFormatCtor }).ListFormat;
  try {
    if (ListFormat) {
      return new ListFormat(locale, { style: "long", type: "conjunction" }).format(items);
    }
  } catch {
    // An unknown locale tag: the plain list below.
  }
  return items.join(", ");
}

type ListFormatCtor = new (
  locale: string,
  options: { style: "long"; type: "conjunction" },
) => { format: (items: string[]) => string };

const time = (iso: string | null | undefined) => {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
};

/**
 * Who made the change a live re-read brought, or `null` for the neutral
 * wording. Only when the card's `updated_at` moved — otherwise the last
 * change recorded on the card is not this one (a relation added elsewhere
 * leaves it alone). Then the person (`updated_by_name`), or, with no person,
 * the channel (`updated_via`: an integration, an AI assistant, an installed
 * extension, an automation). Never an id.
 */
export function liveChangeSubject(
  before: Card,
  after: Card,
  subjects: LiveChangeSubjects,
): string | null {
  const was = time(before.updated_at);
  const now = time(after.updated_at);
  if (now === null || now === was) return null;
  const name = after.updated_by_name?.trim();
  if (name) return name;
  const via = after.updated_via;
  if (via === "api" || via === "mcp" || via === "ext" || via === "system") return subjects[via];
  return null;
}
