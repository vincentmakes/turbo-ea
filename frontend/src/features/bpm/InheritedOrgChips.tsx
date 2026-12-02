/**
 * InheritedOrgChips — the Organizations a step inherits from the pool or lane
 * it sits in, rendered read-only.
 *
 * A step's organisations are its own links plus those of the nearest linked
 * container (lane → parent lane → pool), worked out by the server. The
 * inherited ones are shown beside the own ones but never edited there — they
 * belong to the lane — so they are outlined, carry a "from lane X" tooltip and
 * no delete affordance.
 *
 * Portal-safe: rendered by the account-less portal viewer too, so it imports
 * nothing a logged-out visitor cannot use (no API client, no metamodel hook);
 * an inherited organisation there has a name and its container's name only.
 */
import { useTranslation } from "react-i18next";
import Chip from "@mui/material/Chip";
import type { SxProps, Theme } from "@mui/material/styles";
import Tooltip from "@mui/material/Tooltip";
import MaterialSymbol from "@/components/MaterialSymbol";
import { inheritedFromText } from "./inheritedOrgs";
import type { InheritedOrgLike } from "@/types";

interface Props {
  organizations?: readonly InheritedOrgLike[] | null;
  /** Extra chip styling, for a host whose own chips are denser. */
  chipSx?: SxProps<Theme>;
}

export default function InheritedOrgChips({ organizations, chipSx }: Props) {
  // No namespace: `inheritedFromText` names its keys `bpm:…` itself.
  const { t } = useTranslation();
  if (!organizations?.length) return null;
  return (
    <>
      {organizations.map((org, i) => (
        <Tooltip key={org.id ?? `${org.name}-${i}`} title={inheritedFromText(t, org.from_type, org.from_name)}>
          <Chip
            size="small"
            variant="outlined"
            color="info"
            icon={<MaterialSymbol icon="subdirectory_arrow_right" size={14} />}
            label={org.name}
            data-testid="inherited-org-chip"
            sx={[{ borderStyle: "dashed" }, ...(Array.isArray(chipSx) ? chipSx : [chipSx])]}
          />
        </Tooltip>
      ))}
    </>
  );
}
