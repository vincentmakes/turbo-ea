/**
 * The Store tab's Community section: extensions shared by other Turbo EA
 * users through the community library.
 *
 * It loads on its own (`GET /admin/extensions/community/catalog`, through
 * `useApiQuery`) so a slow or failed call never delays or breaks the vendor
 * catalogue above it: until it answers, and when it fails, the section simply
 * is not there. Hidden entirely when the feature is off (`enabled: false`).
 *
 * The install itself is the page's: `onInstall(key)` posts to
 * `/admin/extensions/community/install` and lands in the same verify →
 * preview → apply dialog as a store install. What this section adds in front
 * of it is the risk confirmation, and for a full extension from a publisher
 * not trusted here, the Trust publisher dialog instead. Trusting from that
 * dialog starts the install without the risk confirmation (it was the
 * stronger one), and the install still stops on its preview; for an entry with
 * nothing to install (`installsAfterTrust`) it only trusts.
 */
import { useMemo, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useOptionalAuthUser } from "@/hooks/AuthContext";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import { usePermissions } from "@/hooks/usePermissions";
import type { CommunityHandlers } from "./CommunityActions";
import CommunityDetailDialog from "./CommunityDetailDialog";
import CommunityInstallConfirm from "./CommunityInstallConfirm";
import CommunityTile from "./CommunityTile";
import {
  communityView,
  installsAfterTrust,
  trustMode,
  TRUST_PUBLISHERS_PERMISSION,
} from "./communityRules";
import TrustPublisherDialog from "./TrustPublisherDialog";
import type { CommunityCatalog, CommunityItem } from "./types";

export const COMMUNITY_CATALOG_PATH = "/admin/extensions/community/catalog";

interface Props {
  /** Start the install pipeline for a confirmed entry. */
  onInstall: (key: string) => void;
  /** Key of the entry whose install is in flight, for the whole pipeline. */
  busyKey: string | null;
  /** An install/apply is in flight anywhere on the page. */
  isWorking: boolean;
  /** Changes whenever the installed set changes, so installed state refreshes. */
  refreshKey?: string | number;
  /** A publisher was trusted from here: the Installed tab's lists have changed. */
  onPublisherTrusted?: () => void;
}

export default function CommunitySection({
  onInstall,
  busyKey,
  isWorking,
  refreshKey,
  onPublisherTrusted,
}: Props) {
  const { t } = useTranslation("admin");
  const { formatDateTime } = useDateFormat();
  const { can } = usePermissions(useOptionalAuthUser());
  // Bumped when the listing changed, or may have, without an install landing.
  const [trustRev, setTrustRev] = useState(0);
  const { data: catalog } = useApiQuery<CommunityCatalog>(COMMUNITY_CATALOG_PATH, {
    refetchKey: `${refreshKey}:${trustRev}`,
  });
  // Keys, not items: a refetch after an install must show in an open dialog.
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [trustKey, setTrustKey] = useState<string | null>(null);

  const byKey = useMemo(() => {
    const map = new Map<string, CommunityItem>();
    for (const item of catalog?.items ?? []) map.set(item.key, item);
    return map;
  }, [catalog]);
  const find = (key: string | null) => (key ? (byKey.get(key) ?? null) : null);

  const view = communityView(catalog);
  if (view === "hidden" || !catalog) return null;

  const handlers: CommunityHandlers = {
    onInstall: (item) => setConfirmKey(item.key),
    onTrust: (item) => setTrustKey(item.key),
    busyKey,
    isWorking,
  };

  return (
    <Box component="section" aria-labelledby="community-heading" sx={{ mt: 3 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
        <MaterialSymbol icon="groups" size={20} />
        <Typography
          variant="subtitle1"
          component="h3"
          id="community-heading"
          sx={{ fontWeight: 600 }}
        >
          {t("extensions.community.title", "Community")}
        </Typography>
      </Stack>
      <Alert
        severity="warning"
        variant="outlined"
        icon={<MaterialSymbol icon="shield_person" size={20} />}
        sx={{ mb: 2 }}
      >
        {t(
          "extensions.community.notice",
          "These extensions are shared by other Turbo EA users. They are not built or reviewed by Turbo EA: install them at your own risk.",
        )}
      </Alert>

      {view === "unavailable" && (
        <Typography variant="body2" color="text.secondary">
          {t(
            "extensions.community.unavailable",
            "The community library could not be reached right now.",
          )}
        </Typography>
      )}

      {view === "empty" && (
        <Typography variant="body2" color="text.secondary">
          {t("extensions.community.empty", "No community extensions have been shared yet.")}
          {catalog.repo_url && (
            <>
              {" "}
              <Link href={catalog.repo_url} target="_blank" rel="noopener noreferrer">
                {t("extensions.community.shareYourOwn", "Share your own")}
              </Link>
            </>
          )}
        </Typography>
      )}

      {view === "items" && (
        <>
          {catalog.stale && (
            <Typography
              variant="caption"
              color="text.secondary"
              component="p"
              sx={{ mb: 1.5, mt: 0 }}
            >
              {catalog.fetched_at
                ? t(
                    "extensions.community.staleSince",
                    "This list may be out of date: the community library could not be reached. Last updated {{date}}.",
                    { date: formatDateTime(catalog.fetched_at) },
                  )
                : t(
                    "extensions.community.stale",
                    "This list may be out of date: the community library could not be reached.",
                  )}
            </Typography>
          )}
          <Box
            sx={{
              display: "grid",
              gap: 2,
              gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
            }}
          >
            {catalog.items.map((item) => (
              <CommunityTile
                key={item.key}
                item={item}
                handlers={handlers}
                onOpen={setDetailKey}
              />
            ))}
          </Box>
        </>
      )}

      <CommunityDetailDialog
        item={find(detailKey)}
        handlers={handlers}
        onClose={() => setDetailKey(null)}
      />
      <CommunityInstallConfirm
        item={find(confirmKey)}
        onCancel={() => setConfirmKey(null)}
        onConfirm={(item) => {
          setConfirmKey(null);
          setDetailKey(null);
          onInstall(item.key);
        }}
      />
      <TrustPublisherDialog
        item={find(trustKey)}
        mode={trustMode(catalog, can(TRUST_PUBLISHERS_PERMISSION))}
        disabled={isWorking || busyKey !== null}
        onClose={(refused) => {
          setTrustKey(null);
          // The refusal may mean the library changed: show what it lists now.
          if (refused) setTrustRev((n) => n + 1);
        }}
        onTrusted={(item) => {
          setTrustKey(null);
          setDetailKey(null);
          setTrustRev((n) => n + 1);
          onPublisherTrusted?.();
          if (installsAfterTrust(item)) onInstall(item.key);
        }}
      />
    </Box>
  );
}
