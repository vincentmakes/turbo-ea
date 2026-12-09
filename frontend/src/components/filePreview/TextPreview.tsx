/**
 * A text file (plain text, Markdown, JSON, XML) as its source.
 *
 * The text goes into the page as a React text node, never as HTML, so nothing
 * in the file is interpreted. Markdown is shown as written, not rendered.
 */
import { useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import { useTranslation } from "react-i18next";

import { useAbortableEffect } from "@/hooks/useLatestRequest";
import { decodeText, prettyJson } from "@/lib/filePreview";

import PreviewLoading from "./PreviewLoading";
import PreviewUnavailable from "./PreviewUnavailable";

interface Props {
  blob: Blob;
  mimeType: string;
}

interface Shown {
  text: string;
  truncated: boolean;
}

export default function TextPreview({ blob, mimeType }: Props) {
  const { t } = useTranslation("common");
  const [shown, setShown] = useState<Shown | "failed" | null>(null);

  useAbortableEffect(
    async ({ isCurrent }) => {
      try {
        const { text, truncated } = decodeText(await blob.arrayBuffer());
        if (!isCurrent()) return;
        // A cut-off JSON file no longer parses; show what there is as written.
        const pretty = mimeType === "application/json" && !truncated;
        setShown({ text: pretty ? prettyJson(text) : text, truncated });
      } catch {
        if (isCurrent()) setShown("failed");
      }
    },
    [blob, mimeType],
  );

  if (shown === "failed") return <PreviewUnavailable />;
  if (!shown) return <PreviewLoading />;
  return (
    <Box sx={{ height: "100%", overflow: "auto" }}>
      {shown.truncated && (
        <Alert severity="info" sx={{ m: 2, mb: 0 }}>
          {t("filePreview.textTruncated")}
        </Alert>
      )}
      <Box
        component="pre"
        dir="auto"
        data-testid="file-preview-text"
        sx={{
          m: 0,
          p: 2,
          fontFamily: "monospace",
          fontSize: "0.8125rem",
          lineHeight: 1.5,
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
        }}
      >
        {shown.text}
      </Box>
    </Box>
  );
}
