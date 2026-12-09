/**
 * Shows an uploaded file in place: a picture, a PDF, a text file or a
 * spreadsheet. Used by the card Resources tab, the admin Resources grid and a
 * decision's Files section.
 *
 * The file is fetched once from its ordinary download route, so whoever may
 * download a file may preview it and nobody else; the same bytes serve the
 * Download button. Which formats preview is `previewKindFor` (`lib/filePreview`):
 * a caller offers the preview only when that returns a kind.
 *
 * `disableRestoreFocus`: it opens over other dialogs (a decision's preview).
 */
import { Suspense, lazy, useId, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";

import MaterialSymbol from "@/components/MaterialSymbol";
import { useFullScreenDialog } from "@/hooks/useFullScreenDialog";
import { useAbortableEffect } from "@/hooks/useLatestRequest";
import { ATTACHMENT_MIME_ICONS } from "@/lib/attachmentFormats";
import { downloadFile, fetchFileBlob, saveBlob } from "@/lib/fileDownload";
import { previewKindFor, type PreviewFile } from "@/lib/filePreview";
import { formatBytes } from "@/lib/formatBytes";

import ImagePreview from "./ImagePreview";
import PreviewLoading from "./PreviewLoading";
import PreviewUnavailable from "./PreviewUnavailable";
import TextPreview from "./TextPreview";

// SheetJS and pdf.js are only fetched when a spreadsheet or a PDF is opened.
const SheetPreview = lazy(() => import("./SheetPreview"));
const PdfPreview = lazy(() => import("./PdfPreview"));

export interface FilePreviewDialogProps {
  /** The file to show; `null` closes the dialog. */
  file: PreviewFile | null;
  onClose: () => void;
}

interface Loaded {
  path: string;
  blob: Blob;
}

function PreviewBody({ file, blob }: { file: PreviewFile; blob: Blob }) {
  switch (previewKindFor(file.mimeType)) {
    case "image":
      return <ImagePreview blob={blob} name={file.name} />;
    case "text":
      return <TextPreview blob={blob} mimeType={file.mimeType} />;
    case "sheet":
      return <SheetPreview blob={blob} mimeType={file.mimeType} />;
    case "pdf":
      return <PdfPreview blob={blob} />;
    default:
      return <PreviewUnavailable />;
  }
}

export default function FilePreviewDialog({ file, onClose }: FilePreviewDialogProps) {
  const { t } = useTranslation(["common", "admin"]);
  const fullScreen = useFullScreenDialog();
  const titleId = useId();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);

  const path = file?.downloadPath ?? null;
  const mimeType = file?.mimeType ?? "";
  useAbortableEffect(
    async ({ signal, isCurrent }) => {
      setLoaded(null);
      setFailed(false);
      if (!path) return;
      try {
        const fetched = await fetchFileBlob(path, signal);
        if (!isCurrent()) return;
        // The stored type, whatever a proxy made of the response header: an
        // <img> only draws an SVG blob that says it is one.
        const blob = fetched.type === mimeType ? fetched : new Blob([fetched], { type: mimeType });
        setLoaded({ path, blob });
      } catch {
        if (isCurrent()) setFailed(true);
      }
    },
    [path, mimeType],
  );

  if (!file) return null;

  // Bytes of the file on screen, never of the one shown before it.
  const blob = loaded && loaded.path === file.downloadPath ? loaded.blob : null;

  const handleDownload = () => {
    if (blob) {
      saveBlob(blob, file.name);
      return;
    }
    downloadFile(file.downloadPath, file.name).catch(() => setFailed(true));
  };

  return (
    <Dialog
      open
      onClose={onClose}
      maxWidth="lg"
      fullWidth
      fullScreen={fullScreen}
      disableRestoreFocus
      aria-labelledby={titleId}
    >
      {/* Its own id: MUI would give the title bar the dialog's label id, and the
          dialog would be named after everything in the bar, buttons included. */}
      <DialogTitle
        id={`${titleId}-bar`}
        component="div"
        sx={{ display: "flex", alignItems: "center", gap: 1.5, py: 1.5, pr: 1.5 }}
      >
        <MaterialSymbol icon={ATTACHMENT_MIME_ICONS[file.mimeType] ?? "description"} size={24} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography id={titleId} variant="h6" component="h2" noWrap title={file.name}>
            {file.name}
          </Typography>
          {file.size !== null && (
            <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
              {formatBytes(file.size, (unit) => t(`admin:resources.units.${unit}`))}
            </Typography>
          )}
        </Box>
        <Button
          size="small"
          aria-label={t("filePreview.download")}
          startIcon={<MaterialSymbol icon="download" size={18} />}
          onClick={handleDownload}
          sx={{ textTransform: "none", flexShrink: 0 }}
        >
          {t("filePreview.download")}
        </Button>
        <Tooltip title={t("actions.close")}>
          <IconButton aria-label={t("actions.close")} onClick={onClose}>
            <MaterialSymbol icon="close" size={20} />
          </IconButton>
        </Tooltip>
      </DialogTitle>
      <DialogContent dividers sx={{ p: 0, height: fullScreen ? "auto" : "78vh" }}>
        {failed ? (
          <Alert severity="error" sx={{ m: 2 }}>
            {t("filePreview.loadFailed")}
          </Alert>
        ) : blob ? (
          <Suspense fallback={<PreviewLoading />}>
            <PreviewBody file={file} blob={blob} />
          </Suspense>
        ) : (
          <PreviewLoading />
        )}
      </DialogContent>
    </Dialog>
  );
}
