/**
 * The Inventory sidebar's Stakeholders facet (discussion #1481): one
 * multi-select per stakeholder role, offering the people who hold that role on
 * the loaded cards of the selected types, plus "(empty)" (nobody holds it).
 *
 * Controlled: the sidebar owns the filter state and passes the facets the page
 * built (`buildStakeholderFacets`) — one per role offered in the current type
 * selection. Modelled on the Tags facet.
 *
 * Every stored pick has a visible, removable control. A pick on a role the
 * selection does not offer (the roles failed to load, or none of the types in
 * play defines the role) filters nothing, so it is listed as "not applied"
 * with a delete; when the roles request failed the section also says so.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Collapse from "@mui/material/Collapse";
import FormControl from "@mui/material/FormControl";
import InputAdornment from "@mui/material/InputAdornment";
import InputLabel from "@mui/material/InputLabel";
import ListSubheader from "@mui/material/ListSubheader";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { FilterSectionHeader } from "@/components/FilterSidebarSection";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import { searchRank } from "@/lib/searchRank";
import { rankFacetOptions } from "./stakeholderColumns";
import {
  STAKEHOLDER_EMPTY_KEY,
  roleList,
  type StakeholderFacet,
  type StakeholderFilters,
} from "@/lib/stakeholderFilters";
import type { StakeholderRoleOption } from "@/types";

/** Where the roles behind the facet stand. */
export type StakeholderRolesState = "loading" | "failed" | "ready";

export default function InventoryStakeholderFacet({
  facets,
  value,
  onChange,
  onClear,
  count,
  expanded,
  onToggle,
  rolesState = "ready",
  knownRoles = [],
}: {
  facets: StakeholderFacet[];
  value: StakeholderFilters;
  onChange: (next: StakeholderFilters) => void;
  onClear: () => void;
  count: number;
  expanded: boolean;
  onToggle: () => void;
  rolesState?: StakeholderRolesState;
  /** Roles known on any card type: labels for a picked role not offered. */
  knownRoles?: StakeholderRoleOption[];
}) {
  const { t, i18n } = useTranslation(["inventory", "common"]);
  const typeLabel = useTypeLabel();
  const [search, setSearch] = useState<Record<string, string>>({});
  const offered = new Set(facets.map((f) => f.roleKey));
  // Picked roles no facet offers: kept, listed as not applied, removable.
  const unoffered = Object.entries(value)
    .filter(([roleKey, ids]) => ids.length > 0 && !offered.has(roleKey))
    .map(([roleKey]) => roleKey);
  if (facets.length === 0 && unoffered.length === 0) return null;

  const setRole = (roleKey: string, picks: string[]) => {
    const next = { ...value };
    if (picks.length === 0) delete next[roleKey];
    else next[roleKey] = picks;
    onChange(next);
  };
  const unofferedLabel = (roleKey: string) => {
    const known = knownRoles.find((r) => r.key === roleKey);
    return known ? typeLabel(known) : t("filter.stakeholderUnknownRole", { key: roleKey });
  };

  const emptyLabel = t("filter.emptyValue");
  return (
    <>
      <FilterSectionHeader
        label={t("columns.stakeholders")}
        icon="group"
        expanded={expanded}
        onToggle={onToggle}
        onClear={onClear}
        count={count}
      />
      {rolesState === "failed" && unoffered.length > 0 && (
        <Alert severity="warning" sx={{ mb: 1, mx: 0.5, py: 0, fontSize: 13 }}>
          {t("filter.stakeholderRolesFailed")}
        </Alert>
      )}
      <Collapse in={expanded}>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, mb: 2, px: 0.5 }}>
          {rolesState !== "loading" && unoffered.length > 0 && (
            <Box
              data-testid="stakeholder-picks-not-applied"
              sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}
            >
              {unoffered.map((roleKey) => (
                <Chip
                  key={roleKey}
                  size="small"
                  variant="outlined"
                  color="warning"
                  icon={<MaterialSymbol icon="filter_alt_off" size={14} />}
                  label={t("filter.stakeholderPickNotApplied", { role: unofferedLabel(roleKey) })}
                  title={t("filter.stakeholderPickNotAppliedHint")}
                  onDelete={() => setRole(roleKey, [])}
                />
              ))}
            </Box>
          )}
          {facets.map((facet) => {
            const roleLabel = typeLabel(facet.role);
            const picked = [...roleList(value, facet.roleKey)];
            const labelOf = new Map(facet.options.map((o) => [o.key, o.label]));
            // Own entries only: a role keyed `constructor` must not read
            // `Object.prototype.constructor` as its search text.
            const term = Object.prototype.hasOwnProperty.call(search, facet.roleKey)
              ? search[facet.roleKey]
              : "";
            const shown = rankFacetOptions(facet.options, term, i18n.language);
            const showEmpty = !term.trim() || searchRank(emptyLabel, term) >= 0;
            return (
              <FormControl key={facet.roleKey} size="small" fullWidth>
                <InputLabel sx={{ fontSize: 14 }}>{roleLabel}</InputLabel>
                <Select
                  multiple
                  value={picked}
                  label={roleLabel}
                  inputProps={{ "data-testid": `stakeholder-facet-${facet.roleKey}` }}
                  onChange={(e) => setRole(facet.roleKey, e.target.value as string[])}
                  onClose={() => setSearch((s) => ({ ...s, [facet.roleKey]: "" }))}
                  sx={{ fontSize: 14 }}
                  MenuProps={{ autoFocus: false, PaperProps: { sx: { maxHeight: 300 } } }}
                  renderValue={(vals) => (
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.25 }}>
                      {(vals as string[]).map((id) => {
                        const isEmpty = id === STAKEHOLDER_EMPTY_KEY;
                        const label = isEmpty ? emptyLabel : labelOf.get(id);
                        if (!label) return null;
                        return (
                          <Chip
                            key={id}
                            label={label}
                            size="small"
                            icon={isEmpty ? undefined : <MaterialSymbol icon="person" size={14} />}
                            sx={{ height: 20, fontSize: 12, ...(isEmpty ? { fontStyle: "italic" } : {}) }}
                            onDelete={() => setRole(facet.roleKey, picked.filter((p) => p !== id))}
                            onMouseDown={(e) => e.stopPropagation()}
                          />
                        );
                      })}
                    </Box>
                  )}
                >
                  <ListSubheader sx={{ p: 0.5, lineHeight: "unset" }}>
                    <TextField
                      size="small"
                      autoFocus
                      placeholder={t("filter.searchEllipsis")}
                      fullWidth
                      value={term}
                      onChange={(e) => setSearch((s) => ({ ...s, [facet.roleKey]: e.target.value }))}
                      onKeyDown={(e) => e.stopPropagation()}
                      InputProps={{
                        startAdornment: (
                          <InputAdornment position="start">
                            <MaterialSymbol icon="search" size={18} />
                          </InputAdornment>
                        ),
                        sx: { fontSize: 14 },
                      }}
                    />
                  </ListSubheader>
                  {showEmpty && (
                    <MenuItem value={STAKEHOLDER_EMPTY_KEY}>
                      <Checkbox
                        size="small"
                        checked={picked.includes(STAKEHOLDER_EMPTY_KEY)}
                        sx={{ p: 0, mr: 1 }}
                      />
                      <Typography variant="body2" sx={{ fontSize: 14, fontStyle: "italic" }}>
                        {emptyLabel}
                      </Typography>
                    </MenuItem>
                  )}
                  {shown.map((o) => (
                    <MenuItem key={o.key} value={o.key}>
                      <Checkbox size="small" checked={picked.includes(o.key)} sx={{ p: 0, mr: 1 }} />
                      <Typography variant="body2" sx={{ fontSize: 14 }}>
                        {o.label}
                      </Typography>
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            );
          })}
        </Box>
      </Collapse>
    </>
  );
}
