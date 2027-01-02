/**
 * How a card's Resources tab lays out its links and files (#1573): grouped by
 * link type / file category in the order the admin gave them, then sorted
 * inside each group the way the reader chose.
 */
import type { ResourceSort } from "@/lib/resourceSortPrefs";
import type { DocumentLink, FileAttachment, ResourceType, ResourceTypeKind } from "@/types";

interface ResourceRow {
  id: string;
  name: string;
  created_at: string | null;
}

export interface ResourceGroup<T> {
  /** The link type / file category, or `null` for rows that have none. */
  key: string | null;
  rows: T[];
}

/** A link's type. `"link"` is the column's legacy default and says nothing. */
export function linkTypeKey(doc: Pick<DocumentLink, "type">): string | null {
  return doc.type && doc.type !== "link" ? doc.type : null;
}

export function fileCategoryKey(file: Pick<FileAttachment, "category">): string | null {
  return file.category || null;
}

const addedAt = (row: ResourceRow) => (row.created_at ? Date.parse(row.created_at) : 0);

function compareRows(a: ResourceRow, b: ResourceRow, sort: ResourceSort, locale: string): number {
  const byName = a.name.localeCompare(b.name, locale, { numeric: true, sensitivity: "base" });
  const newestFirst = addedAt(b) - addedAt(a);
  const chosen =
    sort === "name"
      ? byName || newestFirst
      : (sort === "newest" ? newestFirst : -newestFirst) || byName;
  return chosen || a.id.localeCompare(b.id);
}

/**
 * Registered types come first, by `(sort_order, label)` and disabled ones
 * included; then keys no longer in the registry; rows without a type last.
 * `registry` is `useResourceTypes().byKindKey`.
 */
export function groupResources<T extends ResourceRow>(
  rows: T[],
  typeKeyOf: (row: T) => string | null,
  registry: Record<string, ResourceType>,
  kind: ResourceTypeKind,
  sort: ResourceSort,
  locale: string,
): ResourceGroup<T>[] {
  const byKey = new Map<string | null, T[]>();
  for (const row of rows) {
    const key = typeKeyOf(row);
    const group = byKey.get(key);
    if (group) group.push(row);
    else byKey.set(key, [row]);
  }

  const compareKeys = (a: string | null, b: string | null): number => {
    if (a === null) return 1;
    if (b === null) return -1;
    const typeA = registry[`${kind}:${a}`];
    const typeB = registry[`${kind}:${b}`];
    if (typeA && typeB) {
      return (
        typeA.sort_order - typeB.sort_order ||
        typeA.label.localeCompare(typeB.label) ||
        a.localeCompare(b)
      );
    }
    if (typeA) return -1;
    if (typeB) return 1;
    return a.localeCompare(b);
  };

  return [...byKey.entries()]
    .sort(([a], [b]) => compareKeys(a, b))
    .map(([key, group]) => ({
      key,
      rows: group.sort((a, b) => compareRows(a, b, sort, locale)),
    }));
}

/** Where a link points, in a few characters: the host, or a `mailto:` address. */
export function linkHost(url: string | null): string | null {
  try {
    const parsed = new URL(url ?? "");
    const target = parsed.protocol === "mailto:" ? parsed.pathname : parsed.host;
    return target.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}
