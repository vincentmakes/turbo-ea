import { useState } from "react";
import Button from "@mui/material/Button";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import { useTranslation } from "react-i18next";
import MaterialSymbol from "@/components/MaterialSymbol";
import { RESOURCE_SORTS, type ResourceSort } from "@/lib/resourceSortPrefs";

/** The sort control of one section of a card's Resources tab. */
export default function ResourceSortMenu({
  value,
  onChange,
}: {
  value: ResourceSort;
  onChange: (sort: ResourceSort) => void;
}) {
  const { t } = useTranslation("cards");
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  return (
    <>
      <Button
        size="small"
        startIcon={<MaterialSymbol icon="swap_vert" size={18} />}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{ textTransform: "none" }}
      >
        {t("resources.sort.button", { mode: t(`resources.sort.${value}`) })}
      </Button>
      <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)}>
        {RESOURCE_SORTS.map((sort) => (
          <MenuItem
            key={sort}
            role="menuitemradio"
            aria-checked={sort === value}
            selected={sort === value}
            onClick={() => {
              setAnchor(null);
              onChange(sort);
            }}
          >
            {t(`resources.sort.${sort}`)}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
