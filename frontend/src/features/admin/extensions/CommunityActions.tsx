/**
 * The community library's chips and its one action button.
 *
 * Shared by the tile and the detail dialog so the two never disagree about
 * what an entry offers; which action applies is `communityAction`
 * (`communityRules.ts`).
 */
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Tooltip from "@mui/material/Tooltip";
import { useTranslation } from "react-i18next";
import MaterialSymbol from "@/components/MaterialSymbol";
import { communityAction } from "./communityRules";
import type { CommunityItem } from "./types";

export interface CommunityHandlers {
  /** Opens the risk confirmation; the install starts only once it is ticked. */
  onInstall: (item: CommunityItem) => void;
  /** Opens the Trust publisher dialog. */
  onTrust: (item: CommunityItem) => void;
  /** Key of the entry whose install is in flight, for the whole pipeline. */
  busyKey: string | null;
  /** An install/apply is in flight anywhere on the page. */
  isWorking: boolean;
}

/**
 * "Adds data only" or "Full extension" — the first thing to know about an
 * entry. A `code` entry is author-signed and may use everything a Turbo EA
 * extension can (it may even carry no code at all), so it is never labelled
 * by whether it runs code.
 */
export function TierChip({ item }: { item: CommunityItem }) {
  const { t } = useTranslation("admin");
  if (item.tier === "code") {
    return (
      <Tooltip
        title={t(
          "extensions.community.tierFullHint",
          "Can do everything a Turbo EA extension can, including running code and changing data. Installs only from a publisher this instance trusts.",
        )}
      >
        <Chip
          size="small"
          color="warning"
          variant="outlined"
          icon={<MaterialSymbol icon="extension" size={16} />}
          label={t("extensions.community.tierFull", "Full extension")}
        />
      </Tooltip>
    );
  }
  return (
    <Tooltip
      title={t(
        "extensions.community.tierDataHint",
        "Adds to your metamodel and inventory and never changes what is already there. It cannot run code.",
      )}
    >
      <Chip
        size="small"
        variant="outlined"
        icon={<MaterialSymbol icon="dataset" size={16} />}
        label={t("extensions.community.tierData", "Adds data only")}
      />
    </Tooltip>
  );
}

/** Installed / update-available state, or nothing for an entry not installed here. */
export function CommunityStateChip({ item }: { item: CommunityItem }) {
  const { t } = useTranslation("admin");
  if (!item.installed_version) return null;
  if (item.update_available) {
    return (
      <Chip
        size="small"
        color="info"
        label={t(
          "extensions.store.installedUpdateChip",
          "Installed {{version}} · update available",
          { version: item.installed_version },
        )}
      />
    );
  }
  return (
    <Chip
      size="small"
      color="success"
      variant="outlined"
      label={t("extensions.store.installedChip", "Installed {{version}}", {
        version: item.installed_version,
      })}
    />
  );
}

export function CommunityActionButton({
  item,
  handlers,
  fullWidth = false,
}: {
  item: CommunityItem;
  handlers: CommunityHandlers;
  fullWidth?: boolean;
}) {
  const { t } = useTranslation("admin");
  const action = communityAction(item);
  if (action === "installed") return null;
  if (action === "trust") {
    return (
      <Button
        size="small"
        variant="outlined"
        fullWidth={fullWidth}
        onClick={() => handlers.onTrust(item)}
        startIcon={<MaterialSymbol icon="key" size={18} />}
      >
        {t("extensions.community.trustPublisher", "Trust publisher…")}
      </Button>
    );
  }
  if (action === "key_mismatch") {
    return (
      <Tooltip
        title={t(
          "extensions.community.keyMismatch",
          "This publisher's key is not the one trusted on this instance, so it cannot be installed here. Ask whoever operates this deployment to check the publisher's key.",
        )}
      >
        {/* A disabled button fires no events; the span carries the tooltip. */}
        <Box component="span" sx={{ display: fullWidth ? "block" : "inline-block" }}>
          <Button
            size="small"
            variant="outlined"
            color="warning"
            fullWidth={fullWidth}
            disabled
            startIcon={<MaterialSymbol icon="key_off" size={18} />}
          >
            {t("extensions.community.keyMismatchShort", "Key does not match")}
          </Button>
        </Box>
      </Tooltip>
    );
  }
  if (action === "incompatible") {
    return (
      <Tooltip
        title={t(
          "extensions.community.incompatible",
          "Needs Turbo EA {{version}} or later.",
          { version: item.core_min },
        )}
      >
        <Box component="span" sx={{ display: fullWidth ? "block" : "inline-block" }}>
          <Button size="small" variant="outlined" fullWidth={fullWidth} disabled>
            {t("extensions.community.needsNewer", "Needs a newer Turbo EA")}
          </Button>
        </Box>
      </Tooltip>
    );
  }
  const update = action === "update";
  const busy = handlers.busyKey === item.key;
  const label = busy
    ? update
      ? t("extensions.store.updating", "Updating…")
      : t("extensions.store.installing", "Installing…")
    : update
      ? t("extensions.store.update", "Update to {{version}}", { version: item.version })
      : t("extensions.store.install", "Install");
  return (
    <Button
      size="small"
      variant="contained"
      fullWidth={fullWidth}
      disabled={handlers.busyKey !== null || handlers.isWorking}
      onClick={() => handlers.onInstall(item)}
      startIcon={
        busy ? (
          <CircularProgress size={14} color="inherit" />
        ) : (
          <MaterialSymbol icon={update ? "upgrade" : "download"} size={18} />
        )
      }
    >
      {label}
    </Button>
  );
}
