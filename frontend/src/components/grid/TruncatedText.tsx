/**
 * One line of grid cell text that shows the whole of itself on hover when the
 * column is too narrow for it (#1514).
 *
 * The tooltip is the browser's native `title`, like the relation, tag and
 * matched-card cells beside it, and it is set on mouse enter **only when the
 * content is actually cut** (`scrollWidth > clientWidth`) — a tooltip that
 * repeats a fully visible name is noise. It is measured at the moment of
 * hover rather than on render, so it follows the column as the user resizes
 * it, and costs nothing for the thousands of cells nobody points at.
 *
 * Presentation only: it shows exactly `children` (default `text`), so a
 * column's display text and its filter text stay the same words.
 */
import type { ReactNode } from "react";
import Box from "@mui/material/Box";
import type { SxProps, Theme } from "@mui/material/styles";
import { titleWhenTruncated } from "./truncatedTitle";

const truncatedTextSx = {
  display: "block",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

export interface TruncatedTextProps {
  /** The full text — the tooltip. */
  text: string;
  /** What the cell shows; defaults to `text`. */
  children?: ReactNode;
  sx?: SxProps<Theme>;
}

export default function TruncatedText({ text, children, sx }: TruncatedTextProps) {
  return (
    <Box
      component="span"
      data-testid="truncated-text"
      onMouseEnter={titleWhenTruncated(text)}
      sx={[truncatedTextSx, ...(Array.isArray(sx) ? sx : [sx])]}
    >
      {children ?? text}
    </Box>
  );
}
