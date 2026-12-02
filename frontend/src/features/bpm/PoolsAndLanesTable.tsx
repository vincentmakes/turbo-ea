/**
 * PoolsAndLanesTable — the pools (`participant`) and lanes of a process flow,
 * each linkable to Organization cards.
 *
 * A pool or lane is a container, not a step: its only link is Organizations,
 * and every step inside it inherits those unless a nearer lane carries its
 * own. Rendered above the steps table in the published view (writes through
 * `PUT …/elements/{id}`) and in a draft's pre-link view (writes through
 * `PUT …/draft-elements/{bpmn_element_id}`); the host passes the matching
 * update handler and id field, and owns the one open cell across both tables.
 */
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import ElementTypeChip from "./ElementTypeChip";
import OrgLinkCell from "./OrgLinkCell";
import { isEditingCell } from "./editingCell";
import type { EditingCell } from "./editingCell";
import type { ProcessElement } from "@/types";

export type { EditingCell } from "./editingCell";

/** The header cells' one style. */
const HEAD_CELL_SX = { fontWeight: 600 } as const;

interface Props {
  /** The lane rows (`splitLaneRows(...).lanes`), in the payload's order. */
  lanes: readonly ProcessElement[];
  /** Which row key the update handler takes: `id` (published) or `bpmn_element_id` (draft). */
  idField: "id" | "bpmn_element_id";
  onUpdate: (id: string, updates: Record<string, unknown>) => void;
  editingCell: EditingCell | null;
  setEditingCell: (cell: EditingCell | null) => void;
}

export default function PoolsAndLanesTable({
  lanes,
  idField,
  onUpdate,
  editingCell,
  setEditingCell,
}: Props) {
  const { t } = useTranslation("bpm");
  if (lanes.length === 0) return null;

  return (
    // Stryker disable next-line ObjectLiteral: spacing is presentation
    <Box sx={{ mt: 2 }} data-testid="pools-and-lanes-table">
      <Typography variant="subtitle2" fontWeight={600} gutterBottom>
        {t("flowTab.poolsAndLanes")}
      </Typography>
      <Typography
        variant="caption"
        color="text.secondary"
        // Stryker disable next-line ObjectLiteral,StringLiteral: spacing and block layout are presentation; jsdom lays nothing out
        sx={{ mb: 1, display: "block" }}
      >
        {t("flowTab.poolsAndLanesSubtitle")}
      </Typography>
      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell sx={HEAD_CELL_SX}>{t("common:labels.name")}</TableCell>
              <TableCell sx={HEAD_CELL_SX}>{t("common:labels.type")}</TableCell>
              <TableCell sx={HEAD_CELL_SX}>{t("flowTab.organization")}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {lanes.map((lane) => {
              const key = lane[idField];
              const editing = isEditingCell(editingCell, key, "organization");
              return (
                <TableRow key={key} hover data-lane-type={lane.element_type}>
                  <TableCell>
                    {lane.name ? (
                      lane.name
                    ) : (
                      <Typography
                        variant="body2"
                        color="text.secondary"
                        // Stryker disable next-line ObjectLiteral,StringLiteral: the placeholder's italics are presentation; its text says it is unnamed
                        sx={{ fontStyle: "italic" }}
                      >
                        {lane.element_type === "participant"
                          ? t("flowTab.unnamedPool")
                          : t("flowTab.unnamedLane")}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell>
                    <ElementTypeChip elementType={lane.element_type} />
                  </TableCell>
                  <TableCell>
                    <OrgLinkCell
                      organizations={lane.organizations}
                      editing={editing}
                      onStartEdit={() => setEditingCell({ elementId: key, field: "organization" })}
                      onStopEdit={() => setEditingCell(null)}
                      onChange={(ids) => onUpdate(key, { organization_ids: ids })}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
}
