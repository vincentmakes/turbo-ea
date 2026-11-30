import Box from "@mui/material/Box";
import { ARCHIMATE_ELEMENTS, isArchimateElement } from "@/lib/archimate";
import { ARCHIMATE_ICONS } from "@/lib/archimateIcons";

export interface ArchimateElementIconProps {
  /** An ArchiMate element id (`lib/archimate.ts`); an unknown id renders nothing. */
  elementId: string | null | undefined;
  /** Height in CSS px; the width keeps the drawing's 3:2. Default 24 (36×24). */
  size?: number;
  /** Alt text. Empty by default: the element's name is written beside the icon. */
  alt?: string;
}

/**
 * A miniature of how an ArchiMate element is drawn on a diagram: its ArchiMate 4
 * stencil in its layer fill, generated from DrawIO (`lib/archimateIcons.ts`).
 * Shown through an `<img>` data URI, so the drawing is never inlined in the page.
 * The drawing carries its own fill; the one element drawn without a fill
 * (Grouping, a black dashed outline) sits on a light backdrop so it stays
 * visible on the dark theme.
 */
export default function ArchimateElementIcon({ elementId, size = 24, alt = "" }: ArchimateElementIconProps) {
  if (!isArchimateElement(elementId)) return null;
  const src = ARCHIMATE_ICONS[elementId];
  if (!src) return null;
  return (
    <Box
      component="img"
      src={src}
      alt={alt}
      data-archimate-element={elementId}
      sx={{
        width: Math.round((size * 3) / 2),
        height: size,
        flexShrink: 0,
        display: "block",
        ...(ARCHIMATE_ELEMENTS[elementId].noFill ? { bgcolor: "common.white", borderRadius: 0.5 } : {}),
      }}
    />
  );
}
