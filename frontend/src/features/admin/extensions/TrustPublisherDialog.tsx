/**
 * What trusting a community publisher means, and how it is done.
 *
 * A full extension may run inside the backend, so trusting its author's key
 * grants code execution. The dialog always says so and shows the key's
 * fingerprint, so it can be checked against the publisher's own. What follows
 * depends on `mode` (`trustMode`, `communityRules.ts`):
 *
 * - `trust` — the button that trusts the key. It sends the fingerprint shown
 *   here, never a key: the server refuses when the library lists another one.
 * - `ask_admin` — who can do it instead.
 * - `server` — the entry an operator adds to `EXTENSION_LOCAL_PUBLIC_KEYS`,
 *   with a copy button.
 */
import { useEffect, useRef, useState } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import { api } from "@/api/client";
import MaterialSymbol from "@/components/MaterialSymbol";
import { installsAfterTrust, type TrustMode } from "./communityRules";
import type { CommunityItem, TrustedPublisher } from "./types";
import { useTrustRefusal } from "./useTrustRefusal";

export const TRUST_SETTING = "EXTENSION_LOCAL_PUBLIC_KEYS";
export const PUBLISHERS_PATH = "/admin/extensions/community/publishers";

interface Props {
  item: CommunityItem | null;
  mode: TrustMode;
  /** An install is in flight elsewhere on the page: nothing new may start. */
  disabled?: boolean;
  /** `refused`: the server turned the trust down, so the listing may be out of date. */
  onClose: (refused: boolean) => void;
  /**
   * The key is trusted now; the caller refreshes the page and starts the
   * install when `installsAfterTrust` says there is one.
   */
  onTrusted?: (item: CommunityItem) => void;
}

export default function TrustPublisherDialog({
  item,
  mode,
  disabled = false,
  onClose,
  onTrusted,
}: Props) {
  const { t } = useTranslation("admin");
  const refusalText = useTrustRefusal();
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setCopied(false);
    setError(null);
  }, [item?.key]);

  // The page may be gone when the server answers: start no install from it then.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const trust = async (entry: CommunityItem) => {
    setBusy(true);
    setError(null);
    try {
      await api.post<TrustedPublisher>(PUBLISHERS_PATH, {
        key: entry.key,
        fingerprint: entry.publisher_key_fingerprint,
      });
    } catch (err) {
      if (!mounted.current) return;
      setError(refusalText(err));
      setBusy(false);
      return;
    }
    if (!mounted.current) return;
    setBusy(false);
    onTrusted?.(entry);
  };

  // Closing mid-request would leave the admin not knowing whether it was trusted.
  const close = () => {
    if (!busy) onClose(error !== null);
  };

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
      onClose={close}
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
                {/* Compared group by group, so never reordered right to left. */}
                <bdi dir="ltr">{item.publisher_key_fingerprint ?? "—"}</bdi>
              </Typography>
            </Box>
            {item.source_url && mode !== "server" && (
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
            {mode === "trust" && (
              <>
                <Alert
                  severity="warning"
                  icon={<MaterialSymbol icon="shield_person" size={20} />}
                >
                  {t("extensions.community.trustWarning", { publisher: item.publisher })}
                </Alert>
                <Typography variant="body2" color="text.secondary">
                  {t("extensions.community.trustUndo")}
                </Typography>
              </>
            )}
            {mode === "ask_admin" && (
              <Alert severity="info" icon={<MaterialSymbol icon="shield_person" size={20} />}>
                {t("extensions.community.trustAskAdmin")}
              </Alert>
            )}
            {mode === "server" && (
              <>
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
                      }}
                    >
                      {/* Pasted as is, so never reordered right to left. An attribute,
                          not `sx`: the RTL style cache flips a `direction` declaration. */}
                      <bdi dir="ltr">{item.trust_line ?? ""}</bdi>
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
              </>
            )}
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
      )}
      <DialogActions>
        <Button onClick={close} disabled={busy}>
          {mode === "trust"
            ? t("extensions.uninstall.cancel", "Cancel")
            : t("extensions.install.close", "Close")}
        </Button>
        {item && mode === "trust" && (
          <Button
            variant="contained"
            color="warning"
            onClick={() => void trust(item)}
            disabled={busy || disabled || !item.publisher_key_fingerprint}
            startIcon={
              busy ? (
                <CircularProgress size={16} color="inherit" />
              ) : (
                <MaterialSymbol icon="key" size={18} />
              )
            }
          >
            {installsAfterTrust(item)
              ? t("extensions.community.trustAndInstall")
              : t("extensions.community.trustOnly")}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
