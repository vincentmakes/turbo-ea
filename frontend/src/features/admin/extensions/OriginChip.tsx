/**
 * Marks an installed extension that was not built and signed by the vendor.
 *
 * - `local` — signed by this instance's own operator key: **Self-built**.
 * - `publisher` — signed by a named publisher, trusted on this page or on the
 *   server:
 *   **Third-party · {publisher}**.
 * - `community` — signed by the community library: **Community · {publisher}**.
 *
 * Renders nothing for a vendor extension (or a row from a backend that does
 * not send `origin` yet): the vendor case is the default and needs no chip.
 */
import Chip from "@mui/material/Chip";
import Tooltip from "@mui/material/Tooltip";
import { useTranslation } from "react-i18next";
import type { ExtensionInfo } from "./types";

export default function OriginChip({
  origin,
  publisher,
}: {
  origin: ExtensionInfo["origin"];
  publisher?: string | null;
}) {
  const { t } = useTranslation("admin");
  let label: string;
  let hint: string;
  if (origin === "local") {
    label = t("extensions.origin.local", "Self-built");
    hint = t(
      "extensions.origin.localHint",
      "Built and signed by your own organization. Not built or reviewed by Turbo EA.",
    );
  } else if (origin === "publisher") {
    label = publisher
      ? t("extensions.origin.publisher", "Third-party · {{publisher}}", { publisher })
      : t("extensions.origin.publisherUnnamed", "Third-party");
    hint = t(
      "extensions.origin.publisherHint",
      "Signed by its publisher, who has to be trusted on this instance (on this page or on the server). Not built or reviewed by Turbo EA.",
    );
  } else if (origin === "community") {
    label = publisher
      ? t("extensions.origin.community", "Community · {{publisher}}", { publisher })
      : t("extensions.origin.communityUnnamed", "Community");
    hint = t(
      "extensions.origin.communityHint",
      "Shared by another Turbo EA user through the community library. Not built or reviewed by Turbo EA.",
    );
  } else {
    return null;
  }
  return (
    <Tooltip title={hint}>
      <Chip size="small" variant="outlined" label={label} />
    </Tooltip>
  );
}
