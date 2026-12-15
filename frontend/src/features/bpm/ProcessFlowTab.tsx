/**
 * ProcessFlowTab — Rendered inside CardDetail for BusinessProcess.
 *
 * Three sub-tabs:
 *   Published — The current approved process flow (read-only, watermark + approval status).
 *   Drafts    — Work-in-progress flows visible to member/bpm_admin/admin/processOwner/responsible/observer.
 *   Archived  — Previously published versions (read-only list with revision + archival date).
 */
import { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate } from "react-router";
import DOMPurify from "dompurify";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogActions from "@mui/material/DialogActions";
import Typography from "@mui/material/Typography";
import Tabs from "@mui/material/Tabs";
import Tab from "@mui/material/Tab";
import Chip from "@mui/material/Chip";
import Alert from "@mui/material/Alert";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import ListItemIcon from "@mui/material/ListItemIcon";
import Paper from "@mui/material/Paper";
import Tooltip from "@mui/material/Tooltip";
import AppBar from "@mui/material/AppBar";
import Toolbar from "@mui/material/Toolbar";
import IconButton from "@mui/material/IconButton";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Collapse from "@mui/material/Collapse";
import Snackbar from "@mui/material/Snackbar";
import { alpha, useTheme } from "@mui/material/styles";
import MaterialSymbol from "@/components/MaterialSymbol";
import OriginChip from "@/components/OriginChip";
import CardPicker from "@/components/CardPicker";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useLinkTypeColors } from "./useLinkTypeColors";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import { LINK_KIND_TYPE, calledProcessPath } from "./calledProcess";
import type { LinkKind } from "./calledProcess";
import { drawLinkDotsSvg } from "./linkDots";
import BpmnViewer from "./BpmnViewer";
import BpmnTemplateChooser from "./BpmnTemplateChooser";
import ElementTypeChip from "./ElementTypeChip";
import MessageFlowsTable from "./MessageFlowsTable";
import { isArtefactType, splitLaneRows } from "./elementTypes";
import OrgLinkCell, { LINK_CELL_SX } from "./OrgLinkCell";
import PoolsAndLanesTable from "./PoolsAndLanesTable";
import { isEditingCell } from "./editingCell";
import { api } from "@/api/client";
import { failureMessage, wordFailure } from "@/lib/failureMessage";
import { useDateFormat } from "@/hooks/useDateFormat";
import { escapeHtml } from "@/lib/printDocument";
// Aliased: this file already has a local STATUS_COLORS holding MUI palette
// names, which is a different thing from the design tokens' hex values.
import {
  BPM_LINK_DOT_OUTLINE,
  PRINT_COLORS,
  STATUS_COLORS as SEMANTIC_COLORS,
  brand,
} from "@/theme";
import type { ProcessFlowVersion, ProcessFlowPermissions, ProcessElement } from "@/types";

interface Props {
  processId: string;
  processName?: string;
  initialSubTab?: number;
}


const STATUS_COLORS: Record<string, "success" | "warning" | "info" | "default" | "error"> = {
  published: "success",
  draft: "default",
  pending: "warning",
  archived: "info",
  // Distinct from `archived`: an auditor must be able to tell a version that was
  // superseded by a newer approval from one that was withdrawn on purpose.
  withdrawn: "error",
};

/**
 * "No elements" for a viewer: one stable list, because `BpmnViewer` keys its
 * diagram import on `elements` and a fresh `[]` per render would re-import the
 * diagram on every render.
 */
const NO_ELEMENTS: ProcessElement[] = [];

/** True for a version whose links are still the draft's own (`draft-elements`). */
const hasDraftLinks = (version: ProcessFlowVersion) =>
  version.status === "draft" || version.status === "pending";

export default function ProcessFlowTab({ processId, processName, initialSubTab }: Props) {
  const { t } = useTranslation(["bpm", "common"]);
  const theme = useTheme();
  const { formatDate, formatDateTime } = useDateFormat();
  const navigate = useNavigate();
  const { getType } = useMetamodel();
  const linkTypeColors = useLinkTypeColors();
  const typeLabelOf = useTypeLabel();
  const [subTab, setSubTab] = useState(initialSubTab ?? 0);

  // Permissions
  const [perms, setPerms] = useState<ProcessFlowPermissions>({
    can_view_drafts: false,
    can_edit_draft: false,
    can_approve: false,
    can_withdraw: false,
  });

  // Published
  const [published, setPublished] = useState<ProcessFlowVersion | null>(null);
  const [loadingPub, setLoadingPub] = useState(true);
  // A failed permissions / published load: shown instead of "nothing published".
  const [loadError, setLoadError] = useState("");

  // Drafts — loading until the first load has run, so the empty state never
  // flashes before it.
  const [drafts, setDrafts] = useState<ProcessFlowVersion[]>([]);
  const [loadingDrafts, setLoadingDrafts] = useState(true);
  const [draftsError, setDraftsError] = useState("");

  // Archived
  const [archived, setArchived] = useState<ProcessFlowVersion[]>([]);
  const [loadingArchived, setLoadingArchived] = useState(true);
  const [archivedError, setArchivedError] = useState("");

  // Process elements (steps / lanes table for published view)
  const [elements, setElements] = useState<ProcessElement[]>([]);
  // A failed elements load: shown in place of the table, never as "no table".
  const [elementsError, setElementsError] = useState("");

  // Draft preview state
  const [expandedDraft, setExpandedDraft] = useState<string | null>(null);
  const [draftDetails, setDraftDetails] = useState<Record<string, ProcessFlowVersion>>({});

  // Element editing state
  const [editingCell, setEditingCell] = useState<{ elementId: string; field: string } | null>(null);
  const [snack, setSnack] = useState("");

  // Draft elements (pre-linking before publish)
  const [draftElements, setDraftElements] = useState<Record<string, ProcessElement[]>>({});
  const [draftElementsLoading, setDraftElementsLoading] = useState<Record<string, boolean>>({});
  const [draftElementsError, setDraftElementsError] = useState<Record<string, string>>({});

  // Dialog states
  const [showTemplateChooser, setShowTemplateChooser] = useState(false);
  const [viewingVersion, setViewingVersion] = useState<ProcessFlowVersion | null>(null);
  const [fullScreenOpen, setFullScreenOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    type: "submit" | "approve" | "reject" | "delete";
    version: ProcessFlowVersion;
  } | null>(null);
  const [actionError, setActionError] = useState("");
  // Withdrawal has its own dialog: it takes a mandatory written reason, which
  // the plain confirm dialog has no field for.
  const [withdrawVersion, setWithdrawVersion] = useState<ProcessFlowVersion | null>(null);
  const [withdrawReason, setWithdrawReason] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawError, setWithdrawError] = useState("");

  // Load permissions, published version, elements, and eagerly load drafts
  const loadInitial = useCallback(async () => {
    setLoadingPub(true);
    setLoadError("");
    setElementsError("");
    try {
      const [permsData, pubData, elemData] = await Promise.all([
        api.get<ProcessFlowPermissions>(`/bpm/processes/${processId}/flow/permissions`),
        api.get<ProcessFlowVersion | null>(`/bpm/processes/${processId}/flow/published`),
        // A failed elements read still shows the flow; the table says it failed.
        api.get<ProcessElement[]>(`/bpm/processes/${processId}/elements`).catch((err: unknown) => {
          setElementsError(failureMessage(err, "common:errors.generic"));
          return [] as ProcessElement[];
        }),
      ]);
      setPerms(permsData);
      setPublished(pubData);
      setElements(elemData);

      // Eagerly load drafts so the Published empty state can show draft availability
      if (permsData.can_view_drafts) {
        try {
          const draftsData = await api.get<ProcessFlowVersion[]>(
            `/bpm/processes/${processId}/flow/drafts`
          );
          setDrafts(draftsData);
        } catch {
          setDrafts([]);
        }
      }
    } catch (err) {
      setPublished(null);
      setLoadError(failureMessage(err, "common:errors.generic"));
    } finally {
      setLoadingPub(false);
    }
  }, [processId]);

  const loadDrafts = useCallback(async () => {
    if (!perms.can_view_drafts) return;
    setLoadingDrafts(true);
    setDraftsError("");
    try {
      const data = await api.get<ProcessFlowVersion[]>(
        `/bpm/processes/${processId}/flow/drafts`
      );
      setDrafts(data);
    } catch (err) {
      setDrafts([]);
      setDraftsError(failureMessage(err, "common:errors.generic"));
    } finally {
      setLoadingDrafts(false);
    }
  }, [processId, perms.can_view_drafts]);

  const loadArchived = useCallback(async () => {
    if (!perms.can_view_drafts) return;
    setLoadingArchived(true);
    setArchivedError("");
    try {
      const data = await api.get<ProcessFlowVersion[]>(
        `/bpm/processes/${processId}/flow/archived`
      );
      setArchived(data);
    } catch (err) {
      setArchived([]);
      setArchivedError(failureMessage(err, "common:errors.generic"));
    } finally {
      setLoadingArchived(false);
    }
  }, [processId, perms.can_view_drafts]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    if (subTab === 1) loadDrafts();
    if (subTab === 2) loadArchived();
  }, [subTab, loadDrafts, loadArchived]);

  // ── Card linking for element editing (see CardPicker for browse + search) ──

  // A save closes the cell that was open when it started, once it has
  // answered, and only if that same cell object is still the open one: a cell
  // opened since (the next step's, while this write was still out) stays open,
  // and a reopened cell is a new object, so it is not matched either.
  const closeCellAfterSave = (saving: typeof editingCell) =>
    setEditingCell((current) => (current === saving ? null : current));

  const handleElementUpdate = async (elementId: string, updates: Record<string, unknown>) => {
    const saving = editingCell;
    try {
      await api.put(`/bpm/processes/${processId}/elements/${elementId}`, updates);
      try {
        setElements(await api.get<ProcessElement[]>(`/bpm/processes/${processId}/elements`));
        setSnack(t("flowTab.elementUpdated"));
      } catch {
        // The write landed; only the re-read failed. Keep the table on screen.
        setSnack(t("flowTab.elementUpdatedRefreshFailed"));
      }
    } catch {
      setSnack(t("flowTab.elementUpdateFailed"));
    }
    closeCellAfterSave(saving);
  };

  // ── Actions ──────────────────────────────────────────────────────────

  const handleCreateDraftFromScratch = async (bpmnXml: string) => {
    try {
      let svgThumbnail: string | undefined;
      try {
        const NavigatedViewer = (await import("bpmn-js/lib/NavigatedViewer")).default;
        const el = document.createElement("div");
        el.style.cssText = "position:absolute;left:-9999px;width:1200px;height:800px";
        document.body.appendChild(el);
        const viewer = new NavigatedViewer({ container: el });
        await viewer.importXML(bpmnXml);
        const result = await (viewer as any).saveSVG();
        svgThumbnail = result.svg;
        viewer.destroy();
        document.body.removeChild(el);
      } catch {
        // SVG generation optional
      }
      await api.post(`/bpm/processes/${processId}/flow/drafts`, {
        bpmn_xml: bpmnXml,
        svg_thumbnail: svgThumbnail,
      });
      setShowTemplateChooser(false);
      setSubTab(1);
      loadDrafts();
    } catch (err) {
      console.error("Failed to create draft:", err);
    }
  };

  const handleCreateDraftFromVersion = async (versionId: string) => {
    try {
      await api.post(`/bpm/processes/${processId}/flow/drafts`, {
        bpmn_xml: "",
        based_on_id: versionId,
      });
      setSubTab(1);
      loadDrafts();
    } catch (err) {
      console.error("Failed to clone version:", err);
    }
  };

  // Every confirm dialog opens without the previous one's error: the error
  // renders only inside the dialog, so clearing it on open is enough.
  const openConfirm = (type: "submit" | "approve" | "reject" | "delete", version: ProcessFlowVersion) => {
    setActionError("");
    setConfirmAction({ type, version });
  };
  const closeConfirm = () => setConfirmAction(null);

  const handleAction = async () => {
    if (!confirmAction) return;
    setActionError("");
    const { type, version } = confirmAction;
    try {
      if (type === "submit") {
        await api.post(
          `/bpm/processes/${processId}/flow/versions/${version.id}/submit`
        );
      } else if (type === "approve") {
        await api.post(
          `/bpm/processes/${processId}/flow/versions/${version.id}/approve`
        );
      } else if (type === "reject") {
        await api.post(
          `/bpm/processes/${processId}/flow/versions/${version.id}/reject`
        );
      } else if (type === "delete") {
        await api.delete(
          `/bpm/processes/${processId}/flow/versions/${version.id}`
        );
      }
      setConfirmAction(null);
      loadInitial();
      loadDrafts();
      loadArchived();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t("flowTab.actionFailed"));
    }
  };

  const handleWithdraw = async () => {
    if (!withdrawVersion) return;
    setWithdrawError("");
    setWithdrawing(true);
    try {
      await api.post(
        `/bpm/processes/${processId}/flow/versions/${withdrawVersion.id}/withdraw`,
        { reason: withdrawReason.trim() }
      );
      setWithdrawVersion(null);
      setWithdrawReason("");
      loadInitial();
      loadDrafts();
      loadArchived();
      // Land on Drafts: withdrawal opens a fresh draft, and that is what the
      // user needs next. Leaving them on an empty Published tab is what made
      // the flow look like it had vanished.
      setSubTab(1);
    } catch (err) {
      setWithdrawError(err instanceof Error ? err.message : t("flowTab.withdrawFailed"));
    } finally {
      setWithdrawing(false);
    }
  };

  const loadVersionDetail = async (versionId: string) => {
    try {
      const data = await api.get<ProcessFlowVersion>(
        `/bpm/processes/${processId}/flow/versions/${versionId}`
      );
      setViewingVersion(data);
      setFullScreenOpen(true);
      // A draft's or pending version's links live in its draft-elements; the
      // dialog opens at once and the dots appear when they arrive.
      if (hasDraftLinks(data) && (!draftElements[versionId] || draftElementsError[versionId])) {
        loadDraftElements(versionId);
      }
    } catch (err) {
      console.error("Failed to load version:", err);
    }
  };

  const loadDraftElements = async (draftId: string) => {
    setDraftElementsLoading((prev) => ({ ...prev, [draftId]: true }));
    setDraftElementsError((prev) => ({ ...prev, [draftId]: "" }));
    try {
      const elems = await api.get<ProcessElement[]>(
        `/bpm/processes/${processId}/flow/versions/${draftId}/draft-elements`
      );
      setDraftElements((prev) => ({ ...prev, [draftId]: elems }));
    } catch (err) {
      setDraftElementsError((prev) => ({
        ...prev,
        [draftId]: err instanceof Error ? err.message : t("common:errors.generic"),
      }));
    } finally {
      setDraftElementsLoading((prev) => ({ ...prev, [draftId]: false }));
    }
  };

  const handleDraftElementUpdate = async (draftId: string, bpmnElementId: string, updates: Record<string, unknown>) => {
    const saving = editingCell;
    try {
      await api.put(
        `/bpm/processes/${processId}/flow/versions/${draftId}/draft-elements/${encodeURIComponent(bpmnElementId)}`,
        updates
      );
      // Reload draft elements to get resolved names
      try {
        const elems = await api.get<ProcessElement[]>(
          `/bpm/processes/${processId}/flow/versions/${draftId}/draft-elements`
        );
        setDraftElements((prev) => ({ ...prev, [draftId]: elems }));
        setSnack(t("flowTab.draftElementLinkUpdated"));
      } catch {
        // The write landed; only the re-read failed. Keep the table on screen,
        // as the published table does.
        setSnack(t("flowTab.elementUpdatedRefreshFailed"));
      }
    } catch {
      setSnack(t("flowTab.draftElementLinkFailed"));
    }
    closeCellAfterSave(saving);
  };

  const toggleDraftPreview = async (draftId: string) => {
    if (expandedDraft === draftId) {
      setExpandedDraft(null);
      return;
    }
    setExpandedDraft(draftId);
    if (!draftDetails[draftId]) {
      try {
        const data = await api.get<ProcessFlowVersion>(
          `/bpm/processes/${processId}/flow/versions/${draftId}`
        );
        setDraftDetails((prev) => ({ ...prev, [draftId]: data }));
      } catch (err) {
        console.error("Failed to load draft detail:", err);
      }
    }
    // Load draft elements — again when the last attempt failed
    if (!draftElements[draftId] || draftElementsError[draftId]) {
      loadDraftElements(draftId);
    }
  };

  const openPublishedFullScreen = () => {
    if (published) {
      setViewingVersion(published);
      setFullScreenOpen(true);
    }
  };

  /**
   * The elements whose links the full-size view draws as dots: the live rows
   * for the published version, the draft's own for a draft or pending one, and
   * none for an archived or withdrawn revision, whose links were consumed at
   * approval and are not kept per revision.
   */
  const fullScreenElements = (version: ProcessFlowVersion): ProcessElement[] => {
    if (version.status === "published") return elements;
    if (hasDraftLinks(version)) return draftElements[version.id] ?? NO_ELEMENTS;
    return NO_ELEMENTS;
  };

  const formatVersionDate = (iso?: string) => {
    if (!iso) return "\u2014";
    return formatDateTime(iso);
  };

  // ── Print / PDF ────────────────────────────────────────────────────

  const handlePrint = async (version: ProcessFlowVersion) => {
    if (!version.bpmn_xml) return;

    // Extract SVG from the bpmn-js viewer off-screen
    let svgContent = "";
    let legendKinds: LinkKind[] = [];
    try {
      const NavigatedViewer = (await import("bpmn-js/lib/NavigatedViewer")).default;
      const el = document.createElement("div");
      el.style.cssText = "position:absolute;left:-9999px;width:1400px;height:900px";
      document.body.appendChild(el);
      const viewer = new NavigatedViewer({ container: el });
      await viewer.importXML(version.bpmn_xml);
      // The dots on screen are HTML overlays, which `saveSVG()` never
      // exports, so they are drawn into the SVG itself — for the published
      // version, the one whose links are the live rows. In a try of its own:
      // failing to draw dots must never cost the diagram its print.
      if (version.status === "published") {
        try {
          legendKinds = drawLinkDotsSvg(viewer, elements, linkTypeColors);
        } catch (err) {
          console.error("Failed to draw link dots for print:", err);
        }
      }
      const result = await (viewer as any).saveSVG();
      svgContent = result.svg;
      viewer.destroy();
      document.body.removeChild(el);
    } catch {
      // Fallback: the stored thumbnail. It is client-supplied, so it is
      // sanitised like the thumbnails this tab renders. It carries no dots,
      // so no legend either, even when the dots were drawn before the throw.
      svgContent = DOMPurify.sanitize(version.svg_thumbnail || "");
      legendKinds = [];
    }

    if (!svgContent) return;

    // The print page is same-origin, so every name written into it is escaped:
    // markup in a process or approver name would otherwise run as the app.
    const title = escapeHtml(processName || t("flowTab.processFlow"));
    const watermarkText = escapeHtml(
      version.approved_by_name
        ? t("flowTab.revisionApprovedBy", { revision: version.revision, name: version.approved_by_name, date: formatVersionDate(version.approved_at) })
        : t("flowTab.revisionLabel", { revision: version.revision }),
    );

    // One dot per card type drawn, named by the type's label: the colours
    // alone say nothing on paper. Labels and colours come from the metamodel,
    // so both are escaped like every other string on this page.
    const legend = legendKinds.length
      ? `<div class="legend">${legendKinds
          .map((kind) => {
            const typeKey = LINK_KIND_TYPE[kind];
            const label = typeLabelOf(getType(typeKey)) || typeKey;
            return (
              `<span class="legend-item"><span class="legend-dot" style="background:${escapeHtml(linkTypeColors[kind])}"></span>` +
              `${escapeHtml(label)}</span>`
            );
          })
          .join("")}</div>`
      : "";

    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    // The print page is a bare window outside the MUI theme, so its inks are
    // the design tokens themselves rather than palette values.
    const printSuccess = SEMANTIC_COLORS.success;
    const doc = printWindow.document;
    doc.open();
    doc.write(`<!DOCTYPE html>
<html>
<head>
  <title>${title} - Rev ${version.revision}</title>
  <style>
    @page { size: landscape; margin: 15mm; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
    .header { display: flex; justify-content: space-between; align-items: center; padding: 12px 0; border-bottom: 2px solid ${printSuccess}; margin-bottom: 16px; }
    .header h1 { font-size: 18px; color: ${PRINT_COLORS.text}; }
    .watermark { display: inline-flex; align-items: center; gap: 6px; background: ${alpha(printSuccess, 0.1)}; border: 1px solid ${printSuccess}; border-radius: 4px; padding: 4px 12px; }
    .watermark svg { width: 16px; height: 16px; fill: ${printSuccess}; }
    .watermark span { color: ${printSuccess}; font-weight: 600; font-size: 12px; }
    .diagram { width: 100%; text-align: center; }
    .diagram svg { max-width: 100%; height: auto; }
    .legend { display: flex; flex-wrap: wrap; justify-content: center; gap: 16px; margin-top: 12px; font-size: 12px; color: ${PRINT_COLORS.text}; }
    .legend-item { display: inline-flex; align-items: center; gap: 6px; }
    .legend-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; border: 1px solid ${BPM_LINK_DOT_OUTLINE}; box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .footer { margin-top: 16px; padding-top: 8px; border-top: 1px solid ${PRINT_COLORS.rule}; display: flex; justify-content: space-between; font-size: 11px; color: ${PRINT_COLORS.muted}; }
    @media print {
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="no-print" style="padding:12px;text-align:center;background:${PRINT_COLORS.panel};border-bottom:1px solid ${PRINT_COLORS.rule}">
    <button id="turbo-print-btn" style="padding:8px 24px;font-size:14px;cursor:pointer;background:${brand.primary};color:${PRINT_COLORS.paper};border:none;border-radius:4px">
      ${escapeHtml(t("flowTab.printSaveAsPdf"))}
    </button>
    <button id="turbo-close-btn" style="padding:8px 24px;font-size:14px;cursor:pointer;background:${PRINT_COLORS.paper};color:${PRINT_COLORS.text};border:1px solid ${PRINT_COLORS.control};border-radius:4px;margin-left:8px">
      ${escapeHtml(t("common:actions.close"))}
    </button>
  </div>
  <div class="header">
    <h1>${title}</h1>
    <div class="watermark">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z"/></svg>
      <span>${watermarkText}</span>
    </div>
  </div>
  <div class="diagram">${svgContent}</div>
  ${legend}
  <div class="footer">
    <span>${escapeHtml(t("flowTab.printedOn", { date: formatDate(new Date()) }))}</span>
    <span>${watermarkText}</span>
  </div>
</body>
</html>`);
    doc.close();
    doc.getElementById("turbo-print-btn")?.addEventListener("click", () => printWindow.print());
    doc.getElementById("turbo-close-btn")?.addEventListener("click", () => printWindow.close());
  };

  // ── Element editable cell renderers ────────────────────────────────

  const linkCellSx = LINK_CELL_SX;

  const renderEditableCell = (
    element: ProcessElement,
    field: "application" | "data_object" | "it_component" | "business_process",
    cardTypeKey: string,
    onUpdate: (id: string, updates: Record<string, unknown>) => void,
    elementId: string,
  ) => {
    const nameField = `${field}_name` as keyof ProcessElement;
    const idField = `${field}_id` as keyof ProcessElement;
    const currentName = element[nameField] as string | undefined;
    const currentId = element[idField] as string | undefined;
    const isEditing = isEditingCell(editingCell, elementId, field);
    // The display name of the card type, never its key ("Business Process",
    // not "BusinessProcess").
    const typeName = typeLabelOf(getType(cardTypeKey)) || cardTypeKey;
    // A step whose XML reference is another tool's process id: shown as a
    // hint under the link affordance until the process is picked.
    const isProcessLink = field === "business_process";
    const foreignRef =
      isProcessLink && !currentId && element.called_element ? element.called_element : null;

    if (isEditing) {
      return (
        <CardPicker
          types={cardTypeKey}
          value={null}
          onChange={(val) => onUpdate(elementId, { [`${field}_id`]: val?.id || "" })}
          onBlur={() => setEditingCell(null)}
          enabled={isEditing}
          excludeIds={isProcessLink ? [processId] : undefined}
          autoFocus
          sx={{ minWidth: 160 }}
          placeholder={t("flowTab.searchCardType", { type: typeName })}
        />
      );
    }

    return (
      <Box
        onClick={() => setEditingCell({ elementId, field })}
        sx={{ ...linkCellSx, ...(foreignRef ? { height: "auto", flexDirection: "column", alignItems: "flex-start" } : {}) }}
      >
        {currentName ? (
          <Chip
            label={currentName}
            size="small"
            color={field === "application" ? "primary" : field === "data_object" ? "secondary" : field === "business_process" ? "success" : "default"}
            variant={isProcessLink ? "outlined" : "filled"}
            icon={isProcessLink ? <MaterialSymbol icon="route" size={14} /> : undefined}
            // The Calls chip is a link into the callee's flow (middle-click
            // opens it in a new tab); the cell behind it still opens the picker.
            {...(isProcessLink && currentId
              ? {
                  component: RouterLink,
                  to: calledProcessPath(currentId),
                  clickable: true,
                  onClick: (ev: React.MouseEvent) => ev.stopPropagation(),
                }
              : {})}
            onDelete={(ev: React.SyntheticEvent) => {
              // On a link chip the delete icon sits inside the <a>: keep the
              // browser from following it.
              ev.preventDefault();
              onUpdate(elementId, { [`${field}_id`]: "" });
            }}
            sx={{ maxWidth: 160 }}
          />
        ) : (
          <>
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
              <MaterialSymbol icon="add_link" size={14} color={theme.palette.action.disabled} />
              <Typography variant="caption" color="text.disabled">{t("flowTab.linkCardType", { type: typeName })}</Typography>
            </Box>
            {foreignRef && (
              <Typography variant="caption" color="text.secondary" sx={{ fontStyle: "italic" }}>
                {t("flowTab.importedReference", { ref: foreignRef })}
              </Typography>
            )}
          </>
        )}
      </Box>
    );
  };

  const renderTCodeCell = (
    element: ProcessElement,
    onUpdate: (id: string, updates: Record<string, unknown>) => void,
    elementId: string,
  ) => {
    const currentTCode = (element.custom_fields?.tcode as string) || "";
    const isEditing = isEditingCell(editingCell, elementId, "tcode");

    if (isEditing) {
      return (
        <TextField
          size="small"
          variant="outlined"
          defaultValue={currentTCode}
          placeholder="e.g. SE16"
          autoFocus
          onBlur={(e) => {
            const val = e.target.value.trim();
            onUpdate(elementId, { custom_fields: { ...element.custom_fields, tcode: val || undefined } });
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              const val = (e.target as HTMLInputElement).value.trim();
              onUpdate(elementId, { custom_fields: { ...element.custom_fields, tcode: val || undefined } });
            }
            if (e.key === "Escape") setEditingCell(null);
          }}
          sx={{ minWidth: 80, "& .MuiOutlinedInput-root": { height: 32 } }}
        />
      );
    }

    return (
      <Box
        onClick={() => setEditingCell({ elementId, field: "tcode" })}
        sx={linkCellSx}
      >
        {currentTCode ? (
          <Chip label={currentTCode} size="small" variant="outlined" />
        ) : (
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
            <MaterialSymbol icon="edit" size={14} color={theme.palette.action.disabled} />
            <Typography variant="caption" color="text.disabled">{t("common:actions.add")}</Typography>
          </Box>
        )}
      </Box>
    );
  };

  const renderElementsTable = (
    elems: ProcessElement[],
    onUpdate: (id: string, updates: Record<string, unknown>) => void,
    idField: "id" | "bpmn_element_id" = "id",
    title = t("flowTab.processStepsAndElements"),
    subtitle = t("flowTab.elementsTableSubtitle"),
  ) => {
    // Pools and lanes are rows of the same payload but not steps: they get
    // their own table (Organizations only) and never a `#` in this one. The
    // viewer is still handed every row, so it can draw their link dots.
    const { steps, lanes } = splitLaneRows(elems);
    // The backend already returns elements in process-flow order, but the `#`
    // column below is a position in this array — so sort a copy defensively
    // rather than trusting the caller to have kept that order.
    const namedElements = [...steps]
      .sort((a, b) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0))
      .filter((e) => e.name);
    const lanesTable = (
      <PoolsAndLanesTable
        lanes={lanes}
        idField={idField}
        onUpdate={onUpdate}
        editingCell={editingCell}
        setEditingCell={setEditingCell}
      />
    );
    // No named step: the lanes table alone, which renders nothing when there
    // are no pools or lanes either.
    if (namedElements.length === 0) return lanesTable;

    return (
      <>
      {lanesTable}
      <Box sx={{ mt: 2 }}>
        <Typography variant="subtitle2" fontWeight={600} gutterBottom>
          {title}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ mb: 1, display: "block" }}>
          {subtitle}
        </Typography>
        <Alert
          severity="info"
          icon={<MaterialSymbol icon="info" size={18} />}
          sx={{ mb: 1, py: 0, "& .MuiAlert-message": { py: 0.75 } }}
        >
          {t("flowTab.organizationLinkNote")}
        </Alert>
        <TableContainer component={Paper} variant="outlined">
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 600 }}>#</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t("common:labels.name")}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t("common:labels.type")}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t("flowTab.lane")}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>
                  <Tooltip title={t("flowTab.automatedTooltip")}>
                    <span>{t("flowTab.automated")}</span>
                  </Tooltip>
                </TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t("flowTab.tCode")}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>
                  <Tooltip title={t("flowTab.organizationTooltip")}>
                    <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
                      {t("flowTab.organization")}
                      <MaterialSymbol icon="info" size={14} color={theme.palette.text.disabled} />
                    </Box>
                  </Tooltip>
                </TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t("flowTab.application")}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t("flowTab.dataObject")}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t("flowTab.itComponent")}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>
                  <Tooltip title={t("flowTab.businessProcessTooltip")}>
                    <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
                      {t("flowTab.businessProcess")}
                      <MaterialSymbol icon="info" size={14} color={theme.palette.text.disabled} />
                    </Box>
                  </Tooltip>
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {namedElements.map((e, idx) => {
                const elemKey = e[idField] as string;
                // A data object / data store is not a step: it has no lane,
                // no automation and links only to a Data Object card.
                const artefact = isArtefactType(e.element_type);
                const dash = <Typography variant="body2" color="text.secondary">{"\u2014"}</Typography>;
                return (
                  <TableRow key={elemKey} hover data-artefact={artefact ? "true" : undefined}>
                    <TableCell>{idx + 1}</TableCell>
                    <TableCell>{e.name}</TableCell>
                    <TableCell>
                      <ElementTypeChip
                        elementType={e.element_type}
                        eventDefinitionType={e.event_definition_type}
                        definitionName={e.definition_name}
                      />
                    </TableCell>
                    <TableCell>{e.lane_name || "\u2014"}</TableCell>
                    <TableCell>
                      {artefact ? (
                        dash
                      ) : e.is_automated ? (
                        <Chip label={t("common:labels.yes")} size="small" color="success" />
                      ) : (
                        <Typography variant="body2" color="text.secondary">{t("common:labels.no")}</Typography>
                      )}
                    </TableCell>
                    <TableCell>{artefact ? dash : renderTCodeCell(e, onUpdate, elemKey)}</TableCell>
                    <TableCell>
                      {artefact ? (
                        dash
                      ) : (
                        <OrgLinkCell
                          organizations={e.organizations}
                          inherited={e.inherited_organizations}
                          editing={isEditingCell(editingCell, elemKey, "organization")}
                          onStartEdit={() => setEditingCell({ elementId: elemKey, field: "organization" })}
                          onStopEdit={() => setEditingCell(null)}
                          onChange={(ids) => onUpdate(elemKey, { organization_ids: ids })}
                        />
                      )}
                    </TableCell>
                    <TableCell>{artefact ? dash : renderEditableCell(e, "application", "Application", onUpdate, elemKey)}</TableCell>
                    <TableCell>{renderEditableCell(e, "data_object", "DataObject", onUpdate, elemKey)}</TableCell>
                    <TableCell>{artefact ? dash : renderEditableCell(e, "it_component", "ITComponent", onUpdate, elemKey)}</TableCell>
                    <TableCell>
                      {artefact ? dash : renderEditableCell(e, "business_process", "BusinessProcess", onUpdate, elemKey)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </Box>
      </>
    );
  };

  // ── Published Tab ────────────────────────────────────────────────────

  const renderPublished = () => {
    if (loadingPub) {
      return (
        <Typography color="text.secondary">{t("flowTab.loadingPublished")}</Typography>
      );
    }
    if (loadError) {
      return <Alert severity="error">{wordFailure(loadError, t)}</Alert>;
    }
    if (!published) {
      const hasDrafts = drafts.length > 0;
      return (
        <Box sx={{ textAlign: "center", py: 4 }}>
          <MaterialSymbol icon="route" size={48} color={theme.palette.text.secondary} />
          <Typography variant="h6" gutterBottom>
            {t("flowTab.noPublishedYet")}
          </Typography>
          {hasDrafts ? (
            <>
              <Typography color="text.secondary" sx={{ mb: 2 }}>
                {t("flowTab.draftsAvailable", { count: drafts.length })}{" "}
                {t("flowTab.submitDraftToPublish")}
              </Typography>
              {perms.can_view_drafts && (
                <Button
                  variant="outlined"
                  startIcon={<MaterialSymbol icon="edit_note" />}
                  onClick={() => setSubTab(1)}
                >
                  {t("flowTab.viewDrafts")}
                </Button>
              )}
            </>
          ) : (
            <>
              <Typography color="text.secondary" sx={{ mb: 2 }}>
                {t("flowTab.createDraftToPublish")}
              </Typography>
              {perms.can_edit_draft && (
                <Button
                  variant="contained"
                  startIcon={<MaterialSymbol icon="add" />}
                  onClick={() => setShowTemplateChooser(true)}
                >
                  {t("flowTab.newDraftFromTemplate")}
                </Button>
              )}
            </>
          )}
          <BpmnTemplateChooser
            open={showTemplateChooser}
            onClose={() => setShowTemplateChooser(false)}
            onSelect={handleCreateDraftFromScratch}
          />
        </Box>
      );
    }

    return (
      <Box>
        {/* Approval watermark */}
        <Alert
          severity="success"
          icon={<MaterialSymbol icon="verified" size={20} />}
          sx={{ mb: 2 }}
        >
          <strong>{t("common:status.approved")}</strong> {t("flowTab.byOnRevision", { name: published.approved_by_name || "\u2014", date: formatVersionDate(published.approved_at), revision: published.revision })}
        </Alert>

        {/* Actions */}
        <Box sx={{ display: "flex", gap: 1, mb: 2, flexWrap: "wrap" }}>
          {perms.can_edit_draft && (
            <Button
              variant="outlined"
              size="small"
              startIcon={<MaterialSymbol icon="content_copy" />}
              onClick={() => handleCreateDraftFromVersion(published.id)}
            >
              {t("flowTab.createNewDraftFromThis")}
            </Button>
          )}
          {perms.can_withdraw && (
            <Button
              variant="outlined"
              size="small"
              color="error"
              startIcon={<MaterialSymbol icon="unpublished" />}
              onClick={() => {
                setWithdrawReason("");
                setWithdrawError("");
                setWithdrawVersion(published);
              }}
            >
              {t("flowTab.withdraw")}
            </Button>
          )}
          <Box sx={{ flex: 1 }} />
          <Button
            variant="outlined"
            size="small"
            startIcon={<MaterialSymbol icon="fullscreen" />}
            onClick={openPublishedFullScreen}
          >
            {t("flowTab.viewFullSize")}
          </Button>
          <Button
            variant="outlined"
            size="small"
            startIcon={<MaterialSymbol icon="print" />}
            onClick={() => handlePrint(published)}
          >
            {t("flowTab.printPdf")}
          </Button>
          <Chip
            label={t("flowTab.revisionLabel", { revision: published.revision })}
            size="small"
            variant="outlined"
          />
        </Box>

        {/* Read-only BPMN viewer */}
        {published.bpmn_xml && (
          <BpmnViewer
            bpmnXml={published.bpmn_xml}
            elements={elements}
            onElementClick={() => {}}
            height={400}
            typeColors={linkTypeColors}
          />
        )}

        {/* Editable process elements table */}
        {elementsError ? (
          // Stryker disable next-line ObjectLiteral: spacing is presentation
          <Alert severity="error" sx={{ mt: 2 }}>
            {wordFailure(elementsError, t)}
          </Alert>
        ) : (
          renderElementsTable(elements, handleElementUpdate)
        )}

        {/* Messages exchanged between pools, each linkable to an Interface card */}
        <MessageFlowsTable
          processId={processId}
          canEdit={perms.can_edit_draft}
          onNotify={setSnack}
        />
      </Box>
    );
  };

  // ── Drafts Tab ───────────────────────────────────────────────────────

  const renderDrafts = () => {
    if (loadingDrafts) {
      return (
        <Typography color="text.secondary">{t("flowTab.loadingDrafts")}</Typography>
      );
    }

    return (
      <Box>
        {perms.can_edit_draft && (
          <Box sx={{ display: "flex", gap: 1, mb: 2 }}>
            <Button
              variant="contained"
              size="small"
              startIcon={<MaterialSymbol icon="add" />}
              onClick={() => setShowTemplateChooser(true)}
            >
              {t("flowTab.newDraftFromTemplate")}
            </Button>
            {published && (
              <Button
                variant="outlined"
                size="small"
                startIcon={<MaterialSymbol icon="content_copy" />}
                onClick={() => handleCreateDraftFromVersion(published.id)}
              >
                {t("flowTab.clonePublishedVersion")}
              </Button>
            )}
          </Box>
        )}

        {draftsError ? (
          <Alert severity="error">{wordFailure(draftsError, t)}</Alert>
        ) : drafts.length === 0 ? (
          <Box sx={{ textAlign: "center", py: 3 }}>
            <Typography color="text.secondary">{t("flowTab.noDrafts")}</Typography>
          </Box>
        ) : (
          <List disablePadding>
            {drafts.map((d) => (
              <Paper key={d.id} variant="outlined" sx={{ mb: 1 }}>
                <ListItemButton onClick={() => toggleDraftPreview(d.id)}>
                  <ListItemIcon>
                    <MaterialSymbol
                      icon={d.status === "pending" ? "hourglass_top" : "edit_note"}
                      size={24}
                      color={d.status === "pending" ? theme.palette.warning.main : theme.palette.text.secondary}
                    />
                  </ListItemIcon>
                  <ListItemText
                    primary={
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        <Typography variant="body1" fontWeight={500}>
                          {t("flowTab.revisionLabel", { revision: d.revision })}
                        </Typography>
                        <Chip
                          label={d.status}
                          size="small"
                          color={STATUS_COLORS[d.status] || "default"}
                        />
                        {/* Provenance for a draft opened by a withdrawal, so it
                            is obvious why this draft exists and what it replaces. */}
                        {d.from_withdrawn_revision != null && (
                          <Chip
                            label={t("flowTab.withdrawnStatus")}
                            size="small"
                            color="error"
                            variant="outlined"
                          />
                        )}
                        {/* The channel the draft came through — an AI agent
                            importing BPMN over MCP, the API, an extension. */}
                        <OriginChip origin={d.created_via} />
                      </Box>
                    }
                    secondary={
                      <>
                        {t("flowTab.createdByOn", { name: d.created_by_name || "\u2014", date: formatVersionDate(d.created_at) })}
                        {d.status === "pending" && d.submitted_by_name && (
                          <> &mdash; {t("flowTab.submittedBy", { name: d.submitted_by_name })}</>
                        )}
                        {d.from_withdrawn_revision != null && (
                          <Typography component="span" variant="caption" display="block">
                            {t("flowTab.fromWithdrawnRevision", { revision: d.from_withdrawn_revision })}
                          </Typography>
                        )}
                      </>
                    }
                  />
                  <MaterialSymbol
                    icon={expandedDraft === d.id ? "expand_less" : "expand_more"}
                    size={20}
                    color={theme.palette.text.disabled}
                  />
                </ListItemButton>

                {/* Action buttons */}
                <Box sx={{ display: "flex", gap: 0.5, px: 2, pb: 1 }}>
                  {d.status === "draft" && perms.can_edit_draft && (
                    <>
                      <Tooltip title={t("flowTab.editInBpmnEditor")}>
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<MaterialSymbol icon="edit" size={16} />}
                          onClick={() =>
                            navigate(
                              `/bpm/processes/${processId}/flow?versionId=${d.id}&returnSubTab=1`
                            )
                          }
                        >
                          {t("common:actions.edit")}
                        </Button>
                      </Tooltip>
                      <Tooltip title={t("flowTab.submitForApproval")}>
                        <Button
                          size="small"
                          variant="contained"
                          color="primary"
                          onClick={() => openConfirm("submit", d)}
                        >
                          {t("common:actions.submit")}
                        </Button>
                      </Tooltip>
                      <Tooltip title={t("flowTab.deleteDraft")}>
                        <Button
                          size="small"
                          variant="outlined"
                          color="error"
                          onClick={() => openConfirm("delete", d)}
                        >
                          {t("common:actions.delete")}
                        </Button>
                      </Tooltip>
                    </>
                  )}
                  {d.status === "pending" && perms.can_approve && (
                    <>
                      <Tooltip title={t("flowTab.approveAndPublish")}>
                        <Button
                          size="small"
                          variant="contained"
                          color="success"
                          onClick={() => openConfirm("approve", d)}
                        >
                          {t("common:actions.approve")}
                        </Button>
                      </Tooltip>
                      <Tooltip title={t("flowTab.rejectAndReturnToDraft")}>
                        <Button
                          size="small"
                          variant="outlined"
                          color="error"
                          onClick={() => openConfirm("reject", d)}
                        >
                          {t("common:actions.reject")}
                        </Button>
                      </Tooltip>
                    </>
                  )}
                  <Tooltip title={t("flowTab.viewFullScreen")}>
                    <IconButton size="small" onClick={() => loadVersionDetail(d.id)}>
                      <MaterialSymbol icon="fullscreen" size={18} />
                    </IconButton>
                  </Tooltip>
                </Box>

                {/* Collapsible BPMN preview + draft elements table */}
                <Collapse in={expandedDraft === d.id} timeout="auto">
                  <Box sx={{ px: 2, pb: 2 }}>
                    {draftDetails[d.id]?.bpmn_xml ? (
                      <BpmnViewer
                        bpmnXml={draftDetails[d.id].bpmn_xml!}
                        elements={draftElements[d.id] ?? NO_ELEMENTS}
                        typeColors={linkTypeColors}
                        onElementClick={() => {}}
                        height={300}
                      />
                    ) : d.svg_thumbnail ? (
                      <Box
                        sx={{ border: 1, borderColor: "divider", borderRadius: 1, bgcolor: "action.hover", p: 2, textAlign: "center" }}
                        dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(d.svg_thumbnail || "") }}
                      />
                    ) : (
                      <Typography color="text.secondary" sx={{ textAlign: "center", py: 2 }}>
                        {t("flowTab.loadingPreview")}
                      </Typography>
                    )}

                    {/* Draft element pre-linking table */}
                    {draftElementsLoading[d.id] ? (
                      <Typography color="text.secondary" sx={{ mt: 2 }}>{t("flowTab.loadingElements")}</Typography>
                    ) : draftElementsError[d.id] ? (
                      // Stryker disable next-line ObjectLiteral: spacing is presentation
                      <Alert severity="error" sx={{ mt: 2 }}>
                        {draftElementsError[d.id]}
                      </Alert>
                    ) : draftElements[d.id] && draftElements[d.id].length > 0 ? (
                      renderElementsTable(
                        draftElements[d.id],
                        (bpmnElemId, updates) => handleDraftElementUpdate(d.id, bpmnElemId, updates),
                        "bpmn_element_id",
                        t("flowTab.preLinkElements"),
                        t("flowTab.preLinkElementsSubtitle"),
                      )
                    ) : draftElements[d.id] ? (
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                        {t("flowTab.noNamedElements")}
                      </Typography>
                    ) : null}
                  </Box>
                </Collapse>
              </Paper>
            ))}
          </List>
        )}

        <BpmnTemplateChooser
          open={showTemplateChooser}
          onClose={() => setShowTemplateChooser(false)}
          onSelect={handleCreateDraftFromScratch}
        />
      </Box>
    );
  };

  // ── Archived Tab ─────────────────────────────────────────────────────

  const renderArchived = () => {
    if (loadingArchived) {
      return (
        <Typography color="text.secondary">{t("flowTab.loadingArchived")}</Typography>
      );
    }

    if (archivedError) {
      return <Alert severity="error">{wordFailure(archivedError, t)}</Alert>;
    }

    if (archived.length === 0) {
      return (
        <Box sx={{ textAlign: "center", py: 3 }}>
          <Typography color="text.secondary">{t("flowTab.noArchived")}</Typography>
        </Box>
      );
    }

    return (
      <List>
        {archived.map((a) => (
          <Paper key={a.id} variant="outlined" sx={{ mb: 1 }}>
            <ListItemButton onClick={() => loadVersionDetail(a.id)}>
              <ListItemIcon>
                <MaterialSymbol
                  icon={a.status === "withdrawn" ? "unpublished" : "inventory_2"}
                  size={24}
                  color={a.status === "withdrawn" ? SEMANTIC_COLORS.error : theme.palette.text.disabled}
                />
              </ListItemIcon>
              <ListItemText
                primary={
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <Typography variant="body1" fontWeight={500}>
                      {t("flowTab.revisionLabel", { revision: a.revision })}
                    </Typography>
                    <Chip
                      label={
                        a.status === "withdrawn"
                          ? t("flowTab.withdrawnStatus")
                          : t("common:status.archived")
                      }
                      size="small"
                      color={a.status === "withdrawn" ? "error" : "info"}
                    />
                  </Box>
                }
                secondary={
                  a.status === "withdrawn" ? (
                    <>
                      {/* A withdrawn revision has to show both halves: it was
                          approved by someone, and later withdrawn by someone
                          else. Showing only the withdrawal loses the approver
                          an auditor is looking for. */}
                      {t("flowTab.originallyApprovedBy", { name: a.approved_by_name || "\u2014", date: formatVersionDate(a.approved_at) })}
                      <Typography component="span" variant="body2" display="block">
                        {t("flowTab.withdrawnByOn", { name: a.withdrawn_by_name || "\u2014", date: formatVersionDate(a.withdrawn_at) })}
                      </Typography>
                      {a.withdrawal_reason && (
                        <Typography
                          component="span"
                          variant="body2"
                          display="block"
                          sx={{ mt: 0.5, fontStyle: "italic" }}
                        >
                          {t("flowTab.withdrawalReasonLabel")}: {a.withdrawal_reason}
                        </Typography>
                      )}
                    </>
                  ) : (
                    <>
                      {t("flowTab.approvedByOnArchivedOn", { name: a.approved_by_name || "\u2014", approvedDate: formatVersionDate(a.approved_at), archivedDate: formatVersionDate(a.archived_at) })}
                    </>
                  )
                }
              />
            </ListItemButton>

            {/* Any past version can be picked up again as a new draft \u2014 the
                backend has always supported based_on_id, it was just never
                offered outside the Published tab. */}
            {perms.can_edit_draft && (
              <Box sx={{ display: "flex", gap: 0.5, px: 2, pb: 1 }}>
                <Button
                  size="small"
                  startIcon={<MaterialSymbol icon="content_copy" />}
                  onClick={() => handleCreateDraftFromVersion(a.id)}
                >
                  {t("flowTab.createNewDraftFromThis")}
                </Button>
              </Box>
            )}
          </Paper>
        ))}
      </List>
    );
  };

  // ── Full-screen version viewer dialog ──────────────────────────────

  const renderFullScreenDialog = () => (
    <Dialog
      open={fullScreenOpen}
      onClose={() => { setFullScreenOpen(false); setViewingVersion(null); }}
      fullScreen
    >
      {viewingVersion && (
        <>
          <AppBar sx={{ position: "relative" }} color="default" elevation={1}>
            <Toolbar>
              <IconButton
                edge="start"
                onClick={() => { setFullScreenOpen(false); setViewingVersion(null); }}
                aria-label="close"
              >
                <MaterialSymbol icon="close" />
              </IconButton>
              <Typography sx={{ ml: 2, flex: 1 }} variant="h6" component="div">
                {processName || t("flowTab.processFlow")} &mdash; {t("flowTab.revisionLabel", { revision: viewingVersion.revision })}
              </Typography>
              <Chip
                label={viewingVersion.status}
                size="small"
                color={STATUS_COLORS[viewingVersion.status] || "default"}
                sx={{ mr: 2 }}
              />
              {(viewingVersion.status === "published" || viewingVersion.status === "archived") && (
                <Button
                  color="inherit"
                  startIcon={<MaterialSymbol icon="print" />}
                  onClick={() => handlePrint(viewingVersion)}
                >
                  {t("flowTab.printPdf")}
                </Button>
              )}
            </Toolbar>
          </AppBar>
          <DialogContent sx={{ p: 0, display: "flex", flexDirection: "column" }}>
            {/* Watermark banner */}
            {viewingVersion.status === "published" && (
              <Alert
                severity="success"
                icon={<MaterialSymbol icon="verified" size={20} />}
                sx={{ borderRadius: 0 }}
              >
                <strong>{t("common:status.approved")}</strong> {t("flowTab.byOnRevision", { name: viewingVersion.approved_by_name || "\u2014", date: formatVersionDate(viewingVersion.approved_at), revision: viewingVersion.revision })}
              </Alert>
            )}
            {viewingVersion.status === "archived" && (
              <Alert severity="info" sx={{ borderRadius: 0 }}>
                <strong>{t("common:status.archived")}</strong> {t("flowTab.archivedOnOriginallyApproved", { archivedDate: formatVersionDate(viewingVersion.archived_at), name: viewingVersion.approved_by_name || "\u2014", approvedDate: formatVersionDate(viewingVersion.approved_at), revision: viewingVersion.revision })}
              </Alert>
            )}
            {viewingVersion.status === "withdrawn" && (
              <Alert
                severity="error"
                icon={<MaterialSymbol icon="unpublished" size={20} />}
                sx={{ borderRadius: 0 }}
              >
                <strong>{t("flowTab.withdrawnStatus")}</strong> {t("flowTab.withdrawnByOnRevision", { name: viewingVersion.withdrawn_by_name || "—", date: formatVersionDate(viewingVersion.withdrawn_at), revision: viewingVersion.revision })}
                {viewingVersion.withdrawal_reason && (
                  <> &mdash; {viewingVersion.withdrawal_reason}</>
                )}
              </Alert>
            )}
            {viewingVersion.status === "pending" && (
              <Alert severity="warning" sx={{ borderRadius: 0 }}>
                <strong>{t("flowTab.pendingApproval")}</strong> &mdash; {t("flowTab.submittedByOnRevision", { name: viewingVersion.submitted_by_name || "\u2014", date: formatVersionDate(viewingVersion.submitted_at), revision: viewingVersion.revision })}
              </Alert>
            )}

            {/* BPMN Viewer — fills remaining viewport height */}
            {viewingVersion.bpmn_xml && (
              <Box sx={{ flex: 1, minHeight: 0 }}>
                <BpmnViewer
                  bpmnXml={viewingVersion.bpmn_xml}
                  elements={fullScreenElements(viewingVersion)}
                  typeColors={linkTypeColors}
                  onElementClick={() => {}}
                  height="calc(100vh - 116px)"
                />
              </Box>
            )}
          </DialogContent>
        </>
      )}
    </Dialog>
  );

  // ── Confirm action dialog ────────────────────────────────────────────

  const actionLabels: Record<string, { title: string; description: string; button: string; color: "primary" | "success" | "error" }> = {
    submit: {
      title: t("flowTab.confirmSubmitTitle"),
      description: t("flowTab.confirmSubmitDescription"),
      button: t("common:actions.submit"),
      color: "primary",
    },
    approve: {
      title: t("flowTab.confirmApproveTitle"),
      description: t("flowTab.confirmApproveDescription"),
      button: t("flowTab.approveAndPublishButton"),
      color: "success",
    },
    reject: {
      title: t("flowTab.confirmRejectTitle"),
      description: t("flowTab.confirmRejectDescription"),
      button: t("common:actions.reject"),
      color: "error",
    },
    delete: {
      title: t("flowTab.confirmDeleteTitle"),
      description: t("flowTab.confirmDeleteDescription"),
      button: t("common:actions.delete"),
      color: "error",
    },
  };

  // ── Withdraw dialog ──────────────────────────────────────────────────
  // Its own dialog rather than a `confirmAction` type: withdrawal takes a
  // mandatory written reason, which is what makes it auditable.

  const WITHDRAW_REASON_MIN = 10;

  const renderWithdrawDialog = () => {
    if (!withdrawVersion) return null;
    const reasonTooShort = withdrawReason.trim().length < WITHDRAW_REASON_MIN;
    return (
      <Dialog open onClose={() => setWithdrawVersion(null)} maxWidth="sm" fullWidth>
        <DialogTitle>{t("flowTab.confirmWithdrawTitle")}</DialogTitle>
        <DialogContent>
          <DialogContentText>{t("flowTab.confirmWithdrawDescription")}</DialogContentText>
          <Typography variant="body2" sx={{ mt: 1 }}>
            {t("flowTab.revisionLabel", { revision: withdrawVersion.revision })}
          </Typography>
          <Alert severity="warning" sx={{ mt: 2 }}>
            {t("flowTab.withdrawWarning", { name: processName })}
          </Alert>
          <TextField
            label={t("flowTab.withdrawalReasonLabel")}
            helperText={t("flowTab.withdrawalReasonHelp", { min: WITHDRAW_REASON_MIN })}
            value={withdrawReason}
            onChange={(e) => setWithdrawReason(e.target.value)}
            multiline
            minRows={3}
            fullWidth
            required
            autoFocus
            sx={{ mt: 2 }}
          />
          {withdrawError && (
            <Alert severity="error" sx={{ mt: 1 }}>
              {withdrawError}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setWithdrawVersion(null)} disabled={withdrawing}>
            {t("common:actions.cancel")}
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={handleWithdraw}
            disabled={reasonTooShort || withdrawing}
          >
            {withdrawing ? t("common:labels.loading") : t("flowTab.withdraw")}
          </Button>
        </DialogActions>
      </Dialog>
    );
  };

  const renderConfirmDialog = () => {
    if (!confirmAction) return null;
    const labels = actionLabels[confirmAction.type];
    return (
      <Dialog open onClose={closeConfirm}>
        <DialogTitle>{labels.title}</DialogTitle>
        <DialogContent>
          <DialogContentText>{labels.description}</DialogContentText>
          <Typography variant="body2" sx={{ mt: 1 }}>
            {t("flowTab.revisionLabel", { revision: confirmAction.version.revision })}
          </Typography>
          {actionError && (
            <Alert severity="error" sx={{ mt: 1 }}>
              {actionError}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeConfirm}>{t("common:actions.cancel")}</Button>
          <Button
            variant="contained"
            color={labels.color}
            onClick={handleAction}
          >
            {labels.button}
          </Button>
        </DialogActions>
      </Dialog>
    );
  };

  // ── Main render ──────────────────────────────────────────────────────

  // Drafts and Archived exist only with draft access. Until the permissions are
  // known no tab is selected (rather than one that may not exist); once they
  // deny it, Published is the only tab there is.
  const shownTab: number | false = perms.can_view_drafts
    ? subTab
    : subTab !== 0 && loadingPub
      ? false
      : 0;

  return (
    <Box>
      <Tabs
        value={shownTab}
        onChange={(_, v) => setSubTab(v)}
        sx={{ borderBottom: 1, borderColor: "divider", mb: 2 }}
      >
        <Tab label={t("common:status.published")} />
        {perms.can_view_drafts && <Tab label={t("flowTab.drafts")} />}
        {perms.can_view_drafts && <Tab label={t("common:status.archived")} />}
      </Tabs>

      {shownTab === 0 && renderPublished()}
      {shownTab === 1 && renderDrafts()}
      {shownTab === 2 && renderArchived()}

      {renderFullScreenDialog()}
      {renderConfirmDialog()}
      {renderWithdrawDialog()}
      <Snackbar
        open={!!snack}
        autoHideDuration={3000}
        onClose={() => setSnack("")}
        message={snack}
      />
    </Box>
  );
}
