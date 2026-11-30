import { useRef, useState, type MouseEvent, type SyntheticEvent } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Popover from "@mui/material/Popover";
import ArchimateElementIcon from "@/components/ArchimateElementIcon";
import { api } from "@/api/client";
import { ARCHIMATE_ELEMENTS, isArchimateElement } from "@/lib/archimate";
import ArchimateElementPicker from "./ArchimateElementPicker";

export interface ArchimateTypeChipProps {
  typeKey: string;
  /** The type's display name, for the popover's accessible name. */
  typeLabel: string;
  /** The stored `card_types.archimate_element`. */
  element: string | null | undefined;
  /** Called after the element was saved (the list's `refresh`). */
  onSaved: () => void;
}

/** Stops a click inside the chip or its popover from reaching the type tile:
 *  the popover is portaled, but React still bubbles its events through the
 *  component tree to the tile's `onClick`, which would open the type drawer. */
const stop = (e: SyntheticEvent) => e.stopPropagation();

/**
 * The ArchiMate element of a card type, on its tile in the metamodel list:
 * the element's drawing and name, or a muted "No ArchiMate element". Clicking
 * it (or Enter / Space) opens a popover with the element picker; a choice, or
 * clearing it, PATCHes the type and refreshes the list. One save at a time:
 * the picker is disabled and further choices are ignored while it runs, and a
 * failure stays in the popover.
 */
export default function ArchimateTypeChip({ typeKey, typeLabel, element, onSaved }: ArchimateTypeChipProps) {
  const { t } = useTranslation(["admin", "common"]);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A ref, not state alone: a second choice can land before the re-render that disables the picker.
  const savingRef = useRef(false);

  const mapped = isArchimateElement(element);
  const name = mapped ? t(ARCHIMATE_ELEMENTS[element].labelKey) : element || null;

  const open = (e: MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    setError(null);
    setAnchor(e.currentTarget);
  };

  const close = () => {
    if (!savingRef.current) setAnchor(null);
  };

  const save = async (next: string | null) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      await api.patch(`/metamodel/types/${typeKey}`, { archimate_element: next });
      savingRef.current = false;
      setAnchor(null);
      onSaved();
    } catch (err: unknown) {
      setError(err instanceof Error && err.message ? err.message : t("metamodel.archimate.saveFailed"));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <>
      <Chip
        size="small"
        variant="outlined"
        clickable
        onClick={open}
        aria-haspopup="dialog"
        aria-expanded={anchor ? "true" : "false"}
        aria-label={
          name
            ? t("metamodel.archimate.chipAria", { element: name })
            : t("metamodel.archimate.chipAriaNone")
        }
        icon={
          mapped ? (
            <Box component="span" sx={{ display: "inline-flex" }}>
              <ArchimateElementIcon elementId={element} size={14} />
            </Box>
          ) : undefined
        }
        label={name ?? t("metamodel.archimate.noElement")}
        sx={{
          height: 22,
          fontSize: 11,
          ...(name ? {} : { color: "text.secondary", borderStyle: "dashed" }),
        }}
      />
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={close}
        onClick={stop}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{
          paper: {
            role: "dialog",
            "aria-label": t("metamodel.archimate.editElementFor", { type: typeLabel }),
            sx: { p: 2, width: 340, maxWidth: "calc(100vw - 32px)" },
          },
        }}
      >
        <Box sx={{ pt: 1 }}>
          <ArchimateElementPicker
            value={element ?? null}
            onChange={save}
            label={t("metamodel.archimate.element")}
            helperText={t("metamodel.archimate.elementHelp")}
            disabled={saving}
          />
        </Box>
        {error && (
          <Alert severity="error" sx={{ mt: 1.5 }}>
            {error}
          </Alert>
        )}
      </Popover>
    </>
  );
}
