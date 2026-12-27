import { useState, useEffect, useRef, useMemo } from "react";
import type { RefObject } from "react";
import { useParams, useNavigate, Navigate } from "react-router";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import IconButton from "@mui/material/IconButton";
import Button from "@mui/material/Button";
import Tooltip from "@mui/material/Tooltip";
import CircularProgress from "@mui/material/CircularProgress";
import Snackbar from "@mui/material/Snackbar";
import MaterialSymbol from "@/components/MaterialSymbol";
import CardDetailSidePanel from "@/components/CardDetailSidePanel";
import { api } from "@/api/client";
import { fetchCardsByIds } from "@/api/cardsByIds";
import { useAuthContext } from "@/hooks/AuthContext";
import { useAbortableEffect } from "@/hooks/useLatestRequest";
import { useMetamodel } from "@/hooks/useMetamodel";
import { usePageSubject } from "@/hooks/usePageTitle";
import { useFieldLabel, useOptionLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import { cardLogoUrl } from "@/components/CardLogoAvatar";
import {
  applyCardLogosToXml,
  extractCardIds,
  logoKey,
  logoLookupFor,
  readCardBoxesFromXml,
} from "./drawio-shapes";
import { composeCardLogoImage } from "./cardLogoImage";
import { DEFAULT_LAYER_COLOR } from "@/theme/tokens";
import DiagramViewLegend from "./DiagramViewLegend";
import DiagramVersionsDialog from "./DiagramVersionsDialog";
import { buildLegend, normaliseViewSource, type ViewResolvers } from "./viewSource";
import type { Card } from "@/types";
import { isFromDrawioFrame } from "./drawioMessages";
import { buildViewerSrc, EMPTY_DIAGRAM } from "./viewerSrc";

interface DiagramData {
  id: string;
  name: string;
  type: string;
  /** `view` is the editor's saved "colour by" choice — untrusted JSON. */
  data: { xml?: string; thumbnail?: string; view?: unknown };
}

/**
 * Click handling lives in /drawio/js/PreConfig.js, which runs INSIDE the
 * iframe BEFORE App.main constructs the graph. That's the only timing where
 * we can wrap each Graph instance's click method (chromeless mode replaces
 * it on the instance, shadowing any prototype patch applied later from the
 * parent). PreConfig.js posts {event: "cardClicked", cardId} back; this
 * function just installs the listener. That code belongs to the frame, so a
 * message from any other window is not a click on this diagram.
 */
function listenForCardClicks(
  iframeRef: RefObject<HTMLIFrameElement | null>,
  onCardClick: (cardId: string) => void,
) {
  const handler = (e: MessageEvent) => {
    if (!isFromDrawioFrame(e, iframeRef.current)) return;
    if (typeof e.data !== "string") return;
    try {
      const msg = JSON.parse(e.data);
      if (msg?.event === "cardClicked" && typeof msg.cardId === "string") {
        onCardClick(msg.cardId);
      }
    } catch {
      /* not our message */
    }
  };
  window.addEventListener("message", handler);
  return () => window.removeEventListener("message", handler);
}

type TypeLook = { icon?: string; color?: string };

/**
 * The cards on a stored diagram, looked up in batches through
 * `fetchCardsByIds`: a single URL for a big canvas blew past the edge proxy's
 * 8 KB request line and the viewer reported the 414 as "Diagram not found"
 * (#1093). One lookup feeds both the logos and the colour legend.
 */
async function cardsOnDiagram(d: DiagramData, signal?: AbortSignal): Promise<Card[]> {
  const xml = d.data?.xml || "";
  const ids = xml ? extractCardIds(xml) : [];
  if (ids.length === 0) return [];
  return fetchCardsByIds(ids, { signal });
}

/**
 * Return the diagram with each card's logo painted into its XML, or the
 * diagram exactly as stored when there is nothing to paint. Any failure in
 * here is the caller's to swallow — a logo is never worth a blank viewer.
 */
async function withCardLogos(
  d: DiagramData,
  cards: Card[],
  types: Map<string, TypeLook>,
): Promise<DiagramData> {
  const xml = d.data?.xml || "";
  if (!xml) return d;
  const byCard = new Map(cards.filter((c) => c.logo_updated_at).map((c) => [c.id, c]));
  if (byCard.size === 0) return d;
  // The composite is card-shaped, so it has to be built at each cell's
  // real size — read the geometry out of the stored document first, or a
  // card the editor left at 190x40 gets a 210x60 picture and wears its
  // type glyph off the edge.
  const boxes = new Map<string, { cardId: string; w: number; h: number }>();
  for (const b of readCardBoxesFromXml(xml)) {
    if (byCard.has(b.cardId)) boxes.set(logoKey(b.cardId, b.w, b.h), b);
  }
  const composed = await Promise.all(
    Array.from(boxes.entries()).map(async ([key, b]) => {
      const c = byCard.get(b.cardId) as Card;
      const tp = types.get(c.type);
      const image = await composeCardLogoImage(
        cardLogoUrl(c.id, c.logo_updated_at as string),
        tp?.icon,
        tp?.color ?? DEFAULT_LAYER_COLOR,
        b.w,
        b.h,
      );
      return image ? ([key, image] as const) : null;
    }),
  );
  const map = new Map(composed.filter((e): e is readonly [string, string] => e !== null));
  return { ...d, data: { ...d.data, xml: applyCardLogosToXml(xml, logoLookupFor(map)) } };
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export default function DiagramViewer() {
  const { t } = useTranslation(["diagrams", "common"]);
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthContext();

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [diagram, setDiagram] = useState<DiagramData | null>(null);
  usePageSubject(diagram?.name);
  const [loading, setLoading] = useState(true);
  const [snackMsg, setSnackMsg] = useState("");
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [versionsOpen, setVersionsOpen] = useState(false);
  // Bumped after a version restore: the diagram is read and drawn again.
  const [reloadKey, setReloadKey] = useState(0);

  // Read through a ref: the load effect must not re-run (and re-render the
  // whole iframe) just because the metamodel singleton resolved.
  const { types } = useMetamodel();
  const typeLabel = useTypeLabel();
  const fieldLabel = useFieldLabel();
  const optionLabel = useOptionLabel();
  const viewResolvers = useMemo<ViewResolvers>(
    () => ({ typeLabel, fieldLabel, optionLabel, t }),
    [typeLabel, fieldLabel, optionLabel, t],
  );
  const typesRef = useRef(new Map<string, TypeLook>());
  typesRef.current = useMemo(
    () => new Map(types.map((tp) => [tp.key, { icon: tp.icon, color: tp.color }])),
    [types],
  );

  const canEdit = useMemo(() => {
    const perms = user?.permissions;
    if (!perms) return false;
    return !!perms["*"] || !!perms["diagrams.manage"];
  }, [user?.permissions]);

  /* ---------- Listen for card clicks from the lightbox ---------- */
  // Stryker disable next-line ArrayDeclaration: a constant dependency list runs the effect once, exactly like []
  useEffect(() => listenForCardClicks(iframeRef, setSelectedCardId), []);

  /* ---------- Load diagram, then draw each card's logo into its XML ----------
     The viewer hands DrawIO its XML in the URL fragment and never builds a
     graph on this side, so there is no live model to patch the way the editor
     does — the logos have to be in the document before it is handed over.
     Done here rather than left to the editor because a diagram that showed
     its logos only after someone opened it for editing would look broken to
     everyone who merely reads it.

     Two phases on purpose. The diagram itself is what the reader came for;
     the logo lookup is decoration, so its failure falls back to the diagram
     as stored. One try around both used to leave `diagram` null when the
     lookup failed, which rendered as "Diagram not found" (#1093). */
  useAbortableEffect(
    async ({ signal, isCurrent }) => {
      if (!id) return;
      let stored: DiagramData;
      try {
        stored = await api.get<DiagramData>(`/diagrams/${id}`, { signal });
      } catch {
        if (!isCurrent()) return;
        setSnackMsg(t("editor.errors.loadFailed"));
        setLoading(false);
        return;
      }
      if (!isCurrent()) return;
      let next = stored;
      let onCanvas: Card[] = [];
      try {
        onCanvas = await cardsOnDiagram(stored, signal);
        next = await withCardLogos(stored, onCanvas, typesRef.current);
      } catch {
        // Quiet by design: the diagram renders exactly as stored, without
        // its logos, rather than not at all.
      }
      if (!isCurrent()) return;
      setCards(onCanvas);
      setDiagram(next);
      setLoading(false);
    },
    [id, reloadKey],
  );

  /* ---------- Colour legend ----------
     The editor saves its "colour by" choice with the diagram and the colours
     it painted into the XML, so the viewer already shows them — the reader
     needs the key too. Built from the same pure helper as the editor's. */
  const legend = useMemo(
    () => buildLegend(normaliseViewSource(diagram?.data?.view), types, cards, viewResolvers),
    [diagram?.data?.view, types, cards, viewResolvers],
  );

  /* ---------- Render ---------- */
  if (!id) return <Navigate to="/diagrams" replace />;

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }
  if (!diagram) {
    return <Typography color="error">{t("viewer.notFound")}</Typography>;
  }

  const xml = diagram.data?.xml || EMPTY_DIAGRAM;
  const iframeSrc = buildViewerSrc(xml);

  return (
    <Box
      sx={{
        // See DiagramEditor.tsx for the rationale — same iPad Safari fix.
        height: "calc(100vh - 64px)",
        "@supports (height: 100dvh)": {
          height: "calc(100dvh - 64px)",
        },
        m: -3,
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* App toolbar */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          px: 1,
          py: 0.5,
          borderBottom: "1px solid",
          borderColor: "divider",
          minHeight: 48,
        }}
      >
        <IconButton size="small" onClick={() => navigate("/diagrams")}>
          <MaterialSymbol icon="arrow_back" size={20} />
        </IconButton>
        <Typography variant="subtitle1" fontWeight={600} noWrap sx={{ flex: 1 }}>
          {diagram.name}
        </Typography>

        {canEdit && (
          <Tooltip title={t("versions.openTooltip")}>
            <Button
              size="small"
              variant="outlined"
              color="inherit"
              startIcon={<MaterialSymbol icon="history" size={18} />}
              onClick={() => setVersionsOpen(true)}
              sx={{ textTransform: "none", minWidth: 0, px: 1.5, py: 0.25, fontSize: "0.8rem" }}
            >
              {t("versions.open")}
            </Button>
          </Tooltip>
        )}
        {canEdit && (
          <Tooltip title={t("viewer.toolbar.editTooltip")}>
            <Button
              size="small"
              variant="contained"
              startIcon={<MaterialSymbol icon="edit" size={18} />}
              onClick={() => navigate(`/diagrams/${id}/edit`)}
              sx={{ textTransform: "none", minWidth: 0, px: 1.5, py: 0.25, fontSize: "0.8rem" }}
            >
              {t("viewer.toolbar.edit")}
            </Button>
          </Tooltip>
        )}
      </Box>

      {/* DrawIO native lightbox iframe */}
      <Box sx={{ flex: 1, display: "flex", overflow: "hidden" }}>
        <Box sx={{ flex: 1, position: "relative" }}>
          <iframe
            ref={iframeRef}
            src={iframeSrc}
            style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", border: "none" }}
            title={t("viewer.title")}
          />
          <DiagramViewLegend sections={legend.sections} appliedCount={legend.coloured} />
        </Box>
      </Box>

      {canEdit && (
        <DiagramVersionsDialog
          open={versionsOpen}
          diagramId={id}
          onClose={() => setVersionsOpen(false)}
          onRestored={(_result, version) => {
            setVersionsOpen(false);
            setSnackMsg(t("versions.restored", { version }));
            setReloadKey((k) => k + 1);
          }}
        />
      )}

      <CardDetailSidePanel
        cardId={selectedCardId}
        open={!!selectedCardId}
        onClose={() => setSelectedCardId(null)}
      />

      <Snackbar
        open={!!snackMsg}
        autoHideDuration={3000}
        onClose={() => setSnackMsg("")}
        message={snackMsg}
      />
    </Box>
  );
}
