import { useState, useEffect, useCallback, useMemo } from "react";

import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Accordion from "@mui/material/Accordion";
import AccordionSummary from "@mui/material/AccordionSummary";
import AccordionDetails from "@mui/material/AccordionDetails";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import Alert from "@mui/material/Alert";
import Tooltip from "@mui/material/Tooltip";
import Popover from "@mui/material/Popover";
import { useTranslation } from "react-i18next";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useOptionalAuthUser } from "@/hooks/AuthContext";
import { readableCardTypes } from "@/hooks/useReadableCardTypes";
import { useSyncedExpanded } from "@/hooks/useSyncedExpanded";
import { useEditRequest } from "@/hooks/useEditRequest";
import {
  SECTION_SCROLL_MARGIN,
  relationGroupAnchor,
  sectionAnchor,
  type SectionEditRequest,
} from "@/features/cards/dataQualityJump";
import {
  useResolveLabel,
  useTypeLabel,
  useRelationLabel,
  useSubtypeLabel,
} from "@/hooks/useResolveLabel";
import { api, isAbortError } from "@/api/client";
import { useLatestRequest } from "@/hooks/useLatestRequest";
import type {
  DescendantRelationSummaryEntry,
  Relation,
  RelationType,
  SubtypeDef,
} from "@/types";
import AddRelationsDialog from "./AddRelationsDialog";
import DescendantRelationsDrawer from "./DescendantRelationsDrawer";
import RelationAttributesEditor, {
  flowDirectionBadge,
  relationAttributeBadges,
  hasEditableRelationAttributes,
  type RelationAttributes,
} from "./RelationAttributesEditor";
import { OptionChip } from "@/components/OptionChip";
import ClickableCardName from "@/components/ClickableCardName";
import {
  bucketRelationsBySubtype,
  shouldGroupBySubtype,
  sortRelationsByName,
  type SubtypeBucket as SubtypeBucketData,
} from "./cardDetailUtils";
import { SubtypeBucket, useCollapsedBuckets, useSubtypeGrouping } from "./SubtypeBucket";
import {
  effectiveSideFlags,
  expandSides,
  onSide,
  orderRelationTypesByOtherEnd,
  otherEnd,
  sideKey,
  subtypeOptionalSides,
  type RelationSide,
} from "@/lib/relationSort";
import { successorRelationKeys } from "@/lib/successorRelation";
import {
  hasLifecycleDates,
  relationLifecycleState,
  todayLifecycleMs,
} from "@/lib/relationLifecycle";
import { isRetiredByDate, type Lifecycle } from "@/lib/lifecycleAtDate";
import { RelationLifecyclePopover, RelationPhaseChip } from "./RelationLifecycleControls";
import { useTrackOwnCardWrite } from "@/features/cards/ownCardWrite";
import { relationListSignature, useReportLiveList } from "@/features/cards/liveListChange";

/* ── helpers ────────────────────────────────────────────────── */

/**
 * Related card id → every (relation type, side) linking it to the card under
 * view, with the verb read from this card's side. Only cards linked by MORE
 * THAN ONE side appear — see `multiLinked` below. The side is part of the
 * identity: "A has site B" and "B has site A" are two links of one type.
 */
type MultiLinkedMap = Map<string, { key: string; isSource: boolean; verb: string }[]>;

/**
 * A row's flow direction, in the Provider / Consumer words the buckets below
 * and the attribute editor use (forward = provider, reverse = consumer).
 */
const FLOW_DIRECTION_TOOLTIP_KEYS = {
  forward: "relations.role.provider",
  reverse: "relations.role.consumer",
  bidirectional: "relations.flowDirection.bidirectional",
} as const;

/* ── Relation Attributes Popover ────────────────────────────── */
function RelationAttrsPopover({
  anchorEl,
  open,
  onClose,
  rt,
  relation,
  onSaved,
}: {
  anchorEl: HTMLElement | null;
  open: boolean;
  onClose: () => void;
  rt: RelationType;
  relation: Relation;
  onSaved: (updated: Relation) => void;
}) {
  const { t } = useTranslation(["cards", "common"]);
  const trackOwnWrite = useTrackOwnCardWrite();
  const [draft, setDraft] = useState<RelationAttributes>(
    (relation.attributes as RelationAttributes) ?? {},
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setDraft((relation.attributes as RelationAttributes) ?? {});
      setError("");
    }
  }, [open, relation.attributes]);

  const handleSave = async () => {
    setSaving(true);
    setError("");
    try {
      const updated = await trackOwnWrite(() => api.patch<Relation>(`/relations/${relation.id}`, {
        attributes: draft,
      }));
      onSaved(updated);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common:errors.generic"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Popover
      open={open}
      anchorEl={anchorEl}
      onClose={onClose}
      anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
      slotProps={{ paper: { sx: { p: 2, minWidth: 280 } } }}
    >
      <Typography variant="caption" fontWeight={600} sx={{ display: "block", mb: 1 }}>
        {t("relations.optionalDetails")}
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mb: 1 }} onClose={() => setError("")}>
          {error}
        </Alert>
      )}
      <RelationAttributesEditor
        relationType={rt}
        value={draft}
        onChange={setDraft}
        compact
        disabled={saving}
      />
      <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1, mt: 1.5 }}>
        <Button size="small" onClick={onClose} disabled={saving}>
          {t("common:actions.cancel")}
        </Button>
        <Button size="small" variant="contained" onClick={handleSave} disabled={saving}>
          {t("common:actions.save")}
        </Button>
      </Box>
    </Popover>
  );
}

/* ── Relation Group ─────────────────────────────────────────── */
function RelationGroup({
  rt,
  isSource,
  mandatory,
  rels: allRels,
  fsId,
  canManageRelations,
  onReload,
  onRequestAdd,
  onRelationUpdated,
  rollupCount = 0,
  multiLinked,
  onRelationLifecycleUpdated,
  todayMs,
  cardLifecycle,
}: {
  rt: RelationType;
  isSource: boolean;
  mandatory: boolean;
  rels: Relation[];
  fsId: string;
  canManageRelations: boolean;
  onReload: () => void;
  /** Opens the section's add dialog with this relation type pre-selected. */
  onRequestAdd: () => void;
  onRelationUpdated: (updated: Relation) => void;
  /** Cards reachable only through descendants (#863). 0 hides the chip. */
  rollupCount?: number;
  /** Cards reached through several relation types (see `multiLinked`). */
  multiLinked?: MultiLinkedMap;
  /** A relation's dates were saved from its clock. */
  onRelationLifecycleUpdated?: (updated: Relation) => void;
  /** The day the rows are read at — today, on the scale `todayLifecycleMs` uses. */
  todayMs: number;
  /** The card's own lifecycle: once its End of Life has arrived, its ended
   *  relations meet a required side. Absent reads as a card still in use. */
  cardLifecycle?: Lifecycle | null;
}) {
  const { t, i18n } = useTranslation(["cards", "common"]);
  const trackOwnWrite = useTrackOwnCardWrite();
  const rl = useResolveLabel();
  const typeLabel = useTypeLabel();
  const relLabel = useRelationLabel();
  const subtypeLabel = useSubtypeLabel();
  const { getType } = useMetamodel();
  const [attrsAnchor, setAttrsAnchor] = useState<HTMLElement | null>(null);
  const [attrsRelation, setAttrsRelation] = useState<Relation | null>(null);
  const [rollupOpen, setRollupOpen] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [lifecycleAnchor, setLifecycleAnchor] = useState<HTMLElement | null>(null);
  const [lifecycleRelation, setLifecycleRelation] = useState<Relation | null>(null);
  const [showEnded, setShowEnded] = useState(false);

  // A relation whose end date has arrived stays listed — it is history the
  // person manages — but behind a per-group toggle, and it never counts. The
  // counts read the relations IN EFFECT, as calculated fields and reports do;
  // a planned relation stays in view with its chip and is not counted there.
  // The mandatory hint below follows the backend's completeness rule instead
  // (#1429): a planned relation meets a required side, an ended one only once
  // the card itself has reached its End of Life.
  const endedCount = useMemo(
    () => allRels.filter((r) => relationLifecycleState(r.lifecycle, todayMs) === "ended").length,
    [allRels, todayMs],
  );
  const rels = useMemo(
    () =>
      showEnded
        ? allRels
        : allRels.filter((r) => relationLifecycleState(r.lifecycle, todayMs) !== "ended"),
    [allRels, showEnded, todayMs],
  );
  const cardRetired = isRetiredByDate(cardLifecycle ?? undefined, todayMs);
  const countInEffect = (list: Relation[]) =>
    list.filter((r) => relationLifecycleState(r.lifecycle, todayMs) === "inEffect").length;

  const rtHasAttributes = hasEditableRelationAttributes(rt);

  const otherTypeKey = isSource ? rt.target_type_key : rt.source_type_key;
  const otherType = getType(otherTypeKey);
  const verb = isSource ? relLabel(rt) : relLabel(rt, true);

  // Subtype grouping (#792): group the related cards by the target card
  // type's subtype when the section is large and diverse enough to benefit.
  // Only applies on the flat-list path — flowDirection types keep their
  // Provider/Consumer buckets (see below).
  const subtypeDefs = useMemo<SubtypeDef[]>(() => otherType?.subtypes ?? [], [otherType]);
  const subtypeBuckets = useMemo(
    () =>
      bucketRelationsBySubtype(
        rels,
        fsId,
        subtypeDefs.map((s) => s.key),
        i18n.language,
      ),
    [rels, fsId, subtypeDefs, i18n.language],
  );
  const canGroupBySubtype = shouldGroupBySubtype(subtypeBuckets, rels.length);
  // The manual toggle is offered whenever the type has subtypes and at least
  // two are actually present, even below the auto-group threshold.
  const realSubtypeBucketCount = subtypeBuckets.filter((b) => !b.isNoSubtype).length;
  const canToggleGrouping = subtypeDefs.length > 0 && realSubtypeBucketCount >= 2;
  const { grouped, toggleGrouped } = useSubtypeGrouping(canGroupBySubtype);
  const buckets = useCollapsedBuckets();

  const handleDelete = async (relId: string) => {
    try {
      setDeleteError("");
      await trackOwnWrite(() => api.delete(`/relations/${relId}`));
      onReload();
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : t("common:errors.generic"));
    }
  };

  const openAttrs = (event: React.MouseEvent<HTMLElement>, rel: Relation) => {
    event.stopPropagation();
    setAttrsAnchor(event.currentTarget);
    setAttrsRelation(rel);
  };
  const closeAttrs = () => {
    setAttrsAnchor(null);
    setAttrsRelation(null);
  };
  const openLifecycle = (event: React.MouseEvent<HTMLElement>, rel: Relation) => {
    event.stopPropagation();
    setLifecycleAnchor(event.currentTarget);
    setLifecycleRelation(rel);
  };
  const closeLifecycle = () => {
    setLifecycleAnchor(null);
    setLifecycleRelation(null);
  };

  // Bucket relations by role when the relation type carries a
  // `flowDirection` attribute. We surface Provider / Consumer roles
  // because the EA convention for an Interface is to have two roles:
  // a Provider and a Consumer (bidirectional apps act as both).
  const hasFlowDirection = (rt.attributes_schema ?? []).some((f) => f.key === "flowDirection");
  const readFlow = (r: Relation): string | undefined => {
    const v = (r.attributes as RelationAttributes | undefined)?.flowDirection;
    return typeof v === "string" ? v : undefined;
  };
  const providerRels = hasFlowDirection
    ? rels.filter((r) => {
        const v = readFlow(r);
        return v === "forward" || v === "bidirectional";
      })
    : [];
  const consumerRels = hasFlowDirection
    ? rels.filter((r) => {
        const v = readFlow(r);
        return v === "reverse" || v === "bidirectional";
      })
    : [];
  const unspecifiedRels = hasFlowDirection ? rels.filter((r) => !readFlow(r)) : [];

  const otherTypeLabel = typeLabel(otherType) || otherTypeKey;

  const renderRow = (r: Relation) => {
    const other = r.source_id === fsId ? r.target : r.source;
    const oType = getType(other?.type ?? "");
    // Several relation types may connect the same two cards, and each one is
    // its own group — so without this the two rows for one card read as two
    // unrelated cards under two near-identical headers. Verbs joined with
    // " / ", the convention `mergeRelLabel` documents for a merged edge.
    const alsoVerbs = other
      ? (multiLinked?.get(other.id) ?? [])
          // Same type on the OTHER side still counts — that is the mutual
          // "A has site B / B has site A" pair a reader most needs told about.
          .filter((e) => !(e.key === rt.key && e.isSource === isSource))
          .map((e) => e.verb)
          .join(" / ")
      : "";
    const attrs = r.attributes as RelationAttributes | undefined;
    const flowBadge = flowDirectionBadge(rt, attrs);
    // Generic value badges for non-directional single-selects (e.g. usageType,
    // criticality) — a relation can carry several, so render one chip each.
    const attrBadges = relationAttributeBadges(rt, attrs);
    const attrSet = !!flowBadge || attrBadges.length > 0;
    const editTooltip = flowBadge
      ? t(FLOW_DIRECTION_TOOLTIP_KEYS[flowBadge.value])
      : attrBadges.length > 0
        ? attrBadges
            .map((b) =>
              // A flag has no option entity — its label IS the value, so
              // printing "field: value" would read "Create: Create".
              b.isFlag
                ? rl(b.fieldLabel, b.fieldTranslations)
                : `${rl(b.fieldLabel, b.fieldTranslations)}: ${rl(b.optionLabel, b.optionTranslations)}`,
            )
            .join(", ")
        : t("relations.editAttributes");
    const dated = hasLifecycleDates(r.lifecycle);
    const lifecycleTooltip = t(
      dated ? "relations.lifecycle.editDates" : "relations.lifecycle.setDates",
    );
    const ended = relationLifecycleState(r.lifecycle, todayMs) === "ended";
    return (
      <ListItem
        key={r.id}
        data-ended={ended ? "true" : undefined}
        secondaryAction={
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
            <RelationPhaseChip lifecycle={r.lifecycle} todayMs={todayMs} />
            {attrBadges.map((b) => (
              // The shared pill, so this row and the Hierarchy section's link
              // type render identically — they are the same kind of value.
              <OptionChip
                key={b.fieldKey}
                dense
                option={{ key: b.optionKey, label: b.optionLabel, color: b.color }}
                label={rl(b.optionLabel, b.optionTranslations)}
              />
            ))}
            {rtHasAttributes && canManageRelations && (
              <Tooltip title={editTooltip}>
                <IconButton
                  size="small"
                  onClick={(e) => openAttrs(e, r)}
                  sx={{
                    color: attrSet ? "primary.main" : "text.disabled",
                    border: attrSet ? "none" : "1px dashed",
                    borderColor: "divider",
                    borderRadius: 1,
                    px: 0.5,
                  }}
                >
                  <MaterialSymbol
                    icon={flowBadge ? flowBadge.icon : "label"}
                    size={20}
                  />
                </IconButton>
              </Tooltip>
            )}
            {rt.lifecycle_enabled && canManageRelations && (
              <Tooltip title={lifecycleTooltip}>
                <IconButton
                  size="small"
                  aria-label={lifecycleTooltip}
                  onClick={(e) => openLifecycle(e, r)}
                  sx={{
                    color: dated ? "primary.main" : "text.disabled",
                    border: dated ? "none" : "1px dashed",
                    borderColor: "divider",
                    borderRadius: 1,
                    px: 0.5,
                  }}
                >
                  <MaterialSymbol icon="schedule" size={20} />
                </IconButton>
              </Tooltip>
            )}
            {canManageRelations && (
              <IconButton
                size="small"
                onClick={() => handleDelete(r.id)}
                aria-label={t("common:actions.remove")}
              >
                <MaterialSymbol icon="close" size={16} />
              </IconButton>
            )}
          </Box>
        }
        sx={{ py: 0.25, ...(ended ? { opacity: 0.7 } : null) }}
      >
        <ClickableCardName
          name={other?.name || t("relations.unknown")}
          to={other ? `/cards/${other.id}` : undefined}
          dotColor={oType?.color}
        />
        {alsoVerbs && (
          <Typography
            variant="caption"
            color="text.secondary"
            noWrap
            sx={{ ml: 1, minWidth: 0 }}
          >
            {t("relations.alsoLinked", { verbs: alsoVerbs })}
          </Typography>
        )}
      </ListItem>
    );
  };

  const renderBucket = (
    icon: string,
    headerKey: string,
    bucketRels: Relation[],
    showWhenEmpty: boolean,
  ) => {
    if (bucketRels.length === 0 && !showWhenEmpty) return null;
    return (
      <Box key={headerKey}>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.75,
            px: 1.5,
            py: 0.5,
            bgcolor: "background.default",
            borderTop: "1px solid",
            borderColor: "divider",
          }}
        >
          <MaterialSymbol icon={icon} size={16} />
          <Typography variant="caption" fontWeight={600} color="text.secondary">
            {t(headerKey, { type: otherTypeLabel })}
          </Typography>
          <Chip
            size="small"
            label={countInEffect(bucketRels)}
            variant="outlined"
            sx={{ height: 18, fontSize: "0.65rem" }}
          />
        </Box>
        {bucketRels.length > 0 ? (
          <List dense disablePadding sx={{ px: 0.5 }}>
            {bucketRels.map(renderRow)}
          </List>
        ) : (
          <Typography
            variant="caption"
            color="text.disabled"
            sx={{ px: 1.5, py: 0.5, fontStyle: "italic", display: "block" }}
          >
            {t("relations.role.emptyBucket")}
          </Typography>
        )}
      </Box>
    );
  };

  // Collapsible subtype group (#792). Header label resolves the whole
  // SubtypeDef (never the key — see useResolveLabel #661 caveat); the
  // trailing no-subtype bucket uses a dedicated i18n label.
  const renderSubtypeBucket = (bucket: SubtypeBucketData) => {
    const def = bucket.isNoSubtype
      ? undefined
      : subtypeDefs.find((s) => s.key === bucket.key);
    const label = bucket.isNoSubtype
      ? t("relations.subtype.noSubtype")
      : def
        ? subtypeLabel(def)
        : bucket.key;
    return (
      <SubtypeBucket
        key={bucket.key}
        label={label}
        isNoSubtype={bucket.isNoSubtype}
        count={countInEffect(bucket.rels)}
        open={buckets.isOpen(bucket.key)}
        onToggle={() => buckets.toggle(bucket.key)}
      >
        <List dense disablePadding sx={{ px: 0.5 }}>
          {bucket.rels.map(renderRow)}
        </List>
      </SubtypeBucket>
    );
  };

  return (
    <Box
      id={relationGroupAnchor(rt.key, isSource ? "source" : "target")}
      sx={{
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1,
        overflow: "hidden",
        mb: 1.5,
        scrollMarginTop: SECTION_SCROLL_MARGIN,
      }}
    >
      {/* Group header */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          px: 1.5,
          py: 1,
          bgcolor: "action.hover",
          borderBottom: rels.length > 0 ? "1px solid" : "none",
          borderColor: "divider",
        }}
      >
        {otherType && (
          <Box sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: otherType.color, flexShrink: 0 }} />
        )}
        <Typography variant="subtitle2" fontWeight={600} sx={{ flex: 1 }}>
          {verb}
          {otherType && (
            <Typography component="span" variant="subtitle2" color="text.secondary" sx={{ ml: 0.5 }}>
              {typeLabel(otherType)}
            </Typography>
          )}
        </Typography>
        {mandatory && (
          <Chip
            size="small"
            label={t("relations.required")}
            color="warning"
            variant="outlined"
            sx={{ height: 20, fontSize: "0.65rem" }}
          />
        )}
        <Chip
          size="small"
          label={rt.cardinality}
          variant="outlined"
          sx={{ height: 20, fontSize: "0.65rem" }}
        />
        {/* Descendant roll-up (#863): one chip, full list in a drawer. Hidden
            entirely at 0 so leaf cards look exactly as they did before.
            Deliberately text-only — this header row already carries the
            subtype-grouping toggle, whose icon is `account_tree`, and the
            label says everything a glyph would. The info colour is what
            separates it from the neutral cardinality chip beside it. */}
        {rollupCount > 0 && (
          <Tooltip title={t("relations.rollup.chipTooltip")}>
            <Chip
              size="small"
              label={t("relations.rollup.chip", { count: rollupCount })}
              variant="outlined"
              color="info"
              onClick={() => setRollupOpen(true)}
              sx={{ height: 20, fontSize: "0.65rem", cursor: "pointer" }}
            />
          </Tooltip>
        )}
        {!hasFlowDirection && canToggleGrouping && (
          <Tooltip
            title={t(
              grouped ? "relations.subtype.ungroupTooltip" : "relations.subtype.groupTooltip",
            )}
          >
            <IconButton
              size="small"
              onClick={toggleGrouped}
              color={grouped ? "primary" : "default"}
            >
              <MaterialSymbol
                icon={grouped ? "format_list_bulleted" : "account_tree"}
                size={18}
              />
            </IconButton>
          </Tooltip>
        )}
        {/* The verb too: two sides of a self-referencing type are two adjacent
            groups of the same card type, and "Add Organization" alone would
            name both. Same shape as the dialog's title. */}
        {canManageRelations && (
          <Tooltip title={t("relations.addSpecific", {
            type: `${typeLabel(otherType) || otherTypeKey} · ${verb}`,
          })}>
            <IconButton size="small" onClick={onRequestAdd} color="primary">
              <MaterialSymbol icon="add" size={18} />
            </IconButton>
          </Tooltip>
        )}
      </Box>

      {deleteError && (
        // Stryker disable next-line ObjectLiteral: spacing is presentation
        <Alert severity="error" onClose={() => setDeleteError("")} sx={{ m: 1 }}>
          {deleteError}
        </Alert>
      )}

      {/* Related cards list — bucketed by role when the relation type
          carries flowDirection, grouped by subtype when toggled/auto, else
          a flat list. */}
      {rels.length > 0 && !hasFlowDirection && grouped && canToggleGrouping && (
        <Box>{subtypeBuckets.map(renderSubtypeBucket)}</Box>
      )}
      {rels.length > 0 && !hasFlowDirection && !(grouped && canToggleGrouping) && (
        <List dense disablePadding sx={{ px: 0.5 }}>
          {rels.map(renderRow)}
        </List>
      )}
      {hasFlowDirection && rels.length > 0 && (
        <>
          {renderBucket(
            "arrow_forward",
            isSource ? "relations.role.providedHeader" : "relations.role.providerHeader",
            providerRels,
            true,
          )}
          {renderBucket(
            "arrow_back",
            isSource ? "relations.role.consumedHeader" : "relations.role.consumerHeader",
            consumerRels,
            true,
          )}
          {renderBucket(
            "help_outline",
            "relations.role.unspecifiedHeader",
            unspecifiedRels,
            false,
          )}
        </>
      )}

      {rollupCount > 0 && (
        <DescendantRelationsDrawer
          open={rollupOpen}
          onClose={() => setRollupOpen(false)}
          cardId={fsId}
          rt={rt}
          isSource={isSource}
        />
      )}

      {/* Ended relations, tucked away. One toggle per group, whichever of the
          render paths above listed the rows. */}
      {endedCount > 0 && (
        <Box sx={{ px: 1.5, py: 0.5, borderTop: "1px solid", borderColor: "divider" }}>
          <Button
            size="small"
            color="inherit"
            onClick={() => setShowEnded((v) => !v)}
            startIcon={
              <MaterialSymbol icon={showEnded ? "expand_less" : "expand_more"} size={16} />
            }
            sx={{ color: "text.secondary" }}
          >
            {showEnded
              ? t("relations.hideEnded")
              : t("relations.showEnded", { count: endedCount })}
          </Button>
        </Box>
      )}

      {rt.lifecycle_enabled && canManageRelations && lifecycleRelation && (
        <RelationLifecyclePopover
          anchorEl={lifecycleAnchor}
          open={Boolean(lifecycleAnchor)}
          onClose={closeLifecycle}
          relation={lifecycleRelation}
          onSaved={onRelationLifecycleUpdated ?? onRelationUpdated}
        />
      )}

      {rtHasAttributes && attrsRelation && (
        <RelationAttrsPopover
          anchorEl={attrsAnchor}
          open={Boolean(attrsAnchor)}
          onClose={closeAttrs}
          rt={rt}
          relation={attrsRelation}
          onSaved={onRelationUpdated}
        />
      )}

      {/* Empty state for mandatory/visible relations */}
      {allRels.length === 0 && (
        <Box sx={{ px: 1.5, py: 1 }}>
          <Typography variant="body2" color="text.secondary" sx={{ fontStyle: "italic" }}>
            {mandatory ? t("relations.emptyMandatory") : t("relations.emptyVisible")}
          </Typography>
        </Box>
      )}
      {/* A required side whose relations have all ended is unmet on a card
          still in use — the completeness score says so, and so does this. A
          planned relation meets it, as it does for approval and the score,
          and so does an ended one once the card has reached its End of Life. */}
      {allRels.length > 0 && endedCount === allRels.length && mandatory && !cardRetired && (
        <Box sx={{ px: 1.5, py: 1 }}>
          <Typography variant="body2" color="warning.main" sx={{ fontStyle: "italic" }}>
            {t("relations.allEndedMandatory")}
          </Typography>
        </Box>
      )}
    </Box>
  );
}

// ── Section: Relations (with CRUD) ──────────────────────────────
function RelationsSection({
  fsId,
  cardTypeKey,
  cardSubtype = null,
  refreshKey = 0,
  canManageRelations = true,
  initialExpanded = false,
  onCardUpdate,
  expandOn,
  editOn,
  cardLifecycle,
}: {
  fsId: string;
  cardTypeKey: string;
  /** The card's subtype: a mandatory side it lists in `optional_relations`
   *  (#1296) is not required on this card, exactly as the backend's approval
   *  gate and data-quality score read it. */
  cardSubtype?: string | null;
  refreshKey?: number;
  canManageRelations?: boolean;
  initialExpanded?: boolean;
  /** Re-fetch the card itself. A mandatory relation is a data-quality slot,
   *  so adding or removing one moves the score in the header pill — which the
   *  section's own relation reload cannot refresh. */
  onCardUpdate?: () => void;
  /** A new value expands the section (a data-quality jump). */
  expandOn?: number;
  /** A data-quality jump: open the Add dialog for its relation type and side. */
  editOn?: SectionEditRequest;
  /** The card's own lifecycle. A required side whose relations have all
   *  ended is met once this card has reached its End of Life, as the backend's
   *  approval gate and data-quality score read it. Absent: a card still in use. */
  cardLifecycle?: Lifecycle | null;
}) {
  const { t, i18n } = useTranslation(["cards", "common"]);
  const typeLabel = useTypeLabel();
  const relLabel = useRelationLabel();
  const [rawRelations, setRawRelations] = useState<Relation[]>([]);
  const { types: allTypes, relationTypes, getType } = useMetamodel();
  // A relation type whose other end the user may not see gets no group at
  // all — no empty section, no Add button, no mandatory warning. `getType`
  // stays unfiltered: this card itself may be of a type the user can only
  // open through a stakeholder role.
  const authUser = useOptionalAuthUser();
  const visibleTypeKeys = useMemo(
    () => new Set(readableCardTypes(allTypes, authUser, "module").map((t) => t.key)),
    [allTypes, authUser],
  );

  // The single add surface: a dialog, opened either from a group's `+` (with
  // that relation type pre-selected) or from the section's Add button.
  const [addOpen, setAddOpen] = useState(false);
  // One object, not two states: the dialog must never see one side's type
  // with the other side's direction between renders.
  const [addSide, setAddSide] = useState<RelationSide<RelationType> | null>(null);
  // Relation types with no group of their own are reached through a menu on
  // the section button — the dialog itself carries no type selector.
  const [addMenuAnchor, setAddMenuAnchor] = useState<HTMLElement | null>(null);

  // A failed load hides the groups: their empty hints and the header count
  // would describe a list the section never received.
  const [loadError, setLoadError] = useState("");
  // Nor is there a count to show before the first load has landed.
  const [loaded, setLoaded] = useState(false);
  // Through the request hook, like the other sections' loads: a reload after a
  // write that lands late must not overwrite the list a newer one fetched.
  const listRequest = useLatestRequest();
  // What the list now shows, for the card page's live-update toast.
  const reportList = useReportLiveList();
  // `trigger`: the refresh key this load was started for — only the refresh
  // effect passes one (a button's click event is not a key).
  const load = useCallback(
    (trigger?: unknown) =>
      listRequest.run(async ({ signal, isCurrent }) => {
        try {
          // Stryker disable next-line ObjectLiteral: the signal only cancels the request on the wire; the stale-reply guard, which is what the tests pin, is isCurrent()
          const rows = await api.get<Relation[]>(`/relations?card_id=${fsId}`, { signal });
          if (!isCurrent()) return;
          setRawRelations(rows);
          setLoadError("");
          setLoaded(true);
          reportList(
            "relations",
            relationListSignature(rows),
            typeof trigger === "number" ? trigger : undefined,
          );
        } catch (e) {
          if (!isCurrent() || isAbortError(e)) return;
          setLoadError(e instanceof Error ? e.message : t("common:errors.generic"));
        }
      }),
    [listRequest, fsId, t, reportList],
  );

  /** Reload the relation list *and* the card, after a relation mutation. */
  const reloadAll = useCallback(() => {
    load();
    onCardUpdate?.();
  }, [load, onCardUpdate]);

  useEffect(() => {
    void load(refreshKey);
  }, [load, refreshKey]);

  // Every change of the list on screen — an optimistic add or remove, an
  // attribute or date edited in place — is the page's new baseline, so a later
  // reload is compared with what the viewer actually sees.
  useEffect(() => {
    if (loaded) reportList("relations", relationListSignature(rawRelations));
  }, [loaded, rawRelations, reportList]);

  // Sort once, here, rather than at each of the three render paths (flat list,
  // subtype buckets, flowDirection buckets) — `Array.prototype.filter` keeps
  // order, so every downstream grouping inherits it (discussion #918).
  const relations = useMemo(
    () => sortRelationsByName(rawRelations, fsId, i18n.language),
    [rawRelations, fsId, i18n.language],
  );

  // Descendant relation roll-up (#863). Only hierarchical types can have
  // descendants at all, and the fetch is deferred until the section is
  // actually expanded — a collapsed Relations section costs nothing, and a
  // leaf card gets one cheap query that returns [].
  // The accordion is controlled (so the roll-up fetch can be deferred until it
  // opens), and `useSyncedExpanded` re-syncs when `initialExpanded` changes —
  // the metamodel's section_config arrives asynchronously, so a config that
  // lands after mount still opens the section.
  const [expanded, setExpanded] = useSyncedExpanded(initialExpanded, expandOn);
  const [rollup, setRollup] = useState<Record<string, number>>({});
  const isHierarchical = getType(cardTypeKey)?.has_hierarchy ?? false;

  useEffect(() => {
    if (!expanded || !isHierarchical) return;
    let cancelled = false;
    api
      .get<DescendantRelationSummaryEntry[]>(`/cards/${fsId}/descendant-relations/summary`)
      .then((entries) => {
        if (cancelled) return;
        const next: Record<string, number> = {};
        // Keyed per side: a self-referencing type rolls up twice.
        for (const e of entries) next[`${e.relation_type_key}::${e.direction}`] = e.count;
        setRollup(next);
      })
      // A roll-up failure must never break the Relations section — the chip
      // simply doesn't appear.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [expanded, isHierarchical, fsId, refreshKey]);

  // Optimistic append. `POST /relations` returns the row with its `source` /
  // `target` refs eagerly loaded, so it renders identically to a refetched one
  // — 19 rapid-fire adds cost 19 POSTs and one reconcile GET instead of 19
  // full relation refetches (#918).
  //
  // The id guard is required, not defensive: `POST /relations` is idempotent
  // on (type, source, target) and returns the *existing* row (#905), so a
  // stale exclusion would otherwise produce a duplicate React key.
  const handleRelationAdded = useCallback((created: Relation) => {
    setRawRelations((prev) => (prev.some((r) => r.id === created.id) ? prev : [...prev, created]));
  }, []);

  /** Undoing an add from its chip — drop the row without a full refetch. */
  const handleRelationRemoved = useCallback((relId: string) => {
    setRawRelations((prev) => prev.filter((r) => r.id !== relId));
  }, []);

  const handleRelationUpdated = useCallback((updated: Relation) => {
    // Only overlay the mutable fields the PATCH response actually updates.
    // Spreading `updated` wholesale risks clobbering the eagerly-loaded
    // `source`/`target` card refs if the PATCH response ever returns them
    // shallower than the GET (we've seen rows render as "Unknown" after
    // editing direction). The id-keyed merge here keeps the existing refs.
    setRawRelations((prev) =>
      prev.map((r) =>
        r.id === updated.id
          ? {
              ...r,
              attributes: updated.attributes,
              description: updated.description,
              // A response without the key (an older backend) keeps the row's dates.
              lifecycle: updated.lifecycle ?? r.lifecycle,
            }
          : r,
      ),
    );
  }, []);

  // All relevant (non-hidden) relation types for this card type
  // Successor relations are excluded — they are handled by SuccessorsSection
  // Hide only each card type's ONE lineage relation (owned by SuccessorsSection),
  // not every key that happens to end in "Successor" — any other self-pair type is
  // an ordinary relation and belongs here.
  const successorKeys = useMemo(() => successorRelationKeys(relationTypes), [relationTypes]);
  // Ordered so every group pointing at the same card type is contiguous:
  // several relation types may share an ordered pair (an Organization that
  // *owns* an Application and one that *uses* it) and `sort_order` is flat, so
  // otherwise the two groups for one pair can land at opposite ends of the
  // section. Sorting here is what fixes all three consumers below — the
  // displayed groups, the hidden-but-populated block, and the Add menu.
  const relevantRTs = useMemo(
    () =>
      orderRelationTypesByOtherEnd(
        relationTypes.filter(
          (rt) =>
            !rt.is_hidden &&
            !successorKeys.has(rt.key) &&
            (rt.source_type_key === cardTypeKey || rt.target_type_key === cardTypeKey) &&
            visibleTypeKeys.has(
              rt.source_type_key === cardTypeKey ? rt.target_type_key : rt.source_type_key,
            ),
        ),
        cardTypeKey,
      ),
    [relationTypes, successorKeys, cardTypeKey, visibleTypeKeys],
  );

  // Cards this card reaches through MORE THAN ONE relation type. Each type is
  // its own group, so adjacency alone does not tell the reader that the CRM
  // under "owns" and the CRM under "uses" are the same card — the row caption
  // does. Direction is read per row (`r.source_id === fsId`), never off the
  // type's static side flag, or a self-referencing type labels the wrong verb.
  const multiLinked = useMemo<MultiLinkedMap>(() => {
    // Keyed off `relevantRTs`, not every relation type: a caption must only
    // ever name a verb the reader can actually go and look at, and those are
    // exactly the types that get a group.
    const byKey = new Map(relevantRTs.map((rt) => [rt.key, rt]));
    const byCard: MultiLinkedMap = new Map();
    for (const r of relations) {
      const other = otherEnd(r, fsId);
      const rt = byKey.get(r.type);
      if (!other || !rt) continue;
      const isSource = r.source_id === fsId;
      const entry = { key: rt.key, isSource, verb: relLabel(rt, !isSource) };
      const list = byCard.get(other.id);
      if (!list) byCard.set(other.id, [entry]);
      else if (!list.some((e) => e.key === entry.key && e.isSource === entry.isSource)) {
        list.push(entry);
      }
    }
    for (const [id, list] of byCard) if (list.length < 2) byCard.delete(id);
    return byCard;
  }, [relations, relevantRTs, fsId, relLabel]);

  // A group is one SIDE of a relation type. A cross-type rt has one; a
  // self-referencing rt has two — "has site" and "is site of" — each with its
  // own rows, verb, flags and add button. Computed once so the displayed
  // groups, the hidden-but-populated block and the Add menu cannot disagree.
  const sides = useMemo(() => expandSides(relevantRTs, cardTypeKey), [relevantRTs, cardTypeKey]);

  // Sides this card's subtype does not need (#1296). They lose the Required
  // chip and the "this relation is required" hint, and a side that is only
  // shown because it is mandatory drops to the Add menu like any optional one.
  const cardTypeConfig = getType(cardTypeKey);
  const optionalSides = useMemo(
    () => subtypeOptionalSides(cardTypeConfig, cardSubtype),
    [cardTypeConfig, cardSubtype],
  );

  // Displayed groups: visible=true OR mandatory=true, on that side.
  const displayedGroups = useMemo(() => {
    return sides
      .map(({ rt, isSource }) => {
        const { visible, mandatory } = effectiveSideFlags(rt, isSource, optionalSides);
        const rels = relations.filter((r) => onSide(r, rt.key, fsId, isSource));
        return { rt, isSource, visible, mandatory, rels };
      })
      .filter(({ visible, mandatory }) => visible || mandatory);
  }, [sides, relations, fsId, optionalSides]);

  // Sides with no group of their own (reached via the section's Add menu, and
  // rendered below only while they hold data).
  const hiddenSides = useMemo(
    () =>
      sides.filter(({ rt, isSource }) => {
        const { visible, mandatory } = effectiveSideFlags(rt, isSource, optionalSides);
        return !visible && !mandatory;
      }),
    [sides, optionalSides],
  );

  const openAddDialog = (side: RelationSide<RelationType>) => {
    setAddSide(side);
    setAddMenuAnchor(null);
    setAddOpen(true);
  };

  // A data-quality jump opens the Add dialog its group's `+` opens, once the
  // relations and the relation types are in. A side this card does not have
  // (the metamodel changed since the score) leaves the jump an expand only.
  useEditRequest(editOn, canManageRelations && loaded && sides.length > 0, ({ relation }) => {
    const side = sides.find(
      ({ rt, isSource }) => rt.key === relation?.type && isSource === (relation.side === "source"),
    );
    if (side) openAddDialog(side);
  });

  const handleAddClosed = (addedCount: number) => {
    setAddOpen(false);
    // One reconcile per batch rather than per add: picks up what the client
    // can't see (calculated fields, relation-attribute defaults).
    if (addedCount > 0) reloadAll();
  };

  // Read once per render, so every group and row classifies against one day.
  const todayMs = todayLifecycleMs();

  // A relation's dates move what the card's data-quality score counts (a
  // mandatory side whose relations have all ended is unmet while the card is
  // in use), so a date save refreshes the card as well as merging the row.
  const handleRelationLifecycleUpdated = useCallback(
    (updated: Relation) => {
      handleRelationUpdated(updated);
      onCardUpdate?.();
    },
    [handleRelationUpdated, onCardUpdate],
  );

  // The header counts what counts: relations in effect today, as the backend's
  // relation summary does. Planned and ended rows stay listed below.
  const totalRelations = relations.length;
  const inEffectTotal = relations.filter(
    (r) => relationLifecycleState(r.lifecycle, todayMs) === "inEffect",
  ).length;

  return (
    <Accordion
      id={sectionAnchor("relations")}
      expanded={expanded}
      onChange={(_, v) => setExpanded(v)}
      disableGutters
      sx={{ scrollMarginTop: SECTION_SCROLL_MARGIN }}
    >
      <AccordionSummary expandIcon={<MaterialSymbol icon="expand_more" size={20} />}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, flex: 1 }}>
          <MaterialSymbol icon="hub" size={20} />
          <Typography fontWeight={600}>{t("relations.title")}</Typography>
          {loaded && !loadError && (
            // Stryker disable next-line all: the chip's spacing and size are presentation
            <Chip size="small" label={inEffectTotal} sx={{ ml: 1, height: 20, fontSize: "0.7rem" }} />
          )}
        </Box>
      </AccordionSummary>
      <AccordionDetails>
        {loadError && (
          <Alert
            severity="error"
            action={
              <Button color="inherit" size="small" onClick={load}>
                {t("common:actions.retry")}
              </Button>
            }
          >
            {loadError}
          </Alert>
        )}

        {/* Displayed relation type groups */}
        {!loadError && displayedGroups.map(({ rt, isSource, mandatory, rels }) => (
          <RelationGroup
            key={sideKey(rt, isSource)}
            rt={rt}
            isSource={isSource}
            mandatory={mandatory}
            rels={rels}
            fsId={fsId}
            canManageRelations={canManageRelations}
            onReload={reloadAll}
            onRequestAdd={() => openAddDialog({ rt, isSource })}
            onRelationUpdated={handleRelationUpdated}
            onRelationLifecycleUpdated={handleRelationLifecycleUpdated}
            todayMs={todayMs}
            cardLifecycle={cardLifecycle}
            rollupCount={rollup[`${rt.key}::${isSource ? "outgoing" : "incoming"}`] ?? 0}
            multiLinked={multiLinked}
          />
        ))}

        {/* Sides with data that have no displayed group of their own */}
        {!loadError && hiddenSides.map(({ rt, isSource }) => {
          const rels = relations.filter((r) => onSide(r, rt.key, fsId, isSource));
          if (rels.length === 0) return null;
          return (
            <RelationGroup
              key={sideKey(rt, isSource)}
              rt={rt}
              isSource={isSource}
              mandatory={false}
              rels={rels}
              fsId={fsId}
              canManageRelations={canManageRelations}
              onReload={reloadAll}
              onRequestAdd={() => openAddDialog({ rt, isSource })}
              onRelationUpdated={handleRelationUpdated}
              onRelationLifecycleUpdated={handleRelationLifecycleUpdated}
              todayMs={todayMs}
              multiLinked={multiLinked}
            />
          );
        })}

        {/* Empty state when nothing is displayed at all */}
        {!loadError && displayedGroups.length === 0 && totalRelations === 0 && (
          <Typography color="text.secondary" variant="body2" sx={{ mb: 1 }}>
            {t("relations.empty")}
          </Typography>
        )}

        {/* Relation types with no group of their own have no `+` to click, so
            they are reached from here: pick the type, then the same dialog. */}
        {!loadError && canManageRelations && hiddenSides.length > 0 && (
          <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 1 }}>
            <Button
              size="small"
              variant="outlined"
              startIcon={<MaterialSymbol icon="add_link" size={16} />}
              onClick={(e) => setAddMenuAnchor(e.currentTarget)}
            >
              {t("relations.add")}
            </Button>
            <Menu
              anchorEl={addMenuAnchor}
              open={Boolean(addMenuAnchor)}
              onClose={() => setAddMenuAnchor(null)}
            >
              {hiddenSides.map(({ rt, isSource }) => {
                const otherKey = isSource ? rt.target_type_key : rt.source_type_key;
                return (
                  <MenuItem
                    key={sideKey(rt, isSource)}
                    onClick={() => openAddDialog({ rt, isSource })}
                  >
                    {typeLabel(getType(otherKey)) || otherKey} —{" "}
                    {isSource ? relLabel(rt) : relLabel(rt, true)}
                  </MenuItem>
                );
              })}
            </Menu>
          </Box>
        )}
      </AccordionDetails>

      {canManageRelations && (
        <AddRelationsDialog
          open={addOpen}
          onClose={handleAddClosed}
          fsId={fsId}
          cardTypeKey={cardTypeKey}
          relationType={addSide?.rt ?? null}
          isSource={addSide?.isSource ?? true}
          relations={relations}
          onAdded={handleRelationAdded}
          onRemoved={handleRelationRemoved}
          onUpdated={handleRelationUpdated}
        />
      )}
    </Accordion>
  );
}

export default RelationsSection;
