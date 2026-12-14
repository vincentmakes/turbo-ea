/**
 * One community library entry, in the store tile's shape.
 *
 * Deliberately plainer than `StoreTile`: no remote images (a letter avatar
 * from the name — `ExtensionLogo` with no URL), no price and no Free label
 * (nothing here is sold), and the tier chip is always shown because "does it
 * run code?" is the first thing to know about something nobody reviewed.
 * The body opens the detail dialog; the action row is a sibling of the
 * `CardActionArea`, never a child (no `<button>` in a `<button>`).
 */
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import {
  CommunityActionButton,
  CommunityStateChip,
  TierChip,
  type CommunityHandlers,
} from "./CommunityActions";
import ExtensionLogo from "./ExtensionLogo";
import type { CommunityItem } from "./types";

interface Props {
  item: CommunityItem;
  handlers: CommunityHandlers;
  onOpen: (key: string) => void;
}

export default function CommunityTile({ item, handlers, onOpen }: Props) {
  const { t } = useTranslation("admin");
  return (
    <Card
      variant="outlined"
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        "&:hover": { borderColor: "primary.main" },
      }}
    >
      <CardActionArea
        onClick={() => onOpen(item.key)}
        aria-label={t("extensions.store.openDetails", "Open details for {{name}}", {
          name: item.name,
        })}
        sx={{ flex: 1, p: 2, alignItems: "stretch", justifyContent: "flex-start" }}
      >
        <Stack spacing={1.25} sx={{ height: "100%" }}>
          <Stack direction="row" spacing={1.25} alignItems="flex-start">
            <ExtensionLogo extKey={item.key} name={item.name} size={44} />
            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="subtitle2"
                sx={{
                  fontWeight: 600,
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {item.name}
              </Typography>
              <Typography variant="caption" color="text.secondary" component="div">
                {t("extensions.community.byPublisher", "by {{publisher}}", {
                  publisher: item.publisher,
                })}
                {" · "}
                {item.version}
              </Typography>
            </Box>
          </Stack>
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            <TierChip item={item} />
            <CommunityStateChip item={item} />
          </Stack>
          {/* Line-clamped, so not linkified: a cut address is a broken link. */}
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{
              flex: 1,
              display: "-webkit-box",
              WebkitLineClamp: 3,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {item.summary}
          </Typography>
        </Stack>
      </CardActionArea>
      <Box sx={{ px: 2, pb: 2, pt: 0, "&:empty": { display: "none" } }}>
        <CommunityActionButton item={item} handlers={handlers} fullWidth />
      </Box>
    </Card>
  );
}
