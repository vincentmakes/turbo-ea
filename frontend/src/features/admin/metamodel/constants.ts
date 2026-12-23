import type { FieldDef } from "@/types";
import { brand } from "@/theme/tokens";

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

export const FIELD_TYPE_OPTIONS: { value: FieldDef["type"]; tKey: string }[] = [
  { value: "text", tKey: "common:fieldTypes.text" },
  { value: "multiline_text", tKey: "common:fieldTypes.multilineText" },
  { value: "number", tKey: "common:fieldTypes.number" },
  { value: "cost", tKey: "common:fieldTypes.cost" },
  { value: "boolean", tKey: "common:fieldTypes.boolean" },
  { value: "date", tKey: "common:fieldTypes.date" },
  { value: "url", tKey: "common:fieldTypes.url" },
  { value: "single_select", tKey: "common:fieldTypes.singleSelect" },
  { value: "multiple_select", tKey: "common:fieldTypes.multipleSelect" },
  { value: "percentage", tKey: "common:fieldTypes.percentage" },
];

// The EA layers a card type sits in are data — the category registry
// (`useCardTypeCategories`), ordered and named through `lib/cardTypeOrder.ts`.
// There is deliberately no hard-coded list of them here.

export const CARDINALITY_OPTIONS: ("1:1" | "1:n" | "n:m")[] = ["1:1", "1:n", "n:m"];

/**
 * Default color seeded onto a select-field option. The ColorPicker shows this
 * as its fallback swatch when an option has no color, so it must also be the
 * value persisted on save — otherwise the picker shows blue but the stored
 * option has no color and its dot never renders (issue #718).
 */
export const DEFAULT_OPTION_COLOR = brand.primary;

/* ------------------------------------------------------------------ */
/*  Graph layout constants                                             */
/* ------------------------------------------------------------------ */

export const NODE_W = 160;
export const NODE_H = 56;
export const NODE_RX = 12;
export const NODE_GAP_X = 48;
export const LAYER_GAP_Y = 140;
export const PAD_X = 80;
export const PAD_Y = 80;
export const LAYER_LABEL_W = 180;

/* Room for the relation lines */
/** Gap between two neighbours joined side to side: the label plus both line ends. */
export const DIRECT_GAP_X = 120;
/** The least free height between two layers. */
export const MIN_GAP_Y = 60;
/** The least room above the arcs of the top layer. */
export const TOP_MARGIN = 24;
/** Horizontal runs between two layers: from the nodes to the first, and apart. */
export const RUN_STUB = 26;
export const RUN_SEP = 22;
/** Runs nearer to each other than this get separate levels. */
export const RUN_TOUCH = 20;
/** Same-layer arcs: the lowest one, the step to the next, the room above the last. */
export const ARC_BASE = 28;
export const ARC_STEP = 26;
export const ARC_CLEARANCE = 18;
/** Half the width of a self-relation's loop; between the router's attachment slots. */
export const LOOP_HALF_W = 16;
/** Lines sharing an attachment slot are fanned out by this, never past the maximum. */
export const FAN_STEP = 6;
export const FAN_MAX = 9;
export const CORNER_R = 8;
export const LABEL_W = 84;
export const LABEL_H = 20;
