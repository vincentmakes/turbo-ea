/**
 * `loadImportReferenceCards()` — the cards an Excel import compares its
 * workbook against, loaded from the server from what the workbook contains
 * and never from the Inventory grid's filtered rows (#1488).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({ api: { get: vi.fn() } }));

import { api } from "@/api/client";
import { makeCard } from "@/test/fixtures/metamodel";
import type { Card, CardListResponse } from "@/types";

import { MAX_PATH_DEPTH, type ParsedWorkbook } from "./excelImport";
import {
  REFERENCE_ID_BATCH,
  REFERENCE_PAGE_SIZE,
  loadImportReferenceCards,
} from "./importReferenceCards";

const mockGet = vi.mocked(api.get);

type Row = Record<string, unknown>;

function workbook(...rows: Row[]): ParsedWorkbook {
  return { sheets: [{ sheet: "Application", rows }], relationRows: [] };
}

const list = (items: Card[], total = items.length): CardListResponse => ({
  items,
  total,
  page: 1,
  page_size: REFERENCE_PAGE_SIZE,
});

function param(path: string, name: string): string {
  return new URLSearchParams(path.slice(path.indexOf("?") + 1)).get(name) ?? "";
}

const typePaths = () =>
  mockGet.mock.calls.map((c) => c[0] as string).filter((p) => p.startsWith("/cards?type="));
const idPaths = () =>
  mockGet.mock.calls.map((c) => c[0] as string).filter((p) => p.startsWith("/cards?ids="));
/** Every id asked for by id, in request order. */
const idsAsked = () => idPaths().flatMap((p) => param(p, "ids").split(","));

/**
 * Script the server: `listing` answers the type request(s), page by page;
 * `byId` answers `ids=` requests with whichever of its cards were asked for.
 */
function server({ listing = [list([])], byId = [] as Card[] } = {}) {
  let page = 0;
  mockGet.mockImplementation(async (path: string) => {
    if (path.startsWith("/cards?type=")) {
      const res = listing[page++];
      if (!res) throw new Error(`unscripted listing page ${page}`);
      return res;
    }
    if (path.startsWith("/cards?ids=")) {
      const ids = param(path, "ids").split(",");
      return list(byId.filter((c) => ids.includes(c.id)));
    }
    throw new Error(`unmocked GET ${path}`);
  });
}

const ids = (cards: Card[]) => cards.map((c) => c.id).sort();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

beforeEach(() => {
  mockGet.mockReset();
});

describe("loadImportReferenceCards — the workbook's types", () => {
  it("lists every active card of the types with no grid filter", async () => {
    const erp = makeCard({ type: "Application", name: "ERP" });
    const pg = makeCard({ type: "ITComponent", name: "PostgreSQL" });
    server({ listing: [list([erp, pg])] });
    const cards = await loadImportReferenceCards(workbook({ name: "ERP" }), [
      "Application",
      "ITComponent",
    ]);
    expect(typePaths()).toEqual([
      "/cards?type=Application%2CITComponent&page_size=10000&page=1",
    ]);
    expect(ids(cards)).toEqual(ids([erp, pg]));
    expect(idPaths()).toEqual([]);
  });

  it("pages until it holds `total` cards, and no further", async () => {
    const [a, b, c] = [1, 2, 3].map((n) => makeCard({ type: "Application", name: `A${n}` }));
    server({ listing: [list([a, b], 3), list([c], 3)] });
    const cards = await loadImportReferenceCards(workbook(), ["Application"]);
    expect(typePaths()).toEqual([
      "/cards?type=Application&page_size=10000&page=1",
      "/cards?type=Application&page_size=10000&page=2",
    ]);
    expect(ids(cards)).toEqual(ids([a, b, c]));
  });

  it("stops on an empty page even when `total` says there is more", async () => {
    const a = makeCard({ type: "Application", name: "A" });
    server({ listing: [list([a], 5), list([], 5)] });
    const cards = await loadImportReferenceCards(workbook(), ["Application"]);
    expect(typePaths()).toHaveLength(2);
    expect(ids(cards)).toEqual([a.id]);
  });

  it("lists nothing when the workbook names no known type", async () => {
    server();
    expect(await loadImportReferenceCards(workbook({ name: "Rocket" }), [])).toEqual([]);
    expect(mockGet).not.toHaveBeenCalled();
  });
});

describe("loadImportReferenceCards — ids the workbook names", () => {
  it("fetches leftover id and parent_id cells by id and merges them", async () => {
    const listed = makeCard({ type: "Application", name: "Listed" });
    const archived = makeCard({ type: "Application", name: "Old", status: "ARCHIVED" });
    const other = makeCard({ type: "Provider", name: "Acme" });
    const parent = makeCard({ type: "Application", name: "Parent", status: "ARCHIVED" });
    const third = makeCard({ type: "Application", name: "Third", status: "ARCHIVED" });
    server({ listing: [list([listed])], byId: [archived, other, parent, third] });
    const cards = await loadImportReferenceCards(
      {
        sheets: [
          { sheet: "Application", rows: [{ id: listed.id }, { id: archived.id }, { Id: other.id }] },
          {
            sheet: "Sheet2",
            rows: [{ ID: third.id, parent_id: ` ${parent.id} ` }, { id: "not-a-uuid", parent_id: "" }],
          },
        ],
        relationRows: [],
      },
      ["Application"],
    );
    // The listed card is not asked for again; a non-UUID cell is never sent.
    expect(idsAsked().sort()).toEqual(ids([archived, other, parent, third]));
    expect(ids(cards)).toEqual(ids([listed, archived, other, parent, third]));
  });

  it("makes no by-id request when every id was listed", async () => {
    const erp = makeCard({ type: "Application", name: "ERP" });
    server({ listing: [list([erp])] });
    await loadImportReferenceCards(workbook({ id: erp.id, parent_id: erp.id }), ["Application"]);
    expect(idPaths()).toEqual([]);
  });

  it("does not refetch an upper-cased id it already holds, and asks lower-cased", async () => {
    const erp = makeCard({ type: "Application", name: "ERP", id: uuid(0xabc) });
    const crm = makeCard({ type: "Application", name: "CRM", id: uuid(0xdef) });
    server({ listing: [list([erp])], byId: [crm] });
    const cards = await loadImportReferenceCards(
      workbook({ id: erp.id.toUpperCase() }, { id: crm.id.toUpperCase() }),
      ["Application"],
    );
    expect(idsAsked()).toEqual([crm.id]);
    expect(ids(cards)).toEqual(ids([erp, crm]));
  });

  it("returns each card once when two cells name it", async () => {
    const old = makeCard({ type: "Application", name: "Old", status: "ARCHIVED" });
    server({ byId: [old] });
    const cards = await loadImportReferenceCards(
      workbook({ id: old.id }, { parent_id: old.id.toUpperCase() }),
      ["Application"],
    );
    expect(idsAsked()).toEqual([old.id]);
    expect(cards).toEqual([old]);
  });

  it("asks in batches of 1,000 ids, one batch at a time", async () => {
    const total = REFERENCE_ID_BATCH + 500;
    const named = Array.from({ length: total }, (_, i) => uuid(i + 1));
    let inFlight = 0;
    let maxInFlight = 0;
    mockGet.mockImplementation(async (path: string) => {
      if (path.startsWith("/cards?type=")) return list([]);
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 0));
      inFlight--;
      return list([]);
    });
    await loadImportReferenceCards(workbook(...named.map((id) => ({ id }))), ["Application"]);
    expect(REFERENCE_ID_BATCH).toBe(1000);
    // Each batch is split into 200-id requests run together: 5, then 3.
    expect(idPaths().map((p) => param(p, "ids").split(",").length)).toEqual([
      200, 200, 200, 200, 200, 200, 200, 100,
    ]);
    expect(maxInFlight).toBe(5);
    expect(idsAsked()).toEqual(named);
  });
});

describe("loadImportReferenceCards — ancestors", () => {
  it("walks the parents of the cards fetched by id until one is held", async () => {
    const root = makeCard({ type: "Application", name: "Root" });
    const mid = makeCard({ type: "Application", name: "Mid", parent_id: root.id, status: "ARCHIVED" });
    const leaf = makeCard({ type: "Application", name: "Leaf", parent_id: mid.id, status: "ARCHIVED" });
    server({ listing: [list([root])], byId: [leaf, mid] });
    const cards = await loadImportReferenceCards(workbook({ id: leaf.id }), ["Application"]);
    // Leaf, then its parent; the root was listed, so the walk stops there.
    expect(idPaths()).toEqual([`/cards?ids=${leaf.id}`, `/cards?ids=${mid.id}`]);
    expect(ids(cards)).toEqual(ids([root, mid, leaf]));
  });

  it("does not refetch a parent it holds under an upper-cased id", async () => {
    const root = makeCard({ type: "Application", name: "Root" });
    const leaf = makeCard({
      type: "Application",
      name: "Leaf",
      parent_id: root.id.toUpperCase(),
      status: "ARCHIVED",
    });
    server({ listing: [list([root])], byId: [leaf] });
    await loadImportReferenceCards(workbook({ id: leaf.id }), ["Application"]);
    expect(idPaths()).toEqual([`/cards?ids=${leaf.id}`]);
  });

  it(`stops after ${MAX_PATH_DEPTH} levels`, async () => {
    // chain[0] is the leaf the workbook names; every card's parent is the next.
    const chain: Card[] = [];
    for (let i = MAX_PATH_DEPTH + 2; i >= 0; i--) {
      chain.unshift(
        makeCard({
          type: "Application",
          name: `L${i}`,
          id: uuid(100 + i),
          parent_id: uuid(100 + i + 1),
          status: "ARCHIVED",
        }),
      );
    }
    server({ byId: chain });
    const cards = await loadImportReferenceCards(workbook({ id: chain[0].id }), ["Application"]);
    expect(MAX_PATH_DEPTH).toBe(8);
    // The leaf, then one request per level, MAX_PATH_DEPTH of them.
    expect(idsAsked()).toEqual(chain.slice(0, MAX_PATH_DEPTH + 1).map((c) => c.id));
    expect(ids(cards)).toEqual(ids(chain.slice(0, MAX_PATH_DEPTH + 1)));
  });
});

describe("loadImportReferenceCards — failures", () => {
  it("rejects when the type listing fails", async () => {
    mockGet.mockRejectedValue(new Error("500"));
    await expect(loadImportReferenceCards(workbook(), ["Application"])).rejects.toThrow("500");
  });

  it("rejects when a later listing page fails", async () => {
    const a = makeCard({ type: "Application", name: "A" });
    server({ listing: [list([a], 2)] });
    await expect(loadImportReferenceCards(workbook(), ["Application"])).rejects.toThrow(
      "unscripted listing page 2",
    );
  });

  it("rejects when a by-id request fails", async () => {
    mockGet.mockImplementation(async (path: string) => {
      if (path.startsWith("/cards?type=")) return list([]);
      throw new Error("by-id 503");
    });
    await expect(
      loadImportReferenceCards(workbook({ id: uuid(1) }), ["Application"]),
    ).rejects.toThrow("by-id 503");
  });

  it("rejects when an ancestor request fails", async () => {
    const leaf = makeCard({ type: "Application", name: "Leaf", parent_id: uuid(2), id: uuid(1) });
    mockGet.mockImplementation(async (path: string) => {
      if (path.startsWith("/cards?type=")) return list([]);
      if (param(path, "ids") === leaf.id) return list([leaf]);
      throw new Error("ancestor 503");
    });
    await expect(
      loadImportReferenceCards(workbook({ id: leaf.id }), ["Application"]),
    ).rejects.toThrow("ancestor 503");
  });
});
