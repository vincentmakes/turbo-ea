import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import InputAdornment from "@mui/material/InputAdornment";
import TextField from "@mui/material/TextField";
import ArchimateElementIcon from "@/components/ArchimateElementIcon";
import {
  ARCHIMATE_ELEMENTS,
  ARCHIMATE_ELEMENT_IDS,
  ARCHIMATE_LAYERS,
  isArchimateElement,
  layerLabelKey,
} from "@/lib/archimate";

export interface ArchimateElementPickerProps {
  /** The stored element id, or null for none. */
  value: string | null;
  onChange: (value: string | null) => void;
  label: string;
  /** Shown on the empty field: what "no element" means here (the subtype
   *  dialog says it inherits the card type's). */
  placeholder?: string;
  helperText?: string;
  disabled?: boolean;
  size?: "small" | "medium";
}

/** Layer order of the library, so groups read Motivation → … → Common. */
const LAYER_ORDER = new Map<string, number>(ARCHIMATE_LAYERS.map((l, i) => [l, i]));

/**
 * Pick the ArchiMate element a card type (or a subtype) is drawn as: grouped
 * by layer, searchable by name, clearable. Each option, and the chosen value,
 * shows a miniature of how the element is drawn (`ArchimateElementIcon`).
 * A stored id this release does not
 * know (it came in a workspace bundle) is still shown, under its raw id, so
 * the field never pretends to be empty.
 */
export default function ArchimateElementPicker({
  value,
  onChange,
  label,
  placeholder,
  helperText,
  disabled,
  size = "small",
}: ArchimateElementPickerProps) {
  const { t } = useTranslation(["admin", "common"]);

  const options = useMemo(() => {
    const ids: string[] = [...ARCHIMATE_ELEMENT_IDS].sort(
      (a, b) =>
        (LAYER_ORDER.get(ARCHIMATE_ELEMENTS[a as keyof typeof ARCHIMATE_ELEMENTS].layer) ?? 0) -
        (LAYER_ORDER.get(ARCHIMATE_ELEMENTS[b as keyof typeof ARCHIMATE_ELEMENTS].layer) ?? 0),
    );
    return value && !isArchimateElement(value) ? [...ids, value] : ids;
  }, [value]);

  const nameOf = (id: string) => (isArchimateElement(id) ? t(ARCHIMATE_ELEMENTS[id].labelKey) : id);
  const groupOf = (id: string) =>
    isArchimateElement(id)
      ? t(layerLabelKey(ARCHIMATE_ELEMENTS[id].layer))
      : t("metamodel.archimate.unknownElement");

  return (
    <Autocomplete
      size={size}
      fullWidth
      disabled={disabled}
      options={options}
      value={value || null}
      onChange={(_, next) => onChange(next ?? null)}
      groupBy={groupOf}
      getOptionLabel={nameOf}
      renderOption={(props, id) => {
        const { key, ...rest } = props as typeof props & { key: string };
        return (
          <Box component="li" key={key} {...rest} sx={{ display: "flex", gap: 1 }}>
            {isArchimateElement(id) ? (
              <ArchimateElementIcon elementId={id} />
            ) : (
              // An unknown id has no drawing: an empty frame keeps the names aligned.
              <Box
                aria-hidden
                sx={{ width: 36, height: 24, flexShrink: 0, border: 1, borderColor: "divider", borderStyle: "dashed" }}
              />
            )}
            {nameOf(id)}
          </Box>
        );
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          placeholder={placeholder ?? t("metamodel.archimate.notMapped")}
          helperText={helperText}
          InputProps={{
            ...params.InputProps,
            startAdornment: isArchimateElement(value) ? (
              <InputAdornment position="start" sx={{ ml: 0.5, mr: 0 }}>
                <ArchimateElementIcon elementId={value} size={size === "small" ? 20 : 24} />
              </InputAdornment>
            ) : (
              params.InputProps.startAdornment
            ),
          }}
        />
      )}
    />
  );
}
