/**
 * What a map plots: the cards of one type (required — only types with a text
 * field are offered), the text field that holds each card's location, the
 * measure a dot's size adds up (none counts cards), and optionally one card
 * whose subtree alone is shown. That card is stored by its name path, built
 * from its ancestors when it is picked — never by id, so the widget passes
 * the no-id rule and survives a workspace transfer.
 */
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import CardPicker, { type CardOption } from "@/components/CardPicker";
import { useFieldLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import type { CardType } from "@/types";
import { decodeNamePath, encodeNamePath, locationFields, measureGroup } from "../widgetConfigModel";
import SelectField from "./SelectField";
import type { DraftProps } from "./types";
import { useConfigLabels } from "./useConfigLabels";

const NONE = "";

/** The field a map reads by default: one keyed `location`, else the type's only text field. */
export function defaultLocationField(type: CardType | undefined): string {
  const fields = locationFields(type);
  return fields.find((f) => f.key === "location")?.key ?? (fields.length === 1 ? fields[0].key : NONE);
}

/** The ancestors `GET /cards/{id}/hierarchy` returns, root first. */
interface HierarchyAnswer {
  ancestors?: { name?: unknown }[];
}

/** A picked card's name path: its ancestors' names, root first, then its own. */
export async function namePathOf(card: CardOption): Promise<string> {
  const answer = await api.get<HierarchyAnswer>(`/cards/${encodeURIComponent(card.id)}/hierarchy`);
  const names = (answer?.ancestors ?? [])
    .map((a) => (typeof a.name === "string" ? a.name : ""))
    .filter((n) => n.trim() !== "");
  return encodeNamePath([...names, card.name]);
}

interface Props extends DraftProps {
  cardTypes: CardType[];
  /** The measures on offer for the chosen card type. */
  measures: string[];
}

export default function MapSection({ draft, set, setQuery, cardTypes, measures }: Props) {
  const { t } = useTranslation("common");
  const typeLabel = useTypeLabel();
  const fieldLabel = useFieldLabel();
  const labels = useConfigLabels();
  const query = draft.query;
  const typeKey = query.card_type ?? null;
  const mappable = cardTypes.filter((ct) => locationFields(ct).length > 0);
  const selected = cardTypes.find((ct) => ct.key === typeKey);
  const [pickError, setPickError] = useState(false);
  // The latest pick wins: an earlier pick's path arriving late is dropped.
  const pickSeq = useRef(0);

  const pick = (card: CardOption | null) => {
    if (!card) return;
    // Stryker disable next-line UpdateOperator: the number only has to differ from the last pick's
    const seq = ++pickSeq.current;
    setPickError(false);
    namePathOf(card).then(
      (path) => {
        if (seq === pickSeq.current) set("beneath", path);
      },
      () => {
        if (seq === pickSeq.current) setPickError(true);
      },
    );
  };

  return (
    <Stack spacing={2} data-testid="config-map">
      <SelectField
        label={t("dashboard.config.cardType")}
        value={typeKey ?? NONE}
        onChange={(v) => {
          const type = cardTypes.find((ct) => ct.key === v);
          setQuery({ card_type: v || null });
          set("locationField", defaultLocationField(type));
          set("beneath", "");
        }}
        options={mappable.map((ct) => ({ value: ct.key, label: typeLabel(ct) }))}
        required
        helperText={t("dashboard.config.mapCardTypeHelp")}
        testId="config-card-type"
      />
      <SelectField
        label={t("dashboard.config.locationField")}
        value={draft.locationField}
        onChange={(v) => set("locationField", v)}
        options={locationFields(selected).map((f) => ({ value: f.key, label: fieldLabel(f) }))}
        required
        helperText={t("dashboard.config.locationFieldHelp")}
        testId="config-location-field"
      />
      <SelectField
        label={t("dashboard.config.dotSize")}
        value={draft.sizeField}
        onChange={(v) => set("sizeField", v)}
        options={[
          { value: NONE, label: t("dashboard.config.dotSizeCount") },
          ...measures.map((m) => ({
            value: m,
            label: labels.measure(m, typeKey),
            group: t(`dashboard.config.group.${measureGroup(m)}`),
          })),
        ]}
        helperText={t("dashboard.config.dotSizeHelp")}
        testId="config-dot-size"
      />
      <Box data-testid="config-beneath">
        {draft.beneath ? (
          <Stack spacing={0.5}>
            <Typography variant="caption" color="text.secondary">
              {t("dashboard.config.beneath")}
            </Typography>
            <Box>
              <Chip
                label={decodeNamePath(draft.beneath).join(" › ")}
                onDelete={() => set("beneath", "")}
                data-testid="config-beneath-chip"
                title={t("dashboard.config.beneathClear")}
              />
            </Box>
          </Stack>
        ) : (
          <CardPicker
            types={typeKey ?? undefined}
            // The parent is picked by where it sits as much as by its name,
            // and this dialog was opened on purpose: the whole-type load a
            // tree needs is affordable here.
            hierarchy
            value={null}
            onChange={pick}
            enabled={Boolean(typeKey)}
            disabled={!typeKey}
            label={t("dashboard.config.beneath")}
            placeholder={t("dashboard.config.beneathPlaceholder")}
            size="small"
            fullWidth
          />
        )}
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5, mx: 1.75 }}>
          {t("dashboard.config.beneathHelp")}
        </Typography>
        {draft.beneath && (
          <Typography
            variant="caption"
            color="text.secondary"
            data-testid="config-beneath-visible"
            sx={{ display: "block", mt: 0.5, mx: 1.75 }}
          >
            {t("dashboard.config.beneathVisible")}
          </Typography>
        )}
        {pickError && (
          <Alert severity="error" variant="outlined" sx={{ mt: 1, py: 0 }}>
            {t("errors.generic")}
          </Alert>
        )}
      </Box>
    </Stack>
  );
}
