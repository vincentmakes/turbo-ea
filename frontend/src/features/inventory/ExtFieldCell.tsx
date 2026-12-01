import Typography from "@mui/material/Typography";
import LinkifiedText from "@/components/LinkifiedText";
import { isBlankValue } from "@/components/grid/displayColumns";
import {
  ExtensionBoundary,
  extensionFieldText,
  useExtensionFieldTypes,
} from "@/lib/extensionHost";
import type { FieldDef } from "@/types";

/**
 * Inventory grid cell for an extension-typed (`ext.*`) attribute column:
 * renders the registered field-type display through the same registry and
 * boundary as card detail's FieldValue, so a custom type looks identical in
 * both places. When the extension is missing/disabled/unlicensed the value
 * degrades to plain text — rendering is never gated. Read-only by design:
 * ext-typed cells are never grid-editable.
 *
 * Without a `display`, the cell shows the type's `text` when it has one — the
 * same words the column filters, sorts and exports on (`extColumnFormatter`
 * in InventoryPage) — and otherwise the stored value.
 */
export default function ExtFieldCell({ field, value }: { field: FieldDef; value: unknown }) {
  const extFieldTypes = useExtensionFieldTypes();
  const registered = extFieldTypes[field.type];
  if (!registered?.contribution.display) {
    // A blank cell stays blank, as its filter text does: the type's `text` is
    // not asked to draw nothing.
    if (isBlankValue(value)) return null;
    const shown = extensionFieldText(field, value) ?? String(value);
    if (shown === "") return null;
    return (
      <Typography variant="body2">
        <LinkifiedText text={shown} />
      </Typography>
    );
  }
  const Display = registered.contribution.display;
  return (
    <ExtensionBoundary extensionKey={registered.extKey}>
      <Display
        field={{ key: field.key, label: field.label, type: field.type, config: field.config }}
        value={value}
        config={field.config ?? registered.contribution.defaultConfig}
      />
    </ExtensionBoundary>
  );
}
