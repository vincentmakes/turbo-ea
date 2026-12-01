import Typography from "@mui/material/Typography";
import OriginChip from "./OriginChip";
import { isMarkedOrigin } from "./originMeta";

interface Props {
  origin: string | null | undefined;
  /** The origin's text — the column's `valueFormatter` output. */
  label: string;
}

/**
 * A grid cell for a `created_via` / `updated_via` column. A marked channel
 * (MCP, API, extension, system) is the usual `OriginChip`; any other origin
 * with a label — the web UI — is that label as quiet text, and a record made
 * before the channel was tracked stays empty.
 *
 * A grid cell cannot stay blank for the web UI the way `OriginChip` does
 * beside a person's name: the column's filter, sort and export all read its
 * label ("Web UI"), and a cell that showed nothing would be matched by text
 * the user cannot see.
 */
export default function OriginCell({ origin, label }: Props) {
  if (isMarkedOrigin(origin)) return <OriginChip origin={origin} />;
  if (!label) return null;
  return (
    <Typography component="span" variant="caption" color="text.secondary">
      {label}
    </Typography>
  );
}
