/**
 * A spreadsheet (CSV, XLSX, XLS, ODS) as a read-only grid: one tab per sheet,
 * the sheet's own column letters and row numbers, cells as plain text.
 *
 * Loaded lazily by the preview dialog, so SheetJS stays out of the card page.
 * The cells are plain `<td>`s rather than MUI table cells: a full preview is
 * up to 100,000 of them.
 */
import { useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";

import { useAbortableEffect } from "@/hooks/useLatestRequest";

import PreviewLoading from "./PreviewLoading";
import PreviewUnavailable from "./PreviewUnavailable";
import {
  MAX_SHEET_COLUMNS,
  MAX_SHEET_ROWS,
  columnLetter,
  readSheets,
  type PreviewSheet,
} from "./sheetData";

interface Props {
  blob: Blob;
  mimeType: string;
}

function SheetTable({ sheet }: { sheet: PreviewSheet }) {
  const columns = Array.from({ length: sheet.columnCount }, (_, i) => columnLetter(i));
  return (
    <Box
      component="table"
      dir="ltr"
      data-testid="file-preview-sheet"
      sx={{
        borderCollapse: "separate",
        borderSpacing: 0,
        fontSize: "0.8125rem",
        "& th, & td": {
          borderBottom: 1,
          borderRight: 1,
          borderColor: "divider",
          px: 1,
          py: 0.5,
          whiteSpace: "nowrap",
          maxWidth: 320,
          overflow: "hidden",
          textOverflow: "ellipsis",
          textAlign: "left",
        },
        "& th": {
          position: "sticky",
          bgcolor: "background.default",
          color: "text.secondary",
          fontWeight: 500,
          textAlign: "center",
        },
        "& thead th": { top: 0, zIndex: 2 },
        "& tbody th": { left: 0, zIndex: 1 },
        "& thead th:first-of-type": { left: 0, zIndex: 3 },
      }}
    >
      <thead>
        <tr>
          <th />
          {columns.map((letter) => (
            <th key={letter} scope="col">
              {letter}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {sheet.rows.map((row, r) => (
          <tr key={r}>
            <th scope="row">{r + 1}</th>
            {columns.map((letter, c) => (
              <td key={letter} title={row[c] || undefined}>
                {row[c]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </Box>
  );
}

export default function SheetPreview({ blob, mimeType }: Props) {
  const { t, i18n } = useTranslation("common");
  const [sheets, setSheets] = useState<PreviewSheet[] | "failed" | null>(null);
  const [active, setActive] = useState(0);

  useAbortableEffect(
    async ({ isCurrent }) => {
      try {
        const read = readSheets(await blob.arrayBuffer(), mimeType);
        if (!isCurrent()) return;
        setSheets(read);
        setActive(0);
      } catch {
        if (isCurrent()) setSheets("failed");
      }
    },
    [blob, mimeType],
  );

  if (sheets === "failed") return <PreviewUnavailable />;
  if (!sheets) return <PreviewLoading />;

  const sheet = sheets[active] ?? sheets[0];
  if (!sheet) return <PreviewUnavailable />;
  const isEmpty = sheet.rows.length === 0 || sheet.columnCount === 0;

  return (
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column" }}>
      {sheets.length > 1 && (
        <Tabs
          value={active}
          onChange={(_, value: number) => setActive(value)}
          variant="scrollable"
          scrollButtons="auto"
          aria-label={t("filePreview.sheets")}
          sx={{ borderBottom: 1, borderColor: "divider", flexShrink: 0 }}
        >
          {sheets.map((s, i) => (
            <Tab key={`${i}:${s.name}`} value={i} label={s.name} sx={{ textTransform: "none" }} />
          ))}
        </Tabs>
      )}
      {(sheet.moreRows || sheet.moreColumns) && (
        <Alert severity="info" sx={{ m: 2, mb: 0, flexShrink: 0 }}>
          {sheet.moreRows && t("filePreview.rowsTruncated", { rows: MAX_SHEET_ROWS.toLocaleString(i18n.language) })}
          {sheet.moreRows && sheet.moreColumns && " "}
          {sheet.moreColumns && t("filePreview.columnsTruncated", { columns: MAX_SHEET_COLUMNS.toLocaleString(i18n.language) })}
        </Alert>
      )}
      {isEmpty ? (
        <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
          {t("filePreview.emptySheet")}
        </Typography>
      ) : (
        <Box sx={{ flex: 1, minHeight: 0, overflow: "auto" }}>
          <SheetTable sheet={sheet} />
        </Box>
      )}
    </Box>
  );
}
