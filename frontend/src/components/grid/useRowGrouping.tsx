import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import type { AgGridReact } from "ag-grid-react";
import type { GridApi, IRowNode } from "ag-grid-community";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useIsRtl } from "@/hooks/useIsRtl";
import { readableTextColor } from "@/lib/color";
import {
  buildGroupedRows,
  buildTreeLayout,
  collapsedParentsForLevel,
  collapsedSetForFocus,
  glueGroups,
  groupKeyOn,
  sameIdSet,
  treeLevelOf,
  type GroupAxis,
  type GroupedRow,
  type GroupHeaderAnchor,
  type GroupInfo,
  type TreeAccess,
  type TreeInfo,
} from "./rowGrouping";

/**
 * The element the sticky bars are portaled into: AG Grid's layer of scrolled
 * rows. Its top edge is `rowTop` 0 and it grows to the full content height, so
 * a group's `rowTop` is the bar's offset as it stands.
 */
export const STICKY_HOST_PARENT = ".ag-grid-scrolling-rows";

/**
 * Where a bar sits inside the one box that scrolls, in AG Grid's own numbers.
 * The header row and any pinned top rows scroll in the same viewport as the
 * rows and are themselves stuck to its top, so a bar pins under them; the
 * viewport's width is what the real full-width row takes as well
 * (`.ag-full-width-anchor`).
 *
 * These are PRIVATE custom properties. Nothing public carries the same values
 * in CSS, and reading them from the DOM would mean scroll- or resize-driven
 * JS again (see `StickyGroupHeader` for why that was given up).
 * `agGridInternals.sourceScan.test.ts` fails when an AG Grid bump drops one.
 */
export const STICKY_BAR_TOP =
  "calc(var(--ag-internal-header-rows-height, 0px) + var(--ag-internal-top-rows-height, 0px))";
export const STICKY_BAR_WIDTH = "var(--ag-internal-grid-viewport-width, 100%)";

/** A group header's geometry plus the pixel span of its rows — the sticky
 * range its bar is allowed to pin within. */
interface StickyGroupAnchor extends GroupHeaderAnchor {
  span: number;
}

/**
 * Stateful half of grid row grouping (see rowGrouping.ts): collapse state,
 * group-header selection, representative members under active grid filters,
 * and the grid props that wire it all into an AG Grid Community instance.
 *
 * Usage (see InventoryPage for the full-featured wiring, RiskRegisterPage /
 * AdrGrid for the minimal one):
 *
 *   const grouping = useRowGrouping(gridRef, { rows, axes, groupBy });
 *   <Box sx={{ ...grouping.sx }}>            // sticky bar positions against this
 *     <AgGridReact
 *       rowData={grouping.rowData}
 *       {...grouping.gridProps}
 *       rowSelection={{ mode: "multiRow", isRowSelectable: grouping.isRowSelectable }}
 *       getRowId={(p) => grouping.groupRowId(p.data)}
 *       onFilterChanged={grouping.handleFilterChanged}   // or chain into yours
 *       onModelUpdated={grouping.handleModelUpdated}     // or chain into yours
 *     />
 *     {grouping.stickyHeader}
 *   </Box>
 *
 * Pages with their own onRowClicked / getRowStyle / selection handlers must
 * early-return on `grouping.isGroupRow(data)`.
 */

/** Handlers the header rows receive via the grid `context`. */
export interface GroupRowContext {
  toggleGroupCollapse: (key: string) => void;
  selectGroup: (key: string, select: boolean) => void;
  getGroupMemberNodes: (key: string) => IRowNode[];
  /** Whether this grid has row selection — hides the header checkbox when not. */
  selectable: boolean;
  /** Tree layer: a row's depth / ancestor crumb / collapse state, or undefined
   * when the tree is off (cell renderers then render exactly as before). */
  getTreeInfo?: (id: string) => TreeInfo | undefined;
  /** Tree layer: collapse or expand one parent's branch. */
  toggleParentCollapse?: (id: string) => void;
}

interface GroupHeaderRowProps {
  data?: GroupedRow<unknown>;
  api: GridApi;
  context?: GroupRowContext;
}

/**
 * Full-width group header row: chevron, optional select-all checkbox, label,
 * count chip. The checkbox selects every *displayed* member of the group —
 * the update mechanic is select + the page's own bulk actions (deliberately
 * no drag-and-drop, discussion #933). Checked/indeterminate state is derived
 * from the grid's own selection, recomputed on every selectionChanged /
 * modelUpdated event, so the header can never disagree with the grid.
 */
export function GroupHeaderRow({ data, api, context }: GroupHeaderRowProps) {
  const { t } = useTranslation("common");
  const isRtl = useIsRtl();
  const info = data?.__group;

  const [memberState, setMemberState] = useState({ displayed: 0, selected: 0 });

  // A LAYOUT effect, not a plain one: it runs after the DOM is mutated but
  // BEFORE the browser paints, so the measured count and selection land in the
  // same frame as the label. With a plain effect the first paint of any
  // expanded header shows the seed values — "0/25", checkbox clear — and
  // corrects a frame later. That flash is invisible on a row that scrolls into
  // view once, but the sticky bar re-runs this at every group boundary, which
  // is exactly where it reads as flicker.
  useLayoutEffect(() => {
    if (!info || !context) return;
    const compute = () => {
      const nodes = context.getGroupMemberNodes(info.key);
      let selected = 0;
      for (const n of nodes) if (n.isSelected()) selected++;
      setMemberState({ displayed: nodes.length, selected });
    };
    compute();
    api.addEventListener("selectionChanged", compute);
    api.addEventListener("modelUpdated", compute);
    return () => {
      // The grid may already be destroyed when the row unmounts.
      try {
        api.removeEventListener("selectionChanged", compute);
        api.removeEventListener("modelUpdated", compute);
      } catch {
        // ignore
      }
    };
  }, [api, context, info]);

  const handleToggle = useCallback(() => {
    if (info && context) context.toggleGroupCollapse(info.key);
  }, [context, info]);

  if (!info) return null;

  // A collapsed group has no member rows in the grid — fall back to the
  // pre-grid-filter count (grid filters auto-expand groups, so the two
  // regimes never overlap). Members hidden under a collapsed tree parent are
  // not grid rows either; add them back so a collapsed branch does not read
  // as a filtered-down group ("3/10").
  const shown = memberState.displayed + (info.treeHidden ?? 0);
  const displayed = info.collapsed ? info.count : shown;
  const allSelected = memberState.selected > 0 && memberState.selected >= memberState.displayed;
  const countLabel =
    !info.collapsed && shown < info.count ? `${shown}/${info.count}` : `${displayed}`;

  return (
    <Box
      onClick={handleToggle}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.5,
        height: "100%",
        px: 1,
        bgcolor: "action.hover",
        borderBottom: 1,
        borderColor: "divider",
        cursor: "pointer",
        userSelect: "none",
      }}
    >
      <MaterialSymbol
        icon="expand_more"
        size={20}
        style={{
          transform: info.collapsed ? `rotate(${isRtl ? 90 : -90}deg)` : undefined,
          transition: "transform 0.15s",
        }}
      />
      {context?.selectable !== false && (
        <Checkbox
          size="small"
          checked={!info.collapsed && allSelected}
          indeterminate={!info.collapsed && memberState.selected > 0 && !allSelected}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => context?.selectGroup(info.key, e.target.checked)}
          inputProps={{ "aria-label": t("groupBy.selectGroup", { group: info.label }) }}
          sx={{ p: 0.5 }}
        />
      )}
      {info.color ? (
        // The grouped field's own option color, as the cell chips render it —
        // readableTextColor keeps the label legible in light and dark alike.
        <Chip
          label={info.label}
          size="small"
          sx={{
            height: 20,
            fontWeight: 600,
            bgcolor: info.color,
            color: readableTextColor(info.color),
          }}
        />
      ) : (
        <Typography variant="body2" fontWeight={600} noWrap>
          {info.label}
        </Typography>
      )}
      <Chip label={countLabel} size="small" sx={{ height: 20 }} />
    </Box>
  );
}

/** Wrapper styling the sticky bar needs: it is positioned against the Box that
 * wraps the grid. Reached by pages as `grouping.sx`, spread alongside
 * `columnFreeze.sx` / `cellMenu.sx`. */
// Wrapper styling. Grid popups no longer render inside the wrapper at all
// (popupParent: document.body in agGridSetup.ts), which is what keeps them
// clear of the sticky group bars' compositing layers on WebKit.
const rowGroupingSx = {
  position: "relative",
  // While the sticky bars are rendering, the REAL full-width group rows
  // never need to paint: each bar overlays its row pixel-exactly and carries
  // the same GroupHeaderRow. Hiding the rows makes a duplicated header
  // impossible BY CONSTRUCTION — WebKit repositions non-composited sticky
  // elements a beat late on scroll direction changes, and with the rows
  // visible that lag exposed the real header next to the bar for a few px.
  // Gated on the bar wrappers actually existing, so autoHeight grids (which
  // render no bars — their viewport is not the scrollport) keep their rows.
  "&:has(.tea-group-sticky-range) .ag-full-width-row": { visibility: "hidden" },
  // The bars are display:none in print — there the real rows are the record.
  "@media print": {
    "& .ag-full-width-row": { visibility: "visible" },
  },
} as const;

/**
 * The group bar that stays put under the column headers while you scroll, so a
 * long group never leaves you wondering which one you are inside.
 *
 * AG Grid Community has no `groupRowsSticky` (Enterprise only) and positions
 * its rows absolutely, so a row itself cannot be sticky. Instead, one bar per
 * group is PORTALED INTO the grid's own `.ag-grid-scrolling-rows` — the
 * full-content-height layer that holds every row, the real full-width group
 * rows included, and whose top edge is `rowTop` 0, the anchors' coordinates.
 * Each bar sits in an absolute wrapper spanning its group's rows and pins with
 * native `position: sticky`, so the browser compositor does ALL the
 * positioning: pinning, hand-off between groups (the next
 * wrapper's bottom pushes the previous bar out), elastic rubber-band
 * overscroll, and momentum flings. Earlier versions were a JS overlay driven
 * by scroll events, which was structurally one frame behind the compositor —
 * a 1px bump at every group boundary, and a stuck duplicate header after
 * iOS/macOS rubber-band overscroll, where the settle produces no usable
 * scroll event at all.
 *
 * Since AG Grid 36 one element, `.ag-grid-viewport`, scrolls both ways and
 * holds the header too (before it, full-width rows had a container of their
 * own that only scrolled vertically, with the header outside it). That is why
 * a bar pins at the header's height rather than at 0 (`STICKY_BAR_TOP`), and
 * why it also pins to the leading edge at the viewport's width: otherwise it
 * would slide away sideways with the columns. AG Grid does exactly the same
 * to a real full-width row's content.
 *
 * Living inside the grid element also means the Theming API's `--ag-*`
 * variables resolve here natively (they are scoped to the grid's own element
 * since v33 — a sibling overlay had to read them off the DOM at runtime).
 *
 * It renders `GroupHeaderRow` VERBATIM rather than a lookalike, so the bar
 * and the real row cannot drift apart, and the counts and select-all state
 * are computed by the one piece of code that already knows how.
 *
 * That includes the **select-all checkbox**, which is the point of the whole
 * affordance: the group header exists so you can tick it and then bulk-edit
 * the group. Deep inside a long group, having to scroll back to the real
 * header to reach that tick box is exactly the friction this bar removes.
 * `selectable` is inherited from the grid's own context, so a grid with no
 * row selection (the Risk Register) still gets a bar with no checkbox.
 *
 * The bars stay IN the accessibility tree — each holds a real control, the
 * real header row is often virtualised out of the DOM, and a focusable
 * control inside `aria-hidden` is reachable by keyboard but invisible to
 * assistive tech, which is worse than the duplication it avoids.
 */
function StickyGroupHeader<T extends { id: string }>({
  gridRef,
  heads,
  context,
}: {
  gridRef: RefObject<AgGridReact<T> | AgGridReact | null>;
  /** Every group header currently in the row list, with its grid row id. */
  heads: Array<{ id: string; info: GroupInfo }>;
  context: GroupRowContext;
}) {
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const anchorsRef = useRef<StickyGroupAnchor[]>([]);
  const [api, setApi] = useState<GridApi | null>(null);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [anchors, setAnchors] = useState<StickyGroupAnchor[]>([]);
  // An autoHeight grid's viewport never scrolls, so the nearest scrollport is
  // some page-level container — the bars would pin against THAT and float
  // over unrelated content. Render nothing there; the real header rows are
  // always on screen anyway.
  const [autoHeight, setAutoHeight] = useState(false);

  // The grid creates its api in its own effect, so it may not exist on our
  // first pass. Poll for a bounded number of frames rather than making every
  // page wire an onGridReady just for this.
  useEffect(() => {
    let raf = 0;
    let tries = 0;
    const grab = () => {
      const next = gridRef.current?.api;
      if (next) {
        setApi(next);
        return;
      }
      if (tries++ < 120) raf = requestAnimationFrame(grab);
    };
    grab();
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [gridRef]);

  // Mount the portal host inside the grid's full-width row layer. Keyed on
  // the api so the RTL remount (the pages key the grid on direction) gets a
  // fresh host inside the fresh grid DOM.
  useEffect(() => {
    if (!api) return;
    // The probe's parent is the wrapper Box the pages render both the grid
    // and this component into (see `rowGroupingSx`).
    const wrap = anchorRef.current?.parentElement;
    const container = wrap?.querySelector<HTMLElement>(STICKY_HOST_PARENT);
    if (!container) return;
    const el = document.createElement("div");
    el.className = "tea-group-sticky-host";
    // Sibling of `.ag-grid-scrolling-container`, which isolates the rows
    // (pinned cells sit at z-index 3 in there) as one layer: z-index 1 puts
    // the bars above all of it and still under the header, whose sticky box is
    // at 2. Pointer events stay off so the member rows underneath keep
    // hover/click, and only the bars themselves opt back in.
    el.style.cssText = "position:absolute;inset:0;z-index:1;pointer-events:none;";
    container.appendChild(el);
    setHost(el);
    return () => {
      setHost(null);
      try {
        el.remove();
      } catch {
        // The grid may have torn the container down already.
      }
    };
  }, [api]);

  // Group geometry, refreshed on model updates only. `rowTop` is assigned
  // when AG Grid lays the displayed rows out — after `postSortRows` — so
  // reading it from inside the sort glue would give stale geometry. Resolving
  // by row id keeps this O(groups) instead of a walk over every row. Each
  // anchor's `span` reaches to the next group header (or the last row's
  // bottom), which is what bounds its bar's sticky range: the next group
  // pushes the previous bar out natively.
  const rebuildAnchors = useCallback(() => {
    const a = gridRef.current?.api;
    const out: StickyGroupAnchor[] = [];
    if (a) {
      for (const head of heads) {
        const node = a.getRowNode(head.id);
        if (node?.rowTop != null && node.rowIndex != null) {
          out.push({
            top: node.rowTop,
            height: node.rowHeight ?? 0,
            rowIndex: node.rowIndex,
            group: head.info,
            span: 0,
          });
        }
      }
      out.sort((x, y) => x.top - y.top);
      const count = a.getDisplayedRowCount?.() ?? 0;
      const last = count > 0 ? a.getDisplayedRowAtIndex?.(count - 1) : null;
      const contentEnd = last?.rowTop != null ? last.rowTop + (last.rowHeight ?? 0) : null;
      out.forEach((x, i) => {
        x.span = (out[i + 1]?.top ?? contentEnd ?? x.top + x.height) - x.top;
      });
    }
    anchorsRef.current = out;
    setAnchors(out);
    const wrap = anchorRef.current?.parentElement;
    setAutoHeight(!!wrap?.querySelector(".ag-layout-auto-height"));
  }, [gridRef, heads]);

  useEffect(() => {
    if (!api) return;
    rebuildAnchors();
    api.addEventListener("modelUpdated", rebuildAnchors);
    api.addEventListener("firstDataRendered", rebuildAnchors);
    return () => {
      try {
        api.removeEventListener("modelUpdated", rebuildAnchors);
        api.removeEventListener("firstDataRendered", rebuildAnchors);
      } catch {
        // The grid may already be destroyed.
      }
    };
  }, [api, rebuildAnchors]);

  const stickyContext = useMemo<GroupRowContext>(
    () => ({
      // `selectable` rides along from the grid's own context: the bar carries
      // the same select-all tick box as the real header, and no checkbox at
      // all on a grid that has no row selection.
      ...context,
      // Collapsing the group you are scrolled *inside* removes rows from above
      // the viewport, which would fling the scroll position somewhere
      // arbitrary. Bring the real header to the top first: everything above it
      // is untouched by the collapse, so it stays exactly where the bar was.
      toggleGroupCollapse: (key: string) => {
        const a = gridRef.current?.api;
        const anchor = anchorsRef.current.find((x) => x.group.key === key);
        if (a && anchor) {
          try {
            a.ensureIndexVisible(anchor.rowIndex, "top");
          } catch {
            // Non-fatal — the collapse below is the part that matters.
          }
        }
        context.toggleGroupCollapse(key);
      },
    }),
    [context, gridRef],
  );

  return (
    <>
      {/* Zero-size probe: gives the effects a handle on the wrapper element
          without competing for the wrapper's own ref (which the pages already
          hand to useColumnFreeze). A plain div, not a Box — it is never
          painted, so it has no business minting an emotion class. */}
      <div ref={anchorRef} className="tea-group-sticky-probe" style={{ display: "none" }} />
      {api &&
        host &&
        !autoHeight &&
        createPortal(
          anchors.map((a) => (
            // Geometry rides on plain inline styles: it changes with every
            // model update, and a per-group `sx` would mint a fresh emotion
            // class each time. The static bits (print, theming) keep stable
            // sx objects and so stable classes.
            <Box
              key={a.group.key}
              className="tea-group-sticky-range"
              style={{
                position: "absolute",
                top: `${a.top}px`,
                height: `${a.span}px`,
                left: 0,
                right: 0,
                pointerEvents: "none",
              }}
              sx={{ "@media print": { display: "none" } }}
            >
              <Box
                style={{
                  height: `${a.height}px`,
                  // Forces the bar onto its own compositor layer so WebKit
                  // updates its stuck position on the compositor thread —
                  // without it, iPadOS repositions the bar a frame late on
                  // direction changes and it shows a few px off its pin
                  // (reading as a brief duplicate next to the real row).
                  transform: "translateZ(0)",
                }}
                sx={{
                  position: "sticky",
                  top: STICKY_BAR_TOP,
                  // Logical, so it is the right edge when the grid runs right
                  // to left.
                  insetInlineStart: 0,
                  width: STICKY_BAR_WIDTH,
                  pointerEvents: "auto",
                  // Paint EXACTLY what a real group header row paints, so bar
                  // and row are indistinguishable when they overlap at rest:
                  // the row canvas (GroupHeaderRow's own `action.hover` is
                  // translucent, and while pinned this floats over member
                  // rows, so it cannot be transparent) plus the row's own
                  // bottom border. Inside the grid element the Theming API
                  // variables resolve directly. Deliberately NO elevation —
                  // a shadow that exists only while floating is a flicker at
                  // every hand-off.
                  bgcolor: "var(--ag-background-color)",
                  borderBottom: "var(--ag-row-border)",
                }}
              >
                <GroupHeaderRow
                  data={{ __group: a.group } as GroupedRow<T>}
                  api={api}
                  context={stickyContext}
                />
              </Box>
            </Box>
          )),
          host,
        )}
    </>
  );
}

export interface UseRowGroupingOptions<T extends { id: string }> {
  rows: T[];
  /** The axes this grid can group by. An unknown `groupBy` value (stale pref,
   * prerequisites gone) simply resolves to ungrouped. */
  axes: GroupAxis<T>[];
  /** Active axis key (wire format), or null for no grouping. */
  groupBy: string | null;
  /** Whether the grid has row selection (shows the header checkbox). Default true. */
  selectable?: boolean;
  /**
   * One-shot focus: once rows are available on the active axis, collapse
   * every group except this key (deep-link `?expand_group=` — the clicked
   * report group lands open, the rest as collapsed headers with counts).
   * Later expand/collapse behaves as usual.
   */
  initialFocusGroup?: string | null;
  /**
   * Opt-in parent/child tree layer ("Parent" in the Group by menu),
   * cumulative with the axis grouping and also usable without one. Null or
   * undefined keeps the grid exactly as it is without the tree. Pass a stable
   * object (memoised) — its identity is a rebuild key. `refreshColumns` names
   * the columns whose cells render tree info (forced to refresh when the tree
   * info changes, because AG Grid does not re-render an unchanged row object).
   * `level` is the chosen tree level (1 = every parent collapsed; null =
   * fully open): it is re-applied on a new row list, an axis change, the tree
   * being switched on and the last column filter being cleared. Chevron
   * toggles stay session-only on top of it.
   */
  tree?: (TreeAccess<T> & { refreshColumns?: string[]; level?: number | null }) | null;
}

export function useRowGrouping<T extends { id: string }>(
  // Accepts both untyped (AgGridReact) and row-typed (AgGridReact<T>) refs.
  gridRef: RefObject<AgGridReact<T> | AgGridReact | null>,
  {
    rows,
    axes,
    groupBy,
    selectable = true,
    initialFocusGroup = null,
    tree: treeOption = null,
  }: UseRowGroupingOptions<T>,
) {
  const { t } = useTranslation("common");
  const isRtl = useIsRtl();

  const activeAxis = useMemo(
    () => (groupBy ? (axes.find((a) => a.key === groupBy) ?? null) : null),
    [axes, groupBy],
  );
  const activeAxisRef = useRef<GroupAxis<T> | null>(null);
  activeAxisRef.current = activeAxis;
  const tree = treeOption ?? null;
  const treeRef = useRef(tree);
  treeRef.current = tree;
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  // The columns to refresh outlive the tree: switching it off must still
  // repaint the cells that were showing indentation.
  const refreshColumnsRef = useRef<string[] | undefined>(undefined);
  if (tree) refreshColumnsRef.current = tree.refreshColumns;

  // Collapsed group keys — session-only by design (a transient reading aid).
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const collapsedRef = useRef(collapsed);
  collapsedRef.current = collapsed;
  useEffect(() => {
    // Functional and identity-preserving when already empty: a fresh Set
    // would rebuild the row list (and repaint tree cells) for nothing.
    setCollapsed((prev) => (prev.size > 0 ? new Set() : prev));
  }, [activeAxis?.key]);

  // Collapsed tree parents — chevron toggles are session-only; the chosen
  // level (`tree.level`) is re-applied below whenever the layout starts over.
  const [collapsedParents, setCollapsedParents] = useState<Set<string>>(() => new Set());
  const collapsedParentsRef = useRef(collapsedParents);
  collapsedParentsRef.current = collapsedParents;
  const treeOn = !!tree;
  const treeLevelOpt = tree?.level ?? null;
  // Bumped when the last column filter is cleared, so the level is re-applied
  // against the layout rebuilt without the filter.
  const [levelRev, setLevelRev] = useState(0);

  // One-shot deep-link focus: rows load asynchronously (and attribute axes
  // only resolve once the metamodel arrives), so the seeding waits for both
  // and then never runs again — the user's own expand/collapse takes over.
  const pendingFocusRef = useRef<string | null>(initialFocusGroup ?? null);
  useEffect(() => {
    const focus = pendingFocusRef.current;
    if (!focus || !activeAxis || rows.length === 0) return;
    pendingFocusRef.current = null;
    setCollapsed(collapsedSetForFocus(rows, activeAxis, focus));
  }, [rows, activeAxis]);

  // Per-group representative members known to pass the active grid filters
  // (column and quick filters alike). A header row is a clone of its
  // representative, so it is displayed exactly when the group has at least
  // one visible member. Null while no grid filter is active.
  const repsRef = useRef<Map<string, T> | null>(null);
  const [repsRev, setRepsRev] = useState(0);
  // A group whose members must be selected once its rows exist — set when the
  // header checkbox is clicked on a collapsed group (expand first, then
  // select), consumed in handleModelUpdated.
  const pendingSelectRef = useRef<string | null>(null);
  // Tree layer: ids passing the active grid filters (null without a filter).
  // A parent hidden by a filter cannot hold its children, so they re-root.
  const visibleIdsRef = useRef<Set<string> | null>(null);
  const [visRev, setVisRev] = useState(0);

  const { rowData, treeInfo } = useMemo<{
    rowData: GroupedRow<T>[];
    treeInfo: Map<string, TreeInfo> | null;
  }>(() => {
    void repsRev; // reps live in a ref; the rev forces the rebuild
    void visRev; // likewise the visible ids
    if (!tree) {
      if (!activeAxis) return { rowData: rows, treeInfo: null };
      return {
        rowData: buildGroupedRows(
          rows,
          activeAxis,
          collapsed,
          repsRef.current,
          t("groupBy.notSet"),
        ),
        treeInfo: null,
      };
    }
    const info = new Map<string, TreeInfo>();
    const layout = (members: T[]) => {
      const laid = buildTreeLayout(members, tree, visibleIdsRef.current, collapsedParents);
      laid.info.forEach((v, k) => info.set(k, v));
      return laid;
    };
    if (!activeAxis) return { rowData: layout(rows).emitted, treeInfo: info };
    return {
      rowData: buildGroupedRows(
        rows,
        activeAxis,
        collapsed,
        repsRef.current,
        t("groupBy.notSet"),
        layout,
      ),
      treeInfo: info,
    };
  }, [rows, activeAxis, collapsed, repsRev, visRev, tree, collapsedParents, t]);
  // Read by the (stable) context getter and the refresh logic below.
  const treeInfoRef = useRef(treeInfo);
  treeInfoRef.current = treeInfo;

  // Apply the chosen level on a new row list, an axis change, the tree being
  // switched on/off and a cleared filter. Depth and hasChildren do not depend
  // on the collapsed set, so this render's tree info is valid to read. An
  // active column filter keeps every branch open (hidden rows cannot be
  // filter-tested); clearing it re-applies the level via levelRev.
  useEffect(() => {
    void levelRev;
    if (visibleIdsRef.current !== null) return;
    const info = treeInfoRef.current;
    setCollapsedParents((prev) => {
      if (treeLevelOpt == null || !info) return prev.size > 0 ? new Set() : prev;
      const next = collapsedParentsForLevel(info, treeLevelOpt);
      return sameIdSet(next, prev) ? prev : next;
    });
  }, [rows, treeLevelOpt, activeAxis?.key, treeOn, levelRev]);

  /** Tree layer: the derived level ({current, max}); null when the tree is off. */
  const treeLevel = useMemo(() => (treeInfo ? treeLevelOf(treeInfo) : null), [treeInfo]);
  const rowDataRef = useRef(rowData);
  rowDataRef.current = rowData;
  // The tree info map the grid's cells were last refreshed for.
  const refreshedInfoRef = useRef<Map<string, TreeInfo> | null>(null);
  // The row list the visible ids were last computed against.
  const visibleForRowDataRef = useRef<GroupedRow<T>[] | null>(null);

  const isGroupRow = useCallback(
    (data: GroupedRow<T> | null | undefined): boolean => !!data?.__group,
    [],
  );

  // Header row ids are namespaced by axis so switching the group-by can never
  // hand AG Grid a stale row under a reused id.
  const groupRowId = useCallback(
    (data: GroupedRow<T>) =>
      data.__group ? `group:${data.__group.axis}:${data.__group.key}` : data.id,
    [],
  );

  // Displayed member nodes of one group (after grid filters).
  const getGroupMemberNodes = useCallback(
    (key: string) => {
      const api = gridRef.current?.api;
      const axis = activeAxisRef.current;
      const nodes: IRowNode[] = [];
      if (!api || !axis) return nodes;
      api.forEachNodeAfterFilter((n) => {
        const d = n.data as GroupedRow<T> | undefined;
        if (d && !d.__group && groupKeyOn(d, axis) === key) nodes.push(n);
      });
      return nodes;
    },
    [gridRef],
  );

  const toggleGroupCollapse = useCallback((key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const toggleParentCollapse = useCallback((id: string) => {
    setCollapsedParents((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const getTreeInfo = useCallback((id: string) => treeInfoRef.current?.get(id), []);

  // Select/deselect every displayed member of a group. Members of a collapsed
  // group — or hidden under a collapsed tree parent — have no grid rows, so
  // selecting expands what hides them first and finishes in handleModelUpdated
  // once the rows exist.
  const selectGroup = useCallback(
    (key: string, select: boolean) => {
      const api = gridRef.current?.api;
      if (!api) return;
      if (select) {
        let expanding = false;
        const axis = activeAxisRef.current;
        const parents = collapsedParentsRef.current;
        if (treeRef.current && axis && parents.size > 0) {
          const toOpen = rowsRef.current
            .filter((r) => parents.has(r.id) && groupKeyOn(r, axis) === key)
            .map((r) => r.id);
          if (toOpen.length > 0) {
            expanding = true;
            setCollapsedParents((prev) => {
              const next = new Set(prev);
              for (const id of toOpen) next.delete(id);
              return next;
            });
          }
        }
        if (collapsedRef.current.has(key)) {
          expanding = true;
          setCollapsed((prev) => {
            const next = new Set(prev);
            next.delete(key);
            return next;
          });
        }
        if (expanding) {
          pendingSelectRef.current = key;
          return;
        }
      }
      api.setNodesSelected({ nodes: getGroupMemberNodes(key), newValue: select });
    },
    [gridRef, getGroupMemberNodes],
  );

  const context = useMemo<GroupRowContext>(
    () => ({
      toggleGroupCollapse,
      selectGroup,
      getGroupMemberNodes,
      selectable,
      getTreeInfo,
      toggleParentCollapse,
    }),
    [
      toggleGroupCollapse,
      selectGroup,
      getGroupMemberNodes,
      selectable,
      getTreeInfo,
      toggleParentCollapse,
    ],
  );

  /**
   * Ids passing the grid filters, for the tree layer. Rows that are not in
   * the grid model at all (hidden under a collapsed parent or group) cannot be
   * tested, so they keep the membership they had — visible when no filter was
   * active before. Dropping them would pop a collapsed parent's grandchildren
   * out as roots.
   */
  const collectVisibleIds = useCallback((api: GridApi) => {
    const inModel = new Set<string>();
    api.forEachNode((n) => {
      const d = n.data as GroupedRow<T> | undefined;
      if (d && !d.__group) inModel.add(d.id);
    });
    const visible = new Set<string>();
    api.forEachNodeAfterFilter((n) => {
      const d = n.data as GroupedRow<T> | undefined;
      if (d && !d.__group) visible.add(d.id);
    });
    const prev = visibleIdsRef.current;
    for (const row of rowsRef.current) {
      if (!inModel.has(row.id) && (!prev || prev.has(row.id))) visible.add(row.id);
    }
    return visible;
  }, []);

  /**
   * Call from the grid's onFilterChanged (or chain inside your own handler).
   * Recomputes the per-group representatives whenever grid filters change.
   * Collapsed groups have no member rows to pick a representative from, so
   * activating a filter auto-expands everything — the alternative is
   * collapsed headers that silently vanish and can't be reopened.
   */
  const handleFilterChanged = useCallback(() => {
    const api = gridRef.current?.api;
    const axis = activeAxisRef.current;
    const treeNow = treeRef.current;
    if (!api || (!axis && !treeNow)) return;
    if (!api.isAnyFilterPresent()) {
      if (repsRef.current) {
        repsRef.current = null;
        setRepsRev((v) => v + 1);
      }
      if (visibleIdsRef.current) {
        visibleIdsRef.current = null;
        setVisRev((v) => v + 1);
        // Back to the saved view: re-apply the chosen tree level.
        setLevelRev((v) => v + 1);
      }
      return;
    }
    if (axis && collapsedRef.current.size > 0) setCollapsed(new Set());
    // A collapsed branch's rows are not in the grid, so the filter cannot be
    // tested against them: expand everything, as for groups. Their visibility
    // is settled by handleModelUpdated once they are back in the model.
    if (treeNow && collapsedParentsRef.current.size > 0) setCollapsedParents(new Set());
    if (axis) {
      const reps = new Map<string, T>();
      api.forEachNodeAfterFilter((n) => {
        const d = n.data as GroupedRow<T> | undefined;
        if (d && !d.__group) {
          const key = groupKeyOn(d, axis);
          if (!reps.has(key)) reps.set(key, d);
        }
      });
      repsRef.current = reps;
      setRepsRev((v) => v + 1);
    }
    if (treeNow) {
      visibleIdsRef.current = collectVisibleIds(api);
      visibleForRowDataRef.current = rowDataRef.current;
      setVisRev((v) => v + 1);
    }
  }, [gridRef, collectVisibleIds]);

  /** Call from the grid's onModelUpdated (or chain inside your own handler). */
  const handleModelUpdated = useCallback(() => {
    const api = gridRef.current?.api;
    if (!api) return;
    // (a) Tree under a filter: a new row list (rows reloaded, a branch or
    // group re-expanded after the filter changed) brings rows whose filter
    // result was never seen. Settle the visible ids once per row list; a
    // change rebuilds the layout, whose own model update finds nothing new.
    if (treeRef.current && visibleForRowDataRef.current !== rowDataRef.current) {
      visibleForRowDataRef.current = rowDataRef.current;
      if (api.isAnyFilterPresent()) {
        const next = collectVisibleIds(api);
        if (!sameIdSet(next, visibleIdsRef.current)) {
          visibleIdsRef.current = next;
          setVisRev((v) => v + 1);
        }
      } else if (visibleIdsRef.current) {
        visibleIdsRef.current = null;
        setVisRev((v) => v + 1);
      }
    }
    // (b) Finish a header-checkbox selection that had to expand first.
    const pending = pendingSelectRef.current;
    if (pending) {
      pendingSelectRef.current = null;
      api.setNodesSelected({ nodes: getGroupMemberNodes(pending), newValue: true });
    }
    // (c) Repaint tree cells: a row whose object did not change is not
    // re-rendered by AG Grid, so new depth / crumb info needs a forced refresh.
    if (treeInfoRef.current !== refreshedInfoRef.current) {
      refreshedInfoRef.current = treeInfoRef.current;
      api.refreshCells({ columns: refreshColumnsRef.current, force: true });
    }
  }, [gridRef, getGroupMemberNodes, collectVisibleIds]);

  // Fallback for (c): a tree info change that produces no model update (the
  // grid may keep the same rows in the same order) still has to repaint.
  // Cheap — refreshCells only touches rendered cells.
  useEffect(() => {
    const api = gridRef.current?.api;
    if (!api || treeInfo === refreshedInfoRef.current) return;
    refreshedInfoRef.current = treeInfo;
    try {
      api.refreshCells({ columns: refreshColumnsRef.current, force: true });
    } catch {
      // The grid may be mid-teardown; the next model update refreshes anyway.
    }
  }, [gridRef, treeInfo]);

  // A group header is not a record: "select all" and Ctrl+A must pass it over.
  // For the page's own `rowSelection` object and deliberately not in
  // `gridProps`: AG Grid reads the grid-level `isRowSelectable` only while
  // `rowSelection` is the old string form, and ignores it beside an object.
  const isRowSelectable = useCallback(
    (node: IRowNode) => !isGroupRow(node.data as GroupedRow<T> | undefined),
    [isGroupRow],
  );

  // Stable spreadable grid props. postSortRows re-glues each group header
  // above its members after every sort — headers are member clones, so AG
  // Grid sorts them among the leaves.
  const gridProps = useMemo(
    () => ({
      isFullWidthRow: (p: { rowNode: IRowNode }) =>
        !!(p.rowNode.data as GroupedRow<T> | undefined)?.__group,
      fullWidthCellRenderer: GroupHeaderRow,
      postSortRows: (params: { nodes: IRowNode[] }) => {
        const axis = activeAxisRef.current;
        const treeNow = treeRef.current;
        if (axis || treeNow) {
          glueGroups(
            params.nodes as unknown as { data?: GroupedRow<T> }[],
            axis,
            treeNow?.parentIdOf,
          );
        }
      },
      context,
    }),
    [context],
  );

  // Group headers currently in the row list, with the grid row id each one was
  // registered under — the sticky bar resolves their positions through these.
  const heads = useMemo(
    () =>
      activeAxis
        ? rowData.flatMap((row) => (row.__group ? [{ id: groupRowId(row), info: row.__group }] : []))
        : [],
    [activeAxis, rowData, groupRowId],
  );

  return {
    activeAxis,
    rowData,
    isGroupRow,
    groupRowId,
    gridProps,
    /** Put into the grid's `rowSelection` object, on a grid with row selection. */
    isRowSelectable,
    handleFilterChanged,
    handleModelUpdated,
    /** Tree layer: a row's depth / crumb / collapse state (undefined when off). */
    getTreeInfo,
    /** Whether the tree layer is on. */
    treeActive: treeOn,
    /** Tree layer: `{ current, max }` levels, derived from what is open (so a
     * chevron toggle shows at once); null when the tree is off. */
    treeLevel,
    /** Spread into the grid wrapper's `sx` — the sticky bar positions against it. */
    sx: rowGroupingSx,
    /** Render inside the grid wrapper, after `<AgGridReact>`. */
    stickyHeader: activeAxis ? (
      // Keyed like the grid itself: a writing-direction flip remounts the grid
      // and mints a new api, so the bar has to start over too. Not the grid's
      // own "ltr"/"rtl": the two are siblings, and React drops or doubles
      // siblings that share a key.
      <StickyGroupHeader
        key={isRtl ? "bar-rtl" : "bar-ltr"}
        gridRef={gridRef}
        heads={heads}
        context={context}
      />
    ) : null,
  };
}

/**
 * The "Group by" picker every grouped grid shares: a toolbar button (icon-only
 * in `compact` mode) opening a menu of None + the grid's axes. With `tree`, the
 * menu starts with a "Parent" checkbox item that toggles
 * the parent/child layer — alone or on top of an axis — without closing.
 */
export function GroupByMenuButton({
  axes,
  groupBy,
  onChange,
  compact = false,
  tree,
}: {
  axes: Array<{ key: string; label: string }>;
  groupBy: string | null;
  onChange: (groupBy: string | null) => void;
  compact?: boolean;
  /** Offer the tree option (omit on grids whose rows have no parents). */
  tree?: { enabled: boolean; onChange: (enabled: boolean) => void };
}) {
  const { t } = useTranslation("common");
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const active = groupBy ? axes.find((a) => a.key === groupBy) : undefined;
  const treeEnabled = !!tree?.enabled;
  const highlighted = !!active || treeEnabled;

  let buttonLabel: string;
  if (active && treeEnabled) {
    buttonLabel = t("groupBy.buttonActiveParents", { label: active.label });
  } else if (active) {
    buttonLabel = t("groupBy.buttonActive", { label: active.label });
  } else if (treeEnabled) {
    buttonLabel = t("groupBy.buttonParents");
  } else {
    buttonLabel = t("groupBy.label");
  }

  return (
    <>
      {compact ? (
        <Tooltip title={t("groupBy.label")}>
          <IconButton
            size="small"
            color={highlighted ? "primary" : "default"}
            onClick={(e) => setAnchor(e.currentTarget)}
          >
            <MaterialSymbol icon="workspaces" size={20} />
          </IconButton>
        </Tooltip>
      ) : (
        <Button
          size="small"
          variant="outlined"
          color={highlighted ? "primary" : "inherit"}
          startIcon={<MaterialSymbol icon="workspaces" size={16} />}
          endIcon={<MaterialSymbol icon="arrow_drop_down" size={16} />}
          onClick={(e) => setAnchor(e.currentTarget)}
          sx={{ textTransform: "none" }}
        >
          {buttonLabel}
        </Button>
      )}
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        {tree && (
          // A toggle, not a choice, and first in the menu: it stays open so the
          // user can pick an axis below (or watch the grid change) without
          // reopening the menu.
          <MenuItem
            role="menuitemcheckbox"
            aria-checked={treeEnabled}
            onClick={() => tree.onChange(!treeEnabled)}
          >
            <Checkbox
              size="small"
              checked={treeEnabled}
              tabIndex={-1}
              disableRipple
              inputProps={{ "aria-hidden": true }}
              sx={{ p: 0, mr: 1 }}
            />
            {t("groupBy.indentChildren")}
          </MenuItem>
        )}
        {tree && <Divider />}
        <MenuItem
          selected={!active}
          onClick={() => {
            onChange(null);
            setAnchor(null);
          }}
        >
          {t("groupBy.none")}
        </MenuItem>
        <Divider />
        {axes.map((a) => (
          <MenuItem
            key={a.key}
            selected={groupBy === a.key}
            onClick={() => {
              onChange(a.key);
              setAnchor(null);
            }}
          >
            {a.label}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
