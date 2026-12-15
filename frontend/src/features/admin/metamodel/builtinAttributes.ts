import type { FieldDef, RequiredBuiltin } from "@/types";

/**
 * The built-in attributes the type drawer edits as field rows (#1527):
 * Description and Lifecycle in the Card Layout editor, Subtype under
 * Subtypes. Each opens `BuiltinAttributeDialog`, where only Required changes.
 */
export type EditableBuiltin = Extract<RequiredBuiltin, "description" | "lifecycle" | "subtype">;

/** The field type each one reads as: on its row's type chip and in the
 * read-only Type of its dialog. */
export const BUILTIN_ATTRIBUTE_TYPES: Record<EditableBuiltin, FieldDef["type"]> = {
  description: "text",
  lifecycle: "date",
  subtype: "single_select",
};
