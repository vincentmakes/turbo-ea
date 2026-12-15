import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import FieldCard from "@/features/admin/FieldCard";
import { BUILTIN_ATTRIBUTE_TYPES, type EditableBuiltin } from "./builtinAttributes";

export interface BuiltinAttributeRowProps {
  attribute: EditableBuiltin;
  /** Whether the type lists it in `section_config.__required`. */
  required: boolean;
  /** Opens the attribute's dialog; without it the row has no edit button. */
  onEdit?: () => void;
  /** Locks the edit button while a save of the type is in flight. */
  disabled?: boolean;
}

/**
 * A built-in attribute (Description, Lifecycle, Subtype) as a field row, in
 * the same box as a custom field: the required dot when the type makes it
 * mandatory, the type chip of the field type it reads as, and an edit
 * button that opens `BuiltinAttributeDialog`. Its weight is set on the Data
 * quality tab, so the row shows none.
 */
export default function BuiltinAttributeRow({
  attribute,
  required,
  onEdit,
  disabled,
}: BuiltinAttributeRowProps) {
  const { t } = useTranslation("admin");
  const label = t(`metamodel.builtinAttribute.label.${attribute}`);
  const type = BUILTIN_ATTRIBUTE_TYPES[attribute];
  return (
    <Box data-testid={`builtin-attribute-${attribute}`}>
      <FieldCard
        field={{ key: attribute, label, type, required }}
        isProtected
        showWeight={false}
        onEdit={onEdit}
        editDisabled={disabled}
        editLabel={t("metamodel.builtinAttribute.editAria", { name: label })}
      />
    </Box>
  );
}
