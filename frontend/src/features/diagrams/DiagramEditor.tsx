import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useParams, useNavigate, Navigate } from "react-router";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import IconButton from "@mui/material/IconButton";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Snackbar from "@mui/material/Snackbar";
import Badge from "@mui/material/Badge";
import Button from "@mui/material/Button";
import Tooltip from "@mui/material/Tooltip";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogActions from "@mui/material/DialogActions";
import MaterialSymbol from "@/components/MaterialSymbol";
import { alpha } from "@mui/material/styles";
import { DEFAULT_LAYER_COLOR, WARNING_STRONG_COLOR } from "@/theme/tokens";
import { api } from "@/api/client";
import { fetchCardsByIds } from "@/api/cardsByIds";
import InsertCardsDialog from "./InsertCardsDialog";
import type { PickedCard } from "@/components/CardMultiPicker";
import CreateOnDiagramDialog from "./CreateOnDiagramDialog";
import RelationPickerDialog from "./RelationPickerDialog";
import type { EdgeEndpoints } from "./RelationPickerDialog";
import DiagramSyncPanel from "./DiagramSyncPanel";
import type { PendingCard, PendingRelation } from "./DiagramSyncPanel";
import { composeCardLogoImage } from "./cardLogoImage";
import { cardLogoUrl } from "@/components/CardLogoAvatar";
import { diffStaleItems, fetchInventoryState } from "./staleCheck";
import type { StaleItem } from "./staleCheck";
import {
  buildCardCellData,
  insertCardIntoGraph,
  getVisibleCenter,
  addExpandOverlay,
  addResyncOverlay,
  addChevronOverlay,
  expandCardGroupAt,
  collapseCardGroup,
  captureGroupChildLayout,
  detailRowsHeight,
  getGroupChildCardIds,
  getGroupChildRelationIds,
  isGroupExpanded,
  refreshCardOverlays,
  insertPendingCard,
  stampEdgeAsRelation,
  markCellSynced,
  markEdgeSynced,
  updateCellLabel,
  applyEdgeFlowDirection,
  removeDiagramCell,
  scanDiagramItems,
  scanSyncedRelationEdges,
  attachCellLifecycleListeners,
  attachParentChangeListener,
  scanForDuplicateCells,
  collectExistingCardCellIds,
  collectExistingEdgeRelations,
  collectLiveEdgeCellIds,
  collectLiveCellIds,
  removeEdgeCellsByIds,
  describeEdgeEndpoints,
  extractCardCellIdsFromXml,
  extractEdgeRelationsFromXml,
  restoreRemovedEdge,
  revertParentChange,
  dedupClonedCell,
  unlinkCell,
  relinkCell,
  getCellLabel,
  convertShapeToPendingCard,
  convertShapeToContainer,
  drillDownInto,
  resolveMenuCardCell,
  fitMenuToBand,
  visibleBand,
  enableMenuTouchScroll,
  rollUpInto,
  isInsideContainer,
  findExistingCardCellId,
  getNestedCardIds,
  applyViewToGraph,
  setRelationLabelsHidden,
  applyCardTypeIcons,
  applyDiagramNotation,
  applyCardLogos,
  applyCardLabels,
  attachCardLabelEditListener,
  attachCardResizeListener,
  logoKey,
  logoLookupFor,
  readCardCellBoxes,
  readCardName,
  readFlowDirection,
  restyleRelationEdge,
  readEdgeArchimate,
  edgeDirectionFromMarkers,
  withRelationLabelHidden,
} from "./drawio-shapes";
import type {
  CardLogoLookup,
  CardLook,
  HierarchyChild,
  ParentChangeEvent,
  PendingParentChange,
  ResolvedRelationMeta,
} from "./drawio-shapes";
import type {
  CardDetailLine,
  ChildLayout,
  ExpandChildData,
  RelationEdgeArchimate,
  RelationFlowDirection,
  RemovedRelationTombstone,
} from "./drawio-shapes";
import {
  drawnEdgeIncoming,
  edgeIncoming,
  groupRelationsByOtherCard,
  relationsInEffect,
} from "./expandChildren";
import {
  applyMemory,
  forgetChildStyles,
  hasDeletions,
  recordCollapse,
  recordExpansion,
} from "./groupMemory";
import type { GroupMemory } from "./groupMemory";
import { relationCreatePayload } from "./relationSync";
import { isPartialDraft, isRestorableDraft, pageCount, pageModelXml } from "./diagramDraft";
import {
  cardTypeArchimateLook,
  readDiagramNotation,
  relationArchimate,
  relationLabelHidden,
  stripNotationLib,
  withNotationLib,
  type ArchimateCellLook,
} from "./notation";
import { cardCreatePayload } from "./cardSync";
import ExpandMenu from "./ExpandMenu";
import DiagramVersionsDialog from "./DiagramVersionsDialog";
import { editorOwnedWrite } from "./editorOwnedWrite";
import { DRAWIO_BASE_URL, drawioOrigin, isEditorMessage } from "./drawioMessages";
import type { ExpandMenuPick, ExpandMenuTarget } from "./ExpandMenu";
import ColorBySelector from "./ColorBySelector";
import ShowOnCardSelector from "@/components/cardDisplay/ShowOnCardSelector";
import {
  buildColorMap,
  colorKeyForCard,
  describeView,
  normaliseViewSource,
  buildLegend,
  type ViewResolvers,
  type ViewSource,
} from "./viewSource";
import type { LegendSection } from "./DiagramViewLegend";
import DiagramViewLegend from "./DiagramViewLegend";
import { reseedSideTables } from "./pageSideTables";
import CardDetailSidePanel from "@/components/CardDetailSidePanel";
import { useMetamodel } from "@/hooks/useMetamodel";
import { runsAgainstType } from "@/lib/relationSort";
import { usePageSubject } from "@/hooks/usePageTitle";
import { useLatestRequest, type RequestCtx } from "@/hooks/useLatestRequest";
import {
  relationLabel,
  useFieldLabel,
  useOptionLabel,
  useTypeLabel,
} from "@/hooks/useResolveLabel";
import {
  aliasLine,
  buildFieldCatalog,
  DEFAULT_CARD_LABELS,
  showsCardLogos,
  EMPTY_VALUE,
  formatFieldValue,
  hasCardLabelLines,
  type CardLabelSettings,
} from "@/lib/cardDisplayFields";
import { useCardSubtypeLabel } from "@/hooks/useCardSubtypeLabel";
import { useAuthContext } from "@/hooks/AuthContext";
import type { Card, CardType, DiagramNotation, Relation, RelationType } from "@/types";
import {
  flowDirectionBadge,
  type RelationAttributes,
} from "@/features/cards/sections/RelationAttributesEditor";

/**
 * A relation's flow direction, but only when its relation type actually
 * declares the `flowDirection` attribute — the same gate the Card Detail
 * badge uses, so the canvas and the card can never disagree about whether an
 * Application provides or consumes an Interface. Returns undefined when the
 * type has no such attribute or the value was never set, which is exactly the
 * "fall back to the relation's own direction" case.
 */
function relationFlowFor(
  rt: RelationType | undefined,
  attributes?: RelationAttributes,
): RelationFlowDirection | undefined {
  return flowDirectionBadge(rt, attributes)?.value;
}

/* ------------------------------------------------------------------ */
/*  DrawIO configuration                                               */
/* ------------------------------------------------------------------ */

// Default set of enabled Draw.io "More Shapes" libraries for a user who has
// never customised them. Once a user enables "Remember this setting" in the
// More Shapes dialog, their selection is persisted to
// `user.ui_preferences.diagram_libraries` and restored here instead (see
// buildDrawioUrlParams / the `librariesChanged` message handler). We drive the
// `libs` param ourselves because the embed-mode editor re-seeds the sidebar
// from this URL param on every load, overriding Draw.io's own persistence.
export const DEFAULT_DIAGRAM_LIBS = "general;uml;c4;azure;sap";

/** Resolve the Draw.io `libs` param value from a user's remembered library
 *  list, falling back to the default set when nothing has been saved. */
export function resolveDiagramLibs(saved?: string[] | null): string {
  return saved && saved.length ? saved.join(";") : DEFAULT_DIAGRAM_LIBS;
}

function buildDrawioUrlParams(libs: string): string {
  return new URLSearchParams({
    embed: "1",
    proto: "json",
    spin: "1",
    modified: "unsavedChanges",
    saveAndExit: "1",
    noSaveBtn: "0",
    noExitBtn: "0",
    libs,
  }).toString();
}

const EMPTY_DIAGRAM =
  '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel>';

/**
 * Is a relation line's verb hidden? The diagram's own choice, or always for a
 * line DRAWN as an ArchiMate relationship (its stamp, `readEdgeArchimate`) on an
 * ArchiMate diagram. Decided from how the line is drawn, never from its relation
 * type's current mapping: a mapping changed since, or a line the notation action
 * left as it was, would otherwise lose (or keep) its verb wrongly.
 */
function verbHiddenAsDrawn(diagramHides: boolean, notation: DiagramNotation, style: string): boolean {
  return relationLabelHidden(
    diagramHides,
    notation === "archimate" && readEdgeArchimate(style) !== undefined,
  );
}

/** Two drawings of a line: the same ArchiMate relationship and inverse flag,
 *  or both the standard line (undefined). */
function sameEdgeDrawing(a?: RelationEdgeArchimate, b?: RelationEdgeArchimate): boolean {
  if (!a || !b) return !a && !b;
  return a.relationship === b.relationship && !!a.inverse === !!b.inverse;
}

/** A More-menu item's explanation under its label: wraps (a MenuItem does not). */
const MENU_HINT_SX = { whiteSpace: "normal", maxWidth: 320 } as const;

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface DiagramData {
  id: string;
  name: string;
  type: string;
  data: {
    xml?: string;
    thumbnail?: string;
    view?: ViewSource;
    /** Attributes rendered as detail lines under each card name. Rides with
     *  the diagram like `view` does, so every reader sees the same shapes. */
    cardLabels?: CardLabelSettings;
    /** Relation verbs hidden on this diagram (display-only, see
     *  setRelationLabelsHidden). Rides with the diagram so the viewer
     *  and any published embed match what the author arranged. */
    hideRelationLabels?: boolean;
    /** How cards are drawn: house style or ArchiMate shapes. Read as
     *  `notation ?? "standard"` (`readDiagramNotation`); chosen in the New
     *  Diagram dialog or changed by the editor's notation actions. */
    notation?: DiagramNotation;
  };
}

interface DrawIOMessage {
  event:
    | "init"
    | "save"
    | "exit"
    | "export"
    | "configure"
    | "librariesChanged"
    | "insertCard"
    | "createCard"
    | "edgeConnected"
    | "cardClicked"
    | "unlinkCell"
    | "relinkCell"
    | "convertCell"
    | "containerizeCell"
    | "detachCell"
    | "popupMenu";
  xml?: string;
  data?: string;
  libraries?: string;
  modified?: boolean;
  exit?: boolean;
  x?: number;
  y?: number;
  cardId?: string;
  cellId?: string;
  /** `popupMenu` only: whether DrawIO's right-click menu is now open. */
  open?: boolean;
  edgeCellId?: string;
  sourceCardId?: string;
  targetCardId?: string;
  sourceType?: string;
  targetType?: string;
  sourceName?: string;
  targetName?: string;
  sourceColor?: string;
  targetColor?: string;
}

/* ------------------------------------------------------------------ */
/*  Bootstrap: graph ref, context menu, edge interception              */
/* ------------------------------------------------------------------ */

function bootstrapDrawIO(iframe: HTMLIFrameElement) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const win = iframe.contentWindow as any;
    if (!win?.Draw?.loadPlugin) return;

    // Remove PWA manifest link so it doesn't trigger auth-proxy redirects
    // (e.g. Cloudflare Access) — browser manifest fetches omit cookies.
    const manifestLink = win.document.querySelector('link[rel="manifest"]');
    if (manifestLink) manifestLink.remove();

    // Everything below posts to this very page, so no other origin may read it.
    const ownOrigin = window.location.origin;

    win.Draw.loadPlugin((ui: Record<string, unknown>) => {
      /* ---------- Persist "Remember this setting" shape libraries ---------- */
      // Draw.io keeps the enabled "More Shapes" libraries on window.mxSettings.
      // In embed mode it does not reliably persist them itself, so we observe
      // the enabled set and post it to the parent, which saves it to the user
      // profile and restores it via the iframe `libs` param on the next open.
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const settings = win.mxSettings as any;
        const readLibs = (): string | null => {
          try {
            const libs = settings?.getLibraries?.();
            return typeof libs === "string" ? libs : null;
          } catch {
            return null;
          }
        };
        let lastLibs = readLibs();
        const postLibs = (libs: string) => {
          win.parent.postMessage(
            JSON.stringify({ event: "librariesChanged", libraries: libs }),
            ownOrigin,
          );
        };
        // Primary: mxSettings.save() is Draw.io's "persist settings" call,
        // fired when the user ticks "Remember this setting" and clicks Apply.
        if (
          settings &&
          typeof settings.save === "function" &&
          !settings.__turboLibsHooked
        ) {
          settings.__turboLibsHooked = true;
          const origSave = settings.save;
          settings.save = function (...args: unknown[]) {
            const r = origSave.apply(this, args);
            const libs = readLibs();
            if (libs != null && libs !== lastLibs) {
              lastLibs = libs;
              postLibs(libs);
            }
            return r;
          };
        }
        // Fallback: poll the enabled set for embed builds where save() is a
        // no-op. Cheap string compare; auto-stops after 10 minutes.
        const pollId = win.setInterval(() => {
          const libs = readLibs();
          if (libs != null && libs !== lastLibs) {
            lastLibs = libs;
            postLibs(libs);
          }
        }, 3000);
        win.setTimeout(() => win.clearInterval(pollId), 600000);
      } catch {
        // mxSettings unavailable — non-fatal.
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const editor = ui.editor as any;
      const graph = editor?.graph;
      if (graph) {
        win.__turboGraph = graph;
        // The editor UI itself: the local draft is written from its whole-file
        // serialiser (every page, not just the model on screen) and only while
        // its `editor.modified` flag says there are unsaved changes.
        win.__turboUi = ui;
        // Make sure mxGraph re-parents card cells when the user drops
        // them onto a swimlane container. DrawIO loads with defaults
        // that don't always enable this — without it, drag-into-
        // container has no effect on the model and our parent-change
        // listener never fires.
        try {
          graph.swimlaneNesting = true;
          graph.dropEnabled = true;
          // IMPORTANT: extendParents must stay OFF on move, otherwise
          // mxGraph silently grows the container to follow any cell
          // dragged toward its edge — which defeats the position-based
          // drag-out safety net (the cell stays "inside" the now-
          // bigger parent). drillDownInto / rollUpInto already size
          // their containers up-front to fit the children they insert,
          // so we don't need extendParents for that path either.
          if (typeof graph.setExtendParents === "function") {
            graph.setExtendParents(false);
          }
          if (typeof graph.setExtendParentsOnAdd === "function") {
            // Programmatic adds (drillDownInto / rollUpInto) call
            // graph.resizeCell themselves, so leave this OFF as well
            // to keep the container's bounds stable.
            graph.setExtendParentsOnAdd(false);
          }
          // Force-enable drag-out-of-parent. DrawIO's default
          // mxGraphHandler.shouldRemoveCellsFromParent returns false for
          // edges and is sometimes overridden to false outright, which
          // means dragging a child OUT of a swimlane just translates it
          // without re-parenting — no model change, no listener fire.
          // We restore the documented mxGraph default: when the drop
          // lands outside the parent's bounding box, the cell is
          // re-parented to the graph's default parent.
          if (graph.graphHandler) {
            graph.graphHandler.removeCellsFromParent = true;
            graph.graphHandler.shouldRemoveCellsFromParent = function (
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              parent: any,
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              _cells: any[],
              evt: MouseEvent,
            ) {
              if (!parent || !this.graph.getModel().isVertex(parent))
                return false;
              const pState = this.graph.view.getState(parent);
              if (!pState) return false;
              const pt = win.mxUtils.convertPoint(
                this.graph.container,
                win.mxEvent.getClientX(evt),
                win.mxEvent.getClientY(evt),
              );
              return !win.mxUtils.contains(pState, pt.x, pt.y);
            };
          }
        } catch {
          // Defensive: some DrawIO versions don't expose every setter.
        }
      }

      /* ---------- Right-click context menu ---------- */
      // Fit the menu to the visible screen before DrawIO positions it, so a
      // menu taller than a tablet in landscape scrolls instead of being
      // cropped (see visibleBand / fitMenuToBand). The host is told when it opens and
      // closes: the colour legend floats over the canvas in the parent page
      // and would otherwise cover the menu's last rows.
      const popupHandler = graph.popupMenuHandler;
      if (popupHandler && typeof popupHandler.showMenu === "function") {
        const origShowMenu = popupHandler.showMenu;
        popupHandler.showMenu = function (...args: unknown[]) {
          fitMenuToBand(this.div, visibleBand(win), 8, false);
          enableMenuTouchScroll(this.div);
          win.parent.postMessage(JSON.stringify({ event: "popupMenu", open: true }), ownOrigin);
          const result = origShowMenu.apply(this, args);
          // DrawIO fits the menu to the frame in a deferred callback; this one
          // is queued after it, so the on-screen band gets the last word.
          win.setTimeout(() => fitMenuToBand(this.div, visibleBand(win)), 0);
          return result;
        };
      }
      if (popupHandler && typeof popupHandler.hideMenu === "function") {
        const origHideMenu = popupHandler.hideMenu;
        popupHandler.hideMenu = function (...args: unknown[]) {
          win.parent.postMessage(JSON.stringify({ event: "popupMenu", open: false }), ownOrigin);
          return origHideMenu.apply(this, args);
        };
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const menus = ui.menus as any;
      if (menus?.createPopupMenu) {
        const origFactory = menus.createPopupMenu;
        menus.createPopupMenu = function (
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          menu: any,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          cell: any,
          evt: MouseEvent,
        ) {
          origFactory.apply(this, arguments);
          menu.addSeparator();

          const mxEvent = win.mxEvent;
          const container = graph.container;
          const offset = container.getBoundingClientRect();
          const s = graph.view.scale;
          const tr = graph.view.translate;
          const gx = Math.round(
            (mxEvent.getClientX(evt) - offset.left + container.scrollLeft) / s -
              tr.x,
          );
          const gy = Math.round(
            (mxEvent.getClientY(evt) - offset.top + container.scrollTop) / s -
              tr.y,
          );

          // If the right-click landed on (or inside) a card cell, surface
          // the card-details shortcut — including the open body of a
          // drilled-down container, which DrawIO does not hit-test.
          const cardCell = resolveMenuCardCell(cell, () =>
            graph.getSwimlaneAt(
              mxEvent.getClientX(evt) - offset.left + container.scrollLeft,
              mxEvent.getClientY(evt) - offset.top + container.scrollTop,
            ),
          );
          const cardId = cardCell?.value?.getAttribute?.("cardId");
          const isPending = cardCell?.value?.getAttribute?.("pending") === "1";
          const isSyncedCard =
            !!cardId && !isPending && !cardId.startsWith("pending-");
          const isVertex = cell && !cell.edge;
          const hasNoCardId = isVertex && !cardId;

          // Only synced cards can be looked up in the inventory \u2014 pending
          // cells reference a temp id that the backend doesn't know about.
          if (isSyncedCard) {
            menu.addItem("View Card Details\u2026", null, () => {
              win.parent.postMessage(
                JSON.stringify({ event: "cardClicked", cardId }),
                ownOrigin,
              );
            });
          }
          if (isSyncedCard && cardCell) {
            menu.addItem("Change Linked Card\u2026", null, () => {
              win.parent.postMessage(
                JSON.stringify({ event: "relinkCell", cellId: cardCell.id }),
                ownOrigin,
              );
            });
            menu.addItem("Unlink Card", null, () => {
              win.parent.postMessage(
                JSON.stringify({ event: "unlinkCell", cellId: cardCell.id }),
                ownOrigin,
              );
            });
            // Move-out-of-container: only show when this cell is
            // currently nested inside another vertex (i.e. lives in a
            // drilled-down / rolled-up container). DrawIO drag-out
            // detection is unreliable so this is a guaranteed UX path
            // to fire the detach confirmation dialog.
            const parent = cardCell.parent;
            const parentIsContainer =
              parent &&
              parent.value?.getAttribute &&
              parent !== graph.getDefaultParent() &&
              typeof parent.getId === "function" &&
              parent.getId() !== "0" &&
              parent.getId() !== "1";
            if (parentIsContainer) {
              menu.addItem("Move out of container", null, () => {
                win.parent.postMessage(
                  JSON.stringify({ event: "detachCell", cellId: cardCell.id }),
                  ownOrigin,
                );
              });
            }
          }
          if (hasNoCardId && cell) {
            menu.addItem("Link to Existing Card\u2026", null, () => {
              win.parent.postMessage(
                JSON.stringify({ event: "relinkCell", cellId: cell.id }),
                ownOrigin,
              );
            });
            menu.addItem("Convert to Card\u2026", null, () => {
              win.parent.postMessage(
                JSON.stringify({ event: "convertCell", cellId: cell.id }),
                ownOrigin,
              );
            });
            menu.addItem("Convert to Container", null, () => {
              win.parent.postMessage(
                JSON.stringify({ event: "containerizeCell", cellId: cell.id }),
                ownOrigin,
              );
            });
          }
          if (isSyncedCard && cardCell) {
            menu.addItem("Convert to Container", null, () => {
              win.parent.postMessage(
                JSON.stringify({
                  event: "containerizeCell",
                  cellId: cardCell.id,
                }),
                ownOrigin,
              );
            });
          }
          if (cardId || hasNoCardId) menu.addSeparator();

          menu.addItem("Insert Existing Card\u2026", null, () => {
            win.parent.postMessage(
              JSON.stringify({ event: "insertCard", x: gx, y: gy }),
              ownOrigin,
            );
          });

          menu.addItem("Create New Card\u2026", null, () => {
            win.parent.postMessage(
              JSON.stringify({ event: "createCard", x: gx, y: gy }),
              ownOrigin,
            );
          });
        };
      }

      /* ---------- Edge connection interception ---------- */
      const connHandler = graph.connectionHandler;
      if (connHandler) {
        connHandler.addListener(
          win.mxEvent.CONNECT,
          function (
            _sender: unknown,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            evt: any,
          ) {
            const edge = evt.getProperty("cell");
            if (!edge) return;

            const model = graph.getModel();
            const src = model.getTerminal(edge, true);
            const tgt = model.getTerminal(edge, false);
            if (!src || !tgt) return;

            const srcFsId = src.value?.getAttribute?.("cardId");
            const tgtFsId = tgt.value?.getAttribute?.("cardId");
            const srcType = src.value?.getAttribute?.("cardType");
            const tgtType = tgt.value?.getAttribute?.("cardType");

            if (srcFsId && tgtFsId && srcType && tgtType) {
              // Resolve colors via stored style (fillColor)
              const srcStyle = model.getStyle(src) || "";
              const tgtStyle = model.getStyle(tgt) || "";
              const pick = (s: string) => {
                const m = /fillColor=([^;]+)/.exec(s);
                return m ? m[1] : DEFAULT_LAYER_COLOR;
              };

              win.parent.postMessage(
                JSON.stringify({
                  event: "edgeConnected",
                  edgeCellId: edge.id,
                  sourceCardId: srcFsId,
                  targetCardId: tgtFsId,
                  sourceType: srcType,
                  targetType: tgtType,
                  sourceName: readCardName(src.value),
                  targetName: readCardName(tgt.value),
                  sourceColor: pick(srcStyle),
                  targetColor: pick(tgtStyle),
                }),
                ownOrigin,
              );
            }
          },
        );
      }
    });
  } catch {
    // Cross-origin or editor not ready
  }
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

/**
 * The route element. A restore from the version history sends the editor back
 * through its normal load path by remounting it (a new `key`), rather than
 * hand-patching the canvas, its refs and the DrawIO frame; the notice that the
 * restore happened lives here so it survives the remount.
 */
export default function DiagramEditor() {
  const { t } = useTranslation("diagrams");
  const { id } = useParams<{ id: string }>();
  const [epoch, setEpoch] = useState(0);
  const [restoredNotice, setRestoredNotice] = useState("");
  const onVersionRestored = useCallback(
    (version: number) => {
      setRestoredNotice(t("versions.restored", { version }));
      setEpoch((e) => e + 1);
    },
    [t],
  );
  return (
    <>
      <DiagramEditorView key={`${id ?? ""}:${epoch}`} onVersionRestored={onVersionRestored} />
      <Snackbar
        open={!!restoredNotice}
        autoHideDuration={4000}
        onClose={() => setRestoredNotice("")}
        message={restoredNotice}
      />
    </>
  );
}

function DiagramEditorView({
  onVersionRestored,
}: {
  /** A version was restored on the server: reload the editor from it. */
  onVersionRestored: (version: number) => void;
}) {
  const { t, i18n } = useTranslation(["diagrams", "common"]);
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, refreshUser } = useAuthContext();
  // Build the Draw.io `libs` param ONCE at mount from the user's remembered
  // libraries. Deliberately a lazy initial state (not reactive): persisting a
  // change calls refreshUser(), which mutates `user.ui_preferences` — if the
  // iframe `src` tracked that, the editor would reload mid-session. The freshly
  // saved value is picked up on the next editor open instead.
  const [libsParam] = useState(() =>
    resolveDiagramLibs(user?.ui_preferences?.diagram_libraries),
  );
  // Last value we persisted (or loaded), to skip redundant PATCHes when the
  // `librariesChanged` watcher re-fires with an unchanged set.
  const lastPersistedLibsRef = useRef<string>(libsParam);
  // What the iframe actually opens with: the user's set plus the ArchiMate 4
  // library on an ArchiMate-notation diagram. Fixed when the diagram loads (the
  // iframe only mounts after that) so applying a notation later never reloads
  // the editor, and never written back to the user's preference.
  const [drawioLibs, setDrawioLibs] = useState(libsParam);
  const drawioLibsRef = useRef(libsParam);
  drawioLibsRef.current = drawioLibs;
  const canManage = useMemo(() => {
    const perms = user?.permissions;
    if (!perms) return false;
    return !!perms["*"] || !!perms["diagrams.manage"];
  }, [user?.permissions]);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [diagram, setDiagram] = useState<DiagramData | null>(null);
  usePageSubject(diagram?.name);
  // Effects that must run once per diagram open key on the id, never the
  // diagram object — `saveDiagram` calls `setDiagram`, so an object dep
  // re-fires after every save (discussion #905).
  const diagramId = diagram?.id;
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [snackMsg, setSnackMsg] = useState("");
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);

  // Metamodel
  const { types: fsTypes, relationTypes, loading: metamodelLoading } = useMetamodel();
  // The notation actions redraw from the card types: without them every card
  // would read as unmapped and turn into a standard box. Built-in card types
  // can be hidden, never deleted, so a finished load with none means it
  // failed. Relation types are not required — every one may be hidden, and a
  // line of a type that is not loaded follows its own rules.
  const metamodelReady = !metamodelLoading && fsTypes.length > 0;
  const metamodelReadyRef = useRef(metamodelReady);
  metamodelReadyRef.current = metamodelReady;
  const typeLabel = useTypeLabel();
  const fieldLabel = useFieldLabel();
  const optionLabel = useOptionLabel();
  const subtypeLabel = useCardSubtypeLabel();
  /** Label resolvers the pure colour helpers need. */
  const viewResolvers = useMemo<ViewResolvers>(
    () => ({ typeLabel, fieldLabel, optionLabel, t }),
    [typeLabel, fieldLabel, optionLabel, t],
  );
  /** Serialises overlapping colour passes. Without it the loser's restore can
   *  land after the winner's paint and strip its stamps — ticking several rules
   *  quickly is enough to hit it (#882 pattern). */
  const viewReq = useLatestRequest();
  const fsTypesRef = useRef(fsTypes);
  fsTypesRef.current = fsTypes;
  const relTypesRef = useRef(relationTypes);
  relTypesRef.current = relationTypes;

  // Refs
  const pendingSaveXmlRef = useRef<string | null>(null);
  // DrawIO's "Save & Exit" button fires a `save` event with `exit: true` (not an
  // `exit` event). Remember the request across the async save → export chain so we
  // can navigate away once the diagram is persisted.
  const exitAfterSaveRef = useRef(false);
  const contextInsertPosRef = useRef<{ x: number; y: number } | null>(null);

  // What each expanded group remembers between one expansion and the next:
  // the children the user removed (so they stay removed) and where they put
  // each one (so it comes back there). See `groupMemory.ts`. A ref, so it does
  // not survive a reload.
  const groupMemoryRef = useRef<Map<string, GroupMemory>>(new Map());
  // Layout each group's children had immediately after we expanded them.
  // Compared against the live layout at collapse time to tell "the user
  // arranged this" apart from "nothing has been touched", so the confirmation
  // only interrupts when there is actually work to lose.
  const pristineChildLayoutRef = useRef<Map<string, Map<string, ChildLayout>>>(
    new Map(),
  );
  // Pending collapse awaiting the user's answer.
  const [collapseConfirm, setCollapseConfirm] = useState<{
    cellId: string;
    cardId: string;
    count: number;
  } | null>(null);

  // Set of cellIds we deliberately inserted ourselves. Drives the
  // copy/paste dedup: anything in the model with a cardId attribute but a
  // cellId we don't recognise must have come in via DrawIO's clipboard.
  const registeredCellIdsRef = useRef<Set<string>>(new Set());
  const registerCellId = useCallback((cellId: string) => {
    registeredCellIdsRef.current.add(cellId);
  }, []);

  // Set true while we're INTENTIONALLY re-parenting cells in code
  // (rollUpInto, drillDownInto, etc.). The diff-based parent-change
  // listener can't tell our own model.add() apart from a user drag,
  // so we explicitly suppress it during these helpers — otherwise
  // every roll-up would prompt "Add «card» as a child of «container»?"
  // for the cell we just re-parented into the new container ourselves.
  const suppressHierarchyEventsRef = useRef(false);

  /** Run an mxGraph mutation while suppressing the parent-change
   *  dialog. Clears the suppression on the next tick so the safety-net
   *  mouseup diff (which uses setTimeout(0)) still sees it. */
  const withSuppressedHierarchy = useCallback(<T,>(fn: () => T): T => {
    suppressHierarchyEventsRef.current = true;
    try {
      return fn();
    } finally {
      // 50 ms is conservative — long enough to cover the mouseup
      // safety net and any deferred re-emission, short enough that a
      // real drag immediately after a programmatic re-parent isn't
      // missed.
      window.setTimeout(() => {
        suppressHierarchyEventsRef.current = false;
      }, 50);
    }
  }, []);
  const edgeRelationMapRef = useRef<Map<string, ResolvedRelationMeta>>(
    new Map(),
  );
  const registerEdgeRelation = useCallback(
    (edgeCellId: string, meta: ResolvedRelationMeta) => {
      edgeRelationMapRef.current.set(edgeCellId, meta);
    },
    [],
  );

  // Dialog states
  const [pickerOpen, setPickerOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [relPickerOpen, setRelPickerOpen] = useState(false);
  const pendingEdgeRef = useRef<EdgeEndpoints | null>(null);
  // Attributes captured in the relation picker for not-yet-synced edges.
  // Keyed by edgeCellId, drained by handleSyncRel on backend creation.
  const pendingEdgeAttributesRef = useRef<Map<string, Record<string, unknown>>>(
    new Map(),
  );

  // Sync panel
  const [syncOpen, setSyncOpen] = useState(false);
  const [pendingCards, setPendingFS] = useState<PendingCard[]>([]);
  const [pendingRels, setPendingRels] = useState<PendingRelation[]>([]);
  const [staleItems, setStaleItems] = useState<StaleItem[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  // True once the DrawIO iframe has bootstrapped and the graph model is
  // populated — the gate for the automatic inventory-freshness check.
  const [drawioReady, setDrawioReady] = useState(false);
  // Edge cellIds we are about to remove ourselves because their relation
  // was deleted from the inventory. Both canvas-removal detection paths
  // (the live CELLS_REMOVED listener and the periodic side-table diff)
  // funnel into handleTombstones, which consumes entries from this set
  // instead of raising the "delete this relation?" dialog — the relation
  // is already gone server-side, there is nothing left to delete.
  const suppressedEdgeRemovalsRef = useRef<Set<string>>(new Set());

  // Relation-deletion tombstones — populated when the user removes a
  // synced relation edge on the canvas. Sync All issues DELETE /relations/{id}
  // for each entry. Card-cell removals are intentionally NOT tombstoned:
  // removing a card from the diagram is treated as a visual-only "I don't
  // want to see this here" gesture; archival happens from the Inventory page.
  const [pendingRelRemovals, setPendingRelRemovals] = useState<
    RemovedRelationTombstone[]
  >([]);

  // Phase 2 context-menu actions
  const [relinkTargetCellId, setRelinkTargetCellId] = useState<string | null>(
    null,
  );
  const [convertTargetCellId, setConvertTargetCellId] = useState<string | null>(
    null,
  );
  const [convertPrefillName, setConvertPrefillName] = useState<string>("");

  // Phase 3 — chevron expand menu
  const [expandMenuTarget, setExpandMenuTarget] =
    useState<ExpandMenuTarget | null>(null);

  // Relation-deletion confirmation queue. Each canvas-side edge removal
  // that carries a real relationId surfaces a "delete from inventory?"
  // dialog. Confirming queues the tombstone for the next sync; cancelling
  // re-inserts the edge in place via restoreRemovedEdge.
  const [deleteRelationQueue, setDeleteRelationQueue] = useState<
    RemovedRelationTombstone[]
  >([]);

  // Parent-change confirmation queue. Each time the user drags a card
  // INTO a container of the same card type (or OUT of one) we surface a
  // dialog so the user can confirm whether to persist the hierarchy
  // change to the backend. Confirming queues a `parent_id` PATCH for the
  // next Sync All; cancelling reverts the cell to its old parent.
  const [parentChangeQueue, setParentChangeQueue] = useState<
    PendingParentChange[]
  >([]);
  const [pendingParentChanges, setPendingParentChanges] = useState<
    PendingParentChange[]
  >([]);

  // Phase 5 — view perspectives (color cells by attribute)
  const [view, setView] = useState<ViewSource>({ kind: "card_type" });
  // Which attributes render as detail lines under each card name. Orthogonal
  // to `view` — one is what colours a shape, the other is what it says.
  const [cardLabels, setCardLabels] =
    useState<CardLabelSettings>(DEFAULT_CARD_LABELS);
  // Always-current line builder. A ref for the same reason
  // `hideRelationLabelsRef` is one: the insert callback is declared far above
  // the builder and doesn't re-create when the settings change, so a plain
  // closure capture would go stale.
  const detailLinesForCardRef = useRef<(card: PickedCard) => CardDetailLine[]>(
    () => [],
  );
  /** Re-run the display pass (colours + detail rows) over the whole canvas.
   *  A ref for the same staleness reason, and because every expand / drill-down
   *  / roll-up callback is declared long before `applyView` itself. */
  const applyViewRef = useRef<() => void>(() => {});
  const [viewLegendSections, setViewLegendSections] = useState<LegendSection[]>(
    [],
  );
  const [viewAppliedCount, setViewAppliedCount] = useState(0);
  // DrawIO's right-click menu lives inside the iframe; while it is open the
  // legend (which floats over the canvas from this page) steps aside.
  const [popupMenuOpen, setPopupMenuOpen] = useState(false);
  // Relation verbs ("provides", "consumes", …) hidden on this diagram. Saved
  // with the diagram, so the read-only viewer and any published embed show
  // exactly what the author arranged. A ref mirrors it because the edge-style
  // builders run from callbacks that would otherwise close over a stale value.
  const [hideRelationLabels, setHideRelationLabels] = useState(false);
  const hideRelationLabelsRef = useRef(false);
  hideRelationLabelsRef.current = hideRelationLabels;
  // How cards are drawn on this diagram. A ref mirrors it for the same reason
  // as `hideRelationLabelsRef`: the insert / sync / expand callbacks that build
  // card cells are declared long before and would close over a stale value.
  const [notation, setNotation] = useState<DiagramNotation>("standard");
  const notationRef = useRef<DiagramNotation>("standard");
  notationRef.current = notation;
  // The notation change waiting on the user's confirmation.
  const [notationConfirm, setNotationConfirm] = useState<DiagramNotation | null>(null);
  const [activeTypeKeys, setActiveTypeKeys] = useState<string[]>([]);

  // Local autosave restore prompt
  const [restoreBanner, setRestoreBanner] = useState<{
    xml: string;
    savedAt: string;
    /** The notation the draft was drawn in; absent in a draft saved before
     *  it was recorded, which then restores in the diagram's own. */
    notation?: DiagramNotation;
  } | null>(null);
  const restoreCheckedRef = useRef(false);
  // True while DrawIO is mid-replace from a restored draft. CELLS_REMOVED
  // fires for every cell on the old canvas during this window — we must
  // not file tombstones for them; the user didn't ask to delete anything.
  const restoreInProgressRef = useRef(false);
  // Bumped each time DrawIO shows another page (its model root is swapped).
  // The side tables are re-seeded synchronously in the listener; the passes
  // that need later callbacks (overlays, view, stale check, sync panel) run
  // in an effect keyed on this counter.
  const [shownPageEpoch, setShownPageEpoch] = useState(0);

  /* ---------- Load diagram ---------- */
  useEffect(() => {
    if (!id) return;
    api
      .get<DiagramData>(`/diagrams/${id}`)
      .then((d) => {
        setDiagram(d);
        // Untrusted: this blob can predate the current shape, and a
        // workspace-transfer bundle carries it verbatim between instances.
        if (d.data?.view) setView(normaliseViewSource(d.data.view));
        if (d.data?.cardLabels) setCardLabels(d.data.cardLabels);
        setHideRelationLabels(Boolean(d.data?.hideRelationLabels));
        const stored = readDiagramNotation(d.data);
        setNotation(stored);
        setDrawioLibs(withNotationLib(libsParam, stored));
        // Check for a newer locally-autosaved draft once per mount.
        if (!restoreCheckedRef.current) {
          restoreCheckedRef.current = true;
          try {
            const raw = localStorage.getItem(`turbo-ea-diagram-draft-${id}`);
            if (raw) {
              const draft = JSON.parse(raw) as {
                xml: string;
                savedAt: string;
                notation?: unknown;
              };
              const draftNotation =
                draft.notation === undefined ? undefined : readDiagramNotation(draft);
              // Only prompt when the draft differs from what's saved on the
              // server, page by page, or in its notation — and never for a
              // draft that holds one page of a multi-page diagram (drafts
              // written before #1526 did): restoring it drops every other page.
              const xml = typeof draft.xml === "string" ? draft.xml : "";
              if (
                isRestorableDraft(xml, d.data?.xml) ||
                (pageCount(xml) > 0 &&
                  !isPartialDraft(xml, d.data?.xml) &&
                  draftNotation !== undefined &&
                  draftNotation !== stored)
              ) {
                setRestoreBanner({
                  xml,
                  savedAt: draft.savedAt,
                  ...(draftNotation ? { notation: draftNotation } : {}),
                });
              } else {
                localStorage.removeItem(`turbo-ea-diagram-draft-${id}`);
              }
            }
          } catch {
            // Corrupt JSON — ignore
          }
        }
      })
      .catch(() => setSnackMsg(t("editor.errors.loadFailed")))
      .finally(() => setLoading(false));
  }, [id, libsParam]);

  const postToDrawIO = useCallback((msg: Record<string, unknown>) => {
    const frame = iframeRef.current;
    if (frame?.contentWindow) {
      frame.contentWindow.postMessage(JSON.stringify(msg), drawioOrigin());
    }
  }, []);

  /** A view or card-label choice made in the toolbar is the user's change to
   *  `data`, saved by the next Save. The repaint it causes is the editor's
   *  own write (`editorOwnedWrite`, which leaves DrawIO's flag alone), so the
   *  change is marked unsaved here, with the status DrawIO shows for an edit. */
  const markUserChange = useCallback(() => {
    postToDrawIO({ action: "status", messageKey: "unsavedChanges", modified: true });
  }, [postToDrawIO]);
  const changeView = useCallback(
    (next: ViewSource) => {
      setView(next);
      markUserChange();
    },
    [markUserChange],
  );
  const changeCardLabels = useCallback(
    (next: CardLabelSettings) => {
      setCardLabels(next);
      markUserChange();
    },
    [markUserChange],
  );

  /** Saves the canvas; resolves `true` once the server has it, `false` when
   *  nothing was saved (the failure is already shown and DrawIO told the file
   *  is unsaved), so Save & Exit can stay in the editor. */
  const saveDiagram = useCallback(
    async (xml: string, thumbnail?: string): Promise<boolean> => {
      if (!diagram) return false;
      setSaving(true);
      try {
        const payload: Record<string, unknown> = {
          data: {
            ...diagram.data,
            xml,
            ...(thumbnail ? { thumbnail } : {}),
            view,
            cardLabels,
            hideRelationLabels,
            notation,
          },
        };
        await api.patch(`/diagrams/${diagram.id}`, payload);
        setDiagram((prev) =>
          prev
            ? {
                ...prev,
                data: {
                  ...prev.data,
                  xml,
                  ...(thumbnail ? { thumbnail } : {}),
                  view,
                  cardLabels,
                  hideRelationLabels,
                  notation,
                },
              }
            : prev,
        );
        // Persisted on the server — drop the local autosave snapshot so we
        // don't keep prompting to restore an older draft on reload.
        try {
          localStorage.removeItem(`turbo-ea-diagram-draft-${diagram.id}`);
        } catch {
          // localStorage may be disabled — non-fatal.
        }
        setSnackMsg(t("editor.saved"));
        return true;
      } catch {
        // DrawIO cleared its modified flag when it posted the save: set it
        // again, so the draft keeps being written and the change is not lost.
        postToDrawIO({ action: "status", modified: true });
        setSnackMsg(t("editor.errors.saveFailed"));
        return false;
      } finally {
        setSaving(false);
      }
    },
    [diagram, view, cardLabels, hideRelationLabels, notation, postToDrawIO],
  );

  /* ---------- Expand / collapse ---------- */

  /** Collapse an expanded card group; called from the minus overlay.
   *
   *  Collapse REMOVES the child cells, so anything the user did to them by hand
   *  is on the line. Two protections (discussion #905): the child geometry +
   *  style is snapshotted into the group's memory so re-expanding restores
   *  their arrangement, and `requestCollapseGroup` asks first when there is
   *  arranged work to lose. The memory is written here, not in
   *  `requestCollapseGroup`, because both the direct path and the confirm
   *  dialog end up here. */
  const handleCollapseGroup = useCallback(
    (cellId: string, cardId: string) => {
      const frame = iframeRef.current;
      if (!frame) return;

      // Before the children go, write down what the user did to them: which
      // cards and relations they removed (so the next expand leaves them out)
      // and where they put each one (so it comes back there).
      const memory = recordCollapse(groupMemoryRef.current.get(cellId), {
        cardIds: getGroupChildCardIds(frame, cellId),
        relationIds: getGroupChildRelationIds(frame, cellId),
        layouts: captureGroupChildLayout(frame, cellId),
      });
      groupMemoryRef.current.set(cellId, memory);

      const { removedCellIds } = collapseCardGroup(frame, cellId);
      // Scrub the side-table for every cellId we just intentionally
      // removed. Otherwise the diff-based edge-deletion detector would
      // fire a "Delete the relation?" dialog for every connecting edge
      // that disappeared as part of the collapse.
      for (const id of removedCellIds) {
        edgeRelationMapRef.current.delete(id);
        registeredCellIdsRef.current.delete(id);
      }
      // Switch back to chevron so the user can pick a different relation
      // type or direction for the next expansion.
      addChevronOverlay(frame, cellId, (anchor) =>
        openExpandMenu(cellId, cardId, anchor),
      );
      if (hasDeletions(memory)) {
        addResyncOverlay(frame, cellId, () => handleForgetGroupMemory(cellId, cardId));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  /** Collapse entry point for the `−` overlay.
   *
   *  Clicking `−` is one pixel away from every other overlay and wipes the whole
   *  expansion, so ask first — but only when the user has actually invested in
   *  the children (moved, resized or restyled one). An untouched auto-layout
   *  expansion collapses immediately, as before. */
  const requestCollapseGroup = useCallback(
    (cellId: string, cardId: string) => {
      const frame = iframeRef.current;
      if (!frame) return;

      const live = captureGroupChildLayout(frame, cellId);
      const pristine = pristineChildLayoutRef.current.get(cellId);
      // Heights are compared net of the detail rows. The baseline is snapshotted
      // the moment the children are inserted, which is *before* the display pass
      // has fetched them and grown them to hold their rows — so comparing raw
      // heights would read every expansion as arranged and put a confirm dialog
      // in front of every collapse.
      const dragged = (l: ChildLayout) =>
        l.height - detailRowsHeight(l.detail.length);
      const arranged =
        live.size > 0 &&
        (pristine == null ||
          Array.from(live.entries()).some(([id, layout]) => {
            const before = pristine.get(id);
            if (!before) return true;
            return (
              before.x !== layout.x ||
              before.y !== layout.y ||
              before.width !== layout.width ||
              dragged(before) !== dragged(layout) ||
              before.style !== layout.style
            );
          }));

      if (arranged) {
        setCollapseConfirm({ cellId, cardId, count: live.size });
        return;
      }
      handleCollapseGroup(cellId, cardId);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  /** The ArchiMate relationship a relation of this type is drawn as on this
   *  diagram — undefined in standard notation and for a relation type with no
   *  (known) mapping, which then keeps the standard line. Resolved from the
   *  type key the edge is stamped with and the metamodel; never stored on the
   *  edge. The one resolver behind every relation edge the editor styles. */
  const edgeArchimate = useCallback(
    (
      relationTypeKey: string | null | undefined,
      target: DiagramNotation = notationRef.current,
    ): RelationEdgeArchimate | undefined => {
      if (target !== "archimate") return undefined;
      return relationArchimate(relTypesRef.current, relationTypeKey);
    },
    [],
  );

  /** Is this relation type's verb drawn hidden? The diagram's own
   *  `hideRelationLabels` choice, or always when the edge is drawn as an
   *  ArchiMate relationship (ArchiMate notation, mapped type) — an unmapped
   *  relation keeps the standard line and its verb (`relationLabelHidden`).
   *  The stored choice is never overwritten, so returning to standard notation
   *  shows exactly what the user had. */
  const labelsHiddenFor = useCallback(
    (
      relationTypeKey: string | null | undefined,
      target: DiagramNotation = notationRef.current,
    ): boolean =>
      relationLabelHidden(
        hideRelationLabelsRef.current,
        edgeArchimate(relationTypeKey, target) !== undefined,
      ),
    [edgeArchimate],
  );

  /** Verb + direction for an edge inserted by an expansion.
   *
   *  The verb is **always the forward label**, never the reverse one. An edge
   *  on a canvas has no "card you started from" — a reader sees a line with an
   *  arrowhead and reads it in the arrow's direction. Since the arrowhead
   *  always marks the relation's *target* (that is the whole job of
   *  `incoming`: expansion inserts the edge parent → child, and `incoming`
   *  puts the arrowhead on the semantic target regardless), the sentence along
   *  the arrow is always source-verb-target. Resolving the verb from the
   *  expanded card instead made one relation read two different ways depending
   *  on which end you expanded from — "uses" from the Organization, "is used
   *  by" from the Application. `layeredDependencyLayout.ts` is forward-only for
   *  the same reason; this keeps the two surfaces agreeing.
   *
   *  `incoming` still decides which end carries the arrowhead, and when the
   *  relation carries a `flowDirection` attribute that takes over, so an
   *  Application that *consumes* an Interface is distinguishable from one that
   *  *provides* it without opening the link (discussion #905). `incoming` is
   *  read on the relation type's axis (`edgeIncoming`), so a row stored the
   *  other way round still puts the arrowhead where its flow says (#1140). */
  const relationEdgeMeta = useCallback(
    (rel: Relation, expandedCardId: string) => {
      const rt = relTypesRef.current.find((x) => x.key === rel.type);
      const relationArchimate = edgeArchimate(rel.type);
      return {
        incoming: edgeIncoming(rel, expandedCardId, rt),
        flow: relationFlowFor(rt, rel.attributes as RelationAttributes | undefined),
        relationLabel: rt ? relationLabel(rt, i18n.language) : "",
        ...(relationArchimate ? { relationArchimate } : {}),
      };
    },
    [i18n.language, edgeArchimate],
  );

  /** Open the per-relation-type ExpandMenu for a card. Snapshots the
   *  set of cards already nested as visual children of this cell so the
   *  Drill-Down section can mark them as "already in container" — that
   *  lets the user spot which hierarchy children are missing and only
   *  selects those for re-insertion. */
  const openExpandMenu = useCallback(
    (cellId: string, cardId: string, anchor: { x: number; y: number }) => {
      const frame = iframeRef.current;
      const nestedCardIds = frame ? getNestedCardIds(frame, cellId) : undefined;
      setExpandMenuTarget({ cellId, cardId, anchor, nestedCardIds });
    },
    [],
  );

  /** Wired to the chevron overlay on every collapsed synced cell. */
  const handleChevron = useCallback(
    (cellId: string, cardId: string, anchor: { x: number; y: number }) => {
      openExpandMenu(cellId, cardId, anchor);
    },
    [openExpandMenu],
  );

  /** The ArchiMate element a card of this type (and subtype) is drawn as on
   *  this diagram — undefined in standard notation and for an unmapped type,
   *  which then keeps its house look. */
  const archimateFor = useCallback(
    (
      type: CardType | undefined,
      subtype?: string | null,
      target: DiagramNotation = notationRef.current,
    ): { archimate?: ArchimateCellLook } => {
      if (target !== "archimate") return {};
      const archimate = cardTypeArchimateLook(type, subtype);
      return archimate ? { archimate } : {};
    },
    [],
  );

  /** How a card of this type (and subtype) is drawn: the card-type colour and
   *  icon, plus the ArchiMate element on an ArchiMate-notation diagram. The one
   *  resolver behind every card cell the editor builds. */
  const lookForType = useCallback(
    (
      typeKey: string,
      subtype?: string | null,
      target: DiagramNotation = notationRef.current,
    ): CardLook => {
      const tp = fsTypesRef.current.find((x) => x.key === typeKey);
      return {
        color: tp?.color || DEFAULT_LAYER_COLOR,
        icon: tp?.icon,
        ...archimateFor(tp, subtype, target),
      };
    },
    [archimateFor],
  );

  /** Resolve a relation-type key (e.g. "appUsesItc") to its human-readable
   *  label (e.g. "uses") for the delete-confirmation dialog. Falls back
   *  to the raw key when the metamodel hasn't loaded yet. */
  const humanRelationLabel = useCallback(
    (relationTypeKey: string): string => {
      if (!relationTypeKey) return "";
      const rt = relTypesRef.current.find((x) => x.key === relationTypeKey);
      return rt ? relationLabel(rt, i18n.language) : relationTypeKey;
    },
    [i18n.language],
  );

  /** Handle a commit from the ExpandMenu. Three branches:
   *    - show     : pick one or many relation types; insert matching
   *                 neighbours to the right of the current card.
   *    - drill_down: turn the current cell into a swimlane container with
   *                  the picked hierarchy children inside.
   *    - roll_up  : wrap the current cell + picked siblings inside a new
   *                 parent container.
   */
  const handleExpandPick = useCallback(
    async (pick: ExpandMenuPick, target: ExpandMenuTarget) => {
      const frame = iframeRef.current;
      if (!frame) return;

      if (pick.mode === "show") {
        // Multi-select Show Dependency: load relations for each picked
        // (type, direction) pair, one CELL per neighbour, and skip any
        // neighbour that's already on the canvas (inserting a second
        // cell with the same cardId would trigger our dedup logic and
        // unlink one of them). Picking two relation types that both reach
        // the same neighbour draws that card once, with an edge per type.
        try {
          // Collect every picked relation first, deduped BY RELATION ID: two
          // picked entries can name the same relation (the expand menu keys on
          // `direction:type` while the summary groups by `(type, peer type)`),
          // and folding one relation in twice would draw two edges sharing a
          // single relationId.
          const relById = new Map<string, Relation>();
          for (const entry of pick.entries) {
            const params = new URLSearchParams({
              card_id: target.cardId,
              type: entry.relation_type_key,
            });
            const rels = await api.get<Relation[]>(`/relations?${params}`);
            // Only what the menu counted: relations in effect today.
            for (const r of relationsInEffect(rels)) {
              const isOutgoing = r.source_id === target.cardId;
              if (entry.direction === "outgoing" && !isOutgoing) continue;
              if (entry.direction === "incoming" && isOutgoing) continue;
              if (!relById.has(r.id)) relById.set(r.id, r);
            }
          }
          const allRels = [...relById.values()];

          // Neighbours already drawn are left alone — a second cell with the
          // same cardId would trip the canvas dedup and unlink one of them.
          const onCanvas = new Set(
            [
              ...new Set(
                allRels
                  .map((r) => (r.source_id === target.cardId ? r.target?.id : r.source?.id))
                  .filter((id): id is string => !!id),
              ),
            ].filter((id) => findExistingCardCellId(frame, id)),
          );
          const skippedAlreadyPresent = onCanvas.size;

          // One child per related CARD; its further relations become extra edges.
          const children: ExpandChildData[] = groupRelationsByOtherCard(
            allRels,
            target.cardId,
            (id) => onCanvas.has(id),
          ).map(({ other, primary, extras }) => ({
            id: other.id,
            name: other.name,
            type: other.type,
            ...lookForType(other.type, other.subtype),
            relationType: primary.type,
            relationId: primary.id,
            ...relationEdgeMeta(primary, target.cardId),
            extraRelations: extras.map((r) => ({
              relationType: r.type,
              relationId: r.id,
              ...relationEdgeMeta(r, target.cardId),
            })),
          }));
          // Leave out what the user removed from this group last time, and put
          // back each child they arranged.
          const visible = applyMemory(children, groupMemoryRef.current.get(target.cellId));
          if (visible.length === 0) {
            setSnackMsg(
              skippedAlreadyPresent > 0
                ? t("editor.allNeighboursAlreadyOnCanvas")
                : t("editor.noRelatedCards"),
            );
            return;
          }
          visible.sort((a, b) => a.name.localeCompare(b.name));
          const inserted = expandCardGroupAt(
            frame,
            target.cellId,
            visible,
            "right",
            // The diagram's own choice; each mapped line hides its verb itself.
            hideRelationLabelsRef.current,
          );
          pristineChildLayoutRef.current.set(
            target.cellId,
            captureGroupChildLayout(frame, target.cellId),
          );
          const memory = recordExpansion(groupMemoryRef.current.get(target.cellId), visible);
          groupMemoryRef.current.set(target.cellId, memory);
          addExpandOverlay(frame, target.cellId, true, () =>
            requestCollapseGroup(target.cellId, target.cardId),
          );
          // Something is left out on purpose: the `!` brings it back.
          if (hasDeletions(memory)) {
            addResyncOverlay(frame, target.cellId, () =>
              handleForgetGroupMemory(target.cellId, target.cardId),
            );
          }
          // Seed the side-table immediately — DrawIO sometimes drops the
          // edge's user-object attributes after the open transaction
          // closes, so this is the authoritative source for the
          // CELLS_REMOVED → confirm-dialog path.
          const sourceName = getCellLabel(frame, target.cellId);
          // Build a cardId → display name map for the children we just
          // inserted so we don't have to walk the graph again on delete.
          const childNameById = new Map(visible.map((c) => [c.id, c.name]));
          for (const child of inserted) {
            registerCellId(child.cellId);
            // Register EVERY edge to this child, not just the first: a card
            // reached through several relation types carries one edge per type,
            // and an unregistered edge has no side-table fallback if DrawIO
            // drops its user-object attributes.
            const childEdges = [
              {
                edgeCellId: child.edgeCellId,
                relationId: child.relationId,
                relationType: child.relationType,
              },
              ...(child.extraEdges ?? []),
            ];
            for (const e of childEdges) {
              if (!e.edgeCellId || !e.relationId) continue;
              // Snapshot the live edge state so a future delete +
              // restore puts the edge back with the same colour and
              // label. Show-Dependency edges have label="" so the
              // restored edge won't grow phantom text either.
              const live = describeEdgeEndpoints(frame, e.edgeCellId);
              const humanLabel = humanRelationLabel(e.relationType || "");
              registerEdgeRelation(e.edgeCellId, {
                relationId: e.relationId,
                relationType: e.relationType || "",
                relationLabel: humanLabel,
                sourceName,
                targetName: childNameById.get(child.cardId) || "",
                sourceCellId: target.cellId,
                targetCellId: child.cellId,
                style: live.style,
                edgeLabel: live.label,
              });
            }
            addChevronOverlay(frame, child.cellId, (anchor) =>
              openExpandMenu(child.cellId, child.cardId, anchor),
            );
          }
          if (skippedAlreadyPresent > 0) {
            setSnackMsg(
              t("editor.someNeighboursSkipped", {
                count: skippedAlreadyPresent,
              }),
            );
          }
          // Expansion is handed card *stubs* (`{id, name, type}` off the relation),
          // never full records, so the display pass labels and colours them.
          applyViewRef.current();
        } catch {
          setSnackMsg(t("editor.errors.loadRelationsFailed"));
        }
        return;
      }

      if (pick.mode === "drill_down") {
        // Drill-Down is append-aware: re-drilling on a cell that's
        // already a container backfills any children the user previously
        // removed. The ExpandMenu has already filtered out children
        // currently nested inside (via target.nestedCardIds). We still
        // filter top-level duplicates here: dropping a second copy of
        // the same cardId at the canvas root would trigger our dedup.
        const nestedInContainer = target.nestedCardIds ?? new Set<string>();
        const onCanvasTopLevel = new Set<string>(
          pick.children
            .filter((c) => {
              if (nestedInContainer.has(c.id)) return false;
              return !!findExistingCardCellId(frame, c.id);
            })
            .map((c) => c.id),
        );
        const hChildren: HierarchyChild[] = pick.children
          .filter(
            (c) => !nestedInContainer.has(c.id) && !onCanvasTopLevel.has(c.id),
          )
          .map((c) => ({
            id: c.id,
            name: c.name,
            type: c.type,
            ...lookForType(c.type, c.subtype),
          }));
        if (hChildren.length === 0) {
          setSnackMsg(t("editor.allChildrenAlreadyOnCanvas"));
          return;
        }
        // drillDownInto re-parents nothing (children are fresh
        // first-sight cells), but we wrap anyway so any future move
        // hooks DrawIO adds don't surprise us.
        // The container takes the card type's colour, not a stencil's fill.
        const inserted = withSuppressedHierarchy(() =>
          drillDownInto(frame, target.cellId, hChildren, (type) => lookForType(type).color),
        );
        if (inserted.length === 0) {
          setSnackMsg(t("editor.noChildren"));
          return;
        }
        for (const child of inserted) {
          registerCellId(child.cellId);
          // Each inner child gets its own chevron so the user can keep
          // exploring downward from the container.
          addChevronOverlay(frame, child.cellId, (anchor) =>
            openExpandMenu(child.cellId, child.cardId, anchor),
          );
        }
        // Label + colour the freshly-inserted children (see the Show branch).
        applyViewRef.current();
        return;
      }

      if (pick.mode === "roll_up") {
        // Guard 1: the cell already lives inside a container — rolling
        // up would create a second parent container on top of the
        // existing one. Block + explain.
        if (isInsideContainer(frame, target.cellId)) {
          setSnackMsg(t("editor.alreadyRolledUp"));
          return;
        }
        // Guard 2: the picked parent is already on the canvas as a
        // top-level card. Creating a fresh container with the same
        // cardId would either (a) cause our paste-dedup to fire and
        // unlink one of them, or (b) leave the user with two cells
        // claiming the same backend card. Block + tell the user to
        // delete the existing parent cell first.
        if (findExistingCardCellId(frame, pick.parent.id)) {
          setSnackMsg(t("editor.parentAlreadyOnCanvas"));
          return;
        }
        // The container stays a swimlane in both notations: colour only.
        const parentColor = lookForType(pick.parent.type).color;
        // Partition the parent's children into two buckets:
        //   - already on the canvas as a top-level cell → RE-PARENT the
        //     existing cell into the new container (keeps its identity so
        //     dedup stays happy, and no duplicate cell is created).
        //   - not on the canvas AND explicitly checked → INSERT a fresh cell.
        // Everything else (not on canvas, not checked) is skipped — this is
        // what makes "Roll up to parent only" wrap just the current card plus
        // whatever siblings are already drawn, without pulling in the rest of
        // the parent's children.
        const selectedIds = new Set(pick.siblings.map((s) => s.id));
        const siblings: Array<{
          cellId: string | null;
          card: HierarchyChild;
        }> = [];
        for (const s of pick.allSiblings) {
          const existingId = findExistingCardCellId(frame, s.id);
          const card = {
            id: s.id,
            name: s.name,
            type: s.type,
            ...lookForType(s.type, s.subtype),
          };
          if (existingId) {
            // Only re-parent top-level cells. A sibling already nested in
            // another container is left where it is — moving it would
            // double-nest and trip the dedup scan.
            if (isInsideContainer(frame, existingId)) continue;
            siblings.push({ cellId: existingId, card });
          } else if (selectedIds.has(s.id)) {
            siblings.push({ cellId: null, card });
          }
        }
        // Roll-up re-parents the current cell into the new container.
        // Suppress the parent-change dialog so we don't prompt the user
        // to confirm an operation they just explicitly requested.
        const result = withSuppressedHierarchy(() =>
          rollUpInto(
            frame,
            target.cellId,
            {
              id: pick.parent.id,
              name: pick.parent.name,
              type: pick.parent.type,
              color: parentColor,
            },
            siblings,
          ),
        );
        if (!result) {
          setSnackMsg(t("editor.errors.editorNotReady"));
          return;
        }
        registerCellId(result.parentCellId);
        // The container itself can still be drilled / rolled — chevron on
        // the header.
        addChevronOverlay(frame, result.parentCellId, (anchor) =>
          openExpandMenu(result.parentCellId, pick.parent.id, anchor),
        );
        for (const child of result.insertedSiblings) {
          registerCellId(child.cellId);
          addChevronOverlay(frame, child.cellId, (anchor) =>
            openExpandMenu(child.cellId, child.cardId, anchor),
          );
        }
        // Label + colour the freshly-inserted children (see the Show branch).
        applyViewRef.current();
      }
    },
    [t, requestCollapseGroup, lookForType, registerCellId, labelsHiddenFor],
  );

  /** The orange `!` on a group that leaves something out: forget what the user
   *  removed (and where they put things), so the next expansion draws every
   *  relation the inventory has. Nothing is fetched — the next expand does
   *  that. The `!` goes; the cell keeps its `−` or its chevron. */
  const handleForgetGroupMemory = useCallback(
    (cellId: string, cardId: string) => {
      const frame = iframeRef.current;
      if (!frame) return;
      groupMemoryRef.current.delete(cellId);
      if (isGroupExpanded(frame, cellId)) {
        addExpandOverlay(frame, cellId, true, () => requestCollapseGroup(cellId, cardId));
      } else {
        addChevronOverlay(frame, cellId, (anchor) => openExpandMenu(cellId, cardId, anchor));
      }
      setSnackMsg(t("editor.relationsRestored"));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  /* ---------- Cell lifecycle (dedup paste + tombstone deletes) ---------- */

  const lifecycleAttachedRef = useRef(false);
  const lifecycleScanIdRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (lifecycleScanIdRef.current != null) {
        window.clearInterval(lifecycleScanIdRef.current);
        lifecycleScanIdRef.current = null;
      }
    };
  }, []);

  const handleDuplicate = useCallback(
    (cellId: string, sharedCardId: string, wasPending: boolean) => {
      const frame = iframeRef.current;
      if (!frame) return;
      // Defer one tick so mxGraph finishes its transaction before we mutate.
      setTimeout(() => {
        // Re-check the registered set: the synchronous CELLS_ADDED listener
        // fires *during* the helper's beginUpdate/endUpdate transaction, but
        // callers like handleInsertCard only call registerCellId AFTER the
        // helper returns. So a brand-new card looks "unregistered" for a
        // single microtask and would be silently unlinked here if we didn't
        // check again now that the queue is drained.
        if (registeredCellIdsRef.current.has(cellId)) return;
        // Restore-from-draft replaces the canvas in a single
        // transaction — CELLS_ADDED fires for every restored cell. Even
        // with pre-seeding, edge cases (cell renames, mxGraph collision
        // re-numbering) can leave a few cellIds out of the registered
        // set. Suppressing dedup during the restore window means the
        // post-load re-seed gets the chance to fix things up before any
        // dedup runs.
        if (restoreInProgressRef.current) return;
        const result = dedupClonedCell(frame, cellId, wasPending);
        if (!result) return;
        if (result.mode === "regenerated") {
          setSnackMsg(t("editor.duplicate.pendingRegen"));
        } else {
          setSnackMsg(t("editor.duplicate.unlinked"));
        }
        // sharedCardId is intentionally not surfaced to the user — the snackbar
        // covers the user-facing explanation.
        void sharedCardId;
        refreshSyncPanel();
      }, 0);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const handleTombstones = useCallback(
    (tombstones: RemovedRelationTombstone[]) => {
      if (tombstones.length === 0) return;
      // Restore-from-draft replaces the canvas, which fires
      // CELLS_REMOVED for every previously-loaded edge. Those aren't
      // user-initiated deletes — swallow them.
      if (restoreInProgressRef.current) return;
      // Edges we removed ourselves because their relation no longer
      // exists in the inventory — nothing to confirm or delete.
      tombstones = tombstones.filter(
        (tb) => !suppressedEdgeRemovalsRef.current.delete(tb.edgeCellId),
      );
      if (tombstones.length === 0) return;
      // Relations get the explicit confirmation step. The dialog lets
      // the user abort (re-insert the edge) before the relation is
      // touched in inventory.
      setDeleteRelationQueue((prev) => {
        const next = [...prev];
        for (const t of tombstones) {
          if (!next.some((existing) => existing.edgeCellId === t.edgeCellId)) {
            next.push(t);
          }
        }
        return next;
      });
    },
    [],
  );

  /** Listener entry point — fires whenever a card cell's parent
   *  changes in mxGraph. Decides whether to surface a confirm dialog
   *  (same-type re-parent) or silently revert (cross-type drop). */
  const handleParentChanged = useCallback(
    (ev: ParentChangeEvent) => {
      if (suppressHierarchyEventsRef.current) return;
      if (restoreInProgressRef.current) return;
      // Pending cells don't have a real cardId yet — we can't PATCH them,
      // and re-parenting their visual cell is harmless. Ignore so the
      // user can re-arrange in-flight cards freely.
      if (!ev.cardId || ev.cardId.startsWith("pending-")) return;

      // Determine "into" vs "out of".
      const attachingTo = ev.newParentCardId;
      const detachingFrom = ev.oldParentCardId;
      // No-op when the move stayed at the graph root or shuffled between
      // non-card parents.
      if (!attachingTo && !detachingFrom) return;

      if (attachingTo) {
        // Cross-type drops snap back silently. This matches the backend's
        // strict same-type parent_id contract: we'd just get a 4xx
        // anyway, and the user usually drops by accident.
        if (ev.newParentType && ev.newParentType !== ev.cardType) {
          const frame = iframeRef.current;
          if (frame) {
            // Suppress so the revert itself doesn't re-fire the dialog.
            withSuppressedHierarchy(() =>
              revertParentChange(
                frame,
                ev.cellId,
                ev.oldParentCellId,
                ev.oldGeometry,
              ),
            );
          }
          setSnackMsg(t("editor.errors.parentTypeMismatch"));
          return;
        }
        // Same-type attach — queue the confirmation.
        setParentChangeQueue((prev) => [
          ...prev,
          {
            kind: "attach",
            cellId: ev.cellId,
            cardId: ev.cardId!,
            cardName: ev.cardName,
            cardType: ev.cardType,
            parentCardId: attachingTo,
            parentCardName: ev.newParentName,
            oldParentCellId: ev.oldParentCellId,
            oldGeometry: ev.oldGeometry,
          },
        ]);
        return;
      }

      // Detaching: child moved out of a card-shaped container back to
      // the graph root. Only meaningful when the OLD parent was a card
      // of the same type (mirrors the attach gate).
      if (detachingFrom && ev.oldParentType === ev.cardType) {
        setParentChangeQueue((prev) => [
          ...prev,
          {
            kind: "detach",
            cellId: ev.cellId,
            cardId: ev.cardId!,
            cardName: ev.cardName,
            cardType: ev.cardType,
            parentCardId: detachingFrom,
            parentCardName: ev.oldParentName,
            oldParentCellId: ev.oldParentCellId,
            oldGeometry: ev.oldGeometry,
          },
        ]);
      }
    },
    [t, withSuppressedHierarchy],
  );

  /** Confirm: persist the hierarchy change at the next Sync All. */
  const handleConfirmParentChange = useCallback(() => {
    setParentChangeQueue((prev) => {
      if (prev.length === 0) return prev;
      const [head, ...rest] = prev;
      setPendingParentChanges((curr) => {
        // Dedup by cellId so successive drag-into / drag-out gestures
        // on the same cell don't pile up — keep the latest decision.
        const filtered = curr.filter((c) => c.cellId !== head.cellId);
        return [...filtered, head];
      });
      return rest;
    });
  }, []);

  /** Cancel: revert the mxGraph parent change so the cell goes back. */
  const handleCancelParentChange = useCallback(() => {
    setParentChangeQueue((prev) => {
      if (prev.length === 0) return prev;
      const [head, ...rest] = prev;
      const frame = iframeRef.current;
      if (frame) {
        // Suppress so the diff listener doesn't fire the dialog for
        // our own corrective re-parent.
        withSuppressedHierarchy(() =>
          revertParentChange(
            frame,
            head.cellId,
            head.oldParentCellId,
            head.oldGeometry,
          ),
        );
      }
      return rest;
    });
  }, [withSuppressedHierarchy]);

  /** Drop a single hierarchy change from the Sync drawer (user
   *  decides they don't want to PATCH after all). */
  const handleDiscardParentChange = useCallback((cellId: string) => {
    setPendingParentChanges((prev) => prev.filter((p) => p.cellId !== cellId));
  }, []);

  /** "Yes, also delete from inventory" — drop the relation into the
   *  pending-deletions bucket so Sync All fires DELETE /relations/{id}. */
  const handleConfirmDeleteRelation = useCallback(() => {
    setDeleteRelationQueue((prev) => {
      if (prev.length === 0) return prev;
      const [head, ...rest] = prev;
      setPendingRelRemovals((curr) =>
        curr.some((c) => c.edgeCellId === head.edgeCellId)
          ? curr
          : [...curr, head],
      );
      return rest;
    });
  }, []);

  /** "No, abort" — re-insert the edge in place and forget the tombstone.
   *  Also re-populates the side-table so the next deletion of the same
   *  edge still fires the confirmation dialog. */
  const handleCancelDeleteRelation = useCallback(() => {
    setDeleteRelationQueue((prev) => {
      if (prev.length === 0) return prev;
      const [head, ...rest] = prev;
      const frame = iframeRef.current;
      if (frame) {
        const ok = restoreRemovedEdge(frame, head);
        if (!ok) {
          // Endpoints no longer exist on the canvas — we can't put the
          // edge back. Tell the user; the relation stays in inventory
          // either way because we never queued the tombstone.
          setSnackMsg(t("editor.errors.restoreEdgeFailed"));
        } else {
          // Edge is back — re-register so the next delete is caught
          // again. We deliberately drop it from the side-table in the
          // diff scan to avoid re-firing the dialog every tick.
          registerEdgeRelation(head.edgeCellId, {
            relationId: head.relationId,
            relationType: head.relationType,
            relationLabel: head.relationLabel,
            sourceName: head.sourceName,
            targetName: head.targetName,
            sourceCellId: head.sourceCellId,
            targetCellId: head.targetCellId,
            style: head.style,
            edgeLabel: head.edgeLabel,
          });
        }
      }
      return rest;
    });
  }, [t, registerEdgeRelation]);

  const attachLifecycleListenersOnce = useCallback(
    (frame: HTMLIFrameElement) => {
      if (lifecycleAttachedRef.current) return;
      lifecycleAttachedRef.current = true;
      // Seed the registered-cells set from whatever was in the saved XML —
      // those cells are NOT pastes even though we didn't insert them this
      // session.
      for (const id of collectExistingCardCellIds(frame)) {
        registeredCellIdsRef.current.add(id);
      }
      // Seed the edge → relation side-table from saved diagrams that
      // carry relationId on their XML user-objects. Without this, deleting
      // an edge that was already on the canvas at load time would fall
      // through both the user-object check (mxGraph drops the attribute
      // on some round-trips) and the side-table.
      for (const meta of collectExistingEdgeRelations(frame)) {
        edgeRelationMapRef.current.set(meta.edgeCellId, {
          relationId: meta.relationId,
          relationType: meta.relationType,
          // Resolve via the metamodel so the dialog shows "uses"
          // rather than the raw relation-type key like "appUsesItc".
          relationLabel:
            humanRelationLabel(meta.relationType) || meta.relationLabel,
          sourceName: "",
          targetName: "",
        });
      }
      attachCellLifecycleListeners(frame, {
        onDuplicate: handleDuplicate,
        onRemoved: handleTombstones,
        isRegistered: (cellId) => registeredCellIdsRef.current.has(cellId),
        getRelationIdForEdge: (cellId) =>
          edgeRelationMapRef.current.get(cellId) ?? null,
        // Card-removal-with-edges: the edge's confirm dialog is
        // suppressed, but we still need to clean the side-table so
        // the diff scan doesn't fire a phantom tombstone 750ms later.
        onIncidentalEdgeRemoval: (edgeCellId) => {
          edgeRelationMapRef.current.delete(edgeCellId);
        },
        // Another page on screen: the tables describe the page shown, so
        // they are re-seeded from it. Without this every card of a page
        // other than the one shown at load read as a paste to the scan
        // below and was unlinked into a grey stub.
        onRootChanged: () => {
          const f = iframeRef.current;
          if (!f) return;
          reseedSideTables(
            registeredCellIdsRef.current,
            edgeRelationMapRef.current,
            {
              cardCellIds: collectExistingCardCellIds(f),
              edges: collectExistingEdgeRelations(f),
            },
            humanRelationLabel,
          );
          setShownPageEpoch((n) => n + 1);
        },
      });
      // Parent-change listener: catches drag-into-container /
      // drag-out-of-container gestures and routes them through the
      // hierarchy confirm dialog + Sync drawer.
      attachParentChangeListener(frame, handleParentChanged);
      // Keep `cardName` in step with a hand-typed (F2) label, so the inventory
      // rename diff keeps comparing what is actually on the shape.
      attachCardLabelEditListener(frame);
      // Safety-net periodic scan. Does two things:
      //   (1) Detect cells inserted via DrawIO clipboard paths that don't
      //       surface through CELLS_ADDED to our listener.
      //   (2) Diff the edge → relation side-table against the live graph:
      //       any registered edge that's no longer in the model has been
      //       deleted. We don't trust mxGraph's CELLS_REMOVED to fire
      //       reliably for every deletion path DrawIO exposes (keyboard
      //       Delete, right-click Delete, edge tool, …), so this diff
      //       is the authoritative source for the confirm-dialog queue.
      const scanId = window.setInterval(() => {
        const f = iframeRef.current;
        if (!f) return;
        if (restoreInProgressRef.current) return;
        scanForDuplicateCells(
          f,
          (cellId) => registeredCellIdsRef.current.has(cellId),
          handleDuplicate,
        );
        // ── Cascade-remove dangling RELATION edges ──
        // When a card is deleted, DrawIO leaves connected
        // relation-edges dangling — visually present but pointing
        // at a vertex no longer in the model. Detect them via the
        // side-table (so hand-drawn arrows / loose lines that are
        // NOT registered relations are left untouched) and drop them
        // silently. Side-table entries are deleted BEFORE the
        // edge-deletion diff runs so the "delete this relation?"
        // modal doesn't fire for these incidental removals.
        const liveAllCellIds = collectLiveCellIds(f);
        const cascadeEdgeIds: string[] = [];
        edgeRelationMapRef.current.forEach((meta, edgeCellId) => {
          const srcGone =
            !!meta.sourceCellId && !liveAllCellIds.has(meta.sourceCellId);
          const tgtGone =
            !!meta.targetCellId && !liveAllCellIds.has(meta.targetCellId);
          if (srcGone || tgtGone) cascadeEdgeIds.push(edgeCellId);
        });
        if (cascadeEdgeIds.length > 0) {
          // Drop side-table FIRST so the diff below can't see them.
          for (const id of cascadeEdgeIds) {
            edgeRelationMapRef.current.delete(id);
          }
          removeEdgeCellsByIds(f, cascadeEdgeIds);
        }
        // ── Edge-deletion diff ──
        const liveEdgeIds = collectLiveEdgeCellIds(f);
        // Collect ids to remove + corresponding tombstones so we don't
        // mutate the Map while iterating.
        const removed: Array<{
          edgeCellId: string;
          meta: ResolvedRelationMeta;
        }> = [];
        edgeRelationMapRef.current.forEach((meta, edgeCellId) => {
          if (!liveEdgeIds.has(edgeCellId)) {
            removed.push({ edgeCellId, meta });
          }
        });
        if (removed.length === 0) return;
        for (const { edgeCellId } of removed) {
          edgeRelationMapRef.current.delete(edgeCellId);
        }
        // Fire tombstones through the same handler as the live listener
        // so the existing dedup-by-edgeCellId logic keeps working.
        handleTombstones(
          removed.map(({ edgeCellId, meta }) => ({
            kind: "relation" as const,
            edgeCellId,
            relationId: meta.relationId,
            relationType: meta.relationType,
            relationLabel: meta.relationLabel,
            sourceName: meta.sourceName,
            targetName: meta.targetName,
            sourceCellId: meta.sourceCellId ?? null,
            targetCellId: meta.targetCellId ?? null,
            style: meta.style ?? "",
            edgeLabel: meta.edgeLabel,
          })),
        );
      }, 750);
      // Stash the interval id on the ref so we never start two.
      lifecycleScanIdRef.current = scanId;
    },
    [handleDuplicate, handleTombstones, handleParentChanged],
  );

  /* ---------- Insert existing card(s) ---------- */
  const handleInsertCard = useCallback(
    (cards: PickedCard[], cardTypeKeysByCardId: Map<string, CardType>) => {
      const frame = iframeRef.current;
      if (!frame || cards.length === 0) return;

      // Relink mode: rewrite the target cell instead of inserting new ones.
      // The dialog opens in mode="single" so we only ever see one card here.
      if (relinkTargetCellId) {
        const card = cards[0];
        const ct = cardTypeKeysByCardId.get(card.id);
        if (!ct) {
          setRelinkTargetCellId(null);
          return;
        }
        const ok = relinkCell(frame, relinkTargetCellId, {
          cardId: card.id,
          cardType: card.type,
          name: card.name,
          color: ct.color,
          icon: ct.icon,
          ...archimateFor(ct, card.subtype),
        });
        if (ok) {
          const targetCellId = relinkTargetCellId;
          // Register so the periodic dedup-scan doesn't treat this newly
          // linked cell as a paste.
          registerCellId(targetCellId);
          addChevronOverlay(frame, targetCellId, (anchor) =>
            openExpandMenu(targetCellId, card.id, anchor),
          );
          setSnackMsg(t("editor.linkedTo", { name: card.name }));
        } else {
          setSnackMsg(t("editor.errors.editorNotReady"));
        }
        setRelinkTargetCellId(null);
        return;
      }

      // Multi-card insert: lay them out in a grid centered on the insertion
      // point so they don't overlap. The 4-cell-wide grid mirrors LeanIX's
      // "Insert selected" behaviour for batches.
      let baseX: number;
      let baseY: number;
      if (contextInsertPosRef.current) {
        baseX = contextInsertPosRef.current.x;
        baseY = contextInsertPosRef.current.y;
        contextInsertPosRef.current = null;
      } else {
        const center = getVisibleCenter(frame);
        baseX = center ? center.x - 90 : 100;
        baseY = center ? center.y - 30 : 100;
      }

      const cols = Math.min(4, cards.length);
      const cellW = 230;
      const cellH = 80;
      let insertedCount = 0;
      for (let i = 0; i < cards.length; i++) {
        const c = cards[i];
        const ct = cardTypeKeysByCardId.get(c.id);
        if (!ct) continue;
        const x = baseX + (i % cols) * cellW;
        const y = baseY + Math.floor(i / cols) * cellH;
        const data = buildCardCellData({
          cardId: c.id,
          cardType: c.type,
          name: c.name,
          color: ct.color,
          icon: ct.icon,
          ...archimateFor(ct, c.subtype),
          // Compose here rather than waiting for the next view pass, so a
          // freshly inserted card doesn't sit blank next to its neighbours.
          detailLines: detailLinesForCardRef.current(c),
          x,
          y,
        });
        const ok = insertCardIntoGraph(frame, data);
        if (ok) {
          const insertedCellId = data.cellId;
          const insertedCardId = c.id;
          registerCellId(insertedCellId);
          addChevronOverlay(frame, insertedCellId, (anchor) =>
            openExpandMenu(insertedCellId, insertedCardId, anchor),
          );
          insertedCount += 1;
        }
      }
      if (insertedCount === 0) {
        setSnackMsg(t("editor.errors.editorNotReady"));
      } else if (insertedCount === 1) {
        setSnackMsg(t("editor.inserted", { name: cards[0].name }));
      } else {
        setSnackMsg(t("editor.insertedMany", { count: insertedCount }));
      }
    },
    [relinkTargetCellId, archimateFor],
  );

  /* ---------- Unlink / Convert handlers (Phase 2) ---------- */

  const handleUnlinkRequest = useCallback(
    (cellId: string) => {
      const frame = iframeRef.current;
      if (!frame) return;
      const previousId = unlinkCell(frame, cellId);
      if (previousId) {
        setSnackMsg(t("editor.unlinked"));
        refreshSyncPanel();
      }
    },
    // refreshSyncPanel is a stable useCallback; declared later in the file —
    // ESLint warns about exhaustive deps but TS would also block referencing
    // it here before its declaration line, so we capture it via closure only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t],
  );

  const handleRelinkRequest = useCallback((cellId: string) => {
    setRelinkTargetCellId(cellId);
    setPickerOpen(true);
  }, []);

  const handleConvertRequest = useCallback((cellId: string) => {
    const frame = iframeRef.current;
    if (!frame) return;
    const label = getCellLabel(frame, cellId);
    setConvertTargetCellId(cellId);
    setConvertPrefillName(label);
    setCreateOpen(true);
  }, []);

  /** Right-click → Move out of container. Force-detaches a nested
   *  child cell from its swimlane parent back to the canvas root.
   *  Guarantees the detach flow even when DrawIO's drag pipeline
   *  swallows the parent change.
   *
   *  We DON'T suppress the parent-change listener here — we WANT it
   *  to fire so the user gets the "Detach from parent?" confirmation
   *  dialog and the resulting parent_id PATCH gets queued.
   *
   *  Critically, we ALSO strip the `drillDownChild` / `rollUpChild`
   *  markers before the re-parent. Those markers cause the diff
   *  listener's `isManaged` filter to suppress the parent-change
   *  event entirely, so without this the cell would move visually
   *  but no dialog would open and no PATCH would queue. */
  const handleDetachRequest = useCallback((cellId: string) => {
    const frame = iframeRef.current;
    if (!frame) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const win = frame.contentWindow as any;
    const graph = win?.__turboGraph;
    if (!graph) return;
    const model = graph.getModel();
    const cell = model.getCell(cellId);
    if (!cell) return;
    const parent = cell.parent;
    if (!parent || parent === graph.getDefaultParent()) return;
    // Move the cell to absolute coordinates of its current visual
    // position so it stays where the user sees it after re-parenting.
    const cellGeo = cell.getGeometry();
    const parentGeo = parent.getGeometry();
    model.beginUpdate();
    try {
      // Strip management markers — the user has just promoted this
      // cell to a stand-alone card, so the container no longer owns
      // it. Without this clear, the listener's isManaged filter
      // silently swallows the parent-change event.
      const value = cell.value;
      if (value?.removeAttribute) {
        value.removeAttribute("drillDownChild");
        value.removeAttribute("rollUpChild");
      }
      if (cellGeo && parentGeo) {
        const newGeo = new win.mxGeometry(
          (parentGeo.x ?? 0) + (cellGeo.x ?? 0) + 40, // slight offset
          (parentGeo.y ?? 0) + (cellGeo.y ?? 0) + 40,
          cellGeo.width,
          cellGeo.height,
        );
        model.setGeometry(cell, newGeo);
      }
      model.add(graph.getDefaultParent(), cell);
    } finally {
      model.endUpdate();
    }
  }, []);

  /** Right-click → Convert to Container. Restyles the picked cell as a
   *  swimlane container so other cards can be dragged into it. The
   *  parent-change listener picks up subsequent drops and prompts to
   *  persist them as `parent_id` updates. */
  const handleContainerizeRequest = useCallback(
    (cellId: string) => {
      const frame = iframeRef.current;
      if (!frame) return;
      const ok = convertShapeToContainer(
        frame,
        cellId,
        t("editor.container.defaultName"),
        (type) => lookForType(type).color,
      );
      if (ok) {
        setSnackMsg(t("editor.containerized"));
      } else {
        setSnackMsg(t("editor.errors.editorNotReady"));
      }
    },
    [t, lookForType],
  );

  /* ---------- Sync panel helpers ---------- */
  const refreshSyncPanel = useCallback(() => {
    const frame = iframeRef.current;
    if (!frame) return;

    const {
      pendingCards: pfs,
      pendingRels: prels,
      syncedFS,
    } = scanDiagramItems(frame);

    // Free: this scan already knows what is on the canvas, and it runs on every
    // change, so the card-display dropdown stays current as cards come and go.
    setActiveTypeKeys(Array.from(new Set(syncedFS.map((c) => c.type))));

    setPendingFS(
      pfs.map((p) => {
        const typeInfo = fsTypesRef.current.find((t) => t.key === p.type);
        return {
          cellId: p.cellId,
          type: p.type,
          typeLabel: typeLabel(typeInfo) || p.type,
          typeColor: typeInfo?.color || DEFAULT_LAYER_COLOR,
          name: p.name,
          description: p.description,
        };
      }),
    );

    setPendingRels(
      prels.map((p) => {
        const srcType = fsTypesRef.current.find((t) =>
          pfs.some((f) => f.tempId === p.sourceCardId && f.type === t.key),
        );
        return {
          edgeCellId: p.edgeCellId,
          relationType: p.relationType,
          relationLabel: p.relationLabel,
          sourceName: p.sourceName,
          targetName: p.targetName,
          sourceColor: srcType?.color || DEFAULT_LAYER_COLOR,
          targetColor: DEFAULT_LAYER_COLOR,
          sourceCardId: p.sourceCardId,
          targetCardId: p.targetCardId,
        };
      }),
    );
  }, [typeLabel]);

  /* ---------- Create new (pending) card ---------- */
  const handleCreateCard = useCallback(
    (data: { type: string; name: string; description?: string }) => {
      const frame = iframeRef.current;
      if (!frame) return;

      const typeInfo = fsTypesRef.current.find((t) => t.key === data.type);
      const color = typeInfo?.color || DEFAULT_LAYER_COLOR;
      const tempId = `pending-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;

      // Convert mode: replace an existing plain shape rather than create a
      // new one. Keeps the user's geometry intact so the shape they laid out
      // becomes the card.
      if (convertTargetCellId) {
        const ok = convertShapeToPendingCard(frame, convertTargetCellId, {
          tempId,
          type: data.type,
          name: data.name,
          description: data.description,
          color,
          icon: typeInfo?.icon,
          // A card created on the canvas has no subtype yet: type-level element.
          ...archimateFor(typeInfo),
        });
        if (ok) {
          // The shape was previously a plain DrawIO vertex with no cardId,
          // so the periodic dedup scan ignored it. Now that it owns a temp
          // cardId we must register it so paste-detection doesn't fire.
          registerCellId(convertTargetCellId);
          setSnackMsg(t("editor.convertedPending", { name: data.name }));
          refreshSyncPanel();
        }
        setConvertTargetCellId(null);
        setConvertPrefillName("");
        setCreateOpen(false);
        return;
      }

      let x: number, y: number;
      if (contextInsertPosRef.current) {
        ({ x, y } = contextInsertPosRef.current);
        contextInsertPosRef.current = null;
      } else {
        const center = getVisibleCenter(frame);
        x = center ? center.x - 90 : 100;
        y = center ? center.y - 30 : 100;
      }

      const cellId = insertPendingCard(frame, {
        tempId,
        type: data.type,
        name: data.name,
        description: data.description,
        color,
        icon: typeInfo?.icon,
        ...archimateFor(typeInfo),
        x,
        y,
      });

      if (cellId) {
        registerCellId(cellId);
        setSnackMsg(t("editor.addedPending", { name: data.name }));
        refreshSyncPanel();
      }
      setCreateOpen(false);
    },
    [refreshSyncPanel, convertTargetCellId, archimateFor],
  );

  /* ---------- Relation picker result ---------- */
  const handleRelationPicked = useCallback(
    (
      relType: RelationType,
      direction: "as-is" | "reversed",
      attributes?: Record<string, unknown>,
    ) => {
      const frame = iframeRef.current;
      const ep = pendingEdgeRef.current;
      if (!frame || !ep) return;

      // "reversed" means the relation runs target -> source while the edge was
      // drawn source -> target, so the arrowhead belongs on the start and sync
      // must swap source_id/target_id before POSTing (#905). It does NOT change
      // the verb: the arrowhead still lands on the relation's target, so the
      // sentence along the arrow is source-verb-target either way.
      const reversed = direction === "reversed";
      const verb = relationLabel(relType, i18n.language);

      stampEdgeAsRelation(
        frame,
        ep.edgeCellId,
        relType.key,
        verb,
        reversed,
        true,
        labelsHiddenFor(relType.key),
        relationFlowFor(relType, attributes),
        edgeArchimate(relType.key),
      );

      if (attributes && Object.keys(attributes).length > 0) {
        pendingEdgeAttributesRef.current.set(ep.edgeCellId, attributes);
      } else {
        pendingEdgeAttributesRef.current.delete(ep.edgeCellId);
      }

      setRelPickerOpen(false);
      pendingEdgeRef.current = null;
      setSnackMsg(t("editor.relationAddedPending", { label: verb }));
      refreshSyncPanel();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [refreshSyncPanel, i18n.language],
  );

  const handleRelationCancelled = useCallback(() => {
    // User cancelled — remove the edge
    const frame = iframeRef.current;
    const ep = pendingEdgeRef.current;
    if (frame && ep) {
      removeDiagramCell(frame, ep.edgeCellId);
      pendingEdgeAttributesRef.current.delete(ep.edgeCellId);
    }
    setRelPickerOpen(false);
    pendingEdgeRef.current = null;
  }, []);

  const handleSyncFS = useCallback(
    async (cellId: string) => {
      const frame = iframeRef.current;
      if (!frame) return;
      const item = pendingCards.find((p) => p.cellId === cellId);
      if (!item) return;

      setSyncing(true);
      try {
        const scanned = scanDiagramItems(frame);
        const raw = scanned.pendingCards.find((p) => p.cellId === cellId);
        // The cell is the authority (it holds the description); the panel's
        // snapshot is the fallback should the cell have gone meanwhile.
        const resp = await api.post<Card>("/cards", cardCreatePayload(raw ?? item));
        markCellSynced(
          frame,
          cellId,
          resp.id,
          item.typeColor,
          archimateFor(
            fsTypesRef.current.find((tp) => tp.key === (raw?.type ?? item.type)),
            resp.subtype,
          ).archimate,
        );
        // Attach chevron now that it has a real ID and the per-relation
        // expand menu can resolve its neighbours.
        addChevronOverlay(frame, cellId, (anchor) =>
          openExpandMenu(cellId, resp.id, anchor),
        );
        // Update any pending relations that reference the old temp ID
        const tempId = raw?.tempId;
        if (tempId) {
          const { pendingRels: currentRels } = scanDiagramItems(frame);
          for (const rel of currentRels) {
            if (rel.sourceCardId === tempId || rel.targetCardId === tempId) {
              // The edge endpoints are already connected to the cell — the cell's
              // cardId attribute was just updated, so the next scan will pick
              // up the real ID. No extra action needed.
            }
          }
        }
        setSnackMsg(t("editor.pushedToInventory", { name: item.name }));
        refreshSyncPanel();
      } catch {
        setSnackMsg(t("editor.errors.createCardFailed"));
      } finally {
        setSyncing(false);
      }
    },
    [pendingCards, refreshSyncPanel, archimateFor],
  );

  const handleSyncRel = useCallback(
    async (edgeCellId: string) => {
      const frame = iframeRef.current;
      if (!frame) return;

      setSyncing(true);
      try {
        // Re-scan to get fresh IDs (in case FS was just synced)
        const { pendingRels } = scanDiagramItems(frame);
        const rel = pendingRels.find((r) => r.edgeCellId === edgeCellId);
        if (!rel) return;

        // Both endpoints must have real (non-pending) IDs
        if (
          rel.sourceCardId.startsWith("pending-") ||
          rel.targetCardId.startsWith("pending-")
        ) {
          setSnackMsg(t("editor.errors.syncCardsFirst"));
          return;
        }

        const created = await api.post<Relation>(
          "/relations",
          relationCreatePayload(rel, pendingEdgeAttributesRef.current.get(edgeCellId)),
        );
        pendingEdgeAttributesRef.current.delete(edgeCellId);

        markEdgeSynced(
          frame,
          edgeCellId,
          rel.reversed,
          created.id,
          labelsHiddenFor(rel.relationType),
          edgeArchimate(rel.relationType),
        );
        // Mirror the new relation into the side-table so a later canvas
        // delete still reaches the confirm dialog. The endpoint cellIds,
        // live style and visible label come from the cell so the
        // abort-deletion path can re-insert the edge identically.
        const endpoints = describeEdgeEndpoints(frame, edgeCellId);
        registerEdgeRelation(edgeCellId, {
          relationId: created.id,
          relationType: rel.relationType,
          relationLabel:
            humanRelationLabel(rel.relationType) || rel.relationLabel,
          sourceName: rel.sourceName,
          targetName: rel.targetName,
          sourceCellId: endpoints.sourceCellId,
          targetCellId: endpoints.targetCellId,
          style: endpoints.style,
          edgeLabel: endpoints.label,
        });
        setSnackMsg(t("editor.relationPushed", { label: rel.relationLabel }));
        refreshSyncPanel();
      } catch {
        setSnackMsg(t("editor.errors.createRelationFailed"));
      } finally {
        setSyncing(false);
      }
    },
    [refreshSyncPanel, edgeArchimate, labelsHiddenFor],
  );

  const handleSyncAll = useCallback(async () => {
    const frame = iframeRef.current;
    if (!frame) return;
    setSyncing(true);

    try {
      // 1. Sync all pending cards first
      const { pendingCards: pfs } = scanDiagramItems(frame);
      for (const p of pfs) {
        const typeInfo = fsTypesRef.current.find((t) => t.key === p.type);
        try {
          const resp = await api.post<Card>("/cards", cardCreatePayload(p));
          markCellSynced(
            frame,
            p.cellId,
            resp.id,
            typeInfo?.color || DEFAULT_LAYER_COLOR,
            archimateFor(typeInfo, resp.subtype).archimate,
          );
          const insertedCellId = p.cellId;
          const insertedCardId = resp.id;
          addChevronOverlay(frame, insertedCellId, (anchor) =>
            openExpandMenu(insertedCellId, insertedCardId, anchor),
          );
        } catch {
          setSnackMsg(t("editor.errors.syncFailed", { name: p.name }));
        }
      }

      // 2. Sync all pending relations
      const { pendingRels: prels } = scanDiagramItems(frame);
      for (const r of prels) {
        if (
          r.sourceCardId.startsWith("pending-") ||
          r.targetCardId.startsWith("pending-")
        ) {
          continue; // skip if endpoints still pending
        }
        try {
          // Same body as a single-edge sync, attributes chosen in the picker
          // included — Sync all used to drop them (#1140).
          const created = await api.post<Relation>(
            "/relations",
            relationCreatePayload(r, pendingEdgeAttributesRef.current.get(r.edgeCellId)),
          );
          pendingEdgeAttributesRef.current.delete(r.edgeCellId);
          markEdgeSynced(
            frame,
            r.edgeCellId,
            r.reversed,
            created.id,
            labelsHiddenFor(r.relationType),
            edgeArchimate(r.relationType),
          );
          const endpoints = describeEdgeEndpoints(frame, r.edgeCellId);
          registerEdgeRelation(r.edgeCellId, {
            relationId: created.id,
            relationType: r.relationType,
            relationLabel:
              humanRelationLabel(r.relationType) || r.relationLabel,
            sourceName: r.sourceName,
            targetName: r.targetName,
            sourceCellId: endpoints.sourceCellId,
            targetCellId: endpoints.targetCellId,
            style: endpoints.style,
            edgeLabel: endpoints.label,
          });
        } catch {
          setSnackMsg(
            t("editor.errors.syncRelationFailed", { label: r.relationLabel }),
          );
        }
      }

      // 3. Process relation deletions (canvas edges that were removed)
      const relRemovals = pendingRelRemovals;
      for (const r of relRemovals) {
        try {
          await api.delete(`/relations/${r.relationId}`);
        } catch {
          setSnackMsg(
            t("editor.errors.deleteRelationFailed", { label: r.relationLabel }),
          );
        }
      }
      if (relRemovals.length > 0) setPendingRelRemovals([]);

      // 4. Process hierarchy changes (drag-into / drag-out of containers).
      // For `attach`, parent_id becomes the target parent's cardId.
      // For `detach`, parent_id becomes null (root card).
      const parentChanges = pendingParentChanges;
      for (const p of parentChanges) {
        try {
          await api.patch(`/cards/${p.cardId}`, {
            parent_id: p.kind === "attach" ? p.parentCardId : null,
          });
        } catch {
          setSnackMsg(
            t("editor.errors.hierarchyPatchFailed", { name: p.cardName }),
          );
        }
      }
      if (parentChanges.length > 0) setPendingParentChanges([]);

      refreshSyncPanel();
      setSnackMsg(t("editor.syncComplete"));
    } finally {
      setSyncing(false);
    }
  }, [
    refreshSyncPanel,
    archimateFor,
    edgeArchimate,
    labelsHiddenFor,
    pendingRelRemovals,
    pendingParentChanges,
  ]);

  const handleRemoveFS = useCallback(
    (cellId: string) => {
      const frame = iframeRef.current;
      if (frame) removeDiagramCell(frame, cellId);
      refreshSyncPanel();
    },
    [refreshSyncPanel],
  );

  const handleRemoveRel = useCallback(
    (edgeCellId: string) => {
      const frame = iframeRef.current;
      if (frame) removeDiagramCell(frame, edgeCellId);
      refreshSyncPanel();
    },
    [refreshSyncPanel],
  );

  /** Discard a tombstoned relation removal — keep the relation in
   *  inventory AND restore the edge on the canvas. Without the restore
   *  the user is left with a relation in the backend but no visual on
   *  the diagram, which is confusing. Also re-registers the edge in the
   *  side-table so the next deletion attempt still hits the dialog. */
  const handleDiscardRelRemoval = useCallback(
    (edgeCellId: string) => {
      const target = pendingRelRemovals.find(
        (r) => r.edgeCellId === edgeCellId,
      );
      setPendingRelRemovals((prev) =>
        prev.filter((r) => r.edgeCellId !== edgeCellId),
      );
      if (!target) return;
      const frame = iframeRef.current;
      if (!frame) return;
      const ok = restoreRemovedEdge(frame, target);
      if (ok) {
        registerEdgeRelation(target.edgeCellId, {
          relationId: target.relationId,
          relationType: target.relationType,
          relationLabel: target.relationLabel,
          sourceName: target.sourceName,
          targetName: target.targetName,
          sourceCellId: target.sourceCellId,
          targetCellId: target.targetCellId,
          style: target.style,
          edgeLabel: target.edgeLabel,
        });
        setSnackMsg(t("editor.edgeRestored"));
      } else {
        // Endpoints disappeared too — relation stays in inventory but
        // we can't put the edge back.
        setSnackMsg(t("editor.errors.restoreEdgeFailed"));
      }
    },
    [pendingRelRemovals, registerEdgeRelation, t],
  );

  /** Sync a single relation deletion immediately. */
  const handleSyncRelRemoval = useCallback(
    async (edgeCellId: string) => {
      const target = pendingRelRemovals.find(
        (r) => r.edgeCellId === edgeCellId,
      );
      if (!target) return;
      setSyncing(true);
      try {
        await api.delete(`/relations/${target.relationId}`);
        setPendingRelRemovals((prev) =>
          prev.filter((r) => r.edgeCellId !== edgeCellId),
        );
        setSnackMsg(
          t("editor.relationDeleted", { label: target.relationLabel }),
        );
      } catch {
        setSnackMsg(
          t("editor.errors.deleteRelationFailed", {
            label: target.relationLabel,
          }),
        );
      } finally {
        setSyncing(false);
      }
    },
    [pendingRelRemovals, t],
  );

  /* ---------- Inventory-freshness check ---------- */
  const staleReq = useLatestRequest();

  /** Compare the canvas against the inventory: renamed, deleted, and
   *  archived cards plus relations deleted while still drawn. Runs
   *  automatically once per diagram open and from the sync drawer's
   *  Check-updates button (`announce` adds the "all up to date" snack).
   *  One batched round-trip per 200 cards instead of the old
   *  request-per-card loop, which also silently skipped deleted cards. */
  const runStaleCheck = useCallback(
    async (opts?: { announce?: boolean }) => {
      const frame = iframeRef.current;
      if (!frame) return;
      setCheckingUpdates(true);
      try {
        await staleReq.run(async ({ signal, isCurrent }) => {
          const { syncedFS, syncedChildren } = scanDiagramItems(frame);
          const cards = [...syncedFS, ...syncedChildren];
          const edges = scanSyncedRelationEdges(frame);
          const inventory = await fetchInventoryState(
            cards.map((c) => c.cardId),
            signal,
          );
          if (!isCurrent()) return;
          const items = diffStaleItems(
            cards,
            edges,
            inventory,
            (typeKey) =>
              fsTypesRef.current.find((tp) => tp.key === typeKey)?.color ||
              DEFAULT_LAYER_COLOR,
            (edge) => humanRelationLabel(edge.relationType) || edge.edgeLabel,
            (relationTypeKey, attributes) =>
              relationFlowFor(
                relTypesRef.current.find((x) => x.key === relationTypeKey),
                attributes as RelationAttributes | undefined,
              ),
            (relation) =>
              runsAgainstType(
                relTypesRef.current.find((x) => x.key === relation.type),
                relation.source?.type,
                relation.target?.type,
              ),
          );
          setStaleItems(items);
          setCheckingUpdates(false);
          if (opts?.announce && items.length === 0) {
            setSnackMsg(t("editor.allUpToDate"));
          }
        });
      } catch {
        // Only the current run rethrows (aborted / superseded runs are
        // swallowed by staleReq), so this is ours to clean up.
        setCheckingUpdates(false);
      }
    },
    [staleReq, humanRelationLabel, t],
  );

  const handleCheckUpdates = useCallback(() => {
    void runStaleCheck({ announce: true });
  }, [runStaleCheck]);

  // Auto-check once the DrawIO canvas is ready. Keyed on the diagram *id*
  // (never the diagram object) so a save's `setDiagram` can't re-trigger
  // the check — the #905 pattern the view effect below follows too. The
  // short delay lets the +200 ms bootstrap overlay pass finish so the
  // scan reads a fully populated model.
  useEffect(() => {
    if (!drawioReady || !diagramId) return;
    const timer = window.setTimeout(() => void runStaleCheck(), 600);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawioReady, diagramId]);

  const handleAcceptStale = useCallback(
    (cellId: string) => {
      const frame = iframeRef.current;
      const item = staleItems.find((s) => s.cellId === cellId);
      if (!frame || !item || item.kind !== "renamed") return;
      updateCellLabel(frame, cellId, item.inventoryName);
      setStaleItems((prev) => prev.filter((s) => s.cellId !== cellId));
      setSnackMsg(t("editor.updatedTo", { name: item.inventoryName }));
    },
    [staleItems],
  );

  /** Remove a card cell whose card was deleted / archived in the
   *  inventory. Connected edges are removed in the same mxGraph batch,
   *  which the CELLS_REMOVED listener treats as incidental — no
   *  tombstones, no confirm dialogs. Tolerates the cell having been
   *  hand-deleted since the check ran. */
  const handleRemoveStaleCard = useCallback(
    (cellId: string) => {
      const frame = iframeRef.current;
      if (!frame) return;
      removeDiagramCell(frame, cellId);
      setStaleItems((prev) => prev.filter((s) => s.cellId !== cellId));
      refreshSyncPanel();
    },
    [refreshSyncPanel],
  );

  /** Remove an edge whose relation was deleted from the inventory.
   *  Ordering is load-bearing: the side-table entry goes first (defuses
   *  the periodic edge-deletion diff), then the suppression set (defuses
   *  the live CELLS_REMOVED listener, which reads relationId straight
   *  off the edge user-object), then the actual removal. */
  const handleRemoveStaleEdge = useCallback((cellId: string) => {
    const frame = iframeRef.current;
    if (!frame) return;
    edgeRelationMapRef.current.delete(cellId);
    suppressedEdgeRemovalsRef.current.add(cellId);
    removeEdgeCellsByIds(frame, [cellId]);
    setStaleItems((prev) => prev.filter((s) => s.cellId !== cellId));
  }, []);

  /** Move an edge's arrowhead to match a `flowDirection` that changed in
   *  the inventory, re-stamping the attribute so the next check agrees. */
  const handleAcceptStaleFlow = useCallback(
    (cellId: string) => {
      const frame = iframeRef.current;
      const item = staleItems.find((s) => s.cellId === cellId);
      if (!frame || !item || item.kind !== "relationFlowChanged") return;
      // The stale item names the edge, not its relation type: read the type
      // off the edge so the restyle keeps an ArchiMate line an ArchiMate line.
      const relationType = scanSyncedRelationEdges(frame).find(
        (e) => e.edgeCellId === cellId,
      )?.relationType;
      applyEdgeFlowDirection(
        frame,
        cellId,
        item.newFlow,
        item.incoming,
        labelsHiddenFor(relationType),
        edgeArchimate(relationType),
      );
      setStaleItems((prev) => prev.filter((s) => s.cellId !== cellId));
    },
    [staleItems, edgeArchimate, labelsHiddenFor],
  );

  /** Resolve every stale item at once with its kind's default action. */
  const handleAcceptAllStale = useCallback(() => {
    for (const item of staleItems) {
      if (item.kind === "renamed") handleAcceptStale(item.cellId);
      else if (item.kind === "relationDeleted")
        handleRemoveStaleEdge(item.cellId);
      else if (item.kind === "relationFlowChanged")
        handleAcceptStaleFlow(item.cellId);
      else handleRemoveStaleCard(item.cellId);
    }
  }, [
    staleItems,
    handleAcceptStale,
    handleRemoveStaleEdge,
    handleAcceptStaleFlow,
    handleRemoveStaleCard,
  ]);

  /* ---------- PostMessage handler ---------- */
  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (!isEditorMessage(e, iframeRef.current)) return;
      if (typeof e.data !== "string") return;
      let msg: DrawIOMessage;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }

      switch (msg.event) {
        case "init":
          postToDrawIO({
            action: "load",
            xml: diagram?.data?.xml || EMPTY_DIAGRAM,
            autosave: 0,
          });
          // Poll for Draw.loadPlugin instead of a hardcoded delay — behind
          // Cloudflare (or slow networks) the iframe may need more than 300 ms.
          (function tryBootstrap(attempt: number) {
            const frame = iframeRef.current;
            if (!frame) return;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const win = frame.contentWindow as any;
            if (win?.Draw?.loadPlugin) {
              bootstrapDrawIO(frame);
              setTimeout(() => {
                if (iframeRef.current) {
                  refreshCardOverlays(
                    iframeRef.current,
                    requestCollapseGroup,
                    handleChevron,
                  );
                  attachLifecycleListenersOnce(iframeRef.current);
                  // The verb self-heal runs once DrawIO is ready: see the
                  // effect on `drawioReady` below.
                  setDrawioReady(true);
                }
              }, 200);
            } else if (attempt < 50) {
              setTimeout(() => tryBootstrap(attempt + 1), 200);
            }
          })(0);
          break;

        case "save":
          if (msg.xml) {
            pendingSaveXmlRef.current = msg.xml;
            // "Save & Exit" arrives as a `save` event carrying `exit: true`.
            exitAfterSaveRef.current = !!msg.exit;
            postToDrawIO({
              action: "export",
              format: "svg",
              spinKey: "saving",
            });
            postToDrawIO({
              action: "status",
              messageKey: "allChangesSaved",
              modified: false,
            });
          }
          break;

        case "export":
          if (pendingSaveXmlRef.current) {
            const xml = pendingSaveXmlRef.current;
            pendingSaveXmlRef.current = null;
            const shouldExit = exitAfterSaveRef.current;
            exitAfterSaveRef.current = false;
            // A failed Save & Exit stays: the edits are on neither the
            // server nor (yet) the local draft.
            saveDiagram(xml, msg.data).then((saved) => {
              if (saved && shouldExit) navigate(`/diagrams/${id}`);
            });
          }
          break;

        case "exit":
          if (msg.modified && msg.xml) {
            saveDiagram(msg.xml).then((saved) => {
              if (saved) navigate(`/diagrams/${id}`);
            });
          } else {
            navigate(`/diagrams/${id}`);
          }
          break;

        case "librariesChanged":
          if (typeof msg.libraries === "string") {
            // The library a diagram's notation added is display-only: never
            // saved into the user's own preference.
            const libs = stripNotationLib(msg.libraries, libsParam, drawioLibsRef.current);
            // Skip redundant writes when the watcher re-fires unchanged.
            if (libs !== lastPersistedLibsRef.current) {
              lastPersistedLibsRef.current = libs;
              api
                .patch("/users/me/ui-preferences", {
                  diagram_libraries: libs.split(";").filter(Boolean),
                })
                .then(() => refreshUser())
                .catch(() => {
                  // Best-effort — don't disrupt editing if the save fails.
                });
            }
          }
          break;

        case "insertCard":
          contextInsertPosRef.current = { x: msg.x ?? 100, y: msg.y ?? 100 };
          setPickerOpen(true);
          break;

        case "createCard":
          contextInsertPosRef.current = { x: msg.x ?? 100, y: msg.y ?? 100 };
          setCreateOpen(true);
          break;

        case "cardClicked":
          if (msg.cardId) setSelectedCardId(msg.cardId);
          break;

        case "edgeConnected":
          if (msg.edgeCellId && msg.sourceType && msg.targetType) {
            pendingEdgeRef.current = {
              edgeCellId: msg.edgeCellId,
              sourceType: msg.sourceType,
              targetType: msg.targetType,
              sourceName: msg.sourceName || "?",
              targetName: msg.targetName || "?",
              sourceColor: msg.sourceColor || DEFAULT_LAYER_COLOR,
              targetColor: msg.targetColor || DEFAULT_LAYER_COLOR,
            };
            setRelPickerOpen(true);
          }
          break;

        case "unlinkCell":
          if (msg.cellId) handleUnlinkRequest(msg.cellId);
          break;

        case "relinkCell":
          if (msg.cellId) handleRelinkRequest(msg.cellId);
          break;

        case "convertCell":
          if (msg.cellId) handleConvertRequest(msg.cellId);
          break;

        case "containerizeCell":
          if (msg.cellId) handleContainerizeRequest(msg.cellId);
          break;

        case "detachCell":
          if (msg.cellId) handleDetachRequest(msg.cellId);
          break;

        case "popupMenu":
          setPopupMenuOpen(msg.open === true);
          break;

        default:
          break;
      }
    };

    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [
    diagram,
    postToDrawIO,
    labelsHiddenFor,
    saveDiagram,
    navigate,
    handleUnlinkRequest,
    handleRelinkRequest,
    handleConvertRequest,
    handleContainerizeRequest,
    handleDetachRequest,
    refreshUser,
    libsParam,
  ]);

  // Refresh sync panel counts whenever it opens
  useEffect(() => {
    if (syncOpen) refreshSyncPanel();
  }, [syncOpen, refreshSyncPanel]);

  /* ---------- Derived ---------- */
  const totalPending =
    pendingCards.length +
    pendingRels.length +
    pendingRelRemovals.length +
    pendingParentChanges.length;
  const totalPendingRef = useRef(totalPending);
  totalPendingRef.current = totalPending;

  /** Sync one queued hierarchy change (PATCH /cards/{id} parent_id). */
  const handleSyncParentChange = useCallback(
    async (cellId: string) => {
      const target = pendingParentChanges.find((p) => p.cellId === cellId);
      if (!target) return;
      setSyncing(true);
      try {
        await api.patch(`/cards/${target.cardId}`, {
          parent_id: target.kind === "attach" ? target.parentCardId : null,
        });
        setPendingParentChanges((prev) =>
          prev.filter((p) => p.cellId !== cellId),
        );
        setSnackMsg(
          target.kind === "attach"
            ? t("editor.parentChange.attachSynced", {
                child: target.cardName,
                parent: target.parentCardName,
              })
            : t("editor.parentChange.detachSynced", {
                child: target.cardName,
              }),
        );
      } catch {
        setSnackMsg(
          t("editor.errors.hierarchyPatchFailed", { name: target.cardName }),
        );
      } finally {
        setSyncing(false);
      }
    },
    [pendingParentChanges, t],
  );

  /* ---------- Warn on unload when there are unsynced changes ---------- */
  useEffect(() => {
    if (totalPending === 0) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Modern browsers ignore the message but still display a generic
      // confirmation dialog when returnValue is set.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [totalPending]);

  /* ---------- Version history ---------- */
  const [versionsOpen, setVersionsOpen] = useState(false);
  // Read when the dialog opens: whether a restore would discard anything.
  const [versionsUnsaved, setVersionsUnsaved] = useState(false);
  const versionRestoredRef = useRef(false);

  /* ---------- Local autosave of the in-flight XML ---------- */
  useEffect(() => {
    if (!id) return;
    const intervalId = window.setInterval(() => {
      const frame = iframeRef.current;
      if (!frame) return;
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const ui = (frame.contentWindow as any)?.__turboUi;
        // Not once a version restore has been accepted: the editor is about
        // to reload from the server, and a draft written now would offer the
        // replaced canvas back over the restored one.
        if (versionRestoredRef.current) return;
        // Only while DrawIO reports unsaved changes: its Save clears the flag
        // (and so does the `status` the save handler posts), so a saved
        // diagram gets no draft until the next edit.
        if (!ui?.editor?.modified || typeof ui.getFileData !== "function") return;
        // The whole file, every page, exactly as DrawIO's own Save serialises
        // it (`EditorUi.getFileData` → `getXmlFileData`, which takes the page
        // on screen from the live model), uncompressed. Never the bare model
        // of the page on screen: restoring that dropped every other page
        // (#1526). Arguments: forceXml, forceSvg, forceHtml, embeddedCallback,
        // ignoreSelection, currentPage, node, compact, file, uncompressed.
        const xml: unknown = ui.getFileData(true, null, null, null, true, false, null, null, null, true);
        if (typeof xml !== "string" || !xml) return;
        // The notation is React state saved in `data`, not in the XML: it rides
        // with the draft so a restored canvas is drawn and saved in it.
        const draft = { xml, savedAt: new Date().toISOString(), notation: notationRef.current };
        localStorage.setItem(
          `turbo-ea-diagram-draft-${id}`,
          JSON.stringify(draft),
        );
      } catch {
        // Editor not ready — try next tick
      }
    }, 5000);
    return () => window.clearInterval(intervalId);
  }, [id]);

  /* ---------- Phase 5 — apply view perspective to the canvas ---------- */

  /** Snapshot the synced card cells so we know which ids to fetch + recolor.
   *
   *  Expanded-group children count. They are card cells like any other — one
   *  `/cards?ids=` round-trip feeds both halves of the display pass, so leaving
   *  them out is what left a card pulled in with `+` unlabelled AND uncoloured
   *  while its neighbours followed the perspective. Ids are de-duplicated: the
   *  same card can sit on the canvas more than once. */
  const collectCanvasCards = useCallback((): {
    ids: string[];
    types: Set<string>;
  } | null => {
    const frame = iframeRef.current;
    if (!frame) return null;
    const { syncedFS, syncedChildren } = scanDiagramItems(frame);
    const all = [...syncedFS, ...syncedChildren];
    return {
      ids: Array.from(new Set(all.map((c) => c.cardId))),
      types: new Set(all.map((c) => c.type)),
    };
  }, []);

  /** Attribute catalogue for whatever card types are on the canvas — the same
   *  builder the Layered Dependency View's picker uses. */
  const labelFieldCatalog = useMemo(
    () => buildFieldCatalog(fsTypes, new Set(activeTypeKeys)),
    [fsTypes, activeTypeKeys],
  );
  const labelFieldMetaByKey = useMemo(
    () => new Map(labelFieldCatalog.map((f) => [f.key, f] as const)),
    [labelFieldCatalog],
  );

  /** Turn one card into the detail rows its shape should show, honouring the
   *  diagram's `cardLabels` settings. Same catalogue and same formatter as the
   *  Layered Dependency View — but no row budget: a DrawIO cell is resizable,
   *  so `applyCardLabels` grows it to hold everything the reader ticked, where
   *  the report's fixed-size nodes have to stop at `MAX_CARD_LINES`. */
  const buildDetailLines = useCallback(
    (
      card: PickedCard,
      catalog: Map<string, ReturnType<typeof buildFieldCatalog>[number]>,
    ) => {
      const lines: CardDetailLine[] = [];
      if (cardLabels.showType) {
        const tp = fsTypesRef.current.find((t2) => t2.key === card.type);
        lines.push({
          label: t("common:cardDisplay.cardTypeLine"),
          value: tp ? typeLabel(tp) : card.type,
        });
      }
      if (cardLabels.showSubtype && card.subtype) {
        lines.push({
          label: t("common:cardDisplay.subtypeLine"),
          value: subtypeLabel(card.type, card.subtype),
        });
      }
      if (cardLabels.showAlias) {
        const line = aliasLine(card.alias, t("common:labels.alias"));
        if (line) lines.push(line);
      }
      for (const key of cardLabels.fields) {
        const meta = catalog.get(key);
        const value = formatFieldValue(card.attributes?.[key], meta, {
          optionLabel,
          yes: t("common:labels.yes"),
          no: t("common:labels.no"),
        });
        if (value === EMPTY_VALUE) continue;
        lines.push({ label: meta ? fieldLabel(meta) : key, value });
      }
      return lines;
    },
    [cardLabels, t, typeLabel, subtypeLabel, optionLabel, fieldLabel],
  );

  detailLinesForCardRef.current = (card: PickedCard) =>
    hasCardLabelLines(cardLabels)
      ? buildDetailLines(card, labelFieldMetaByKey)
      : [];

  const buildLinesByCardId = useCallback(
    (cards: Card[]) => {
      const out = new Map<string, CardDetailLine[]>();
      if (!hasCardLabelLines(cardLabels)) return out;
      for (const c of cards)
        out.set(c.id, buildDetailLines(c, labelFieldMetaByKey));
      return out;
    },
    [cardLabels, buildDetailLines, labelFieldMetaByKey],
  );

  /** Fetch the canvas cards and re-render their labels only — used by the
   *  card-type (no colour perspective) branch, which has no fetch of its own. */
  /** The composed logo images, as last applied to the canvas — keyed by card
   *  id AND the cell size each was built for, since the composite is
   *  card-shaped and one card can sit on the canvas at two sizes. Read by the
   *  logo pass and by the "Apply card-type icons" action, which needs it so it
   *  cannot overwrite a logo with a generic glyph. */
  const logoLookupRef = useRef<CardLogoLookup>(() => undefined);
  const lastLogoCardsRef = useRef<Card[]>([]);

  /**
   * Draw each card's own logo on its cell, and take it off cards that no longer
   * have one.
   *
   * Composing downscales and rasterises, so it is asynchronous and deliberately
   * not awaited by the view pass: colours and labels must not wait on images.
   * The canvas mutation is one synchronous step at the end, guarded against
   * landing on a diagram the reader has since navigated away from.
   */
  const applyLogosFromCards = useCallback(
    (frame: HTMLIFrameElement, cards: Card[]) => {
      const iconByType = new Map<string, string>(
        fsTypesRef.current
          .filter((tp) => tp.icon)
          .map((tp) => [tp.key, tp.icon] as const),
      );
      const colorByType = new Map(
        fsTypesRef.current.map((tp) => [tp.key, tp.color] as const),
      );
      // Switched off: hand `applyCardLogos` an empty map so it *restores* the
      // cells it took over, rather than simply not painting new ones — a card
      // that already carries a logo has to lose it when the reader turns them
      // off, not keep the one baked into the saved style.
      const wanted = showsCardLogos(cardLabels) ? cards : [];
      // Remembered so a resize can rebuild the pictures at the new size without
      // going back to the API for cards it already has.
      lastLogoCardsRef.current = cards;

      // One composite per (card, cell size) actually on the canvas. Reading the
      // geometry first is what keeps the type glyph inside the card: a picture
      // built for the plain 210x60 card puts it off a 190x40 group child, off a
      // 180x50 drill-down child, and off every card exported from the
      // dependency view (200x72).
      const byCard = new Map(wanted.filter((c) => c.logo_updated_at).map((c) => [c.id, c]));
      const boxes = new Map<string, { cardId: string; w: number; h: number }>();
      for (const b of readCardCellBoxes(frame)) {
        if (byCard.has(b.cardId)) boxes.set(logoKey(b.cardId, b.w, b.h), b);
      }

      void (async () => {
        const composed = await Promise.all(
          Array.from(boxes.entries()).map(async ([key, b]) => {
            const c = byCard.get(b.cardId) as Card;
            const image = await composeCardLogoImage(
              cardLogoUrl(c.id, c.logo_updated_at as string),
              iconByType.get(c.type),
              colorByType.get(c.type) ?? DEFAULT_LAYER_COLOR,
              b.w,
              b.h,
            );
            return image ? ([key, image] as const) : null;
          }),
        );
        if (iframeRef.current !== frame) return; // the reader moved on mid-compose
        const map = new Map(
          composed.filter((e): e is readonly [string, string] => e !== null),
        );
        logoLookupRef.current = logoLookupFor(map);
        // Display state derived from the card record, not the user's edit.
        editorOwnedWrite(frame, () => applyCardLogos(frame, logoLookupRef.current, iconByType));
      })();
    },
    [cardLabels],
  );

  // Rebuild the logos after a resize. The composite is card-shaped, so a card
  // dragged wider keeps a picture whose type glyph now stops short of the
  // corner — the same wrong-size symptom, arrived at by hand. Cheap: the cards
  // are already in hand and every unchanged cell hits the compose cache.
  useEffect(() => {
    const frame = iframeRef.current;
    if (!drawioReady || !frame) return;
    return attachCardResizeListener(frame, () => {
      const f = iframeRef.current;
      if (f && lastLogoCardsRef.current.length) {
        applyLogosFromCards(f, lastLogoCardsRef.current);
      }
    });
  }, [drawioReady, applyLogosFromCards]);

  const refreshCardDisplay = useCallback(
    async (
      frame: HTMLIFrameElement,
      ids: string[],
      wantLabels: boolean,
      { signal, isCurrent }: RequestCtx,
    ) => {
      const items = await fetchCardsByIds(ids, { signal });
      // A newer pass (another page shown, another view) owns the canvas now.
      if (!isCurrent()) return;
      editorOwnedWrite(frame, () =>
        applyCardLabels(frame, wantLabels ? buildLinesByCardId(items) : new Map()),
      );
      applyLogosFromCards(frame, items);
    },
    [buildLinesByCardId, applyLogosFromCards],
  );

  /** Refresh the set of card types on the canvas — the list both halves of the
   *  card-display dropdown are built from.
   *
   *  Deliberately its own callback rather than a by-product of `applyView`:
   *  that effect runs when the diagram id lands, which is *before* DrawIO has a
   *  graph, so its early return left the type list empty and the dropdown's
   *  attribute rows blank until something happened to re-run it — in practice,
   *  picking a colour. That made two independent settings feel ordered. */
  const refreshActiveTypeKeys = useCallback(() => {
    const snapshot = collectCanvasCards();
    if (!snapshot) return;
    setActiveTypeKeys(Array.from(snapshot.types));
  }, [collectCanvasCards]);

  /** Recompute and apply the active view to the canvas. Pulls one batched
   *  card payload (`fetchCardsByIds`, chunked so a big canvas cannot exceed
   *  the proxy's request-line limit — #1093) that both recolors every cell
   *  AND re-renders its detail lines — deliberately one fetch, not two,
   *  since both need the same full card records. */
  const applyView = useCallback(async () => {
    // Every pass supersedes the one before, whichever path it takes: a lookup
    // still in flight for the page just left (or the view just replaced) must
    // not land on the canvas, the legend or the count after this pass —
    // including the early paths below that start no request of their own.
    viewReq.cancel();
    const frame = iframeRef.current;
    if (!frame) return;
    const snapshot = collectCanvasCards();
    if (!snapshot) return;
    setActiveTypeKeys(Array.from(snapshot.types));

    const colorByType = new Map(
      fsTypesRef.current.map((tp) => [tp.key, tp.color] as const),
    );
    const restore = { colorByType, fallback: DEFAULT_LAYER_COLOR };

    if (view.kind === "card_type") {
      // Nothing to fetch: hand every view-managed cell back to its base colour.
      const { restored } = editorOwnedWrite(frame, () =>
        applyViewToGraph(frame, new Map(), restore),
      );
      setViewLegendSections([]);
      setViewAppliedCount(restored);
      if (snapshot.ids.length > 0) {
        // Fetched even when no label rows are switched on: a card's logo is
        // display state too, and `logo_updated_at` only comes with the payload.
        await viewReq.run((ctx) =>
          refreshCardDisplay(frame, snapshot.ids, hasCardLabelLines(cardLabels), ctx),
        );
      } else {
        editorOwnedWrite(frame, () => applyCardLabels(frame, new Map()));
      }
      return;
    }

    const colorMap = buildColorMap(view, fsTypesRef.current, viewResolvers);
    const described = describeView(view, fsTypesRef.current, viewResolvers);

    if (snapshot.ids.length === 0) {
      setViewLegendSections(
        described.sections.map((sec) => ({
          key: sec.key,
          title: sec.title,
          entries: [],
        })),
      );
      setViewAppliedCount(0);
      return;
    }

    try {
      await viewReq.run(async ({ signal, isCurrent }) => {
        const items = await fetchCardsByIds(snapshot.ids, { signal });
        // Nothing above this line touched the graph. A rejected fetch must not
        // leave the canvas half-reset while the toolbar advertises new rules —
        // and the 5s autosave would snapshot exactly that.
        if (!isCurrent()) return;

        const cardById = new Map(items.map((c) => [c.id, c] as const));
        const colorByCardId = new Map<string, string>();
        const onCanvas: Card[] = [];
        for (const id of snapshot.ids) {
          const c = cardById.get(id);
          if (!c) continue;
          onCanvas.push(c);
          const key = colorKeyForCard(view, c);
          if (key == null) continue; // no rule covers this card — leave it alone
          const entry = colorMap.get(key);
          if (!entry) continue;
          colorByCardId.set(id, entry.color);
        }

        if (!isCurrent()) return;
        // The editor's own repaint: a view picked in the toolbar is marked
        // unsaved where it is picked (`changeView`), not by these writes.
        const { painted } = editorOwnedWrite(frame, () => {
          const result = applyViewToGraph(frame, colorByCardId, restore);
          applyCardLabels(frame, buildLinesByCardId(items));
          return result;
        });
        applyLogosFromCards(frame, items);

        // One legend section per rule — shared with the read-only viewer.
        const { sections, coloured } = buildLegend(
          view,
          fsTypesRef.current,
          onCanvas,
          viewResolvers,
        );
        setViewLegendSections(sections);
        // Cells a rule actually coloured — not "cells touched", which used to
        // report the number greyed out whenever nothing matched.
        setViewAppliedCount(coloured > 0 ? coloured : painted);
      });
    } catch {
      setSnackMsg(t("editor.errors.applyViewFailed"));
    }
  }, [
    view,
    cardLabels,
    collectCanvasCards,
    buildLinesByCardId,
    refreshCardDisplay,
    applyLogosFromCards,
    viewResolvers,
    viewReq,
    t,
  ]);

  applyViewRef.current = () => {
    void applyView();
  };

  // Overflow ("More") menu for occasional / migration actions that don't
  // warrant a permanent toolbar button.
  const [moreMenuAnchor, setMoreMenuAnchor] = useState<null | HTMLElement>(
    null,
  );
  const openVersions = useCallback(() => {
    setMoreMenuAnchor(null);
    let modified = false;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const ui = (iframeRef.current?.contentWindow as any)?.__turboUi;
      modified = Boolean(ui?.editor?.modified);
    } catch {
      // Frame not ready — nothing drawn yet, nothing to lose.
    }
    setVersionsUnsaved(modified || totalPendingRef.current > 0);
    setVersionsOpen(true);
  }, []);
  const handleVersionRestored = useCallback(
    (_result: unknown, restoredFrom: number) => {
      // Stop the autosave first, then drop the local draft, so the reloaded
      // editor shows the restored file and no draft banner fights it.
      versionRestoredRef.current = true;
      if (id) {
        try {
          localStorage.removeItem(`turbo-ea-diagram-draft-${id}`);
        } catch {
          // localStorage may be disabled — non-fatal.
        }
      }
      setVersionsOpen(false);
      onVersionRestored(restoredFrom);
    },
    [id, onVersionRestored],
  );

  /** Why the notation actions are unavailable, shown under each entry. */
  const notationBlockedReason = metamodelReady
    ? undefined
    : metamodelLoading
      ? t("editor.notation.needsMetamodel")
      : t("editor.notation.metamodelFailed");

  /** Show / hide the relation verb on every relation edge. Display-only — the
   *  label value stays on the cell, so this is reversible and costs no data.
   *  The new state is persisted with the diagram on the next save. */
  const handleToggleRelationLabels = useCallback(() => {
    setMoreMenuAnchor(null);
    const frame = iframeRef.current;
    if (!frame) return;
    const next = !hideRelationLabelsRef.current;
    // Per edge: on an ArchiMate diagram a line drawn as ArchiMate keeps its verb hidden.
    const notationNow = notationRef.current;
    const touched = setRelationLabelsHidden(frame, (_type, style) =>
      verbHiddenAsDrawn(next, notationNow, style),
    );
    setHideRelationLabels(next);
    setSnackMsg(
      next
        ? t("editor.toolbar.relationLabelsHidden", { count: touched })
        : t("editor.toolbar.relationLabelsShown", { count: touched }),
    );
  }, [t]);

  /** Upgrade cards already on the canvas with their card-type icon. Lets users
   *  add icons to diagrams created before the icon feature existed. */
  const handleApplyIcons = useCallback(() => {
    setMoreMenuAnchor(null);
    const frame = iframeRef.current;
    if (!frame) return;
    const iconByType = new Map<string, string>(
      fsTypesRef.current
        .filter((tp) => tp.icon)
        .map((tp) => [tp.key, tp.icon] as const),
    );
    const touched = applyCardTypeIcons(frame, iconByType, logoLookupRef.current);
    setSnackMsg(
      touched > 0
        ? t("editor.toolbar.iconsApplied", { count: touched })
        : t("editor.toolbar.iconsNoneToApply"),
    );
  }, [t]);

  /** Redraw the card cells and relation lines in `target` notation —
   *  confirmed in the dialog first, one undo step on the canvas. The cards'
   *  subtypes (a subtype may map to its own element) and the relations behind
   *  the synced edges (which way each edge runs against its relation, the same
   *  data and formula as the stale check) come from one `fetchInventoryState`
   *  before the model update; when that fails nothing is changed, rather than
   *  drawing a card as the wrong element or a line the wrong way round. */
  const handleApplyNotation = useCallback(
    async (target: DiagramNotation) => {
      setNotationConfirm(null);
      const frame = iframeRef.current;
      if (!frame) return;
      if (!metamodelReadyRef.current) {
        setSnackMsg(t("editor.notation.metamodelMissing"));
        return;
      }
      const snapshot = collectCanvasCards();
      const syncedEdges = scanSyncedRelationEdges(frame);
      const ids = Array.from(
        new Set([
          ...(snapshot?.ids ?? []),
          ...syncedEdges.flatMap((e) => [e.sourceCardId, e.targetCardId]),
        ]),
      ).filter(Boolean);
      const subtypeById = new Map<string, string | null | undefined>();
      const incomingByEdge = new Map<string, boolean>();
      const needCards = target === "archimate" && (snapshot?.ids.length ?? 0) > 0;
      if ((needCards || syncedEdges.length > 0) && ids.length > 0) {
        try {
          const inventory = await fetchInventoryState(ids);
          for (const c of inventory.cardById.values()) subtypeById.set(c.id, c.subtype);
          for (const e of syncedEdges) {
            const relation = inventory.relationById.get(e.relationId);
            if (!relation) continue;
            const runsAgainst = runsAgainstType(
              relTypesRef.current.find((x) => x.key === relation.type),
              relation.source?.type,
              relation.target?.type,
            );
            incomingByEdge.set(e.edgeCellId, drawnEdgeIncoming(e, relation, runsAgainst));
          }
        } catch {
          setSnackMsg(t("editor.notation.failed"));
          return;
        }
      }
      if (iframeRef.current !== frame) return;
      if (!metamodelReadyRef.current) {
        setSnackMsg(t("editor.notation.metamodelMissing"));
        return;
      }
      const from = notationRef.current;
      const reapplied = target === from;
      // Unknown type: assume it may carry a flow, so a lone arrowhead stays ambiguous.
      // A loaded type carries a flow when it declares the attribute. A type that
      // is not loaded (hidden) is only read here for a stamped line going back
      // to standard, and its stamp says it: a Flow line's markers may encode a
      // flow (forward, reverse or both), any other relationship's do not.
      const relationTypeHasFlow = (key: string | null, drawnAs?: RelationEdgeArchimate) => {
        const rt = relTypesRef.current.find((x) => x.key === key);
        if (!rt) return drawnAs?.relationship === "flow";
        return (rt.attributes_schema ?? []).some((f) => f.key === "flowDirection");
      };
      // Lines left as drawn although the diagram changes notation under them:
      // their type is not loaded, or which way they run cannot be read.
      let linesLeft = 0;
      const { converted, edges, leftUnloaded } = applyDiagramNotation(
        frame,
        target,
        // A card type the loaded metamodel does not have (hidden by an admin)
        // is not "unmapped": with no known colour or icon its cards are left
        // exactly as drawn, in either direction, and the user is told.
        ({ cardId, cardType }) =>
          fsTypesRef.current.some((x) => x.key === cardType)
            ? lookForType(cardType, subtypeById.get(cardId), target)
            : null,
        {
          // The edge half: markers, dashes, the pending marker and the label
          // visibility follow the notation; everything else on the edge stays.
          edgeStyle: ({ cell, style }) => {
            const value = cell.value;
            const type = value.getAttribute("relationType");
            // Toward ArchiMate a line of a relation type the metamodel did not
            // load has no relationship to be drawn as: left as drawn, and the
            // user is told. Toward standard its own stamp is all it needs.
            if (target === "archimate" && !relTypesRef.current.some((x) => x.key === type)) {
              if (!readEdgeArchimate(style)) linesLeft += 1;
              return null;
            }
            const pending = value.getAttribute("pending") === "1";
            const hides = hideRelationLabelsRef.current;
            // How the line is drawn NOW is its own stamp, never the live
            // mapping (an admin may have changed it since); how it is to be
            // drawn is the mapping.
            const drawnAs = readEdgeArchimate(style);
            const archimate = edgeArchimate(type, target);
            // A standard line staying standard (no relationship to draw it as)
            // is the user's line: markers, dashes and all are left as they are,
            // in every direction of the action; only the verb follows the rule.
            if (!archimate && !drawnAs) return withRelationLabelHidden(style, hides);
            const flow = readFlowDirection(value.getAttribute("flowDirection"));
            // A pending edge says itself which way it runs (the picker stamps
            // both), a synced one is read against its relation, and a
            // `reversed` stamp is only ever written for an edge that runs
            // against its relation.
            const incoming = pending
              ? value.getAttribute("reversed") === "1"
              : (incomingByEdge.get(cell.id) ??
                (value.getAttribute("reversed") === "1" ? true : undefined));
            // Anything else — a Dependencies-report export, an expansion whose
            // relation is gone — is read from the arrowheads it shows now, or
            // left alone when they cannot say; then its verb follows how it is
            // still drawn, on the diagram's new notation.
            const direction =
              incoming !== undefined
                ? { incoming, flow }
                : edgeDirectionFromMarkers(style, {
                    drawnAs,
                    next: archimate,
                    flow,
                    typeHasFlow: relationTypeHasFlow(type, drawnAs),
                  });
            if (!direction) {
              // Counted when the drawing it wanted differs from the one it has.
              if (!sameEdgeDrawing(archimate, drawnAs)) linesLeft += 1;
              return withRelationLabelHidden(style, verbHiddenAsDrawn(hides, target, style));
            }
            return restyleRelationEdge(style, {
              ...direction,
              pending,
              hideLabel: relationLabelHidden(hides, archimate !== undefined),
              archimate,
            });
          },
        },
      );
      notationRef.current = target;
      setNotation(target);
      // A child re-expanded later is drawn in the new notation, not restored in
      // the style it had before; where the user put it is still remembered.
      for (const [cellId, memory] of groupMemoryRef.current) {
        groupMemoryRef.current.set(cellId, forgetChildStyles(memory));
      }
      // The notation rides in `data`, not the XML: tell DrawIO the diagram has
      // unsaved changes even when no cell needed redrawing.
      postToDrawIO({ action: "status", modified: true });
      // One whole-sentence message per action, with or without the note on
      // what was left as drawn: no translated fragments joined in code.
      const left = (leftUnloaded ?? 0) + linesLeft;
      const counts = { cards: converted, lines: edges, left };
      const message =
        target === "archimate"
          ? reapplied
            ? left > 0
              ? t("editor.notation.updatedArchimateWithLeft", counts)
              : t("editor.notation.updatedArchimate", counts)
            : left > 0
              ? t("editor.notation.appliedArchimateWithLeft", counts)
              : t("editor.notation.appliedArchimate", counts)
          : left > 0
            ? t("editor.notation.appliedStandardWithLeft", counts)
            : t("editor.notation.appliedStandard", counts);
      setSnackMsg(message);
      // Logos and view colours follow the new shapes (a stencil cell takes no logo).
      applyViewRef.current();
    },
    [collectCanvasCards, lookForType, edgeArchimate, postToDrawIO, t],
  );

  /* Self-heal the relation verbs once DrawIO is ready: the setting normally
     rides in the saved cell styles, but re-asserting it keeps the stored flag
     and the canvas in step if they ever diverge (a no-op when they agree — the
     helper skips cells in the right state). Decided per line from how it is
     drawn (its ArchiMate stamp), so it needs no metamodel and cannot strip a
     verb because the relation types have not arrived. */
  useEffect(() => {
    if (!drawioReady) return;
    const frame = iframeRef.current;
    if (!frame) return;
    const hides = hideRelationLabelsRef.current;
    const notationNow = notationRef.current;
    if (!hides && notationNow !== "archimate") return;
    editorOwnedWrite(frame, () =>
      setRelationLabelsHidden(frame, (_type, style) => verbHiddenAsDrawn(hides, notationNow, style)),
    );
  }, [drawioReady]);

  // Re-apply the view when the diagram is first loaded or the user picks a new
  // perspective. Deliberately keyed on the diagram *id*, not the diagram object:
  // `saveDiagram` calls `setDiagram`, so depending on the object re-ran the whole
  // view pass — including its `/cards?ids=` round-trip — after every single save
  // (discussion #905). Synced-cell additions still re-apply via the
  // syncOpen / refreshSyncPanel hooks.
  // Also gated on `drawioReady`: `diagramId` lands well before DrawIO has a
  // graph, so on a fresh load this fired once, `collectCanvasCards()` returned
  // null, and the pass returned having done nothing. That went unnoticed for
  // as long as the pass only set colours and label text, because both are
  // saved *into the diagram XML* and so are already on the canvas when it
  // opens. A logo is not — it is derived from the card record at display time
  // — so opening a diagram showed no logos at all until something happened to
  // re-run the pass, in practice picking a view. Same shape as the bug the
  // comment on `refreshActiveTypeKeys` describes.
  useEffect(() => {
    if (!diagramId || !drawioReady) return;
    void applyView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diagramId, drawioReady, view, cardLabels]);

  // Another page on screen: hang the expand / collapse overlays on its cards,
  // paint the view and card labels onto it, and check it and the sync panel
  // against the inventory — the same passes the page shown at load gets.
  useEffect(() => {
    if (shownPageEpoch === 0) return;
    const f = iframeRef.current;
    if (!f) return;
    refreshCardOverlays(f, requestCollapseGroup, handleChevron);
    refreshSyncPanel();
    void runStaleCheck();
    void applyView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownPageEpoch]);

  /* ---------- Restore banner: replace the XML with the locally-saved draft ---------- */
  const acceptRestore = useCallback(() => {
    if (!restoreBanner) return;
    // First: wipe stale state from the previous canvas. Otherwise the
    // periodic edge-deletion diff scan would compare the draft's live
    // edges against a side-table still carrying entries from the
    // canvas-being-replaced, see those entries as "missing", and fire
    // false "Delete this relation?" dialogs with empty endpoint names
    // (their source/target cells have already been removed).
    registeredCellIdsRef.current.clear();
    edgeRelationMapRef.current.clear();
    setPendingRelRemovals([]);
    setDeleteRelationQueue([]);
    // Pre-seed the registered-cells set + edge → relation side-table
    // from the draft XML BEFORE handing it to DrawIO. Without this, the
    // synchronous CELLS_ADDED events fired by the load would see the
    // restored cards as "unregistered" and silently dedupe them into
    // grey unlinked stubs.
    // Only the page DrawIO will show: it keeps the page on screen when the
    // restored file has a page of that id, else it opens the first. Cells of
    // the other pages are not in the live model, and an edge seeded from one
    // would read as deleted to the diff scan.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ui = (iframeRef.current?.contentWindow as any)?.__turboUi;
    let shownPageId: string | null = null;
    try {
      const pageId: unknown = ui?.currentPage?.getId?.();
      if (typeof pageId === "string") shownPageId = pageId;
    } catch {
      // No page model — the first page is shown.
    }
    const shownPage = pageModelXml(restoreBanner.xml, shownPageId) ?? "";
    for (const id of extractCardCellIdsFromXml(shownPage)) {
      registeredCellIdsRef.current.add(id);
    }
    for (const meta of extractEdgeRelationsFromXml(shownPage)) {
      edgeRelationMapRef.current.set(meta.edgeCellId, {
        relationId: meta.relationId,
        relationType: meta.relationType,
        // Resolve to the metamodel's human label so the eventual
        // delete-confirm dialog says "uses" rather than the raw key.
        relationLabel:
          humanRelationLabel(meta.relationType) || meta.relationLabel,
        sourceName: "",
        targetName: "",
      });
    }
    // Suppress tombstones + dedup during the load — DrawIO will fire
    // CELLS_REMOVED for every old cell as it replaces the canvas, and
    // those aren't user-initiated deletes.
    restoreInProgressRef.current = true;
    if (restoreBanner.notation) {
      notationRef.current = restoreBanner.notation;
      setNotation(restoreBanner.notation);
    }
    postToDrawIO({ action: "load", xml: restoreBanner.xml, autosave: 0 });
    // 400 ms gives DrawIO enough time to complete the swap on slow
    // browsers while keeping the suppression tight enough that a real
    // user deletion right after won't be missed. After the window
    // closes we re-seed from the LIVE model — pre-seed from the XML
    // is best-effort, this is the authoritative pass.
    window.setTimeout(() => {
      const f = iframeRef.current;
      if (f) {
        for (const id of collectExistingCardCellIds(f)) {
          registeredCellIdsRef.current.add(id);
        }
        for (const meta of collectExistingEdgeRelations(f)) {
          if (!edgeRelationMapRef.current.has(meta.edgeCellId)) {
            edgeRelationMapRef.current.set(meta.edgeCellId, {
              relationId: meta.relationId,
              relationType: meta.relationType,
              relationLabel:
                humanRelationLabel(meta.relationType) || meta.relationLabel,
              sourceName: "",
              targetName: "",
            });
          }
        }
        // Re-attach chevron + collapse overlays. DrawIO's load action
        // replaces the canvas, so the overlays we hung off the previous
        // cells are gone — without this re-attach the user has no way
        // to expand any card in the restored diagram.
        refreshCardOverlays(f, requestCollapseGroup, handleChevron);
      }
      restoreInProgressRef.current = false;
      // The restored file is not what the server holds: DrawIO's load
      // cleared its modified flag, so set it again — Save is due, and the
      // draft keeps being written until it happens.
      postToDrawIO({ action: "status", modified: true });
    }, 400);
    setRestoreBanner(null);
    setSnackMsg(t("editor.restored"));
    // handleCollapseGroup + handleChevron are stable useCallbacks; we'd
    // include them here but doing so creates a forward-ref cycle in TS
    // because acceptRestore is declared earlier in the function body.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restoreBanner, postToDrawIO, t]);

  const dismissRestore = useCallback(() => {
    if (id) localStorage.removeItem(`turbo-ea-diagram-draft-${id}`);
    setRestoreBanner(null);
  }, [id]);

  /* ---------- Render ---------- */
  if (!canManage) {
    return <Navigate to={`/diagrams/${id ?? ""}`} replace />;
  }
  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }
  if (!diagram)
    return <Typography color="error">{t("editor.notFound")}</Typography>;

  const iframeSrc = `${DRAWIO_BASE_URL}?${buildDrawioUrlParams(drawioLibs)}`;

  return (
    <Box
      sx={{
        // Dynamic viewport height (Safari 15.4+, Chrome, Firefox); falls back
        // to `vh` on older browsers via @supports. `100vh` on iPad Safari
        // returns the larger layout-viewport size while the URL bar is
        // visible, so the editor extended past the visible area and the
        // toolbar drifted out of reach. `dvh` tracks the actual visible
        // viewport, which keeps the toolbar inside it.
        height: "calc(100vh - 64px)",
        "@supports (height: 100dvh)": {
          height: "calc(100dvh - 64px)",
        },
        m: -3,
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Toolbar */}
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
        <IconButton size="small" onClick={() => navigate(`/diagrams/${id}`)}>
          <MaterialSymbol icon="arrow_back" size={20} />
        </IconButton>
        <Typography
          variant="subtitle1"
          fontWeight={600}
          noWrap
          sx={{ flex: 1 }}
        >
          {diagram.name}
        </Typography>
        {saving && <CircularProgress size={16} sx={{ ml: 1 }} />}

        {/* Overflow menu for occasional actions (e.g. one-off migration of an
            older diagram to show the card-type icons). */}
        <Tooltip title={t("editor.toolbar.moreActions")}>
          <IconButton
            size="small"
            onClick={(e) => setMoreMenuAnchor(e.currentTarget)}
          >
            <MaterialSymbol icon="more_vert" size={20} />
          </IconButton>
        </Tooltip>
        <Menu
          anchorEl={moreMenuAnchor}
          open={Boolean(moreMenuAnchor)}
          onClose={() => setMoreMenuAnchor(null)}
        >
          {/* Every direct child is a MenuItem, so MenuList's focus and arrow
              keys reach them; a disabled item says why under its label (a
              Tooltip would need a wrapper that takes the item's focus). */}
          <MenuItem onClick={handleApplyIcons} disabled={notation === "archimate"}>
            <ListItemIcon>
              <MaterialSymbol icon="emoji_symbols" size={20} />
            </ListItemIcon>
            <ListItemText
              primary={t("editor.toolbar.applyIcons")}
              secondary={notation === "archimate" ? t("editor.notation.iconsDisabled") : undefined}
              slotProps={{ secondary: { sx: MENU_HINT_SX } }}
            />
          </MenuItem>
          {/* Re-running the notation redraws mapped cards and lines to the
              current mapping, after an admin changed it or a colour. */}
          {notation === "archimate" && (
            <MenuItem
              disabled={!metamodelReady}
              onClick={() => {
                setMoreMenuAnchor(null);
                setNotationConfirm("archimate");
              }}
            >
              <ListItemIcon>
                <MaterialSymbol icon="sync" size={20} />
              </ListItemIcon>
              <ListItemText
                primary={t("editor.notation.updateArchimate")}
                secondary={notationBlockedReason}
                slotProps={{ secondary: { sx: MENU_HINT_SX } }}
              />
            </MenuItem>
          )}
          <MenuItem
            disabled={!metamodelReady}
            onClick={() => {
              setMoreMenuAnchor(null);
              setNotationConfirm(notation === "archimate" ? "standard" : "archimate");
            }}
          >
            <ListItemIcon>
              <MaterialSymbol icon="schema" size={20} />
            </ListItemIcon>
            <ListItemText
              primary={
                notation === "archimate"
                  ? t("editor.notation.applyStandard")
                  : t("editor.notation.applyArchimate")
              }
              secondary={notationBlockedReason}
              slotProps={{ secondary: { sx: MENU_HINT_SX } }}
            />
          </MenuItem>
          <MenuItem onClick={openVersions}>
            <ListItemIcon>
              <MaterialSymbol icon="history" size={20} />
            </ListItemIcon>
            <ListItemText primary={t("versions.open")} />
          </MenuItem>
          {/* In ArchiMate notation the control still governs the relations
              without a mapping; a mapped relation never shows its verb. */}
          <MenuItem onClick={handleToggleRelationLabels}>
            <ListItemIcon>
              <MaterialSymbol
                icon={hideRelationLabels ? "label" : "label_off"}
                size={20}
              />
            </ListItemIcon>
            <ListItemText
              primary={
                hideRelationLabels
                  ? t("editor.toolbar.showRelationLabels")
                  : t("editor.toolbar.hideRelationLabels")
              }
              secondary={
                notation === "archimate" ? t("editor.notation.labelsMappedHidden") : undefined
              }
              slotProps={{ secondary: { sx: MENU_HINT_SX } }}
            />
          </MenuItem>
        </Menu>

        {/* View perspective dropdown (Phase 5) */}
        {/* Two settings, two buttons. Per-type colour rules make that list one
            row per field per card type, so sharing a menu meant scrolling past
            every colour option to reach the display fields. */}
        <ColorBySelector
          onOpen={refreshActiveTypeKeys}
          activeTypeKeys={activeTypeKeys}
          types={fsTypes}
          current={view}
          onChange={changeView}
        />
        <ShowOnCardSelector
          onOpen={refreshActiveTypeKeys}
          activeTypeKeys={activeTypeKeys}
          types={fsTypes}
          labels={cardLabels}
          onChange={changeCardLabels}
          // Offered here rather than as a shared row inside the picker: the
          // Layered Dependency View already carries the same switch in its own
          // View options, and a shared row would give that surface two
          // controls for one setting.
          extraLines={[
            {
              key: "showLogos",
              label: t("editor.showCardLogos"),
              checked: showsCardLogos(cardLabels),
              onSet: (checked) =>
                changeCardLabels({ ...cardLabels, showLogos: checked }),
            },
          ]}
        />

        {/* Sync button — louder when there are unsynced changes so users
            don't accidentally walk away with pending work. */}
        <Tooltip
          title={
            totalPending > 0
              ? t("editor.toolbar.syncTooltipPending", { count: totalPending })
              : staleItems.length > 0
                ? t("editor.toolbar.syncTooltipStale", {
                    count: staleItems.length,
                  })
                : t("editor.toolbar.syncTooltip")
          }
        >
          {/* Info badge = pull-side inventory changes awaiting review;
              deliberately NOT folded into totalPending, which drives the
              push-side warning styling and the beforeunload guard. */}
          <Badge
            badgeContent={staleItems.length}
            color="info"
            overlap="rectangular"
          >
            <Button
              size="small"
              variant={totalPending > 0 ? "contained" : "outlined"}
              color={totalPending > 0 ? "warning" : "inherit"}
              startIcon={
                <MaterialSymbol
                  icon={totalPending > 0 ? "warning" : "sync"}
                  size={18}
                />
              }
              onClick={() => setSyncOpen(true)}
              sx={{
                textTransform: "none",
                minWidth: 0,
                px: 1.5,
                py: 0.25,
                fontSize: "0.8rem",
                fontWeight: totalPending > 0 ? 700 : 500,
                animation:
                  totalPending > 0
                    ? "turboea-pulse 1.6s ease-in-out infinite"
                    : "none",
                "@keyframes turboea-pulse": {
                  "0%,100%": { boxShadow: `0 0 0 0 ${alpha(WARNING_STRONG_COLOR, 0.5)}` },
                  "50%": { boxShadow: `0 0 0 6px ${alpha(WARNING_STRONG_COLOR, 0)}` },
                },
              }}
            >
              {totalPending > 0
                ? t("editor.toolbar.unsyncedCount", { count: totalPending })
                : t("editor.toolbar.sync")}
            </Button>
          </Badge>
        </Tooltip>
      </Box>

      {restoreBanner && (
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            px: 2,
            py: 1,
            bgcolor: "warning.light",
            color: "warning.contrastText",
            borderBottom: "1px solid",
            borderColor: "divider",
          }}
        >
          <MaterialSymbol icon="history" size={20} />
          <Typography variant="body2" sx={{ flex: 1 }}>
            {t("editor.restore.banner", {
              when: new Date(restoreBanner.savedAt).toLocaleString(),
            })}
          </Typography>
          <Button size="small" variant="contained" onClick={acceptRestore}>
            {t("editor.restore.accept")}
          </Button>
          <Button size="small" onClick={dismissRestore}>
            {t("editor.restore.discard")}
          </Button>
        </Box>
      )}

      {/* DrawIO canvas */}
      <Box sx={{ flex: 1, display: "flex", overflow: "hidden" }}>
        <Box sx={{ flex: 1, position: "relative" }}>
          <iframe
            ref={iframeRef}
            src={iframeSrc}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: "100%",
              border: "none",
            }}
            title={t("editor.title")}
          />
          {viewLegendSections.length > 0 && !popupMenuOpen && (
            <DiagramViewLegend
              sections={viewLegendSections}
              appliedCount={viewAppliedCount}
              onReset={() => changeView({ kind: "card_type" })}
            />
          )}
        </Box>
      </Box>

      {/* Dialogs */}
      <InsertCardsDialog
        open={pickerOpen}
        // Change Linked Card / Link to Existing Card open this dialog with a
        // relink target set — pick a single card and apply it immediately.
        mode={relinkTargetCellId ? "single" : "multi"}
        onClose={() => {
          setPickerOpen(false);
          contextInsertPosRef.current = null;
          setRelinkTargetCellId(null);
        }}
        onInsert={handleInsertCard}
      />

      <CreateOnDiagramDialog
        open={createOpen}
        types={fsTypes}
        prefillName={convertPrefillName}
        onClose={() => {
          setCreateOpen(false);
          contextInsertPosRef.current = null;
          setConvertTargetCellId(null);
          setConvertPrefillName("");
        }}
        onCreate={handleCreateCard}
      />

      <RelationPickerDialog
        open={relPickerOpen}
        endpoints={pendingEdgeRef.current}
        relationTypes={relationTypes}
        onClose={handleRelationCancelled}
        onSelect={handleRelationPicked}
      />

      <DiagramSyncPanel
        open={syncOpen}
        onClose={() => setSyncOpen(false)}
        pendingCards={pendingCards}
        pendingRels={pendingRels}
        pendingRelRemovals={pendingRelRemovals}
        pendingParentChanges={pendingParentChanges}
        staleItems={staleItems}
        syncing={syncing}
        onSyncAll={handleSyncAll}
        onSyncFS={handleSyncFS}
        onSyncRel={handleSyncRel}
        onRemoveFS={handleRemoveFS}
        onRemoveRel={handleRemoveRel}
        onSyncRelRemoval={handleSyncRelRemoval}
        onDiscardRelRemoval={handleDiscardRelRemoval}
        onSyncParentChange={handleSyncParentChange}
        onDiscardParentChange={handleDiscardParentChange}
        onAcceptStale={handleAcceptStale}
        onRemoveStaleCard={handleRemoveStaleCard}
        onRemoveStaleEdge={handleRemoveStaleEdge}
        onAcceptStaleFlow={handleAcceptStaleFlow}
        onAcceptAllStale={handleAcceptAllStale}
        onCheckUpdates={handleCheckUpdates}
        checkingUpdates={checkingUpdates}
      />

      <CardDetailSidePanel
        cardId={selectedCardId}
        open={!!selectedCardId}
        onClose={() => setSelectedCardId(null)}
      />

      <ExpandMenu
        target={expandMenuTarget}
        onClose={() => setExpandMenuTarget(null)}
        onPick={handleExpandPick}
      />

      {/* Parent-change confirmation. Fires when a card is dragged
          into / out of a same-type container; one dialog per event so
          the user sees a clean "this child / that parent" decision. */}
      <Dialog
        open={parentChangeQueue.length > 0}
        onClose={handleCancelParentChange}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>
          {parentChangeQueue.length > 0 &&
          parentChangeQueue[0].kind === "attach"
            ? t("editor.parentChange.attachTitle")
            : t("editor.parentChange.detachTitle")}
        </DialogTitle>
        <DialogContent>
          {parentChangeQueue.length > 0 && (
            <DialogContentText>
              {parentChangeQueue[0].kind === "attach"
                ? t("editor.parentChange.attachBody", {
                    child: parentChangeQueue[0].cardName || "?",
                    parent: parentChangeQueue[0].parentCardName || "?",
                  })
                : t("editor.parentChange.detachBody", {
                    child: parentChangeQueue[0].cardName || "?",
                    parent: parentChangeQueue[0].parentCardName || "?",
                  })}
            </DialogContentText>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCancelParentChange}>
            {t("editor.parentChange.no")}
          </Button>
          <Button
            variant="contained"
            color="primary"
            onClick={handleConfirmParentChange}
            autoFocus
          >
            {t("editor.parentChange.yes")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Edge-deletion confirmation. One dialog per queued tombstone — we
          process them serially so the user sees a clear "this one"
          decision rather than a bulk dropdown. */}
      <Dialog
        open={deleteRelationQueue.length > 0}
        onClose={handleCancelDeleteRelation}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>{t("editor.deleteRelation.title")}</DialogTitle>
        <DialogContent>
          {deleteRelationQueue.length > 0 && (
            <DialogContentText>
              {t("editor.deleteRelation.body", {
                source: deleteRelationQueue[0].sourceName || "?",
                target: deleteRelationQueue[0].targetName || "?",
                label:
                  deleteRelationQueue[0].relationLabel ||
                  deleteRelationQueue[0].relationType ||
                  "—",
              })}
            </DialogContentText>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCancelDeleteRelation}>
            {t("editor.deleteRelation.no")}
          </Button>
          <Button
            variant="contained"
            color="warning"
            onClick={handleConfirmDeleteRelation}
            autoFocus
          >
            {t("editor.deleteRelation.yes")}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={notationConfirm !== null}
        onClose={() => setNotationConfirm(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>
          {notationConfirm === "archimate"
            ? notation === "archimate"
              ? t("editor.notation.confirmUpdateTitle")
              : t("editor.notation.confirmArchimateTitle")
            : t("editor.notation.confirmStandardTitle")}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {notationConfirm === "archimate"
              ? notation === "archimate"
                ? t("editor.notation.confirmUpdateBody")
                : t("editor.notation.confirmArchimateBody")
              : t("editor.notation.confirmStandardBody")}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setNotationConfirm(null)}>
            {t("common:actions.cancel")}
          </Button>
          <Button
            variant="contained"
            onClick={() => {
              if (notationConfirm) void handleApplyNotation(notationConfirm);
            }}
          >
            {notationConfirm === "archimate" && notation === "archimate"
              ? t("editor.notation.confirmUpdate")
              : t("editor.notation.confirm")}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={collapseConfirm !== null}
        onClose={() => setCollapseConfirm(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>{t("editor.collapseGroup.title")}</DialogTitle>
        <DialogContent>
          {collapseConfirm !== null && (
            <DialogContentText>
              {t("editor.collapseGroup.body", { count: collapseConfirm.count })}
            </DialogContentText>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCollapseConfirm(null)}>
            {t("editor.collapseGroup.cancel")}
          </Button>
          <Button
            variant="contained"
            color="warning"
            onClick={() => {
              if (collapseConfirm) {
                handleCollapseGroup(
                  collapseConfirm.cellId,
                  collapseConfirm.cardId,
                );
              }
              setCollapseConfirm(null);
            }}
            autoFocus
          >
            {t("editor.collapseGroup.confirm")}
          </Button>
        </DialogActions>
      </Dialog>

      {id && (
        <DiagramVersionsDialog
          open={versionsOpen}
          diagramId={id}
          onClose={() => setVersionsOpen(false)}
          onRestored={handleVersionRestored}
          unsavedChanges={versionsUnsaved}
        />
      )}

      <Snackbar
        open={!!snackMsg}
        autoHideDuration={3000}
        onClose={() => setSnackMsg("")}
        message={snackMsg}
      />
    </Box>
  );
}
