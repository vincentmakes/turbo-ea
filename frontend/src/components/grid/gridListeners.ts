import type { GridApi } from "ag-grid-community";

/** An event name `GridApi.addEventListener` accepts (AG Grid exports no union of them). */
export type GridEventName = Parameters<GridApi["addEventListener"]>[0];

/**
 * Takes our listeners off a grid, in an effect's cleanup.
 *
 * When a page is left, React often tears the grid down before the component
 * that listened to it. Its listeners went with it, and any call on a destroyed
 * grid's api is a console warning, not an error a `try` would catch.
 */
export function removeGridListeners<TData>(
  api: GridApi<TData>,
  listeners: readonly (readonly [GridEventName, () => void])[],
): void {
  // Optional: the hooks also run on partial apis in tests.
  if (api.isDestroyed?.()) return;
  for (const [event, handler] of listeners) api.removeEventListener?.(event, handler);
}
