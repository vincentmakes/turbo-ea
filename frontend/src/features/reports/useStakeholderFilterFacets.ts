import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import { buildStakeholderFacets, stakeholderRoleKeys } from "@/lib/stakeholderFilters";
import type {
  StakeholderFilters,
  StakeholderHolders,
  StakeholderPerson,
  StakeholderRoleDef,
} from "@/lib/stakeholderFilters";

/** One Stakeholders facet as `CardFilterSection` renders it: role label resolved. */
export interface StakeholderFilterFacet {
  roleKey: string;
  label: string;
  options: { key: string; label: string }[];
}

export interface StakeholderFilterFacetsInput {
  /** The payload's `stakeholder_roles`; absent when the reader may not see stakeholders. */
  roles: readonly StakeholderRoleDef[] | null | undefined;
  /** The payload's `stakeholder_people`. */
  people: readonly StakeholderPerson[] | null | undefined;
  /** The payload's items, each with its `stakeholders`. */
  items: readonly { stakeholders?: StakeholderHolders | null }[];
  /** The current picks, so a picked person no longer assigned stays visible. */
  picks: StakeholderFilters | null | undefined;
}

export interface StakeholderFilterFacetsResult {
  /** One facet per payload role, labels resolved for the current locale. */
  facets: StakeholderFilterFacet[];
  /**
   * The applicable role keys (`stakeholderRoleKeys`): what the matcher, the
   * count and the print header take. `undefined` without `stakeholder_roles`.
   */
  roleKeys: ReadonlySet<string> | undefined;
}

/**
 * The Stakeholders row's facets for a portfolio-style payload
 * (`stakeholder_roles`, `stakeholder_people`, items' `stakeholders`), with the
 * role labels resolved through `useTypeLabel()`. Shared by every consumer of
 * `CardFilterSection` so none builds the options by hand.
 */
export function useStakeholderFilterFacets({
  roles,
  people,
  items,
  picks,
}: StakeholderFilterFacetsInput): StakeholderFilterFacetsResult {
  const { t } = useTranslation("reports");
  const roleLabel = useTypeLabel();
  const noLongerAssigned = t("portfolio.stakeholderNoLongerAssigned");
  const facets = useMemo(
    () =>
      buildStakeholderFacets({ roles, people, items, picks, noLongerAssigned }).map((f) => ({
        roleKey: f.roleKey,
        label: roleLabel(f.role),
        options: f.options,
      })),
    [roles, people, items, picks, noLongerAssigned, roleLabel],
  );
  const roleKeys = useMemo(() => stakeholderRoleKeys(roles), [roles]);
  return { facets, roleKeys };
}
