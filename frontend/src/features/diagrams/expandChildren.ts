/**
 * Folding a card's relations into expandable children.
 *
 * Expanding a card inserts one CELL per related card. That is not the same as
 * one cell per relation: any number of relation types may connect a pair of
 * card types, so the same neighbour can be reached several times over. A second
 * vertex carrying the same `cardId` would trip the canvas dedup and unlink one
 * of them, so the extra relations become extra EDGES on the one vertex instead
 * — each keeping its own verb and relation id.
 */

import { runsAgainstType } from "@/lib/relationSort";
import { isRelationInEffect, todayLifecycleMs } from "@/lib/relationLifecycle";
import type { Relation } from "@/types";
import type { ExpandChildData, ExpandChildRelation } from "./drawio-shapes";

export interface RelationGroup {
  /** The card at the other end. */
  other: NonNullable<Relation["target"]>;
  /** The relation that supplies the child's own edge. */
  primary: Relation;
  /** Further relations to the same card, in encounter order. */
  extras: Relation[];
}

/**
 * The relations in effect on `dateMs` (today when omitted) — the ones the
 * expand menu counted. Its counts come from the card's relation summary, which
 * counts only relations in effect, while `GET /relations` lists every row; a
 * relation that is planned or has ended would otherwise be drawn by an entry
 * whose count left it out.
 */
export function relationsInEffect(rels: Relation[], dateMs: number = todayLifecycleMs()): Relation[] {
  return rels.filter((r) => isRelationInEffect(r.lifecycle, dateMs));
}

/**
 * Group a card's relations by the card at the other end, preserving order.
 *
 * `rels` is expected to be the raw `GET /relations?card_id=` payload; relations
 * whose other end is missing are skipped, as are any whose other card
 * `shouldSkip` rejects (used to leave neighbours already on the canvas alone).
 */
export function groupRelationsByOtherCard(
  rels: Relation[],
  cardId: string,
  shouldSkip?: (otherId: string) => boolean,
): RelationGroup[] {
  const byCard = new Map<string, RelationGroup>();
  const groups: RelationGroup[] = [];
  const skipped = new Set<string>();

  for (const r of rels) {
    const other = r.source_id === cardId ? r.target : r.source;
    if (!other) continue;
    if (skipped.has(other.id)) continue;

    const existing = byCard.get(other.id);
    if (existing) {
      existing.extras.push(r);
      continue;
    }
    if (shouldSkip?.(other.id)) {
      skipped.add(other.id);
      continue;
    }
    const group: RelationGroup = { other, primary: r, extras: [] };
    byCard.set(other.id, group);
    groups.push(group);
  }
  return groups;
}

/**
 * Does the relation point AT the expanded card? That is `incoming` on an
 * expansion edge, which is always inserted expanded card → child: it moves the
 * arrowhead to the expanded card's end, and `relationEdgeStyle` combines it with
 * the relation's `flowDirection`.
 *
 * Read on the relation TYPE's axis, not the stored row's: a row stored against
 * its type (an Interface as the source of an Application → Interface link) is
 * read as if stored the type's way, because its `flowDirection` means something
 * on that axis — otherwise a provider is drawn as a consumer (#1140). A
 * normally stored row reduces to `rel.target_id === cardId`.
 */
export function edgeIncoming(
  rel: Relation,
  cardId: string,
  rt: { source_type_key: string; target_type_key: string } | undefined,
): boolean {
  return (rel.target_id === cardId) !== runsAgainstType(rt, rel.source?.type, rel.target?.type);
}

/**
 * Does a DRAWN edge run against the inventory relation it stands for? That is
 * `incoming` for an edge already on the canvas (synced, so it has a relation
 * id): the edge's source card is the relation's target and its target card the
 * relation's source — XORed with `runsAgainst`, whether the row is stored
 * against its relation type's direction (`runsAgainstType`), because the
 * arrowhead is read on the type's axis (#1140). The relation's own endpoints
 * are the authority: expansion edges never stamp `reversed`.
 *
 * The one formula behind the stale check's flow restyle (`diffStaleItems`)
 * and the notation conversion's per-edge `incoming`.
 */
export function drawnEdgeIncoming(
  edge: { sourceCardId: string; targetCardId: string },
  relation: Pick<Relation, "source_id" | "target_id">,
  runsAgainst: boolean,
): boolean {
  return (
    (edge.sourceCardId === relation.target_id && edge.targetCardId === relation.source_id) !==
    runsAgainst
  );
}

/**
 * Drop relations the user deleted from the canvas while the group was expanded.
 *
 * Collapse removes the child cells, so what survives is remembered by id and
 * re-applied on the next expand. Tracking that per CARD was right only while a
 * card had exactly one edge: with several relation types reaching the same
 * neighbour, deleting one edge leaves the card still connected, nothing is
 * recorded, and re-expanding redraws the deleted relation — with a `relationId`
 * the server no longer has.
 *
 * A child whose relations were all deleted is dropped; otherwise the first
 * surviving relation becomes the primary and the rest stay as extras.
 */
export function pruneDeletedRelations(
  children: ExpandChildData[],
  deletedRelationIds: ReadonlySet<string>,
): ExpandChildData[] {
  if (deletedRelationIds.size === 0) return children;
  const out: ExpandChildData[] = [];

  for (const child of children) {
    const rels: ExpandChildRelation[] = [
      {
        relationType: child.relationType,
        relationId: child.relationId,
        relationLabel: child.relationLabel,
        incoming: child.incoming,
        flow: child.flow,
        relationArchimate: child.relationArchimate,
      },
      ...(child.extraRelations ?? []),
    ];
    // A relation with no id was never persisted, so it cannot have been deleted.
    const kept = rels.filter((r) => !r.relationId || !deletedRelationIds.has(r.relationId));
    if (kept.length === 0) continue;

    const [primary, ...extras] = kept;
    out.push({
      ...child,
      relationType: primary.relationType,
      relationId: primary.relationId,
      relationLabel: primary.relationLabel,
      incoming: primary.incoming,
      flow: primary.flow,
      relationArchimate: primary.relationArchimate,
      ...(extras.length > 0 ? { extraRelations: extras } : { extraRelations: undefined }),
    });
  }
  return out;
}
