/**
 * Installed tab: the publishers whose signing keys this instance trusts.
 *
 * A key trusted on this page (`source: "app"`) can be removed here by a role
 * holding `TRUST_PUBLISHERS_PERMISSION`; one set on the server
 * (`EXTENSION_LOCAL_PUBLIC_KEYS`) only by whoever operates the deployment.
 * Renders nothing until there is something to list, and nothing when the call
 * fails: most instances trust nobody, and the page works without it.
 *
 * The page owns the refresh: `onChanged` must move `refreshKey`, which reads
 * this list and the community catalogue again.
 */
import { useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import { api } from "@/api/client";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useOptionalAuthUser } from "@/hooks/AuthContext";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useDateFormat } from "@/hooks/useDateFormat";
import { usePermissions } from "@/hooks/usePermissions";
import { TRUST_PUBLISHERS_PERMISSION } from "./communityRules";
import { PUBLISHERS_PATH, TRUST_SETTING } from "./TrustPublisherDialog";
import type { TrustedPublisher, TrustedPublisherList } from "./types";
import { useTrustRefusal } from "./useTrustRefusal";

interface Props {
  /** Changes whenever the installed set or the trusted publishers change. */
  refreshKey: string | number;
  /** A publisher was removed, or turned out to be gone already. */
  onChanged: () => void;
}

const extensionNames = (item: TrustedPublisher) =>
  item.extensions.map((ext) => `${ext.name} ${ext.version}`).join(", ");

export default function TrustedPublishers({ refreshKey, onChanged }: Props) {
  const { t } = useTranslation("admin");
  const { formatDate } = useDateFormat();
  const { can } = usePermissions(useOptionalAuthUser());
  const { data, error } = useApiQuery<TrustedPublisherList>(PUBLISHERS_PATH, {
    refetchKey: refreshKey,
  });
  const [removing, setRemoving] = useState<TrustedPublisher | null>(null);

  if (error || !data || data.items.length === 0) return null;
  const mayRemove = can(TRUST_PUBLISHERS_PERMISSION);

  return (
    <Card variant="outlined" component="section" aria-labelledby="trusted-publishers-heading">
      <CardContent>
        <Typography variant="h6" id="trusted-publishers-heading">
          {t("extensions.trustedPublishers.title")}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          {t("extensions.trustedPublishers.intro")}
        </Typography>
        <Stack
          component="ul"
          divider={<Divider component="li" aria-hidden />}
          spacing={1.5}
          sx={{ m: 0, p: 0, listStyle: "none" }}
        >
          {data.items.map((item) => (
            <Stack
              component="li"
              key={item.publisher}
              direction="row"
              spacing={2}
              alignItems="center"
              justifyContent="space-between"
            >
              <Box sx={{ minWidth: 0 }}>
                <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                  <Typography variant="subtitle2">{item.publisher}</Typography>
                  {item.source === "server" ? (
                    <Tooltip
                      title={t("extensions.trustedPublishers.serverHint", {
                        setting: TRUST_SETTING,
                      })}
                    >
                      <Chip
                        size="small"
                        variant="outlined"
                        label={t("extensions.trustedPublishers.server")}
                      />
                    </Tooltip>
                  ) : (
                    <Typography variant="caption" color="text.secondary">
                      {t("extensions.trustedPublishers.trustedBy", {
                        name: item.trusted_by ?? "—",
                        date: formatDate(item.trusted_at),
                      })}
                    </Typography>
                  )}
                </Stack>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ fontFamily: "monospace", overflowWrap: "anywhere" }}
                >
                  <bdi dir="ltr">{item.fingerprint}</bdi>
                </Typography>
                <Typography variant="body2">
                  {item.extensions.length > 0
                    ? t("extensions.trustedPublishers.installed", {
                        names: extensionNames(item),
                      })
                    : t("extensions.trustedPublishers.noneInstalled")}
                </Typography>
              </Box>
              {item.source === "app" && mayRemove && (
                <Button
                  size="small"
                  color="error"
                  onClick={() => setRemoving(item)}
                  aria-label={t("extensions.trustedPublishers.removeNamed", {
                    publisher: item.publisher,
                  })}
                  sx={{ flexShrink: 0 }}
                >
                  {t("extensions.trustedPublishers.remove")}
                </Button>
              )}
            </Stack>
          ))}
        </Stack>
      </CardContent>
      {removing && (
        <RemovePublisherDialog
          item={removing}
          onClose={(changed) => {
            setRemoving(null);
            if (changed) onChanged();
          }}
        />
      )}
    </Card>
  );
}

function RemovePublisherDialog({
  item,
  onClose,
}: {
  item: TrustedPublisher;
  /** `changed`: the list on screen is out of date (removed, or the removal was refused). */
  onClose: (changed: boolean) => void;
}) {
  const { t } = useTranslation("admin");
  const refusalText = useTrustRefusal();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.delete(`${PUBLISHERS_PATH}/${encodeURIComponent(item.publisher)}`);
      onClose(true);
    } catch (err) {
      setError(refusalText(err));
      setBusy(false);
    }
  };

  const close = () => {
    if (!busy) onClose(error !== null);
  };

  return (
    <Dialog open onClose={close} fullWidth maxWidth="sm">
      <DialogTitle>
        {t("extensions.trustedPublishers.removeTitle", {
          publisher: item.publisher,
        })}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <DialogContentText>
            {t("extensions.trustedPublishers.removeBody", { publisher: item.publisher })}
          </DialogContentText>
          {item.extensions.length > 0 && (
            <Alert severity="warning">
              {t("extensions.trustedPublishers.removeInstalled", {
                names: extensionNames(item),
              })}
            </Alert>
          )}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={close} disabled={busy}>
          {t("extensions.uninstall.cancel", "Cancel")}
        </Button>
        <Button
          variant="contained"
          color="error"
          onClick={() => void remove()}
          disabled={busy}
          startIcon={
            busy ? (
              <CircularProgress size={16} color="inherit" />
            ) : (
              <MaterialSymbol icon="key_off" size={18} />
            )
          }
        >
          {t("extensions.trustedPublishers.remove")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
