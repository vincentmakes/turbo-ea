import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { RequiredBuiltinBlock } from "@/lib/requiredBuiltins";
import { FIELD_TYPE_OPTIONS } from "./constants";
import { BUILTIN_ATTRIBUTE_TYPES, type EditableBuiltin } from "./builtinAttributes";

export interface BuiltinAttributeDialogProps {
  open: boolean;
  attribute: EditableBuiltin;
  /** The stored state: whether the type lists it in `section_config.__required`. */
  required: boolean;
  /** Why making it required would not apply on this type, or null. */
  block: RequiredBuiltinBlock | null;
  /** The parent's save is in flight: Save and Cancel are locked. */
  saving?: boolean;
  /** The parent's failed save, shown where the admin is looking. */
  error?: string | null;
  onClose: () => void;
  /** Save the new Required state; called only when it differs from `required`. */
  onSave: (required: boolean) => void;
}

/**
 * The editor of a built-in attribute (#1527), modelled on the custom field
 * editor: Key, Label and Type are shown read-only, and only Required can be
 * changed, saved with Save. A requirement that cannot apply on the type
 * (`block`) can never be switched on, but one already stored as on can always
 * be switched off, so the admin need not un-hide a section or add a subtype
 * just to clear it; the dialog says why.
 */
export default function BuiltinAttributeDialog({
  open,
  attribute,
  required,
  block,
  saving = false,
  error,
  onClose,
  onSave,
}: BuiltinAttributeDialogProps) {
  const { t } = useTranslation("admin");
  const [on, setOn] = useState(required);
  const reasonId = useId();

  // Every opening starts from the stored state.
  useEffect(() => {
    if (open) setOn(required);
  }, [open, attribute, required]);

  const typeOption = FIELD_TYPE_OPTIONS.find((o) => o.value === BUILTIN_ATTRIBUTE_TYPES[attribute]);
  const typeLabel = typeOption ? t(typeOption.tKey) : BUILTIN_ATTRIBUTE_TYPES[attribute];
  const changed = on !== required;

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      maxWidth="sm"
      fullWidth
      disableRestoreFocus
    >
      <DialogTitle>{t("metamodel.builtinAttribute.title")}</DialogTitle>
      <DialogContent>
        {error && (
          <Alert severity="error" sx={{ mb: 2, mt: 1 }}>
            {error}
          </Alert>
        )}
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1, mb: 2 }}>
          {t("metamodel.builtinAttribute.intro")}
        </Typography>
        {/* All three at the field editor's Label / Type size, so the read-only
            column reads as one block. */}
        <TextField
          fullWidth
          disabled
          label={t("metamodel.fieldEditor.keyLabel")}
          value={attribute}
          sx={{ mb: 2 }}
        />
        <TextField
          fullWidth
          disabled
          label={t("metamodel.fieldEditor.labelLabel")}
          value={t(`metamodel.builtinAttribute.label.${attribute}`)}
          sx={{ mb: 2 }}
        />
        <TextField
          fullWidth
          disabled
          label={t("metamodel.fieldEditor.typeLabel")}
          value={typeLabel}
          sx={{ mb: 2 }}
        />
        <FormControlLabel
          control={
            <Switch
              checked={on}
              disabled={saving || (block !== null && !on)}
              onChange={(e) => {
                // An inapplicable requirement is never switched on, even by a
                // change event that reaches a disabled input.
                if (block !== null && e.target.checked) return;
                setOn(e.target.checked);
              }}
              inputProps={block ? { "aria-describedby": reasonId } : undefined}
            />
          }
          label={t("metamodel.fieldEditor.required")}
        />
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.5 }}>
          {t("metamodel.builtinAttribute.help")}
        </Typography>
        {block && (
          <Alert id={reasonId} severity="info" sx={{ mt: 2 }}>
            {t(`metamodel.builtinAttribute.reason.${block}`)}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>
          {t("common:actions.cancel")}
        </Button>
        <Button
          variant="contained"
          disabled={saving || !changed}
          // Disabled while saving or unchanged, and React never calls a
          // disabled button's onClick, so no guard is needed here.
          onClick={() => onSave(on)}
        >
          {saving ? t("metamodel.typeDrawer.saving") : t("common:actions.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
