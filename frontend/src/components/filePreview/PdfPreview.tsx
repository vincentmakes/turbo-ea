/**
 * A PDF as a scrolling column of pages, drawn by pdf.js (see `./pdfjs`).
 *
 * Loaded lazily by the preview dialog, so pdf.js is only fetched when a PDF is
 * first opened. A page is drawn while it is near the visible area and its
 * canvas is dropped again once it scrolls away: a 300-page document would
 * otherwise hold gigabytes of canvas.
 */
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";

import MaterialSymbol from "@/components/MaterialSymbol";
import { useAbortableEffect } from "@/hooks/useLatestRequest";

import PreviewLoading from "./PreviewLoading";
import PreviewUnavailable from "./PreviewUnavailable";
import { openPdf, type PdfDocument, type PdfRender } from "./pdfjs";
import {
  MAX_PDF_SCALE,
  MIN_PDF_SCALE,
  PAGE_GUTTER,
  PDF_ZOOM_STEP,
  clampScale,
  fitWidthScale,
  openingScale,
} from "./pdfZoom";

interface PageSize {
  width: number;
  height: number;
}

interface PageProps {
  doc: PdfDocument;
  pageNumber: number;
  scale: number;
  /** The first page's size, used until this page's own size is known. */
  estimate: PageSize;
  /** The box the pages scroll in. */
  scrollRef: RefObject<HTMLDivElement | null>;
}

/** How far outside the scroll box a page starts being drawn: about a screen. */
const DRAW_AHEAD = "800px 0px";

function PdfPageView({ doc, pageNumber, scale, estimate, scrollRef }: PageProps) {
  const { t } = useTranslation("common");
  const holderRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Without IntersectionObserver every page is simply drawn.
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  const [size, setSize] = useState<PageSize>(estimate);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const holder = holderRef.current;
    if (!holder || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => setNear(entries[entries.length - 1].isIntersecting),
      // Start a page a screen early, so scrolling rarely shows a blank one. The
      // root must be the scroll box: against the viewport, that box clips a page
      // before the margin applies and every page would arrive blank.
      { root: scrollRef.current, rootMargin: DRAW_AHEAD },
    );
    observer.observe(holder);
    return () => observer.disconnect();
  }, [scrollRef]);

  useEffect(() => {
    if (!near) return;
    let cancelled = false;
    let render: PdfRender | null = null;
    doc
      .page(pageNumber)
      .then((page) => {
        if (cancelled) return;
        setSize({ width: page.width, height: page.height });
        const canvas = canvasRef.current;
        if (!canvas) return;
        render = page.render(canvas, scale);
        return render.promise;
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      render?.cancel();
    };
  }, [doc, pageNumber, scale, near]);

  const width = Math.floor(size.width * scale);
  const height = Math.floor(size.height * scale);
  return (
    <Box
      ref={holderRef}
      data-testid="file-preview-pdf-page"
      sx={{ width, height, flexShrink: 0, bgcolor: "background.paper", boxShadow: 1 }}
    >
      {failed ? (
        <Typography variant="caption" color="text.secondary" sx={{ p: 1, display: "block" }}>
          {t("filePreview.pageFailed", { page: pageNumber })}
        </Typography>
      ) : (
        near && (
          // Keyed on the scale: pdf.js refuses a second render into a canvas
          // whose cancelled one has not let go of it yet.
          <canvas
            key={scale}
            ref={canvasRef}
            role="img"
            aria-label={t("filePreview.pageLabel", { page: pageNumber })}
            style={{ display: "block", width, height }}
          />
        )
      )}
    </Box>
  );
}

interface Props {
  blob: Blob;
}

interface Opened {
  doc: PdfDocument;
  firstPage: PageSize;
}

export default function PdfPreview({ blob }: Props) {
  const { t } = useTranslation("common");
  const scrollRef = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState<Opened | "failed" | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  /** `null` is the opening size, "fit" the container's width, a number the reader's own zoom. */
  const [zoom, setZoom] = useState<number | "fit" | null>(null);

  useAbortableEffect(
    async ({ isCurrent }) => {
      let doc: PdfDocument | null = null;
      try {
        doc = await openPdf(await blob.arrayBuffer());
        const first = await doc.page(1);
        if (!isCurrent()) {
          doc.close();
          return;
        }
        setOpened({ doc, firstPage: { width: first.width, height: first.height } });
      } catch {
        doc?.close();
        if (isCurrent()) setOpened("failed");
      }
    },
    [blob],
  );

  // Free the worker when the document is replaced or the preview closes.
  useEffect(() => {
    if (!opened || opened === "failed") return;
    const { doc } = opened;
    return () => doc.close();
  }, [opened]);

  const ready = opened !== null && opened !== "failed";
  useEffect(() => {
    const el = scrollRef.current;
    if (!ready || !el) return;
    setContainerWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setContainerWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ready]);

  const pageWidth = ready ? opened.firstPage.width : 0;
  const fit = fitWidthScale(containerWidth, pageWidth);
  const scale = zoom === "fit" ? fit : (zoom ?? openingScale(containerWidth, pageWidth));

  // A new scale resizes every page: keep the reader where they were.
  const drawnScale = useRef(scale);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const previous = drawnScale.current;
    drawnScale.current = scale;
    if (!el || previous === scale) return;
    el.scrollTop = (el.scrollTop * scale) / previous;
    el.scrollLeft = (el.scrollLeft * scale) / previous;
  }, [scale]);

  if (opened === "failed") return <PreviewUnavailable />;
  if (!opened) return <PreviewLoading />;

  const { doc, firstPage } = opened;
  const pages = Array.from({ length: doc.pageCount }, (_, i) => i + 1);

  return (
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          px: 2,
          py: 0.5,
          borderBottom: 1,
          borderColor: "divider",
          flexShrink: 0,
        }}
      >
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
          {t("filePreview.pageCount", { count: doc.pageCount })}
        </Typography>
        <Tooltip title={t("filePreview.zoomOut")}>
          <span>
            <IconButton
              size="small"
              aria-label={t("filePreview.zoomOut")}
              disabled={scale <= MIN_PDF_SCALE}
              onClick={() => setZoom(clampScale(scale / PDF_ZOOM_STEP))}
            >
              <MaterialSymbol icon="zoom_out" size={18} />
            </IconButton>
          </span>
        </Tooltip>
        <Typography
          variant="body2"
          data-testid="file-preview-pdf-zoom"
          sx={{ minWidth: 48, textAlign: "center" }}
        >
          {t("filePreview.zoomPercent", { percent: Math.round(scale * 100) })}
        </Typography>
        <Tooltip title={t("filePreview.zoomIn")}>
          <span>
            <IconButton
              size="small"
              aria-label={t("filePreview.zoomIn")}
              disabled={scale >= MAX_PDF_SCALE}
              onClick={() => setZoom(clampScale(scale * PDF_ZOOM_STEP))}
            >
              <MaterialSymbol icon="zoom_in" size={18} />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={t("filePreview.fitWidth")}>
          <span>
            <IconButton
              size="small"
              aria-label={t("filePreview.fitWidth")}
              disabled={scale === fit}
              onClick={() => setZoom("fit")}
            >
              <MaterialSymbol icon="fit_width" size={18} />
            </IconButton>
          </span>
        </Tooltip>
      </Box>
      <Box
        ref={scrollRef}
        sx={{
          flex: 1,
          minHeight: 0,
          overflow: "auto",
          // The scale follows this box's width. Without a reserved gutter, a
          // page that just fits makes the scrollbar come and go, each time
          // changing the width and so the scale, on every frame.
          scrollbarGutter: "stable",
          bgcolor: "action.hover",
          display: "flex",
          flexDirection: "column",
          // `safe`: a page wider than the room stays scrollable to its left edge.
          alignItems: "safe center",
          gap: `${PAGE_GUTTER}px`,
          p: `${PAGE_GUTTER}px`,
        }}
      >
        {pages.map((pageNumber) => (
          <PdfPageView
            key={pageNumber}
            doc={doc}
            pageNumber={pageNumber}
            scale={scale}
            estimate={firstPage}
            scrollRef={scrollRef}
          />
        ))}
      </Box>
    </Box>
  );
}
