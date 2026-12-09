/**
 * Per-diagram notation (`diagram.data.notation`): the pure pieces the editor,
 * the create dialogs and the shape builders share. A leaf module — no API
 * client, no hooks — so it stays real in tests that mock `drawio-shapes`.
 *
 * The read rule is `data.notation ?? "standard"`: a diagram without a stored
 * notation is standard. The notation is chosen in the New Diagram dialog
 * (`CreateDiagramDialog`) or changed by the editor's notation actions.
 */
import {
  ARCHIMATE_ELEMENTS,
  ARCHIMATE_LIBRARY,
  elementFor,
  fillForElement,
  isArchimateElement,
  isArchimateRelationship,
  type ArchimateElementId,
  type ArchimateRelationshipId,
} from "@/lib/archimate";
import type { CardType, DiagramNotation, RelationType } from "@/types";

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

/** The parts of a card type the ArchiMate element is resolved from. */
export type ArchimateCardTypeInput = Pick<CardType, "key" | "archimate_element" | "subtypes">;

/** The parts of a relation type the ArchiMate relationship is resolved from. */
export type ArchimateRelationTypeInput = Pick<
  RelationType,
  "key" | "archimate_relationship" | "archimate_inverse"
>;

/**
 * The ArchiMate look of a card of `cardType` (and subtype): the subtype's own
 * element when it names one, else the type's, else undefined (an unmapped
 * card keeps the standard box). The pure body behind the editor's
 * `archimateFor`; notation-agnostic — the caller decides when ArchiMate
 * applies.
 */
export function cardTypeArchimateLook(
  cardType: Pick<CardType, "archimate_element" | "subtypes"> | null | undefined,
  subtype?: string | null,
): ArchimateCellLook | undefined {
  return archimateCellLook(elementFor(cardType, subtype));
}

/**
 * The ArchiMate element a card is drawn as, by its type KEY among the loaded
 * card types (and its subtype): the subtype's own element when it names one,
 * else the type's. Undefined for an unknown key or an unmapped type. The one
 * resolver behind {@link cardArchimateLook} (the dependency view's ArchiMate
 * export) and the dependency view's own ArchiMate notation, so the screen and
 * the diagram it exports cannot pick different elements.
 */
export function cardArchimateElement(
  cardTypes: readonly ArchimateCardTypeInput[],
  typeKey: string | null | undefined,
  subtype?: string | null,
): ArchimateElementId | undefined {
  // No type key finds no type: every key is a string, never null or undefined.
  return (
    elementFor(
      cardTypes.find((x) => x.key === typeKey),
      subtype,
    ) ?? undefined
  );
}

/**
 * The ArchiMate look of a card, by its type KEY among the loaded card types
 * (and its subtype). Undefined for an unknown key or an unmapped type. The
 * resolver the dependency view's ArchiMate export draws cards with; it resolves
 * the element with {@link cardArchimateElement} and draws it with
 * {@link archimateCellLook}, the same pair {@link cardTypeArchimateLook} (the
 * editor's) goes through.
 */
export function cardArchimateLook(
  cardTypes: readonly ArchimateCardTypeInput[],
  typeKey: string | null | undefined,
  subtype?: string | null,
): ArchimateCellLook | undefined {
  return archimateCellLook(cardArchimateElement(cardTypes, typeKey, subtype));
}

/**
 * The ArchiMate relationship a relation of type `relationTypeKey` is drawn as,
 * with the type's inverse flag — undefined for an unknown key, a type with no
 * mapping, or a mapping that is not a known relationship id (the line then
 * keeps the standard arrow and its verb). The pure body behind the editor's
 * `edgeArchimate` and the dependency view's ArchiMate export. The shape is
 * `RelationEdgeArchimate` (`drawio-shapes.ts`), spelled out here so this
 * module stays a leaf.
 */
export function relationArchimate(
  relationTypes: readonly ArchimateRelationTypeInput[],
  relationTypeKey: string | null | undefined,
): { relationship: ArchimateRelationshipId; inverse: boolean } | undefined {
  if (!relationTypeKey) return undefined;
  const rt = relationTypes.find((x) => x.key === relationTypeKey);
  if (!rt || !isArchimateRelationship(rt.archimate_relationship)) return undefined;
  return { relationship: rt.archimate_relationship, inverse: Boolean(rt.archimate_inverse) };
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
