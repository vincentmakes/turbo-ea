import { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import TextField from "@mui/material/TextField";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import InputAdornment from "@mui/material/InputAdornment";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Alert from "@mui/material/Alert";
import Snackbar from "@mui/material/Snackbar";
import Tabs from "@mui/material/Tabs";
import Tab from "@mui/material/Tab";
import CircularProgress from "@mui/material/CircularProgress";
import LinearProgress from "@mui/material/LinearProgress";
import MaterialSymbol from "@/components/MaterialSymbol";
import ColorPicker from "@/components/ColorPicker";
import IconPicker from "@/components/IconPicker";
import KeyInput, { isValidKey } from "@/components/KeyInput";
import CardLayoutEditor from "@/features/admin/CardLayoutEditor";
import { api } from "@/api/client";
import { LOCALE_LABELS } from "@/i18n";
import type {
  CardType as FSType,
  RelationType as RType,
  FieldDef,
  SectionDef,
} from "@/types";
import { emptyField } from "./helpers";
import TypeColorPreview from "./TypeColorPreview";
import ArchimateElementPicker from "./ArchimateElementPicker";
import { useRelationLabel, useSubtypeLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import { expandSides, sideFlags, sideKey } from "@/lib/relationSort";
import FieldEditorDialog from "./FieldEditorDialog";
import DataQualityPanel from "./DataQualityPanel";
import StakeholderRolePanel, { type StakeholderRolePanelHandle } from "./StakeholderRolePanel";
import CardTypePermissionsPanel from "./CardTypePermissionsPanel";
import TranslationDialog from "./TranslationDialog";
import RelationsTabContent from "./RelationsTabContent";
import DeleteTypeDialog from "./DeleteTypeDialog";
import { STATUS_COLORS, brand, RAG_COLORS } from "@/theme/tokens";
import CategoryCombobox from "./CategoryCombobox";
import { categoryErrorCode, categoryErrorMessage } from "./categoryErrors";
import { useTheme } from "@mui/material/styles";

/* ------------------------------------------------------------------ */
/*  Type Detail Dialog (full-width, 2-panel layout)                    */
/* ------------------------------------------------------------------ */

/** Render a preview of the first generated card ID from the current config. */
function formatIdExample(prefix: string, start: number, padding: number): string {
  const n = Number.isFinite(start) ? Math.max(0, Math.trunc(start)) : 0;
  return padding > 0 ? `${prefix}${String(n).padStart(padding, "0")}` : `${prefix}${n}`;
}

/** The minimum data quality a newly switched-on approval requirement starts at. */
const DEFAULT_APPROVAL_MIN = 70;

/** The approval minimum typed in the drawer, or null when it is not a whole
 * number from 1 to 100 (the server refuses anything else). The text comes from
 * a number input, whose value the browser has already sanitised (no spaces). */
function parseApprovalMin(text: string): number | null {
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 && n <= 100 ? n : null;
}

/** Suggested default ID prefix for a card type, e.g. "Application" → "APP-". */
function defaultPrefixForType(key: string): string {
  const base = (key || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase();
  return base ? `${base}-` : "";
}

type TabKey = "main" | "relations" | "stakeholders" | "permissions" | "dataQuality";

export interface TypeDrawerProps {
  open: boolean;
  typeKey: string | null;
  types: FSType[];
  relationTypes: RType[];
  onClose: () => void;
  onRefresh: () => void;
  /** The type was permanently deleted: close the drawer and reload the list. */
  onDeleted?: () => void;
}

export default function TypeDetailDrawer({
  open,
  typeKey,
  types,
  relationTypes,
  onClose,
  onRefresh,
  onDeleted = onRefresh,
}: TypeDrawerProps) {
  const theme = useTheme();
  const { t, i18n } = useTranslation(["admin", "common"]);
  const locale = i18n.language;
  const stLabel = useSubtypeLabel();
  const relLabel = useRelationLabel();
  const typeLabel = useTypeLabel();
  const cardTypeKey = types.find((ct) => ct.key === typeKey) || null;

  /* --- Editable header state --- */
  const [label, setLabel] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [color, setColor] = useState<string>(brand.primary);
  const [icon, setIcon] = useState("category");
  // The ArchiMate element this type's cards are drawn as (null = unmapped).
  const [archimateElement, setArchimateElement] = useState<string | null>(null);
  const [hasHierarchy, setHasHierarchy] = useState(false);
  const [hasSuccessors, setHasSuccessors] = useState(false);
  const [allowCardLogo, setAllowCardLogo] = useState(false);
  /* --- Human-readable card ID config (#811) --- */
  const [idEnabled, setIdEnabled] = useState(false);
  const [idPrefix, setIdPrefix] = useState("");
  const [idStart, setIdStart] = useState(1);
  const [idPadding, setIdPadding] = useState(5);
  const [editingPrefix, setEditingPrefix] = useState(false);
  // Locked once any card of this type already has an ID — the format (prefix /
  // start / min-digits) is then frozen so generated IDs stay stable & unique.
  const [idLocked, setIdLocked] = useState(false);
  /* --- Approval requirements (#1494) --- */
  // Stryker disable next-line BooleanLiteral: equivalent, the drawer renders nothing without a type and the load effect sets this from the type in the same act as the first render
  const [approvalRequiresFields, setApprovalRequiresFields] = useState(false);
  // Stryker disable next-line BooleanLiteral: equivalent, the drawer renders nothing without a type and the load effect sets this from the type in the same act as the first render
  const [approvalMinOn, setApprovalMinOn] = useState(false);
  const [approvalMinText, setApprovalMinText] = useState(String(DEFAULT_APPROVAL_MIN));
  const [idMissing, setIdMissing] = useState(0); // cards of this type with no ID yet
  const [generating, setGenerating] = useState(false);
  const [generateConfirm, setGenerateConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [snack, setSnack] = useState("");
  // One type-level write at a time (a subtype, a field, a section, the
  // visibility). A write that changes the scoring configuration re-scores
  // every card of the type on the server, which can take a moment on a large
  // landscape, so while one is in flight the control that started it says so
  // and no second write can start from the now-stale copy of the type. The
  // ref is the guard (a second click can land before the re-render); the
  // state drives the UI.
  const [mutating, setMutating] = useState(false);
  const mutatingRef = useRef(false);
  // Set only while the Stakeholder roles tab is shown. The header Save commits
  // a role form left open there first: the role's own Save sits at the bottom
  // of its expanded form, and a description typed there was otherwise lost.
  const panelRef = useRef<StakeholderRolePanelHandle>(null);

  /* --- Subtype inline add --- */
  const [addSubOpen, setAddSubOpen] = useState(false);
  const [newSubKey, setNewSubKey] = useState("");
  const [newSubLabel, setNewSubLabel] = useState("");
  const [newSubArchimate, setNewSubArchimate] = useState<string | null>(null);

  /* --- Subtype inline rename (#1291) --- */
  const [renamingSubKey, setRenamingSubKey] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  // Set once the edit has been settled (Enter, Escape or blur), so the blur
  // that follows unmounting the field cannot commit a second time.
  const renameSettled = useRef(false);

  /* --- Subtype template editor --- */
  const [editingSubtypeKey, setEditingSubtypeKey] = useState<string | null>(null);
  // A failed template save shows inside the dialog, not behind the modal on
  // the drawer.
  const [subtypeError, setSubtypeError] = useState<string | null>(null);
  const [draftHiddenFields, setDraftHiddenFields] = useState<Set<string>>(new Set());
  // Side keys of the mandatory relations the subtype being edited exempts (#1296).
  const [draftOptionalRelations, setDraftOptionalRelations] = useState<Set<string>>(new Set());
  // The subtype's own ArchiMate element; null = inherit the type's.
  const [draftArchimateElement, setDraftArchimateElement] = useState<string | null>(null);

  /* --- Translation dialog --- */
  const [translationDialogOpen, setTranslationDialogOpen] = useState(false);

  /* --- Permanent deletion dialog --- */
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  /* --- Drawer tab (general / relations / stakeholders / data quality) --- */
  const [tab, setTab] = useState<TabKey>("main");
  // Reset to the main tab only when switching to a different type — not on the
  // object-identity churn from onRefresh (which would kick the user out of the
  // current tab on every slider change).
  useEffect(() => {
    setTab("main");
  }, [typeKey]);

  /* --- Field editor --- */
  const [fieldDialogOpen, setFieldDialogOpen] = useState(false);
  const [editingSectionIdx, setEditingSectionIdx] = useState(0);
  const [editingFieldIdx, setEditingFieldIdx] = useState<number | null>(null);
  const [editingField, setEditingField] = useState<FieldDef>(emptyField());
  const [fieldError, setFieldError] = useState<string | null>(null);

  /* --- Field deletion confirmation --- */
  const [deleteFieldConfirm, setDeleteFieldConfirm] = useState<{
    sectionIdx: number;
    fieldIdx: number;
    fieldKey: string;
    fieldLabel: string;
    cardCount: number | null; // null = loading
  } | null>(null);

  /* --- Section deletion confirmation --- */
  const [deleteSectionConfirm, setDeleteSectionConfirm] = useState<{
    sectionIdx: number;
    sectionName: string;
    fieldCount: number;
    cardCount: number | null; // null = loading
  } | null>(null);

  // A failed field or section deletion, shown inside its confirmation dialog
  // (only one of the two is ever open).
  const [deleteError, setDeleteError] = useState<string | null>(null);

  /* --- Add section --- */

  /* --- Calculated fields map (type_key → field_keys[]) --- */
  const [calculatedFieldKeys, setCalculatedFieldKeys] = useState<string[]>([]);
  useEffect(() => {
    if (!open || !cardTypeKey) return;
    api
      .get<Record<string, string[]>>("/calculations/calculated-fields")
      .then((map) => setCalculatedFieldKeys(map[cardTypeKey.key] || []))
      .catch(() => setCalculatedFieldKeys([]));
    setIdLocked(false);
    setIdMissing(0);
    refreshReferenceUsage(cardTypeKey.key);
  }, [open, cardTypeKey]);

  const refreshReferenceUsage = (key: string) =>
    api
      .get<{ locked: boolean; missing: number }>(`/metamodel/types/${key}/reference-usage`)
      .then((r) => {
        setIdLocked(!!r.locked);
        setIdMissing(r.missing ?? 0);
      })
      .catch(() => {
        setIdLocked(false);
        setIdMissing(0);
      });

  /* The inline Add Subtype row starts closed and empty for every type and every
     opening: a key, label or element left in it must never be saved onto the
     next type the drawer shows. */
  useEffect(() => {
    setAddSubOpen(false);
    setNewSubKey("");
    setNewSubLabel("");
    setNewSubArchimate(null);
  }, [open, cardTypeKey]);

  /* Initialise local state from the type whenever the dialog opens or the type changes */
  useEffect(() => {
    if (cardTypeKey) {
      setLabel(cardTypeKey.translations?.label?.[locale] || cardTypeKey.label);
      setDescription(cardTypeKey.translations?.description?.[locale] || cardTypeKey.description || "");
      setCategory(cardTypeKey.category || "");
      setColor(cardTypeKey.color);
      setIcon(cardTypeKey.icon);
      setArchimateElement(cardTypeKey.archimate_element ?? null);
      setHasHierarchy(cardTypeKey.has_hierarchy);
      setHasSuccessors(cardTypeKey.has_successors);
      setAllowCardLogo(cardTypeKey.allow_card_logo);
      const rc = cardTypeKey.reference_config || {};
      setIdEnabled(rc.mode === "auto");
      setIdPrefix(rc.prefix || "");
      setIdStart(rc.start ?? 1);
      setIdPadding(rc.padding ?? 5);
      setApprovalRequiresFields(!!cardTypeKey.approval_requires_fields);
      const min = cardTypeKey.approval_min_data_quality;
      setApprovalMinOn(typeof min === "number");
      setApprovalMinText(String(typeof min === "number" ? min : DEFAULT_APPROVAL_MIN));
      setEditingPrefix(false);
      setError(null);
      setAddSubOpen(false);
      setEditingSubtypeKey(null);
      setDeleteFieldConfirm(null);
      setDeleteSectionConfirm(null);
    }
  }, [cardTypeKey, locale]);

  if (!cardTypeKey) return null;

  const approvalMin = parseApprovalMin(approvalMinText);
  const approvalMinInvalid = approvalMinOn && approvalMin === null;

  /**
   * PATCH the type and refresh. Refuses to start while another write is in
   * flight; a failure goes to `onFailure` (the drawer alert, or the dialog the
   * admin is looking at). Returns whether the write landed.
   */
  const runTypePatch = async (
    body: Record<string, unknown>,
    onFailure: (message: string) => void,
    fallbackMessageKey: string,
  ): Promise<boolean> => {
    if (mutatingRef.current) return false;
    mutatingRef.current = true;
    setMutating(true);
    try {
      await api.patch(`/metamodel/types/${cardTypeKey.key}`, body);
      onRefresh();
      return true;
    } catch (e: unknown) {
      onFailure(e instanceof Error ? e.message : t(fallbackMessageKey));
      return false;
    } finally {
      mutatingRef.current = false;
      setMutating(false);
    }
  };

  /* --- Save header --- */
  // Save is disabled while the approval minimum is invalid (see the button).
  const handleSaveHeader = async () => {
    setSaving(true);
    try {
      // `false` means the role form is invalid or its save failed; its error is
      // already on screen and the form stays open, so the type is not saved.
      const rolesSaved = await panelRef.current?.savePendingForm();
      if (rolesSaved === false) return;
      const mergedTranslations = {
        ...cardTypeKey.translations,
        label: { ...cardTypeKey.translations?.label, [locale]: label },
        description: { ...cardTypeKey.translations?.description, [locale]: description || "" },
      };
      await api.patch(`/metamodel/types/${cardTypeKey.key}`, {
        label,
        // Sent as-is: dropping an empty string left a cleared description
        // unsaved, with the stored text coming back on the next refresh.
        description,
        category,
        color,
        icon,
        archimate_element: archimateElement,
        has_hierarchy: hasHierarchy,
        has_successors: hasSuccessors,
        allow_card_logo: allowCardLogo,
        reference_config: idEnabled
          ? { mode: "auto", prefix: idPrefix, start: idStart, padding: idPadding }
          : { mode: "off" },
        approval_requires_fields: approvalRequiresFields,
        approval_min_data_quality: approvalMinOn ? approvalMin : null,
        translations: mergedTranslations,
      });
      onRefresh();
      setError(null);
      setSnack(t("metamodel.typeDrawer.typeSaved"));
    } catch (e: unknown) {
      setError(
        categoryErrorCode(e)
          ? categoryErrorMessage(e, t)
          : e instanceof Error
            ? e.message
            : t("metamodel.typeDrawer.failedToSave"),
      );
    } finally {
      setSaving(false);
    }
  };

  /* --- Card ID generation (explicit backfill of existing cards, #811) --- */
  const savedRc = cardTypeKey.reference_config || {};
  const idConfigDirty =
    idEnabled !== (savedRc.mode === "auto") ||
    (idEnabled &&
      (idPrefix !== (savedRc.prefix || "") ||
        idStart !== (savedRc.start ?? 1) ||
        idPadding !== (savedRc.padding ?? 5)));

  const handleGenerate = async () => {
    setGenerateConfirm(false);
    setGenerating(true);
    try {
      const r = await api.post<{ generated: number }>(
        `/metamodel/types/${cardTypeKey.key}/generate-references`,
        {},
      );
      await refreshReferenceUsage(cardTypeKey.key);
      setError(null);
      setSnack(t("metamodel.typeDrawer.cardId.generated", { count: r.generated }));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : t("metamodel.typeDrawer.failedToSave"));
    } finally {
      setGenerating(false);
    }
  };

  /* --- Subtypes --- */
  const handleAddSubtype = async () => {
    if (!newSubKey || !newSubLabel) return;
    // Empty means "same as the card type": the key is then not written, as the
    // template dialog does for a subtype that never had an element.
    const updated = [
      ...(cardTypeKey.subtypes || []),
      {
        key: newSubKey,
        label: newSubLabel,
        hidden_fields: [],
        ...(newSubArchimate ? { archimate_element: newSubArchimate } : {}),
      },
    ];
    if (await runTypePatch({ subtypes: updated }, setError, "metamodel.typeDrawer.failedToAddSubtype")) {
      setNewSubKey("");
      setNewSubLabel("");
      setNewSubArchimate(null);
      setAddSubOpen(false);
    }
  };

  const handleRemoveSubtype = async (subKey: string) => {
    const updated = (cardTypeKey.subtypes || []).filter((s) => s.key !== subKey);
    await runTypePatch({ subtypes: updated }, setError, "metamodel.typeDrawer.failedToRemoveSubtype");
  };

  /* --- Subtype rename (#1291) ---
   * Only the base `label` changes: the key is what cards store and stays
   * immutable, and per-locale `translations` are edited in the Translations
   * dialog, so a rename leaves them as they are. */
  const startRenameSubtype = (subKey: string, current: string) => {
    renameSettled.current = false;
    setRenameDraft(current);
    setRenamingSubKey(subKey);
  };

  const cancelRenameSubtype = () => {
    renameSettled.current = true;
    setRenamingSubKey(null);
  };

  const commitRenameSubtype = async (fromBlur: boolean) => {
    if (renameSettled.current || !renamingSubKey) return;
    const next = renameDraft.trim();
    if (!next) {
      // An empty label is refused: Enter keeps the field open (it shows the
      // error), leaving the field abandons the rename.
      if (fromBlur) cancelRenameSubtype();
      return;
    }
    renameSettled.current = true;
    const subKey = renamingSubKey;
    setRenamingSubKey(null);
    const subtypes = cardTypeKey.subtypes || [];
    const current = subtypes.find((st) => st.key === subKey);
    if (!current || current.label === next) return;
    const updated = subtypes.map((st) => (st.key === subKey ? { ...st, label: next } : st));
    await runTypePatch({ subtypes: updated }, setError, "metamodel.typeDrawer.failedToRenameSubtype");
  };

  /* --- Subtype field visibility --- */
  const editingSubtype = editingSubtypeKey
    ? (cardTypeKey.subtypes || []).find((s) => s.key === editingSubtypeKey) ?? null
    : null;
  const allFields: { key: string; label: string; section: string }[] = [];
  for (const sec of cardTypeKey.fields_schema || []) {
    for (const f of sec.fields) {
      allFields.push({ key: f.key, label: f.label, section: sec.section === "__description" ? t("metamodel.typeDrawer.descriptionSection") : sec.section });
    }
  }
  const fieldSections = allFields.reduce<Record<string, { key: string; label: string }[]>>((acc, f) => {
    (acc[f.section] ??= []).push({ key: f.key, label: f.label });
    return acc;
  }, {});

  // The mandatory relation sides of this type, one per side — a
  // self-referencing type contributes two, under `<key>__out` / `<key>__in` —
  // named by the verb read from this type's side, as card detail names them.
  // Hidden relation types are not enforced (`missing_mandatory` skips them),
  // so they are not offered.
  const mandatoryRelationSides = expandSides(
    relationTypes.filter((rt) => !rt.is_hidden),
    cardTypeKey.key,
  )
    .filter(({ rt, isSource }) => sideFlags(rt, isSource).mandatory)
    .map(({ rt, isSource }) => {
      const otherKey = isSource ? rt.target_type_key : rt.source_type_key;
      return {
        key: sideKey(rt, isSource),
        verb: relLabel(rt, !isSource),
        otherLabel: typeLabel(types.find((tp) => tp.key === otherKey)) || otherKey,
      };
    });

  const openSubtypeTemplate = (subKey: string) => {
    const sub = (cardTypeKey.subtypes || []).find((s) => s.key === subKey);
    setDraftHiddenFields(new Set(sub?.hidden_fields ?? []));
    setDraftOptionalRelations(new Set(sub?.optional_relations ?? []));
    setDraftArchimateElement(sub?.archimate_element ?? null);
    setSubtypeError(null);
    setEditingSubtypeKey(subKey);
  };

  const handleToggleOptionalRelation = (sideKeyValue: string) => {
    setDraftOptionalRelations((prev) => {
      const next = new Set(prev);
      if (next.has(sideKeyValue)) next.delete(sideKeyValue);
      else next.add(sideKeyValue);
      return next;
    });
  };

  const handleToggleFieldVisibility = (fieldKey: string) => {
    setDraftHiddenFields((prev) => {
      const next = new Set(prev);
      if (next.has(fieldKey)) next.delete(fieldKey);
      else next.add(fieldKey);
      return next;
    });
  };

  const handleSaveSubtypeTemplate = async () => {
    if (!editingSubtypeKey || mutatingRef.current) return;
    const subtypes = (cardTypeKey.subtypes || []).map((s) => {
      if (s.key !== editingSubtypeKey) return s;
      // A side ticked earlier whose relation is no longer mandatory is kept
      // as stored: it is inert until the relation is made mandatory again.
      const next = {
        ...s,
        hidden_fields: [...draftHiddenFields],
        optional_relations: [...draftOptionalRelations],
      };
      // null clears an override (the subtype inherits the type's element); a
      // subtype that never had one is left without the key.
      if (draftArchimateElement !== null || s.archimate_element != null) {
        next.archimate_element = draftArchimateElement;
      }
      return next;
    });
    setSubtypeError(null);
    if (await runTypePatch({ subtypes }, setSubtypeError, "metamodel.typeDrawer.failedToSave")) {
      setEditingSubtypeKey(null);
    }
  };

  /* --- Fields --- */
  const openAddField = (sectionIdx: number) => {
    setEditingSectionIdx(sectionIdx);
    setEditingFieldIdx(null);
    setEditingField(emptyField());
    setFieldError(null);
    setFieldDialogOpen(true);
  };

  const openEditField = (sectionIdx: number, fieldIdx: number) => {
    setEditingSectionIdx(sectionIdx);
    setEditingFieldIdx(fieldIdx);
    setEditingField({ ...cardTypeKey.fields_schema[sectionIdx].fields[fieldIdx] });
    setFieldError(null);
    setFieldDialogOpen(true);
  };

  const handleSaveField = async (field: FieldDef) => {
    const schema: SectionDef[] = cardTypeKey.fields_schema.map((s) => ({
      ...s,
      fields: [...s.fields],
    }));
    if (editingFieldIdx !== null) {
      schema[editingSectionIdx].fields[editingFieldIdx] = field;
    } else {
      schema[editingSectionIdx].fields.push(field);
    }
    setFieldError(null);
    if (
      await runTypePatch({ fields_schema: schema }, setFieldError, "metamodel.typeDrawer.failedToSaveField")
    ) {
      setFieldDialogOpen(false);
    }
  };

  const promptDeleteField = (sectionIdx: number, fieldIdx: number) => {
    const field = cardTypeKey.fields_schema[sectionIdx].fields[fieldIdx];
    setDeleteError(null);
    setDeleteFieldConfirm({
      sectionIdx,
      fieldIdx,
      fieldKey: field.key,
      fieldLabel: field.label,
      cardCount: null,
    });
    api
      .get<{ card_count: number }>(
        `/metamodel/types/${cardTypeKey.key}/field-usage?field_key=${encodeURIComponent(field.key)}`,
      )
      .then((r) => setDeleteFieldConfirm((prev) => (prev ? { ...prev, cardCount: r.card_count } : null)))
      .catch(() => setDeleteFieldConfirm((prev) => (prev ? { ...prev, cardCount: 0 } : null)));
  };

  // The confirmation stays open, locked, until the write lands: that is where
  // the admin is looking, so the saving state and a failure show there.
  const confirmDeleteField = async () => {
    if (!deleteFieldConfirm || mutatingRef.current) return;
    const { sectionIdx, fieldIdx } = deleteFieldConfirm;
    const schema: SectionDef[] = cardTypeKey.fields_schema.map((s) => ({
      ...s,
      fields: [...s.fields],
    }));
    schema[sectionIdx].fields.splice(fieldIdx, 1);
    setDeleteError(null);
    if (
      await runTypePatch({ fields_schema: schema }, setDeleteError, "metamodel.typeDrawer.failedToDeleteField")
    ) {
      setDeleteFieldConfirm(null);
    }
  };


  /* --- Section deletion --- */
  const promptDeleteSection = (sectionIdx: number) => {
    const section = cardTypeKey.fields_schema[sectionIdx];
    if (!section || section.section === "__description") return;
    const fieldKeys = section.fields.map((f) => f.key);
    setDeleteError(null);
    setDeleteSectionConfirm({
      sectionIdx,
      sectionName: section.section,
      fieldCount: fieldKeys.length,
      cardCount: null,
    });
    if (fieldKeys.length === 0) {
      setDeleteSectionConfirm((prev) => (prev ? { ...prev, cardCount: 0 } : null));
    } else {
      api
        .get<{ card_count: number }>(
          `/metamodel/types/${cardTypeKey.key}/section-usage?field_keys=${encodeURIComponent(fieldKeys.join(","))}`,
        )
        .then((r) => setDeleteSectionConfirm((prev) => (prev ? { ...prev, cardCount: r.card_count } : null)))
        .catch(() => setDeleteSectionConfirm((prev) => (prev ? { ...prev, cardCount: 0 } : null)));
    }
  };

  const confirmDeleteSection = async () => {
    if (!deleteSectionConfirm || mutatingRef.current) return;
    const { sectionIdx } = deleteSectionConfirm;
    // Remove the section from fields_schema
    const schema = cardTypeKey.fields_schema.filter((_, i) => i !== sectionIdx);
    // Rebuild section_config.__order: remove the deleted custom:N key and re-index
    const secCfg = (cardTypeKey.section_config || {}) as Record<string, unknown> & { __order?: string[] };
    const customSections = cardTypeKey.fields_schema.filter((s) => s.section !== "__description");
    const deletedCustomIdx = customSections.findIndex(
      (s) => cardTypeKey.fields_schema.indexOf(s) === sectionIdx,
    );
    let newOrder = secCfg.__order as string[] | undefined;
    if (newOrder && Array.isArray(newOrder)) {
      // Remove the deleted key and re-index higher custom indices
      newOrder = newOrder
        .filter((k) => k !== `custom:${deletedCustomIdx}`)
        .map((k) => {
          if (k.startsWith("custom:")) {
            const idx = parseInt(k.split(":")[1], 10);
            if (idx > deletedCustomIdx) return `custom:${idx - 1}`;
          }
          return k;
        });
    }
    setDeleteError(null);
    const saved = await runTypePatch(
      { fields_schema: schema, section_config: { ...secCfg, __order: newOrder } },
      setDeleteError,
      "metamodel.typeDrawer.failedToDeleteSection",
    );
    if (saved) setDeleteSectionConfirm(null);
  };

  /* --- Hide / Unhide --- */
  const handleToggleHidden = async () => {
    await runTypePatch(
      { is_hidden: !cardTypeKey.is_hidden },
      setError,
      "metamodel.typeDrawer.failedToUpdateVisibility",
    );
  };

  /* --- Render --- */
  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="lg"
      PaperProps={{ sx: { height: "90vh", maxHeight: "90vh" } }}
    >
      {/* ---------- Header ---------- */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          px: 3, py: 1.5,
          borderBottom: 1, borderColor: "divider",
          flexShrink: 0,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
          <Box
            sx={{
              width: 40,
              height: 40,
              borderRadius: "50%",
              bgcolor: color,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <MaterialSymbol icon={icon} size={22} color={theme.palette.common.white} />
          </Box>
          <Box>
            <Typography variant="h6" fontWeight={700} lineHeight={1.2}>
              {label || cardTypeKey.label}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {cardTypeKey.key}
            </Typography>
          </Box>
        </Box>
        <Box sx={{ display: "flex", gap: 1, alignItems: "center" }}>
          <Tooltip title={t("metamodel.translationDialog.manage")}>
            <IconButton size="small" onClick={() => setTranslationDialogOpen(true)} color="primary">
              <MaterialSymbol icon="translate" size={20} />
            </IconButton>
          </Tooltip>
          <Tooltip title={cardTypeKey.is_hidden ? t("metamodel.typeDrawer.unhideType") : t("metamodel.typeDrawer.hideType")}>
            <span>
              <IconButton
                size="small"
                aria-label={
                  cardTypeKey.is_hidden
                    ? t("metamodel.typeDrawer.unhideType")
                    : t("metamodel.typeDrawer.hideType")
                }
                onClick={handleToggleHidden}
                disabled={mutating}
              >
                <MaterialSymbol
                  icon={cardTypeKey.is_hidden ? "visibility_off" : "visibility"}
                  size={20}
                  color={cardTypeKey.is_hidden ? RAG_COLORS.amber : STATUS_COLORS.neutral}
                />
              </IconButton>
            </span>
          </Tooltip>
          {/* A built-in type is only ever hidden (the seed restores it); the
              delete button stays visible but locked so the admin sees why. */}
          <Tooltip
            title={
              cardTypeKey.built_in
                ? t("metamodel.typeDrawer.deleteTypeBuiltIn")
                : t("metamodel.typeDrawer.deleteType")
            }
          >
            <span>
              <IconButton
                size="small"
                aria-label={t("metamodel.typeDrawer.deleteType")}
                disabled={cardTypeKey.built_in}
                onClick={() => setDeleteDialogOpen(true)}
              >
                <MaterialSymbol
                  icon="delete"
                  size={20}
                  color={cardTypeKey.built_in ? theme.palette.action.disabled : STATUS_COLORS.error}
                />
              </IconButton>
            </span>
          </Tooltip>
          <Button
            variant="contained"
            size="small"
            onClick={handleSaveHeader}
            disabled={saving || mutating || approvalMinInvalid}
          >
            {saving ? t("metamodel.typeDrawer.saving") : t("common:actions.save")}
          </Button>
          <IconButton onClick={onClose}>
            <MaterialSymbol icon="close" size={22} />
          </IconButton>
        </Box>
      </Box>

      {/* A reserved strip, so the bar appearing does not shift the layout. */}
      <Box sx={{ height: 4, flexShrink: 0 }}>
        {mutating && <LinearProgress aria-label={t("metamodel.typeDrawer.saving")} />}
      </Box>

      {error && (
        <Alert severity="error" sx={{ mx: 3, mt: 1.5 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <Box sx={{ borderBottom: 1, borderColor: "divider", px: { xs: 2, sm: 4 } }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v as TabKey)} variant="scrollable" scrollButtons="auto">
          <Tab value="main" label={t("metamodel.typeDrawer.tabMain")} />
          <Tab value="relations" label={t("metamodel.typeDrawer.relations")} />
          <Tab value="stakeholders" label={t("metamodel.stakeholderPanel.title")} />
          <Tab value="permissions" label={t("metamodel.permissionsPanel.title")} />
          <Tab value="dataQuality" label={t("metamodel.dataQuality.title")} />
        </Tabs>
      </Box>

      {/* ---------- Single scrollable body ---------- */}
      <Box sx={{ flex: 1, overflow: "auto", px: { xs: 2, sm: 4 }, py: 3 }}>
        {tab === "main" && (
        <>
        {/* -- Type Properties -- */}
        <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 2 }}>
          {t("metamodel.typeDrawer.typeProperties")}
        </Typography>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2.5, mb: 1.5 }}>
          <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
            <IconPicker value={icon} onChange={setIcon} color={color} />
            <TextField
              size="small"
              label={`${t("metamodel.typeDrawer.label")} (${LOCALE_LABELS[locale as keyof typeof LOCALE_LABELS] || locale})`}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              fullWidth
            />
          </Box>
          <CategoryCombobox
            size="small"
            label={t("metamodel.typeDrawer.category")}
            value={category || null}
            onChange={(key) => setCategory(key ?? "")}
            helperText={t("metamodel.categories.helper")}
          />
        </Box>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2.5, mb: 2.5 }}>
          <TextField
            size="small"
            label={`${t("metamodel.typeDrawer.description")} (${LOCALE_LABELS[locale as keyof typeof LOCALE_LABELS] || locale})`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            multiline
            rows={2}
          />
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <ColorPicker
                value={color}
                onChange={setColor}
                label={t("metamodel.typeDrawer.color")}
                warnLowContrast
                renderPreview={(draft) => (
                  <TypeColorPreview
                    color={draft}
                    icon={icon}
                    typeLabel={label || cardTypeKey?.key || ""}
                    subtypeLabel={
                      cardTypeKey?.subtypes?.length
                        ? stLabel(cardTypeKey.subtypes[0])
                        : undefined
                    }
                  />
                )}
              />
              {cardTypeKey?.default_color &&
                color.toLowerCase() !== cardTypeKey.default_color.toLowerCase() && (
                  <Tooltip title={t("metamodel.typeDrawer.resetColor")}>
                    <IconButton
                      size="small"
                      aria-label={t("metamodel.typeDrawer.resetColor")}
                      onClick={() => setColor(cardTypeKey.default_color as string)}
                    >
                      <MaterialSymbol icon="restart_alt" size={18} />
                    </IconButton>
                  </Tooltip>
                )}
            </Box>
            <ArchimateElementPicker
              value={archimateElement}
              onChange={setArchimateElement}
              label={t("metamodel.archimate.element")}
              helperText={t("metamodel.archimate.elementHelp")}
            />
            <FormControlLabel
              control={<Switch checked={hasHierarchy} onChange={(e) => setHasHierarchy(e.target.checked)} />}
              label={t("metamodel.typeDrawer.supportsHierarchy")}
            />
            <FormControlLabel
              control={<Switch checked={hasSuccessors} onChange={(e) => setHasSuccessors(e.target.checked)} />}
              label={t("metamodel.typeDrawer.supportsSuccessors")}
            />
            <FormControlLabel
              control={
                <Switch
                  checked={allowCardLogo}
                  onChange={(e) => setAllowCardLogo(e.target.checked)}
                />
              }
              label={t("metamodel.typeDrawer.allowCardLogo")}
            />
            <Typography variant="caption" color="text.secondary" sx={{ mt: -1, ml: 6 }}>
              {t("metamodel.typeDrawer.allowCardLogoHelp")}
            </Typography>
            {/* -- Human-readable card ID (#811) -- */}
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
              <FormControlLabel
                control={
                  <Switch
                    checked={idEnabled}
                    onChange={(e) => {
                      const on = e.target.checked;
                      setIdEnabled(on);
                      if (on && !idPrefix) setIdPrefix(defaultPrefixForType(cardTypeKey.key));
                      if (!on) setEditingPrefix(false);
                    }}
                  />
                }
                label={t("metamodel.typeDrawer.cardId.label")}
              />
              {idEnabled && (
                <Typography variant="caption" color="text.secondary" sx={{ mt: -0.5, mb: 0.5 }}>
                  {idLocked
                    ? t("metamodel.typeDrawer.cardId.locked")
                    : t("metamodel.typeDrawer.cardId.help")}
                </Typography>
              )}
              {idEnabled && !idLocked && (
                <Alert severity="warning" variant="outlined" sx={{ py: 0, mb: 0.5 }}>
                  {t("metamodel.typeDrawer.cardId.oneTimeSetup")}
                </Alert>
              )}
              {idEnabled && (
                <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "center" }}>
                  {/* Prefix — shown as text, editable via the pencil (locked once IDs exist) */}
                  <Box>
                    <Typography variant="caption" color="text.secondary" display="block">
                      {t("metamodel.typeDrawer.cardId.prefix")}
                    </Typography>
                    {editingPrefix && !idLocked ? (
                      <TextField
                        size="small"
                        autoFocus
                        value={idPrefix}
                        onChange={(e) => setIdPrefix(e.target.value)}
                        onBlur={() => setEditingPrefix(false)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === "Escape") setEditingPrefix(false);
                        }}
                        sx={{ width: 120, "& input": { fontFamily: "monospace" } }}
                      />
                    ) : (
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.25 }}>
                        <Typography sx={{ fontFamily: "monospace", fontWeight: 700 }}>
                          {idPrefix || "—"}
                        </Typography>
                        {!idLocked && (
                          <Tooltip title={t("common:actions.edit")}>
                            <IconButton size="small" onClick={() => setEditingPrefix(true)}>
                              <MaterialSymbol icon="edit" size={15} />
                            </IconButton>
                          </Tooltip>
                        )}
                      </Box>
                    )}
                  </Box>
                  <TextField
                    size="small"
                    type="number"
                    label={t("metamodel.typeDrawer.cardId.start")}
                    value={idStart}
                    disabled={idLocked}
                    onChange={(e) => setIdStart(Number(e.target.value))}
                    sx={{ width: 90 }}
                  />
                  <TextField
                    size="small"
                    type="number"
                    label={t("metamodel.typeDrawer.cardId.padding")}
                    value={idPadding}
                    disabled={idLocked}
                    onChange={(e) => setIdPadding(Number(e.target.value))}
                    sx={{ width: 90 }}
                  />
                  <Box sx={{ ml: { sm: "auto" }, textAlign: { sm: "right" } }}>
                    <Typography variant="caption" color="text.secondary" display="block">
                      {t("metamodel.typeDrawer.cardId.example")}
                    </Typography>
                    <Typography
                      sx={{ fontFamily: "monospace", fontWeight: 700, color, lineHeight: 1.3 }}
                    >
                      {formatIdExample(idPrefix, idStart, idPadding)}
                    </Typography>
                  </Box>
                </Box>
              )}
              {/* Generate — explicit backfill of existing cards, separate from Save */}
              {idEnabled && (
                <Box sx={{ mt: 0.5 }}>
                  {generating && <LinearProgress sx={{ mb: 0.75, maxWidth: 260 }} />}
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                    <Button
                      size="small"
                      variant="outlined"
                      disabled={generating || idConfigDirty || idMissing === 0}
                      onClick={() => setGenerateConfirm(true)}
                      startIcon={
                        generating ? (
                          <CircularProgress size={14} />
                        ) : (
                          <MaterialSymbol icon="autorenew" size={16} />
                        )
                      }
                    >
                      {idMissing > 0
                        ? t("metamodel.typeDrawer.cardId.generateN", { count: idMissing })
                        : t("metamodel.typeDrawer.cardId.generateNone")}
                    </Button>
                    {idConfigDirty && (
                      <Typography variant="caption" color="text.secondary">
                        {t("metamodel.typeDrawer.cardId.saveFirst")}
                      </Typography>
                    )}
                  </Box>
                </Box>
              )}
            </Box>
            {/* -- Approval requirements (#1494) -- */}
            <Box
              data-testid="type-approval-requirements"
              // Stryker disable next-line ObjectLiteral,StringLiteral: presentation only
              sx={{ display: "flex", flexDirection: "column", gap: 1 }}
            >
              <Typography variant="subtitle2" fontWeight={700}>
                {t("metamodel.typeDrawer.approval.title")}
              </Typography>
              <Typography
                variant="caption"
                color="text.secondary"
                // Stryker disable next-line ObjectLiteral,UnaryOperator: presentation only
                sx={{ mt: -0.5 }}
              >
                {t("metamodel.typeDrawer.approval.help")}
              </Typography>
              <FormControlLabel
                control={
                  <Switch
                    checked={approvalRequiresFields}
                    onChange={(e) => setApprovalRequiresFields(e.target.checked)}
                  />
                }
                label={t("metamodel.typeDrawer.approval.requiresFields")}
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={approvalMinOn}
                    onChange={(e) => {
                      const on = e.target.checked;
                      setApprovalMinOn(on);
                      if (on && parseApprovalMin(approvalMinText) === null) {
                        setApprovalMinText(String(DEFAULT_APPROVAL_MIN));
                      }
                    }}
                  />
                }
                label={t("metamodel.typeDrawer.approval.minQuality")}
              />
              {approvalMinOn && (
                <TextField
                  size="small"
                  type="number"
                  label={t("metamodel.typeDrawer.approval.minQualityValue")}
                  value={approvalMinText}
                  onChange={(e) => setApprovalMinText(e.target.value)}
                  error={approvalMinInvalid}
                  helperText={
                    approvalMinInvalid
                      ? t("metamodel.typeDrawer.approval.minQualityInvalid")
                      : t("metamodel.typeDrawer.approval.minQualityHelp")
                  }
                  slotProps={{
                    input: { endAdornment: <InputAdornment position="end">%</InputAdornment> },
                    htmlInput: { min: 1, max: 100, step: 1 },
                  }}
                  // Stryker disable next-line ObjectLiteral: presentation only
                  sx={{ width: 320, ml: 6 }}
                />
              )}
            </Box>
          </Box>
        </Box>

        {/* -- Subtypes -- */}
        <Box sx={{ mb: 3 }}>
            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1.5 }}>
              {t("metamodel.typeDrawer.subtypes")}
            </Typography>
            {(cardTypeKey.subtypes || []).length > 0 ? (
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mb: 1.5 }}>
                {(cardTypeKey.subtypes || []).map((s) => {
                  const hiddenCount = (s.hidden_fields ?? []).length;
                  if (renamingSubKey === s.key) {
                    const empty = !renameDraft.trim();
                    return (
                      <TextField
                        key={s.key}
                        size="small"
                        autoFocus
                        label={t("metamodel.typeDrawer.label")}
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => void commitRenameSubtype(true)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void commitRenameSubtype(false);
                          } else if (e.key === "Escape") {
                            // Keep Escape from also closing the drawer.
                            e.stopPropagation();
                            cancelRenameSubtype();
                          }
                        }}
                        error={empty}
                        helperText={
                          empty
                            ? t("metamodel.typeDrawer.subtypeLabelRequired")
                            : t("metamodel.typeDrawer.subtypeKeyKept", { key: s.key })
                        }
                        sx={{ minWidth: 220 }}
                      />
                    );
                  }
                  return (
                    <Box key={s.key} sx={{ display: "inline-flex", alignItems: "center" }}>
                      <Chip
                        label={
                          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                            <span>{`${s.label} (${s.key})`}</span>
                            {hiddenCount > 0 && (
                              <Chip
                                size="small"
                                label={t("metamodel.typeDrawer.hiddenFieldCount", { count: hiddenCount })}
                                color="warning"
                                sx={{ height: 18, fontSize: "0.65rem", ml: 0.5 }}
                              />
                            )}
                          </Box>
                        }
                        onClick={() => openSubtypeTemplate(s.key)}
                        // An active extension provides it: a save would put it
                        // back, so no delete is offered (the lock says why).
                        onDelete={s.ext_protected ? undefined : () => handleRemoveSubtype(s.key)}
                        disabled={mutating}
                        variant={editingSubtypeKey === s.key ? "filled" : "outlined"}
                        color={editingSubtypeKey === s.key ? "primary" : "default"}
                        size="small"
                        icon={<MaterialSymbol icon="tune" size={16} />}
                      />
                      {s.ext_protected && (
                        <Tooltip title={t("metamodel.typeDrawer.subtypeExtensionOwned")}>
                          <Box
                            component="span"
                            role="img"
                            aria-label={t("metamodel.typeDrawer.subtypeExtensionOwned")}
                            sx={{ display: "inline-flex", ml: 0.25, color: "text.secondary" }}
                          >
                            <MaterialSymbol icon="lock" size={15} />
                          </Box>
                        </Tooltip>
                      )}
                      <Tooltip title={t("metamodel.typeDrawer.renameSubtype")}>
                        <span>
                          <IconButton
                            size="small"
                            aria-label={t("metamodel.typeDrawer.renameSubtypeNamed", { name: s.label })}
                            onClick={() => startRenameSubtype(s.key, s.label)}
                            disabled={mutating}
                          >
                            <MaterialSymbol icon="edit" size={15} />
                          </IconButton>
                        </span>
                      </Tooltip>
                    </Box>
                  );
                })}
              </Box>
            ) : (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                {t("metamodel.typeDrawer.noSubtypes")}
              </Typography>
            )}
            {addSubOpen ? (
              <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
                  <KeyInput
                    size="small"
                    label={t("metamodel.typeDrawer.key")}
                    value={newSubKey}
                    onChange={setNewSubKey}
                    sx={{ flex: 1 }}
                    required={!!newSubLabel.trim()}
                  />
                  <TextField
                    size="small"
                    label={t("metamodel.typeDrawer.label")}
                    value={newSubLabel}
                    onChange={(e) => setNewSubLabel(e.target.value)}
                    sx={{ flex: 1 }}
                    error={!newSubLabel.trim()}
                  />
                  <Button size="small" variant="contained" onClick={handleAddSubtype} disabled={mutating || !newSubKey || !newSubLabel || !isValidKey(newSubKey)} sx={{ mt: "8px" }}>
                    {mutating ? t("metamodel.typeDrawer.saving") : t("common:actions.add")}
                  </Button>
                  <IconButton size="small" onClick={() => { setAddSubOpen(false); setNewSubKey(""); setNewSubLabel(""); setNewSubArchimate(null); }} sx={{ mt: "8px" }}>
                    <MaterialSymbol icon="close" size={18} />
                  </IconButton>
                </Box>
                {/* Its own line: key, label and the actions already fill the drawer's width. */}
                <ArchimateElementPicker
                  value={newSubArchimate}
                  onChange={setNewSubArchimate}
                  label={t("metamodel.archimate.element")}
                  placeholder={t("metamodel.archimate.sameAsType")}
                  disabled={mutating}
                />
              </Box>
            ) : (
              <Button size="small" startIcon={<MaterialSymbol icon="add" size={16} />} onClick={() => setAddSubOpen(true)}>
                {t("metamodel.typeDrawer.addSubtype")}
              </Button>
            )}
        </Box>

        {/* -- Card Layout -- */}
        {cardTypeKey && (
          <CardLayoutEditor
            cardType={cardTypeKey}
            onRefresh={onRefresh}
            openAddField={openAddField}
            openEditField={openEditField}
            promptDeleteField={promptDeleteField}
            promptDeleteSection={promptDeleteSection}
            calculatedFieldKeys={calculatedFieldKeys}
          />
        )}
        </>
        )}

        {/* -- Relations tab -- */}
        {tab === "relations" && (
          <Box>
            {/* The same content the general Relation Types tab renders,
                scoped to this card type — so the link-type vocabulary, the
                bulk translations and the full relation editor are all reachable
                from here too (#1100). */}
            <RelationsTabContent
              types={types}
              relationTypes={relationTypes}
              onRefresh={onRefresh}
              scopeTypeKey={cardTypeKey.key}
            />
          </Box>
        )}

        {/* -- Stakeholder Roles tab -- */}
        {tab === "stakeholders" && (
        <StakeholderRolePanel
          ref={panelRef}
          typeKey={cardTypeKey.key}
          onError={(msg) => setError(msg)}
        />
        )}

        {/* -- Permissions tab (per-card-type RBAC, discussion #1068) -- */}
        {tab === "permissions" && (
          <CardTypePermissionsPanel
            typeKey={cardTypeKey.key}
            onError={(msg) => setError(msg)}
            onSaved={onRefresh}
          />
        )}

        {/* -- Data Quality tab -- */}
        {tab === "dataQuality" && (
          <DataQualityPanel cardType={cardTypeKey} onRefresh={onRefresh} />
        )}
      </Box>

      {/* --- Field deletion confirmation dialog --- */}
      <Dialog open={generateConfirm} onClose={() => setGenerateConfirm(false)} maxWidth="xs" fullWidth disableRestoreFocus>
        <DialogTitle>{t("metamodel.typeDrawer.cardId.generateConfirmTitle")}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 1.5 }}>
            {t("metamodel.typeDrawer.cardId.generateConfirmBody", { count: idMissing })}
          </Typography>
          <Typography variant="body2" sx={{ fontFamily: "monospace", fontWeight: 700, color }}>
            {t("metamodel.typeDrawer.cardId.example")}: {formatIdExample(idPrefix, idStart, idPadding)}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setGenerateConfirm(false)}>{t("common:actions.cancel")}</Button>
          <Button variant="contained" onClick={handleGenerate}>
            {t("metamodel.typeDrawer.cardId.generateConfirmAction")}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={!!deleteFieldConfirm}
        onClose={() => {
          if (!mutating) setDeleteFieldConfirm(null);
        }}
        maxWidth="xs"
        fullWidth
        disableRestoreFocus
      >
        <DialogTitle>{t("metamodel.typeDrawer.deleteField")}</DialogTitle>
        <DialogContent>
          {deleteError && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setDeleteError(null)}>
              {deleteError}
            </Alert>
          )}
          {deleteFieldConfirm && (
            <>
              <Typography variant="body2" sx={{ mb: 2 }} dangerouslySetInnerHTML={{ __html: t("metamodel.typeDrawer.deleteFieldConfirm", { label: deleteFieldConfirm.fieldLabel, key: deleteFieldConfirm.fieldKey, interpolation: { escapeValue: true } }) }} />
              {deleteFieldConfirm.cardCount === null ? (
                <Alert severity="info" icon={<CircularProgress size={18} />}>
                  {t("metamodel.typeDrawer.checkingFieldUsage")}
                </Alert>
              ) : deleteFieldConfirm.cardCount > 0 ? (
                <Alert severity="warning">
                  <span dangerouslySetInnerHTML={{ __html: t("metamodel.typeDrawer.fieldUsedByCards", { count: deleteFieldConfirm.cardCount, interpolation: { escapeValue: true } }) }} />
                </Alert>
              ) : (
                <Alert severity="info">{t("metamodel.typeDrawer.fieldSafeToDelete")}</Alert>
              )}
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteFieldConfirm(null)} disabled={mutating}>
            {t("common:actions.cancel")}
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={mutating || deleteFieldConfirm?.cardCount === null}
            onClick={confirmDeleteField}
          >
            {mutating ? t("metamodel.typeDrawer.saving") : t("metamodel.typeDrawer.deleteField")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* --- Section deletion confirmation dialog --- */}
      <Dialog
        open={!!deleteSectionConfirm}
        onClose={() => {
          if (!mutating) setDeleteSectionConfirm(null);
        }}
        maxWidth="xs"
        fullWidth
        disableRestoreFocus
      >
        <DialogTitle>{t("metamodel.typeDrawer.deleteSection")}</DialogTitle>
        <DialogContent>
          {deleteError && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setDeleteError(null)}>
              {deleteError}
            </Alert>
          )}
          {deleteSectionConfirm && (
            <>
              <Typography variant="body2" sx={{ mb: 2 }} dangerouslySetInnerHTML={{ __html: deleteSectionConfirm.fieldCount > 0
                  ? t("metamodel.typeDrawer.deleteSectionWithFields", { name: deleteSectionConfirm.sectionName, count: deleteSectionConfirm.fieldCount, interpolation: { escapeValue: true } })
                  : t("metamodel.typeDrawer.deleteSectionConfirm", { name: deleteSectionConfirm.sectionName, interpolation: { escapeValue: true } })
              }} />
              {deleteSectionConfirm.cardCount === null ? (
                <Alert severity="info" icon={<CircularProgress size={18} />}>
                  {t("metamodel.typeDrawer.checkingSectionUsage")}
                </Alert>
              ) : deleteSectionConfirm.fieldCount === 0 ? (
                <Alert severity="info">{t("metamodel.typeDrawer.sectionNoFields")}</Alert>
              ) : deleteSectionConfirm.cardCount > 0 ? (
                <Alert severity="warning">
                  <span dangerouslySetInnerHTML={{ __html: t("metamodel.typeDrawer.sectionUsedByCards", { count: deleteSectionConfirm.cardCount, interpolation: { escapeValue: true } }) }} />
                </Alert>
              ) : (
                <Alert severity="info">{t("metamodel.typeDrawer.sectionSafeToDelete")}</Alert>
              )}
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteSectionConfirm(null)} disabled={mutating}>
            {t("common:actions.cancel")}
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={mutating || deleteSectionConfirm?.cardCount === null}
            onClick={confirmDeleteSection}
          >
            {mutating ? t("metamodel.typeDrawer.saving") : t("metamodel.typeDrawer.deleteSection")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* --- Field editor dialog --- */}
      <FieldEditorDialog
        open={fieldDialogOpen}
        field={editingField}
        typeKey={cardTypeKey.key}
        fieldKey={editingField.key}
        isCalculated={calculatedFieldKeys.includes(editingField.key)}
        saving={mutating}
        error={fieldError}
        onClose={() => {
          if (!mutating) setFieldDialogOpen(false);
        }}
        onSave={handleSaveField}
      />

      {/* --- Translation dialog --- */}
      <TranslationDialog
        open={translationDialogOpen}
        cardType={cardTypeKey}
        onClose={() => setTranslationDialogOpen(false)}
        onSave={() => {
          onRefresh();
          setSnack(t("metamodel.translationDialog.saved"));
        }}
      />

      {/* --- Permanent deletion (custom types only) --- */}
      <DeleteTypeDialog
        open={deleteDialogOpen}
        cardType={cardTypeKey}
        relationTypes={relationTypes}
        onClose={() => setDeleteDialogOpen(false)}
        onDeleted={() => {
          setDeleteDialogOpen(false);
          onDeleted();
        }}
      />

      {/* --- Subtype template editor dialog --- */}
      <Dialog
        open={!!editingSubtypeKey}
        onClose={() => {
          if (!mutating) setEditingSubtypeKey(null);
        }}
        maxWidth="sm"
        fullWidth
        disableRestoreFocus
      >
        <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <MaterialSymbol icon="tune" size={22} />
          {t("metamodel.typeDrawer.subtypeTemplate", { name: editingSubtype?.label ?? "" })}
        </DialogTitle>
        <DialogContent dividers>
          {subtypeError && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setSubtypeError(null)}>
              {subtypeError}
            </Alert>
          )}
          <Box sx={{ mb: 3 }}>
            <ArchimateElementPicker
              value={draftArchimateElement}
              onChange={setDraftArchimateElement}
              label={t("metamodel.archimate.element")}
              placeholder={t("metamodel.archimate.sameAsType")}
              helperText={t("metamodel.archimate.subtypeElementHelp")}
              disabled={mutating}
            />
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {t("metamodel.typeDrawer.subtypeTemplateHelp")}
          </Typography>
          {allFields.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              {t("metamodel.typeDrawer.noFieldsDefined")}
            </Typography>
          ) : (
            Object.entries(fieldSections).map(([sectionName, fields]) => (
              <Box key={sectionName} sx={{ mb: 2 }}>
                <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 0.5, color: "text.secondary" }}>
                  {sectionName}
                </Typography>
                {fields.map((f) => (
                  <FormControlLabel
                    key={f.key}
                    sx={{ display: "flex", ml: 0 }}
                    control={
                      <Switch
                        size="small"
                        checked={!draftHiddenFields.has(f.key)}
                        onChange={() => handleToggleFieldVisibility(f.key)}
                      />
                    }
                    label={
                      <Typography variant="body2">
                        {f.label}
                        <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 0.5 }}>
                          ({f.key})
                        </Typography>
                      </Typography>
                    }
                  />
                ))}
              </Box>
            ))
          )}

          {/* Mandatory relations this subtype does not need (#1296). */}
          <Box sx={{ mt: 3 }} data-testid="subtype-optional-relations">
            <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 0.5 }}>
              {t("metamodel.typeDrawer.optionalRelations")}
            </Typography>
            {mandatoryRelationSides.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                {t("metamodel.typeDrawer.noMandatoryRelations")}
              </Typography>
            ) : (
              <>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  {t("metamodel.typeDrawer.optionalRelationsHelp")}
                </Typography>
                {mandatoryRelationSides.map((side) => (
                  <FormControlLabel
                    key={side.key}
                    sx={{ display: "flex", ml: 0 }}
                    control={
                      <Checkbox
                        size="small"
                        checked={draftOptionalRelations.has(side.key)}
                        onChange={() => handleToggleOptionalRelation(side.key)}
                      />
                    }
                    label={
                      <Typography variant="body2">
                        {side.verb}
                        <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 0.5 }}>
                          {side.otherLabel}
                        </Typography>
                      </Typography>
                    }
                  />
                ))}
              </>
            )}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditingSubtypeKey(null)} disabled={mutating}>
            {t("common:actions.cancel")}
          </Button>
          <Button variant="contained" onClick={handleSaveSubtypeTemplate} disabled={mutating}>
            {mutating ? t("metamodel.typeDrawer.saving") : t("common:actions.save")}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={!!snack}
        autoHideDuration={4000}
        onClose={() => setSnack("")}
        message={snack}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
    </Dialog>
  );
}
