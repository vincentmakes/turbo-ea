/**
 * The one cell `ProcessFlowTab` keeps open for editing, across the steps table
 * and the pools-and-lanes table.
 */
export interface EditingCell {
  elementId: string;
  field: string;
}

/** Whether `cell` is the open cell for `field` of the row keyed `elementId`. */
export function isEditingCell(
  cell: EditingCell | null,
  elementId: string,
  field: string,
): boolean {
  return cell !== null && cell.elementId === elementId && cell.field === field;
}
