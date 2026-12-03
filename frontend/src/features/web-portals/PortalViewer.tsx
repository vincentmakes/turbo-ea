import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { sanitizeRichHtml } from "@/lib/richHtml";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import LinkifiedText from "@/components/LinkifiedText";
import MuiLink from "@mui/material/Link";
import { isLinkableHref } from "@/lib/linkify";
import { roleList } from "@/lib/stakeholderFilters";
import TextField from "@mui/material/TextField";
import InputAdornment from "@mui/material/InputAdornment";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import CardActionArea from "@mui/material/CardActionArea";
import Chip from "@mui/material/Chip";
import Avatar from "@mui/material/Avatar";
import AvatarGroup from "@mui/material/AvatarGroup";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import IconButton from "@mui/material/IconButton";
import Pagination from "@mui/material/Pagination";
import MenuItem from "@mui/material/MenuItem";
import CircularProgress from "@mui/material/CircularProgress";
import Collapse from "@mui/material/Collapse";
import LinearProgress from "@mui/material/LinearProgress";
import Divider from "@mui/material/Divider";
import Tooltip from "@mui/material/Tooltip";
import Alert from "@mui/material/Alert";
import CardLogoAvatar from "@/components/CardLogoAvatar";
import useMediaQuery from "@mui/material/useMediaQuery";
import { alpha, useTheme } from "@mui/material/styles";
import {
  useResolveLabel,
  useTypeLabel,
  useRelationLabel,
  useFieldLabel,
  useOptionLabel,
  useSubtypeLabel,
} from "@/hooks/useResolveLabel";
import { useDateFormat } from "@/hooks/useDateFormat";
import { bandColor, bandOf, type DataQualityBand } from "@/lib/dataQualityBands";
import {
  LIFECYCLE_PHASE_COLORS,
  NAVBAR_DEFAULTS,
  STATUS_CHIP_COLORS,
  STATUS_COLORS,
  SURFACE_SHADOW,
  brand,
  type StatusChipKey,
} from "@/theme/tokens";
import { PercentBar } from "@/components/PercentBar";
import { OptionChip } from "@/components/OptionChip";
import { booleanOption, resolveFacetField } from "@/lib/fieldFacets";
import { todayIsoDate } from "@/lib/dates";
import TagPicker from "@/components/TagPicker";
import FilterSelect from "@/components/FilterSelect";
import FieldFilters from "@/components/filters/FieldFilters";
import type { FieldFilterState } from "@/lib/fieldFilters";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { publicGet, type ApiError } from "./publicApi";
import { useLatestRequest } from "@/hooks/useLatestRequest";
import { failureMessage, wordFailure } from "@/lib/failureMessage";
import { buildAuthorizeUrl, newNonce } from "@/lib/publicSso";
import PortalPpmPortfolio from "./PortalPpmPortfolio";
import {
  EMPTY_VISITOR_FILTERS,
  cardQueryParams,
  clearVisitorFilters,
  detailRelationGroups,
  fieldsWithValues,
  hasActiveFilters as anyFilterSet,
  isVisible,
  knownFilterFields,
  loadPortalPrefs,
  portalFields,
  portalFilterCatalog,
  portalRelationTypes,
  portalSilentKey,
  portalToggles,
  relatedTypeKeys,
  relationFilterKey,
  relationFilterLabel,
  savePortalPrefs,
  showsFilter,
  stakeholderFilterRoles,
  stakeholderRoleLabel,
  tileRelations,
  visitorFilterLists,
  type VisitorFilterState,
} from "./portalViewerState";
import { BOARD_MAX_WIDTH, BOARD_GUTTER } from "@/features/ppm/ppmPortfolioFormat";
import type {
  PublicPortal,
  PortalCard,
  PortalCardListResponse,
  PortalGate,
  PortalView,
  TagGroup,
} from "@/types";

// Lazy so the navigator — and the bpmn-js chunk behind its flow viewer — never
// enters the bundle a card-portal visitor downloads.
const PortalProcessNavigator = lazy(() => import("./PortalProcessNavigator"));

/** A portal's header and sign-in gate wear the app's navbar in its default
 *  colours: a portal page sits outside the app shell. */
const TOOLBAR = NAVBAR_DEFAULTS;

/** The soft status chip a data-quality band reads as on the detail dialog. */
const QUALITY_CHIP: Record<DataQualityBand, StatusChipKey> = {
  complete: "success",
  partial: "warning",
  minimal: "error",
};

/** The soft status chip an approval status reads as: approved green, rejected
 *  red, anything else (broken, a value this build does not know) amber. */
function approvalChip(status: string): (typeof STATUS_CHIP_COLORS)[StatusChipKey] {
  if (status === "APPROVED") return STATUS_CHIP_COLORS.success;
  if (status === "REJECTED") return STATUS_CHIP_COLORS.error;
  return STATUS_CHIP_COLORS.warning;
}

// Send the browser to the IdP to authenticate a portal visitor. A portal is
// always a top-level page on this origin (it is never framed by another site),
// so a plain navigation is right here — the shared `/auth/callback` brings the
// visitor back. `silent` adds prompt=none for a no-UI attempt that only
// completes if the visitor already has an active IdP session; on any
// interaction requirement the IdP bounces straight back with an error and we
// fall back to an explicit sign-in button. The URL itself is built by the
// shared helper so the portal and the published diagram cannot drift.
function doSsoRedirect(
  sso: NonNullable<PortalGate["sso"]>,
  slug: string,
  silent: boolean,
): void {
  const nonce = newNonce();
  const url = buildAuthorizeUrl(sso, { t: "portal", slug, nonce, silent });
  if (!url) return;
  sessionStorage.setItem("portal_sso_nonce", nonce);
  window.location.href = url;
}

function Icon({
  name,
  size = 20,
  color,
}: {
  name: string;
  size?: number;
  color?: string;
}) {
  return (
    <span
      className="material-symbols-outlined"
      style={{ fontSize: size, color, userSelect: "none" }}
    >
      {name}
    </span>
  );
}

const ROLE_LABEL_KEYS: Record<string, string> = {
  responsible: "portal.roles.responsible",
  observer: "portal.roles.observer",
  technicalApplicationOwner: "portal.roles.technicalApplicationOwner",
  businessApplicationOwner: "portal.roles.businessApplicationOwner",
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

function LifecycleBar({ lifecycle, t }: { lifecycle?: Record<string, string>; t: (key: string) => string }) {
  if (!lifecycle) return null;
  const phases = [
    { key: "plan", label: t("lifecycle.plan"), color: LIFECYCLE_PHASE_COLORS.plan },
    { key: "phaseIn", label: t("lifecycle.phaseIn"), color: LIFECYCLE_PHASE_COLORS.phaseIn },
    { key: "active", label: t("lifecycle.active"), color: LIFECYCLE_PHASE_COLORS.active },
    { key: "phaseOut", label: t("lifecycle.phaseOut"), color: LIFECYCLE_PHASE_COLORS.phaseOut },
    { key: "endOfLife", label: t("lifecycle.endOfLife"), color: LIFECYCLE_PHASE_COLORS.endOfLife },
  ];
  const filled = phases.filter((p) => lifecycle[p.key]);
  if (filled.length === 0) return null;

  const now = todayIsoDate();
  let currentPhase = filled[0].key;
  for (const p of phases) {
    if (lifecycle[p.key] && lifecycle[p.key] <= now) {
      currentPhase = p.key;
    }
  }

  return (
    <Box sx={{ display: "flex", gap: 0.5, mt: 1 }}>
      {phases.map((p) => {
        const date = lifecycle[p.key];
        const isCurrent = p.key === currentPhase;
        return (
          <Tooltip key={p.key} title={`${p.label}${date ? `: ${date}` : ""}`}>
            <Box
              sx={{
                flex: 1,
                height: 6,
                borderRadius: 3,
                bgcolor: date
                  ? isCurrent
                    ? p.color
                    : `${p.color}40`
                  : "grey.300",
              }}
            />
          </Tooltip>
        );
      })}
    </Box>
  );
}

function FieldValue({
  value,
  field,
}: {
  value: unknown;
  field?: {
    type: string;
    options?: { key: string; label: string; color?: string; translations?: Record<string, string> }[];
  };
}) {
  const optLabel = useOptionLabel();
  const { t } = useTranslation("common");
  // A boolean reads as the green Yes / blue No pill card detail shows (#1266);
  // a value that is neither is unset.
  const boolOpt =
    field?.type === "boolean"
      ? booleanOption(value, { yes: t("labels.yes"), no: t("labels.no") })
      : null;
  if (value === null || value === undefined || value === "" || (field?.type === "boolean" && !boolOpt)) {
    return (
      <Typography variant="body2" color="text.disabled">
        —
      </Typography>
    );
  }
  if (field?.type === "percentage") {
    return <PercentBar value={Number(value)} width={80} height={6} />;
  }
  if (boolOpt) {
    return <OptionChip option={boolOpt} value={boolOpt.key} label={boolOpt.label} />;
  }
  if (field?.type === "single_select" && field.options) {
    const opt = field.options.find((o) => o.key === value);
    if (opt) {
      return (
        <Chip
          label={optLabel(opt)}
          size="small"
          sx={{
            height: 26,
            fontSize: "0.78rem",
            px: 0.5,
            bgcolor: opt.color ? `${opt.color}18` : "action.selected",
            color: opt.color || "text.primary",
            fontWeight: 500,
          }}
        />
      );
    }
  }
  if (
    field?.type === "multiple_select" &&
    Array.isArray(value) &&
    field.options
  ) {
    return (
      <Box sx={{ display: "flex", gap: 0.75, flexWrap: "wrap" }}>
        {(value as string[]).map((v) => {
          const opt = field.options!.find((o) => o.key === v);
          return (
            <Chip
              key={v}
              label={opt ? optLabel(opt) : v}
              size="small"
              sx={{
                height: 24,
                fontSize: "0.73rem",
                px: 0.5,
                bgcolor: opt?.color ? `${opt.color}18` : "action.selected",
                color: opt?.color || "text.primary",
              }}
            />
          );
        })}
      </Box>
    );
  }
  if (field?.type === "url" && typeof value === "string" && isLinkableHref(value)) {
    // A url-typed value is one whole link, whatever its scheme in the
    // allowlist (mailto included) — the same rendering the card page gives it.
    return (
      <Typography variant="body2" sx={{ wordBreak: "break-all" }}>
        <MuiLink href={value.trim()} target="_blank" rel="noopener noreferrer" underline="hover">
          {value}
        </MuiLink>
      </Typography>
    );
  }
  if (field?.type === "multiline_text") {
    return (
      <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
        <LinkifiedText text={String(value)} />
      </Typography>
    );
  }
  return (
    <Typography variant="body2">
      <LinkifiedText text={String(value)} />
    </Typography>
  );
}

export default function PortalViewer() {
  const { slug } = useParams<{ slug: string }>();
  // Keyed by slug: moving to another portal inside the app starts from nothing,
  // so no request for the new slug is ever built from the old portal's
  // configuration (its relation types, fields or filters).
  return <PortalViewerForSlug key={slug} slug={slug} />;
}

function PortalViewerForSlug({ slug }: { slug: string | undefined }) {
  const { t } = useTranslation("common");
  const { formatDate } = useDateFormat();
  const rl = useResolveLabel();
  const typeLabel = useTypeLabel();
  const relLabel = useRelationLabel();
  const fieldLabel = useFieldLabel();
  const optLabel = useOptionLabel();
  const stLabel = useSubtypeLabel();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));

  const [portal, setPortal] = useState<PublicPortal | null>(null);
  const [gate, setGate] = useState<PortalGate | null>(null);
  const [locked, setLocked] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [cards, setCards] = useState<PortalCard[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(24);
  const [search, setSearch] = useState("");
  // The visitor's filters: the Fields row's value (`FieldFilterState`) plus
  // the subtype, relation and tag picks.
  const [filters, setFilters] = useState<VisitorFilterState>(EMPTY_VISITOR_FILTERS);
  const [relationOptions, setRelationOptions] = useState<Record<string, { id: string; name: string }[]>>({});
  const [sortBy, setSortBy] = useState("name");
  const [sortDir, setSortDir] = useState("asc");
  const [loading, setLoading] = useState(true);
  // Loading until the first card query has answered, so "no results" never
  // flashes before it.
  const [fsLoading, setFsLoading] = useState(true);
  const [error, setError] = useState("");
  const [cardsError, setCardsError] = useState("");
  const [selectedFs, setSelectedFs] = useState<PortalCard | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    setLocked(false);
    setSigningIn(false);
    (async () => {
      try {
        // The gate endpoint is always public: it tells us the access mode and,
        // for SSO, the config needed to start the IdP redirect.
        const g = await publicGet<PortalGate>(`/web-portals/public/${slug}/gate`);
        if (cancelled) return;
        setGate(g);
        try {
          // Works for public portals, and for SSO portals when a valid
          // session cookie is already present.
          const p = await publicGet<PublicPortal>(`/web-portals/public/${slug}`);
          if (!cancelled) setPortal(p);
        } catch (e) {
          // The visitor has moved on to another portal: never start this
          // one's sign-in (a navigation away from the page they are now on).
          if (cancelled) return;
          const status = (e as ApiError).status;
          if (g.access_mode === "sso" && status === 401) {
            const canSso = Boolean(g.sso?.authorization_endpoint && g.sso?.client_id);
            const tried = sessionStorage.getItem(portalSilentKey(slug));
            // First hit: try a silent (prompt=none) sign-in so a visitor who is
            // already signed in with the IdP lands on the portal without any
            // click. The shared /auth/callback marks the attempt "failed" and
            // sends them back here if interaction is required, so we only ever
            // auto-redirect once per session.
            if (canSso && !tried) {
              sessionStorage.setItem(portalSilentKey(slug), "pending");
              if (!cancelled) setSigningIn(true);
              doSsoRedirect(g.sso!, slug, true);
              return;
            }
            if (!cancelled) setLocked(true);
          } else {
            throw e;
          }
        }
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const handlePortalSsoLogin = useCallback(() => {
    if (gate?.sso && slug) doSsoRedirect(gate.sso, slug, false);
  }, [gate, slug]);

  // The relation types turned on through card_config's `rel:<key>` toggles:
  // anywhere, on a tile, in the detail panel.
  const {
    visible: visibleRelTypes,
    card: cardRelTypes,
    detail: detailRelTypes,
  } = portalRelationTypes(portal);

  // What a visitor may filter on, as the server resolved it (never derived
  // from the schema here): the shown filters and, unless the admin switched
  // adding off, the fields "Add filter" offers.
  const visitorLists = visitorFilterLists(portal);
  const filterRelTypes = visibleRelTypes.filter((rt) =>
    showsFilter(visitorLists, relationFilterKey(rt.key)),
  );
  // One Stakeholders filter per role the admin let visitors pick people for.
  const filterRoles = stakeholderFilterRoles(portal, visitorLists);

  // Stable key for effect dependency
  const filterRelKeysStr = filterRelTypes.map((r) => r.key).join(",");

  // Fetch relation options (cards of each related type) for filter dropdowns
  useEffect(() => {
    if (!slug || !filterRelTypes.length) return;
    relatedTypeKeys(filterRelTypes).forEach((typeKey) => {
      publicGet<{ id: string; name: string }[]>(
        `/web-portals/public/${slug}/relation-options?type_key=${typeKey}`
      )
        .then((opts) =>
          setRelationOptions((prev) => ({ ...prev, [typeKey]: opts }))
        )
        // Best-effort: a filter whose options failed to load is simply not
        // offered (it has none), and the cards still load without it.
        .catch(() => {});
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, filterRelKeysStr]);

  // The Fields row's catalog, labels resolved the way the detail panel
  // resolves them.
  const filterCatalog = useMemo(
    () =>
      portalFilterCatalog(portal, visitorFilterLists(portal), {
        sectionLabel: (section) => rl(section.section, section.translations),
        descriptionLabel: t("labels.description"),
        resolveField: (f) =>
          resolveFacetField(
            { ...f, label: fieldLabel(f), options: f.options?.map((o) => ({ ...o, label: optLabel(o) })) },
            { yes: t("labels.yes"), no: t("labels.no") },
          ),
      }),
    [portal, rl, fieldLabel, optLabel, t],
  );

  // The fields this visitor added on an earlier visit, as long as the portal
  // still lets them filter on them. Read once per portal payload.
  useEffect(() => {
    if (!slug || !portal) return;
    const remembered = knownFilterFields(loadPortalPrefs(slug).filterFields, filterCatalog);
    if (remembered.length > 0) setFilters((prev) => ({ ...prev, filterFields: remembered }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, portal]);

  // A change to the filters. A value goes back to page one; an added or
  // removed row is remembered in the visitor's browser (never a value).
  const updateFilters = (patch: Partial<VisitorFilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    if (patch.filterFields && slug) savePortalPrefs(slug, { filterFields: patch.filterFields });
    if (Object.keys(patch).some((k) => k !== "filterFields")) setPage(1);
  };

  // Typed conditions (contains, ranges) are sent once typing settles; a pick
  // is sent at once.
  const [debouncedConditions, conditionsPending] = useDebouncedValue(filters.attrConditions, 300);
  const { subtypeFilters, attrFilters, relationFilters, tagFilterIds, stakeholderNames } = filters;

  // Keyed on every filter, so it runs as the newest request: a reply for the
  // previous query can neither overwrite this one's cards nor put its error
  // over them, and only the winner clears the spinner.
  const cardsRequest = useLatestRequest();
  const loadCards = useCallback(
    () =>
      cardsRequest.run(async ({ signal, isCurrent }) => {
        // Stryker disable next-line ConditionalExpression: the route always carries a slug; this narrows the type
        if (!slug) return;
        setFsLoading(true);
        setCardsError("");
        try {
          const params = cardQueryParams({
            search,
            filters: {
              subtypeFilters,
              attrFilters,
              attrConditions: debouncedConditions,
              relationFilters,
              tagFilterIds,
              stakeholderNames,
            },
            page,
            pageSize,
            sortBy,
            sortDir,
          });
          const data = await publicGet<PortalCardListResponse>(
            `/web-portals/public/${slug}/cards?${params}`,
            // Stryker disable next-line ObjectLiteral: the signal only cancels the request on the wire; the stale-reply guard, which is what the tests pin, is isCurrent()
            { signal },
          );
          if (!isCurrent()) return;
          setCards(data.items);
          setTotal(data.total);
        } catch (e) {
          // A superseded query is aborted by the hook; that is not a failure.
          // Stryker disable next-line OptionalChaining,StringLiteral: defensive; an abort only reaches here from a superseded query, which isCurrent() already stops
          if (!isCurrent() || (e as { name?: unknown } | null)?.name === "AbortError") return;
          setCardsError(failureMessage(e, "errors.generic"));
        } finally {
          if (isCurrent()) setFsLoading(false);
        }
      }),
    [
      cardsRequest,
      slug,
      search,
      subtypeFilters,
      attrFilters,
      debouncedConditions,
      relationFilters,
      tagFilterIds,
      stakeholderNames,
      page,
      pageSize,
      sortBy,
      sortDir,
    ],
  );

  useEffect(() => {
    // A board portal renders its own data; issuing the card query would be a
    // wasted round-trip on every load.
    if (portal && (portal.view || "cards") === "cards") loadCards();
  }, [portal, loadCards]);

  const handleSearchChange = (value: string) => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setSearch(value);
      setPage(1);
    }, 300);
  };

  const totalPages = Math.ceil(total / pageSize);

  // The fields on a tile (per toggle, else the first three) and in the detail
  // panel (per toggle, else all).
  const { card: cardVisibleFields, detail: detailVisibleFields } = portalFields(portal);
  const cardToggles = portalToggles(portal);

  const show = (key: string, mode: "card" | "detail", fallback = true) =>
    isVisible(cardToggles, key, mode, fallback);

  const hasActiveFilters = anyFilterSet(filters);
  // Still loading while a typed condition waits to be sent: the grid must not
  // look settled over the previous query's cards.
  const cardsLoading = fsLoading || conditionsPending;

  if (loading || signingIn) {
    return (
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          minHeight: "100vh",
          bgcolor: "background.default",
          gap: 2,
        }}
      >
        <CircularProgress />
        {signingIn && (
          <Typography variant="body2" color="text.secondary">
            {t("portal.signingIn")}
          </Typography>
        )}
      </Box>
    );
  }

  if (locked && gate) {
    const providerName = gate.sso?.provider_name || "SSO";
    const canSignIn = Boolean(gate.sso?.authorization_endpoint && gate.sso?.client_id);
    return (
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          minHeight: "100vh",
          bgcolor: "background.default",
          gap: 2,
          px: 3,
          textAlign: "center",
        }}
      >
        <Box
          sx={{
            width: 64,
            height: 64,
            borderRadius: 2,
            bgcolor: TOOLBAR.bg,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="lock" size={32} color={TOOLBAR.fg} />
        </Box>
        <Typography variant="h5" fontWeight={700}>
          {gate.name}
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 420 }}>
          {t("portal.signInHint")}
        </Typography>
        {canSignIn ? (
          <Button
            variant="contained"
            size="large"
            onClick={handlePortalSsoLogin}
            startIcon={<Icon name="login" size={20} color="inherit" />}
            sx={{ mt: 1, textTransform: "none" }}
          >
            {t("portal.signInButton", { provider: providerName })}
          </Button>
        ) : (
          <Typography variant="body2" color="text.disabled" sx={{ maxWidth: 420 }}>
            {t("portal.ssoUnavailable")}
          </Typography>
        )}
      </Box>
    );
  }

  if (error || !portal) {
    return (
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          minHeight: "100vh",
          bgcolor: "background.default",
          gap: 2,
        }}
      >
        <Icon name="error_outline" size={64} color={theme.palette.action.disabled} />
        <Typography variant="h5" color="text.secondary">
          {error || t("portal.notFound")}
        </Typography>
        <Typography variant="body2" color="text.disabled">
          {t("portal.notFoundHint")}
        </Typography>
      </Box>
    );
  }

  // A role's label: the one the portal published, else a built-in name, else its key.
  const roleLabel = (roleKey: string) =>
    stakeholderRoleLabel(roleKey, portal.stakeholder_roles, typeLabel, (k) =>
      Object.prototype.hasOwnProperty.call(ROLE_LABEL_KEYS, k) ? t(ROLE_LABEL_KEYS[k]) : k,
    );

  const typeColor = portal.type_info?.color || brand.primary;
  // A board portal keeps the shared header and gate chrome but replaces the card
  // grid, filter bar and detail dialog with the board itself.
  const view = (portal.view || "cards") as PortalView;
  const isPortfolio = view === "ppm_portfolio";
  const isNavigator = view === "process_navigator";
  // Both boards are dense and carry no description or item count under the
  // title, so the card portal's hero proportions leave a mostly-empty band above
  // them. The gutter and max width stay portfolio-specific: they exist to align
  // the banner with the Gantt grid's first column, and the house is a fluid
  // responsive grid with no fixed first column and its own padding.
  const isBoard = view !== "cards";

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      {/* Header */}
      <Box
        sx={{
          bgcolor: TOOLBAR.bg,
          color: TOOLBAR.fg,
          // The portfolio board is a dense grid with no description or item
          // count under the title, so the card portal's hero proportions leave
          // a mostly-empty band above it. Its gutter matches the board's, which
          // is what puts the portal name over the grid's first column.
          py: isBoard ? { xs: 2, md: 2.5 } : { xs: 3, md: 4 },
          px: isPortfolio ? BOARD_GUTTER : { xs: 2, md: 4 },
        }}
      >
        <Box sx={{ maxWidth: isPortfolio ? BOARD_MAX_WIDTH : 1200, mx: "auto" }}>
          <Box
            sx={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 2,
            }}
          >
            {/* Left: icon + title */}
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Box
                sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 0.5 }}
              >
                <Box
                  sx={{
                    width: isBoard ? 32 : 40,
                    height: isBoard ? 32 : 40,
                    borderRadius: 1.5,
                    bgcolor: alpha(TOOLBAR.fg, 0.12),
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Icon
                    name={portal.type_info?.icon || "language"}
                    size={isBoard ? 20 : 24}
                    color={TOOLBAR.fg}
                  />
                </Box>
                <Typography
                  variant={isBoard ? "h5" : "h4"}
                  fontWeight={700}
                  sx={{ letterSpacing: -0.5 }}
                >
                  {portal.name}
                </Typography>
              </Box>
              {portal.description && (
                <Typography
                  variant="body1"
                  sx={{ opacity: 0.8, maxWidth: 700, mt: 0.5, lineHeight: 1.6 }}
                >
                  <LinkifiedText text={portal.description} />
                </Typography>
              )}
              {!isBoard && (
                <Typography variant="body2" sx={{ mt: 1.5, opacity: 0.5, fontSize: "0.8rem" }}>
                  {t("portal.itemCount", { count: total, label: portal.type_info ? typeLabel(portal.type_info) : t("portal.items") })}
                </Typography>
              )}
            </Box>

            {/* Right: app logo */}
            {(portal.card_config as Record<string, unknown>)?.show_logo !== false && (
              <img
                src="/api/v1/settings/logo"
                alt=""
                style={{
                  height: isBoard ? 32 : 45,
                  objectFit: "contain",
                  opacity: 0.85,
                  flexShrink: 0,
                  marginTop: 4,
                }}
              />
            )}
          </Box>
        </Box>
      </Box>

      {isPortfolio ? (
        <PortalPpmPortfolio slug={slug!} portal={portal} />
      ) : isNavigator ? (
        <Suspense fallback={null}>
          <PortalProcessNavigator slug={slug!} portal={portal} />
        </Suspense>
      ) : (
        <>
        {/* Search & Filters Bar */}
        <Box
          sx={{
            position: "sticky",
            top: 0,
            zIndex: 10,
            bgcolor: "background.paper",
            borderBottom: 1,
            borderColor: "divider",
            boxShadow: SURFACE_SHADOW.sticky,
            px: { xs: 2, md: 4 },
            py: 1.5,
          }}
        >
          <Box
            sx={{
              maxWidth: 1200,
              mx: "auto",
              display: "flex",
              alignItems: "center",
              gap: 1.5,
              flexWrap: "wrap",
            }}
          >
            <TextField
              size="small"
              placeholder={t("portal.searchPlaceholder", { label: portal.type_info ? typeLabel(portal.type_info) : t("portal.items") })}
              defaultValue={search}
              onChange={(e) => handleSearchChange(e.target.value)}
              sx={{ flex: 1, minWidth: 200 }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <Icon name="search" size={20} color={theme.palette.text.disabled} />
                  </InputAdornment>
                ),
              }}
            />

            <IconButton
              size="small"
              onClick={() => setFiltersOpen(!filtersOpen)}
              sx={{
                bgcolor: filtersOpen ? `${typeColor}15` : "transparent",
                color: filtersOpen ? typeColor : "text.secondary",
              }}
            >
              <Icon name="tune" size={22} />
            </IconButton>

            <TextField
              select
              size="small"
              value={`${sortBy}-${sortDir}`}
              onChange={(e) => {
                const [sb, sd] = e.target.value.split("-");
                setSortBy(sb);
                setSortDir(sd);
                setPage(1);
              }}
              sx={{ width: 180 }}
            >
              <MenuItem value="name-asc">{t("portal.sortNameAsc")}</MenuItem>
              <MenuItem value="name-desc">{t("portal.sortNameDesc")}</MenuItem>
              <MenuItem value="updated_at-desc">{t("portal.sortRecentlyUpdated")}</MenuItem>
              <MenuItem value="data_quality-desc">{t("portal.sortHighestQuality")}</MenuItem>
              <MenuItem value="data_quality-asc">{t("portal.sortLowestQuality")}</MenuItem>
            </TextField>
          </Box>

          <Collapse in={filtersOpen}>
            <Box
              sx={{
                maxWidth: 1200,
                mx: "auto",
                display: "flex",
                gap: 1.5,
                flexWrap: "wrap",
                alignItems: "center",
                mt: 1.5,
                pb: 0.5,
              }}
            >
              <FieldFilters
                catalog={filterCatalog}
                value={filters}
                onChange={(patch: Partial<FieldFilterState>) => updateFilters(patch)}
                fixed={
                  <>
                    {filterRelTypes.map((rt) => {
                      const opts = relationOptions[rt.other_type_key] || [];
                      if (opts.length === 0) return null;
                      // The filter state is keyed by relation type, so two relation
                      // types reaching one card type add their verb to tell apart.
                      const relFilterLabel = relationFilterLabel(rt, filterRelTypes, relLabel);
                      return (
                        <FilterSelect
                          key={rt.key}
                          label={relFilterLabel}
                          options={opts.map((o) => ({ key: o.id, label: o.name }))}
                          value={relationFilters[rt.key] || []}
                          onChange={(v) =>
                            updateFilters({ relationFilters: { ...relationFilters, [rt.key]: v } })
                          }
                        />
                      );
                    })}

                    {filterRoles.map(({ role, names }) => (
                      <FilterSelect
                        key={`stakeholder:${role.key}`}
                        label={roleLabel(role.key)}
                        options={names.map((n) => ({ key: n, label: n }))}
                        value={[...roleList(stakeholderNames, role.key)]}
                        onChange={(v) =>
                          updateFilters({ stakeholderNames: { ...stakeholderNames, [role.key]: v } })
                        }
                      />
                    ))}

                    {showsFilter(visitorLists, "tags") &&
                      (portal.tag_groups || []).some((g) => (g.tags || []).length > 0) && (
                      <TagPicker
                        groups={(portal.tag_groups || []) as unknown as TagGroup[]}
                        value={tagFilterIds}
                        onChange={(ids) => updateFilters({ tagFilterIds: ids })}
                        size="small"
                        label={t("portal.tags")}
                        placeholder=""
                        sx={{ width: 200 }}
                      />
                    )}
                  </>
                }
              >
                {showsFilter(visitorLists, "subtype") &&
                  (portal.type_info?.subtypes ?? []).length > 0 && (
                    <FilterSelect
                      label={t("portal.filterSubtype")}
                      options={(portal.type_info?.subtypes ?? []).map((st) => ({
                        key: st.key,
                        label: stLabel(st),
                      }))}
                      value={subtypeFilters}
                      onChange={(v) => updateFilters({ subtypeFilters: v })}
                    />
                  )}
              </FieldFilters>

              {hasActiveFilters && (
                <Chip
                  label={t("portal.clearFilters")}
                  size="small"
                  onDelete={() => {
                    setFilters(clearVisitorFilters);
                    setPage(1);
                  }}
                />
              )}
            </Box>
          </Collapse>
        </Box>

        {cardsLoading && <LinearProgress sx={{ height: 2 }} />}

        {/* Cards Grid */}
        <Box sx={{ maxWidth: 1200, mx: "auto", px: { xs: 2, md: 4 }, py: 3 }}>
          {cardsError && (
            // Stryker disable next-line ObjectLiteral: spacing is presentation
            <Alert severity="error" sx={{ mb: 2 }}>
              {wordFailure(cardsError, t)}
            </Alert>
          )}
          {cards.length === 0 && !cardsLoading && !cardsError && (
            <Box sx={{ textAlign: "center", py: 8 }}>
              <Icon name="search_off" size={48} color={theme.palette.action.disabled} />
              <Typography variant="h6" color="text.secondary" sx={{ mt: 1 }}>
                {t("portal.noResults")}
              </Typography>
              <Typography variant="body2" color="text.disabled">
                {t("portal.noResultsHint")}
              </Typography>
            </Box>
          )}

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "1fr",
                sm: "repeat(2, 1fr)",
                md: "repeat(3, 1fr)",
              },
              gap: 2.5,
            }}
          >
            {cards.map((card) => (
              <Card
                key={card.id}
                sx={{
                  borderRadius: 2.5,
                  border: 1,
                  borderColor: "divider",
                  bgcolor: "background.paper",
                  transition: "box-shadow 0.2s, transform 0.15s",
                  "&:hover": {
                    boxShadow: SURFACE_SHADOW.hover,
                    transform: "translateY(-2px)",
                  },
                }}
                variant="outlined"
              >
                <CardActionArea onClick={() => setSelectedFs(card)}>
                  {/* Colored top stripe */}
                  <Box sx={{ height: 4, bgcolor: typeColor }} />
                  <CardContent sx={{ p: 2.5, pt: 2 }}>
                    {/* Header */}
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 1.5,
                        mb: 1.5,
                      }}
                    >
                      {card.logo_updated_at ? (
                        <CardLogoAvatar
                          cardId={card.id}
                          logoUpdatedAt={card.logo_updated_at}
                          typeIcon={portal.type_info?.icon || "description"}
                          typeColor={typeColor}
                          size={42}
                          radius={1.5}
                        />
                      ) : (
                        <Box
                          sx={{
                            width: 42,
                            height: 42,
                            borderRadius: 1.5,
                            bgcolor: `${typeColor}12`,
                            border: `1px solid ${typeColor}30`,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          <Icon
                            name={portal.type_info?.icon || "description"}
                            size={22}
                            color={typeColor}
                          />
                        </Box>
                      )}
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography
                          variant="subtitle1"
                          fontWeight={700}
                          sx={{
                            lineHeight: 1.3,
                            color: "text.primary",
                            fontSize: "0.95rem",
                            display: "-webkit-box",
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: "vertical",
                            overflow: "hidden",
                          }}
                        >
                          {card.name}
                        </Typography>
                        {card.subtype && (
                          <Typography
                            variant="caption"
                            sx={{ color: "text.secondary", fontSize: "0.75rem" }}
                          >
                            {(() => {
                              const stDef = portal.type_info?.subtypes?.find(
                                (st) => st.key === card.subtype
                              );
                              return stDef ? stLabel(stDef) : card.subtype;
                            })()}
                          </Typography>
                        )}
                      </Box>
                    </Box>

                    {/* Description preview */}
                    {show("description", "card") && card.description && (
                      <Typography
                        variant="body2"
                        sx={{
                          mb: 1.5,
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                          fontSize: "0.82rem",
                          lineHeight: 1.6,
                          color: "text.secondary",
                        }}
                      >
                        {new DOMParser().parseFromString(card.description, "text/html").body.textContent ?? ""}
                      </Typography>
                    )}

                    {/* Key fields */}
                    {cardVisibleFields.length > 0 && (
                      <Box
                        sx={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 2,
                          mb: 1.5,
                        }}
                      >
                        {cardVisibleFields.map((field) => {
                          const val = card.attributes?.[field.key];
                          if (val === null || val === undefined || val === "")
                            return null;
                          return (
                            <Box key={field.key} sx={{ minWidth: 0 }}>
                              <Typography
                                variant="caption"
                                sx={{
                                  display: "block",
                                  fontSize: "0.68rem",
                                  textTransform: "uppercase",
                                  letterSpacing: 0.5,
                                  color: "text.secondary",
                                  fontWeight: 600,
                                  mb: 0.4,
                                }}
                              >
                                {fieldLabel(field)}
                              </Typography>
                              <FieldValue value={val} field={field} />
                            </Box>
                          );
                        })}
                      </Box>
                    )}

                    {/* Lifecycle */}
                    {show("lifecycle", "card") && (
                      <LifecycleBar lifecycle={card.lifecycle} t={t} />
                    )}

                    {/* Approval Status */}
                    {show("approval_status", "card", false) && card.approval_status && card.approval_status !== "DRAFT" && (
                      <Chip
                        label={t(`status.${card.approval_status.toLowerCase()}`, {
                          defaultValue: card.approval_status,
                        })}
                        size="small"
                        sx={{
                          mt: 1,
                          height: 24,
                          fontSize: "0.73rem",
                          fontWeight: 600,
                          px: 0.5,
                          bgcolor: approvalChip(card.approval_status).fill,
                          color: approvalChip(card.approval_status).text,
                        }}
                      />
                    )}

                    {/* Tags */}
                    {show("tags", "card") && card.tags.length > 0 && (
                      <Box sx={{ mt: 1.5, pt: 1.5, borderTop: "1px dashed", borderColor: "divider" }}>
                        <Typography
                          variant="caption"
                          sx={{
                            display: "block",
                            mb: 0.5,
                            textTransform: "uppercase",
                            fontSize: "0.65rem",
                            letterSpacing: 0.8,
                            color: "text.secondary",
                            fontWeight: 600,
                          }}
                        >
                          {t("portal.tags")}
                        </Typography>
                        <Box sx={{ display: "flex", gap: 0.75, flexWrap: "wrap" }}>
                        {card.tags.slice(0, 4).map((tag) => (
                          <Chip
                            key={tag.id}
                            label={tag.name}
                            size="small"
                            sx={{
                              height: 24,
                              fontSize: "0.73rem",
                              px: 0.5,
                              bgcolor: tag.color
                                ? `${tag.color}18`
                                : "action.selected",
                              color: tag.color || "text.secondary",
                              fontWeight: 500,
                            }}
                          />
                        ))}
                        {card.tags.length > 4 && (
                          <Chip
                            label={`+${card.tags.length - 4}`}
                            size="small"
                            sx={{ height: 24, fontSize: "0.73rem" }}
                          />
                        )}
                        </Box>
                      </Box>
                    )}

                    {/* Card-level relations */}
                    {cardRelTypes.length > 0 && card.relations.length > 0 && (() => {
                      // One chip per related CARD, not per relation, so the
                      // "+N" counts cards; the verbs are in the detail panel.
                      const visible = tileRelations(card, cardRelTypes);
                      if (visible.length === 0) return null;
                      return (
                        <Box sx={{ display: "flex", gap: 0.75, flexWrap: "wrap", mt: 1.5 }}>
                          {visible.slice(0, 4).map((rel) => (
                            <Chip
                              key={rel.related_id}
                              label={rel.related_name}
                              size="small"
                              variant="outlined"
                              sx={{ height: 24, fontSize: "0.73rem", px: 0.5, fontWeight: 500 }}
                            />
                          ))}
                          {visible.length > 4 && (
                            <Chip
                              label={`+${visible.length - 4}`}
                              size="small"
                              sx={{ height: 24, fontSize: "0.73rem" }}
                            />
                          )}
                        </Box>
                      );
                    })()}

                    {/* Bottom row: stakeholders + data_quality */}
                    {(show("subscribers", "card") || show("data_quality", "card")) && (
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 1,
                        mt: 2,
                        pt: 1.5,
                        borderTop: 1,
                        borderColor: "divider",
                      }}
                    >
                      {/* Stakeholders */}
                      {show("subscribers", "card") && card.stakeholders && card.stakeholders.length > 0 && (
                        <Tooltip
                          title={card.stakeholders
                            .map(
                              (s) =>
                                `${s.display_name} (${roleLabel(s.role)})`
                            )
                            .join(", ")}
                        >
                          <AvatarGroup
                            max={3}
                            sx={{
                              "& .MuiAvatar-root": {
                                width: 24,
                                height: 24,
                                fontSize: "0.6rem",
                                fontWeight: 600,
                                border: 2,
                                borderColor: "background.paper",
                              },
                            }}
                          >
                            {card.stakeholders.map((s, i) => (
                              <Avatar
                                key={i}
                                sx={{
                                  bgcolor:
                                    s.role === "responsible"
                                      ? typeColor
                                      : STATUS_COLORS.neutral,
                                }}
                              >
                                {initials(s.display_name)}
                              </Avatar>
                            ))}
                          </AvatarGroup>
                        </Tooltip>
                      )}

                      <Box sx={{ flex: 1 }} />

                      {/* Data quality — the card's completeness score, never
                          project progress: a bare "71%" here read as the
                          latter to an Initiative's readers (#1111). */}
                      {show("data_quality", "card") && (
                        <PercentBar
                          value={card.data_quality}
                          color={bandColor(card.data_quality)}
                          width={60}
                          height={4}
                          trackColor="action.hover"
                          label={t("portal.dataQuality", {
                            percent: Math.round(card.data_quality),
                          })}
                          labelSx={{ fontSize: "0.73rem", color: "text.secondary", fontWeight: 600 }}
                        />
                      )}
                    </Box>
                    )}
                  </CardContent>
                </CardActionArea>
              </Card>
            ))}
          </Box>

          {/* Pagination */}
          {totalPages > 1 && (
            <Box sx={{ display: "flex", justifyContent: "center", mt: 4 }}>
              <Pagination
                count={totalPages}
                page={page}
                onChange={(_, p) => setPage(p)}
                color="primary"
                size={isMobile ? "small" : "medium"}
              />
            </Box>
          )}
        </Box>

        {/* Detail Dialog */}
        <Dialog
          open={!!selectedFs}
          onClose={() => setSelectedFs(null)}
          maxWidth="md"
          fullWidth
          fullScreen={isMobile}
        >
          {selectedFs && (
            <>
              <DialogTitle
                sx={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 2,
                  pb: 1,
                  bgcolor: "action.hover",
                  borderBottom: 1,
                  borderColor: "divider",
                }}
              >
                {selectedFs.logo_updated_at ? (
                  <Box sx={{ mt: 0.5 }}>
                    <CardLogoAvatar
                      cardId={selectedFs.id}
                      logoUpdatedAt={selectedFs.logo_updated_at}
                      typeIcon={portal.type_info?.icon || "description"}
                      typeColor={typeColor}
                      size={48}
                    />
                  </Box>
                ) : (
                  <Box
                    sx={{
                      width: 48,
                      height: 48,
                      borderRadius: 2,
                      bgcolor: `${typeColor}12`,
                      border: `1px solid ${typeColor}30`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                      mt: 0.5,
                    }}
                  >
                    <Icon
                      name={portal.type_info?.icon || "description"}
                      size={28}
                      color={typeColor}
                    />
                  </Box>
                )}
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    variant="h5"
                    fontWeight={700}
                    sx={{ color: "text.primary" }}
                  >
                    {selectedFs.name}
                  </Typography>
                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: 1.25,
                      mt: 1,
                      flexWrap: "wrap",
                    }}
                  >
                    <Chip
                      label={portal.type_info ? typeLabel(portal.type_info) : selectedFs.type}
                      size="small"
                      sx={{
                        height: 28,
                        fontSize: "0.8rem",
                        px: 0.75,
                        bgcolor: `${typeColor}15`,
                        color: typeColor,
                        fontWeight: 600,
                      }}
                    />
                    {selectedFs.subtype && (
                      <Chip
                        label={
                          (() => {
                            const stDef = portal.type_info?.subtypes?.find(
                              (st) => st.key === selectedFs.subtype
                            );
                            return stDef ? stLabel(stDef) : selectedFs.subtype;
                          })()
                        }
                        size="small"
                        variant="outlined"
                        sx={{ height: 28, fontSize: "0.8rem", px: 0.75 }}
                      />
                    )}
                    {show("data_quality", "detail") && (
                    <Chip
                      label={t("portal.dataQuality", { percent: Math.round(selectedFs.data_quality) })}
                      size="small"
                      sx={{
                        height: 28,
                        fontSize: "0.8rem",
                        px: 0.75,
                        // Tinted rather than the solid band colour, but bucketed
                        // by the same bands so it can't disagree with the bar
                        // above it.
                        bgcolor: STATUS_CHIP_COLORS[QUALITY_CHIP[bandOf(selectedFs.data_quality)]].fill,
                        color: STATUS_CHIP_COLORS[QUALITY_CHIP[bandOf(selectedFs.data_quality)]].text,
                        fontWeight: 600,
                      }}
                    />
                    )}
                    {show("approval_status", "detail") && selectedFs.approval_status && selectedFs.approval_status !== "DRAFT" && (
                    <Chip
                      label={t(`status.${selectedFs.approval_status.toLowerCase()}`, {
                        defaultValue: selectedFs.approval_status,
                      })}
                      size="small"
                      sx={{
                        height: 28,
                        fontSize: "0.8rem",
                        px: 0.75,
                        fontWeight: 600,
                        bgcolor: approvalChip(selectedFs.approval_status).fill,
                        color: approvalChip(selectedFs.approval_status).text,
                      }}
                    />
                    )}
                  </Box>
                </Box>
                <IconButton onClick={() => setSelectedFs(null)} sx={{ mt: -0.5 }}>
                  <Icon name="close" size={24} />
                </IconButton>
              </DialogTitle>
              <DialogContent sx={{ pt: 3 }}>
                {/* Description — plus the fields the metamodel files under the
                    reserved `__description` section, which card detail folds in
                    here too. Rendering that section by its raw name printed a
                    `__DESCRIPTION` heading to visitors. */}
                {(() => {
                  const descriptionFields = fieldsWithValues(
                    (portal.type_info?.fields_schema ?? [])
                      .filter((s) => s.section === "__description")
                      .flatMap((s) => s.fields),
                    detailVisibleFields,
                    selectedFs,
                  );
                  const showText = show("description", "detail") && !!selectedFs.description;
                  if (!showText && descriptionFields.length === 0) return null;
                  return (
                    <Box sx={{ mb: 3 }}>
                      <Typography
                        variant="subtitle2"
                        fontWeight={700}
                        sx={{
                          mb: 0.75,
                          textTransform: "uppercase",
                          fontSize: "0.75rem",
                          letterSpacing: 1,
                          color: "text.secondary",
                        }}
                      >
                        {t("portal.description")}
                      </Typography>
                      {showText && (
                        <Typography
                          variant="body2"
                          sx={{
                            lineHeight: 1.7,
                            whiteSpace: "pre-wrap",
                            color: "text.primary",
                          }}
                          dangerouslySetInnerHTML={{
                            __html: sanitizeRichHtml(selectedFs.description),
                          }}
                        />
                      )}
                      {descriptionFields.length > 0 && (
                        <Box
                          sx={{
                            display: "grid",
                            gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                            gap: 2,
                            mt: showText ? 2 : 0,
                          }}
                        >
                          {descriptionFields.map((field) => (
                            <Box key={field.key}>
                              <Typography
                                variant="caption"
                                sx={{ display: "block", fontSize: "0.73rem", color: "text.secondary", mb: 0.25 }}
                              >
                                {fieldLabel(field)}
                              </Typography>
                              <FieldValue value={selectedFs.attributes?.[field.key]} field={field} />
                            </Box>
                          ))}
                        </Box>
                      )}
                    </Box>
                  );
                })()}

                {/* Attributes */}
                {portal.type_info?.fields_schema?.map((section) => {
                  if (section.section === "__description") return null;
                  const sectionFields = fieldsWithValues(
                    section.fields,
                    detailVisibleFields,
                    selectedFs,
                  );
                  if (sectionFields.length === 0) return null;
                  return (
                    <Box key={section.section} sx={{ mb: 3 }}>
                      <Typography
                        variant="subtitle2"
                        fontWeight={700}
                        sx={{
                          mb: 1.25,
                          textTransform: "uppercase",
                          fontSize: "0.75rem",
                          letterSpacing: 1,
                          color: "text.secondary",
                        }}
                      >
                        {rl(section.section, section.translations)}
                      </Typography>
                      <Box
                        sx={{
                          display: "grid",
                          gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                          gap: 2,
                        }}
                      >
                        {sectionFields.map((field) => (
                          <Box key={field.key}>
                            <Typography
                              variant="caption"
                              sx={{ display: "block", fontSize: "0.73rem", color: "text.secondary", mb: 0.25 }}
                            >
                              {fieldLabel(field)}
                            </Typography>
                            <FieldValue
                              value={selectedFs.attributes?.[field.key]}
                              field={field}
                            />
                          </Box>
                        ))}
                      </Box>
                    </Box>
                  );
                })}

                {/* Stakeholders */}
                {show("subscribers", "detail") && selectedFs.stakeholders &&
                  selectedFs.stakeholders.length > 0 && (
                    <Box sx={{ mb: 3 }}>
                      <Typography
                        variant="subtitle2"
                        fontWeight={700}
                        sx={{
                          mb: 1.25,
                          textTransform: "uppercase",
                          fontSize: "0.75rem",
                          letterSpacing: 1,
                          color: "text.secondary",
                        }}
                      >
                        {t("portal.stakeholders")}
                      </Typography>
                      <Box
                        sx={{ display: "flex", gap: 1.5, flexWrap: "wrap" }}
                      >
                        {selectedFs.stakeholders.map((sub, i) => (
                          <Box
                            key={i}
                            sx={{
                              display: "flex",
                              alignItems: "center",
                              gap: 1,
                              bgcolor: "action.selected",
                              borderRadius: 2,
                              px: 1.5,
                              py: 0.75,
                            }}
                          >
                            <Avatar
                              sx={{
                                width: 32,
                                height: 32,
                                fontSize: "0.73rem",
                                fontWeight: 700,
                                bgcolor:
                                  sub.role === "responsible"
                                    ? typeColor
                                    : STATUS_COLORS.neutral,
                              }}
                            >
                              {initials(sub.display_name)}
                            </Avatar>
                            <Box>
                              <Typography
                                variant="body2"
                                fontWeight={600}
                                sx={{ fontSize: "0.85rem", color: "text.primary" }}
                              >
                                {sub.display_name}
                              </Typography>
                              <Typography
                                variant="caption"
                                sx={{ display: "block", fontSize: "0.73rem", color: "text.secondary", mb: 0.25 }}
                              >
                                {roleLabel(sub.role)}
                              </Typography>
                            </Box>
                          </Box>
                        ))}
                      </Box>
                    </Box>
                  )}

                {/* Tags */}
                {show("tags", "detail") && selectedFs.tags.length > 0 && (
                  <Box sx={{ mb: 3 }}>
                    <Typography
                      variant="subtitle2"
                      fontWeight={700}
                      sx={{
                        mb: 1,
                        textTransform: "uppercase",
                        fontSize: "0.75rem",
                        letterSpacing: 1,
                        color: "text.secondary",
                      }}
                    >
                      {t("portal.tags")}
                    </Typography>
                    <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                      {selectedFs.tags.map((tag) => (
                        <Chip
                          key={tag.id}
                          label={
                            tag.group_name
                              ? `${tag.group_name}: ${tag.name}`
                              : tag.name
                          }
                          size="small"
                          sx={{
                            height: 28,
                            fontSize: "0.8rem",
                            px: 0.75,
                            bgcolor: tag.color ? `${tag.color}18` : "action.selected",
                            color: tag.color || "text.secondary",
                            fontWeight: 500,
                          }}
                        />
                      ))}
                    </Box>
                  </Box>
                )}

                {/* Relations — only show detail-visible relation types */}
                {detailRelTypes.length > 0 && selectedFs.relations.length > 0 && (() => {
                  // Grouped by relation type + direction, never by the verb two
                  // types (or one translation) can share.
                  const grouped = detailRelationGroups(
                    selectedFs,
                    detailRelTypes,
                    portal.relation_types,
                    relLabel,
                  );
                  if (grouped.length === 0) return null;

                  return (
                    <Box sx={{ mb: 3 }}>
                      <Typography
                        variant="subtitle2"
                        fontWeight={700}
                        sx={{
                          mb: 1.25,
                          textTransform: "uppercase",
                          fontSize: "0.75rem",
                          letterSpacing: 1,
                          color: "text.secondary",
                        }}
                      >
                        {t("portal.relatedItems")}
                      </Typography>
                      {grouped.map(({ key: groupKey, label, relations: rels }) => (
                        <Box key={groupKey} sx={{ mb: 2 }}>
                          <Typography
                            variant="caption"
                            fontWeight={600}
                            sx={{
                              mb: 0.75,
                              display: "block",
                              fontSize: "0.78rem",
                              color: "text.secondary",
                            }}
                          >
                            {label}
                          </Typography>
                          <Box
                            sx={{
                              display: "flex",
                              flexWrap: "wrap",
                              gap: 1,
                            }}
                          >
                            {rels.map((rel, i) => (
                              <Chip
                                key={`${rel.related_id}-${i}`}
                                label={rel.related_name}
                                size="small"
                                variant="outlined"
                                sx={{ height: 28, fontSize: "0.8rem", px: 0.75, fontWeight: 500 }}
                              />
                            ))}
                          </Box>
                        </Box>
                      ))}
                    </Box>
                  );
                })()}

                {/* Last updated */}
                {selectedFs.updated_at && (
                  <>
                    <Divider sx={{ my: 2 }} />
                    <Typography
                      variant="caption"
                      sx={{ color: "text.disabled", fontSize: "0.75rem" }}
                    >
                      {t("portal.lastUpdated", { date: formatDate(selectedFs.updated_at) })}
                    </Typography>
                  </>
                )}
              </DialogContent>
            </>
          )}
        </Dialog>
        </>
      )}
    </Box>
  );
}
