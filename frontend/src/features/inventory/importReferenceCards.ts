import { api } from "@/api/client";
import { fetchCardsByIds } from "@/api/cardsByIds";
import type { Card, CardListResponse } from "@/types";

import { MAX_PATH_DEPTH, UUID_RE, normalizeId, type ParsedWorkbook } from "./excelImport";

/** `GET /cards` page size for the type listing — the endpoint's maximum. */
export const REFERENCE_PAGE_SIZE = 10000;

/**
 * Ids handed to `fetchCardsByIds` per call. That helper splits a call into
 * 200-id requests run in parallel; awaiting these batches one after another
 * keeps at most five requests in flight when a cross-instance workbook names
 * thousands of ids this instance does not have.
 */
export const REFERENCE_ID_BATCH = 1000;

/**
 * The cards an Excel import compares its workbook against (#1488).
 *
 * Built from what the workbook contains, never from the Inventory grid, whose
 * rows a filter, search, view or the 10,000-row cap narrows:
 *
 * 1. every active card of the workbook's types (`typeKeys`), all pages;
 * 2. the cards its `id` / `parent_id` cells name that step 1 did not return —
 *    an archived card, or a card of another type (which then gets the
 *    validator's type-mismatch error rather than a silent create);
 * 3. the ancestors of the step-2 cards, up to `MAX_PATH_DEPTH` levels, so
 *    their full paths can be built.
 *
 * All or nothing: any failed request rejects. An empty or partial set would
 * report existing cards as new, which is the bug this exists to prevent.
 * Cards a View deny hides from the caller stay absent: they do not exist for
 * them.
 */
export async function loadImportReferenceCards(
  parsed: ParsedWorkbook,
  typeKeys: string[],
): Promise<Card[]> {
  const byId = new Map<string, Card>();
  const add = (cards: Card[]) => {
    for (const card of cards) byId.set(normalizeId(card.id), card);
  };

  // 1. Every active card of the workbook's types.
  if (typeKeys.length > 0) {
    const type = encodeURIComponent(typeKeys.join(","));
    let loaded = 0;
    for (let page = 1; ; page++) {
      const res = await api.get<CardListResponse>(
        `/cards?type=${type}&page_size=${REFERENCE_PAGE_SIZE}&page=${page}`,
      );
      add(res.items);
      loaded += res.items.length;
      // An empty page also stops, so a wrong `total` cannot loop forever.
      if (res.items.length === 0 || loaded >= res.total) break;
    }
  }

  // 2. Ids the workbook names that step 1 did not return.
  const named = new Set<string>();
  for (const sheet of parsed.sheets) {
    for (const row of sheet.rows) {
      for (const cell of [row["id"] ?? row["Id"] ?? row["ID"], row["parent_id"]]) {
        const id = String(cell ?? "").trim();
        if (UUID_RE.test(id)) named.add(normalizeId(id));
      }
    }
  }
  const missing = [...named].filter((id) => !byId.has(id));
  const fetched = await fetchInBatches(missing);
  add(fetched);

  // 3. Ancestors of the step-2 cards, round by round (a round with nothing
  //    left to fetch sends no request).
  let frontier = fetched;
  for (let depth = 0; depth < MAX_PATH_DEPTH; depth++) {
    const parents = new Set<string>();
    for (const card of frontier) {
      if (card.parent_id && !byId.has(normalizeId(card.parent_id))) {
        parents.add(normalizeId(card.parent_id));
      }
    }
    frontier = await fetchInBatches([...parents]);
    add(frontier);
  }

  return [...byId.values()];
}

/** `fetchCardsByIds` over `ids`, `REFERENCE_ID_BATCH` at a time, sequentially. */
async function fetchInBatches(ids: string[]): Promise<Card[]> {
  const cards: Card[] = [];
  for (let i = 0; i < ids.length; i += REFERENCE_ID_BATCH) {
    cards.push(...(await fetchCardsByIds(ids.slice(i, i + REFERENCE_ID_BATCH))));
  }
  return cards;
}
