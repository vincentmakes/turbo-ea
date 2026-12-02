/**
 * OrgLinkCell — the editable Organizations cell of the element tables.
 *
 * One component for the steps table and the pools-and-lanes table, so the two
 * link organisations the same way: a click opens a `CardPicker` limited to
 * Organizations (already-linked ones excluded), a pick appends to the set
 * (M:N), and each linked organisation is a chip with a delete affordance. The
 * editing state belongs to the host — `ProcessFlowTab` keeps one open cell
 * across every table — so the cell is controlled.
 *
 * A step also shows the organisations it **inherits** from its pool or lane,
 * read-only (`InheritedOrgChips`): they are the lane's links, changed on the
 * lane's row, so they carry no delete.
 */
import { useTheme } from "@mui/material/styles";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Typography from "@mui/material/Typography";
import CardPicker from "@/components/CardPicker";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import InheritedOrgChips from "./InheritedOrgChips";
import type { InheritedOrgLike } from "@/types";

/** The clickable look every link cell in the element tables shares. */
export const LINK_CELL_SX = {
  cursor: "pointer",
  minHeight: 32,
  height: 32,
  display: "flex",
  alignItems: "center",
  borderRadius: 1,
  border: "1px dashed transparent",
  px: 0.5,
  transition: "all 0.15s ease",
  "&:hover": { borderColor: "primary.light", bgcolor: "action.hover" },
} as const;

export interface OrgLinkCellProps {
  organizations?: readonly { id: string; name: string }[] | null;
  /** Read-only: what the step inherits from its pool or lane. */
  inherited?: readonly InheritedOrgLike[] | null;
  /** Whether the host has this cell open for editing. */
  editing: boolean;
  onStartEdit: () => void;
  onStopEdit: () => void;
  /** The new full set of organisation ids for the element. */
  onChange: (organizationIds: string[]) => void;
}

export default function OrgLinkCell({
  organizations,
  inherited,
  editing,
  onStartEdit,
  onStopEdit,
  onChange,
}: OrgLinkCellProps) {
  const { t } = useTranslation("bpm");
  const theme = useTheme();
  const { getType } = useMetamodel();
  const typeLabelOf = useTypeLabel();
  const orgs = organizations ?? [];
  // The card type's display name; the column header until the metamodel loads.
  const orgTypeName = typeLabelOf(getType("Organization")) || t("flowTab.organization");

  if (editing) {
    // Picking a card adds it to the element's organizations (M:N).
    return (
      <CardPicker
        types="Organization"
        value={null}
        excludeIds={orgs.map((o) => o.id)}
        onChange={(val) => {
          if (val) onChange([...orgs.map((o) => o.id), val.id]);
          else onStopEdit();
        }}
        onBlur={onStopEdit}
        enabled={editing}
        autoFocus
        // Stryker disable next-line ObjectLiteral: the picker's width is presentation
        sx={{ minWidth: 160 }}
        placeholder={t("flowTab.searchCardType", { type: orgTypeName })}
      />
    );
  }

  const hasInherited = Boolean(inherited?.length);
  return (
    <Box
      onClick={onStartEdit}
      // Stryker disable next-line ObjectLiteral,StringLiteral: the cell's layout and hover look are presentation; jsdom lays nothing out
      sx={{ ...LINK_CELL_SX, height: "auto", flexWrap: "wrap", gap: 0.5, py: 0.25 }}
    >
      {orgs.map((org) => (
        <Chip
          key={org.id}
          label={org.name}
          size="small"
          color="info"
          onDelete={() => onChange(orgs.filter((o) => o.id !== org.id).map((o) => o.id))}
          // Stryker disable next-line ObjectLiteral: the chip's width cap is presentation
          sx={{ maxWidth: 160 }}
        />
      ))}
      <InheritedOrgChips organizations={inherited} />
      {orgs.length === 0 && (
        <Box
          // Stryker disable next-line ObjectLiteral,StringLiteral: flex layout is presentation; jsdom lays nothing out
          sx={{ display: "flex", alignItems: "center", gap: 0.5 }}
        >
          <MaterialSymbol icon="add_link" size={14} color={theme.palette.action.disabled} />
          {!hasInherited && (
            <Typography variant="caption" color="text.disabled">
              {t("flowTab.linkCardType", { type: orgTypeName })}
            </Typography>
          )}
        </Box>
      )}
    </Box>
  );
}
