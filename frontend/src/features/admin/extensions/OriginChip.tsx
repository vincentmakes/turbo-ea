/**
 * Marks an installed extension that was built and signed by this instance's
 * own operator rather than by the vendor.
 *
 * Renders nothing for a vendor extension (or a row from a backend that does
 * not send `origin` yet): the vendor case is the default and needs no chip.
 */
import Chip from "@mui/material/Chip";
import Tooltip from "@mui/material/Tooltip";
import { useTranslation } from "react-i18next";
import type { ExtensionInfo } from "./types";

export default function OriginChip({ origin }: { origin: ExtensionInfo["origin"] }) {
  const { t } = useTranslation("admin");
  if (origin !== "local") return null;
  return (
    <Tooltip
      title={t(
        "extensions.origin.localHint",
        "Built and signed by your own organization. Not built or reviewed by Turbo EA.",
      )}
    >
      <Chip
        size="small"
        variant="outlined"
        label={t("extensions.origin.local", "Self-built")}
        sx={{ ml: 1 }}
      />
    </Tooltip>
  );
}
