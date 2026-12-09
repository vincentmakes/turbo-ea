/**
 * A picture, shown from the bytes the page already holds.
 *
 * Always an `<img>`: it runs no script, which is what makes an uploaded SVG
 * safe to look at here.
 */
import { useEffect, useState } from "react";
import Box from "@mui/material/Box";

import PreviewUnavailable from "./PreviewUnavailable";

interface Props {
  blob: Blob;
  name: string;
}

export default function ImagePreview({ blob, name }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    setFailed(false);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blob]);

  if (failed) return <PreviewUnavailable />;
  if (!url) return null;
  return (
    <Box
      sx={{
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        p: 2,
        bgcolor: "action.hover",
      }}
    >
      <Box
        component="img"
        src={url}
        alt={name}
        onError={() => setFailed(true)}
        sx={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
      />
    </Box>
  );
}
