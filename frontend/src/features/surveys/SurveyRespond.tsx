import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { DateField } from "@/components/DateField";
import { PercentageInput } from "@/components/PercentageInput";
import { BooleanField } from "@/components/BooleanField";
import { useNavigate, useParams } from "react-router";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import LinkifiedText from "@/components/LinkifiedText";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import Alert from "@mui/material/Alert";
import CircularProgress from "@mui/material/CircularProgress";
import TextField from "@mui/material/TextField";
import MenuItem from "@mui/material/MenuItem";
import Switch from "@mui/material/Switch";
import FormControlLabel from "@mui/material/FormControlLabel";
import Autocomplete from "@mui/material/Autocomplete";
import Link from "@mui/material/Link";
import IconButton from "@mui/material/IconButton";
import { useTheme } from "@mui/material/styles";
import { CARD_TYPE_COLORS, STATUS_CHIP_COLORS, brand } from "@/theme/tokens";
import {
  useResolveLabel,
  useResolveMetaLabel,
  useTypeLabel,
  useSubtypeLabel,
  useOptionLabel,
} from "@/hooks/useResolveLabel";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useSurveyFieldLabel } from "@/lib/surveyFieldLabel";
import HelpTip from "@/components/HelpTip";
import UserMultiSelect from "@/components/UserMultiSelect";
import CardDetailSidePanel from "@/components/CardDetailSidePanel";
import { useDateFormat } from "@/hooks/useDateFormat";
import { getPhaseLabels, lifecycleOrderIssues, type LifecyclePhase } from "@/lib/lifecyclePhases";
import Tooltip from "@mui/material/Tooltip";
import Divider from "@mui/material/Divider";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api } from "@/api/client";
import { usePageSubject } from "@/hooks/usePageTitle";
import { useAbortableEffect } from "@/hooks/useLatestRequest";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { ExtensionBoundary, useExtensionFieldTypes } from "@/lib/extensionHost";
import type { SurveyRespondForm, SurveyField, SurveyPersonRef } from "@/types";

type OptionLabelResolver = (key: string, translations?: Record<string, string>) => string;

interface RelationRef {
  id: string;
  name: string;
}

/** True when a value is a list of related-card references ({id, name}). */
function isRelationRefList(val: unknown): val is RelationRef[] {
  return (
    Array.isArray(val) &&
    val.every((v) => v !== null && typeof v === "object" && "id" in (v as object))
  );
}

/** True when a value is a list of people ({id, display_name}). */
function isPersonRefList(val: unknown): val is SurveyPersonRef[] {
  return (
    Array.isArray(val) &&
    val.every((v) => v !== null && typeof v === "object" && "id" in (v as object))
  );
}

/** The lifecycle the card would have if every lifecycle answer were applied:
 *  the card's stored phases, with each lifecycle field's proposed date (or its
 *  current one while it is confirmed or untouched) laid over them. The stored
 *  phases matter: a proposed Active after an existing, unsurveyed Phase Out is
 *  exactly the order problem the warning exists for. */
function proposedLifecycle(
  fields: (SurveyField & { current_value: unknown })[],
  responses: Record<string, { confirmed: boolean; new_value: unknown }>,
  stored: Record<string, string | null | undefined> = {},
): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const [phase, value] of Object.entries(stored)) {
    out[phase] = typeof value === "string" && value ? value : null;
  }
  for (const f of fields) {
    if (f.kind !== "lifecycle" || !f.phase) continue;
    const resp = responses[f.key];
    const value =
      resp && !resp.confirmed && resp.new_value !== null && resp.new_value !== undefined
        ? resp.new_value
        : f.current_value;
    out[f.phase] = typeof value === "string" && value ? value : null;
  }
  return out;
}

/** Resolve a value to its display label using field options when available. */
function formatValue(
  val: unknown,
  field?: SurveyField & { current_value?: unknown },
  t?: (key: string) => string,
  rl?: OptionLabelResolver,
): string {
  if (field?.kind === "stakeholder") {
    if (!isPersonRefList(val) || val.length === 0) return "—";
    return val.map((p) => p.display_name).join(", ");
  }
  if (field?.kind === "relation" || isRelationRefList(val)) {
    if (!isRelationRefList(val) || val.length === 0) return "—";
    return val.map((r) => r.name).join(", ");
  }
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "boolean") return val ? (t ? t("common:labels.yes") : "Yes") : (t ? t("common:labels.no") : "No");

  const opts = field?.options;
  if (opts && opts.length > 0) {
    const optLabel = (key: unknown) => {
      const opt = opts.find((o) => o.key === key);
      if (!opt) return String(key);
      return rl ? rl(opt.label || opt.key, opt.translations) : (opt.label ?? opt.key);
    };
    if (Array.isArray(val)) {
      return val.map(optLabel).join(", ");
    }
    return optLabel(val);
  }

  if (Array.isArray(val)) return val.join(", ");
  return String(val);
}

interface FieldResponse {
  confirmed: boolean;
  new_value: unknown;
}

/** Card-picker for a relation survey field: search cards of the related type
 * and edit the linked set. Manages its own debounced search + options. */
function RelationFieldEditor({
  relatedTypeKey,
  value,
  onChange,
  placeholder,
  chipColor,
}: {
  relatedTypeKey?: string;
  value: RelationRef[];
  onChange: (refs: RelationRef[]) => void;
  placeholder: string;
  chipColor?: { bg: string; fg: string };
}) {
  const [search, setSearch] = useState("");
  const [options, setOptions] = useState<RelationRef[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  // Load candidates as soon as the dropdown opens (empty query returns the
  // first cards of the related type) and refine as the user types — users
  // can't be expected to know linkable card names by heart.
  // `setLoading(true)` used to run outside the timer while `setLoading(false)`
  // ran inside it, so a cancelled timer left the spinner on forever. The
  // debounce window is now part of the loading state, and a superseded
  // response can no longer replace newer options (#882).
  const [debouncedSearch, searchPending] = useDebouncedValue(search, 250);
  useAbortableEffect(
    async ({ signal, isCurrent }) => {
      if (!relatedTypeKey || !open) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await api.get<{ items: RelationRef[] }>(
          `/cards?type=${encodeURIComponent(relatedTypeKey)}&search=${encodeURIComponent(debouncedSearch)}&page_size=20`,
          { signal },
        );
        if (!isCurrent()) return;
        setOptions(res.items.map((c) => ({ id: c.id, name: c.name })));
      } catch {
        // ignore — empty option list
      } finally {
        if (isCurrent()) setLoading(false);
      }
    },
    [debouncedSearch, relatedTypeKey, open],
  );

  const merged = useMemo(() => {
    const ids = new Set(options.map((o) => o.id));
    return [...options, ...value.filter((v) => !ids.has(v.id))];
  }, [options, value]);

  return (
    <Autocomplete
      multiple
      filterSelectedOptions
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      loading={loading || searchPending}
      options={merged}
      getOptionLabel={(o) => o.name}
      isOptionEqualToValue={(opt, val) => opt.id === val.id}
      value={value}
      inputValue={search}
      onInputChange={(_, val, reason) => {
        if (reason !== "reset") setSearch(val);
      }}
      onChange={(_, vals) => onChange(vals)}
      renderOption={(props, opt) => (
        <li {...props} key={opt.id}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            {chipColor && (
              <Box sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: chipColor.bg, flexShrink: 0 }} />
            )}
            <Typography variant="body2">{opt.name}</Typography>
          </Box>
        </li>
      )}
      renderInput={(params) => (
        <TextField
          {...params}
          size="small"
          placeholder={placeholder}
          slotProps={{
            input: {
              ...params.InputProps,
              endAdornment: (
                <>
                  {loading || searchPending ? <CircularProgress color="inherit" size={16} /> : null}
                  {params.InputProps.endAdornment}
                </>
              ),
            },
          }}
        />
      )}
      renderTags={(vals, getTagProps) =>
        vals.map((v, i) => (
          <Chip
            {...getTagProps({ index: i })}
            key={v.id}
            label={v.name}
            size="small"
            sx={
              chipColor
                ? { bgcolor: chipColor.bg, color: chipColor.fg, "& .MuiChip-deleteIcon": { color: chipColor.fg, opacity: 0.7 } }
                : undefined
            }
          />
        ))
      }
    />
  );
}

export default function SurveyRespond() {
  const { t, i18n } = useTranslation(["admin", "common"]);
  const extFieldTypes = useExtensionFieldTypes();
  const rl = useResolveLabel();
  const rml = useResolveMetaLabel();
  const typeLabel = useTypeLabel();
  const stLabel = useSubtypeLabel();
  const optLabel = useOptionLabel();
  const surveyFieldLabel = useSurveyFieldLabel();
  const { formatDate } = useDateFormat();
  const theme = useTheme();
  const { types } = useMetamodel();
  const { surveyId, cardId } = useParams<{ surveyId: string; cardId: string }>();

  // A relation field is scoped to ONE relation type, so its related cards are
  // all of that type's other end — colour the pills by that type's metamodel
  // colour and resolve its label for the "between X and Y" instruction. (Several
  // relation types may share a card-type pair; each is its own field.)
  const relatedTypeColor = (key?: string): { bg: string; fg: string } => {
    const bg = types.find((ct) => ct.key === key)?.color || theme.palette.grey[500];
    return { bg, fg: theme.palette.getContrastText(bg) };
  };
  const relatedTypeLabel = (key?: string): string => {
    const ct = types.find((c) => c.key === key);
    return ct ? typeLabel(ct) : key || "";
  };
  const navigate = useNavigate();

  const [form, setForm] = useState<SurveyRespondForm | null>(null);
  usePageSubject(form?.card.name);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // Field responses: {field_key: {confirmed: bool, new_value: any}}
  const [fieldResponses, setFieldResponses] = useState<Record<string, FieldResponse>>({});
  const [previewCardId, setPreviewCardId] = useState<string | null>(null);

  useEffect(() => {
    if (!surveyId || !cardId) return;
    const load = async () => {
      try {
        const data = await api.get<SurveyRespondForm>(
          `/surveys/${surveyId}/respond/${cardId}`,
        );
        // An empty body is "nothing to respond to", not a crash: leave
        // `form` null so the not-found copy renders.
        if (!data) return;
        setForm(data);

        // Initialize field responses based on action type
        const initial: Record<string, FieldResponse> = {};
        for (const field of data.fields) {
          const existing = data.existing_responses[field.key];
          if (existing) {
            // Restore previous answers
            initial[field.key] = {
              confirmed: existing.confirmed,
              new_value: existing.new_value,
            };
          } else if (field.action === "confirm") {
            // Confirm: default to confirmed (toggle on)
            initial[field.key] = { confirmed: true, new_value: null };
          } else {
            // Maintain: default to editing (show input immediately)
            initial[field.key] = { confirmed: false, new_value: null };
          }
        }
        setFieldResponses(initial);

        if (data.response_status === "completed") {
          setSubmitted(true);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : t("surveys.respond.error.loadFailed"));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [surveyId, cardId]);

  const setConfirmed = (key: string, confirmed: boolean) => {
    setFieldResponses((prev) => ({
      ...prev,
      [key]: { ...prev[key], confirmed, new_value: confirmed ? null : prev[key]?.new_value },
    }));
  };

  const setNewValue = (key: string, value: unknown) => {
    setFieldResponses((prev) => ({
      ...prev,
      [key]: { ...prev[key], new_value: value, confirmed: false },
    }));
  };

  const handleSubmit = async () => {
    if (!surveyId || !cardId) return;
    setSubmitting(true);
    setError("");
    try {
      // A number/cost box cleared on screen is stored as "" (see
      // renderFieldInput); the server expects null for "no value".
      const numericKeys = new Set(
        (form?.fields ?? [])
          .filter((f) => f.type === "number" || f.type === "cost")
          .map((f) => f.key),
      );
      const responses = Object.fromEntries(
        Object.entries(fieldResponses).map(([key, resp]) =>
          numericKeys.has(key) && resp.new_value === ""
            ? [key, { ...resp, new_value: null }]
            : [key, resp],
        ),
      );
      await api.post(`/surveys/${surveyId}/respond/${cardId}`, { responses });
      setSubmitted(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("surveys.respond.error.submitFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  // Advisory, as on the card: a phase dated after one that should follow it.
  const proposed = proposedLifecycle(form?.fields ?? [], fieldResponses, form?.card.lifecycle ?? {});
  const lifecycleIssues = lifecycleOrderIssues(proposed);
  const phaseLabels = getPhaseLabels(t);
  const lifecycleWarning = (phase?: LifecyclePhase) => {
    const later = phase ? lifecycleIssues[phase] : undefined;
    if (!later) return null;
    return t("cards:lifecycle.orderWarning", {
      phase: phaseLabels[later],
      date: formatDate(proposed[later] ?? ""),
    });
  };

  const renderFieldInput = (field: SurveyField & { current_value: unknown }, resp: FieldResponse) => {
    if (resp.confirmed) return null; // No input needed if confirmed

    if (field.kind === "stakeholder") {
      // Baseline = the role's current holders; the respondent edits the list.
      const current = isPersonRefList(field.current_value) ? field.current_value : [];
      const selected = isPersonRefList(resp.new_value) ? resp.new_value : current;
      return (
        <UserMultiSelect
          value={selected.map((p) => ({ id: p.id, display_name: p.display_name, email: "" }))}
          onChange={(users) =>
            setNewValue(
              field.key,
              users.map((u) => ({ id: u.id, display_name: u.display_name || u.email })),
            )
          }
          placeholder={t("surveys.respond.searchPeople")}
        />
      );
    }

    if (field.kind === "relation") {
      // Baseline = current links; respondent edits the set (add/remove).
      const current = isRelationRefList(field.current_value) ? field.current_value : [];
      const selected = isRelationRefList(resp.new_value) ? resp.new_value : current;
      return (
        <RelationFieldEditor
          relatedTypeKey={field.related_type_key}
          value={selected}
          onChange={(refs) => setNewValue(field.key, refs)}
          placeholder={t("surveys.respond.searchRelated")}
          chipColor={relatedTypeColor(field.related_type_key)}
        />
      );
    }

    const value = resp.new_value ?? field.current_value ?? "";

    // Extension-contributed custom field type (e.g. a rating widget): render its
    // editor so a contributed field is answered with the same control as the
    // card detail. When the extension is missing/disabled it's absent from the
    // registry and we fall through to the built-in inputs (a plain text box).
    const custom = extFieldTypes[field.type];
    if (custom?.contribution.editor) {
      const Editor = custom.contribution.editor;
      return (
        <ExtensionBoundary extensionKey={custom.extKey}>
          <Editor
            field={{ key: field.key, label: field.label, type: field.type, config: field.config }}
            value={value === "" ? undefined : value}
            config={field.config ?? custom.contribution.defaultConfig}
            onChange={(v) => setNewValue(field.key, v)}
          />
        </ExtensionBoundary>
      );
    }

    if (field.type === "boolean") {
      return (
        // A Yes / No dropdown like the single-select below (#1266): an unset
        // value used to read as "No". None is a non-answer — applying the
        // survey leaves the card alone.
        <BooleanField fullWidth value={value} onChange={(v) => setNewValue(field.key, v)} />
      );
    }

    if (field.type === "single_select" && field.options) {
      return (
        <TextField
          select
          size="small"
          fullWidth
          value={value || ""}
          onChange={(e) => setNewValue(field.key, e.target.value)}
        >
          <MenuItem value="">
            <em>{t("common:labels.none")}</em>
          </MenuItem>
          {field.options.map((opt) => (
            <MenuItem key={opt.key} value={opt.key}>
              {optLabel(opt)}
            </MenuItem>
          ))}
        </TextField>
      );
    }

    if (field.type === "multiple_select" && field.options) {
      const current = Array.isArray(value) ? value : [];
      return (
        <TextField
          select
          size="small"
          fullWidth
          SelectProps={{ multiple: true }}
          value={current}
          onChange={(e) => setNewValue(field.key, e.target.value)}
        >
          {field.options.map((opt) => (
            <MenuItem key={opt.key} value={opt.key}>
              {optLabel(opt)}
            </MenuItem>
          ))}
        </TextField>
      );
    }

    if (field.type === "percentage") {
      return (
        <PercentageInput
          fullWidth
          value={value}
          onChange={(v) => setNewValue(field.key, v ?? null)}
        />
      );
    }

    if (field.type === "number" || field.type === "cost") {
      return (
        <TextField
          type="number"
          size="small"
          fullWidth
          value={value ?? ""}
          // A cleared box is kept as "" so it stays empty on screen; `null`
          // would read as "untouched" and fall back to the current value,
          // which is how the old number snapped back under the cursor.
          // `handleSubmit` turns the "" into null on the wire.
          onChange={(e) =>
            setNewValue(field.key, e.target.value === "" ? "" : Number(e.target.value))
          }
        />
      );
    }

    if (field.type === "date") {
      const warning = field.kind === "lifecycle" ? lifecycleWarning(field.phase) : null;
      return (
        <DateField
          size="small"
          fullWidth
          value={typeof value === "string" ? value : ""}
          onChange={(v) => setNewValue(field.key, v)}
          {...(warning ? { error: true, helperText: warning } : {})}
        />
      );
    }

    // Default: text
    return (
      <TextField
        size="small"
        fullWidth
        multiline={String(value).length > 80}
        value={value ?? ""}
        onChange={(e) => setNewValue(field.key, e.target.value)}
      />
    );
  };

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!form) {
    return <Alert severity="error">{error || t("surveys.respond.notFound")}</Alert>;
  }

  if (submitted) {
    return (
      <Box sx={{ maxWidth: 600, mx: "auto", py: 6, textAlign: "center" }}>
        <MaterialSymbol icon="check_circle" size={64} color={STATUS_CHIP_COLORS.success.text} />
        <Typography variant="h5" sx={{ mt: 2, fontWeight: 700 }}>
          {t("surveys.respond.success")}
        </Typography>
        <Typography
          color="text.secondary"
          sx={{ mt: 1, mb: 3 }}
          dangerouslySetInnerHTML={{
            __html: t("surveys.respond.thankYou", {
              name: form.card.name,
              interpolation: { escapeValue: true },
            }),
          }}
        />
        <Button variant="outlined" onClick={() => navigate("/surveys")}>
          {t("surveys.respond.backToSurveys")}
        </Button>
      </Box>
    );
  }

  return (
    <Box sx={{ maxWidth: 800, mx: "auto" }}>
      {/* Header */}
      <Box sx={{ display: "flex", alignItems: "center", mb: 2, gap: 1 }}>
        <Tooltip title={t("surveys.respond.backTooltip")}>
          <IconButton onClick={() => navigate("/surveys")}>
            <MaterialSymbol icon="arrow_back" size={22} />
          </IconButton>
        </Tooltip>
        <MaterialSymbol icon="assignment" size={28} color={brand.primary} />
        <Typography variant="h5" sx={{ fontWeight: 700, flex: 1 }}>
          {form.survey.name}
        </Typography>
      </Box>

      {/* Card info */}
      <Card variant="outlined" sx={{ p: 2, mb: 2, display: "flex", alignItems: "center", gap: 1 }}>
        <MaterialSymbol
          icon="apps"
          size={22}
          color={types.find((ct) => ct.key === "Application")?.color || CARD_TYPE_COLORS.Application}
        />
        {form.card.can_view ? (
          // The card opens in the side panel, so a half-filled form stays
          // where it is while the respondent checks the card; the panel's own
          // "Open full page" is there for more.
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Tooltip title={t("surveys.respond.openCardTooltip")}>
              <Link
                component="button"
                type="button"
                onClick={() => setPreviewCardId(form.card.id)}
                underline="hover"
                sx={{
                  fontWeight: 600,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 0.5,
                  font: "inherit",
                  textAlign: "left",
                }}
              >
                {form.card.name}
                <MaterialSymbol icon="visibility" size={16} />
              </Link>
            </Tooltip>
          </Box>
        ) : (
          <Typography sx={{ fontWeight: 600, flex: 1 }}>{form.card.name}</Typography>
        )}
        <Chip
          label={
            typeLabel(types.find((tp) => tp.key === form.card.type)) ||
            rml(form.card.type, form.card.type_translations, "label")
          }
          size="small"
          variant="outlined"
        />
        {form.card.subtype && (
          <Chip
            label={
              stLabel(
                types
                  .find((tp) => tp.key === form.card.type)
                  ?.subtypes?.find((s) => s.key === form.card.subtype),
              ) || rl(form.card.subtype, form.card.subtype_translations)
            }
            size="small"
          />
        )}
      </Card>

      {/* Survey message */}
      {form.survey.message && (
        <Card variant="outlined" sx={{ p: 2, mb: 3, bgcolor: "action.hover" }}>
          <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
            <LinkifiedText text={form.survey.message} />
          </Typography>
        </Card>
      )}

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError("")}>
          {error}
        </Alert>
      )}

      {/* Field cards */}
      {form.fields.map((field) => {
        const resp = fieldResponses[field.key] || { confirmed: false, new_value: null };
        const isMaintain = field.action === "maintain";

        return (
          <Card key={field.key} sx={{ mb: 2, p: 2 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: field.kind === "relation" ? 0.5 : 1 }}>
              <Typography sx={{ fontWeight: 600, flex: 1 }}>
                {surveyFieldLabel(field)}
                {(field.kind === undefined || field.kind === "attribute") && (
                  <HelpTip
                    text={(field.helpTranslations?.[i18n.language] as string) || field.help || ""}
                  />
                )}
              </Typography>
              <Chip
                label={isMaintain ? t("surveys.respond.maintain") : t("surveys.respond.confirmLabel")}
                size="small"
                color={isMaintain ? "primary" : "default"}
                variant="outlined"
              />
              {field.kind === "lifecycle" || field.kind === "stakeholder" ? (
                <Typography variant="caption" color="text.secondary">
                  {t(
                    field.kind === "lifecycle"
                      ? "surveys.respond.lifecycleSection"
                      : "surveys.respond.stakeholderSection",
                  )}
                </Typography>
              ) : (
                field.kind !== "relation" && (
                  <Typography variant="caption" color="text.secondary">
                    {rl(field.section, field.section_translations)}
                  </Typography>
                )
              )}
            </Box>

            {field.kind === "stakeholder" && (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                {t(
                  isMaintain
                    ? "surveys.respond.stakeholderMaintainInstruction"
                    : "surveys.respond.stakeholderConfirmInstruction",
                  { card: form.card.name, role: surveyFieldLabel(field) },
                )}
              </Typography>
            )}

            {field.kind === "relation" && (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                {t(
                  isMaintain
                    ? "surveys.respond.relationMaintainInstruction"
                    : "surveys.respond.relationConfirmInstruction",
                  { card: form.card.name, related: relatedTypeLabel(field.related_type_key) },
                )}
              </Typography>
            )}

            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1, flexWrap: "wrap" }}>
              <Typography variant="body2" color="text.secondary">
                {t("surveys.respond.currentValue")}
              </Typography>
              {field.kind === "stakeholder" ? (
                isPersonRefList(field.current_value) && field.current_value.length > 0 ? (
                  field.current_value.map((p) => (
                    <Chip
                      key={p.id}
                      icon={<MaterialSymbol icon="person" size={16} />}
                      label={p.display_name}
                      size="small"
                      variant="outlined"
                    />
                  ))
                ) : (
                  <Typography variant="body2" sx={{ fontWeight: 500 }}>
                    —
                  </Typography>
                )
              ) : field.kind === "lifecycle" ? (
                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                  {typeof field.current_value === "string" && field.current_value
                    ? formatDate(field.current_value)
                    : "—"}
                </Typography>
              ) : field.kind === "relation" ? (
                isRelationRefList(field.current_value) && field.current_value.length > 0 ? (
                  field.current_value.map((r) => {
                    const c = relatedTypeColor(field.related_type_key);
                    return (
                      <Chip
                        key={r.id}
                        label={r.name}
                        size="small"
                        sx={{ bgcolor: c.bg, color: c.fg }}
                      />
                    );
                  })
                ) : (
                  <Typography variant="body2" sx={{ fontWeight: 500 }}>
                    —
                  </Typography>
                )
              ) : (
                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                  {formatValue(field.current_value, field, t, rl)}
                </Typography>
              )}
            </Box>

            <Divider sx={{ my: 1 }} />

            {isMaintain ? (
              /* ── Maintain: input is shown by default; optional "no change" toggle ── */
              <>
                <Box sx={{ display: "flex", alignItems: "center", gap: 2, mt: 1 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={resp.confirmed}
                        onChange={(e) => setConfirmed(field.key, e.target.checked)}
                        color="success"
                        size="small"
                      />
                    }
                    label={
                      <Typography variant="body2" color="text.secondary">
                        {t("surveys.respond.noChangeNeeded")}
                      </Typography>
                    }
                  />
                </Box>
                {!resp.confirmed && (
                  <Box sx={{ mt: 1.5 }}>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                      {t("surveys.respond.updatedValue")}
                    </Typography>
                    {renderFieldInput(field, resp)}
                  </Box>
                )}
              </>
            ) : (
              /* ── Confirm: toggle is on by default, turn off to propose a change ── */
              <>
                <Box sx={{ display: "flex", alignItems: "center", gap: 2, mt: 1 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={resp.confirmed}
                        onChange={(e) => setConfirmed(field.key, e.target.checked)}
                        color="success"
                      />
                    }
                    label={
                      <Typography variant="body2">
                        {resp.confirmed
                          ? t("surveys.respond.confirmCorrect")
                          : t("surveys.respond.proposeChange")}
                      </Typography>
                    }
                  />
                </Box>
                {!resp.confirmed && (
                  <Box sx={{ mt: 1.5 }}>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                      {t("surveys.respond.proposedValue")}
                    </Typography>
                    {renderFieldInput(field, resp)}
                  </Box>
                )}
              </>
            )}
          </Card>
        );
      })}

      {/* Submit */}
      <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 3, mb: 4 }}>
        <Button
          variant="contained"
          size="large"
          onClick={handleSubmit}
          disabled={submitting}
          startIcon={<MaterialSymbol icon="send" size={18} />}
          sx={{ textTransform: "none" }}
        >
          {submitting ? t("surveys.respond.submitting") : t("surveys.respond.submit")}
        </Button>
      </Box>

      <CardDetailSidePanel
        cardId={previewCardId}
        open={!!previewCardId}
        onClose={() => setPreviewCardId(null)}
      />
    </Box>
  );
}
