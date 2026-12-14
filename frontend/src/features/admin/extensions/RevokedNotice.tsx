/**
 * Warning on an installed extension the community library has withdrawn.
 *
 * Informational only: nothing is disabled by it — the admin decides whether
 * to keep, disable or uninstall the extension. The reason is the library's
 * own plain text, rendered through `LinkifiedText`.
 */
import Alert from "@mui/material/Alert";
import { useTranslation } from "react-i18next";
import LinkifiedText from "@/components/LinkifiedText";
import MaterialSymbol from "@/components/MaterialSymbol";

export default function RevokedNotice({ reason }: { reason: string }) {
  const { t } = useTranslation("admin");
  return (
    <Alert
      severity="warning"
      icon={<MaterialSymbol icon="gpp_maybe" size={18} />}
      sx={{ mt: 0.5, py: 0, "& .MuiAlert-message": { py: 0.5 } }}
    >
      {t(
        "extensions.revoked.title",
        "Withdrawn from the community library. It keeps running here; consider disabling or uninstalling it.",
      )}
      {reason && (
        <>
          {" "}
          {t("extensions.revoked.reason", "Reason:")} <LinkifiedText text={reason} />
        </>
      )}
    </Alert>
  );
}
