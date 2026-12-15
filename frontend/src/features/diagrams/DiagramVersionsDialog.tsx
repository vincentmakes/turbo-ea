import { useState } from "react";
import { useTranslation } from "react-i18next";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogActions from "@mui/material/DialogActions";
import Button from "@mui/material/Button";
import Box from "@mui/material/Box";
import Alert from "@mui/material/Alert";
import Chip from "@mui/material/Chip";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemText from "@mui/material/ListItemText";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import CircularProgress from "@mui/material/CircularProgress";
import MaterialSymbol from "@/components/MaterialSymbol";
import OriginChip from "@/components/OriginChip";
import { api } from "@/api/client";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import type {
  DiagramRestoreResult,
  DiagramVersionDetail,
  DiagramVersionSummary,
} from "@/types";
import { buildViewerSrc, EMPTY_DIAGRAM } from "./viewerSrc";

interface Props {
  open: boolean;
  diagramId: string;
  onClose: () => void;
  /** Called once a restore succeeded; the caller reloads the diagram. */
  onRestored: (result: DiagramRestoreResult, restoredFrom: number) => void;
  /**
   * The editor holds changes that are not saved: the confirmation says they
   * will be discarded, since the canvas reloads with the restored file.
   */
  unsavedChanges?: boolean;
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * A free-draw diagram's version history (discussion #1526): the last saves,
 * newest first, each with a read-only preview in DrawIO's own viewer and a
 * confirmed restore. A restore is itself recorded as a version, and the
 * canvas it replaces stays one, so a restore can always be undone.
 */
export default function DiagramVersionsDialog({
  open,
  diagramId,
  onClose,
  onRestored,
  unsavedChanges = false,
}: Props) {
  const { t } = useTranslation("diagrams");
  const { formatDateTime } = useDateFormat();
  const [reloadKey, setReloadKey] = useState(0);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<DiagramVersionSummary | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState("");

  const list = useApiQuery<DiagramVersionSummary[]>(
    open ? `/diagrams/${diagramId}/versions` : null,
    { refetchKey: reloadKey },
  );
  const preview = useApiQuery<DiagramVersionDetail>(
    open && previewId ? `/diagrams/${diagramId}/versions/${previewId}` : null,
    { keepPreviousData: false },
  );

  const versions = list.data ?? [];

  const handleClose = () => {
    setPreviewId(null);
    setConfirming(null);
    setRestoreError("");
    onClose();
  };

  const startRestore = (v: DiagramVersionSummary) => {
    setRestoreError("");
    setConfirming(v);
  };

  const confirmRestore = async () => {
    if (!confirming) return;
    const target = confirming;
    setRestoring(true);
    setRestoreError("");
    try {
      const result = await api.post<DiagramRestoreResult>(
        `/diagrams/${diagramId}/versions/${target.id}/restore`,
      );
      setConfirming(null);
      setPreviewId(null);
      setReloadKey((k) => k + 1);
      // No notice here: both callers close the dialog and say so in their
      // own snackbar, which survives the editor's remount.
      onRestored(result, target.version_no);
    } catch (err) {
      setRestoreError(t("versions.restoreFailed", { error: errorText(err) }));
    } finally {
      setRestoring(false);
    }
  };

  const previewed = versions.find((v) => v.id === previewId) ?? preview.data ?? null;

  return (
    <>
      <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth>
        <DialogTitle>{t("versions.title")}</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 1 }}>{t("versions.description")}</DialogContentText>
          {list.error && (
            <Alert severity="error" sx={{ mb: 1 }}>
              {t("versions.loadFailed", { error: list.error.message })}
            </Alert>
          )}
          {list.loading && !list.data ? (
            <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
              <CircularProgress size={24} />
            </Box>
          ) : !list.error && versions.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
              {t("versions.empty")}
            </Typography>
          ) : (
            <List dense disablePadding>
              {versions.map((v) => (
                <VersionRow
                  key={v.id}
                  version={v}
                  when={formatDateTime(v.created_at)}
                  onPreview={() => setPreviewId(v.id)}
                  onRestore={() => startRestore(v)}
                />
              ))}
            </List>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={handleClose}>{t("versions.close")}</Button>
        </DialogActions>
      </Dialog>

      {/* Read-only preview in DrawIO's own lightbox; nav=1 reaches every page. */}
      <Dialog
        open={previewId !== null}
        onClose={() => setPreviewId(null)}
        maxWidth="lg"
        fullWidth
        disableRestoreFocus
      >
        <DialogTitle>
          {previewed
            ? t("versions.previewTitle", { version: previewed.version_no })
            : t("versions.previewTitleLoading")}
        </DialogTitle>
        <DialogContent dividers sx={{ p: 0 }}>
          {preview.error ? (
            <Alert severity="error" sx={{ m: 2 }}>
              {t("versions.previewFailed", { error: preview.error.message })}
            </Alert>
          ) : preview.data ? (
            <Box sx={{ height: "70vh", position: "relative" }}>
              <iframe
                src={buildViewerSrc(preview.data.data?.xml || EMPTY_DIAGRAM)}
                title={t("versions.previewFrame", { version: preview.data.version_no })}
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  border: "none",
                }}
              />
            </Box>
          ) : (
            <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
              <CircularProgress size={24} />
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPreviewId(null)}>{t("versions.close")}</Button>
          {previewed && !previewed.is_current && (
            <Button
              variant="contained"
              startIcon={<MaterialSymbol icon="restore" size={18} />}
              onClick={() => startRestore(previewed)}
            >
              {t("versions.restore")}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      {/* Confirmation: says the current canvas is kept, so this can be undone. */}
      <Dialog
        open={confirming !== null}
        onClose={() => (restoring ? undefined : setConfirming(null))}
        maxWidth="xs"
        fullWidth
        disableRestoreFocus
      >
        <DialogTitle>
          {confirming ? t("versions.confirmTitle", { version: confirming.version_no }) : ""}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>{t("versions.confirmBody")}</DialogContentText>
          {unsavedChanges && (
            <Alert severity="warning" sx={{ mt: 2 }}>
              {t("versions.confirmUnsaved")}
            </Alert>
          )}
          {restoreError && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {restoreError}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirming(null)} disabled={restoring}>
            {t("versions.cancel")}
          </Button>
          <Button
            variant="contained"
            onClick={() => void confirmRestore()}
            disabled={restoring}
            startIcon={
              restoring ? (
                <CircularProgress size={16} color="inherit" />
              ) : (
                <MaterialSymbol icon="restore" size={18} />
              )
            }
          >
            {t("versions.confirmRestore")}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

function VersionRow({
  version: v,
  when,
  onPreview,
  onRestore,
}: {
  version: DiagramVersionSummary;
  when: string;
  onPreview: () => void;
  onRestore: () => void;
}) {
  const { t } = useTranslation("diagrams");
  const who =
    v.kind === "baseline"
      ? null
      : (v.saved_by?.display_name ?? t("versions.unknownSaver"));
  const details = [
    when,
    who,
    t("versions.pages", { count: v.page_count }),
  ].filter(Boolean);

  return (
    <ListItem
      divider
      disableGutters
      data-testid={`diagram-version-${v.version_no}`}
      secondaryAction={
        <Stack direction="row" spacing={0.5}>
          <Button
            size="small"
            onClick={onPreview}
            startIcon={<MaterialSymbol icon="visibility" size={18} />}
          >
            {t("versions.preview")}
          </Button>
          {!v.is_current && (
            <Button
              size="small"
              onClick={onRestore}
              startIcon={<MaterialSymbol icon="restore" size={18} />}
            >
              {t("versions.restore")}
            </Button>
          )}
        </Stack>
      }
      sx={{ pr: 24 }}
    >
      <ListItemText
        primary={
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="body2" fontWeight={600}>
              {t("versions.versionNo", { version: v.version_no })}
            </Typography>
            {v.is_current && (
              <Chip size="small" color="primary" variant="outlined" label={t("versions.current")} />
            )}
            {v.kind === "restore" && v.restored_from !== null && (
              <Chip
                size="small"
                variant="outlined"
                icon={<MaterialSymbol icon="history" size={14} />}
                label={t("versions.restoredFrom", { version: v.restored_from })}
              />
            )}
            {/* Only the first version can be the canvas from before version
                history; a later baseline is a state no save recorded (a
                view-only change), kept before a restore or save replaced it. */}
            {v.kind === "baseline" && v.version_no === 1 && (
              <Chip size="small" variant="outlined" label={t("versions.baseline")} />
            )}
            <OriginChip origin={v.saved_via} />
          </Stack>
        }
        secondary={details.join(" · ")}
        slotProps={{ primary: { component: "div" } }}
      />
    </ListItem>
  );
}
