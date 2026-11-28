import { createContext, useContext } from "react";
import { valueSignature } from "@/features/cards/liveChangeSummary";
import type { HierarchyData, Relation, ReportLiveList } from "@/types";

/**
 * How the sections that list what hangs off a card (Relations, Hierarchy,
 * Lineage) tell the card page what they now show. Each reports its list
 * whenever it changes — every load, its own reloads and local edits included,
 * so the page's baseline never goes stale — and the load its `refreshKey`
 * started passes that key as `trigger`. Only such a load can tell the page
 * that someone else changed the list: the page bumps the key for a live
 * re-read and compares what that very reload brought with the baseline
 * (`CardDetailContent`). Nothing is fetched for it: these are the loads the
 * sections make anyway.
 *
 * A section the page does not render reports nothing, so a hidden section is
 * never named. Outside a card page (a test, an extension) it does nothing.
 */
export const LiveListChangeContext = createContext<ReportLiveList>(() => {});

/** The page's list reporter for the section calling it. */
export function useReportLiveList(): ReportLiveList {
  return useContext(LiveListChangeContext);
}

/** A relation list as the sections show it: which relations, to which cards
 *  (by name), with which attributes, description and dates — in id order. */
export function relationListSignature(rows: Relation[]): string {
  return valueSignature(
    [...rows]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((r) => ({
        id: r.id,
        type: r.type,
        source: r.source_id,
        target: r.target_id,
        sourceName: r.source?.name,
        targetName: r.target?.name,
        attributes: r.attributes,
        description: r.description,
        lifecycle: r.lifecycle,
      })),
  ) || "[]";
}

/** The Hierarchy section's children as it shows them (the parent is on the card). */
export function hierarchyChildrenSignature(h: HierarchyData): string {
  return valueSignature(
    [...h.children]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((c) => ({ id: c.id, name: c.name, subtype: c.subtype, label: c.parent_label })),
  ) || "[]";
}
