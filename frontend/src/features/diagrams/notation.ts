/**
 * Per-diagram notation (`diagram.data.notation`): the pure pieces the editor,
 * the create dialogs and the shape builders share. A leaf module — no API
 * client, no hooks — so it stays real in tests that mock `drawio-shapes`.
 *
 * The read rule is `data.notation ?? "standard"`, never the admin default: the
 * default is stamped onto a diagram once, when `CreateDiagramDialog` creates
 * it, so an existing, seeded or MCP-authored diagram never changes meaning
 * because an admin changed a setting.
 */
import {
  ARCHIMATE_ELEMENTS,
  ARCHIMATE_LIBRARY,
  fillForElement,
  isArchimateElement,
} from "@/lib/archimate";
import type { DiagramNotation } from "@/types";

/** How a card cell is drawn in ArchiMate notation (see `cardCellStyle`). */
export interface ArchimateCellLook {
  /** The element's stencil fragment (`shape=mxgraph.archimate4.…;…`), no colours. */
  style: string;
  /** The library fill of the element's layer, or null for an element the
   *  library draws with no fill (Grouping). */
  fill: string | null;
}

/**
 * Is a relation edge's verb hidden? The diagram's own `hideRelationLabels`
 * choice, or always when the edge is drawn as an ArchiMate relationship (an
 * ArchiMate-notation diagram, relation type mapped): there the line itself
 * says what the relation is. An unmapped relation keeps the standard line and
 * so keeps its verb, subject only to the diagram's choice — a plain block
 * arrow with no label would read as ArchiMate triggering. The one per-edge
 * rule behind every relation edge the editor styles and the expansion builder.
 */
export function relationLabelHidden(diagramHides: boolean, drawnAsArchimate: boolean): boolean {
  return diagramHides || drawnAsArchimate;
}

/** A diagram's stored notation; anything absent or unknown reads as standard. */
export function readDiagramNotation(data: { notation?: unknown } | null | undefined): DiagramNotation {
  return data?.notation === "archimate" ? "archimate" : "standard";
}

/** The cell look of an ArchiMate element, or undefined for an unknown / unset id. */
export function archimateCellLook(elementId: string | null | undefined): ArchimateCellLook | undefined {
  if (!isArchimateElement(elementId)) return undefined;
  const def = ARCHIMATE_ELEMENTS[elementId];
  return { style: def.style, fill: def.noFill ? null : fillForElement(elementId) };
}

/**
 * The `libs=` value DrawIO opens with: the user's own set, plus the ArchiMate 4
 * library when the diagram is drawn in ArchiMate notation — appended once,
 * never duplicated. Display-only: the result is never written back to the
 * user's saved library preference (see {@link stripNotationLib}).
 */
export function withNotationLib(libs: string, notation: DiagramNotation): string {
  if (notation !== "archimate") return libs;
  const ids = libs.split(";").filter(Boolean);
  return ids.includes(ARCHIMATE_LIBRARY) ? libs : [...ids, ARCHIMATE_LIBRARY].join(";");
}

/**
 * Undo {@link withNotationLib} on a library set DrawIO reports back, so the
 * library a diagram's notation added never lands in the user's saved
 * preference. Only removed when the editor added it — a user who already had
 * the library keeps it.
 */
export function stripNotationLib(libs: string, userLibs: string, opened: string): string {
  const added =
    opened.split(";").includes(ARCHIMATE_LIBRARY) && !userLibs.split(";").includes(ARCHIMATE_LIBRARY);
  if (!added) return libs;
  return libs
    .split(";")
    .filter((id) => id && id !== ARCHIMATE_LIBRARY)
    .join(";");
}
