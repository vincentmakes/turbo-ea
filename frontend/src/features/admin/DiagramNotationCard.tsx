import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useTheme } from "@mui/material/styles";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api } from "@/api/client";
import {
  DEFAULT_DIAGRAM_NOTATION,
  invalidateDiagramNotation,
  toDiagramNotation,
} from "@/hooks/useDiagramNotation";
import type { DiagramNotation } from "@/types";

interface Props {
  onSaved: (msg: string) => void;
  onError: (msg: string) => void;
}

const NOTATIONS: DiagramNotation[] = ["standard", "archimate"];

/**
 * Admin → Settings → General card: the notation a NEW diagram starts in.
 * Existing diagrams keep their own; only the create dialog reads this.
 */
export default function DiagramNotationCard({ onSaved, onError }: Props) {
  const theme = useTheme();
  const { t } = useTranslation(["admin", "common"]);
  const [current, setCurrent] = useState<DiagramNotation>(DEFAULT_DIAGRAM_NOTATION);
  const [selected, setSelected] = useState<DiagramNotation>(DEFAULT_DIAGRAM_NOTATION);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // Own read (not part of GeneralTab's bootstrap read) so the card is
    // self-contained and sees the stored value fresh.
    let live = true;
    api
      .get<{ notation: string }>("/settings/diagram-notation")
      .then((r) => {
        if (!live) return;
        const value = toDiagramNotation(r?.notation);
        setCurrent(value);
        setSelected(value);
      })
      .catch(() => {
        // Keep the default; the select still works for choosing one.
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.patch("/settings/diagram-notation", { notation: selected });
      setCurrent(selected);
      invalidateDiagramNotation(selected);
      onSaved(t("settings.diagramNotation.updated"));
    } catch (e) {
      onError(e instanceof Error ? e.message : t("settings.diagramNotation.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Paper sx={{ p: 3, mb: 3 }}>
      <Box sx={{ display: "flex", alignItems: "center", mb: 2, gap: 1 }}>
        <MaterialSymbol icon="schema" size={22} color={theme.palette.text.secondary} />
        <Typography variant="h6" fontWeight={600}>
          {t("settings.diagramNotation.title")}
        </Typography>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        {t("settings.diagramNotation.description")}
      </Typography>
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, flexWrap: "wrap" }}>
        <TextField
          select
          size="small"
          label={t("settings.diagramNotation.label")}
          value={selected}
          disabled={loading}
          onChange={(e) => setSelected(e.target.value as DiagramNotation)}
          sx={{ minWidth: 280 }}
        >
          {NOTATIONS.map((n) => (
            <MenuItem key={n} value={n}>
              {n === "archimate"
                ? t("settings.diagramNotation.archimate")
                : t("settings.diagramNotation.standard")}
            </MenuItem>
          ))}
        </TextField>
        <Button
          variant="contained"
          size="small"
          startIcon={<MaterialSymbol icon="save" size={18} />}
          sx={{ textTransform: "none" }}
          onClick={handleSave}
          disabled={loading || saving || selected === current}
        >
          {saving ? t("common:labels.loading") : t("common:actions.save")}
        </Button>
      </Box>
    </Paper>
  );
}
