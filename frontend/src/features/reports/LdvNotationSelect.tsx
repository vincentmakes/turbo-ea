import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import type { DiagramNotation } from "@/types";

interface Props {
  value: DiagramNotation;
  onChange: (next: DiagramNotation) => void;
}

/** The notations the view can be drawn in, in button order. */
const NOTATIONS: readonly { value: DiagramNotation; labelKey: string }[] = [
  { value: "standard", labelKey: "dependency.createDiagramStandard" },
  { value: "archimate", labelKey: "dependency.createDiagramArchimate" },
];

// Stryker disable all: static spacing and type styles, presentation only; jsdom has no layout
const SX = {
  root: { py: 0.5 },
  label: { mb: 0.75 },
  button: { py: 0.5 },
  hint: { display: "block", lineHeight: 1.35, mt: 0.5 },
} as const;
// Stryker restore all

/**
 * Picks the notation the Layered Dependency View is drawn in: the house
 * notation, or ArchiMate for every card and relation whose type is mapped.
 *
 * A component of its own rather than JSX inside `LayeredDependencyView`
 * because that view cannot mount under jsdom (React Flow needs layout APIs it
 * does not implement) — the same reason `LdvLineStyleSelect` and
 * `LdvAggregateSelect` are their own. The button labels are the ones the
 * Create-diagram menu already uses, so the two notations read the same
 * wherever they are offered.
 */
export default function LdvNotationSelect({ value, onChange }: Props) {
  const { t } = useTranslation(["reports"]);

  return (
    <Box sx={SX.root}>
      <Typography variant="body2" sx={SX.label}>
        {t("dependency.notation")}
      </Typography>
      <ToggleButtonGroup
        size="small"
        exclusive
        fullWidth
        value={value}
        onChange={(_e, next: DiagramNotation | null) => {
          // `exclusive` hands back null when the active button is re-clicked;
          // the view is always drawn in some notation, so keep the current one.
          if (next) onChange(next);
        }}
        aria-label={t("dependency.notation")}
      >
        {NOTATIONS.map((n) => (
          <ToggleButton key={n.value} value={n.value} sx={{ ...SX.button, textTransform: "none" }}>
            {t(n.labelKey)}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <Typography variant="caption" color="text.secondary" sx={SX.hint}>
        {t("dependency.notationHint")}
      </Typography>
    </Box>
  );
}
