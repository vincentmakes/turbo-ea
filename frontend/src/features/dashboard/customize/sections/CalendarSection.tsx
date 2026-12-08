/**
 * What a calendar heatmap counts: the cards updated on each day of the last
 * three months, of one card type or of all of them. That is its whole query
 * (the backend refuses anything else, `calendar_takes_card_type_only`).
 */
import { useTranslation } from "react-i18next";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import type { CardType } from "@/types";
import SelectField from "./SelectField";
import type { DraftProps } from "./types";

const NONE = "";

interface Props extends Pick<DraftProps, "draft" | "setQuery"> {
  cardTypes: CardType[];
}

export default function CalendarSection({ draft, setQuery, cardTypes }: Props) {
  const { t } = useTranslation("common");
  const typeLabel = useTypeLabel();
  return (
    <SelectField
      label={t("dashboard.config.cardType")}
      value={draft.query.card_type ?? NONE}
      onChange={(v) => setQuery({ card_type: v || null })}
      options={[
        { value: NONE, label: t("dashboard.config.allCardTypes") },
        ...cardTypes.map((ct) => ({ value: ct.key, label: typeLabel(ct) })),
      ]}
      helperText={t("dashboard.config.calendarHelp")}
      testId="config-card-type"
    />
  );
}
