/** Shown when a file's bytes arrived but could not be drawn (damaged, protected, unreadable). */
import Alert from "@mui/material/Alert";
import { useTranslation } from "react-i18next";

export default function PreviewUnavailable() {
  const { t } = useTranslation("common");
  return (
    <Alert severity="warning" sx={{ m: 2 }}>
      {t("filePreview.unavailable")}
    </Alert>
  );
}
