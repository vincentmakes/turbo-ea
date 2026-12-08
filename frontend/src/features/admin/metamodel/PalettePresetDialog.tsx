import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import LinearProgress from "@mui/material/LinearProgress";
import Switch from "@mui/material/Switch";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api } from "@/api/client";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import { buildArchimatePalette, buildDefaultPalette, type PaletteChange } from "@/lib/archimate";
import type { CardType } from "@/types";

/** `archimate`: "Apply ArchiMate colours"; `default`: "Restore default colours". */
export type PalettePreset = "archimate" | "default";

export interface PalettePresetDialogProps {
  /** The preset to confirm, or null when closed. */
  preset: PalettePreset | null;
  types: CardType[];
  onClose: () => void;
  /** Called once a run has ended (whatever failed), to refresh the metamodel. */
  onApplied: () => void;
}

function Swatch({ color, label }: { color: string; label: string }) {
  return (
    <Box
      role="img"
      aria-label={label}
      title={color}
      sx={{
        width: 22,
        height: 22,
        borderRadius: "50%",
        bgcolor: color,
        border: 1,
        borderColor: "divider",
        flexShrink: 0,
      }}
    />
  );
}

/**
 * Confirm a colour preset for the card types: lists every type whose colour
 * would change with a before and an after swatch, then writes them one PATCH
 * at a time through the ordinary type endpoint (so each change is audited like
 * a hand edit). A failed type is reported and the rest still run; a second
 * click cannot start a second run.
 */
export default function PalettePresetDialog({
  preset,
  types,
  onClose,
  onApplied,
}: PalettePresetDialogProps) {
  const { t } = useTranslation(["admin", "common"]);
  const typeLabel = useTypeLabel();
  const [shade, setShade] = useState(false);
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);
  const [done, setDone] = useState(0);
  const [failures, setFailures] = useState<{ key: string; label: string; message: string }[]>([]);

  const changes: PaletteChange[] = useMemo(() => {
    if (preset === "archimate") return buildArchimatePalette(types, { shade });
    if (preset === "default") return buildDefaultPalette(types);
    return [];
  }, [preset, types, shade]);

  const close = () => {
    if (runningRef.current) return;
    setFailures([]);
    setDone(0);
    setShade(false);
    onClose();
  };

  const run = async () => {
    if (runningRef.current || changes.length === 0) return;
    runningRef.current = true;
    setRunning(true);
    setFailures([]);
    setDone(0);
    const failed: { key: string; label: string; message: string }[] = [];
    // A snapshot: the list must not change under the loop as the page refreshes.
    const batch = [...changes];
    for (const change of batch) {
      try {
        await api.patch(`/metamodel/types/${change.key}`, { color: change.to });
      } catch (e) {
        failed.push({
          key: change.key,
          label: typeLabel(change.type),
          message: e instanceof Error ? e.message : t("common:errors.generic"),
        });
      }
      setDone((n) => n + 1);
    }
    runningRef.current = false;
    setRunning(false);
    onApplied();
    if (failed.length === 0) {
      close();
    } else {
      setFailures(failed);
    }
  };

  const isArchimate = preset === "archimate";
  return (
    <Dialog open={preset !== null} onClose={close} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <MaterialSymbol icon={isArchimate ? "palette" : "restart_alt"} size={22} />
        {isArchimate
          ? t("metamodel.archimate.applyColoursTitle")
          : t("metamodel.archimate.restoreColoursTitle")}
      </DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {isArchimate
            ? t("metamodel.archimate.applyColoursHelp")
            : t("metamodel.archimate.restoreColoursHelp")}
        </Typography>
        {isArchimate && (
          <FormControlLabel
            sx={{ mb: 1 }}
            control={
              <Switch
                checked={shade}
                disabled={running}
                onChange={(e) => setShade(e.target.checked)}
              />
            }
            label={t("metamodel.archimate.shadeLayers")}
          />
        )}
        {failures.length > 0 && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {t("metamodel.archimate.someFailed", { count: failures.length })}
            <Box component="ul" sx={{ m: 0, pl: 2 }}>
              {failures.map((f) => (
                <li key={f.key}>
                  {f.label}: {f.message}
                </li>
              ))}
            </Box>
          </Alert>
        )}
        {running && (
          <LinearProgress
            variant="determinate"
            value={changes.length ? (done / changes.length) * 100 : 0}
            sx={{ mb: 2 }}
          />
        )}
        {changes.length === 0 ? (
          <Alert severity="info">{t("metamodel.archimate.nothingToChange")}</Alert>
        ) : (
          <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }} aria-label={t("metamodel.archimate.changesList")}>
            {changes.map((c) => {
              const label = typeLabel(c.type);
              return (
                <Box
                  component="li"
                  key={c.key}
                  sx={{ display: "flex", alignItems: "center", gap: 1.5, py: 0.75 }}
                >
                  <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap>
                    {label}
                  </Typography>
                  <Swatch color={c.from} label={t("metamodel.archimate.before", { name: label })} />
                  <MaterialSymbol icon="arrow_forward" size={16} />
                  <Swatch color={c.to} label={t("metamodel.archimate.after", { name: label })} />
                </Box>
              );
            })}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={close} disabled={running}>
          {failures.length > 0 ? t("common:actions.close") : t("common:actions.cancel")}
        </Button>
        <Button
          variant="contained"
          onClick={run}
          disabled={running || changes.length === 0}
        >
          {isArchimate
            ? t("metamodel.archimate.applyCount", { count: changes.length })
            : t("metamodel.archimate.restoreCount", { count: changes.length })}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
