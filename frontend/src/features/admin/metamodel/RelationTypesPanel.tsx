import { useId, useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import TextField from "@mui/material/TextField";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import Select from "@mui/material/Select";
import MenuItem from "@mui/material/MenuItem";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Alert from "@mui/material/Alert";
import CircularProgress from "@mui/material/CircularProgress";
import MaterialSymbol from "@/components/MaterialSymbol";
import KeyInput, { isValidKey } from "@/components/KeyInput";
import { useFieldLabel, useRelationLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import { LOCALE_LABELS } from "@/i18n";
import { api } from "@/api/client";
import type {
  CardType as FSType,
  RelationType as RType,
  MetamodelTranslations,
} from "@/types";
import CardTypeEndpoint from "./CardTypeEndpoint";
import RelationTypeValuesDialog from "./RelationTypeValuesDialog";
import { cleanTranslations, deriveRelationKey } from "./helpers";
import { CARDINALITY_OPTIONS } from "./constants";
import { successorRelationKeys } from "@/lib/successorRelation";
import { expandSides, sideFlags, sideKey } from "@/lib/relationSort";
import { useTheme } from "@mui/material/styles";
import {
  ARCHIMATE_RELATIONSHIPS,
  ARCHIMATE_RELATIONSHIP_IDS,
  isArchimateRelationship,
} from "@/lib/archimate";

/**
 * English is the base language: it lives in the `label` / `reverse_label`
 * columns and is the fallback every locale without its own translation falls
 * back to. Accepts region variants ("en-US") so a browser-provided locale
 * still counts as English.
 */
function isBaseLocale(locale: string): boolean {
  return locale.split("-")[0] === "en";
}

/**
 * Merge a relation-type verb edit into the per-locale `translations` map.
 *
 * `translations[property][locale]` SHADOWS the raw column everywhere labels are
 * resolved (`relationLabel` in `useResolveLabel.ts`), and every seeded relation
 * type carries an `en` entry. Writing only the column therefore renamed nothing
 * a user could see (#912) — the translation has to move with it.
 */
function mergeVerbTranslation(
  trans: MetamodelTranslations | undefined,
  property: "label" | "reverse_label",
  locale: string,
  value: string,
): MetamodelTranslations {
  return {
    ...trans,
    [property]: { ...trans?.[property], [locale]: value },
  };
}

/**
 * "Track lifecycle": whether card detail offers the clock that dates each
 * relation of this type. It governs only the editor — dates a relation
 * already carries (from an import, the API or an integration) are shown and
 * counted whatever this says.
 */
function TrackLifecycleSwitch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  const { t } = useTranslation("admin");
  return (
    <Box sx={{ mt: 2 }}>
      <FormControlLabel
        control={
          <Switch
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            inputProps={{ "aria-describedby": "relation-track-lifecycle-hint" }}
          />
        }
        label={t("metamodel.trackLifecycle")}
      />
      <Typography
        id="relation-track-lifecycle-hint"
        variant="caption"
        color="text.secondary"
        component="div"
      >
        {t("metamodel.trackLifecycleHint")}
      </Typography>
    </Box>
  );
}

/** The ArchiMate half of a relation type: its relationship and direction. */
interface ArchimateMapping {
  relationship: string | null;
  inverse: boolean;
}

/**
 * The ArchiMate relationship a relation type is drawn as, and whether it runs
 * against the relation (from the target card type to the source one). The
 * helper text says which way it runs in the relation's own words; the switch
 * means nothing, and is disabled, until a relationship is chosen.
 */
export function ArchimateRelationshipControls({
  value,
  onChange,
  sourceLabel,
  targetLabel,
  verb,
  reverseVerb,
}: {
  value: ArchimateMapping;
  onChange: (value: ArchimateMapping) => void;
  sourceLabel: string;
  targetLabel: string;
  verb: string;
  reverseVerb: string;
}) {
  const { t } = useTranslation(["admin", "common"]);
  const hintId = useId();
  const { relationship, inverse } = value;
  // A stored id this release does not know is still listed, under its raw id.
  const unknown = relationship && !isArchimateRelationship(relationship) ? relationship : null;
  const name = isArchimateRelationship(relationship)
    ? t(ARCHIMATE_RELATIONSHIPS[relationship].labelKey)
    : (relationship ?? "");
  const shownVerb = inverse ? reverseVerb : verb;
  const vars = {
    relationship: name,
    from: inverse ? targetLabel : sourceLabel,
    to: inverse ? sourceLabel : targetLabel,
    verb: shownVerb,
  };
  const hint = !relationship
    ? t("metamodel.archimate.inverseNeedsRelationship")
    : shownVerb.trim()
      ? t("metamodel.archimate.direction", vars)
      : t("metamodel.archimate.directionNoVerb", vars);
  return (
    <Box sx={{ mt: 2 }}>
      <TextField
        select
        fullWidth
        label={t("metamodel.archimate.relationship")}
        value={relationship ?? ""}
        onChange={(e) => {
          const next = e.target.value || null;
          // Clearing the relationship clears its direction with it.
          onChange({ relationship: next, inverse: next ? inverse : false });
        }}
        SelectProps={{ displayEmpty: true }}
      >
        <MenuItem value="">
          <em>{t("metamodel.archimate.notMapped")}</em>
        </MenuItem>
        {ARCHIMATE_RELATIONSHIP_IDS.map((id) => (
          <MenuItem key={id} value={id}>
            {t(ARCHIMATE_RELATIONSHIPS[id].labelKey)}
          </MenuItem>
        ))}
        {unknown && (
          <MenuItem value={unknown}>{unknown}</MenuItem>
        )}
      </TextField>
      <FormControlLabel
        sx={{ mt: 1 }}
        control={
          <Switch
            checked={!!relationship && inverse}
            disabled={!relationship}
            onChange={(e) => onChange({ relationship, inverse: e.target.checked })}
            inputProps={{ "aria-describedby": hintId }}
          />
        }
        label={t("metamodel.archimate.inverse")}
      />
      <Typography id={hintId} variant="caption" color="text.secondary" component="div">
        {hint}
      </Typography>
    </Box>
  );
}

/** The create dialog's empty form, with `source` as the source type. */
function blankRelation(source = "") {
  return {
    key: "",
    label: "",
    reverse_label: "",
    source_type_key: source,
    target_type_key: "",
    cardinality: "1:n" as "1:1" | "1:n" | "n:m",
    lifecycle_enabled: false,
    archimate_relationship: null as string | null,
    archimate_inverse: false,
    translations: {} as MetamodelTranslations,
  };
}

export interface RelationTypesPanelProps {
  /** ALL card types — the endpoint pickers, colour dots and delete-confirm
   *  labels resolve against this, hidden types included. */
  types: FSType[];
  /** UNFILTERED relation types. `deriveRelationKey` needs the whole taken-key
   *  set, and the pair-conflict warning and lineage filter read it too. */
  relationTypes: RType[];
  /** Invalidate the metamodel cache and refetch. Every mutation calls it. */
  onRefresh: () => void;
  /** Card-type mode: show only the relation types touching this type, one row
   *  per SIDE, with that side's visibility/mandatory flags. Omit for the
   *  landscape-wide list. */
  scopeTypeKey?: string;
  /** Suppresses the "no relation types" empty state while the first fetch is
   *  still in flight. */
  loading?: boolean;
}

/**
 * The relation-type manager, rendered in two places from one implementation.
 *
 * It used to exist twice: the full editor inline in `MetamodelAdmin`, and a
 * near-read-only list in the card type drawer that could set only the per-side
 * visible/mandatory flags and bounced "Add relation" back up to the page. The
 * two drifted — the drawer never gained edit, delete, relation values,
 * translations or the hidden badge, and the general tab never gained the flags
 * — so both are now this component.
 *
 * **Sides come from `expandSides`, never from comparing the type key.** A
 * self-referencing relation type (Organization *has site* Organization) is
 * source AND target of the same card type, so `r.source_type_key === key` is
 * true at both ends: the drawer used to render such a type once and could only
 * ever write `source_visible` / `source_mandatory`, leaving the target-side
 * flags unreachable from anywhere in the product. That is the bug
 * `lib/relationSort.ts` was written for, and this is the last surface to adopt
 * it.
 */
export default function RelationTypesPanel({
  types,
  relationTypes,
  onRefresh,
  scopeTypeKey,
  loading = false,
}: RelationTypesPanelProps) {
  const theme = useTheme();
  const { t, i18n } = useTranslation(["admin", "common"]);
  const fieldLabel = useFieldLabel();
  const relationLabel = useRelationLabel();
  const typeLabel = useTypeLabel();
  const locale = i18n.language;
  const localeSuffix = ` (${LOCALE_LABELS[locale as keyof typeof LOCALE_LABELS] || locale})`;

  const [showHiddenRels, setShowHiddenRels] = useState(false);
  const [createRelOpen, setCreateRelOpen] = useState(false);
  const [newRel, setNewRel] = useState(() => blankRelation());
  const [editRelOpen, setEditRelOpen] = useState(false);
  const [editRel, setEditRel] = useState<(RType & { translations?: MetamodelTranslations }) | null>(
    null,
  );
  const [relError, setRelError] = useState<string | null>(null);
  // Failures from the inline visible/mandatory switches, which fire with no
  // dialog open. Kept apart from `relError` so one message never renders twice.
  const [flagError, setFlagError] = useState<string | null>(null);
  const lifecycleHintId = useId();
  // True once the admin edits the key by hand. The suggestion tracks the types
  // and verb until then; after that the key is theirs and a later type change
  // must not silently wipe it.
  const [relKeyTouched, setRelKeyTouched] = useState(false);
  const [valuesRel, setValuesRel] = useState<RType | null>(null);
  const [deleteRelConfirm, setDeleteRelConfirm] = useState<{
    key: string;
    label: string;
    builtIn: boolean;
    instanceCount: number | null; // null = not yet fetched
  } | null>(null);

  const resolveType = (key: string) => types.find((ct) => ct.key === key);

  const successorRelKeys = useMemo(() => successorRelationKeys(relationTypes), [relationTypes]);

  const displayRelationTypes = useMemo(() => {
    const visible = (
      showHiddenRels ? relationTypes : relationTypes.filter((r) => !r.is_hidden)
      // Hide each card type's ONE lineage relation (managed by the type's "Supports
      // Lineage" toggle) — but never every `*Successor`-suffixed key: any other
      // self-pair relation type is an ordinary relation and must stay editable here.
    ).filter((r) => !successorRelKeys.has(r.key));
    if (!scopeTypeKey) return visible;
    return visible.filter(
      (r) => r.source_type_key === scopeTypeKey || r.target_type_key === scopeTypeKey,
    );
  }, [relationTypes, showHiddenRels, successorRelKeys, scopeTypeKey]);

  /**
   * One entry per rendered row. Scoped: one per SIDE, so a self-pair yields two.
   * Unscoped: one per relation type, with `isSource` undefined — the row then
   * shows both endpoints and both sides' flags.
   */
  const rows = useMemo(
    () =>
      scopeTypeKey
        ? expandSides(displayRelationTypes, scopeTypeKey).map(({ rt, isSource }) => ({
            rt,
            isSource,
          }))
        : displayRelationTypes.map((rt) => ({ rt, isSource: undefined as boolean | undefined })),
    [displayRelationTypes, scopeTypeKey],
  );

  // Suggested key for a new relation type. The rule lives in
  // `metamodel/helpers.deriveRelationKey` so the unit test exercises the real
  // implementation rather than a copy that could silently drift from it.
  const autoRelKey = useMemo(
    () =>
      deriveRelationKey(
        newRel.source_type_key,
        newRel.target_type_key,
        newRel.label,
        relationTypes,
      ),
    [newRel.source_type_key, newRel.target_type_key, newRel.label, relationTypes],
  );

  // Relation types already connecting the chosen pair. Not an error — the
  // metamodel allows any number — but worth surfacing, since a variant of one
  // relationship is usually better modelled as an attribute on the existing type.
  const relPairConflicts = useMemo(() => {
    if (!newRel.source_type_key || !newRel.target_type_key) return [];
    return relationTypes.filter(
      (r) =>
        !r.is_hidden &&
        r.source_type_key === newRel.source_type_key &&
        r.target_type_key === newRel.target_type_key,
    );
  }, [newRel.source_type_key, newRel.target_type_key, relationTypes]);

  /* ---- Handlers ---- */

  const openCreateRelation = () => {
    // In card-type mode the type under view is the obvious source.
    setNewRel(blankRelation(scopeTypeKey || ""));
    setRelError(null);
    setRelKeyTouched(false);
    setCreateRelOpen(true);
  };

  const handleCreateRelation = async () => {
    const finalKey = newRel.key || autoRelKey;
    const { translations: rawTrans, ...rest } = newRel;
    // The typed verbs always seed the base (English) columns — they are the
    // fallback for every locale without its own entry. When the admin is
    // working in another language, mirror them into that locale too so the
    // create path matches what the edit dialog writes.
    let trans = rawTrans;
    if (!isBaseLocale(locale)) {
      trans = mergeVerbTranslation(trans, "label", locale, rest.label);
      if (rest.reverse_label) {
        trans = mergeVerbTranslation(trans, "reverse_label", locale, rest.reverse_label);
      }
    }
    try {
      await api.post("/metamodel/relation-types", {
        ...rest,
        key: finalKey,
        attributes_schema: [],
        built_in: false,
        translations: cleanTranslations(trans) || undefined,
      });
    } catch (e) {
      setRelError(e instanceof Error ? e.message : t("metamodel.relationSaveFailed"));
      return;
    }
    onRefresh();
    // The form is reset when the dialog next opens (`openCreateRelation`).
    setCreateRelOpen(false);
    setRelError(null);
  };

  const handleUpdateRelation = async () => {
    if (!editRel) return;
    try {
      await api.patch(`/metamodel/relation-types/${editRel.key}`, {
        label: editRel.label,
        reverse_label: editRel.reverse_label,
        cardinality: editRel.cardinality,
        lifecycle_enabled: !!editRel.lifecycle_enabled,
        archimate_relationship: editRel.archimate_relationship ?? null,
        archimate_inverse: !!editRel.archimate_relationship && !!editRel.archimate_inverse,
        // `translations` is NOT NULL in the DB — send an empty map, never null.
        translations: cleanTranslations(editRel.translations) || {},
      });
    } catch (e) {
      setRelError(e instanceof Error ? e.message : t("metamodel.relationSaveFailed"));
      return;
    }
    onRefresh();
    setEditRelOpen(false);
    setEditRel(null);
    setRelError(null);
  };

  const promptDeleteRelation = (rt: RType) => {
    setDeleteRelConfirm({
      key: rt.key,
      label: `${typeLabel(resolveType(rt.source_type_key)) || rt.source_type_key} → ${typeLabel(resolveType(rt.target_type_key)) || rt.target_type_key}`,
      builtIn: rt.built_in,
      instanceCount: null,
    });
    // Fetch instance count for the warning message
    api
      .get<{ instance_count: number }>(`/metamodel/relation-types/${rt.key}/instance-count`)
      .then((resp) => {
        setDeleteRelConfirm((prev) => (prev ? { ...prev, instanceCount: resp.instance_count } : null));
      })
      .catch(() => {
        setDeleteRelConfirm((prev) => (prev ? { ...prev, instanceCount: 0 } : null));
      });
  };

  const confirmDeleteRelation = async () => {
    if (!deleteRelConfirm) return;
    try {
      const resp = await api.delete<{ status?: string }>(
        `/metamodel/relation-types/${deleteRelConfirm.key}?force=true`,
      );
      if (resp?.status === "hidden") {
        setShowHiddenRels(true);
      }
      onRefresh();
      setDeleteRelConfirm(null);
    } catch {
      // Shouldn't fail with force=true, but just in case
    }
  };

  const handleRestoreRelation = async (key: string) => {
    await api.post(`/metamodel/relation-types/${key}/restore`);
    onRefresh();
  };

  /**
   * PATCH one flag of a relation type straight from the list. A failure lands
   * in the list's own alert (no dialog is open); success refetches.
   */
  const patchFlag = async (rt: RType, field: string, value: boolean) => {
    try {
      setFlagError(null);
      await api.patch(`/metamodel/relation-types/${rt.key}`, { [field]: value });
      onRefresh();
    } catch (e) {
      setFlagError(e instanceof Error ? e.message : t("common:errors.generic"));
    }
  };

  /**
   * Flip one side's `visible` / `mandatory`. The field name is built from the
   * side passed in, never from a comparison against the card type, so the two
   * rows of a self-pair write different columns.
   */
  const toggleSideFlag = (
    rt: RType,
    isSource: boolean,
    which: "visible" | "mandatory",
    value: boolean,
  ) => patchFlag(rt, `${isSource ? "source" : "target"}_${which}`, value);

  /** Track lifecycle is one flag for the whole type, so both rows of a
   *  self-pair write — and show — the same value. */
  const toggleLifecycle = (rt: RType, value: boolean) =>
    patchFlag(rt, "lifecycle_enabled", value);

  /**
   * The Track lifecycle switch, on the row itself so an admin can date a
   * relation type's relations without opening its edit dialog. Pushed to the
   * row's end so the side flags keep their place (and their order).
   */
  const renderLifecycleFlag = (rt: RType) => (
    <Box sx={{ marginInlineStart: "auto" }}>
      <Tooltip title={t("metamodel.trackLifecycleHint")} describeChild>
        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={!!rt.lifecycle_enabled}
              onChange={(_, v) => toggleLifecycle(rt, v)}
              inputProps={{ "aria-describedby": lifecycleHintId }}
            />
          }
          label={<Typography variant="caption">{t("metamodel.trackLifecycle")}</Typography>}
        />
      </Tooltip>
    </Box>
  );

  /** The two switches for one side, labelled with the type they apply to. */
  const renderSideFlags = (rt: RType, isSource: boolean, withTypeLabel: boolean) => {
    const flags = sideFlags(rt, isSource);
    const endpointKey = isSource ? rt.source_type_key : rt.target_type_key;
    return (
      <Box sx={{ display: "flex", gap: 2, alignItems: "center", flexWrap: "wrap" }}>
        {withTypeLabel && (
          <Typography variant="caption" color="text.secondary" sx={{ minWidth: 90 }}>
            {typeLabel(resolveType(endpointKey)) || endpointKey}
          </Typography>
        )}
        <Tooltip title={t("metamodel.typeDrawer.visibleTooltip")}>
          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={flags.visible}
                onChange={(_, v) => toggleSideFlag(rt, isSource, "visible", v)}
              />
            }
            label={<Typography variant="caption">{t("metamodel.typeDrawer.visible")}</Typography>}
          />
        </Tooltip>
        <Tooltip title={t("metamodel.typeDrawer.mandatoryTooltip")}>
          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={flags.mandatory}
                onChange={(_, v) => toggleSideFlag(rt, isSource, "mandatory", v)}
              />
            }
            label={<Typography variant="caption">{t("metamodel.typeDrawer.mandatory")}</Typography>}
          />
        </Tooltip>
      </Box>
    );
  };

  /** Colour dot + icon + label for one endpoint — shared with the hierarchy
   *  link-type rows above, so two lists of card types on one tab line up. */
  const renderEndpoint = (typeKey: string) => (
    <CardTypeEndpoint type={resolveType(typeKey)} typeKey={typeKey} />
  );

  return (
    <Box>
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 1,
          flexWrap: "wrap",
          mb: 2,
        }}
      >
        <FormControlLabel
          control={
            <Switch
              checked={showHiddenRels}
              onChange={(e) => setShowHiddenRels(e.target.checked)}
            />
          }
          label={t("metamodel.showHiddenRelations")}
        />
        <Button
          variant="contained"
          startIcon={<MaterialSymbol icon="add" size={18} />}
          onClick={openCreateRelation}
        >
          {t("metamodel.newRelation")}
        </Button>
      </Box>

      {/* The Track lifecycle hint, once for every row's switch: a hidden node
          still names what `aria-describedby` points at, and sighted users get
          it from the switch's tooltip. */}
      <span id={lifecycleHintId} hidden>
        {t("metamodel.trackLifecycleHint")}
      </span>

      {flagError && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setFlagError(null)}>
          {flagError}
        </Alert>
      )}

      {rows.map(({ rt, isSource }) => {
        // "Type" dimensions = the single_select pickers managed via the
        // Manage relation values dialog. Surface their count as a badge.
        const typeDims = (rt.attributes_schema ?? []).filter((f) => f.type === "single_select");
        const scoped = isSource !== undefined;
        return (
          <Card
            key={scoped ? sideKey(rt, isSource) : rt.key}
            sx={{ mb: 1, opacity: rt.is_hidden ? 0.5 : 1 }}
          >
            <CardContent sx={{ py: 1.5, "&:last-child": { pb: 1.5 } }}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
                {scoped ? (
                  <>
                    {/* Read from the card type outwards: its verb for this
                        side, then the other end. */}
                    <Typography variant="body2" fontWeight={600} color="primary.main">
                      {relationLabel(rt, !isSource)}
                    </Typography>
                    <MaterialSymbol
                      icon={isSource ? "arrow_forward" : "arrow_back"}
                      size={16}
                      color={theme.palette.grey[400]}
                    />
                    {renderEndpoint(isSource ? rt.target_type_key : rt.source_type_key)}
                  </>
                ) : (
                  <>
                    {renderEndpoint(rt.source_type_key)}
                    <MaterialSymbol icon="arrow_forward" size={16} color={theme.palette.grey[400]} />
                    <Typography variant="body2" fontWeight={600} color="primary.main">
                      {relationLabel(rt)}
                    </Typography>
                    <MaterialSymbol icon="arrow_forward" size={16} color={theme.palette.grey[400]} />
                    {renderEndpoint(rt.target_type_key)}
                  </>
                )}

                <Box sx={{ flex: 1 }} />

                <Chip
                  size="small"
                  label={rt.cardinality}
                  variant="outlined"
                  sx={{ height: 22, fontSize: 11 }}
                />
                {rt.built_in && (
                  <Chip
                    size="small"
                    label={t("metamodel.builtIn")}
                    color="info"
                    sx={{ height: 22, fontSize: 11 }}
                  />
                )}
                {rt.is_hidden && (
                  <Chip
                    size="small"
                    label={t("metamodel.hidden")}
                    color="warning"
                    sx={{ height: 22, fontSize: 11 }}
                  />
                )}

                {typeDims.length > 0 && (
                  <Tooltip title={typeDims.map((f) => fieldLabel(f)).join(", ")}>
                    <Chip
                      size="small"
                      color="secondary"
                      icon={<MaterialSymbol icon="sell" size={13} color="inherit" />}
                      label={typeDims.length}
                      sx={{ height: 22, fontSize: 11 }}
                    />
                  </Tooltip>
                )}

                {rt.is_hidden ? (
                  <Tooltip title={t("common:actions.restore")}>
                    <IconButton size="small" onClick={() => handleRestoreRelation(rt.key)}>
                      <MaterialSymbol icon="restore" size={18} />
                    </IconButton>
                  </Tooltip>
                ) : (
                  <>
                    <Tooltip title={t("metamodel.manageRelationValues")}>
                      <IconButton size="small" onClick={() => setValuesRel(rt)}>
                        <MaterialSymbol icon="label" size={18} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title={t("common:actions.edit")}>
                      <IconButton
                        size="small"
                        onClick={() => {
                          setEditRel({ ...rt });
                          setRelError(null);
                          setEditRelOpen(true);
                        }}
                      >
                        <MaterialSymbol icon="edit" size={18} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title={t("common:actions.delete")}>
                      <IconButton size="small" onClick={() => promptDeleteRelation(rt)}>
                        <MaterialSymbol icon="delete" size={18} />
                      </IconButton>
                    </Tooltip>
                  </>
                )}
              </Box>

              {/* Per-side visibility / mandatory. Scoped shows the side under
                  view; unscoped shows both, each labelled with its endpoint —
                  the general tab could not reach these at all before. */}
              <Box
                sx={{ mt: 1, display: "flex", alignItems: "center", gap: 2, flexWrap: "wrap" }}
              >
                {scoped ? (
                  renderSideFlags(rt, isSource, false)
                ) : (
                  <Box sx={{ display: "flex", gap: 3, flexWrap: "wrap" }}>
                    {renderSideFlags(rt, true, true)}
                    {renderSideFlags(rt, false, true)}
                  </Box>
                )}
                {renderLifecycleFlag(rt)}
              </Box>
            </CardContent>
          </Card>
        );
      })}

      {rows.length === 0 && !loading && (
        <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center", mt: 2 }}>
          {scopeTypeKey ? t("metamodel.typeDrawer.noRelations") : t("metamodel.noRelationTypes")}
        </Typography>
      )}

      <RelationTypeValuesDialog
        open={!!valuesRel}
        relationType={valuesRel}
        onClose={() => setValuesRel(null)}
        onSaved={onRefresh}
      />

      {/* --- Create relation dialog --- */}
      <Dialog
        open={createRelOpen}
        onClose={() => {
          setCreateRelOpen(false);
          setRelError(null);
        }}
        maxWidth="sm"
        fullWidth
        disableRestoreFocus
      >
        <DialogTitle>{t("metamodel.createRelationType")}</DialogTitle>
        <DialogContent>
          {relError && (
            <Alert severity="error" sx={{ mt: 1, mb: 2 }} onClose={() => setRelError(null)}>
              {relError}
            </Alert>
          )}
          <FormControl fullWidth sx={{ mt: 1, mb: 2 }}>
            <InputLabel>{t("metamodel.sourceType")}</InputLabel>
            <Select
              value={newRel.source_type_key}
              label={t("metamodel.sourceType")}
              onChange={(e) =>
                setNewRel({
                  ...newRel,
                  source_type_key: e.target.value,
                  // Clear so the derived key refills — unless the admin typed
                  // their own, which is theirs to keep.
                  key: relKeyTouched ? newRel.key : "",
                })
              }
            >
              {types.map((ct) => (
                <MenuItem key={ct.key} value={ct.key}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <Box
                      sx={{ width: 12, height: 12, borderRadius: "50%", bgcolor: ct.color }}
                    />
                    <MaterialSymbol icon={ct.icon} size={16} color={ct.color} />
                    {ct.label}
                  </Box>
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl fullWidth sx={{ mb: 2 }}>
            <InputLabel>{t("metamodel.targetType")}</InputLabel>
            <Select
              value={newRel.target_type_key}
              label={t("metamodel.targetType")}
              onChange={(e) =>
                setNewRel({
                  ...newRel,
                  target_type_key: e.target.value,
                  key: relKeyTouched ? newRel.key : "",
                })
              }
            >
              {types.map((ct) => (
                <MenuItem key={ct.key} value={ct.key}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <Box
                      sx={{ width: 12, height: 12, borderRadius: "50%", bgcolor: ct.color }}
                    />
                    <MaterialSymbol icon={ct.icon} size={16} color={ct.color} />
                    {ct.label}
                  </Box>
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          {relPairConflicts.length > 0 && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {t("metamodel.relPairExistsWarning", {
                relations: relPairConflicts.map((r) => relationLabel(r)).join(", "),
              })}
            </Alert>
          )}

          <TextField
            fullWidth
            label={`${t("metamodel.labelVerb")}${localeSuffix}`}
            value={newRel.label}
            onChange={(e) => setNewRel({ ...newRel, label: e.target.value })}
            sx={{ mb: 2 }}
            error={!newRel.label.trim()}
          />
          <TextField
            fullWidth
            label={`${t("metamodel.reverseLabel")}${localeSuffix}`}
            value={newRel.reverse_label}
            onChange={(e) => setNewRel({ ...newRel, reverse_label: e.target.value })}
            sx={{ mb: 2 }}
          />
          <KeyInput
            fullWidth
            label={t("metamodel.keyLabel")}
            value={newRel.key || autoRelKey}
            onChange={(v) => {
              setRelKeyTouched(true);
              setNewRel({ ...newRel, key: v });
            }}
            sx={{ mb: 2 }}
            size="small"
            required={!!newRel.label.trim()}
            hint={t("metamodel.relKeyGeneratedHint")}
          />
          <FormControl fullWidth>
            <InputLabel>{t("metamodel.cardinality")}</InputLabel>
            <Select
              value={newRel.cardinality}
              label={t("metamodel.cardinality")}
              onChange={(e) =>
                setNewRel({
                  ...newRel,
                  cardinality: e.target.value as "1:1" | "1:n" | "n:m",
                })
              }
            >
              {CARDINALITY_OPTIONS.map((c) => (
                <MenuItem key={c} value={c}>
                  {c}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TrackLifecycleSwitch
            checked={newRel.lifecycle_enabled}
            onChange={(v) => setNewRel({ ...newRel, lifecycle_enabled: v })}
          />
          <ArchimateRelationshipControls
            value={{
              relationship: newRel.archimate_relationship,
              inverse: newRel.archimate_inverse,
            }}
            onChange={(v) =>
              setNewRel({
                ...newRel,
                archimate_relationship: v.relationship,
                archimate_inverse: v.inverse,
              })
            }
            sourceLabel={
              typeLabel(resolveType(newRel.source_type_key)) ||
              newRel.source_type_key ||
              t("metamodel.sourceType")
            }
            targetLabel={
              typeLabel(resolveType(newRel.target_type_key)) ||
              newRel.target_type_key ||
              t("metamodel.targetType")
            }
            verb={newRel.label}
            reverseVerb={newRel.reverse_label}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateRelOpen(false)}>{t("common:actions.cancel")}</Button>
          <Button
            variant="contained"
            onClick={handleCreateRelation}
            disabled={
              !newRel.source_type_key ||
              !newRel.target_type_key ||
              !(newRel.key || autoRelKey) ||
              !newRel.label ||
              !isValidKey(newRel.key || autoRelKey)
            }
          >
            {t("common:actions.create")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* --- Edit relation dialog --- */}
      <Dialog
        open={editRelOpen}
        onClose={() => {
          setEditRelOpen(false);
          setRelError(null);
        }}
        maxWidth="sm"
        fullWidth
        disableRestoreFocus
      >
        <DialogTitle>{t("metamodel.editRelationType")}</DialogTitle>
        {editRel && (
          <>
            <DialogContent>
              {relError && (
                <Alert severity="error" sx={{ mt: 1, mb: 2 }} onClose={() => setRelError(null)}>
                  {relError}
                </Alert>
              )}
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 2, mt: 1 }}>
                <Typography variant="body2" color="text.secondary">
                  {typeLabel(resolveType(editRel.source_type_key)) || editRel.source_type_key}
                </Typography>
                <MaterialSymbol icon="arrow_forward" size={16} color={theme.palette.grey[400]} />
                <Typography variant="body2" color="text.secondary">
                  {typeLabel(resolveType(editRel.target_type_key)) || editRel.target_type_key}
                </Typography>
              </Box>
              {/* The key is fixed at creation, so it is shown, never edited.
                  It is the name Excel uses for this relation type (#1406). */}
              <Box sx={{ mb: 2 }}>
                <Typography variant="caption" color="text.secondary" component="div">
                  {t("metamodel.relKeyCaption", { key: editRel.key })}
                </Typography>
                <Typography variant="caption" color="text.secondary" component="div">
                  {t("metamodel.relKeyExcelHint", { key: editRel.key })}
                </Typography>
              </Box>
              <TextField
                fullWidth
                label={`${t("common:labels.name")}${localeSuffix}`}
                value={editRel.translations?.label?.[locale] ?? editRel.label}
                onChange={(e) =>
                  setEditRel({
                    ...editRel,
                    // English is the base column; other locales live only in
                    // `translations` so the English fallback stays intact.
                    ...(isBaseLocale(locale) ? { label: e.target.value } : {}),
                    translations: mergeVerbTranslation(
                      editRel.translations,
                      "label",
                      locale,
                      e.target.value,
                    ),
                  })
                }
                sx={{ mb: 2 }}
              />
              <TextField
                fullWidth
                label={`${t("metamodel.reverseLabel")}${localeSuffix}`}
                value={
                  editRel.translations?.reverse_label?.[locale] ?? editRel.reverse_label ?? ""
                }
                onChange={(e) =>
                  setEditRel({
                    ...editRel,
                    ...(isBaseLocale(locale) ? { reverse_label: e.target.value } : {}),
                    translations: mergeVerbTranslation(
                      editRel.translations,
                      "reverse_label",
                      locale,
                      e.target.value,
                    ),
                  })
                }
                sx={{ mb: 2 }}
              />
              <FormControl fullWidth>
                <InputLabel>{t("metamodel.cardinality")}</InputLabel>
                <Select
                  value={editRel.cardinality}
                  label={t("metamodel.cardinality")}
                  onChange={(e) =>
                    setEditRel({
                      ...editRel,
                      cardinality: e.target.value as "1:1" | "1:n" | "n:m",
                    })
                  }
                >
                  {CARDINALITY_OPTIONS.map((c) => (
                    <MenuItem key={c} value={c}>
                      {c}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              {/* Offered on built-in types too: dating a relation is about
                  the data, not the type's origin. */}
              <TrackLifecycleSwitch
                checked={!!editRel.lifecycle_enabled}
                onChange={(v) => setEditRel({ ...editRel, lifecycle_enabled: v })}
              />
              <ArchimateRelationshipControls
                value={{
                  relationship: editRel.archimate_relationship ?? null,
                  inverse: !!editRel.archimate_inverse,
                }}
                onChange={(v) =>
                  setEditRel({
                    ...editRel,
                    archimate_relationship: v.relationship,
                    archimate_inverse: v.inverse,
                  })
                }
                sourceLabel={
                  typeLabel(resolveType(editRel.source_type_key)) || editRel.source_type_key
                }
                targetLabel={
                  typeLabel(resolveType(editRel.target_type_key)) || editRel.target_type_key
                }
                verb={relationLabel(editRel)}
                reverseVerb={editRel.reverse_label ? relationLabel(editRel, true) : ""}
              />
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setEditRelOpen(false)}>{t("common:actions.cancel")}</Button>
              <Button variant="contained" onClick={handleUpdateRelation}>
                {t("common:actions.save")}
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>

      {/* --- Delete relation confirmation --- */}
      <Dialog
        open={!!deleteRelConfirm}
        onClose={() => setDeleteRelConfirm(null)}
        maxWidth="xs"
        fullWidth
        disableRestoreFocus
      >
        <DialogTitle>{t("metamodel.deleteRelationType")}</DialogTitle>
        <DialogContent>
          {deleteRelConfirm && (
            <>
              <Typography variant="body2" sx={{ mt: 1, mb: 1 }}>
                <strong>{deleteRelConfirm.label}</strong>
              </Typography>
              {deleteRelConfirm.instanceCount === null ? (
                <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
                  <CircularProgress size={24} />
                </Box>
              ) : deleteRelConfirm.instanceCount > 0 ? (
                <Alert severity="warning">
                  <span
                    dangerouslySetInnerHTML={{
                      __html: t("metamodel.deleteRelHasInstances", {
                        count: deleteRelConfirm.instanceCount,
                        interpolation: { escapeValue: true },
                      }),
                    }}
                  />
                </Alert>
              ) : deleteRelConfirm.builtIn ? (
                <Alert severity="info">{t("metamodel.deleteRelBuiltInHidden")}</Alert>
              ) : (
                <Alert severity="info">{t("metamodel.deleteRelNoInstances")}</Alert>
              )}
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteRelConfirm(null)}>{t("common:actions.cancel")}</Button>
          <Button
            variant="contained"
            color="error"
            disabled={deleteRelConfirm?.instanceCount === null}
            onClick={confirmDeleteRelation}
          >
            {deleteRelConfirm?.builtIn && deleteRelConfirm.instanceCount === 0
              ? t("metamodel.hidden")
              : t("common:actions.delete")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
