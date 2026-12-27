import { useState, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import LinkifiedText from "@/components/LinkifiedText";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import TextField from "@mui/material/TextField";
import MenuItem from "@mui/material/MenuItem";
import ListSubheader from "@mui/material/ListSubheader";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import Alert from "@mui/material/Alert";
import Tooltip from "@mui/material/Tooltip";
import Divider from "@mui/material/Divider";
import MaterialSymbol from "@/components/MaterialSymbol";
import TagPicker from "@/components/TagPicker";
import { api } from "@/api/client";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useMetamodel } from "@/hooks/useMetamodel";
import {
  useTypeLabel,
  useRelationLabel,
  useFieldLabel,
  useResolveLabel,
  useSubtypeLabel,
} from "@/hooks/useResolveLabel";
import { usePpmEnabled } from "@/hooks/usePpmEnabled";
import { subtypeGroupBy } from "@/features/ppm/ppmPortfolioModel";
import { useBpmEnabled } from "@/hooks/useBpmEnabled";
import CardFilterSection from "@/features/reports/CardFilterSection";
import {
  EMPTY_CARD_FILTERS,
  clearCardFilterValues,
  type CardFilterValue,
  type FilterMember,
} from "@/features/reports/cardFilters";
import type { RelTypeDef, TagGroupDef } from "@/features/reports/portfolioHelpers";
import { useCardFilterOptions } from "@/features/reports/useCardFilterOptions";
import { useStakeholderFilterFacets } from "@/features/reports/useStakeholderFilterFacets";
import type {
  StakeholderHolders,
  StakeholderPerson,
  StakeholderRoleDef,
} from "@/lib/stakeholderFilters";
import { unshownStakeholderPicks as unshownPicks } from "@/lib/stakeholderFilters";
import { picksSelfAssignableRole } from "@/lib/stakeholderRoles";
import type { WebPortal, TagGroup, PortalView, PpmGroupOption } from "@/types";
import {
  canBeVisitorFilter,
  eligibleVisitorFilters,
  effectiveVisitorFilters,
  hiddenStakeholderPresetRoles,
  legacyTagsSpanGroups,
  portalCardFilters,
  portalFiltersBody,
  storedVisitorFilters,
  toggleVisitorFilters,
  visitorFiltersBody,
  type VisitorFilterInput,
} from "./webPortalFilters";
import PortalDisplayConfig from "./PortalDisplayConfig";
import { fieldGroups, type DisplayGroup } from "./portalDisplayGroups";
import { alpha, useTheme } from "@mui/material/styles";
import { useReadableColor } from "@/hooks/useReadableColor";

interface ToggleEntry {
  card: boolean;
  detail: boolean;
}
type Toggles = Record<string, ToggleEntry>;

const BUILT_IN_PROPERTY_KEYS = [
  "description",
  "lifecycle",
  "tags",
  "subscribers",
  "data_quality",
  "approval_status",
] as const;

const DEFAULT_CARD: Record<string, boolean> = {
  description: true,
  lifecycle: true,
  tags: true,
  subscribers: true,
  data_quality: true,
  approval_status: false,
};

const DEFAULT_DETAIL: Record<string, boolean> = {
  description: true,
  lifecycle: true,
  tags: true,
  subscribers: true,
  data_quality: true,
  approval_status: true,
};

/** What `GET /web-portals/filter-options` returns for one card type. */
interface FilterOptionsResponse {
  relation_types: RelTypeDef[];
  groupable_types: Record<string, FilterMember[]>;
  tag_groups: TagGroupDef[];
  /**
   * The Stakeholders row, only for an admin with `stakeholders.view` on the
   * type: the type's roles, the people named, and who holds which role on
   * the cards the admin may read. Absent otherwise: no Stakeholders row.
   */
  stakeholder_roles?: StakeholderRoleDef[];
  stakeholder_people?: StakeholderPerson[];
  stakeholder_holders?: StakeholderHolders;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const EMPTY_REL_TYPES: RelTypeDef[] = [];
const EMPTY_GROUPABLE: Record<string, FilterMember[]> = {};
const EMPTY_TAG_GROUPS: TagGroupDef[] = [];
const NO_HOLDER_ITEMS: { stakeholders?: StakeholderHolders }[] = [];
const NO_LOCKED_FILTERS: ReadonlyMap<string, string> = new Map();
// Stryker disable all: spacing is presentation; jsdom lays nothing out
const OBSERVER_HINT_SX = { mt: 1 };
// Stryker restore all

export default function WebPortalsAdmin() {
  const theme = useTheme();
  const { t } = useTranslation(["admin", "common"]);
  const { types, relationTypes } = useMetamodel();
  const typeLabel = useTypeLabel();
  const relLabel = useRelationLabel();
  const fieldLabel = useFieldLabel();
  const stLabel = useSubtypeLabel();
  const rl = useResolveLabel();

  const BUILT_IN_PROPERTIES = BUILT_IN_PROPERTY_KEYS.map((key) => ({
    key,
    label: t(`webPortals.builtInProps.${key}`),
  }));
  const [portals, setPortals] = useState<WebPortal[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPortal, setEditingPortal] = useState<WebPortal | null>(null);
  const [error, setError] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  // Form fields
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugManual, setSlugManual] = useState(false);
  const [description, setDescription] = useState("");
  const [cardType, setCardType] = useState("");
  const [isPublished, setIsPublished] = useState(false);
  const [toggles, setToggles] = useState<Toggles>({});
  const [filterSubtypes, setFilterSubtypes] = useState<string[]>([]);
  const [filterTagIds, setFilterTagIds] = useState<string[]>([]);
  // A card-list portal's preset: the filter set the portfolio reports share.
  const [cardFilters, setCardFilters] = useState<CardFilterValue>(EMPTY_CARD_FILTERS);
  const [cardFiltersCollapsed, setCardFiltersCollapsed] = useState(false);
  // Approval statuses have no control here (seeds and the API set them), so
  // a save carries back whatever the portal already had.
  const [approvalStatuses, setApprovalStatuses] = useState<string[]>([]);
  const [tagGroups, setTagGroups] = useState<TagGroup[]>([]);
  const [showLogo, setShowLogo] = useState(true);
  // The visitor filter column: the admin's list, or null while it follows the
  // computed default; and whether visitors may add more filters.
  const [visitorFilters, setVisitorFilters] = useState<string[] | null>(null);
  const [visitorCanAdd, setVisitorCanAdd] = useState(true);
  const [accessMode, setAccessMode] = useState<"public" | "sso">("public");
  const [view, setView] = useState<PortalView>("cards");
  // Money and names are published only once the admin switches them on.
  // Stryker disable next-line BooleanLiteral: never read, both ways into the dialog (resetForm, openEdit) set it first
  const [ppmShowCosts, setPpmShowCosts] = useState(false);
  const [ppmShowPeople, setPpmShowPeople] = useState(false);
  const [ppmShowNarrative, setPpmShowNarrative] = useState(true);
  // What the published board opens on. Visitors can change both; nothing is
  // persisted, so a reload returns to whatever is configured here.
  const [ppmGroupBy, setPpmGroupBy] = useState("Organization");
  const [ppmSubtype, setPpmSubtype] = useState("");
  const [ppmGroupOptions, setPpmGroupOptions] = useState<PpmGroupOption[]>([]);
  // Process Navigator portal: one exposure switch plus the state the house opens on.
  const [bpmShowElementLinks, setBpmShowElementLinks] = useState(false);
  const [bpmLevel, setBpmLevel] = useState(2);
  const [bpmOverlay, setBpmOverlay] = useState("processType");
  const [allowedDomains, setAllowedDomains] = useState<string[]>([]);
  const [domainInput, setDomainInput] = useState("");
  const [ssoEnabled, setSsoEnabled] = useState(false);
  const { ppmEnabled } = usePpmEnabled();
  const { bpmEnabled } = useBpmEnabled();

  const visibleTypes = types.filter((tp) => !tp.is_hidden);

  const load = async () => {
    try {
      const data = await api.get<WebPortal[]>("/web-portals");
      setPortals(data);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
    api
      .get<TagGroup[]>("/tag-groups")
      .then(setTagGroups)
      .catch(() => setTagGroups([]));
    // The same list the board's Group by dropdown is built from, so the admin
    // cannot configure a grouping the board would not offer.
    api
      .get<PpmGroupOption[]>("/reports/ppm/group-options")
      .then(setPpmGroupOptions)
      .catch(() => setPpmGroupOptions([]));
    api
      .get<{ enabled: boolean }>("/auth/sso/config")
      .then((cfg) => setSsoEnabled(cfg.enabled === true))
      .catch(() => setSsoEnabled(false));
  }, []);

  const resetForm = () => {
    setName("");
    setSlug("");
    setSlugManual(false);
    setDescription("");
    setCardType("");
    setIsPublished(false);
    setToggles({});
    setFilterSubtypes([]);
    setFilterTagIds([]);
    setCardFilters(EMPTY_CARD_FILTERS);
    setCardFiltersCollapsed(false);
    setApprovalStatuses([]);
    setShowLogo(true);
    setVisitorFilters(null);
    setVisitorCanAdd(true);
    setAccessMode("public");
    setView("cards");
    setBpmShowElementLinks(false);
    setBpmLevel(2);
    setBpmOverlay("processType");
    setPpmShowCosts(false);
    setPpmShowPeople(false);
    setPpmShowNarrative(true);
    setPpmGroupBy("Organization");
    setPpmSubtype("");
    setAllowedDomains([]);
    setDomainInput("");
    setError("");
    setEditingPortal(null);
  };

  const openCreate = () => {
    resetForm();
    setDialogOpen(true);
  };

  const openEdit = (portal: WebPortal) => {
    setEditingPortal(portal);
    setName(portal.name);
    setSlug(portal.slug);
    setSlugManual(true);
    setDescription(portal.description || "");
    setCardType(portal.card_type);
    setIsPublished(portal.is_published);
    setToggles(
      (portal.card_config as Record<string, unknown>)?.toggles as Toggles || {}
    );
    setShowLogo(
      (portal.card_config as Record<string, unknown>)?.show_logo !== false
    );
    setVisitorFilters(storedVisitorFilters(portal.card_config));
    setVisitorCanAdd(portal.card_config?.visitor_can_add_filters !== false);
    setFilterSubtypes(
      ((portal.filters as Record<string, unknown>)?.subtypes as string[]) || []
    );
    setFilterTagIds(
      ((portal.filters as Record<string, unknown>)?.tag_ids as string[]) || []
    );
    setCardFilters(portalCardFilters(portal.filters));
    setCardFiltersCollapsed(false);
    const approval = (portal.filters as Record<string, unknown> | undefined)?.approval_statuses;
    setApprovalStatuses(
      Array.isArray(approval) ? approval.filter((v): v is string => typeof v === "string") : [],
    );
    setAccessMode(portal.access_mode === "sso" ? "sso" : "public");
    setView(
      portal.view === "ppm_portfolio" || portal.view === "process_navigator"
        ? portal.view
        : "cards",
    );
    const bpmCfg =
      ((portal.card_config as Record<string, unknown>)?.bpm as Record<string, unknown>) || {};
    setBpmShowElementLinks(bpmCfg.show_element_links === true);
    setBpmLevel(typeof bpmCfg.default_level === "number" ? bpmCfg.default_level : 2);
    setBpmOverlay((bpmCfg.default_overlay as string) || "processType");
    const ppmCfg =
      ((portal.card_config as Record<string, unknown>)?.ppm as Record<string, unknown>) || {};
    setPpmShowCosts(ppmCfg.show_costs === true);
    setPpmShowPeople(ppmCfg.show_people === true);
    setPpmShowNarrative(ppmCfg.show_report_narrative !== false);
    setPpmGroupBy((ppmCfg.default_group_by as string) || "Organization");
    setPpmSubtype((ppmCfg.default_subtype as string) || "");
    setAllowedDomains(portal.allowed_email_domains || []);
    setDomainInput("");
    setError("");
    setDialogOpen(true);
  };

  const handleNameChange = (value: string) => {
    setName(value);
    if (!slugManual) {
      setSlug(slugify(value));
    }
  };

  const selectedType = visibleTypes.find((tp) => tp.key === cardType);

  // The options the card filters offer, for a card-list portal with a type.
  const filterOptionsPath =
    dialogOpen && view === "cards" && cardType
      ? `/web-portals/filter-options?type=${encodeURIComponent(cardType)}`
      : null;
  const { data: filterOptions, loading: filterOptionsLoading } = useApiQuery<FilterOptionsResponse>(
    filterOptionsPath,
    { keepPreviousData: false },
  );
  const {
    relationOptions,
    relSubtypes,
    subtypeOptions,
    catalog: fieldCatalog,
    kindByKey: conditionKinds,
  } = useCardFilterOptions({
    cardTypeKey: filterOptionsPath ? cardType : "",
    relationTypes: filterOptions?.relation_types ?? EMPTY_REL_TYPES,
    groupableTypes: filterOptions?.groupable_types ?? EMPTY_GROUPABLE,
    includeDescendants: cardFilters.includeDescendants,
    // A portal never filters on costs, whoever sets it up.
    canViewCosts: false,
  });
  // The Stakeholders row: the holders of every role as one item, which is
  // all the facets need to offer "people who hold role R on cards of this type".
  const holderItems = useMemo(
    () =>
      filterOptions?.stakeholder_holders
        ? [{ stakeholders: filterOptions.stakeholder_holders }]
        : NO_HOLDER_ITEMS,
    [filterOptions],
  );
  const { facets: stakeholderFacets } = useStakeholderFilterFacets({
    roles: filterOptions?.stakeholder_roles,
    people: filterOptions?.stakeholder_people,
    items: holderItems,
    picks: cardFilters.stakeholderFilters,
  });
  // `stakeholder_roles` in the options is the server's word that this admin
  // may see who is assigned to the type, and so set the stakeholder preset.
  // Unknown while the options load or after they failed: then nothing is
  // said about the permission (`lockedVisitorFilters`).
  const maySetStakeholders = !!filterOptions?.stakeholder_roles;
  // The roles of a stored stakeholder preset the server did not show this
  // admin (no permission to view who is assigned to the portal's type): the
  // preset applies, cannot be changed here, and locks the view and card type.
  const hiddenPresetRoles = hiddenStakeholderPresetRoles(editingPortal);
  // Stored picks for roles the Stakeholders row has no facet for — a role
  // archived since, or every role for an admin who may not see stakeholders.
  // The published page still applies them, so they are never dropped quietly.
  const unshownStakeholderPicks = useMemo(
    () => unshownPicks(cardFilters.stakeholderFilters, stakeholderFacets),
    [cardFilters.stakeholderFilters, stakeholderFacets],
  );
  const unshownRoleCount = Object.keys(unshownStakeholderPicks).length;
  const unshownPickCount = Object.values(unshownStakeholderPicks).reduce(
    (n, ids) => n + ids.length,
    0,
  );
  const removeUnshownStakeholderPicks = () =>
    setCardFilters((prev) => ({
      ...prev,
      stakeholderFilters: Object.fromEntries(
        Object.entries(prev.stakeholderFilters).filter(
          ([role]) => !Object.prototype.hasOwnProperty.call(unshownStakeholderPicks, role),
        ),
      ),
    }));
  // The visitor stakeholder filter publishes who holds each role: an admin
  // who may not see that can untick it, never tick it where it was not. It
  // counts as stored only on the portal's stored card type: on another type
  // it would publish that type's people, so the server judges it new there.
  const storedVisitorStakeholders =
    !!editingPortal &&
    editingPortal.card_type === cardType &&
    storedVisitorFilters(editingPortal.card_config)?.includes("subscribers") === true;
  // Why the box cannot be ticked now: the options are still loading (say
  // nothing about the permission yet), they failed to load (no options once
  // loading is over: the query keeps no previous data, so an error always
  // leaves none), or the admin may not see stakeholders on this type.
  const visitorStakeholderLock = maySetStakeholders || storedVisitorStakeholders
    ? null
    : filterOptionsLoading
      ? t("webPortals.cardFiltersLoading")
      : !filterOptions
        ? t("webPortals.visitorStakeholderFilterUnavailable")
        : t("webPortals.visitorStakeholderFilterNeedsPermission");
  const lockedVisitorFilters = useMemo(
    () =>
      visitorStakeholderLock === null
        ? NO_LOCKED_FILTERS
        : new Map([["subscribers", visitorStakeholderLock]]),
    [visitorStakeholderLock],
  );

  // Relation types applicable to the selected card type
  // Since the API excludes hidden types, check that the other-end type exists in visible types
  const visibleTypeKeys = new Set(types.map((tp) => tp.key));
  const applicableRelTypes = cardType
    ? relationTypes.filter(
        (r) =>
          !r.is_hidden &&
          (r.source_type_key === cardType ||
            r.target_type_key === cardType) &&
          visibleTypeKeys.has(
            r.source_type_key === cardType
              ? r.target_type_key
              : r.source_type_key
          )
      )
    : [];

  // What the visitor filter column reads: which rows can be a filter, and the
  // default it is compared against (`defaultVisitorFilters`).
  const visitorInput: VisitorFilterInput = {
    subtypes: selectedType?.subtypes,
    fieldsSchema: selectedType?.fields_schema ?? [],
    relationKeys: applicableRelTypes.map((r) => r.key),
    toggles,
  };
  const eligibleFilters = new Set(eligibleVisitorFilters(visitorInput));
  const checkedFilters = new Set(effectiveVisitorFilters(visitorFilters, visitorInput));

  const getOtherTypeLabel = (rt: { source_type_key: string; target_type_key: string }) => {
    const otherKey =
      rt.source_type_key === cardType
        ? rt.target_type_key
        : rt.source_type_key;
    const tp = types.find((tp) => tp.key === otherKey);
    return tp ? typeLabel(tp) : otherKey;
  };

  // The Display configuration's groups: the built-in properties, each section
  // of the card type with its fields, then the relation types.
  const generalGroup: DisplayGroup = {
    key: "general",
    label: t("webPortals.generalProperties"),
    rows: BUILT_IN_PROPERTIES.map((prop) => ({
      key: prop.key,
      label: prop.label,
      defaultCard: DEFAULT_CARD[prop.key],
      defaultDetail: DEFAULT_DETAIL[prop.key],
      // Tags and stakeholders are the built-ins a visitor may filter on.
      filterKey: prop.key === "tags" || prop.key === "subscribers" ? prop.key : undefined,
    })),
  };
  const sectionGroups = fieldGroups(selectedType?.fields_schema ?? [], {
    sectionLabel: (section) => rl(section.section, section.translations),
    descriptionLabel: t("common:labels.description"),
    fieldLabel,
    canBeFilter: canBeVisitorFilter,
  });
  const relationGroup: DisplayGroup = {
    key: "relations",
    label: t("webPortals.relatedItems"),
    rows: applicableRelTypes.map((rt) => ({
      key: `rel:${rt.key}`,
      label: getOtherTypeLabel(rt),
      hint: rt.source_type_key === cardType ? relLabel(rt) : relLabel(rt, true),
      defaultCard: false,
      defaultDetail: false,
      filterKey: `rel:${rt.key}`,
    })),
  };

  const commitDomainInput = (raw: string): string[] => {
    const parts = raw
      .split(/[\s,;]+/)
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean);
    if (!parts.length) return allowedDomains;
    const next = Array.from(new Set([...allowedDomains, ...parts]));
    setAllowedDomains(next);
    setDomainInput("");
    return next;
  };

  const handleSave = async () => {
    setError("");
    const isPortfolio = view === "ppm_portfolio";
    const isNavigator = view === "process_navigator";
    const isBoard = isPortfolio || isNavigator;
    // Per-field toggles are meaningless on the portfolio board, which has a
    // fixed set of columns; it carries its own three exposure switches instead.
    const hasToggles = !isBoard && Object.keys(toggles).length > 0;
    const ppmConfig = isPortfolio
      ? {
          show_costs: ppmShowCosts,
          show_people: ppmShowPeople,
          show_report_narrative: ppmShowNarrative,
          default_group_by: ppmGroupBy,
          default_subtype: ppmSubtype,
        }
      : null;
    // `card_config` collapses to null when there is nothing in it — the PPM
    // block has to count, or the switches would silently vanish on save.
    const bpmConfig = isNavigator
      ? {
          show_element_links: bpmShowElementLinks,
          default_level: bpmLevel,
          default_overlay: bpmOverlay,
        }
      : null;
    // `card_config` collapses to null when there is nothing in it — each board's
    // block has to count, or its switches silently vanish on save.
    // Visitor filters belong to a card-list portal: the list only when it
    // differs from the computed default, the switch only when off.
    const visitorList = isBoard ? undefined : visitorFiltersBody(visitorFilters, visitorInput);
    const visitorAddOff = !isBoard && !visitorCanAdd;
    const hasCardConfig =
      hasToggles ||
      !showLogo ||
      ppmConfig !== null ||
      bpmConfig !== null ||
      visitorList !== undefined ||
      visitorAddOff;
    // Fold any un-committed text in the domain input into the list on save.
    const effectiveDomains =
      accessMode === "sso" && domainInput.trim()
        ? commitDomainInput(domainInput)
        : allowedDomains;
    const body = {
      name,
      slug,
      description: description || null,
      // The backend pins a portfolio portal to Initiative; send what the form
      // shows so the two never disagree.
      card_type: isPortfolio ? "Initiative" : isNavigator ? "BusinessProcess" : cardType,
      view,
      is_published: isPublished,
      access_mode: accessMode,
      allowed_email_domains:
        accessMode === "sso" && effectiveDomains.length > 0 ? effectiveDomains : null,
      display_fields: null,
      filters: portalFiltersBody({
        view,
        cardFilters,
        subtypes: filterSubtypes,
        tagIds: filterTagIds,
        approvalStatuses,
        kindByKey: conditionKinds,
        // The server keeps a preset it did not show this admin.
        withholdStakeholders: hiddenPresetRoles > 0,
      }),
      card_config: hasCardConfig
        ? {
            ...(hasToggles ? { toggles } : {}),
            ...(ppmConfig ? { ppm: ppmConfig } : {}),
            ...(bpmConfig ? { bpm: bpmConfig } : {}),
            ...(visitorList !== undefined ? { visitor_filters: visitorList } : {}),
            ...(visitorAddOff ? { visitor_can_add_filters: false } : {}),
            show_logo: showLogo,
          }
        : null,
    };
    try {
      if (editingPortal) {
        await api.patch(`/web-portals/${editingPortal.id}`, body);
      } else {
        await api.post("/web-portals", body);
      }
      setDialogOpen(false);
      resetForm();
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("webPortals.saveError"));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/web-portals/${id}`);
      setDeleteConfirm(null);
      load();
    } catch {
      // ignore
    }
  };

  const handleTogglePublish = async (portal: WebPortal) => {
    try {
      await api.patch(`/web-portals/${portal.id}`, {
        is_published: !portal.is_published,
      });
      load();
    } catch {
      // ignore
    }
  };

  const getTypeLabel = (key: string) => {
    const ct = types.find((tp) => tp.key === key);
    return ct ? typeLabel(ct) : key;
  };

  const readable = useReadableColor();
  const getTypeColor = (key: string) => {
    const ct = types.find((tp) => tp.key === key);
    return ct?.color || theme.palette.grey[700];
  };

  return (
    <Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 3 }}>
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
          {t("webPortals.description")}
        </Typography>
        <Button
          variant="contained"
          startIcon={<MaterialSymbol icon="add" size={18} />}
          onClick={openCreate}
          sx={{ flexShrink: 0 }}
        >
          {t("webPortals.createPortal")}
        </Button>
      </Box>

      {portals.length === 0 && (
        <Card>
          <CardContent
            sx={{
              textAlign: "center",
              py: 6,
            }}
          >
            <MaterialSymbol
              icon="language"
              size={48}
              color={theme.palette.action.disabled}
            />
            <Typography variant="h6" color="text.secondary" sx={{ mt: 1 }}>
              {t("webPortals.noPortals")}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {t("webPortals.noPortalsHint")}
            </Typography>
            <Button variant="outlined" onClick={openCreate}>
              {t("webPortals.createPortal")}
            </Button>
          </CardContent>
        </Card>
      )}

      {portals.map((portal) => (
        <Card key={portal.id} sx={{ mb: 2 }}>
          <CardContent
            sx={{ display: "flex", alignItems: "center", gap: 2, py: 2 }}
          >
            <MaterialSymbol
              icon="language"
              size={24}
              color={getTypeColor(portal.card_type)}
            />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <Typography variant="subtitle1" fontWeight={600}>
                  {portal.name}
                </Typography>
                <Chip
                  label={portal.is_published ? t("common:status.published") : t("common:status.draft")}
                  size="small"
                  color={portal.is_published ? "success" : "default"}
                  sx={{ height: 22, fontSize: "0.7rem" }}
                />
              </Box>
              <Box
                sx={{ display: "flex", alignItems: "center", gap: 1, mt: 0.5 }}
              >
                <Chip
                  label={getTypeLabel(portal.card_type)}
                  size="small"
                  sx={{
                    height: 20,
                    fontSize: "0.65rem",
                    bgcolor: alpha(getTypeColor(portal.card_type), 0.094),
                    color: readable(getTypeColor(portal.card_type)),
                    fontWeight: 600,
                  }}
                />
                <Typography
                  component="a"
                  href={`/portal/${portal.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="caption"
                  sx={{
                    color: "primary.main",
                    textDecoration: "none",
                    "&:hover": { textDecoration: "underline" },
                  }}
                  onClick={(e: React.MouseEvent) => e.stopPropagation()}
                >
                  /portal/{portal.slug}
                </Typography>
              </Box>
              {portal.description && (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mt: 0.5 }}
                >
                  <LinkifiedText text={portal.description} />
                </Typography>
              )}
            </Box>
            <Tooltip
              title={portal.is_published ? t("webPortals.unpublish") : t("webPortals.publish")}
            >
              <IconButton
                size="small"
                onClick={() => handleTogglePublish(portal)}
                color={portal.is_published ? "success" : "default"}
              >
                <MaterialSymbol
                  icon={portal.is_published ? "visibility" : "visibility_off"}
                  size={20}
                />
              </IconButton>
            </Tooltip>
            <Tooltip title={t("webPortals.openPortal")}>
              <IconButton
                size="small"
                component="a"
                href={`/portal/${portal.slug}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MaterialSymbol icon="open_in_new" size={20} />
              </IconButton>
            </Tooltip>
            <Tooltip title={t("webPortals.copyUrl")}>
              <IconButton
                size="small"
                onClick={() => {
                  navigator.clipboard.writeText(
                    `${window.location.origin}/portal/${portal.slug}`
                  );
                }}
              >
                <MaterialSymbol icon="content_copy" size={20} />
              </IconButton>
            </Tooltip>
            <Tooltip title={t("webPortals.editPortal")}>
              <IconButton size="small" onClick={() => openEdit(portal)}>
                <MaterialSymbol icon="edit" size={20} />
              </IconButton>
            </Tooltip>
            <Tooltip title={t("common:actions.delete")}>
              <IconButton
                size="small"
                color="error"
                onClick={() => setDeleteConfirm(portal.id)}
              >
                <MaterialSymbol icon="delete" size={20} />
              </IconButton>
            </Tooltip>
          </CardContent>
        </Card>
      ))}

      {/* Create / Edit dialog */}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>
          {editingPortal ? t("webPortals.editPortal") : t("webPortals.createWebPortal")}
        </DialogTitle>
        <DialogContent>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}

          {/* ── Section: General ── */}
          <Typography
            variant="overline"
            sx={{ display: "block", mt: 1, mb: 1.5, fontWeight: 700, color: "text.secondary", letterSpacing: 1 }}
          >
            {t("webPortals.section.general")}
          </Typography>
          <Box sx={{ display: "flex", gap: 2 }}>
            <TextField
              fullWidth
              label={t("webPortals.portalName")}
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder={t("webPortals.namePlaceholder")}
            />
            <TextField
              fullWidth
              label={t("webPortals.urlSlug")}
              value={slug}
              onChange={(e) => {
                setSlug(e.target.value);
                setSlugManual(true);
              }}
              helperText={`/portal/${slug || "..."}`}
              placeholder={t("webPortals.slugPlaceholder")}
            />
          </Box>
          <TextField
            fullWidth
            label={t("common:labels.description")}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            sx={{ mt: 2 }}
            multiline
            rows={2}
            placeholder={t("webPortals.descriptionPlaceholder")}
          />

          <Divider sx={{ my: 3 }} />

          {/* ── Section: Access protection ── */}
          <Typography
            variant="overline"
            sx={{ display: "block", mb: 1.5, fontWeight: 700, color: "text.secondary", letterSpacing: 1 }}
          >
            {t("webPortals.access.title")}
          </Typography>
          <TextField
            select
            fullWidth
            size="small"
            label={t("webPortals.access.modeLabel")}
            value={accessMode}
            onChange={(e) => setAccessMode(e.target.value as "public" | "sso")}
            helperText={
              accessMode === "sso"
                ? t("webPortals.access.ssoHint")
                : t("webPortals.access.publicHint")
            }
          >
            <MenuItem value="public">{t("webPortals.access.modePublic")}</MenuItem>
            <MenuItem value="sso" disabled={!ssoEnabled}>
              {t("webPortals.access.modeSso")}
            </MenuItem>
          </TextField>
          {!ssoEnabled && (
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: "block", mt: 0.5 }}
            >
              {t("webPortals.access.ssoNotConfigured")}
            </Typography>
          )}
          {accessMode === "sso" && (
            <Box sx={{ mt: 2 }}>
              <TextField
                fullWidth
                size="small"
                label={t("webPortals.access.domainsLabel")}
                placeholder={t("webPortals.access.domainsPlaceholder")}
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault();
                    commitDomainInput(domainInput);
                  }
                }}
                onBlur={() => domainInput.trim() && commitDomainInput(domainInput)}
                helperText={t("webPortals.access.domainsHint")}
              />
              {allowedDomains.length > 0 && (
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75, mt: 1 }}>
                  {allowedDomains.map((d) => (
                    <Chip
                      key={d}
                      label={d}
                      onDelete={() =>
                        setAllowedDomains(allowedDomains.filter((x) => x !== d))
                      }
                      size="small"
                    />
                  ))}
                </Box>
              )}
            </Box>
          )}

          <Divider sx={{ my: 3 }} />

          {/* ── Section: Data Source ── */}
          <Typography
            variant="overline"
            sx={{ display: "block", mb: 1.5, fontWeight: 700, color: "text.secondary", letterSpacing: 1 }}
          >
            {t("webPortals.section.dataSource")}
          </Typography>
          <TextField
            fullWidth
            select
            label={t("webPortals.portalType")}
            value={view}
            disabled={hiddenPresetRoles > 0}
            onChange={(e) => {
              const next = e.target.value as PortalView;
              setView(next);
              // Each board is pinned to one card type; the per-field toggles
              // and filters below key off the card type, so reset them whenever
              // the target changes.
              setToggles({});
              setVisitorFilters(null);
              setFilterSubtypes([]);
              setFilterTagIds([]);
              setCardFilters(EMPTY_CARD_FILTERS);
              if (next === "ppm_portfolio") setCardType("Initiative");
              if (next === "process_navigator") setCardType("BusinessProcess");
            }}
            sx={{ mb: 2 }}
            helperText={
              hiddenPresetRoles > 0
                ? t("webPortals.stakeholderPresetLocksScope")
                : view === "ppm_portfolio"
                ? t("webPortals.portalTypePpmHelper")
                : view === "process_navigator"
                  ? t("webPortals.portalTypeBpmHelper")
                  : t("webPortals.portalTypeCardsHelper")
            }
          >
            <MenuItem value="cards">
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <MaterialSymbol icon="grid_view" size={18} />
                {t("webPortals.portalTypeCards")}
              </Box>
            </MenuItem>
            <MenuItem value="ppm_portfolio" disabled={!ppmEnabled}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <MaterialSymbol icon="view_timeline" size={18} />
                {t("webPortals.portalTypePpm")}
                {!ppmEnabled && (
                  <Typography variant="caption" color="text.secondary">
                    {t("webPortals.portalTypePpmDisabled")}
                  </Typography>
                )}
              </Box>
            </MenuItem>
            <MenuItem value="process_navigator" disabled={!bpmEnabled}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <MaterialSymbol icon="account_tree" size={18} />
                {t("webPortals.portalTypeBpm")}
                {!bpmEnabled && (
                  <Typography variant="caption" color="text.secondary">
                    {t("webPortals.portalTypeBpmDisabled")}
                  </Typography>
                )}
              </Box>
            </MenuItem>
          </TextField>
          <TextField
            fullWidth
            select
            label={t("common:labels.type")}
            value={cardType}
            // Pinned for a board portal — kept visible but locked, because the
            // subtype and tag pickers below still resolve against it.
            disabled={view !== "cards" || hiddenPresetRoles > 0}
            onChange={(e) => {
              setCardType(e.target.value);
              setToggles({});
              setVisitorFilters(null);
              setFilterSubtypes([]);
              setFilterTagIds([]);
              setCardFilters(EMPTY_CARD_FILTERS);
            }}
            helperText={
              hiddenPresetRoles > 0
                ? t("webPortals.stakeholderPresetLocksScope")
                : view === "ppm_portfolio"
                ? t("webPortals.cardTypePinnedHelper")
                : view === "process_navigator"
                  ? t("webPortals.cardTypePinnedBpmHelper")
                  : t("webPortals.cardTypeHelper")
            }
          >
            {visibleTypes.map((ct) => (
              <MenuItem key={ct.key} value={ct.key}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <MaterialSymbol
                    icon={ct.icon}
                    size={18}
                    color={ct.color}
                  />
                  {typeLabel(ct)}
                </Box>
              </MenuItem>
            ))}
          </TextField>

          {view === "cards" && cardType && (
            <Box sx={{ mt: 2 }}>
              <CardFilterSection
                label={t("webPortals.cardFilters")}
                collapsed={cardFiltersCollapsed}
                onToggle={() => setCardFiltersCollapsed((v) => !v)}
                value={cardFilters}
                onChange={setCardFilters}
                relationOptions={relationOptions}
                tagGroups={filterOptions?.tag_groups ?? EMPTY_TAG_GROUPS}
                subtypeOptions={subtypeOptions}
                catalog={fieldCatalog}
                relSubtypes={relSubtypes}
                stakeholderFacets={stakeholderFacets}
                // Clear all clears what the rows show; picks the dialog cannot
                // show stay (see the notice).
                onClearAll={() =>
                  setCardFilters((prev) => ({
                    ...clearCardFilterValues(prev),
                    stakeholderFilters: unshownPicks(prev.stakeholderFilters, stakeholderFacets),
                  }))
                }
                disabledReason={filterOptionsLoading ? t("webPortals.cardFiltersLoading") : undefined}
                // A preset this admin may not see still narrows the page: its
                // roles count, so the chip never reads zero while it applies.
                unshownCount={unshownPickCount + hiddenPresetRoles}
                notice={
                  hiddenPresetRoles > 0 && filterOptions && !filterOptionsLoading ? (
                    <Alert severity="info">
                      {t("webPortals.unshownStakeholdersNoPermission", { count: hiddenPresetRoles })}
                    </Alert>
                  ) : unshownRoleCount > 0 && filterOptions && !filterOptionsLoading ? (
                    <Alert
                      severity="info"
                      action={
                        maySetStakeholders ? (
                          <Button color="inherit" size="small" onClick={removeUnshownStakeholderPicks}>
                            {t("webPortals.unshownStakeholdersRemove")}
                          </Button>
                        ) : undefined
                      }
                    >
                      {maySetStakeholders
                        ? t("webPortals.unshownStakeholdersInactive", { count: unshownRoleCount })
                        : t("webPortals.unshownStakeholdersNoPermission", { count: unshownRoleCount })}
                    </Alert>
                  ) : undefined
                }
              />
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                {t("webPortals.cardFiltersHelper")}
              </Typography>
              {picksSelfAssignableRole(cardFilters.stakeholderFilters) && (
                <Alert severity="info" sx={OBSERVER_HINT_SX}>
                  {t("webPortals.observerPresetHint")}
                </Alert>
              )}
              {editingPortal?.card_type === cardType &&
                legacyTagsSpanGroups(
                  editingPortal.filters as Record<string, unknown> | undefined,
                  filterOptions?.tag_groups ?? EMPTY_TAG_GROUPS,
                ) && (
                  <Alert severity="info" sx={{ mt: 1 }}>
                    {t("webPortals.legacyTagsWarning")}
                  </Alert>
                )}
            </Box>
          )}

          {view !== "cards" && selectedType?.subtypes && selectedType.subtypes.length > 0 && (
            <TextField
              fullWidth
              select
              label={t("webPortals.filterSubtypes")}
              value={filterSubtypes}
              onChange={(e) =>
                setFilterSubtypes(
                  typeof e.target.value === "string"
                    ? e.target.value.split(",")
                    : (e.target.value as string[])
                )
              }
              sx={{ mt: 2 }}
              SelectProps={{ multiple: true }}
              helperText={t("webPortals.filterSubtypesHelper")}
            >
              {selectedType.subtypes.map((st) => (
                <MenuItem key={st.key} value={st.key}>
                  {stLabel(st)}
                </MenuItem>
              ))}
            </TextField>
          )}

          {view !== "cards" && cardType && tagGroups.length > 0 && (
            <Box sx={{ mt: 2 }}>
              <TagPicker
                groups={tagGroups}
                value={filterTagIds}
                onChange={setFilterTagIds}
                typeKey={cardType}
                label={t("webPortals.filterTags")}
                placeholder={t("webPortals.filterTagsPlaceholder")}
              />
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                {t("webPortals.filterTagsHelper")}
              </Typography>
            </Box>
          )}

          {view === "ppm_portfolio" && (
            <>
              <Divider sx={{ my: 3 }} />
              <Typography
                variant="overline"
                sx={{
                  display: "block",
                  mb: 0.5,
                  fontWeight: 700,
                  color: "text.secondary",
                  letterSpacing: 1,
                }}
              >
                {t("webPortals.section.displayConfig")}
              </Typography>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", mb: 1.5 }}
              >
                {t("webPortals.ppm.hint")}
              </Typography>

              {/* What the board opens on. Distinct from the subtype *filter*
                  above, which decides which initiatives are published at all —
                  this only picks the selection the visitor first sees. */}
              <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", mb: 2 }}>
                <TextField
                  select
                  size="small"
                  label={t("webPortals.ppm.defaultGroupBy")}
                  value={ppmGroupBy}
                  onChange={(e) => setPpmGroupBy(e.target.value)}
                  sx={{ minWidth: 220, flex: 1 }}
                  helperText={t("webPortals.ppm.defaultGroupByHelper")}
                >
                  <ListSubheader>{t("ppm:groupByRelatedTypes")}</ListSubheader>
                  {ppmGroupOptions.map((opt) => (
                    <MenuItem key={opt.type_key} value={opt.type_key}>
                      {typeLabel(
                        types.find((tp) => tp.key === opt.type_key) ?? {
                          key: opt.type_key,
                          label: opt.type_label,
                        },
                      )}
                    </MenuItem>
                  ))}
                  {/* One group per initiative of the subtype. A subtype the
                      portal's own filter leaves out is never loaded, so the
                      board would open with every row ungrouped: not offered. */}
                  {!!selectedType?.subtypes?.length && (
                    <ListSubheader>{t("ppm:groupBySubtypes")}</ListSubheader>
                  )}
                  {(selectedType?.subtypes || []).map((st) => {
                    const unpublished =
                      filterSubtypes.length > 0 && !filterSubtypes.includes(st.key);
                    return (
                      <MenuItem key={st.key} value={subtypeGroupBy(st.key)} disabled={unpublished}>
                        {unpublished ? (
                          <Tooltip describeChild title={t("webPortals.ppm.subtypeNotPublished")}>
                            {/* A disabled item takes no pointer events; this span does,
                                so the tooltip shows, and it swallows the click. */}
                            <span
                              style={{ pointerEvents: "auto" }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              {stLabel(st)}
                            </span>
                          </Tooltip>
                        ) : (
                          stLabel(st)
                        )}
                      </MenuItem>
                    );
                  })}
                </TextField>
                <TextField
                  select
                  size="small"
                  label={t("webPortals.ppm.defaultSubtype")}
                  value={ppmSubtype}
                  onChange={(e) => setPpmSubtype(e.target.value)}
                  sx={{ minWidth: 220, flex: 1 }}
                  helperText={t("webPortals.ppm.defaultSubtypeHelper")}
                >
                  <MenuItem value="">{t("common:all", "All")}</MenuItem>
                  {(selectedType?.subtypes || []).map((st) => (
                    <MenuItem key={st.key} value={st.key}>
                      {stLabel(st)}
                    </MenuItem>
                  ))}
                </TextField>
              </Box>

              <FormControlLabel
                control={
                  <Switch
                    checked={ppmShowCosts}
                    onChange={(e) => setPpmShowCosts(e.target.checked)}
                  />
                }
                label={
                  <Box>
                    <Typography variant="body2">{t("webPortals.ppm.showCosts")}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t("webPortals.ppm.showCostsHelper")}
                    </Typography>
                  </Box>
                }
                sx={{ display: "flex", alignItems: "flex-start", mb: 1 }}
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={ppmShowNarrative}
                    onChange={(e) => setPpmShowNarrative(e.target.checked)}
                  />
                }
                label={
                  <Box>
                    <Typography variant="body2">{t("webPortals.ppm.showNarrative")}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t("webPortals.ppm.showNarrativeHelper")}
                    </Typography>
                  </Box>
                }
                sx={{ display: "flex", alignItems: "flex-start", mb: 1 }}
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={ppmShowPeople}
                    onChange={(e) => setPpmShowPeople(e.target.checked)}
                  />
                }
                label={
                  <Box>
                    <Typography variant="body2">{t("webPortals.ppm.showPeople")}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t("webPortals.ppm.showPeopleHelper")}
                    </Typography>
                  </Box>
                }
                sx={{ display: "flex", alignItems: "flex-start" }}
              />
            </>
          )}

          {view === "process_navigator" && (
            <>
              <Divider sx={{ my: 3 }} />
              <Typography
                variant="overline"
                sx={{
                  display: "block",
                  mb: 0.5,
                  fontWeight: 700,
                  color: "text.secondary",
                  letterSpacing: 1,
                }}
              >
                {t("webPortals.section.displayConfig")}
              </Typography>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", mb: 1.5 }}
              >
                {t("webPortals.bpm.hint")}
              </Typography>

              {/* What the house opens on. Distinct from the subtype *filter*
                  above, which decides which processes are published at all —
                  this only picks what the visitor first sees, and nothing is
                  remembered, so a reload returns here. */}
              <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", mb: 2 }}>
                <TextField
                  select
                  size="small"
                  label={t("webPortals.bpm.defaultLevel")}
                  value={bpmLevel}
                  onChange={(e) => setBpmLevel(Number(e.target.value))}
                  sx={{ minWidth: 220, flex: 1 }}
                  helperText={t("webPortals.bpm.defaultLevelHelper")}
                >
                  {[1, 2, 3, 4, 5].map((lvl) => (
                    <MenuItem key={lvl} value={lvl}>
                      {lvl}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  select
                  size="small"
                  label={t("webPortals.bpm.defaultOverlay")}
                  value={bpmOverlay}
                  onChange={(e) => setBpmOverlay(e.target.value)}
                  sx={{ minWidth: 220, flex: 1 }}
                  helperText={t("webPortals.bpm.defaultOverlayHelper")}
                >
                  <MenuItem value="processType">{t("webPortals.bpm.overlayType")}</MenuItem>
                  <MenuItem value="maturity">{t("webPortals.bpm.overlayMaturity")}</MenuItem>
                  <MenuItem value="automationLevel">
                    {t("webPortals.bpm.overlayAutomation")}
                  </MenuItem>
                  <MenuItem value="riskLevel">{t("webPortals.bpm.overlayRisk")}</MenuItem>
                </TextField>
              </Box>

              <FormControlLabel
                control={
                  <Switch
                    checked={bpmShowElementLinks}
                    onChange={(e) => setBpmShowElementLinks(e.target.checked)}
                  />
                }
                label={
                  <Box>
                    <Typography variant="body2">
                      {t("webPortals.bpm.showElementLinks")}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t("webPortals.bpm.showElementLinksHelper")}
                    </Typography>
                  </Box>
                }
                sx={{ display: "flex", alignItems: "flex-start" }}
              />
            </>
          )}

          {cardType && view === "cards" && (
            <>
            <Divider sx={{ my: 3 }} />

            {/* ── Section: Display Configuration ── */}
            <Typography
              variant="overline"
              sx={{ display: "block", mb: 0.5, fontWeight: 700, color: "text.secondary", letterSpacing: 1 }}
            >
              {t("webPortals.section.displayConfig")}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1.5 }}>
              {t("webPortals.displayConfigHint")}
            </Typography>
              <PortalDisplayConfig
                key={cardType}
                general={generalGroup}
                sections={sectionGroups}
                relations={relationGroup}
                subtypeRow={(selectedType?.subtypes ?? []).length > 0}
                toggles={toggles}
                onTogglesChange={setToggles}
                filters={{
                  eligible: eligibleFilters,
                  checked: checkedFilters,
                  locked: lockedVisitorFilters,
                  onChange: (keys, checked) =>
                    setVisitorFilters(toggleVisitorFilters(visitorFilters, visitorInput, keys, checked)),
                }}
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={visitorCanAdd}
                    onChange={(e) => setVisitorCanAdd(e.target.checked)}
                  />
                }
                label={
                  <Box>
                    <Typography variant="body1" fontWeight={500}>
                      {t("webPortals.visitorCanAddFilters")}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {t("webPortals.visitorCanAddFiltersHint")}
                    </Typography>
                  </Box>
                }
                sx={{ mt: 1.5, display: "flex", alignItems: "flex-start" }}
              />
            </>
          )}

          <Divider sx={{ my: 3 }} />

          {/* ── Section: Publishing ── */}
          <FormControlLabel
            control={
              <Switch
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
              />
            }
            label={
              <Box>
                <Typography variant="body1" fontWeight={500}>
                  {t("webPortals.published")}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {t("webPortals.publishedHint")}
                </Typography>
              </Box>
            }
          />
          <FormControlLabel
            control={
              <Switch
                checked={showLogo}
                onChange={(e) => setShowLogo(e.target.checked)}
              />
            }
            label={
              <Box>
                <Typography variant="body1" fontWeight={500}>
                  {t("webPortals.showLogo")}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {t("webPortals.showLogoHint")}
                </Typography>
              </Box>
            }
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>{t("common:actions.cancel")}</Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={!name.trim() || !slug.trim() || !cardType}
          >
            {editingPortal ? t("webPortals.saveChanges") : t("common:actions.create")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog
        open={!!deleteConfirm}
        onClose={() => setDeleteConfirm(null)}
        maxWidth="xs"
      >
        <DialogTitle>{t("webPortals.deletePortal")}</DialogTitle>
        <DialogContent>
          <Typography>
            {t("webPortals.deleteConfirm")}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteConfirm(null)}>{t("common:actions.cancel")}</Button>
          <Button
            variant="contained"
            color="error"
            onClick={() => deleteConfirm && handleDelete(deleteConfirm)}
          >
            {t("common:actions.delete")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
