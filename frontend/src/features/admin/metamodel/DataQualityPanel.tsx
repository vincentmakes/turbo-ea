import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import FormControlLabel from "@mui/material/FormControlLabel";
import InputAdornment from "@mui/material/InputAdornment";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import Tooltip from "@mui/material/Tooltip";
import { api } from "@/api/client";
import { useResolveLabel, useFieldLabel } from "@/hooks/useResolveLabel";
import type { CardType, DataQualityConfig, RequiredBuiltin, SectionConfigReserved } from "@/types";
import { customSectionsOf, makeSectionConfigReader } from "@/features/cards/sectionConfig";
import {
  REQUIRED_BUILTINS,
  requiredBuiltinBlock,
  requiredBuiltinsOf,
  withRequiredBuiltin,
  type RequiredBuiltinBlock,
} from "@/lib/requiredBuiltins";
import ImportanceSlider, { useTierColor, weightToTier } from "./ImportanceSlider";
import { alpha } from "@mui/material/styles";

interface Factor {
  id: string;
  label: string;
  weight: number; // effective weight (default 1)
  set: (weight: number) => void;
}

interface DataQualityPanelProps {
  cardType: CardType;
  onRefresh: () => void;
}

const BUILT_IN_BUCKETS = ["description", "lifecycle", "relations", "tags", "stakeholders"] as const;

/** The minimum data quality a newly switched-on approval requirement starts at. */
const DEFAULT_APPROVAL_MIN = 70;

/** The approval minimum typed in the panel, or null when it is not a whole
 * number from 1 to 100 (the server refuses anything else). The text comes from
 * a number input, whose value the browser has already sanitised (no spaces). */
function parseApprovalMin(text: string): number | null {
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 && n <= 100 ? n : null;
}

export default function DataQualityPanel({ cardType, onRefresh }: DataQualityPanelProps) {
  const { t } = useTranslation(["admin", "common"]);
  const rl = useResolveLabel();
  const fieldLabel = useFieldLabel();
  const tierColor = useTierColor();

  const secCfg = (cardType.section_config || {}) as Record<string, unknown> &
    SectionConfigReserved;
  const dqConfig: DataQualityConfig = secCfg.__dataQuality || {};
  // The mandatory built-in attributes (#1527), read as the scorer reads them.
  const required = requiredBuiltinsOf(secCfg);
  // The card page's own "hidden" rule, so a switch is disabled exactly when
  // the card hides the section it would require.
  const sectionHidden = makeSectionConfigReader(
    cardType.section_config,
    customSectionsOf(cardType.fields_schema),
  ).hidden;
  const hasSubtypes = (cardType.subtypes?.length ?? 0) > 0;

  // A weight change re-scores every card of the type on the server, which can
  // take a moment on a large landscape. While it is in flight the panel says
  // so and locks its sliders, so a second change cannot start from the now
  // stale copy of the type (the ref is the guard; a commit can land before
  // the re-render). A failure is shown here and the sliders are remounted so
  // they snap back to the stored weights.
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  const patch = async (body: Record<string, unknown>) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      await api.patch(`/metamodel/types/${cardType.key}`, body);
      onRefresh();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : t("metamodel.typeDrawer.failedToSave"));
      setRevision((r) => r + 1);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const setBuiltin = (bucket: string, weight: number) =>
    patch({ section_config: { ...secCfg, __dataQuality: { ...dqConfig, [bucket]: weight } } });

  // Every other key of the section config is kept; the list is saved in
  // canonical order.
  const setRequired = (key: RequiredBuiltin, on: boolean) =>
    patch({ section_config: { ...secCfg, __required: withRequiredBuiltin(required, key, on) } });

  const setFieldWeight = (sectionIdx: number, fieldIdx: number, weight: number) =>
    patch({
      fields_schema: cardType.fields_schema.map((s, i) =>
        i !== sectionIdx
          ? s
          : { ...s, fields: s.fields.map((f, j) => (j !== fieldIdx ? f : { ...f, weight })) },
      ),
    });

  // ── Built-in factors ────────────────────────────────────────────────
  const builtInFactors: Factor[] = BUILT_IN_BUCKETS.map((bucket) => ({
    id: `builtin:${bucket}`,
    label: t(`metamodel.dataQuality.${bucket}`),
    weight: dqConfig[bucket] ?? 1,
    set: (w) => setBuiltin(bucket, w),
  }));

  // ── Field factors grouped by section ────────────────────────────────
  const fieldGroups = cardType.fields_schema.map((section, si) => ({
    label:
      section.section === "__description"
        ? t("metamodel.dataQuality.descriptionSection")
        : rl(section.section, section.translations),
    factors: section.fields.map(
      (f, fi): Factor => ({
        id: `${si}:${fi}`,
        label: fieldLabel(f),
        weight: f.weight ?? 1,
        set: (w) => setFieldWeight(si, fi, w),
      }),
    ),
  }));

  // ── Score composition (relative weight of every counted factor) ──────
  const counted = [
    ...builtInFactors,
    ...fieldGroups.flatMap((g) => g.factors),
  ].filter((f) => f.weight > 0);
  const totalWeight = counted.reduce((sum, f) => sum + f.weight, 0);

  const storedMin =
    typeof cardType.approval_min_data_quality === "number"
      ? cardType.approval_min_data_quality
      : null;

  return (
    <Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 0.5 }}>
        <Typography variant="subtitle1" fontWeight={700}>
          {t("metamodel.dataQuality.title")}
        </Typography>
        {saving && (
          <Box role="status" sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
            <CircularProgress size={14} />
            <Typography variant="caption" color="text.secondary">
              {t("metamodel.typeDrawer.saving")}
            </Typography>
          </Box>
        )}
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t("metamodel.dataQuality.subtitle")}
      </Typography>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Approval requirements (#1494) — each change is saved as soon as it is made.
          Both switches read the stored type, so a failed save needs no rollback. */}
      <Box
        data-testid="type-approval-requirements"
        // Stryker disable next-line ObjectLiteral,StringLiteral: presentation only
        sx={{ display: "flex", flexDirection: "column", gap: 1, mb: 3 }}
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
              checked={!!cardType.approval_requires_fields}
              disabled={saving}
              onChange={(e) => patch({ approval_requires_fields: e.target.checked })}
            />
          }
          label={t("metamodel.typeDrawer.approval.requiresFields")}
        />
        <FormControlLabel
          control={
            <Switch
              checked={storedMin !== null}
              disabled={saving}
              onChange={(e) =>
                patch({ approval_min_data_quality: e.target.checked ? DEFAULT_APPROVAL_MIN : null })
              }
            />
          }
          label={t("metamodel.typeDrawer.approval.minQuality")}
        />
        {storedMin !== null && (
          // Keyed on the stored minimum and the revision so the field re-seeds
          // from the type after a save lands or fails.
          <ApprovalMinField
            key={`${storedMin}:${revision}`}
            stored={storedMin}
            disabled={saving}
            onCommit={(n) => patch({ approval_min_data_quality: n })}
          />
        )}
      </Box>

      {/* Required built-in attributes (#1527) — saved as soon as switched, like
          the approval requirements above, and read from the stored type. */}
      <Box
        data-testid="type-required-builtins"
        // Stryker disable next-line ObjectLiteral,StringLiteral: presentation only
        sx={{ display: "flex", flexDirection: "column", gap: 1, mb: 3 }}
      >
        <Typography variant="subtitle2" fontWeight={700}>
          {t("metamodel.dataQuality.requiredBuiltins.title")}
        </Typography>
        <Typography
          variant="caption"
          color="text.secondary"
          // Stryker disable next-line ObjectLiteral,UnaryOperator: presentation only
          sx={{ mt: -0.5 }}
        >
          {t("metamodel.dataQuality.requiredBuiltins.help")}
        </Typography>
        {REQUIRED_BUILTINS.map((key) => (
          <RequiredBuiltinSwitch
            key={key}
            attribute={key}
            checked={required.includes(key)}
            saving={saving}
            block={requiredBuiltinBlock(key, { hasSubtypes, sectionHidden })}
            onChange={(on) => setRequired(key, on)}
          />
        ))}
      </Box>

      {/* Composition bar — each counted factor's share of the max score */}
      {totalWeight > 0 && (
        <Box sx={{ mb: 3 }}>
          <Typography variant="caption" color="text.secondary">
            {t("metamodel.dataQuality.composition")}
          </Typography>
          <Box
            sx={{
              display: "flex",
              height: 14,
              borderRadius: 1,
              overflow: "hidden",
              mt: 0.5,
              border: 1,
              borderColor: "divider",
            }}
          >
            {counted.map((f) => {
              const pct = (f.weight / totalWeight) * 100;
              return (
                <Tooltip key={f.id} title={`${f.label} — ${Math.round(pct)}%`}>
                  <Box
                    sx={{
                      width: `${pct}%`,
                      bgcolor: tierColor(weightToTier(f.weight)),
                      borderRight: (theme) => `1px solid ${alpha(theme.palette.common.white, 0.5)}`,
                    }}
                  />
                </Tooltip>
              );
            })}
          </Box>
        </Box>
      )}

      {/* Keyed on the revision so a failed save remounts the sliders onto the stored weights. */}
      <Box key={revision}>
        {/* Built-in factors */}
        <FactorGroup
          label={t("metamodel.dataQuality.builtInGroup")}
          factors={builtInFactors}
          disabled={saving}
        />

        {/* Field factors, grouped by section */}
        {fieldGroups.map(
          (g, i) =>
            g.factors.length > 0 && (
              <FactorGroup key={i} label={g.label} factors={g.factors} disabled={saving} />
            ),
        )}
      </Box>
    </Box>
  );
}

/** One mandatory built-in attribute's switch. A requirement that cannot apply
 * on the type can never be switched on, but one already stored as on can
 * always be switched off (so the admin need not un-hide a section, re-scoring
 * every card, just to clear it); either way a line under it says why. */
function RequiredBuiltinSwitch({
  attribute,
  checked,
  saving,
  block,
  onChange,
}: {
  attribute: RequiredBuiltin;
  checked: boolean;
  saving: boolean;
  block: RequiredBuiltinBlock | null;
  onChange: (on: boolean) => void;
}) {
  const { t } = useTranslation("admin");
  const hintId = useId();
  return (
    <Box data-testid={`required-builtin-${attribute}`}>
      <FormControlLabel
        control={
          <Switch
            checked={checked}
            disabled={saving || (block !== null && !checked)}
            onChange={(e) => {
              // An inapplicable requirement is never switched on, even by a
              // change event that reaches a disabled input.
              if (block !== null && e.target.checked) return;
              onChange(e.target.checked);
            }}
            inputProps={block ? { "aria-describedby": hintId } : undefined}
          />
        }
        label={t(`metamodel.dataQuality.requiredBuiltins.${attribute}`)}
      />
      {block && (
        <Typography
          id={hintId}
          variant="caption"
          color="text.secondary"
          component="div"
          // Stryker disable next-line ObjectLiteral: presentation only
          sx={{ ml: 6, mt: -0.75 }}
        >
          {t(`metamodel.dataQuality.requiredBuiltins.${block}`)}
        </Typography>
      )}
    </Box>
  );
}

/** The approval minimum score. It keeps its own text while being edited and
 * hands a valid, changed whole number to `onCommit` on blur or Enter; an
 * invalid text shows the error helper and is never sent. */
function ApprovalMinField({
  stored,
  disabled,
  onCommit,
}: {
  stored: number;
  disabled: boolean;
  onCommit: (n: number) => void;
}) {
  const { t } = useTranslation("admin");
  const [text, setText] = useState(String(stored));
  const parsed = parseApprovalMin(text);
  const invalid = parsed === null;

  const commit = () => {
    if (parsed !== null && parsed !== stored) onCommit(parsed);
  };

  return (
    <TextField
      size="small"
      type="number"
      label={t("metamodel.typeDrawer.approval.minQualityValue")}
      value={text}
      disabled={disabled}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
      }}
      error={invalid}
      helperText={
        invalid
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
  );
}

function FactorGroup({
  label,
  factors,
  disabled,
}: {
  label: string;
  factors: Factor[];
  disabled: boolean;
}) {
  return (
    <Box sx={{ mb: 2.5 }}>
      <Typography
        variant="overline"
        color="text.secondary"
        sx={{ display: "block", mb: 0.5, lineHeight: 1.6 }}
      >
        {label}
      </Typography>
      {factors.map((f) => (
        <Box
          key={f.id}
          sx={{
            display: "flex",
            flexDirection: { xs: "column", sm: "row" },
            alignItems: { xs: "stretch", sm: "center" },
            gap: { xs: 0.25, sm: 3 },
            py: { xs: 0.75, sm: 0.5 },
            px: 1,
            borderRadius: 1,
            "&:hover": { bgcolor: "action.hover" },
          }}
        >
          <Typography
            variant="body2"
            sx={{ width: { sm: 200 }, flexShrink: 0 }}
            noWrap
            title={f.label}
          >
            {f.label}
          </Typography>
          <Box sx={{ flex: 1, maxWidth: { sm: 380 }, minWidth: 0 }}>
            <ImportanceSlider value={f.weight} onChange={f.set} disabled={disabled} />
          </Box>
        </Box>
      ))}
    </Box>
  );
}
