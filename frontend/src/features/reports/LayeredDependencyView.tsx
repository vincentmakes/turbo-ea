import {
  useMemo,
  useCallback,
  useState,
  useRef,
  useEffect,
  memo,
  createContext,
  useContext,
} from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import Chip from "@mui/material/Chip";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Popover from "@mui/material/Popover";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import { alpha, useTheme } from "@mui/material/styles";
import { toBlob, toSvg } from "html-to-image";
import { saveAs } from "file-saver";
import { useNavigate } from "react-router";
import { api } from "@/api/client";
import { readableTypeColor, tint as washColor } from "@/lib/color";
import {
  aliasLine,
  buildFieldCatalog,
  EMPTY_VALUE,
  formatFieldValue,
  type DisplayLine,
  type FieldMeta,
} from "@/lib/cardDisplayFields";
import MaterialSymbol from "@/components/MaterialSymbol";
import MenuSectionHeader from "@/components/MenuSectionHeader";
import { cardLogoUrl } from "@/components/CardLogoAvatar";
import { getCurrentPhase } from "@/components/LifecycleBadge";
import LdvShowOnCard from "./LdvShowOnCard";
import LdvScopeFilter from "./LdvScopeFilter";
import LdvAggregateSelect from "./LdvAggregateSelect";
import LdvCluster from "./LdvCluster";
import LdvGroup from "./LdvGroup";
import LdvLineStyleSelect from "./LdvLineStyleSelect";
import LdvNotationSelect from "./LdvNotationSelect";
import LdvArchimateMarkers from "./LdvArchimateMarkers";
import {
  decorateArchimateEdges,
  flowDirectionOptionLabel,
  ldvEdgeTitle,
} from "./ldvArchimateEdges";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  ControlButton,
  Handle,
  Position,
  getNodesBounds,
  getViewportForBounds,
  type NodeProps,
  type EdgeProps,
  type Edge,
  type Node,
  getSmoothStepPath,
  BaseEdge,
  EdgeLabelRenderer,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
  useStore,
  useUpdateNodeInternals,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useTypeLabel, useFieldLabel } from "@/hooks/useResolveLabel";
import { useCardSubtypeLabel } from "@/hooks/useCardSubtypeLabel";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useLdvSettings, toCardLabels } from "./ldvDisplaySettings";
import type { CardType, DiagramNotation } from "@/types";
import { useCardTypeCategories } from "@/hooks/useCardTypeCategories";
import { buildLdvDiagramXml } from "@/features/diagrams/drawio-shapes";
import { collectDiagramInputs, withArchimateInputs } from "./ldvDiagramExport";
import { cardArchimateElement } from "@/features/diagrams/notation";
import LdvExportAggregatedDialog from "./LdvExportAggregatedDialog";
import { withRelationStates } from "./ldvLayoutShared";
import { useDateFormat } from "@/hooks/useDateFormat";
import { relationPhaseNote, todayLifecycleMs } from "@/lib/relationLifecycle";
import {
  buildLdvFlow,
  relationValueSuffix,
  filterEndOfLifeNodes,
  filterHiddenTypes,
  filterHiddenRelationTypes,
  buildLdvAggregateFlow,
  orientEdgesToRelationTypes,
  stripEdgeLabels,
  ldvLayers,
  LDV_NODE_W,
  LDV_NODE_H,
  type GNode,
  type GEdge,
  type LdvNodeData,
  type LdvEdgeData,
} from "./layeredDependencyLayout";
import { LDV_HANDLE_SPECS } from "./ldvHandles";
import { ldvEdgeStroke } from "./ldvLineStyle";
import { absolutePosition } from "./ldvEdgeRouting";
import { buildRoundedOrthPath } from "./ldvChannels";
import { ldvFocusRing } from "./ldvFocusRing";
import { computeObstacles, type ObstacleBounds } from "./ldvObstacles";
import { wrapEdgeLabel } from "./ldvEdgeLabel";
import LdvEdgeLabelText from "./LdvEdgeLabelText";
import { detachForDrag, dragIds, fitParentForDrag, reattachAfterDrag } from "./ldvLaneSizing";
import {
  clusterMembersOf,
  hoveredNeighborsOf,
  hoverDimStyle,
  pulseSpotlightStyle,
} from "./ldvHighlight";
import { computeHierarchyMarkers } from "./ldvHierarchyMarkers";
import { exportImageSize, isAppleMobileDevice } from "./ldvExportSizing";
import {
  effectiveCenterY,
  effectiveOffset,
  extendPathToOutline,
  liveWaypointPolyline,
  markerPlacement,
  longestSegmentMidpoint,
  outlinePoint,
} from "./ldvEdgeGeometry";
import LinkChangeIcon from "./LinkChangeIcon";
import { isPresentAtDate } from "./timelineRange";
import type { TimelineChange } from "./timelineRange";
import { STATUS_COLORS, TIMELINE_COLORS } from "@/theme/tokens";
import {
  cardClickAction,
  changeAccent,
  changeBadge,
  countByType,
  countByRelationType,
  relationFallbackLabels,
  edgeColors,
  edgeIsActive,
  edgeLabelHeight,
  edgeLabelWidth,
  edgeStrokeWidth,
  exportFileName,
  handleOffset,
  handleStyle,
  hidesCardsOnView,
  ldvCardLook,
  LOGO_INSET,
  LOGO_SIZE,
  movedBeyondClick,
  cardLooks,
  flippedCardLooks,
  isStencilCard,
  cardLineBudget,
  nameLineClamp,
  nextBackground,
  paintOrder,
  phaseDotColor,
  placeEdgeLabel,
  safeTypeColor,
  touchesHovered,
  type InteractionMode,
} from "./ldvViewModel";
import ArchimateNodeShape from "./ArchimateNodeShape";

/* Obstacle boxes (cards + group-label strips) that edge labels must avoid.
   Computed once per render in the parent (`computeObstacles`, ldvObstacles.ts)
   and shared with every edge through context. Previously each edge recomputed
   this from the full node list with a `.find()` inside the loop — O(E·N²) on
   every drag frame. */
const LdvObstaclesContext = createContext<ObstacleBounds[]>([]);

/* ------------------------------------------------------------------ */
/*  Custom Layered Dependency View Node                                */
/* ------------------------------------------------------------------ */

const LP_CIRCUMFERENCE = 2 * Math.PI * 15; // ~94.25

// The logo tile's size and inset, and the band the text hangs below
// (`TEXT_TOP_WITH_LOGO`), live in ldvViewModel.ts beside `ldvCardLook`.

/** The used-handle set of a card that draws no handle dots (a stencil): every
 *  handle styled as unused, so no dot sits on the outline under a marker. */
const NO_HANDLE_DOTS: ReadonlySet<string> = new Set();

const HANDLE_POSITIONS = {
  top: Position.Top,
  bottom: Position.Bottom,
  left: Position.Left,
  right: Position.Right,
} as const;

// Shared with every other card-type color consumer — see lib/color.ts for the
// luminance-gating rationale. Re-exported for existing importers.
export { readableTypeColor };

// Exported for `LdvNode.test.tsx` only. The card's chrome — the corner icons,
// the badges, the focus ring — is otherwise reachable only by mounting the
// whole view, which React Flow cannot do under jsdom (it needs
// `SVGPathElement.getTotalLength`, `CSS.escape` and `ResizeObserver`, none of
// which jsdom has, and every rect is 0x0 regardless). Rendering the node on its
// own costs nothing and is what caught the icons sitting outside the card.
export const LdvNode = memo(({ data }: NodeProps<Node<LdvNodeData>>) => {
  const typeLabel = useTypeLabel();
  const { t } = useTranslation("reports");
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  // Fall back to a neutral grey if the type colour isn't a #rrggbb hex, so the
  // tint maths below can't produce rgb(NaN,…).
  const color = safeTypeColor(data.typeColor);
  // Lightened version for borders and caption text — keeps darker
  // card-type colors (BusinessCapability navy, DataObject purple, etc.)
  // readable against the dark-theme paper.
  const accent = readableTypeColor(color, isDark);

  // The whole name. It used to be cut at 26 characters here, in JavaScript,
  // before CSS ever saw it \u2014 which is why a long name stayed truncated however
  // much room the card was given. The name now wraps and the clamp below bounds
  // it, so the cut is the renderer's to make, not this line's.
  const name = data.name;

  // A logo that fails to load falls the card back to the plain type icon it
  // rendered before logos existed \u2014 never a broken-image glyph. Keyed on the
  // URL so a replaced logo is retried rather than suppressed by a past failure.
  const [logoFailed, setLogoFailed] = useState<string | null>(null);
  const logoSrc = (data.logoUrl as string | undefined) ?? null;
  const logoUrl = logoSrc && logoFailed !== logoSrc ? logoSrc : null;
  const handleLogoError = useCallback(() => setLogoFailed(logoSrc), [logoSrc]);

  // Display extensions injected by the parent (see rfNodes memo)
  const lifecyclePhase = (data.lifecyclePhase as string | null | undefined) ?? null;
  const extraLines = (data.extraLines as DisplayLine[] | undefined) ?? [];
  const showType = data.showType !== false;
  const lineBudget = cardLineBudget(showType, extraLines.length);
  const detailText = (data.detailText as string | undefined) ?? data.name;
  const dotColor = phaseDotColor(lifecyclePhase);
  // Minimalistic hierarchy affordances: a hidden parent (above) / hidden
  // children (below) the card can surface via the Reveal toolbar tools.
  const hiddenParent = data.hiddenParent === true;
  const hiddenChildren = data.hiddenChildren === true;
  // Time-travel: how this card's presence changes between today and the date
  // being viewed.
  const changeState = data.changeState as TimelineChange | undefined;
  // A card that IS part of the landscape at the viewed date is drawn as an
  // ordinary card — time travel shows the state as it will be, and what arrives
  // or leaves is the timeline's job to say, not the diagram's. Only a card drawn
  // despite not being there is decorated: ghosted and badged.
  const present = isPresentAtDate(changeState);
  const changeColor = changeAccent(changeState);
  // Stays put while a neighbour comes or goes at the mark being stood on. Only
  // ever set on a card that is not itself changing there, so these never share a
  // corner with a state badge.
  const gainedLink = data.gainedLink === true;
  const lostLink = data.lostLink === true;
  // The NEW badge owns the top-edge slot when both would render (TurboLens
  // proposed cards never carry changeState today, but precedence is explicit).
  const badge = changeBadge(changeState, present, data.proposed === true);

  // Everything that differs between the house card and an ArchiMate stencil:
  // border, tint, text colours, where the dot and the text go, whether the
  // logo and type icon show (ldvViewModel.ts, where it is pinned per notation).
  // The tint — in dark mode it used to BE the background, a 12% wash with
  // nothing behind it, so the canvas grid and every edge crossing under a card
  // showed straight through — is layered over an opaque `background.paper`,
  // which is what light mode already did by mixing toward white.
  const look = ldvCardLook({
    archimateElement: (data.archimateElement as LdvNodeData["archimateElement"]) ?? null,
    color,
    accent,
    isDark,
    changeColor,
    present,
    proposed: data.proposed === true,
    hasLogo: logoUrl !== null,
    hasDot: dotColor !== null,
  });
  // A stencil card draws neither the logo nor the type icon, whatever the
  // node data says.
  const shownLogoUrl = look.showLogo ? logoUrl : null;

  const usedSet = useMemo(() => new Set(data.usedHandles ?? []), [data.usedHandles]);

  /* ---- Click + long-press via pointer events ---- */
  /* React Flow v12 swallows click events on custom nodes, but pointer
     events still fire reliably — the same layer long-press already uses. */
  const showTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fireTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pressing, setPressing] = useState(false);
  const downPos = useRef<{ x: number; y: number; shift: boolean } | null>(null);
  // Per-node long-press flag (was a module global, which let one card's
  // long-press suppress another card's click under multi-touch).
  const longPressFiredRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (showTimerRef.current) {
      clearTimeout(showTimerRef.current);
      showTimerRef.current = null;
    }
    if (fireTimerRef.current) {
      clearTimeout(fireTimerRef.current);
      fireTimerRef.current = null;
    }
    setPressing(false);
  }, []);

  const { onClick, onLongPress, nodeId } = data;
  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      downPos.current = { x: e.clientX, y: e.clientY, shift: e.shiftKey };
      if (!onLongPress || !nodeId) return;
      longPressFiredRef.current = false;
      showTimerRef.current = setTimeout(() => setPressing(true), 150);
      fireTimerRef.current = setTimeout(() => {
        longPressFiredRef.current = true;
        setPressing(false);
        onLongPress(nodeId);
      }, 1000);
    },
    [onLongPress, nodeId],
  );

  // Cancel the long-press (and the click) as soon as the pointer is dragged:
  // moving a card must not also trigger its long-press "centre on this card".
  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      const d = downPos.current;
      if (!d) return;
      if (movedBeyondClick(d, { x: e.clientX, y: e.clientY })) {
        clearTimer();
        downPos.current = null;
      }
    },
    [clearTimer],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      clearTimer();
      if (longPressFiredRef.current) {
        longPressFiredRef.current = false;
        downPos.current = null;
        return;
      }
      const d = downPos.current;
      downPos.current = null;
      if (!d) return;
      if (movedBeyondClick(d, { x: e.clientX, y: e.clientY })) return;
      // Stop propagation so React Flow doesn't also fire its own click handler
      e.stopPropagation();
      if (onClick && nodeId) onClick(nodeId, d.shift);
    },
    [onClick, nodeId, clearTimer],
  );

  return (
    <Box
      title={detailText}
      role="button"
      tabIndex={0}
      aria-label={detailText}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        // Keyboard equivalent of a tap: Enter/Space activates the card.
        if ((e.key === "Enter" || e.key === " ") && onClick && nodeId) {
          e.preventDefault();
          onClick(nodeId, e.shiftKey);
        }
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={clearTimer}
      onPointerLeave={clearTimer}
      sx={{
        width: LDV_NODE_W,
        height: LDV_NODE_H,
        borderRadius: "8px",
        // A second border outside the card's own, in the card type's colour:
        // the centre of the graph, and the cards expanded from it. An outline
        // rather than a thicker border, because the border below is already
        // spoken for — and because it survives the hover elevation and the
        // timeline pulse, which both animate `box-shadow` on this element.
        ...ldvFocusRing(accent, {
          isCenter: data.isCenter === true,
          isExpanded: data.isExpanded === true,
        }),
        // An arriving card is here, so it keeps a solid border and wears the
        // future accent as its only cue — the quiet hint that it is new. Dashes
        // are reserved for cards that are NOT in this date's landscape.
        border: look.border,
        // Opaque base + the tint as a layer on top: a card is a solid object,
        // and anything showing through it reads as a rendering fault rather
        // than as depth. `background-image` composites over `background-color`,
        // so this needs no per-theme colour maths of its own.
        bgcolor: look.background,
        backgroundImage: look.backgroundImage,
        // Ghost what isn't in this date's landscape: retired (already gone) and
        // planned (not here yet). The visual grammar: solid purple = here and
        // new, ghost-purple = coming later, ghost-red = gone.
        opacity: present ? 1 : 0.55,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        // Centred on a plain card, exactly as before logos existed. With a logo
        // the text hangs from the band instead, so it cannot drift up into it.
        justifyContent: look.justifyContent,
        px: 1,
        // Cards are draggable: use the grab/grabbing cursor so it doesn't
        // flicker against React Flow's drag cursor (the previous "pointer" did).
        cursor: "grab",
        "&:active": { cursor: "grabbing" },
        position: "relative",
        // A stencil card is its own stacking context, so the stencil's
        // negative z-index puts it behind the card's content but not behind
        // the React Flow node wrapper.
        ...(look.stencil && { isolation: "isolate" }),
        transition: "box-shadow 0.15s, opacity 0.15s",
        touchAction: "none",
        "&:hover": { boxShadow: 4 },
      }}
    >
      {/* The card drawn as its ArchiMate element, behind everything else: a
          negative z-index inside the card's isolated stacking context, so the
          text block needs no positioning of its own to paint over it (and so
          cannot stack above the connection icons' hover titles). */}
      {look.stencil && (
        <ArchimateNodeShape element={look.stencil.element} outline={look.stencil.outline} />
      )}
      {/* The card's own logo, when it has one and the reader has logos on. It
          takes the top-left corner — where a card's mark belongs, and where the
          type icon sat before logos existed — and the NAME keeps out of its way
          rather than the other way round: see TEXT_GUTTER. Being absolute is
          what makes that free, since the tile then costs the card no height.

          Deliberately NOT tagged `ldv-type-icon`: that class is the export
          filter's drop list, and a real <img> is exactly what html-to-image
          CAN inline (it is same-origin), so a logo exports correctly. */}
      {shownLogoUrl && (
        <Box
          component="img"
          src={shownLogoUrl}
          alt=""
          aria-hidden
          onError={handleLogoError}
          sx={{
            position: "absolute",
            top: LOGO_INSET,
            left: LOGO_INSET,
            width: LOGO_SIZE,
            height: LOGO_SIZE,
            boxSizing: "border-box",
            p: "1px",
            borderRadius: 0.75,
            // Never `cover` — a vendor's mark must not be cropped.
            objectFit: "contain",
            // A pale wash of the card type's colour rather than paper: a great
            // many marks are dark ink drawn for a white page, and the node is
            // already tinted, so a white tile would read as a hole punched in
            // it. Same treatment, and the same helper, as the diagram cards.
            bgcolor: washColor(color),
            pointerEvents: "none",
          }}
        />
      )}
      {/* Card-type icon from the metamodel. Top-left on a card with no logo,
          where it has always been; when a logo takes that corner it moves to
          the top-RIGHT, immediately left of the lifecycle dot, so the two
          pieces of card chrome read as one row along the top edge and the
          logo keeps the whole left side to itself.

          Tagged `ldv-type-icon` so image export can drop it — it's a Material
          Symbols font ligature, which html-to-image can't rasterise (it would
          emit the raw icon name as text). */}
      {data.typeIcon && look.typeIcon && (
        <Box
          className="ldv-type-icon"
          sx={{
            position: "absolute",
            display: "flex",
            lineHeight: 0,
            opacity: 0.9,
            pointerEvents: "none",
            top: 5,
            ...look.typeIcon,
          }}
        >
          <MaterialSymbol icon={data.typeIcon} size={16} color={accent} />
        </Box>
      )}
      {/* Lifecycle status dot: top-right on a house card, top-LEFT on an
          ArchiMate card, whose top-right corner holds the element's glyph. Its
          size and inset are the constants the type icon measures itself
          against, so moving one moves the other. */}
      {dotColor && (
        <Box
          // A stencil's dot is placed inline, never through `sx`: the RTL
          // style cache flips `left` there, and the stencil it sits on is not
          // mirrored (ldvCardLook's `dotPhysical`).
          style={look.dotPhysical ? look.dot : undefined}
          sx={{
            position: "absolute",
            ...(look.dotPhysical ? {} : look.dot),
            width: 9,
            height: 9,
            borderRadius: "50%",
            bgcolor: dotColor,
            border: "1.5px solid",
            borderColor: look.dotRing === "dark"
              ? alpha(theme.palette.common.black, 0.4)
              : alpha(theme.palette.common.white, 0.85),
          }}
        />
      )}
      {/* Hierarchy markers: a chevron hint when the card has a parent (above)
          or children (below) that aren't on the diagram yet. Decorative only.
          Drawn as inline SVG (not a Material Symbols font glyph) so they
          rasterise identically in the live view and in PNG/SVG image export —
          `skipFonts: true` during export means a font ligature would otherwise
          leak through as its raw icon name ("expand_less"/"expand_more"). */}
      {hiddenParent && (
        <Box
          className="ldv-hierarchy-marker"
          title={t("dependency.hasHiddenParent")}
          sx={{
            position: "absolute",
            top: -1,
            left: "50%",
            transform: "translateX(-50%)",
            display: "flex",
            lineHeight: 0,
            opacity: 0.5,
            pointerEvents: "none",
          }}
        >
          <LdvChevron dir="up" color={look.markColor} />
        </Box>
      )}
      {hiddenChildren && (
        <Box
          className="ldv-hierarchy-marker"
          title={t("dependency.hasHiddenChildren")}
          sx={{
            position: "absolute",
            bottom: -1,
            left: "50%",
            transform: "translateX(-50%)",
            display: "flex",
            lineHeight: 0,
            opacity: 0.5,
            pointerEvents: "none",
          }}
        >
          <LdvChevron dir="down" color={look.markColor} />
        </Box>
      )}
      {/* Proposed "NEW" badge */}
      {data.proposed && (
        <Box sx={{
          position: "absolute", top: -8, left: 8,
          bgcolor: STATUS_COLORS.success, color: "common.white",
          fontSize: 9, fontWeight: 700, lineHeight: 1,
          px: 0.7, py: 0.25, borderRadius: "4px",
          textTransform: "uppercase", letterSpacing: 0.5,
        }}>
          {t("dependency.proposedBadge")}
        </Box>
      )}
      {/* Time-travel change badge — only for a card that is NOT in this date's
          landscape. Planned cards take the prominent top-edge slot (unless a NEW
          badge holds it); retired cards keep bottom-right. An arriving card is
          simply here, so it carries no badge. */}
      {badge && changeColor && (
        <Box sx={{
          position: "absolute",
          ...(badge.onTop ? { top: -8, left: 8 } : { bottom: -8, right: 8 }),
          bgcolor: changeColor, color: "common.white",
          fontSize: 9, fontWeight: 700, lineHeight: 1,
          px: 0.7, py: 0.25, borderRadius: "4px",
          textTransform: "uppercase", letterSpacing: 0.5,
        }}>
          {t(badge.labelKey)}
        </Box>
      )}
      {/* What the mark does to this card's connections: blue where one is gained,
          red where one is lost, both when both. Inside the bottom-right corner
          on the same 6px inset as the type icon and the lifecycle dot — that
          corner is free, because a card marked here is never itself arriving or
          retiring and so carries no state badge of its own. */}
      {(gainedLink || lostLink) && (
        <Box
          sx={{
            position: "absolute",
            bottom: 5,
            right: 6,
            display: "flex",
            gap: 0.375,
            lineHeight: 0,
          }}
        >
          {gainedLink && (
            <Box component="span" title={t("dependency.gainedConnection")} sx={{ display: "flex" }}>
              <LinkChangeIcon kind="gained" color={TIMELINE_COLORS.goLive} />
            </Box>
          )}
          {lostLink && (
            <Box component="span" title={t("dependency.lostConnection")} sx={{ display: "flex" }}>
              <LinkChangeIcon kind="lost" color={STATUS_COLORS.error} />
            </Box>
          )}
        </Box>
      )}
      {/* Long-press radial progress ring */}
      {pressing && (
        <Box
          sx={{
            position: "absolute",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            pointerEvents: "none",
          }}
        >
          <svg width={40} height={40} viewBox="0 0 40 40">
            <circle
              cx={20}
              cy={20}
              r={15}
              fill="none"
              stroke={color}
              strokeWidth={5}
              strokeLinecap="round"
              strokeDasharray={LP_CIRCUMFERENCE}
              strokeDashoffset={LP_CIRCUMFERENCE}
              style={{
                animation: "ldv-lp-ring 850ms linear forwards",
                transformOrigin: "center",
                transform: "rotate(-90deg)",
              }}
            />
          </svg>
        </Box>
      )}
      <style>{`@keyframes ldv-lp-ring{to{stroke-dashoffset:0}}`}</style>
      {/* All 24 handles come from the shared geometry table (ldvHandles.ts) so
          the rendered positions can never drift from the routing math. */}
      {LDV_HANDLE_SPECS.map((spec) => (
        <Handle
          key={spec.id}
          type={spec.kind}
          position={HANDLE_POSITIONS[spec.side]}
          id={spec.id}
          style={
            look.handleColor === null
              ? // Stryker disable next-line StringLiteral: with NO_HANDLE_DOTS no handle is used, and handleStyle paints only a used handle with the colour
                handleStyle(spec.id, NO_HANDLE_DOTS, "transparent", handleOffset(spec))
              : handleStyle(spec.id, usedSet, look.handleColor, handleOffset(spec))
          }
        />
      ))}
      {/* The card's text, centred on the CARD and using its whole width — the
          same place and the same width as on a card with no logo. On a card
          that has one it simply starts below the logo's band, which is what
          keeps a wrapping name clear of the mark without narrowing it. */}
      <Box
        sx={{
          width: "100%",
          mt: look.textTop ? `${look.textTop}px` : 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          minWidth: 0,
        }}
      >
        <Typography
          variant="body2"
          sx={{
            fontWeight: 600,
            lineHeight: 1.3,
            color: look.nameColor,
            textAlign: "center",
            width: "100%",
            // Wraps rather than running off: the clamp is what bounds a long
            // name now that it is no longer cut short before rendering. Two
            // lines is what the card's height affords beside two caption lines.
            display: "-webkit-box",
            // The name takes the room the caption lines leave: two lines
            // normally, one when the reader has switched on two extra fields.
            // Without this a full card spills past its own border, which
            // nothing clips (the badges deliberately overhang it).
            WebkitLineClamp: nameLineClamp(lineBudget.total),
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
            wordBreak: "break-word",
          }}
        >
          {name}
        </Typography>
        {/* Menu order: the type first, then as many extra lines as the card
            has room left for (#1377 — the type used to show only when nothing
            else was ticked). */}
        {showType && (
          <Typography
            variant="caption"
            sx={{
              color: look.typeCaptionColor,
              fontStyle: "italic",
              lineHeight: 1.2,
              mt: 0.25,
              maxWidth: "100%",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            [{typeLabel({ key: data.typeKey, label: data.typeLabel }) || data.typeLabel}]
          </Typography>
        )}
        {extraLines.slice(0, lineBudget.extraShown).map((line) => (
          <Typography
            key={line.label}
            variant="caption"
            sx={{
              lineHeight: 1.25,
              maxWidth: "100%",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              color: look.lineValueColor,
            }}
          >
            <Box component="span" sx={{ color: look.lineLabelColor, fontWeight: 600 }}>
              {line.label}:
            </Box>{" "}
            {line.value}
          </Typography>
        ))}
      </Box>
    </Box>
  );
});
LdvNode.displayName = "LdvNode";

/* The layer lane (`ldvGroup`) lives in LdvGroup.tsx, beside LdvCluster. */

/* ------------------------------------------------------------------ */
/*  Custom Layered Dependency View Edge (smoothstep + hover highlight) */
/* ------------------------------------------------------------------ */

/**
 * Relation flow-direction indicator drawn as a vector SVG arrow (→ / ↔ / ←).
 * Rendered as SVG shapes — not a Unicode glyph — so it rasterises identically
 * in the live view and in PNG/SVG image export. (The previous ↔/→/← text
 * glyphs relied on a system-font fallback that html-to-image cannot embed, so
 * they came out blank/tofu in exports.)
 */
const LdvDirectionArrow = memo(
  ({ dir }: { dir: "forward" | "reverse" | "bidirectional" }) => (
    <svg
      width={14}
      height={8}
      viewBox="0 0 14 8"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0 }}
      aria-hidden
    >
      <line x1={1} y1={4} x2={13} y2={4} />
      {dir !== "reverse" && <polyline points="9.5,1 13,4 9.5,7" />}
      {dir !== "forward" && <polyline points="4.5,1 1,4 4.5,7" />}
    </svg>
  ),
);
LdvDirectionArrow.displayName = "LdvDirectionArrow";

/**
 * Hierarchy hint chevron (▲ hidden parent / ▼ hidden children) drawn as a
 * vector SVG rather than a Material Symbols font glyph, so it rasterises
 * identically in the live view and in PNG/SVG image export (export runs with
 * `skipFonts: true`, so a font ligature would leak through as its raw icon
 * name). Same rationale as `LdvDirectionArrow`.
 */
const LdvChevron = memo(({ dir, color }: { dir: "up" | "down"; color: string }) => (
  <svg
    width={14}
    height={8}
    viewBox="0 0 14 8"
    fill="none"
    stroke={color}
    strokeWidth={1.6}
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ flexShrink: 0 }}
    aria-hidden
  >
    <polyline points={dir === "up" ? "1,6 7,2 13,6" : "1,2 7,6 13,2"} />
  </svg>
));
LdvChevron.displayName = "LdvChevron";
// Exported for `LdvEdge.test.tsx` only, for the same reason as `LdvNode`: one
// line renders on its own, the whole view does not under jsdom.
export const LdvEdgeComponent = memo(
  ({
    id,
    source,
    target,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    data,
    markerEnd,
    markerStart,
  }: EdgeProps) => {
    const theme = useTheme();
    const edgeData = data as LdvEdgeData | undefined;
    // Use parent-managed hover state to prevent stale highlights when
    // React Flow reorders SVG elements (local useState would go stale).
    const active = edgeIsActive(edgeData ?? {});
    const isDark = theme.palette.mode === "dark";
    // A severed edge (one endpoint retired at the viewed date) keeps the error
    // colour even while hovered — the highlight bumps its width instead, so
    // "this dependency is going away" never reads as a healthy blue link.
    const severed = edgeData?.severed === true;
    // Planned / ended at the viewed date by the relation's own dates: its own
    // colour and a faded dash, below severed and above hover (ldvLineStyle.ts).
    const relationState = edgeData?.relationState;
    const colors = edgeColors(active, severed, isDark, relationState);
    const color = colors.stroke;

    // Channel-routed edges carry an orthogonal waypoint polyline that dodges
    // the rows of cards between their endpoints; `liveWaypointPolyline` honours
    // it only while the live handles still match the layout-time anchors.
    const polyline = liveWaypointPolyline(
      edgeData?.waypoints,
      edgeData?.anchors,
      { x: sourceX, y: sourceY },
      { x: targetX, y: targetY },
    );
    let path: string;
    let lx: number;
    let ly: number;
    if (polyline) {
      path = buildRoundedOrthPath(polyline, 8);
      ({ x: lx, y: ly } = longestSegmentMidpoint(polyline));
    } else {
      // The routing engine's pinned centerY and bend offset, each sanity-checked
      // against the live handle span (see ldvEdgeGeometry.ts).
      const centerY = effectiveCenterY(edgeData?.centerY, sourceY, targetY);
      const offset = effectiveOffset(
        edgeData?.pathOffset ?? 20,
        edgeData?.minOffset ?? 0,
        centerY,
        sourceY,
        targetY,
      );
      [path, lx, ly] = getSmoothStepPath({
        sourceX, sourceY, targetX, targetY,
        sourcePosition, targetPosition,
        borderRadius: 8,
        offset,
        ...(centerY !== undefined ? { centerY } : {}),
      });
    }

    // React Flow ends a line on the outer edge of its handle; a house card's
    // used-handle dot bridges that gap, a stencil card draws none. So at an end
    // on a stencil the DRAWN line is carried on to the outline, to where a
    // marker there puts its tip (and a built-in arrowhead now lands too). The
    // routed path and the path that places the label stay as they are. Read
    // from the store as a yes / no, so a drag elsewhere re-renders nothing and
    // the edge data stays the Standard edge's own object.
    const sourceOnStencil = useStore((s) => isStencilCard(s.nodeLookup.get(source)));
    const targetOnStencil = useStore((s) => isStencilCard(s.nodeLookup.get(target)));
    const drawnPath = extendPathToOutline(
      path,
      sourceOnStencil
        ? // Stryker disable next-line StringLiteral: markerAngle tells the two ends apart by end === "end", so any other string reads as the start
          outlinePoint({ x: sourceX, y: sourceY }, "start", polyline, sourcePosition)
        : null,
      targetOnStencil
        ? outlinePoint({ x: targetX, y: targetY }, "end", polyline, targetPosition)
        : null,
    );

    const label = edgeData?.relLabel || "";
    const labelT = edgeData?.labelT ?? 0.5;

    // Node + group-label bounding boxes for label-overlap avoidance, computed
    // once in the parent and shared via context (see LdvObstaclesContext).
    const obstacleBounds = useContext(LdvObstaclesContext);

    // Find a label position along the path that doesn't overlap any node
    const pathRef = useRef<SVGPathElement>(null);
    const [labelPos, setLabelPos] = useState<{ x: number; y: number } | null>(null);

    const flowDir = edgeData?.flowDirection;
    // Aggregate mode: how many relations this one connector stands for. Its own
    // span, never part of `relLabel` — the cap below would eat it on a long
    // verb, and with the verbs hidden the count is all the line has left to say.
    const mergedCount = edgeData?.count;
    const countText = mergedCount !== undefined ? String(mergedCount) : "";
    // A long label wraps (verb, then its attribute values) instead of being
    // cut off; `LdvEdgeLabelText` draws the lines one under the other.
    const labelLines = useMemo(() => wrapEdgeLabel(label), [label]);
    // A connector's count is a filled pill beside the verb, wider than the
    // bracketed text it replaces.
    const labelW = edgeLabelWidth(labelLines, Boolean(flowDir), countText);
    const labelH = edgeLabelHeight(labelLines);
    // A connector standing for N relations is ONE heavy solid line, never the
    // dotted idle style — a 1.2 px dotted line is what the eye reads as several
    // thin lines running together, which is the picture aggregating exists to
    // replace. Width grows with the count so "one heavy line = many relations"
    // reads at fit-to-screen, as in the #1117 sketch.
    const isConnector = mergedCount !== undefined;

    useEffect(() => {
      const el = pathRef.current;
      if (!el || (!label && !countText)) return;
      el.setAttribute("d", path);
      const total = el.getTotalLength();
      const at = (t: number) => {
        const pt = el.getPointAtLength(total * t);
        return { x: pt.x, y: pt.y };
      };
      setLabelPos(
        placeEdgeLabel(at, labelT, { width: labelW, height: labelH, margin: 6 }, obstacleBounds),
      );
    }, [path, labelT, label, countText, obstacleBounds, labelW, labelH]);

    // A line drawn as an ArchiMate relationship (ldvArchimateEdges.ts): its
    // own markers and dash; the verb it no longer shows is in the title.
    const archimate = edgeData?.archimate;
    const title = ldvEdgeTitle(edgeData);
    const strokeWidth = edgeStrokeWidth(mergedCount, active);
    const stroke = isConnector
      ? ldvEdgeStroke("solid", { active, severed, relationState })
      : ldvEdgeStroke(edgeData?.lineStyle, {
          active,
          severed,
          relationState,
          archimateLine: archimate?.line,
        });

    const finalLx = labelPos?.x ?? lx;
    const finalLy = labelPos?.y ?? ly;

    return (
      <>
        {/* Hidden path for label position measurement */}
        <path ref={pathRef} fill="none" stroke="none" visibility="hidden" />
        {/* Invisible wider path for easier hover targeting */}
        {/* The wide invisible path is the line's hover target, so it is also
            where its tooltip belongs: a relation's description, and on an
            aggregate connector the list of relations it stands for. A <title>
            rather than a MUI Tooltip — this is inside React Flow's SVG layer,
            where a portalled popper would be positioned against the wrong
            coordinate space. */}
        <path
          d={drawnPath}
          fill="none"
          stroke="transparent"
          strokeWidth={14}
          style={{ cursor: "pointer", pointerEvents: "stroke" }}
          onMouseEnter={edgeData?.onHover}
          onMouseLeave={edgeData?.onLeave}
        >
          {title && <title>{title}</title>}
        </path>
        <BaseEdge
          id={id}
          path={drawnPath}
          markerEnd={markerEnd}
          markerStart={markerStart}
          style={{
            stroke: color,
            strokeWidth,
            ...stroke,
            transition: "stroke 0.15s, stroke-width 0.15s",
          }}
        />
        {archimate && (
          <LdvArchimateMarkers
            atStart={archimate.atStart}
            atEnd={archimate.atEnd}
            // Stryker disable next-line StringLiteral: markerAngle tells the two ends apart by end === "end", so any other string reads as the start
            start={markerPlacement({ x: sourceX, y: sourceY }, "start", polyline, sourcePosition)}
            end={markerPlacement({ x: targetX, y: targetY }, "end", polyline, targetPosition)}
            color={color}
            backdrop={theme.palette.background.paper}
            strokeWidth={strokeWidth}
            opacity={stroke.strokeOpacity}
          />
        )}
        {(label || countText) && (
          <EdgeLabelRenderer>
            <div
              style={{
                position: "absolute",
                transform: `translate(-50%, -50%) translate(${finalLx}px, ${finalLy}px)`,
                pointerEvents: "none",
                fontSize: 10,
                fontFamily: "inherit",
                color: colors.label,
                background: colors.labelBackground,
                opacity: active ? 1 : 0.8,
                border: `1px solid ${colors.labelBorder}`,
                borderRadius: 4,
                padding: "2px 6px",
                whiteSpace: "nowrap",
                lineHeight: "14px",
                zIndex: active ? 2 : 1,
                display: "flex",
                alignItems: "center",
                gap: 3,
              }}
            >
              {flowDir && <LdvDirectionArrow dir={flowDir} />}
              <LdvEdgeLabelText lines={labelLines} />
              {isConnector && (
                // The count as a filled pill in the line's own colour: the one
                // number a merged connector exists to carry, readable at
                // fit-to-screen instead of 10 px text in brackets.
                <span
                  style={{
                    display: "inline-block",
                    minWidth: 18,
                    padding: "1px 6px",
                    borderRadius: 9,
                    background: color,
                    color: theme.palette.common.white,
                    fontSize: 11,
                    fontWeight: 700,
                    lineHeight: "16px",
                    textAlign: "center",
                  }}
                >
                  {mergedCount}
                </span>
              )}
            </div>
          </EdgeLabelRenderer>
        )}
      </>
    );
  },
);
LdvEdgeComponent.displayName = "LdvEdgeComponent";

/* ------------------------------------------------------------------ */
/*  Node types registry                                                */
/* ------------------------------------------------------------------ */

const nodeTypes = {
  ldvNode: LdvNode,
  ldvGroup: LdvGroup,
  ldvCluster: LdvCluster,
};

const edgeTypes = {
  ldvEdge: LdvEdgeComponent,
};

/* ------------------------------------------------------------------ */
/*  Props                                                              */
/* ------------------------------------------------------------------ */

interface Props {
  nodes: GNode[];
  edges: GEdge[];
  types: CardType[];
  onNodeClick: (id: string) => void;
  onNodeShiftClick?: (id: string) => void;
  onNodeExpand?: (id: string) => void;
  onExpandReset?: () => void;
  /** Reveal a clicked card's hierarchical parent or direct children (targeted
   *  siblings of expand). The consumer holds the full graph and decides which
   *  nodes to surface. Revealed cards persist until the view is re-centred (so
   *  parents and children can be layered in the same view). */
  onNodeReveal?: (id: string, kind: "parents" | "children") => void;
  /** Full reset of the view: clears expand + reveal exploration and returns to
   *  the base centre. Fired by the toolbar Reset button (in addition to the
   *  view's own layout-position reset). */
  onReset?: () => void;
  onHome: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  hasPrev?: boolean;
  hasNext?: boolean;
  centerName?: string;
  /** Id of the centered/target card — always kept visible by the end-of-life
   *  filter, and marked on the canvas with a ring. */
  centerId?: string;
  /** Cards the reader expanded with the expand tool, marked with a lighter ring
   *  than the centre. Any consumer that wires `onNodeExpand` owes this too — the
   *  report and the card-detail section both do. Omitting it while offering the
   *  tool is what left the card page expanding cards with no ring to show for it:
   *  the state existed, it just never reached the canvas. */
  expandedIds?: Set<string>;
  /** Render the graph as of this date (epoch ms) instead of today: the
   *  end-of-life filter and each card's lifecycle dot are evaluated against it.
   *  Omit for a live "today" view. */
  asOfMs?: number;
  /** Cards to spotlight, id → the kind of change ("live" | "retire"). Fired by
   *  clicking a transition mark: the rest of the canvas dims briefly and these
   *  pulse in the mark's own colour. Purely a transient attention cue — the
   *  badges carry the permanent state. */
  pulseCards?: Record<string, "live" | "retire">;
  /** When set, the nav bar offers an "open in the Dependencies report" link to
   *  this URL, in a new tab. Supplied by the card-detail section, which has no
   *  timeline, table view or saving of its own; omitted by the report itself
   *  (it would link to itself) and by TurboLens Architect (its cards are
   *  proposals that do not exist yet). Build it with
   *  `buildDependencyReportUrl` — see `dependencyReportLink.ts`. */
  openInReportHref?: string;
  /** When true, show the "Create diagram" toolbar action (gated on `diagrams.manage`
   *  by the parent). Only enable in consumers whose nodes are real inventory cards. */
  canCreateDiagram?: boolean;
}

/* ------------------------------------------------------------------ */
/*  Inner component (needs ReactFlowProvider ancestor)                 */
/* ------------------------------------------------------------------ */

function LayeredDependencyInner({
  nodes: rawNodes,
  edges: rawEdges,
  types,
  onNodeClick,
  onNodeShiftClick,
  onNodeExpand,
  onExpandReset,
  onNodeReveal,
  onReset,
  onHome,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
  centerName,
  centerId,
  expandedIds,
  asOfMs,
  pulseCards,
  openInReportHref,
  canCreateDiagram,
}: Props) {
  const { t, i18n } = useTranslation(["reports", "common"]);
  const theme = useTheme();
  const fieldLabel = useFieldLabel();
  const subtypeLabel = useCardSubtypeLabel();
  const navigate = useNavigate();
  const { fitView, getNodes, zoomIn, zoomOut } = useReactFlow();

  /* ---- Card display settings (persisted, shared with the card-detail section) ---- */
  const [settings, updateSettings] = useLdvSettings();

  const { relationTypes } = useMetamodel();
  const relTypeByKey = useMemo(
    () => new Map(relationTypes.map((rt) => [rt.key, rt])),
    [relationTypes],
  );

  /* ---- Draw every relation the way its TYPE runs ----
     `flowDirection` means something on the relation type's axis (forward on
     Application → Interface is the application providing), so a row stored the
     other way round must be turned before anything lays it out or draws its
     arrowheads — otherwise a provider is drawn as a consumer (#1140). Done once,
     here, so both layouts, hover and "Create diagram" agree. */
  const { formatDate } = useDateFormat();
  const orientedEdges = useMemo(() => {
    const oriented = orientEdgesToRelationTypes(rawNodes, rawEdges, relTypeByKey);
    /* A relation's own dates, read at the date the view is drawn as of (today
       without time travel): one not in effect there is drawn in its planned /
       ended state, and its hover text says so before its description. */
    const at = asOfMs ?? todayLifecycleMs();
    return withRelationStates(oriented, at).map((e) => {
      if (!e.relationState) return e;
      const note = relationPhaseNote(e.lifecycle, at);
      const text =
        e.relationState === "ended"
          ? t("cards:relations.lifecycle.ended", {
              date: formatDate(note?.kind === "ended" ? note.date : e.lifecycle?.endOfLife),
            })
          : note?.kind === "planned" && note.date
            ? t("cards:relations.lifecycle.plannedFrom", { date: formatDate(note.date) })
            : t("cards:relations.lifecycle.planned");
      return { ...e, description: e.description ? `${text}\n${e.description}` : text };
    });
  }, [rawNodes, rawEdges, relTypeByKey, asOfMs, t, formatDate]);

  /* ---- Hide end-of-life related cards unless toggled on (centre always kept) ---- */
  const lifecycleFiltered = useMemo(
    () =>
      settings.showEndOfLife
        ? { nodes: rawNodes, edges: orientedEdges }
        : filterEndOfLifeNodes(rawNodes, orientedEdges, centerId, asOfMs),
    [rawNodes, orientedEdges, settings.showEndOfLife, centerId, asOfMs],
  );

  /* ---- Card types on the view, counted BEFORE the type filter ----
     The Filter menu's Card types section lists these, so a type the reader
     has switched off is still listed, with the number of cards ticking it
     would bring back. */
  const typeCounts = useMemo(
    () => countByType(lifecycleFiltered.nodes),
    [lifecycleFiltered.nodes],
  );

  const hiddenTypes = useMemo(
    () => new Set(settings.hiddenTypeKeys),
    [settings.hiddenTypeKeys],
  );

  /* ---- Drop the card types the reader unticked (centre always kept) ----
     Everything downstream — the layout builders, the field catalogue, the
     hierarchy markers, the stats chip — reads `nodes`/`edges`, so the filter
     applies once here and nothing else has to know about it. */
  const typeFiltered = useMemo(
    () =>
      filterHiddenTypes(lifecycleFiltered.nodes, lifecycleFiltered.edges, hiddenTypes, centerId),
    [lifecycleFiltered, hiddenTypes, centerId],
  );

  /* ---- Relation types on the view, counted BEFORE the relation filter ----
     Same reason as `typeCounts`: a relation type the reader switched off stays
     listed in its section of the Filter menu, with the number of lines
     ticking it would restore. */
  const relationCounts = useMemo(
    () => countByRelationType(typeFiltered.edges),
    [typeFiltered.edges],
  );
  const relationFallbacks = useMemo(
    () => relationFallbackLabels(typeFiltered.edges),
    [typeFiltered.edges],
  );

  const hiddenRelationTypes = useMemo(
    () => new Set(settings.hiddenRelationTypeKeys),
    [settings.hiddenRelationTypeKeys],
  );

  /* ---- Drop the relation types the reader unticked, and the cards that cut
         off from the centre (centre always kept). The result is the `nodes` /
         `edges` everything downstream reads. ---- */
  const { nodes, edges } = useMemo(
    () =>
      filterHiddenRelationTypes(
        typeFiltered.nodes,
        typeFiltered.edges,
        hiddenRelationTypes,
        centerId,
      ),
    [typeFiltered, hiddenRelationTypes, centerId],
  );

  /* ---- Resolve a relation's attribute values — single-select values and
         ticked yes/no flags — into a bracketed label suffix (e.g. " [Leading]",
         " [Create · Read]"), using the metamodel's
         relation-type attribute schemas. flowDirection is excluded — it is
         shown as a direction arrow, not a bracket. ---- */
  const relValueResolver = useCallback(
    (edge: GEdge): string | undefined =>
      relationValueSuffix(edge, relTypeByKey, (opt) => fieldLabel(opt)),
    [relTypeByKey, fieldLabel],
  );

  // Lane order, names and colours come from the category registry, so a
  // custom layer gets its own lane in its own colour and every lane reads in
  // the reader's language.
  const { categories } = useCardTypeCategories();
  const layers = useMemo(
    () => ldvLayers(categories, i18n.language, t("reports:dependency.uncategorizedLayer")),
    [categories, i18n.language, t],
  );

  const {
    nodes: builtNodes,
    edges: rfEdges,
    memberOf,
  } = useMemo(() => {
    const resolver = settings.showRelationValues ? relValueResolver : undefined;
    if (settings.aggregateBy !== "none") {
      return buildLdvAggregateFlow(
        nodes,
        edges,
        types,
        settings.aggregateBy,
        centerId,
        resolver,
        (n) => t("dependency.aggregateMore", { count: n }),
        layers,
      );
    }
    return { ...buildLdvFlow(nodes, edges, types, resolver, layers), memberOf: undefined };
  }, [
    layers,
    nodes,
    edges,
    types,
    settings.showRelationValues,
    settings.aggregateBy,
    relValueResolver,
    centerId,
    t,
  ]);

  /* ---- Original card data (attributes/lifecycle) by id + field catalogue ---- */
  const gnodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  // Minimalistic hierarchy markers: per card, whether it has a parent / children
  // that are NOT currently on the diagram (so the marker points to something the
  // Reveal tools can surface, and disappears once revealed). Empty when the
  // display toggle is off.
  const hierarchyMarkers = useMemo(
    // Markers are affordances for the Reveal tools — only surface them where the
    // consumer wires those tools up (the static TurboLens views don't).
    () => computeHierarchyMarkers(nodes, settings.showHierarchyMarkers && !!onNodeReveal),
    [nodes, settings.showHierarchyMarkers, onNodeReveal],
  );

  /** Card types actually on the canvas — the picker only offers their fields,
   *  and the node renderer only needs their metadata. */
  const activeTypeKeys = useMemo(
    () => Array.from(new Set(nodes.map((n) => n.type))),
    [nodes],
  );
  const fieldCatalog = useMemo(
    () => buildFieldCatalog(types, new Set(activeTypeKeys)),
    [types, activeTypeKeys],
  );
  const fieldMetaByKey = useMemo(
    () => new Map(fieldCatalog.map((f) => [f.key, f])),
    [fieldCatalog],
  );

  const formatVal = useCallback(
    (raw: unknown, meta?: FieldMeta): string =>
      formatFieldValue(raw, meta, {
        optionLabel: fieldLabel,
        yes: t("common:labels.yes"),
        no: t("common:labels.no"),
      }),
    [fieldLabel, t],
  );

  /* ---- Node state ----
     React Flow owns the live node list (positions, drag state, measured sizes)
     via useNodesState/applyNodeChanges. Rebuilding the array by hand on every
     render — the previous approach — dropped React Flow's per-node measurements
     mid-drag, which made cards and their edges vanish until a reload. The
     builder is assigned below (once the display helpers exist); resetView and
     the re-seed effect call through this ref so they always use the latest one. */
  const [flowNodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const buildNodesRef = useRef<() => Node[]>(() => []);

  /* ---- Fullscreen ---- */
  const containerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    const h = () => setIsFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);
  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else containerRef.current?.requestFullscreen?.();
  }, []);

  /* ---- Toolbar menus ---- */
  const [settingsAnchor, setSettingsAnchor] = useState<HTMLElement | null>(null);
  const [exportAnchor, setExportAnchor] = useState<HTMLElement | null>(null);

  /* ---- Background style cycle (dots → lines → none) ---- */
  const cycleBackground = useCallback(() => {
    updateSettings({ background: nextBackground(settings.background) });
  }, [settings.background, updateSettings]);

  /* ---- Full view reset: clears exploration (expand + reveals) via the
     consumer, undoes manual drags, and re-fits. ---- */
  const resetView = useCallback(() => {
    onReset?.();
    setNodes(buildNodesRef.current());
    window.setTimeout(() => fitView({ padding: 0.15, duration: 300 }), 30);
  }, [onReset, setNodes, fitView]);

  /* ---- Re-fit after entering/leaving fullscreen ---- */
  useEffect(() => {
    const handle = window.setTimeout(() => fitView({ padding: 0.15, duration: 200 }), 150);
    return () => window.clearTimeout(handle);
  }, [isFullscreen, fitView]);

  /* ---- Export the diagram as a PNG / SVG image ---- */
  const exportImage = useCallback(
    async (format: "png" | "svg") => {
      setExportAnchor(null);
      const exportNodes = getNodes();
      if (exportNodes.length === 0) return;
      // Flatten child coordinates to absolute so bounds cover the whole graph.
      const byId = new Map(exportNodes.map((n) => [n.id, n]));
      const absNodes = exportNodes.map((n) =>
        n.parentId ? { ...n, parentId: undefined, position: absolutePosition(n, byId) } : n,
      );
      const bounds = getNodesBounds(absNodes);
      const pad = 48;

      // Keep the rasterised SVG image *and* the canvas within WebKit's hard
      // limits. html-to-image renders the diagram into an <img> sized
      // imageWidth×imageHeight, then draws it onto a canvas sized
      // (imageWidth×pixelRatio)×(imageHeight×pixelRatio). iOS/iPadOS WebKit caps
      // canvas/image area at ~16.7M px and rejects oversized SVG images with a
      // "Load failed" error (desktop Chrome/FF allow far more). So we pick
      // device-aware caps and fit the FINAL canvas inside both a per-dimension
      // and a total-area budget. Desktop output is unchanged for normal diagrams.
      const { imageWidth, imageHeight, pixelRatio } = exportImageSize(bounds, pad, {
        isAppleMobile: isAppleMobileDevice(navigator),
        devicePixelRatio: window.devicePixelRatio,
      });
      const vp = getViewportForBounds(bounds, imageWidth, imageHeight, 0.2, 4, 0.06);
      const viewportEl = containerRef.current?.querySelector(
        ".react-flow__viewport",
      ) as HTMLElement | null;
      if (!viewportEl) return;
      const opts = {
        backgroundColor: theme.palette.background.paper,
        width: imageWidth,
        height: imageHeight,
        // Don't inline remote web fonts: the page loads Inter + Material Symbols
        // from fonts.googleapis.com, and html-to-image's font-embedding step
        // tries to fetch them — blocked by the CSP `connect-src 'self'` (noisy
        // console errors on desktop, and a harder failure on iOS Safari). We
        // don't need them: icons are dropped below, direction is vector SVG, and
        // label text rasterises with the browser's locally-resolved fonts.
        skipFonts: true,
        cacheBust: true,
        pixelRatio,
        // Drop the metamodel card-type icons: they're Material Symbols font
        // ligatures that html-to-image renders as their raw icon name (e.g.
        // "apps"). The card keeps its colour, label and lifecycle dot.
        filter: (node: HTMLElement) =>
          !(node.classList && node.classList.contains("ldv-type-icon")),
        // Card logos are real same-origin <img>s, so html-to-image inlines them
        // and they export properly. Should one fail to fetch, this 1×1
        // transparent GIF is what lands in its place — a broken-image glyph
        // baked into a saved diagram would be worse than an empty corner.
        imagePlaceholder:
          "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
        style: {
          width: `${imageWidth}px`,
          height: `${imageHeight}px`,
          transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})`,
        },
      };
      const fname = exportFileName(centerName, format);
      try {
        // Download via a Blob (not a data URL): file-saver honours the filename
        // for Blobs through URL.createObjectURL, so the .png/.svg extension is
        // always correct. A data URL whose rasterisation fails comes back as the
        // type-less "data:," string, which the browser saves as text/plain → a
        // bogus .txt download; a Blob path makes that impossible.
        let blob: Blob | null;
        if (format === "png") {
          blob = await toBlob(viewportEl, opts);
        } else {
          // Decode the SVG data URL directly instead of fetch()-ing it: toSvg
          // builds `data:image/svg+xml;charset=utf-8,<encodeURIComponent(svg)>`,
          // and fetch() on a data URL is itself a known iOS "Load failed" source.
          const dataUrl = await toSvg(viewportEl, opts);
          const svgText = decodeURIComponent(dataUrl.slice(dataUrl.indexOf(",") + 1));
          blob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
        }
        if (!blob || blob.size === 0) return; // rasterisation produced nothing — don't save a bad file
        saveAs(blob, fname);
      } catch {
        /* image export failed — ignore */
      }
    },
    [getNodes, theme.palette.background.paper, centerName],
  );

  /* ---- Create an editable DrawIO diagram from the current graph ----
     Turns the on-screen LDV into a real diagram in the Diagram module. Card
     shapes carry cardId/cardType so they stay connected to the inventory;
     relation edges are display-only (never marked pending → no duplicate
     relations created). Layer swim-lanes render as background boxes. An
     AGGREGATED view exports its boxes as containers with the cards nested
     inside, and its merged connectors as decoration — said to the reader in
     a confirmation step first, since a line standing for N relations cannot
     be synced or flagged the way a relation line is. */
  const [createMenuAnchor, setCreateMenuAnchor] = useState<HTMLElement | null>(null);
  // The notation the reader picked in the Create-diagram menu; carried through
  // the aggregated caveat and the name dialog into the post.
  const [createNotation, setCreateNotation] = useState<DiagramNotation>("standard");
  const [createConfirmOpen, setCreateConfirmOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState(false);

  const openCreateNameDialog = useCallback(() => {
    setCreateConfirmOpen(false);
    setCreateError(false);
    setCreateName(
      t("dependency.createDiagramDefaultName", { name: centerName || t("dependency.title") }),
    );
    setCreateOpen(true);
  }, [centerName, t]);

  const openCreateDialog = useCallback(
    (notation: DiagramNotation) => {
      setCreateMenuAnchor(null);
      setCreateNotation(notation);
      if (settings.aggregateBy !== "none") setCreateConfirmOpen(true);
      else openCreateNameDialog();
    },
    [settings.aggregateBy, openCreateNameDialog],
  );

  const submitCreateDiagram = useCallback(async () => {
    const name = createName.trim();
    if (!name || creating) return;
    setCreating(true);
    setCreateError(false);
    try {
      // Live nodes, so a dragged box or card exports where the reader put it.
      const collected = collectDiagramInputs(
        getNodes(),
        rfEdges,
        settings.showType
          ? {
              typeRow: (d) => ({
                label: t("dependency.typeLabel"),
                value: d.typeLabel || d.typeKey,
              }),
            }
          : {},
      );
      // ArchiMate: cards and lines whose types map are drawn as their element
      // and relationship, resolved exactly as the diagram editor resolves them.
      // Standard: the inputs go through untouched, so the XML is today's.
      const { cards, rels, layers, groups, connectors } =
        createNotation === "archimate"
          ? withArchimateInputs(collected, types, relationTypes)
          : collected;

      if (cards.length === 0) {
        setCreateError(true);
        setCreating(false);
        return;
      }

      const xml = buildLdvDiagramXml(cards, rels, layers, groups, connectors);
      const created = await api.post<{ id: string }>("/diagrams", {
        name,
        // Seed the diagram's own display settings from the report's, so the
        // editor's card-display dropdown opens pre-set to what was on screen
        // and a later re-apply reproduces the same rows. The notation is the
        // one the reader chose, stamped explicitly rather than left to the
        // read default.
        data: { xml, cardLabels: toCardLabels(settings), notation: createNotation },
      });
      setCreateOpen(false);
      navigate(`/diagrams/${created.id}/edit`);
    } catch {
      setCreateError(true);
    } finally {
      setCreating(false);
    }
  }, [
    createName,
    creating,
    getNodes,
    rfEdges,
    navigate,
    settings,
    t,
    createNotation,
    types,
    relationTypes,
  ]);

  // ReactFlow's `fitView` prop only fits on the initial render. When the parent
  // navigates to a new centre, the new graph is laid out at different coordinates
  // and the user sees an empty (off-screen) canvas until the page is refreshed.
  // Re-fit imperatively whenever the underlying data changes.
  const initialFitDone = useRef(false);
  useEffect(() => {
    // Skip the very first effect run — the static `fitView` prop handles the
    // initial mount with the right timing (after measure-and-layout).
    if (!initialFitDone.current) {
      initialFitDone.current = true;
      return;
    }
    // Defer one tick so React Flow has time to apply the new node positions
    // before computing the bounding box.
    const handle = window.setTimeout(
      () => fitView({ padding: 0.15, duration: 300 }),
      50,
    );
    return () => window.clearTimeout(handle);
  }, [builtNodes, rfEdges, fitView]);

  // Interaction mode: "normal" (default), "highlight" (sticky hover),
  // "expand" (add all neighbours), "parents"/"children" (add hierarchy parent/children)
  const [mode, setMode] = useState<InteractionMode>("normal");
  // Ref so the node-level click callback always reads the latest mode
  const modeRef = useRef<InteractionMode>(mode);
  modeRef.current = mode;

  // Derived booleans for style props (read from state, not ref)
  const highlightMode = mode === "highlight";
  const expandMode = mode === "expand";
  const parentsMode = mode === "parents";
  const childrenMode = mode === "children";

  // Click handler injected into each ldvNode via data.onClick —
  // uses modeRef so the callback always reads the latest mode.
  const handleLdvNodeClick = useCallback(
    (nodeId: string, shiftKey: boolean) => {
      const action = cardClickAction(modeRef.current, shiftKey, {
        expand: Boolean(onNodeExpand),
        reveal: Boolean(onNodeReveal),
        recentre: Boolean(onNodeShiftClick),
      });
      if (action.kind === "toggleHighlight") {
        if (leaveTimer.current) { clearTimeout(leaveTimer.current); leaveTimer.current = null; }
        setHoveredNode((prev) => (prev === nodeId ? null : nodeId));
      } else if (action.kind === "expand") {
        onNodeExpand?.(nodeId);
      } else if (action.kind === "reveal") {
        onNodeReveal?.(nodeId, action.direction);
      } else if (action.kind === "recentre") {
        setHoveredNode(null);
        onNodeShiftClick?.(nodeId);
      } else {
        setHoveredNode(null);
        onNodeClick(nodeId);
      }
    },
    [onNodeClick, onNodeShiftClick, onNodeExpand, onNodeReveal],
  );

  // Long-press fires onNodeShiftClick directly from the LdvNode pointer-down
  // timer without going through handleLdvNodeClick. Wrap it here so we still
  // clear the hover state — otherwise the parent's `ldv-hover-active` dimming
  // sticks around and the re-centred graph looks empty (only the long-pressed
  // card stays at full opacity, all neighbours are dimmed to 0.35).
  const handleLongPress = useCallback(
    (nodeId: string) => {
      setHoveredNode(null);
      onNodeShiftClick?.(nodeId);
    },
    [onNodeShiftClick],
  );

  // The card types a card's ArchiMate element is resolved against — the same
  // list, and the same resolver (`cardArchimateElement`), the Create-diagram
  // export uses, so the screen and the diagram it exports cannot disagree. Null
  // in the standard notation, so a new `types` array then re-patches nothing.
  const archimateTypes = settings.notation === "archimate" ? types : null;

  // Per-card display data derived from the current display settings. Computed
  // here so it can be both baked into freshly-built nodes and patched onto
  // already-positioned nodes (see the patch effect below) without disturbing
  // their drag positions.
  const cardDisplayData = useCallback(
    (n: Node) => {
      const g = gnodeById.get(n.id);
      const phase = settings.showLifecycle ? getCurrentPhase(g?.lifecycle, asOfMs) : null;

      // Resolve every chosen extra field to a label/value line (skips empties).
      const lines: DisplayLine[] = [];
      const subtypeKey = (n.data as LdvNodeData).subtypeKey;
      if (settings.showSubtype && subtypeKey) {
        lines.push({
          label: t("dependency.subtypeLabel"),
          value: subtypeLabel((n.data as LdvNodeData).typeKey, subtypeKey),
        });
      }
      if (settings.showAlias) {
        const line = aliasLine(g?.alias, t("common:labels.alias"));
        if (line) lines.push(line);
      }
      for (const fk of settings.extraFields) {
        const meta = fieldMetaByKey.get(fk);
        const value = formatVal(g?.attributes?.[fk], meta);
        if (value === EMPTY_VALUE) continue;
        lines.push({ label: meta ? fieldLabel(meta) : fk, value });
      }

      // Plain-text tooltip (native title) with the full detail set.
      const typeLabelText = (n.data as LdvNodeData).typeLabel || (n.data as LdvNodeData).typeKey;
      const detailParts = [g?.name ?? (n.data as LdvNodeData).name, `[${typeLabelText}]`];
      if (phase)
        detailParts.push(`${t("dependency.lifecycleLabel")}: ${t(`common:lifecycle.${phase}`)}`);
      for (const l of lines) detailParts.push(`${l.label}: ${l.value}`);

      const marker = hierarchyMarkers.get(n.id);

      // Always a key, never omitted: the patch effect merges this over the
      // node's data, so a key that was merely left out would never clear when
      // the reader switches back to the standard notation.
      const archimateElement = archimateTypes
        ? (cardArchimateElement(archimateTypes, (n.data as LdvNodeData).typeKey, subtypeKey) ??
          null)
        : null;

      return {
        showType: settings.showType,
        lifecyclePhase: phase,
        extraLines: lines,
        detailText: detailParts.join("\n"),
        hiddenParent: marker?.hiddenParent ?? false,
        hiddenChildren: marker?.hiddenChildren ?? false,
        // The reader's own bearings: what the graph is built around, and what
        // they dug into. Both ring the card in its type colour.
        isCenter: !!centerId && n.id === centerId,
        isExpanded: expandedIds?.has(n.id) ?? false,
        // Resolved here rather than in the node so flipping the switch
        // re-patches already-positioned nodes without disturbing their drags.
        // A card with no logo, and every card of a type whose logos are off,
        // has no `logo_updated_at` at all — so this is simply null for them.
        // A card drawn as its ArchiMate element carries no logo, as on an
        // ArchiMate diagram: the element's glyph says what it is.
        logoUrl:
          // Stryker disable next-line OptionalChaining: every card node is built from this same node list, so g is always found; the optional read is only TypeScript's Map lookup type
          !archimateElement && settings.showCardLogos && g?.logo_updated_at
            ? cardLogoUrl(n.id, g.logo_updated_at)
            : null,
        archimateElement,
      };
    },
    [
      archimateTypes,
      gnodeById,
      hierarchyMarkers,
      asOfMs,
      centerId,
      expandedIds,
      settings.showCardLogos,
      settings.showLifecycle,
      settings.showType,
      settings.showSubtype,
      settings.showAlias,
      settings.extraFields,
      subtypeLabel,
      fieldMetaByKey,
      formatVal,
      fieldLabel,
      t,
    ],
  );

  // Build the full node list from the layout: structure + position, plus click /
  // long-press callbacks and display data. Layer (group) boxes and aggregate
  // boxes are draggable so a whole layer or group can be moved; cards stay
  // clamped to their box via extent and ride along with it.
  const buildDisplayNodes = useCallback((): Node[] => {
    return builtNodes.map((n) => {
      // Every node that is not a card is a layer lane (`ldvGroup`) or an
      // aggregate box (`ldvCluster`): both are moved as a whole.
      if (n.type !== "ldvNode") return { ...n, draggable: true };
      return {
        ...n,
        draggable: true,
        data: {
          ...n.data,
          nodeId: n.id,
          onClick: handleLdvNodeClick,
          ...(onNodeShiftClick && { onLongPress: handleLongPress }),
          ...cardDisplayData(n),
        },
      };
    });
  }, [builtNodes, handleLdvNodeClick, onNodeShiftClick, handleLongPress, cardDisplayData]);
  buildNodesRef.current = buildDisplayNodes;

  // Re-seed nodes whenever the layout changes (data / navigation / hierarchy /
  // expand). Manual drag positions reset here by design. Keyed on builtNodes
  // only — display-setting changes go through the patch effect so they don't
  // wipe the user's drags.
  useEffect(() => {
    setNodes(buildNodesRef.current());
  }, [builtNodes, setNodes]);

  // Re-measure the cards whose look flipped between stencil and house card (a
  // notation switch, or a mapping change): a stencil has no CSS border, so its
  // handles sit elsewhere, and React Flow measures handles only on mount and
  // resize (`flippedCardLooks`). Keyed on the LIVE nodes, so it runs once the
  // patched cards are on the page; a card that is new is measured by its own
  // mount, so a rebuild that only brings cards or takes them away (navigating,
  // expanding, filtering, Aggregate) re-measures nothing.
  const updateNodeInternals = useUpdateNodeInternals();
  const measuredLooksRef = useRef<ReadonlyMap<string, boolean> | null>(null);
  useEffect(() => {
    const looks = cardLooks(flowNodes);
    const flipped = flippedCardLooks(measuredLooksRef.current, looks);
    measuredLooksRef.current = looks;
    if (flipped.length > 0) updateNodeInternals(flipped);
  }, [flowNodes, updateNodeInternals]);

  // Patch display data onto the live nodes when display settings change, keeping
  // each node's current (possibly dragged) position and React Flow measurement.
  // Never skipped: when a rebuild in the same commit already baked this
  // `cardDisplayData` in, patching again changes nothing (it writes none of the
  // keys it reads), and React applies both updates in one render. A one-shot
  // "skip the next patch" flag, set on every rebuild, outlived a rebuild that
  // changed the layout alone (Show relationship values, Aggregate relations)
  // and swallowed the next display change: a Notation switch then redrew the
  // lines but not the cards.
  useEffect(() => {
    setNodes((prev) =>
      prev.map((n) =>
        n.type === "ldvNode" ? { ...n, data: { ...n.data, ...cardDisplayData(n) } } : n,
      ),
    );
  }, [cardDisplayData, setNodes]);

  // A card dragged past the edge of its layer lane (or aggregate box) grows
  // the box so it follows the card, and moving it back shrinks the box again,
  // never below its laid-out size (#1295). For the length of the drag each
  // dragged card is taken out of its box and moves in page coordinates
  // (`detachForDrag`): React Flow keeps its own copy of a dragged card's
  // position relative to its parent, and moving the box's left or top edge
  // under it made that copy stale, so moves were swallowed and the box stopped
  // following (see ldvLaneSizing.ts). `fitParentForDrag` returns the same array
  // when nothing changes, so React drops the update. Like a drag, a refitted
  // box lasts until the view is re-laid out.
  // Committed synchronously: React Flow works out each move against the
  // card's parent as its store holds it, so the detach must be there before
  // the next pointer move arrives, not whenever React next renders.
  const handleNodeDragStart = useCallback(
    (_: unknown, node: Node, dragged?: Node[]) => {
      flushSync(() => setNodes((prev) => detachForDrag(prev, dragIds(node, dragged))));
    },
    // Stryker disable next-line ArrayDeclaration: setNodes is stable for the life of the view
    [setNodes],
  );
  const handleNodeDrag = useCallback(
    (_: unknown, node: Node) => {
      setNodes((prev) => fitParentForDrag(prev, node.id));
    },
    // Stryker disable next-line ArrayDeclaration: setNodes is stable for the life of the view
    [setNodes],
  );
  const handleNodeDragStop = useCallback(
    (_: unknown, node: Node, dragged?: Node[]) => {
      setNodes((prev) => reattachAfterDrag(prev, dragIds(node, dragged)));
    },
    // Stryker disable next-line ArrayDeclaration: setNodes is stable for the life of the view
    [setNodes],
  );

  // In highlight mode, clicking the canvas (not a node) dismisses the highlight
  const handlePaneClick = useCallback(() => {
    if (modeRef.current === "highlight") setHoveredNode(null);
  }, []);

  // Bring hovered edge to front by reordering
  const [hoveredEdge, setHoveredEdge] = useState<string | null>(null);
  const handleEdgeMouseEnter = useCallback((_: React.MouseEvent, edge: Edge) => {
    setHoveredEdge(edge.id);
  }, []);
  const handleEdgeMouseLeave = useCallback(() => {
    setHoveredEdge(null);
  }, []);

  // Stable per-edge hover callbacks (memoised map to avoid re-creating on each render)
  const edgeHoverCbs = useRef(new Map<string, { onHover: () => void; onLeave: () => void }>());
  const getEdgeHoverCbs = useCallback((edgeId: string) => {
    let cbs = edgeHoverCbs.current.get(edgeId);
    if (!cbs) {
      cbs = {
        onHover: () => setHoveredEdge(edgeId),
        onLeave: () => setHoveredEdge((prev) => (prev === edgeId ? null : prev)),
      };
      edgeHoverCbs.current.set(edgeId, cbs);
    }
    return cbs;
  }, []);
  // Drop cached hover callbacks for edges that no longer exist (navigation /
  // expand / collapse) so the map can't grow unbounded over a long session.
  useEffect(() => {
    const live = new Set(rfEdges.map((e) => e.id));
    for (const id of edgeHoverCbs.current.keys()) {
      if (!live.has(id)) edgeHoverCbs.current.delete(id);
    }
  }, [rfEdges]);

  // Highlight all connections when hovering a card node
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleNodeMouseEnter = useCallback((_: React.MouseEvent, node: Node) => {
    if (modeRef.current !== "normal") return; // hover only in normal mode
    // A type box highlights too: hovering it is how a reader asks "what does
    // everything in here connect to?".
    if (node.type === "ldvNode" || node.type === "ldvCluster") {
      if (leaveTimer.current) { clearTimeout(leaveTimer.current); leaveTimer.current = null; }
      setHoveredNode(node.id);
    }
  }, []);
  const handleNodeMouseLeave = useCallback(() => {
    if (modeRef.current !== "normal") return; // hover only in normal mode
    leaveTimer.current = setTimeout(() => setHoveredNode(null), 0);
  }, []);

  /** Cluster id → the cards inside it, for highlighting a whole box. */
  const clusterMembers = useMemo(() => clusterMembersOf(builtNodes), [builtNodes]);

  // Set of nodes connected to the hovered node (for dimming others) — read
  // off each line's card-level `members`, see hoveredNeighborsOf.
  const hoveredNeighbors = useMemo(
    () => hoveredNeighborsOf(hoveredNode, rfEdges, clusterMembers, memberOf),
    [hoveredNode, rfEdges, clusterMembers, memberOf],
  );

  // Inject hover state + callbacks into edges + reorder for z-index. In the
  // ArchiMate notation mapped lines are drawn as their relationship first
  // (screen only: the Create-diagram export reads `rfEdges`).
  const orderedEdges = useMemo(() => {
    const drawn = decorateArchimateEdges(rfEdges, relationTypes, {
      notation: settings.notation,
      flowLabel: (relType, flow) =>
        flowDirectionOptionLabel(relTypeByKey.get(relType), flow, (opt) => fieldLabel(opt)),
    });
    const base = settings.showRelationLabels ? drawn : stripEdgeLabels(drawn);
    const result = base.map((e) => {
      const cbs = getEdgeHoverCbs(e.id);
      return {
        ...e,
        data: {
          ...e.data,
          // A connector stays lit when the hovered card is one of the
          // relations it merged, not just when a whole box is hovered.
          connectedToHovered: touchesHovered(
            { source: e.source, target: e.target, data: e.data as LdvEdgeData | undefined },
            hoveredNode,
          ),
          isHovered: e.id === hoveredEdge,
          highlightMode,
          lineStyle: settings.edgeLineStyle,
          onHover: cbs.onHover,
          onLeave: cbs.onLeave,
        },
      };
    });
    return paintOrder(result, hoveredEdge, hoveredNode);
  }, [
    rfEdges,
    hoveredEdge,
    hoveredNode,
    highlightMode,
    getEdgeHoverCbs,
    settings.showRelationLabels,
    settings.edgeLineStyle,
    settings.notation,
    relationTypes,
    relTypeByKey,
    fieldLabel,
  ]);

  // CSS-based dimming avoids recreating node objects (which causes flickering)
  const hoverStyle = useMemo(() => hoverDimStyle(hoveredNeighbors), [hoveredNeighbors]);

  // Spotlight for a clicked transition mark. Built as CSS keyed on node id,
  // exactly like `hoverStyle` above (see ldvHighlight.ts).
  const pulseStyle = useMemo(() => pulseSpotlightStyle(pulseCards), [pulseCards]);

  // Obstacle boxes for edge-label placement — computed once here and shared
  // with every edge via context (each edge no longer walks the node list).
  const obstacles = useMemo(() => computeObstacles(flowNodes), [flowNodes]);

  if (builtNodes.length === 0) {
    // This early return renders no toolbar, so a reader who hid every card
    // type or relation type on the canvas would have no way back to the Filter
    // menu that hid them. Offer the escape hatch here whenever either filter is what
    // emptied the view, and have it reset both.
    const hidSomething =
      hidesCardsOnView(hiddenTypes, typeCounts) ||
      hidesCardsOnView(hiddenRelationTypes, relationCounts);
    return (
      <Paper variant="outlined" sx={{ p: 6, textAlign: "center", borderRadius: 2 }}>
        <Typography color="text.disabled">{t("dependency.ldvNoData")}</Typography>
        {hidSomething && (
          <Button
            size="small"
            sx={{ mt: 2, textTransform: "none" }}
            startIcon={<MaterialSymbol icon="filter_alt_off" size={18} />}
            onClick={() => updateSettings({ hiddenTypeKeys: [], hiddenRelationTypeKeys: [] })}
          >
            {t("dependency.showAllTypes")}
          </Button>
        )}
      </Paper>
    );
  }

  return (
    <LdvObstaclesContext.Provider value={obstacles}>
    <Paper
      ref={containerRef}
      variant="outlined"
      sx={{
        borderRadius: 2,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        height: "100%",
        bgcolor: "background.paper",
      }}
    >
      {/* Navigation bar */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          px: 1.5,
          py: 0.5,
          borderBottom: "1px solid",
          borderColor: "divider",
          minHeight: 40,
          flexShrink: 0,
        }}
      >
        <Tooltip title={t("dependency.home")} arrow>
          <IconButton size="small" onClick={onHome}>
            <MaterialSymbol icon="home" size={20} />
          </IconButton>
        </Tooltip>
        <Tooltip title={t("dependency.previousCard")} arrow>
          <span>
            <IconButton size="small" disabled={!hasPrev} onClick={onPrev}>
              <MaterialSymbol icon="chevron_left" size={20} />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={t("dependency.nextCard")} arrow>
          <span>
            <IconButton size="small" disabled={!hasNext} onClick={onNext}>
              <MaterialSymbol icon="chevron_right" size={20} />
            </IconButton>
          </span>
        </Tooltip>
        {centerName && (
          <Typography
            variant="body2"
            /* minWidth 0 is load-bearing: without it a flex item's min-width
               resolves to its content, so a long card name pushes the button
               cluster off a narrow bar instead of ellipsing. */
            sx={{
              fontWeight: 600,
              ml: 0.5,
              minWidth: 0,
              flexShrink: 1,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {centerName}
          </Typography>
        )}
        <Box
          sx={{ ml: "auto", display: "flex", alignItems: "center", gap: 0.25, flexShrink: 0 }}
        >
          <Typography
            variant="caption"
            sx={{
              color: "text.disabled",
              whiteSpace: "nowrap",
              fontSize: "0.68rem",
              mr: 0.5,
              display: { xs: "none", md: "block" },
            }}
          >
            {t("dependency.shiftClickHint")}
          </Typography>
          <LdvScopeFilter
            types={types}
            typeCounts={typeCounts}
            hiddenTypeKeys={settings.hiddenTypeKeys}
            onTypesChange={(hiddenTypeKeys) => updateSettings({ hiddenTypeKeys })}
            relationTypes={relationTypes}
            relationCounts={relationCounts}
            relationFallbackLabels={relationFallbacks}
            hiddenRelationTypeKeys={settings.hiddenRelationTypeKeys}
            onRelationTypesChange={(hiddenRelationTypeKeys) =>
              updateSettings({ hiddenRelationTypeKeys })
            }
            container={isFullscreen ? containerRef.current : undefined}
          />
          <LdvShowOnCard
            types={types}
            activeTypeKeys={activeTypeKeys}
            settings={settings}
            update={updateSettings}
            container={isFullscreen ? containerRef.current : undefined}
          />
          <Tooltip title={t("dependency.viewSettings")} arrow>
            <IconButton size="small" onClick={(e) => setSettingsAnchor(e.currentTarget)}>
              <MaterialSymbol icon="tune" size={19} />
            </IconButton>
          </Tooltip>
          <Tooltip
            title={t("dependency.backgroundStyle", {
              style: t(`dependency.background_${settings.background}`),
            })}
            arrow
          >
            <IconButton size="small" onClick={cycleBackground}>
              <MaterialSymbol
                icon={
                  settings.background === "none"
                    ? "grid_off"
                    : settings.background === "dots"
                      ? "grain"
                      : "grid_on"
                }
                size={19}
              />
            </IconButton>
          </Tooltip>
          <Tooltip title={t("dependency.exportImage")} arrow>
            <IconButton size="small" onClick={(e) => setExportAnchor(e.currentTarget)}>
              <MaterialSymbol icon="download" size={19} />
            </IconButton>
          </Tooltip>
          {canCreateDiagram && (
            <Tooltip title={t("dependency.createDiagram")} arrow>
              <IconButton size="small" onClick={(e) => setCreateMenuAnchor(e.currentTarget)}>
                <MaterialSymbol icon="note_add" size={19} />
              </IconButton>
            </Tooltip>
          )}
          {openInReportHref && (
            <Tooltip title={t("dependency.openInReport")} arrow>
              {/* A real anchor, not window.open: middle-click, cmd-click and
                  "copy link address" all have to work on a link. */}
              <IconButton
                size="small"
                component="a"
                href={openInReportHref}
                target="_blank"
                rel="noopener"
                aria-label={t("dependency.openInReport")}
              >
                <MaterialSymbol icon="open_in_new" size={19} />
              </IconButton>
            </Tooltip>
          )}
        </Box>
      </Box>
      <Box
        sx={{ flex: 1, minHeight: 0 }}
        className={
          [hoveredNode ? "ldv-hover-active" : "", pulseStyle ? "ldv-pulse-active" : ""]
            .filter(Boolean)
            .join(" ") || undefined
        }
      >
        {hoverStyle && <style>{hoverStyle}</style>}
        {pulseStyle && <style>{pulseStyle}</style>}
        <ReactFlow
          nodes={flowNodes}
          edges={orderedEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onNodeDragStart={handleNodeDragStart}
          onNodeDrag={handleNodeDrag}
          onNodeDragStop={handleNodeDragStop}
          onPaneClick={handlePaneClick}
          onNodeMouseEnter={handleNodeMouseEnter}
          onNodeMouseLeave={handleNodeMouseLeave}
          onEdgeMouseEnter={handleEdgeMouseEnter}
          onEdgeMouseLeave={handleEdgeMouseLeave}
          fitView
          fitViewOptions={{ padding: 0.15 }}
          minZoom={0.2}
          maxZoom={2}
          proOptions={{ hideAttribution: true }}
          nodesDraggable
          nodesConnectable={false}
          edgesReconnectable={false}
          elementsSelectable={false}
          colorMode={theme.palette.mode}
        >
          {settings.background !== "none" && (
            // Dots replicate the original pre-toolbar background exactly
            // (`gap={16} size={1}`, React Flow's default theme-aware dot colour).
            // Lines are the new alternative and use a faint custom colour.
            <Background
              variant={
                settings.background === "dots" ? BackgroundVariant.Dots : BackgroundVariant.Lines
              }
              gap={settings.background === "dots" ? 16 : 28}
              size={1}
              color={settings.background === "dots" ? undefined : theme.palette.divider}
            />
          )}
          {/* Default zoom + fitView controls are disabled so we can order the
              whole navigation group ourselves (fullscreen first) and swap the
              fitView frame icon — which looked too much like Fullscreen — for a
              map-pin re-center button. */}
          <Controls showInteractive={false} showZoom={false} showFitView={false}>
            {/* --- Navigation / view group: fullscreen, zoom, recenter, reset --- */}
            <ControlButton
              title={isFullscreen ? t("dependency.exitFullscreen") : t("dependency.fullscreen")}
              onClick={toggleFullscreen}
            >
              <MaterialSymbol icon={isFullscreen ? "fullscreen_exit" : "fullscreen"} size={18} />
            </ControlButton>
            <ControlButton title={t("dependency.zoomIn")} onClick={() => zoomIn({ duration: 200 })}>
              <MaterialSymbol icon="add" size={18} />
            </ControlButton>
            <ControlButton
              title={t("dependency.zoomOut")}
              onClick={() => zoomOut({ duration: 200 })}
            >
              <MaterialSymbol icon="remove" size={18} />
            </ControlButton>
            <ControlButton
              title={t("dependency.recenter")}
              onClick={() => fitView({ padding: 0.15, duration: 300 })}
            >
              <MaterialSymbol icon="location_on" size={18} />
            </ControlButton>
            <ControlButton title={t("dependency.resetView")} onClick={resetView}>
              <MaterialSymbol icon="restart_alt" size={18} />
            </ControlButton>
            {/* Divider between the view and exploration groups. A full-width
                filled band (no horizontal margin, so the canvas never shows
                through) with thin top/bottom rules — reads as a clean section
                break rather than a transparent gap. */}
            <div
              aria-hidden
              style={{
                height: 6,
                background: theme.palette.action.hover,
                borderTop: `1px solid ${theme.palette.divider}`,
                borderBottom: `1px solid ${theme.palette.divider}`,
              }}
            />
            {/* --- Exploration group: highlight, expand, reveal parent/children --- */}
            <ControlButton
              title={t("dependency.highlightMode")}
              onClick={() => {
                setMode((m) => {
                  if (m === "highlight") {
                    setHoveredNode(null);
                    return "normal";
                  }
                  return "highlight";
                });
              }}
              style={{
                background: highlightMode ? theme.palette.primary.main : undefined,
                color: highlightMode ? theme.palette.primary.contrastText : undefined,
              }}
            >
              <MaterialSymbol icon="highlight" size={18} />
            </ControlButton>
            <ControlButton
              title={t("dependency.expandMode")}
              onClick={() => {
                setMode((m) => {
                  if (m === "expand") {
                    if (onExpandReset) onExpandReset();
                    return "normal";
                  }
                  return "expand";
                });
              }}
              style={{
                background: expandMode ? theme.palette.primary.main : undefined,
                color: expandMode ? theme.palette.primary.contrastText : undefined,
              }}
            >
              <MaterialSymbol icon="alt_route" size={18} />
            </ControlButton>
            {onNodeReveal && (
              <>
                <ControlButton
                  title={t("dependency.revealParentsMode")}
                  onClick={() => {
                    // Toggling off only stops click-to-reveal — revealed cards
                    // stay so parents + children can be layered in one view.
                    // They clear on re-center (see consumer center-change reset).
                    setMode((m) => (m === "parents" ? "normal" : "parents"));
                  }}
                  style={{
                    background: parentsMode ? theme.palette.primary.main : undefined,
                    color: parentsMode ? theme.palette.primary.contrastText : undefined,
                  }}
                >
                  <MaterialSymbol icon="move_up" size={18} />
                </ControlButton>
                <ControlButton
                  title={t("dependency.revealChildrenMode")}
                  onClick={() => {
                    setMode((m) => (m === "children" ? "normal" : "children"));
                  }}
                  style={{
                    background: childrenMode ? theme.palette.primary.main : undefined,
                    color: childrenMode ? theme.palette.primary.contrastText : undefined,
                  }}
                >
                  <MaterialSymbol icon="move_down" size={18} />
                </ControlButton>
              </>
            )}
          </Controls>
        </ReactFlow>
      </Box>
      <Box sx={{ px: 1.5, py: 0.75, textAlign: "right" }}>
        <Chip
          size="small"
          label={t("dependency.stats", {
            nodes: nodes.length,
            relations: edges.length,
          })}
          variant="outlined"
        />
      </Box>

      {/* Export menu */}
      <Menu
        anchorEl={exportAnchor}
        open={Boolean(exportAnchor)}
        onClose={() => setExportAnchor(null)}
        container={isFullscreen ? containerRef.current : undefined}
      >
        <MenuItem onClick={() => exportImage("png")}>
          <ListItemIcon>
            <MaterialSymbol icon="image" size={18} />
          </ListItemIcon>
          <ListItemText>{t("dependency.exportPng")}</ListItemText>
        </MenuItem>
        <MenuItem onClick={() => exportImage("svg")}>
          <ListItemIcon>
            <MaterialSymbol icon="shape_line" size={18} />
          </ListItemIcon>
          <ListItemText>{t("dependency.exportSvg")}</ListItemText>
        </MenuItem>
      </Menu>

      {/* Create-diagram: the notation, then the aggregated-view caveat, then
          the name. Every direct child is a MenuItem, so MenuList keeps focus. */}
      <Menu
        anchorEl={createMenuAnchor}
        open={Boolean(createMenuAnchor)}
        onClose={() => setCreateMenuAnchor(null)}
        container={isFullscreen ? containerRef.current : undefined}
      >
        <MenuItem onClick={() => openCreateDialog("standard")}>
          <ListItemIcon>
            <MaterialSymbol icon="account_tree" size={18} />
          </ListItemIcon>
          <ListItemText>{t("dependency.createDiagramStandard")}</ListItemText>
        </MenuItem>
        <MenuItem onClick={() => openCreateDialog("archimate")}>
          <ListItemIcon>
            <MaterialSymbol icon="schema" size={18} />
          </ListItemIcon>
          <ListItemText>{t("dependency.createDiagramArchimate")}</ListItemText>
        </MenuItem>
      </Menu>

      <LdvExportAggregatedDialog
        open={createConfirmOpen}
        onClose={() => setCreateConfirmOpen(false)}
        onContinue={openCreateNameDialog}
        container={isFullscreen ? containerRef.current : undefined}
      />
      <Dialog
        open={createOpen}
        onClose={() => !creating && setCreateOpen(false)}
        maxWidth="xs"
        fullWidth
        disableRestoreFocus
        container={isFullscreen ? containerRef.current : undefined}
      >
        <DialogTitle>{t("dependency.createDiagramTitle")}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {createNotation === "archimate"
              ? t("dependency.createDiagramHintArchimate")
              : t("dependency.createDiagramHint")}
          </Typography>
          <TextField
            autoFocus
            fullWidth
            size="small"
            label={t("dependency.createDiagramNameLabel")}
            value={createName}
            onChange={(e) => setCreateName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitCreateDiagram();
            }}
            error={createError}
            helperText={createError ? t("dependency.createDiagramError") : undefined}
            disabled={creating}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)} disabled={creating}>
            {t("common:actions.cancel")}
          </Button>
          <Button
            variant="contained"
            onClick={submitCreateDiagram}
            disabled={creating || !createName.trim()}
            startIcon={creating ? <CircularProgress size={16} color="inherit" /> : undefined}
          >
            {t("dependency.createDiagramSubmit")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* View options — everything that does NOT change the text printed on a
          card. What a card says lives in the Show-on-card button instead, so no
          setting has two controls. These four are the ones carrying a hint
          caption, which a one-line tick row cannot host. */}
      <Popover
        anchorEl={settingsAnchor}
        open={Boolean(settingsAnchor)}
        onClose={() => setSettingsAnchor(null)}
        container={isFullscreen ? containerRef.current : undefined}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { p: 2, width: 320, maxWidth: "90vw" } } }}
      >
        <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5 }}>
          {t("dependency.viewSettings")}
        </Typography>
        {/* First: the notation decides what a card and a line ARE on screen,
            and everything below says how they are drawn within it. A union,
            so like Line style it cannot join the run of switch rows. */}
        <LdvNotationSelect
          value={settings.notation}
          onChange={(notation) => updateSettings({ notation })}
        />
        {(
          [
            {
              group: "cards",
              key: "showCardLogos",
              label: t("dependency.showCardLogos"),
              hint: t("dependency.showCardLogosHint"),
            },
            {
              group: "cards",
              key: "showHierarchyMarkers",
              label: t("dependency.showHierarchyMarkers"),
              hint: t("dependency.showHierarchyMarkersHint"),
            },
            {
              group: "cards",
              key: "showEndOfLife",
              label: t("dependency.showEndOfLife"),
              hint: t("dependency.showEndOfLifeHint"),
            },
            {
              group: "relations",
              key: "showRelationLabels",
              label: t("dependency.showRelationLabels"),
              hint: t("dependency.showRelationLabelsHint"),
            },
            {
              group: "relations",
              key: "showRelationValues",
              label: t("dependency.showRelationValues"),
              hint: t("dependency.showRelationValuesHint"),
            },
          ] as const
        ).map((row, i, rows) => (
          <Box key={row.key}>
            {/* Heading whenever the group changes — the switches split into
                what applies to a card and what applies to a relation, which
                read as one undifferentiated run without it. */}
            {(i === 0 || rows[i - 1].group !== row.group) && (
              <>
                <MenuSectionHeader
                  px={0}
                  icon={row.group === "relations" ? "linear_scale" : "credit_card"}
                  label={
                    row.group === "relations"
                      ? t("dependency.groupRelations")
                      : t("dependency.groupCards")
                  }
                />
                {/* First in the Relations group: it decides what a line IS —
                    one relation, or a merged connector standing for many — and
                    the switches below then say how that line is drawn. A union,
                    so like Line style it cannot join the run of switch rows. */}
                {row.group === "relations" && (
                  <LdvAggregateSelect
                    value={settings.aggregateBy}
                    onChange={(aggregateBy) => updateSettings({ aggregateBy })}
                  />
                )}
              </>
            )}
          <Box
            sx={{
              display: "flex",
              alignItems: "hint" in row && row.hint ? "flex-start" : "center",
              justifyContent: "space-between",
              gap: 2,
              py: 0.5,
            }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2">{row.label}</Typography>
              {"hint" in row && row.hint && (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ display: "block", lineHeight: 1.35, mt: 0.25 }}
                >
                  {row.hint}
                </Typography>
              )}
            </Box>
            <Switch
              size="small"
              checked={settings[row.key]}
              onChange={(e) => updateSettings({ [row.key]: e.target.checked })}
              inputProps={{ "aria-label": row.label }}
              sx={{ flexShrink: 0, mt: "hint" in row && row.hint ? "2px" : 0 }}
            />
          </Box>
          </Box>
        ))}
        {/* Line style is a union, not a boolean, so it cannot join the switch
            rows above. It sits last in the Relations group: it describes how a
            relation is drawn, next to what a relation says. */}
        <LdvLineStyleSelect
          value={settings.edgeLineStyle}
          onChange={(edgeLineStyle) => updateSettings({ edgeLineStyle })}
          archimate={settings.notation === "archimate"}
        />
      </Popover>
    </Paper>
    </LdvObstaclesContext.Provider>
  );
}

/* ------------------------------------------------------------------ */
/*  Exported wrapper with ReactFlowProvider                            */
/* ------------------------------------------------------------------ */

export default function LayeredDependencyView(props: Props) {
  return (
    <ReactFlowProvider>
      <LayeredDependencyInner {...props} />
    </ReactFlowProvider>
  );
}
