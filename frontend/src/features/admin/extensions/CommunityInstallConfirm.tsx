/**
 * The risk confirmation a community install starts behind.
 *
 * The admin ticks that they understand the extension was not built or
 * reviewed by Turbo EA before the install request is sent at all; the tick
 * resets every time the dialog opens for an entry. The wording follows the
 * tier: a data pack only adds, a full extension has an extension's access.
 */
import { useEffect, useState } from "react";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import { useTranslation } from "react-i18next";
import MaterialSymbol from "@/components/MaterialSymbol";
import type { CommunityItem } from "./types";

interface Props {
  item: CommunityItem | null;
  onCancel: () => void;
  onConfirm: (item: CommunityItem) => void;
}

export default function CommunityInstallConfirm({ item, onCancel, onConfirm }: Props) {
  const { t } = useTranslation("admin");
  const [accepted, setAccepted] = useState(false);
  useEffect(() => setAccepted(false), [item?.key]);

  return (
    <Dialog open={item !== null} onClose={onCancel} fullWidth maxWidth="sm" disableRestoreFocus>
      <DialogTitle>
        {t("extensions.community.confirmTitle", "Install {{name}}?", { name: item?.name ?? "" })}
      </DialogTitle>
      {item && (
        <DialogContent>
          <DialogContentText sx={{ mb: 2 }}>
            {item.tier === "code"
              ? t(
                  "extensions.community.confirmFull",
                  "{{name}} is shared by {{publisher}} and was not built or reviewed by Turbo EA. It is a full extension: it has the same access as any extension you build yourself, as shown in the install preview. You review the preview before anything is applied.",
                  { name: item.name, publisher: item.publisher },
                )
              : t(
                  "extensions.community.confirmData",
                  "{{name}} is shared by {{publisher}} and was not built or reviewed by Turbo EA. It adds to your metamodel and inventory and never changes what is already there. You review the preview before anything is applied.",
                  { name: item.name, publisher: item.publisher },
                )}
          </DialogContentText>
          <FormControlLabel
            control={
              <Checkbox checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
            }
            label={t(
              "extensions.community.confirmTick",
              "I understand this extension is not built or reviewed by Turbo EA and I install it at my own risk.",
            )}
          />
        </DialogContent>
      )}
      <DialogActions>
        <Button onClick={onCancel}>{t("extensions.uninstall.cancel", "Cancel")}</Button>
        <Button
          variant="contained"
          color="warning"
          disabled={!accepted || !item}
          onClick={() => item && onConfirm(item)}
          startIcon={<MaterialSymbol icon="download" size={18} />}
        >
          {t("extensions.community.confirmInstall", "Continue to preview")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
