/** The centred spinner every preview shows while its bytes load or parse. */
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import { useTranslation } from "react-i18next";

export default function PreviewLoading() {
  const { t } = useTranslation("common");
  return (
    <Box
      sx={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", p: 4 }}
    >
      <CircularProgress aria-label={t("filePreview.loading")} />
    </Box>
  );
}
