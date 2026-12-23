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

/* Edge routing */
export const TRACK_GAP = 10;
export const TRACK_MARGIN = 16;
export const SAME_LAYER_ARC_BASE = 32;
export const SAME_LAYER_ARC_STEP = 18;
/**
 * Room kept above the highest same-layer arc: half its label (10), plus the up to
 * LABEL_H (20) the label-overlap resolver may move a label up, plus a margin of 10.
 */
export const ARC_CLEARANCE = 40;
export const CORNER_R = 10;
export const LABEL_W = 84;
export const LABEL_H = 20;
