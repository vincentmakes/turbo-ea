import type { SyntheticEvent, DragEvent } from "react";
import Link from "@mui/material/Link";
import Tooltip from "@mui/material/Tooltip";
import type { SxProps, Theme } from "@mui/material/styles";
import { useTranslation } from "react-i18next";
import MaterialSymbol from "@/components/MaterialSymbol";
import { isWebHref } from "@/lib/linkify";

interface Props {
  /** The external reference's URL. Nothing renders without an http(s) one. */
  url: string | null | undefined;
  /** Its display name (e.g. `PROJ-123`); a link icon stands in without one. */
  label?: string | null;
  iconSize?: number;
  sx?: SxProps<Theme>;
}

/** Keep the click to the link: the row or card it sits in must not open its
 *  dialog, select itself or start a drag (the Gantt row listens for mouse-down,
 *  the task board's sensors for mouse-down, touch-start and key-down). Only
 *  propagation stops — the default (following the link) is left alone. */
const keep = (e: SyntheticEvent) => e.stopPropagation();

/** No drag from the link: the Gantt row around it is natively draggable, and
 *  a link's own drag would start (and be read as) a row move. */
const noDrag = (e: DragEvent) => {
  e.preventDefault();
  e.stopPropagation();
};

/**
 * The external reference of a PPM work package or task (discussion 1525): a
 * new-tab link to the item in another tool, showing its display name, or a
 * link icon (named for screen readers) when it has none; the tooltip shows
 * the URL. A URL that is not http(s) renders nothing, whatever the API said.
 */
export default function ExternalRefLink({ url, label, iconSize = 16, sx }: Props) {
  const { t } = useTranslation("ppm");
  if (!url || !isWebHref(url)) return null;
  const name = label?.trim() || "";
  return (
    <Tooltip title={url}>
      <Link
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        underline="hover"
        aria-label={name ? undefined : t("externalRefOpen", { url })}
        data-testid="external-ref-link"
        onClick={keep}
        onMouseDown={keep}
        onPointerDown={keep}
        onTouchStart={keep}
        onKeyDown={keep}
        onDragStart={noDrag}
        sx={[
          {
            display: "inline-flex",
            alignItems: "center",
            minWidth: 0,
            maxWidth: "100%",
            verticalAlign: "middle",
          },
          ...(Array.isArray(sx) ? sx : [sx]),
        ]}
      >
        {name ? (
          <span
            style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
          >
            {name}
          </span>
        ) : (
          <MaterialSymbol icon="link" size={iconSize} />
        )}
      </Link>
    </Tooltip>
  );
}
