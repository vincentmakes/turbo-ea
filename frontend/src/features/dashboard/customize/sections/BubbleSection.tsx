/**
 * What a bubble chart plots: the cards of one type (required — every bubble is
 * a card), the measure on each axis and, optionally, the measure its size
 * follows and the dimension its colour follows. The X measure is stored as
 * the query's `metric_field`, the colour as its `group_by_2`; the Y and size
 * measures are kept beside the query (`yField`, `sizeField`). Measures come
 * from `measureOptions`, which leaves cost fields out for a reader who may
 * not see costs.
 */
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import type { CardType } from "@/types";
import { dimensionGroup, measureGroup } from "../widgetConfigModel";
import SelectField from "./SelectField";
import type { DraftProps } from "./types";
import { useConfigLabels } from "./useConfigLabels";

const NONE = "";

interface Props extends DraftProps {
  cardTypes: CardType[];
  /** The measures on offer for the chosen card type. */
  measures: string[];
  /** The dimensions a bubble can be coloured by (`chartDimensionOptions(…, "bubble")`). */
  colorDimensions: string[];
}

export default function BubbleSection({ draft, set, setQuery, cardTypes, measures, colorDimensions }: Props) {
  const { t } = useTranslation("common");
  const typeLabel = useTypeLabel();
  const labels = useConfigLabels();
  const query = draft.query;
  const typeKey = query.card_type ?? null;
  const measureOption = (m: string) => ({
    value: m,
    label: labels.measure(m, typeKey),
    group: t(`dashboard.config.group.${measureGroup(m)}`),
  });
  const none = { value: NONE, label: t("dashboard.config.optionNone") };

  return (
    <Stack spacing={2} data-testid="config-bubble">
      <SelectField
        label={t("dashboard.config.cardType")}
        value={query.card_type ?? NONE}
        onChange={(v) => setQuery({ card_type: v || null })}
        options={cardTypes.map((ct) => ({ value: ct.key, label: typeLabel(ct) }))}
        required
        helperText={t("dashboard.config.bubbleCardTypeHelp")}
        testId="config-card-type"
      />
      <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}>
        <SelectField
          label={t("dashboard.config.xMeasure")}
          value={query.metric_field ?? NONE}
          onChange={(v) => setQuery({ metric_field: v || null })}
          options={measures.map(measureOption)}
          required
          testId="config-x-measure"
        />
        <SelectField
          label={t("dashboard.config.yMeasure")}
          value={draft.yField}
          onChange={(v) => set("yField", v)}
          options={measures.map(measureOption)}
          required
          testId="config-y-measure"
        />
      </Box>
      <SelectField
        label={t("dashboard.config.sizeMeasure")}
        value={draft.sizeField}
        onChange={(v) => set("sizeField", v)}
        options={[none, ...measures.map(measureOption)]}
        helperText={t("dashboard.config.sizeMeasureHelp")}
        testId="config-size-measure"
      />
      <SelectField
        label={t("dashboard.config.colorBy")}
        value={query.group_by_2 ?? NONE}
        onChange={(v) => setQuery({ group_by_2: v || null })}
        options={[
          none,
          ...colorDimensions.map((d) => ({
            value: d,
            label: labels.dimension(d, typeKey),
            group: t(`dashboard.config.group.${dimensionGroup(d)}`),
          })),
        ]}
        helperText={t("dashboard.config.colorByHelp")}
        testId="config-color-by"
      />
    </Stack>
  );
}
