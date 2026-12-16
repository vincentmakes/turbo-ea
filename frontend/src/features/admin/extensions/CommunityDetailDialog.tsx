/**
 * Everything about one community library entry.
 *
 * Not `StoreDetailDialog`: that one is built around a screenshot gallery,
 * prices and licences, none of which a community entry has (no remote
 * images in this version, nothing sold). This is the plain-text sibling —
 * the description through `LinkifiedText`, the facts an admin needs to judge
 * an unreviewed extension, and links to its source and to report it.
 */
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import IconButton from "@mui/material/IconButton";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import LinkifiedText from "@/components/LinkifiedText";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useDateFormat } from "@/hooks/useDateFormat";
import { formatBytes } from "@/lib/formatBytes";
import {
  CommunityActionButton,
  CommunityStateChip,
  TierChip,
  type CommunityHandlers,
} from "./CommunityActions";
import { communityAction } from "./communityRules";
import ExtensionLogo from "./ExtensionLogo";
import type { CommunityItem } from "./types";

interface Props {
  item: CommunityItem | null;
  handlers: CommunityHandlers;
  onClose: () => void;
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <>
      <Typography component="dt" variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Typography component="dd" variant="body2" sx={{ m: 0, overflowWrap: "anywhere" }}>
        {value}
      </Typography>
    </>
  );
}

export default function CommunityDetailDialog({ item, handlers, onClose }: Props) {
  const { t } = useTranslation("admin");
  const { formatDate } = useDateFormat();
  const action = item ? communityAction(item) : null;

  return (
    <Dialog
      open={item !== null}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="community-detail-title"
    >
      {item && (
        <>
          <Stack direction="row" spacing={2} alignItems="flex-start" sx={{ p: 2, pb: 1 }}>
            <ExtensionLogo extKey={item.key} name={item.name} size={56} radius={2} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="h6" id="community-detail-title">
                {item.name}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t("extensions.community.byPublisher", "by {{publisher}}", {
                  publisher: item.publisher,
                })}
                {" · "}
                {item.key}
              </Typography>
            </Box>
            <IconButton
              onClick={onClose}
              size="small"
              aria-label={t("extensions.store.closeDetails", "Close details")}
            >
              <MaterialSymbol icon="close" size={20} />
            </IconButton>
          </Stack>
          <DialogContent dividers>
            <Stack spacing={2}>
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                <TierChip item={item} />
                <CommunityStateChip item={item} />
              </Stack>
              {action === "key_mismatch" && (
                <Alert severity="warning">
                  {t(
                    "extensions.community.keyMismatch",
                    "This publisher's key is not the one trusted on this instance, so it cannot be installed here. Ask whoever operates this deployment to check the publisher's key.",
                  )}
                </Alert>
              )}
              {action === "incompatible" && (
                <Alert severity="info">
                  {t(
                    "extensions.community.incompatible",
                    "Needs Turbo EA {{version}} or later.",
                    { version: item.core_min },
                  )}
                </Alert>
              )}
              <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                <LinkifiedText text={item.description || item.summary} />
              </Typography>
              <Box
                component="dl"
                sx={{
                  display: "grid",
                  gridTemplateColumns: "max-content 1fr",
                  columnGap: 2,
                  rowGap: 0.5,
                  m: 0,
                }}
              >
                <Fact
                  label={t("extensions.community.publisher", "Publisher")}
                  value={item.publisher}
                />
                <Fact label={t("extensions.community.version", "Version")} value={item.version} />
                <Fact
                  label={t("extensions.community.capabilities", "Contains")}
                  value={item.capabilities.join(", ") || "—"}
                />
                <Fact
                  label={t("extensions.community.size", "Size")}
                  value={formatBytes(item.size, (unit) => t(`resources.units.${unit}`))}
                />
                <Fact
                  label={t("extensions.community.published", "Published")}
                  value={formatDate(item.published_at)}
                />
                <Fact
                  label={t("extensions.community.requires", "Requires")}
                  value={t("extensions.community.requiresValue", "Turbo EA {{version}} or later", {
                    version: item.core_min,
                  })}
                />
              </Box>
              {(item.source_url || item.report_url) && (
                <Stack direction="row" spacing={2} useFlexGap flexWrap="wrap">
                  {item.source_url && (
                    <Link
                      href={item.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      variant="body2"
                      sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}
                    >
                      <MaterialSymbol icon="code" size={16} />
                      {t("extensions.community.source", "Source")}
                    </Link>
                  )}
                  {item.report_url && (
                    <Link
                      href={item.report_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      variant="body2"
                      sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}
                    >
                      <MaterialSymbol icon="flag" size={16} />
                      {t("extensions.community.report", "Report")}
                    </Link>
                  )}
                </Stack>
              )}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={onClose}>{t("extensions.install.close", "Close")}</Button>
            <CommunityActionButton item={item} handlers={handlers} />
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}
