/**
 * Warning on an installed third-party extension whose publisher is not
 * trusted on this instance right now.
 *
 * The signature check runs at every backend start, so an extension that is
 * loaded keeps running until then (`loaded`); one that already failed that
 * check needs a restart after its publisher is trusted again.
 */
import Alert from "@mui/material/Alert";
import { useTranslation } from "react-i18next";
import MaterialSymbol from "@/components/MaterialSymbol";

export default function UntrustedPublisherNotice({
  publisher,
  loaded,
}: {
  publisher: string;
  loaded: boolean;
}) {
  const { t } = useTranslation("admin");
  return (
    <Alert
      severity="warning"
      icon={<MaterialSymbol icon="key_off" size={18} />}
      sx={{ mt: 0.5, py: 0, "& .MuiAlert-message": { py: 0.5 } }}
    >
      {loaded
        ? t("extensions.untrustedPublisher.running", { publisher })
        : t("extensions.untrustedPublisher.notLoaded", { publisher })}
    </Alert>
  );
}
