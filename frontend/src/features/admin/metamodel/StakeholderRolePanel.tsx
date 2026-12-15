import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import LinkifiedText from "@/components/LinkifiedText";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Checkbox from "@mui/material/Checkbox";
import CircularProgress from "@mui/material/CircularProgress";
import Collapse from "@mui/material/Collapse";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Alert from "@mui/material/Alert";
import MaterialSymbol from "@/components/MaterialSymbol";
import ColorPicker from "@/components/ColorPicker";
import KeyInput, { coerceKey, isValidKey } from "@/components/KeyInput";
import { api } from "@/api/client";
import { LOCALE_LABELS } from "@/i18n";
import { useEnabledLocales } from "@/hooks/useEnabledLocales";
import type { StakeholderRoleDefinitionFull, MetamodelTranslations } from "@/types";
import { brand } from "@/theme/tokens";
import { SELF_ASSIGNABLE_ROLE_KEY } from "@/lib/stakeholderRoles";

/** What blocks deleting or re-keying a role, from `.../stakeholder-roles/{key}/usage`. */
interface RoleUsage {
  role_key: string;
  stakeholder_count: number;
  card_count: number;
  survey_count: number;
  is_last_active: boolean;
  can_delete: boolean;
  /** A rename is refused only while somebody holds the role — surveys follow it. */
  can_rekey: boolean;
}

/** Backend grammar for a role key: `^[a-zA-Z][a-zA-Z0-9]{2,49}$`. */
const ROLE_KEY_MIN = 3;
const ROLE_KEY_MAX = 50;

/**
 * KeyInput's shared `isValidKey` covers the character set but permits any
 * length; the role endpoint additionally requires 3-50 characters. Checking
 * both here is what stops a server-side 422 reaching the user.
 */
function isValidRoleKey(key: string): boolean {
  return isValidKey(key) && key.length >= ROLE_KEY_MIN && key.length <= ROLE_KEY_MAX;
}

/**
 * Derive a key from a display label, e.g. "Business Architect" → "businessArchitect".
 *
 * Mirrors the auto-key behaviour the relation-type editor already has. Admins
 * should never have to hand-author a key that matches the metamodel grammar —
 * doing so is what produced the typo'd, unfixable role in #907.
 */
function deriveKey(label: string): string {
  const words = label.trim().split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (words.length === 0) return "";
  const [first, ...rest] = words;
  return coerceKey(
    first.toLowerCase() + rest.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(""),
  );
}

/** Clean a MetamodelTranslations object, removing empty maps. */
function cleanTranslations(
  trans: MetamodelTranslations | undefined,
): MetamodelTranslations | undefined {
  if (!trans) return undefined;
  const cleaned: MetamodelTranslations = {};
  for (const [key, map] of Object.entries(trans)) {
    if (!map) continue;
    const cm: Record<string, string> = {};
    for (const [k, v] of Object.entries(map)) {
      if (v && v.trim()) cm[k] = v.trim();
    }
    if (Object.keys(cm).length > 0) cleaned[key] = cm;
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

/* ------------------------------------------------------------------ */
/*  Stakeholder Role Panel                                            */
/* ------------------------------------------------------------------ */

export interface StakeholderRolePanelProps {
  typeKey: string;
  onError: (msg: string) => void;
  /**
   * Called after a role change that moves the type's
   * `required_stakeholder_roles` (#1527), which the rest of the app reads
   * from the cached metamodel: a required role created, a role's Required
   * switched, a required role re-keyed, archived, restored or deleted. The
   * type drawer passes its `onRefresh`.
   */
  onRolesChanged?: () => void;
}

/**
 * What the type drawer reaches through a ref: its header Save commits a role
 * form left open on the Stakeholder roles tab before saving the type itself,
 * so a description typed there is not lost to the wrong Save button.
 */
export interface StakeholderRolePanelHandle {
  /** An inline edit is open, or the create form is open with something typed. */
  hasPendingForm(): boolean;
  /**
   * Save the pending form(s) through the form's own Save path. Resolves `true`
   * when there was nothing to save or the save succeeded, `false` when the form
   * is invalid or the request failed (the form stays open with its error).
   */
  savePendingForm(): Promise<boolean>;
}

const StakeholderRolePanel = forwardRef<StakeholderRolePanelHandle, StakeholderRolePanelProps>(
  function StakeholderRolePanel({ typeKey, onError, onRolesChanged }, ref) {
  const { t } = useTranslation(["admin", "common"]);
  const { enabledLocales } = useEnabledLocales();
  const [roles, setRoles] = useState<StakeholderRoleDefinitionFull[]>([]);
  const [permissionsSchema, setPermissionsSchema] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  // The loads report through the onError the parent passed LAST, and never
  // depend on its identity: TypeDetailDrawer passes an inline arrow, a new
  // function on each of its renders, and a load keyed on it re-ran (spinner
  // in place of the form, both lists fetched again) on every parent render —
  // the drawer showing a failed save's error included.
  const onErrorRef = useRef(onError);
  useLayoutEffect(() => {
    onErrorRef.current = onError;
  });
  const [showArchived, setShowArchived] = useState(false);
  const [expandedRole, setExpandedRole] = useState<string | null>(null);

  /* --- Create role form --- */
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    key: "",
    label: "",
    description: "",
    color: brand.primary as string,
    countsForQuality: true,
    required: false,
    permissions: {} as Record<string, boolean>,
    translations: {} as MetamodelTranslations,
  });
  const [createSaving, setCreateSaving] = useState(false);
  /** False until the admin edits the key by hand, after which auto-derive stops. */
  const [createKeyTouched, setCreateKeyTouched] = useState(false);

  /* --- Edit role form --- */
  const [editRoleKey, setEditRoleKey] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    key: "",
    label: "",
    description: "",
    color: brand.primary as string,
    countsForQuality: true,
    required: false,
    permissions: {} as Record<string, boolean>,
    translations: {} as MetamodelTranslations,
  });
  const [editSaving, setEditSaving] = useState(false);
  // Mirrors the drawer-level alert next to the Save button. The drawer's
  // alert renders above the tab bar, so a failure while editing a role far
  // down the list scrolls out of sight and the save just looks inert.
  const [editError, setEditError] = useState<string | null>(null);
  /** Usage of the role being edited — `null` while still loading. */
  const [editUsage, setEditUsage] = useState<RoleUsage | null>(null);

  /* --- Destructive-action confirmation --- */
  const [confirm, setConfirm] = useState<{
    action: "delete" | "archive";
    role: StakeholderRoleDefinitionFull;
    usage: RoleUsage | null;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  /* --- Fetch roles + permissions schema --- */
  const fetchRoles = useCallback(async () => {
    try {
      // Archived roles are excluded server-side by default; fetch them too so
      // the "Show archived" toggle has something to reveal.
      const data = await api.get<StakeholderRoleDefinitionFull[]>(
        `/metamodel/types/${typeKey}/stakeholder-roles?include_archived=true`,
      );
      setRoles(data);
    } catch (e: unknown) {
      onErrorRef.current(e instanceof Error ? e.message : t("metamodel.stakeholderPanel.failedToFetchRoles"));
    }
  }, [typeKey]);

  const fetchUsage = useCallback(
    (roleKey: string) =>
      api
        .get<RoleUsage>(
          `/metamodel/types/${typeKey}/stakeholder-roles/${encodeURIComponent(roleKey)}/usage`,
        )
        .catch(() => null),
    [typeKey],
  );

  const fetchPermissionsSchema = useCallback(async () => {
    try {
      const data = await api.get<Record<string, string>>("/stakeholder-roles/permissions-schema");
      setPermissionsSchema(data);
    } catch (e: unknown) {
      onErrorRef.current(e instanceof Error ? e.message : t("metamodel.stakeholderPanel.failedToFetchSchema"));
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    Promise.all([fetchRoles(), fetchPermissionsSchema()]).finally(() => setLoading(false));
  }, [fetchRoles, fetchPermissionsSchema]);

  /* Reset state when typeKey changes */
  useEffect(() => {
    setExpandedRole(null);
    setCreateOpen(false);
    setEditRoleKey(null);
    setConfirm(null);
  }, [typeKey]);

  /* --- Filter by archived --- */
  const displayRoles = showArchived ? roles : roles.filter((r) => !r.is_archived);

  /* --- Reorder (#1439) ---
   * A role swaps places with its visible neighbour; the PUT takes every key of
   * the type, archived roles included, so hidden ones keep their place. */
  const [moving, setMoving] = useState(false);
  const moveRole = async (roleKey: string, delta: -1 | 1) => {
    const index = displayRoles.findIndex((r) => r.key === roleKey);
    const neighbour = displayRoles[index + delta];
    if (index < 0 || !neighbour) return;
    const keys = roles.map((r) => r.key);
    const a = keys.indexOf(roleKey);
    const b = keys.indexOf(neighbour.key);
    [keys[a], keys[b]] = [keys[b], keys[a]];
    setMoving(true);
    try {
      const list = await api.put<StakeholderRoleDefinitionFull[]>(
        `/metamodel/types/${typeKey}/stakeholder-roles/order`,
        { keys },
      );
      setRoles(list);
    } catch (e: unknown) {
      onError(e instanceof Error ? e.message : t("metamodel.stakeholderPanel.failedToReorder"));
    } finally {
      setMoving(false);
    }
  };

  /* --- Create role --- */
  const createFormValid = isValidRoleKey(createForm.key) && !!createForm.label;
  const createFormDirty =
    createOpen &&
    [createForm.key, createForm.label, createForm.description].some((v) => v.trim() !== "");

  // Callers gate on `createFormValid`: the Create button is disabled while it
  // is false, and `savePendingForm` reports an invalid form before calling.
  const handleCreate = async (): Promise<boolean> => {
    setCreateSaving(true);
    try {
      await api.post(`/metamodel/types/${typeKey}/stakeholder-roles`, {
        key: createForm.key,
        label: createForm.label,
        description: createForm.description || undefined,
        color: createForm.color,
        counts_for_quality: createForm.countsForQuality,
        required: createForm.required,
        permissions: createForm.permissions,
        translations: cleanTranslations(createForm.translations) || undefined,
      });
      await fetchRoles();
      if (createForm.required) onRolesChanged?.();
      setCreateForm({
        key: "",
        label: "",
        description: "",
        color: brand.primary,
        countsForQuality: true,
        required: false,
        permissions: {},
        translations: {},
      });
      setCreateKeyTouched(false);
      setCreateOpen(false);
      return true;
    } catch (e: unknown) {
      onError(e instanceof Error ? e.message : t("metamodel.stakeholderPanel.failedToCreate"));
      return false;
    } finally {
      setCreateSaving(false);
    }
  };

  /* --- Edit role --- */
  const startEdit = (role: StakeholderRoleDefinitionFull) => {
    setEditRoleKey(role.key);
    setEditError(null);
    setEditForm({
      key: role.key,
      label: role.label,
      description: role.description || "",
      color: role.color,
      countsForQuality: role.counts_for_quality,
      required: !!role.required,
      // Carry forward only the keys the permission editor can actually show.
      // A stored key the schema does not know about — the dead ones a pre-024
      // install still carries, say — is invisible here yet used to be resent
      // verbatim on every save, so the server rejected the whole PATCH and the
      // colour, label and translations went down with it. Guarded on a
      // non-empty schema so a failed schema fetch can never blank a role's
      // permissions.
      permissions:
        Object.keys(permissionsSchema).length > 0
          ? Object.fromEntries(
              Object.entries(role.permissions).filter(([k]) => k in permissionsSchema),
            )
          : { ...role.permissions },
      translations: role.translations ? { ...role.translations } : {},
    });
    setExpandedRole(role.key);
    // The key is only re-writable while the role is unused; find out which.
    setEditUsage(null);
    fetchUsage(role.key).then(setEditUsage);
  };

  const editFormValid =
    !!editForm.label &&
    // Only hold the key to the current grammar when it is actually being
    // changed. A role created before keys were camelCase (via the API, an
    // import, or an older release) keeps its key, and its label, colour and
    // permissions must stay editable.
    (editForm.key === editRoleKey || isValidRoleKey(editForm.key));

  // Callers gate on `editFormValid`: the edit Save button (rendered only while
  // a role is being edited) is disabled while it is false, and
  // `savePendingForm` reports an invalid form before calling.
  const handleSaveEdit = async (): Promise<boolean> => {
    setEditSaving(true);
    setEditError(null);
    const wasRequired = !!roles.find((r) => r.key === editRoleKey)?.required;
    try {
      const keyChanged = editForm.key !== editRoleKey;
      await api.patch(`/metamodel/types/${typeKey}/stakeholder-roles/${editRoleKey}`, {
        key: keyChanged ? editForm.key : undefined,
        label: editForm.label,
        // Sent as null when emptied: leaving it out kept the stored text, so a
        // description could be added but never cleared.
        description: editForm.description.trim() || null,
        color: editForm.color,
        counts_for_quality: editForm.countsForQuality,
        required: editForm.required,
        permissions: editForm.permissions,
        translations: cleanTranslations(editForm.translations) || null,
      });
      await fetchRoles();
      // The required set moves when Required flips, or a required role's key does.
      if (wasRequired !== editForm.required || (keyChanged && editForm.required)) {
        onRolesChanged?.();
      }
      setEditRoleKey(null);
      if (keyChanged) setExpandedRole(editForm.key);
      return true;
    } catch (e: unknown) {
      const message =
        e instanceof Error ? e.message : t("metamodel.stakeholderPanel.failedToUpdate");
      setEditError(message);
      onError(message);
      return false;
    } finally {
      setEditSaving(false);
    }
  };

  useImperativeHandle(ref, () => ({
    hasPendingForm: () => editRoleKey !== null || createFormDirty,
    savePendingForm: async () => {
      if (editRoleKey !== null) {
        if (!editFormValid) {
          // The form's own Save is disabled in this state; the header Save
          // still has to say why nothing was saved.
          const message = t("metamodel.stakeholderPanel.failedToUpdate");
          setEditError(message);
          onError(message);
          return false;
        }
        if (!(await handleSaveEdit())) return false;
      }
      if (createFormDirty) {
        if (!createFormValid) {
          onError(t("metamodel.stakeholderPanel.failedToCreate"));
          return false;
        }
        return handleCreate();
      }
      return true;
    },
  }));

  const cancelEdit = () => {
    setEditRoleKey(null);
    setEditError(null);
  };

  /* --- Archive / Delete / Restore --- */

  /**
   * Open the confirmation dialog and fetch the role's usage in the background.
   * `usage: null` is the loading sentinel that keeps the destructive button
   * disabled — same shape as the field/section delete dialogs.
   */
  const promptDestructive = (action: "delete" | "archive", role: StakeholderRoleDefinitionFull) => {
    setConfirm({ action, role, usage: null });
    fetchUsage(role.key).then((usage) =>
      setConfirm((prev) => (prev && prev.role.key === role.key ? { ...prev, usage } : prev)),
    );
  };

  const handleConfirm = async () => {
    if (!confirm) return;
    const { action, role } = confirm;
    setConfirmBusy(true);
    try {
      if (action === "delete") {
        await api.delete(`/metamodel/types/${typeKey}/stakeholder-roles/${role.key}`);
      } else {
        await api.post(`/metamodel/types/${typeKey}/stakeholder-roles/${role.key}/archive`);
      }
      await fetchRoles();
      // An archived role's requirement no longer applies; a deleted one is gone.
      if (role.required) onRolesChanged?.();
      setConfirm(null);
    } catch (e: unknown) {
      onError(
        e instanceof Error
          ? e.message
          : t(
              action === "delete"
                ? "metamodel.stakeholderPanel.failedToDelete"
                : "metamodel.stakeholderPanel.failedToArchive",
            ),
      );
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleRestore = async (role: StakeholderRoleDefinitionFull) => {
    const roleKey = role.key;
    try {
      await api.post(`/metamodel/types/${typeKey}/stakeholder-roles/${roleKey}/restore`);
      await fetchRoles();
      // A restored required role applies again.
      if (role.required) onRolesChanged?.();
    } catch (e: unknown) {
      onError(e instanceof Error ? e.message : t("metamodel.stakeholderPanel.failedToRestore"));
    }
  };

  /* --- Permission checkbox helper --- */
  const renderPermissionEditor = (
    roleKey: string,
    perms: Record<string, boolean>,
    onChange: (key: string, val: boolean) => void,
  ) => (
    <Box sx={{ mt: 1 }}>
      <Typography variant="caption" fontWeight={600} color="text.secondary" sx={{ mb: 0.5, display: "block" }}>
        {t("metamodel.stakeholderPanel.permissions")}
      </Typography>
      {Object.entries(permissionsSchema).map(([permKey, permDesc]) => (
        <Box
          key={permKey}
          sx={{
            display: "flex",
            alignItems: "center",
            py: 0.25,
            "&:hover": { bgcolor: "action.hover" },
            borderRadius: 1,
          }}
        >
          <Checkbox
            size="small"
            checked={!!perms[permKey]}
            onChange={(e) => onChange(permKey, e.target.checked)}
            sx={{ p: 0.5 }}
          />
          <Box sx={{ ml: 0.5, minWidth: 0, flex: 1 }}>
            <Typography variant="body2" fontWeight={500} sx={{ lineHeight: 1.3 }}>
              {permKey}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.2 }}>
              {permDesc}
            </Typography>
          </Box>
        </Box>
      ))}
      {roleKey === SELF_ASSIGNABLE_ROLE_KEY && (
        <Alert severity="info" sx={{ mt: 1 }}>
          {t("metamodel.stakeholderPanel.selfAssignableHint")}
        </Alert>
      )}
    </Box>
  );

  /* --- Translation fields helper --- */
  const nonEnLocales = enabledLocales.filter((l) => l !== "en");
  const renderTranslationFields = (
    trans: MetamodelTranslations,
    onChange: (updated: MetamodelTranslations) => void,
  ) =>
    nonEnLocales.length > 0 ? (
      <Box sx={{ mt: 1 }}>
        <Typography
          variant="caption"
          fontWeight={600}
          color="text.secondary"
          sx={{ mb: 0.5, display: "block" }}
        >
          {t("metamodel.stakeholderPanel.translations")}
        </Typography>
        {nonEnLocales.map((locale) => {
          const language = LOCALE_LABELS[locale as keyof typeof LOCALE_LABELS] || locale;
          return (
            <Box key={locale} sx={{ mb: 1.5 }}>
              <TextField
                size="small"
                label={language}
                value={trans.label?.[locale] || ""}
                onChange={(e) =>
                  onChange({
                    ...trans,
                    label: { ...trans.label, [locale]: e.target.value },
                  })
                }
                fullWidth
                sx={{ mb: 1 }}
              />
              <TextField
                size="small"
                label={t("metamodel.stakeholderPanel.descriptionTranslation", { language })}
                value={trans.description?.[locale] || ""}
                onChange={(e) =>
                  onChange({
                    ...trans,
                    description: { ...trans.description, [locale]: e.target.value },
                  })
                }
                fullWidth
                multiline
                minRows={2}
              />
            </Box>
          );
        })}
      </Box>
    ) : null;

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
        <CircularProgress size={24} />
      </Box>
    );
  }

  return (
    <Box>
      {/* Header row */}
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
        <Typography variant="subtitle1" fontWeight={600}>
          {t("metamodel.stakeholderPanel.title")}
        </Typography>
        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
          }
          label={<Typography variant="caption">{t("metamodel.stakeholderPanel.showArchived")}</Typography>}
          sx={{ mr: 0 }}
        />
      </Box>

      {/* Role list */}
      {displayRoles.length > 1 && (
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 1 }}>
          {t("metamodel.stakeholderPanel.orderHelp")}
        </Typography>
      )}
      {displayRoles.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {showArchived ? t("metamodel.stakeholderPanel.noRoles") : t("metamodel.stakeholderPanel.noActiveRoles")}
        </Typography>
      )}

      {displayRoles.map((role, roleIndex) => {
        const isEditing = editRoleKey === role.key;
        const isExpanded = expandedRole === role.key;

        return (
          <Card
            key={role.key}
            variant="outlined"
            sx={{
              mb: 1,
              opacity: role.is_archived ? 0.6 : 1,
              borderLeft: `4px solid ${role.color}`,
            }}
          >
            <CardContent sx={{ py: 1.5, "&:last-child": { pb: 1.5 } }}>
              {/* Role header row */}
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <Box
                  sx={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    bgcolor: role.color,
                    flexShrink: 0,
                  }}
                />
                <Typography variant="body2" fontWeight={600} sx={{ flex: 1 }}>
                  {role.label}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {role.key}
                </Typography>
                {role.is_archived && (
                  <Chip size="small" label={t("metamodel.stakeholderPanel.archived")} sx={{ height: 20, fontSize: 11 }} />
                )}
                {/* An archived role's requirement does not apply (#1527): its
                    row says Archived, never Required. */}
                {role.required && !role.is_archived && (
                  <Tooltip title={t("metamodel.stakeholderPanel.requiredHelp")}>
                    <Chip
                      size="small"
                      label={t("metamodel.stakeholderPanel.required")}
                      variant="outlined"
                      sx={{ height: 20, fontSize: 11 }}
                    />
                  </Tooltip>
                )}
                {!role.counts_for_quality && (
                  <Tooltip title={t("metamodel.stakeholderPanel.countsForQualityHelp")}>
                    <Chip
                      size="small"
                      label={t("metamodel.stakeholderPanel.notCounted")}
                      variant="outlined"
                      sx={{ height: 20, fontSize: 11 }}
                    />
                  </Tooltip>
                )}
                {typeof role.stakeholder_count === "number" && (
                  <Chip
                    size="small"
                    label={t("metamodel.stakeholderPanel.subscriberCount", { count: role.stakeholder_count })}
                    variant="outlined"
                    sx={{ height: 20, fontSize: 11 }}
                  />
                )}
                <Tooltip title={t("metamodel.stakeholderPanel.moveUp")}>
                  <span>
                    <IconButton
                      size="small"
                      aria-label={`${t("metamodel.stakeholderPanel.moveUp")}: ${role.label}`}
                      disabled={moving || roleIndex === 0}
                      onClick={() => moveRole(role.key, -1)}
                    >
                      <MaterialSymbol icon="arrow_upward" size={18} />
                    </IconButton>
                  </span>
                </Tooltip>
                <Tooltip title={t("metamodel.stakeholderPanel.moveDown")}>
                  <span>
                    <IconButton
                      size="small"
                      aria-label={`${t("metamodel.stakeholderPanel.moveDown")}: ${role.label}`}
                      disabled={moving || roleIndex === displayRoles.length - 1}
                      onClick={() => moveRole(role.key, 1)}
                    >
                      <MaterialSymbol icon="arrow_downward" size={18} />
                    </IconButton>
                  </span>
                </Tooltip>
                <IconButton
                  size="small"
                  onClick={() => setExpandedRole(isExpanded ? null : role.key)}
                >
                  <MaterialSymbol
                    icon={isExpanded ? "expand_less" : "expand_more"}
                    size={18}
                  />
                </IconButton>
                {!role.is_archived && (
                  <IconButton size="small" onClick={() => startEdit(role)}>
                    <MaterialSymbol icon="edit" size={18} />
                  </IconButton>
                )}
                {role.is_archived ? (
                  <Tooltip title={t("common:actions.restore")}>
                    <IconButton size="small" onClick={() => handleRestore(role)}>
                      <MaterialSymbol icon="restore" size={18} />
                    </IconButton>
                  </Tooltip>
                ) : (
                  <Tooltip title={t("common:actions.archive")}>
                    <IconButton size="small" onClick={() => promptDestructive("archive", role)}>
                      <MaterialSymbol icon="archive" size={18} />
                    </IconButton>
                  </Tooltip>
                )}
                <Tooltip title={t("common:actions.delete")}>
                  <IconButton
                    size="small"
                    color="error"
                    onClick={() => promptDestructive("delete", role)}
                  >
                    <MaterialSymbol icon="delete" size={18} />
                  </IconButton>
                </Tooltip>
              </Box>

              {/* Description */}
              {role.description && !isEditing && (
                <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: "block" }}>
                  <LinkifiedText text={role.description} />
                </Typography>
              )}

              {/* Expanded content */}
              <Collapse in={isExpanded}>
                <Box sx={{ mt: 1.5 }}>
                  {isEditing ? (
                    /* --- Inline edit form --- */
                    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                      <KeyInput
                        size="small"
                        label={t("metamodel.stakeholderPanel.keyLabel")}
                        value={editForm.key}
                        onChange={(v) => setEditForm({ ...editForm, key: v })}
                        fullWidth
                        // Gated on `can_rekey`, NOT `can_delete`: a role that is
                        // merely a survey's target, or the type's only role, can
                        // still be renamed — only a live assignment blocks it.
                        locked={!editUsage || !editUsage.can_rekey}
                        lockedReason={
                          !editUsage
                            ? t("metamodel.stakeholderPanel.checkingUsage")
                            : t("metamodel.stakeholderPanel.keyLockedInUse")
                        }
                        required
                      />
                      <TextField
                        size="small"
                        label={t("metamodel.stakeholderPanel.labelLabel")}
                        value={editForm.label}
                        onChange={(e) => setEditForm({ ...editForm, label: e.target.value })}
                        fullWidth
                        error={!editForm.label.trim()}
                      />
                      <TextField
                        size="small"
                        label={t("metamodel.stakeholderPanel.descriptionLabel")}
                        value={editForm.description}
                        onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                        multiline
                        rows={2}
                        fullWidth
                      />
                      <ColorPicker
                        value={editForm.color}
                        onChange={(c) => setEditForm({ ...editForm, color: c })}
                        label={t("metamodel.stakeholderPanel.colorLabel")}
                      />
                      <FormControlLabel
                        control={
                          <Switch
                            size="small"
                            checked={editForm.countsForQuality}
                            onChange={(e) =>
                              setEditForm({ ...editForm, countsForQuality: e.target.checked })
                            }
                          />
                        }
                        label={
                          <Box>
                            <Typography variant="body2">
                              {t("metamodel.stakeholderPanel.countsForQuality")}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {t("metamodel.stakeholderPanel.countsForQualityHelp")}
                            </Typography>
                          </Box>
                        }
                        sx={{ alignItems: "flex-start", ml: 0 }}
                      />
                      <FormControlLabel
                        control={
                          <Switch
                            size="small"
                            checked={editForm.required}
                            onChange={(e) => setEditForm({ ...editForm, required: e.target.checked })}
                            inputProps={{ "aria-label": t("metamodel.stakeholderPanel.required") }}
                          />
                        }
                        label={
                          <Box>
                            <Typography variant="body2">{t("metamodel.stakeholderPanel.required")}</Typography>
                            <Typography variant="caption" color="text.secondary">
                              {t("metamodel.stakeholderPanel.requiredHelp")}
                            </Typography>
                          </Box>
                        }
                        sx={{ alignItems: "flex-start", ml: 0 }}
                      />
                      {renderPermissionEditor(editForm.key, editForm.permissions, (key, val) =>
                        setEditForm({
                          ...editForm,
                          permissions: { ...editForm.permissions, [key]: val },
                        }),
                      )}
                      {renderTranslationFields(editForm.translations, (updated) =>
                        setEditForm({ ...editForm, translations: updated }),
                      )}
                      {editError && (
                        <Alert severity="error" sx={{ mt: 1 }}>
                          {editError}
                        </Alert>
                      )}
                      <Box sx={{ display: "flex", gap: 1, justifyContent: "flex-end", mt: 1 }}>
                        <Button size="small" onClick={cancelEdit}>
                          {t("common:actions.cancel")}
                        </Button>
                        <Button
                          size="small"
                          variant="contained"
                          onClick={handleSaveEdit}
                          disabled={editSaving || !editFormValid}
                        >
                          {editSaving ? t("metamodel.stakeholderPanel.saving") : t("common:actions.save")}
                        </Button>
                      </Box>
                    </Box>
                  ) : (
                    /* --- Read-only permission display --- */
                    <Box>
                      <Typography variant="caption" fontWeight={600} color="text.secondary" sx={{ mb: 0.5, display: "block" }}>
                        {t("metamodel.stakeholderPanel.permissions")}
                      </Typography>
                      {Object.keys(permissionsSchema).length === 0 ? (
                        <Typography variant="caption" color="text.secondary">
                          {t("metamodel.stakeholderPanel.noPermissions")}
                        </Typography>
                      ) : (
                        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                          {Object.entries(permissionsSchema).map(([permKey]) => (
                            <Chip
                              key={permKey}
                              size="small"
                              label={permKey}
                              variant={role.permissions[permKey] ? "filled" : "outlined"}
                              color={role.permissions[permKey] ? "success" : "default"}
                              sx={{
                                height: 22,
                                fontSize: 11,
                                opacity: role.permissions[permKey] ? 1 : 0.5,
                              }}
                            />
                          ))}
                        </Box>
                      )}
                    </Box>
                  )}
                </Box>
              </Collapse>
            </CardContent>
          </Card>
        );
      })}

      {/* Create role form */}
      {createOpen ? (
        <Card variant="outlined" sx={{ mt: 1, mb: 2, borderStyle: "dashed" }}>
          <CardContent sx={{ py: 2, "&:last-child": { pb: 2 } }}>
            <Typography variant="subtitle2" fontWeight={600} sx={{ mb: 1.5 }}>
              {t("metamodel.stakeholderPanel.newRole")}
            </Typography>
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
              <TextField
                size="small"
                label={t("metamodel.stakeholderPanel.labelLabel")}
                value={createForm.label}
                onChange={(e) => {
                  const label = e.target.value;
                  // Keep the key in step with the label until the admin takes
                  // it over, so a valid key is the default rather than a chore.
                  setCreateForm((prev) => ({
                    ...prev,
                    label,
                    key: createKeyTouched ? prev.key : deriveKey(label),
                  }));
                }}
                placeholder={t("metamodel.stakeholderPanel.labelPlaceholder")}
                fullWidth
                error={!createForm.label.trim()}
              />
              <KeyInput
                size="small"
                label={t("metamodel.stakeholderPanel.keyLabel")}
                value={createForm.key}
                onChange={(v) => {
                  setCreateKeyTouched(true);
                  setCreateForm((prev) => ({ ...prev, key: v }));
                }}
                placeholder={t("metamodel.stakeholderPanel.keyPlaceholder")}
                fullWidth
                required={!!createForm.label.trim()}
                externalError={
                  // Character-set problems are reported by KeyInput itself;
                  // only the length rule is ours to add.
                  createForm.key && isValidKey(createForm.key) && !isValidRoleKey(createForm.key)
                    ? t("metamodel.stakeholderPanel.keyLength", {
                        min: ROLE_KEY_MIN,
                        max: ROLE_KEY_MAX,
                      })
                    : undefined
                }
              />
              <TextField
                size="small"
                label={t("metamodel.stakeholderPanel.descriptionLabel")}
                value={createForm.description}
                onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                multiline
                rows={2}
                fullWidth
              />
              <ColorPicker
                value={createForm.color}
                onChange={(c) => setCreateForm({ ...createForm, color: c })}
                label={t("metamodel.stakeholderPanel.colorLabel")}
              />
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={createForm.countsForQuality}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, countsForQuality: e.target.checked })
                    }
                  />
                }
                label={
                  <Box>
                    <Typography variant="body2">
                      {t("metamodel.stakeholderPanel.countsForQuality")}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t("metamodel.stakeholderPanel.countsForQualityHelp")}
                    </Typography>
                  </Box>
                }
                sx={{ alignItems: "flex-start", ml: 0 }}
              />
              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={createForm.required}
                    onChange={(e) => setCreateForm({ ...createForm, required: e.target.checked })}
                    inputProps={{ "aria-label": t("metamodel.stakeholderPanel.required") }}
                  />
                }
                label={
                  <Box>
                    <Typography variant="body2">{t("metamodel.stakeholderPanel.required")}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t("metamodel.stakeholderPanel.requiredHelp")}
                    </Typography>
                  </Box>
                }
                sx={{ alignItems: "flex-start", ml: 0 }}
              />
              {renderPermissionEditor(createForm.key, createForm.permissions, (key, val) =>
                setCreateForm({
                  ...createForm,
                  permissions: { ...createForm.permissions, [key]: val },
                }),
              )}
              {renderTranslationFields(createForm.translations, (updated) =>
                setCreateForm({ ...createForm, translations: updated }),
              )}
              <Box sx={{ display: "flex", gap: 1, justifyContent: "flex-end", mt: 1 }}>
                <Button
                  size="small"
                  onClick={() => {
                    setCreateOpen(false);
                    setCreateKeyTouched(false);
                    setCreateForm({
        key: "",
        label: "",
        description: "",
        color: brand.primary,
        countsForQuality: true,
        required: false,
        permissions: {},
        translations: {},
      });
                  }}
                >
                  {t("common:actions.cancel")}
                </Button>
                <Button
                  size="small"
                  variant="contained"
                  onClick={handleCreate}
                  disabled={createSaving || !createFormValid}
                >
                  {createSaving ? t("metamodel.stakeholderPanel.creating") : t("common:actions.create")}
                </Button>
              </Box>
            </Box>
          </CardContent>
        </Card>
      ) : (
        <Button
          size="small"
          startIcon={<MaterialSymbol icon="add" size={16} />}
          onClick={() => setCreateOpen(true)}
          sx={{ mb: 2 }}
        >
          {t("metamodel.stakeholderPanel.addRole")}
        </Button>
      )}

      {/* Delete / archive confirmation. `usage === null` is the loading
          sentinel that keeps the destructive button disabled, matching the
          field- and section-delete dialogs in TypeDetailDrawer. */}
      <Dialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        maxWidth="xs"
        fullWidth
        disableRestoreFocus
      >
        <DialogTitle>
          {t(
            confirm?.action === "delete"
              ? "metamodel.stakeholderPanel.deleteRole"
              : "metamodel.stakeholderPanel.archiveRole",
          )}
        </DialogTitle>
        <DialogContent>
          {confirm && (
            <>
              <Typography
                variant="body2"
                sx={{ mb: 2 }}
                dangerouslySetInnerHTML={{
                  __html: t(
                    confirm.action === "delete"
                      ? "metamodel.stakeholderPanel.deleteRoleConfirm"
                      : "metamodel.stakeholderPanel.archiveRoleConfirm",
                    {
                      label: confirm.role.label,
                      key: confirm.role.key,
                      interpolation: { escapeValue: true },
                    },
                  ),
                }}
              />
              {confirm.usage === null ? (
                <Alert severity="info" icon={<CircularProgress size={18} />}>
                  {t("metamodel.stakeholderPanel.checkingUsage")}
                </Alert>
              ) : confirm.action === "archive" ? (
                confirm.usage.stakeholder_count > 0 ? (
                  <Alert severity="warning">
                    <span
                      dangerouslySetInnerHTML={{
                        __html: t("metamodel.stakeholderPanel.archiveRevokes", {
                          count: confirm.usage.stakeholder_count,
                          interpolation: { escapeValue: true },
                        }),
                      }}
                    />
                  </Alert>
                ) : (
                  <Alert severity="info">
                    {t("metamodel.stakeholderPanel.archiveNoStakeholders")}
                  </Alert>
                )
              ) : confirm.usage.can_delete ? (
                <Alert severity="info">{t("metamodel.stakeholderPanel.roleSafeToDelete")}</Alert>
              ) : (
                /* Unlike a field, an in-use role is a hard block — deleting it
                   would strip card-level permissions from real users with no
                   way back. Offer archive as the way forward instead. */
                <Alert severity="warning">
                  <span
                    dangerouslySetInnerHTML={{
                      __html: confirm.usage.stakeholder_count
                        ? t("metamodel.stakeholderPanel.roleUsedByCards", {
                            count: confirm.usage.stakeholder_count,
                            cards: confirm.usage.card_count,
                            interpolation: { escapeValue: true },
                          })
                        : confirm.usage.survey_count
                          ? t("metamodel.stakeholderPanel.roleUsedBySurveys", {
                              count: confirm.usage.survey_count,
                              interpolation: { escapeValue: true },
                            })
                          : t("metamodel.stakeholderPanel.roleIsLastActive", {
                              interpolation: { escapeValue: true },
                            }),
                    }}
                  />
                </Alert>
              )}
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirm(null)}>{t("common:actions.cancel")}</Button>
          {confirm?.action === "delete" && confirm.usage && !confirm.usage.can_delete ? (
            // Delete is impossible; archive is what the admin actually wants,
            // so switch the primary action rather than leaving a dead end.
            <Button
              variant="contained"
              disabled={confirmBusy || confirm.usage.is_last_active}
              onClick={() => setConfirm({ ...confirm, action: "archive" })}
            >
              {t("metamodel.stakeholderPanel.archiveInstead")}
            </Button>
          ) : (
            <Button
              variant="contained"
              color="error"
              disabled={
                confirmBusy ||
                !confirm?.usage ||
                (confirm.action === "delete" && !confirm.usage.can_delete)
              }
              onClick={handleConfirm}
            >
              {t(
                confirm?.action === "delete"
                  ? "metamodel.stakeholderPanel.deleteRole"
                  : "metamodel.stakeholderPanel.archiveRole",
              )}
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </Box>
  );
  },
);

export default StakeholderRolePanel;
