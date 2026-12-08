import type { Edge } from "@xyflow/react";
import { relationshipEnds, type ArchimateLineEnds } from "@/lib/archimate";
import { relationArchimate, type ArchimateRelationTypeInput } from "@/features/diagrams/notation";
import type { DiagramNotation } from "@/types";
import { HIERARCHY_EDGE_TYPE, type LdvEdgeData } from "./layeredDependencyLayout";

/**
 * The Layered Dependency View's relation lines in ArchiMate notation.
 *
 * A pure pass over the laid-out edges, applied by the view only for what it
 * paints on screen: the Create-diagram export reads the edges before it, so a
 * diagram is the same whichever notation the reader is looking at.
 */

/** How a line drawn as an ArchiMate relationship looks (`LdvEdgeData.archimate`). */
export interface LdvArchimateEdge extends ArchimateLineEnds {
  /**
   * The forward verb the line no longer shows (with its attribute values, as
   * the label read). A line drawn as ArchiMate carries no verb on the canvas,
   * like an ArchiMate diagram's; the hover title still offers it.
   */
  verb: string;
}

/** The React Flow arrowheads an ArchiMate line replaces with its own markers. */
const BUILT_IN_MARKER_KEYS: ReadonlySet<string> = new Set(["markerStart", "markerEnd"]);

/** The edge with its built-in arrowheads omitted (absent keys, not undefined). */
function withoutBuiltInMarkers(e: Edge): Edge {
  return Object.fromEntries(
    Object.entries(e).filter(([k]) => !BUILT_IN_MARKER_KEYS.has(k)),
  ) as unknown as Edge;
}

/**
 * Draw every mapped relation line as its ArchiMate relationship: for a plain
 * edge (not a hierarchy line, not an aggregate connector) whose relation type
 * maps to a relationship, `data.archimate` carries the oriented ends and line
 * pattern, the built-in arrowheads go (the keys are omitted, not undefined) and
 * the verb is blanked.
 *
 * The verb follows the diagram editor's per-edge rule,
 * `relationLabelHidden(diagramHides, drawnAsArchimate)` (`notation.ts`): a line
 * drawn as ArchiMate shows no verb whatever the reader's show-labels choice, so
 * that choice only reaches the unmapped lines, which `stripEdgeLabels` handles
 * as today.
 *
 * The LDV's edges are already turned to their relation type's direction
 * (`orientEdgesToRelationTypes`), so the relation's target is always the drawn
 * end: `incoming` is false. `flowDirection` is the relation's flow on that
 * axis.
 *
 * Every other edge — and every edge in the standard notation — is returned as
 * the very same object; in the standard notation the input array itself.
 */
export function decorateArchimateEdges(
  edges: Edge[],
  relationTypes: readonly ArchimateRelationTypeInput[],
  opts: { notation: DiagramNotation },
): Edge[] {
  if (opts.notation !== "archimate") return edges;
  return edges.map((e) => {
    const d = e.data as LdvEdgeData | undefined;
    if (!d || d.relType === HIERARCHY_EDGE_TYPE || d.count !== undefined) return e;
    const mapping = relationArchimate(relationTypes, d.relType);
    if (!mapping) return e;
    // Never null: `relationArchimate` only answers with a known relationship.
    const ends = relationshipEnds(mapping.relationship, {
      inverse: mapping.inverse,
      incoming: false,
      flow: d.flowDirection,
    })!;
    const archimate: LdvArchimateEdge = { ...ends, verb: d.relLabel };
    return { ...withoutBuiltInMarkers(e), data: { ...d, relLabel: "", archimate } };
  });
}

/**
 * The hover title of a line: its description, and above it the verb a line
 * drawn as ArchiMate no longer shows. Undefined when there is nothing to say,
 * so an unmapped line's title is exactly its description, as before.
 */
export function ldvEdgeTitle(data: LdvEdgeData | undefined): string | undefined {
  const parts = [data?.archimate?.verb, data?.description].filter(Boolean);
  return parts.length > 0 ? parts.join("\n") : undefined;
}
