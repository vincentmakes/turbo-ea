/**
 * The editor's side tables follow the page on screen.
 *
 * DrawIO's live mxGraph model holds one page: showing another page (a click on
 * its tab, a duplicated, inserted or deleted page, an undo of one of those, a
 * load) swaps the model's root cell for that page's root. The cells of the page
 * left behind are not deleted, and the cells of the page shown are not pasted —
 * so the lifecycle listeners must not read the swap as either, and the editor's
 * tables of known card cells and relation edges must be re-seeded from the page
 * now on screen. They used to be seeded once, from the page shown at load, and
 * the 750 ms scan then unlinked every card of any other page as a "duplicate".
 */
import type { ResolvedRelationMeta } from "./drawio-shapes";

/**
 * Remembers the model's root cell and answers, each time it is called, whether
 * the root is a different object than at the previous call — i.e. whether the
 * page on screen was swapped in between. The root is compared by identity:
 * every DrawIO page keeps its own root object, and `rootChanged` swaps it.
 */
export function rootSwapWatcher(readRoot: () => unknown): () => boolean {
  let last = readRoot();
  return () => {
    const now = readRoot();
    if (now === last) return false;
    last = now;
    return true;
  };
}

/** A relation edge as `collectExistingEdgeRelations` reads it off the model. */
export interface ShownEdgeRelation {
  edgeCellId: string;
  relationId: string;
  relationType: string;
  relationLabel: string;
}

/**
 * Replace the contents of both side tables with what the page on screen holds:
 * every card cell id, and every edge stamped with a relation. The relation's
 * label is resolved through `labelFor` (the metamodel's verb), falling back to
 * the edge's own label, the same as the load-time seeding.
 */
export function reseedSideTables(
  registeredCellIds: Set<string>,
  edgeRelations: Map<string, ResolvedRelationMeta>,
  shown: { cardCellIds: readonly string[]; edges: readonly ShownEdgeRelation[] },
  labelFor: (relationType: string) => string,
): void {
  registeredCellIds.clear();
  for (const id of shown.cardCellIds) registeredCellIds.add(id);
  edgeRelations.clear();
  for (const edge of shown.edges) {
    edgeRelations.set(edge.edgeCellId, {
      relationId: edge.relationId,
      relationType: edge.relationType,
      relationLabel: labelFor(edge.relationType) || edge.relationLabel,
      sourceName: "",
      targetName: "",
    });
  }
}
