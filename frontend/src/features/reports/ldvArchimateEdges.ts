import type { Edge } from "@xyflow/react";
import { relationshipEnds, type ArchimateLineEnds } from "@/lib/archimate";
import { relationArchimate, type ArchimateRelationTypeInput } from "@/features/diagrams/notation";
import type { DiagramNotation, FieldOption } from "@/types";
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
  /**
   * The relation's flow direction, in the metamodel's own words for it, when
   * the line is drawn as a relationship other than Flow: those markers do not
   * show it, and the blanked label took its little direction arrow with it.
   * Absent when there is no value, or when the relationship is Flow (its
   * markers are oriented by the value).
   */
  flow?: string;
}

/** A relation's flow on its relation type's source → target axis. */
export type LdvFlowDirection = NonNullable<LdvEdgeData["flowDirection"]>;

/**
 * What the metamodel calls a flow direction value: the option of the relation
 * type's `flowDirection` field (Source → Target, Target → Source,
 * Bidirectional on the built-in types, translated as metamodel data), through
 * the caller's option-label resolver. Undefined when the type, the field or
 * the option is not there.
 */
export function flowDirectionOptionLabel<O extends FieldOption>(
  relationType: { attributes_schema?: readonly { key: string; options?: readonly O[] }[] } | undefined,
  flow: LdvFlowDirection,
  resolve: (opt: O) => string,
): string | undefined {
  const field = relationType?.attributes_schema?.find((f) => f.key === "flowDirection");
  const option = field?.options?.find((o) => o.key === flow);
  return option ? resolve(option) : undefined;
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
  opts: {
    notation: DiagramNotation;
    /** The words for a relation's flow direction ({@link flowDirectionOptionLabel}). */
    flowLabel?: (relType: string, flow: LdvFlowDirection) => string | undefined;
  },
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
    const flow =
      mapping.relationship !== "flow" && d.flowDirection
        ? // Never undefined here: a mapping is found by the relation type's key.
          opts.flowLabel?.(d.relType!, d.flowDirection)
        : undefined;
    const archimate: LdvArchimateEdge = { ...ends, verb: d.relLabel, ...(flow && { flow }) };
    return { ...withoutBuiltInMarkers(e), data: { ...d, relLabel: "", archimate } };
  });
}

/**
 * The hover title of a line: its description, and above it the verb a line
 * drawn as ArchiMate no longer shows and, on a relationship other than Flow,
 * its flow direction — each on its own line, never joined into a sentence.
 * Undefined when there is nothing to say, so an unmapped line's title is
 * exactly its description, as before.
 */
export function ldvEdgeTitle(data: LdvEdgeData | undefined): string | undefined {
  const parts = [data?.archimate?.verb, data?.archimate?.flow, data?.description].filter(Boolean);
  return parts.length > 0 ? parts.join("\n") : undefined;
}
