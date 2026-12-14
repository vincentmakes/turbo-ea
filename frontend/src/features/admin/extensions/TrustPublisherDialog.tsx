/**
 * What trusting a community publisher means, and how it is done.
 *
 * Nothing on this page can trust a key: a full extension may run inside the
 * backend, so registering its author's key is an operator setting
 * (`EXTENSION_LOCAL_PUBLIC_KEYS`), applied at a restart, by whoever operates
 * the deployment. The dialog explains that, shows the key's fingerprint so it
 * can be checked against the publisher's own, and hands over the exact entry
 * to add, with a copy button.
 */
import { useEffect, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import MaterialSymbol from "@/components/MaterialSymbol";
import type { CommunityItem } from "./types";

export const TRUST_SETTING = "EXTENSION_LOCAL_PUBLIC_KEYS";

interface Props {
  item: CommunityItem | null;
  onClose: () => void;
}

export default function TrustPublisherDialog({ item, onClose }: Props) {
  const { t } = useTranslation("admin");
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [item?.key]);

  const copy = async () => {
    if (!item?.trust_line) return;
    try {
      await navigator.clipboard.writeText(item.trust_line);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Dialog
      open={item !== null}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      disableRestoreFocus
    >
      <DialogTitle>
        {t("extensions.community.trustTitle", "Trust {{publisher}}?", {
          publisher: item?.publisher ?? "",
        })}
      </DialogTitle>
      {item && (
        <DialogContent>
          <Stack spacing={2}>
            <DialogContentText>
              {t(
                "extensions.community.trustBody",
                "{{name}} is a full extension: it can do everything a Turbo EA extension can, including running code and changing data. It is signed by its author, {{publisher}}, and installs only once this instance trusts that author's key. Trusting the key means every extension {{publisher}} signs, and every later version of it, can be installed here and runs with the access shown in its install preview. Turbo EA does not build or review these extensions.",
                { name: item.name, publisher: item.publisher },
              )}
            </DialogContentText>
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
              <Typography component="dt" variant="body2" color="text.secondary">
                {t("extensions.community.publisher", "Publisher")}
              </Typography>
              <Typography component="dd" variant="body2" sx={{ m: 0 }}>
                {item.publisher}
              </Typography>
              <Typography component="dt" variant="body2" color="text.secondary">
                {t("extensions.community.fingerprint", "Key fingerprint")}
              </Typography>
              <Typography
                component="dd"
                variant="body2"
                data-testid="trust-fingerprint"
                sx={{ m: 0, fontFamily: "monospace", overflowWrap: "anywhere" }}
              >
                {item.publisher_key_fingerprint ?? "—"}
              </Typography>
            </Box>
            <Box>
              <Typography variant="body2" sx={{ mb: 1 }}>
                {t(
                  "extensions.community.trustHow",
                  "To trust this publisher, add this entry to the backend setting {{setting}} (separate several entries with commas), then restart the backend:",
                  { setting: TRUST_SETTING },
                )}
              </Typography>
              <Stack direction="row" spacing={1} alignItems="flex-start">
                <Box
                  component="code"
                  data-testid="trust-line"
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    p: 1,
                    borderRadius: 1,
                    bgcolor: "action.hover",
                    color: "text.primary",
                    fontFamily: "monospace",
                    fontSize: "0.8125rem",
                    overflowWrap: "anywhere",
                    // The entry is pasted, so keep it in its own direction.
                    direction: "ltr",
                    unicodeBidi: "isolate",
                  }}
                >
                  {item.trust_line ?? ""}
                </Box>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => void copy()}
                  disabled={!item.trust_line}
                  startIcon={
                    <MaterialSymbol icon={copied ? "check" : "content_copy"} size={18} />
                  }
                  sx={{ flexShrink: 0 }}
                >
                  {copied
                    ? t("extensions.community.copied", "Copied")
                    : t("extensions.community.copy", "Copy")}
                </Button>
              </Stack>
            </Box>
            <Alert severity="info" icon={<MaterialSymbol icon="dns" size={20} />}>
              {t(
                "extensions.community.trustWho",
                "This is a server setting, not something this page can change. Whoever operates this Turbo EA deployment adds the entry and restarts the backend; the extension can then be installed from this tab.",
              )}
            </Alert>
          </Stack>
        </DialogContent>
      )}
      <DialogActions>
        <Button onClick={onClose}>{t("extensions.install.close", "Close")}</Button>
      </DialogActions>
    </Dialog>
  );
}
