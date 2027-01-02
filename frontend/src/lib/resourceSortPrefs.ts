/**
 * How a reader likes the links and files on a card's Resources tab sorted
 * (#1573). One choice per section, the same on every card. A per-browser
 * convenience, so it lives in `localStorage`; every access is guarded —
 * storage can be blocked, full or absent — and anything unreadable reads as
 * the default.
 */

export const RESOURCE_SORTS = ["name", "newest", "oldest"] as const;
export type ResourceSort = (typeof RESOURCE_SORTS)[number];

export interface ResourceSortPrefs {
  links: ResourceSort;
  files: ResourceSort;
}

export const RESOURCE_SORT_KEY = "turboea_resource_sort";

export const DEFAULT_RESOURCE_SORTS: ResourceSortPrefs = { links: "name", files: "newest" };

export function readResourceSorts(): ResourceSortPrefs {
  const valid = (value: unknown, fallback: ResourceSort) =>
    RESOURCE_SORTS.find((sort) => sort === value) ?? fallback;
  try {
    const stored = JSON.parse(window.localStorage.getItem(RESOURCE_SORT_KEY) ?? "{}");
    return {
      links: valid(stored.links, DEFAULT_RESOURCE_SORTS.links),
      files: valid(stored.files, DEFAULT_RESOURCE_SORTS.files),
    };
  } catch {
    return DEFAULT_RESOURCE_SORTS;
  }
}

export function writeResourceSorts(prefs: ResourceSortPrefs): void {
  try {
    window.localStorage.setItem(RESOURCE_SORT_KEY, JSON.stringify(prefs));
  } catch {
    // Storage refused the write: the choice lasts until the tab is left.
  }
}
