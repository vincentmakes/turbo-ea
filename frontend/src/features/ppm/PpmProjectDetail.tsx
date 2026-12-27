import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Link as RouterLink, useParams, useNavigate, useSearchParams } from "react-router";
import Box from "@mui/material/Box";
import Tabs from "@mui/material/Tabs";
import Tab from "@mui/material/Tab";
import Typography from "@mui/material/Typography";
import Alert from "@mui/material/Alert";
import Chip from "@mui/material/Chip";
import Button from "@mui/material/Button";
import Tooltip from "@mui/material/Tooltip";
import useMediaQuery from "@mui/material/useMediaQuery";
import { useTheme } from "@mui/material/styles";
import IconButton from "@mui/material/IconButton";
import CircularProgress from "@mui/material/CircularProgress";
import { useTranslation } from "react-i18next";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api, ApiError } from "@/api/client";
import { useCardSubtypeLabel } from "@/hooks/useCardSubtypeLabel";
import { usePageSection, usePageSubject } from "@/hooks/usePageTitle";
import { useLatestRequest } from "@/hooks/useLatestRequest";
import PpmOverviewTab from "./PpmOverviewTab";
import PpmReportsTab from "./PpmReportsTab";
import PpmCostTab from "./PpmCostTab";
import PpmRiskTab from "./PpmRiskTab";
import PpmTaskBoard from "./PpmTaskBoard";
import PpmGanttTab from "./PpmGanttTab";
import { orWithheld } from "./withheldCosts";
import CardDetailContent from "@/features/cards/CardDetailContent";
import { PPM_ACTUAL_FIELD, PPM_BUDGET_FIELD } from "@/lib/ppmCostFields";
import type {
  Card,
  CardEffectivePermissions,
  PpmStatusReport,
  PpmCostLine,
  PpmBudgetLine,
  PpmRisk,
  PpmRollupOut,
} from "@/types";

const TAB_KEYS = ["overview", "reports", "cost", "risks", "tasks", "gantt", "details"];
// The `ppm`-namespace key each tab renders its label from, in TAB_KEYS order.
const PPM_TAB_LABEL_KEYS = [
  "overview",
  "statusReports",
  "budgetAndCosts",
  "riskManagement",
  "tasks",
  "gantt",
  "cardDetails",
];
const OVERVIEW_TAB = TAB_KEYS.indexOf("overview");
const COST_TAB = TAB_KEYS.indexOf("cost");

// Until the initiative's own permissions have arrived.
const DEFAULT_PERMS: CardEffectivePermissions["effective"] = {
  can_view: true,
  can_edit: true,
  can_archive: true,
  can_delete: true,
  can_approval_status: true,
  can_manage_stakeholders: true,
  can_manage_relations: true,
  can_manage_documents: true,
  can_manage_comments: true,
  can_create_comments: true,
  can_bpm_edit: true,
  can_bpm_manage_drafts: true,
  can_bpm_approve: true,
  can_manage_adr_links: true,
  can_manage_diagram_links: true,
  can_view_costs: true,
};

export default function PpmProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation(["ppm", "common"]);
  const theme = useTheme();
  const compact = useMediaQuery(theme.breakpoints.down("sm"));

  const subtypeLabel = useCardSubtypeLabel();
  const initialTab = TAB_KEYS.indexOf(searchParams.get("tab") || "overview");
  const [tab, setTab] = useState(initialTab >= 0 ? initialTab : 0);

  const handleTabChange = useCallback(
    (_: unknown, v: number) => {
      setTab(v);
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set("tab", TAB_KEYS[v]);
        return next;
      }, { replace: true });
    },
    [setSearchParams],
  );
  const [card, setCard] = useState<Card | null>(null);
  // «Apollo Migration · Budget & Costs | Turbo EA» — an initiative page is the
  // one place both slots are live at once.
  usePageSubject(card?.name);
  const [reports, setReports] = useState<PpmStatusReport[]>([]);
  // `null`: this reader may not see the initiative's costs.
  // Stryker disable next-line ArrayDeclaration: equivalent: the spinner or the error view shows until the first load has replaced the list, and only null is told apart before that
  const [costLines, setCostLines] = useState<PpmCostLine[] | null>([]);
  // Stryker disable next-line ArrayDeclaration: equivalent: as for the cost lines above, nothing renders this list before the first load replaces it
  const [budgetLines, setBudgetLines] = useState<PpmBudgetLine[] | null>([]);
  const costsWithheld = costLines === null || budgetLines === null;
  // A link to the tab that is not there lands on the overview.
  const shownTab = costsWithheld && tab === COST_TAB ? OVERVIEW_TAB : tab;
  usePageSection(t(PPM_TAB_LABEL_KEYS[shownTab]));
  const [risks, setRisks] = useState<PpmRisk[]>([]);
  // What the initiatives beneath this one add up to: shown on a side this
  // initiative has no lines of its own for. `null` when it could not be read.
  const [rollup, setRollup] = useState<PpmRollupOut | null>(null);
  const [perms, setPerms] = useState<CardEffectivePermissions["effective"]>(DEFAULT_PERMS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Another initiative: nothing of the previous one stays on screen while the
  // next one loads. Reset during render, so not even one frame shows it.
  const [shownId, setShownId] = useState(id);
  if (shownId !== id) {
    setShownId(id);
    // Stryker disable all: cleared while the spinner shows; nothing renders them before the next load replaces them
    setCard(null);
    setReports([]);
    setCostLines([]);
    setBudgetLines([]);
    setRisks([]);
    setRollup(null);
    setPerms(DEFAULT_PERMS);
    setError("");
    // Stryker restore all
    setLoading(true);
  }

  // Only the newest load may write the page: a reply for an initiative the
  // user has left must never overwrite the one they are on. Called again by
  // the tabs after a change, so the imperative primitive rather than an effect.
  const dataRequest = useLatestRequest();

  // A tab hands `loadData` to its own async work (a delete, a save), which can
  // answer after the user has switched initiative: the refresh must load the
  // initiative on screen then, never the one the tab was rendered for.
  const idRef = useRef(id);
  useEffect(() => {
    idRef.current = id;
  }, [id]);

  const loadData = useCallback(async () => {
    const id = idRef.current;
    if (!id) return;
    await dataRequest.run(async ({ signal, isCurrent }) => {
      setError("");
      try {
        // Stryker disable ObjectLiteral: the signal only cancels the request on the wire; the stale-reply guard, which is what the tests pin, is isCurrent()
        const [c, r, cl, bl, ri, ru] = await Promise.all([
          api.get<Card>(`/cards/${id}`, { signal }),
          api.get<PpmStatusReport[]>(`/ppm/initiatives/${id}/reports`, { signal }),
          orWithheld(api.get<PpmCostLine[]>(`/ppm/initiatives/${id}/costs`, { signal })),
          orWithheld(api.get<PpmBudgetLine[]>(`/ppm/initiatives/${id}/budgets`, { signal })),
          api.get<PpmRisk[]>(`/ppm/initiatives/${id}/risks`, { signal }),
          // A secondary figure: a failure (a subtree too large to walk) leaves
          // the page on the initiative's own figures, never an error.
          api
            .get<PpmRollupOut>(`/ppm/initiatives/${id}/rollup`, { signal })
            .catch(() => null),
        ]);
        if (!isCurrent()) return;
        setCard(c);
        setReports(r);
        setCostLines(cl);
        setBudgetLines(bl);
        setRisks(ri);
        setRollup(ru);
        // Fetch effective permissions (non-blocking)
        api
          .get<CardEffectivePermissions>(`/cards/${id}/my-permissions`, { signal })
          .then((res) => {
            // Stryker restore ObjectLiteral
            if (isCurrent()) setPerms(res.effective);
          })
          .catch(() => {});
      } catch (e) {
        // Superseded (or aborted because it was): the newer load owns the page.
        if (!isCurrent()) return;
        if (e instanceof ApiError && e.status === 403) {
          setError(t("common:errors.forbidden"));
        } else if (e instanceof ApiError && e.status === 404) {
          setError(t("common:errors.notFound"));
        } else {
          setError(e instanceof Error ? e.message : String(e));
        }
      } finally {
        if (isCurrent()) setLoading(false);
      }
    });
  }, [t, dataRequest]);

  useEffect(() => {
    loadData();
  }, [id, loadData]);

  // When PPM has budget/cost lines, mark card cost fields as auto-computed
  const ppmAutoFieldKeys = useMemo(() => {
    const keys: string[] = [];
    if (budgetLines?.length) keys.push(PPM_BUDGET_FIELD);
    if (costLines?.length) keys.push(PPM_ACTUAL_FIELD);
    return keys;
  }, [budgetLines?.length, costLines?.length]);

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" mt={8}>
        <CircularProgress />
      </Box>
    );
  }

  if (error || !card) {
    return (
      <Box
        // Stryker disable next-line ObjectLiteral,StringLiteral: spacing is presentation
        sx={{ p: { xs: 1.5, sm: 3 }, maxWidth: 1400, mx: "auto" }}
      >
        <Box display="flex" alignItems="center" gap={1} mb={2}>
          <IconButton
            // Stryker disable next-line ObjectLiteral: equivalent: MUI's IconButton root already sets flex: 0 0 auto, so the button never shrinks either way
            sx={{ flexShrink: 0 }}
            onClick={() => navigate("/ppm")}
          >
            <MaterialSymbol icon="arrow_back" size={20} />
          </IconButton>
        </Box>
        <Alert severity="error">{error || t("common:errors.notFound")}</Alert>
      </Box>
    );
  }

  const latestReport = reports[0] || null;

  return (
    <Box
      // Stryker disable next-line ObjectLiteral,StringLiteral: spacing is presentation
      sx={{ p: { xs: 1.5, sm: 3 }, maxWidth: 1400, mx: "auto" }}
    >
      {/* Header */}
      <Box display="flex" alignItems="center" gap={1} mb={2}>
        <IconButton
          // Stryker disable next-line ObjectLiteral: equivalent: MUI's IconButton root already sets flex: 0 0 auto, so the button never shrinks either way
          sx={{ flexShrink: 0 }}
          onClick={() => navigate("/ppm")}
        >
          <MaterialSymbol icon="arrow_back" size={20} />
        </IconButton>
        <Box
          // Stryker disable next-line ObjectLiteral: layout is presentation
          sx={{ flex: 1, minWidth: 0 }}
        >
          <Typography
            variant="h5"
            fontWeight={700}
            noWrap
            // Stryker disable next-line ObjectLiteral: a responsive size; jsdom evaluates no media query, so no test can read it
            sx={{ fontSize: { xs: "1.25rem", sm: "1.5rem" } }}
          >
            {card.name}
          </Typography>
        </Box>
        {card.subtype && (
          <Chip
            label={subtypeLabel(card.type, card.subtype)}
            size="small"
            variant="outlined"
            // Stryker disable next-line ObjectLiteral: spacing is presentation
            sx={{ marginInlineStart: 1, flexShrink: 0 }}
          />
        )}
        {compact ? (
          <Tooltip title={t("pdfDocumentTitle")}>
            <IconButton
              component={RouterLink}
              to={`/ppm/${card.id}/report`}
              aria-label={t("pdfDocumentTitle")}
              // Stryker disable next-line ObjectLiteral: equivalent: MUI's IconButton root already sets flex: 0 0 auto, so the button never shrinks either way
              sx={{ flexShrink: 0 }}
            >
              <MaterialSymbol icon="analytics" size={20} />
            </IconButton>
          </Tooltip>
        ) : (
          <Tooltip title={t("pdfDocumentTitle")}>
            <Button
              size="small"
              component={RouterLink}
              to={`/ppm/${card.id}/report`}
              startIcon={<MaterialSymbol icon="analytics" size={18} />}
              sx={{ textTransform: "none", flexShrink: 0 }}
            >
              {t("reportButton")}
            </Button>
          </Tooltip>
        )}
      </Box>

      {/* Tabs */}
      <Tabs
        value={shownTab}
        onChange={handleTabChange}
        variant="scrollable"
        scrollButtons="auto"
        allowScrollButtonsMobile
        // Stryker disable next-line ObjectLiteral: spacing is presentation
        sx={{ mb: 3 }}
      >
        {PPM_TAB_LABEL_KEYS.map((key, value) =>
          costsWithheld && value === COST_TAB ? null : (
            <Tab key={key} value={value} label={t(key)} />
          ),
        )}
      </Tabs>

      {/* Tab Content */}
      {shownTab === 0 && (
        <PpmOverviewTab
          card={card}
          latestReport={latestReport}
          costLines={costLines}
          budgetLines={budgetLines}
          rollup={rollup}
        />
      )}
      {shownTab === 1 && (
        <PpmReportsTab
          initiativeId={id!}
          reports={reports}
          onRefresh={loadData}
        />
      )}
      {shownTab === 2 && (
        <PpmCostTab
          key={id}
          initiativeId={id!}
          costLines={costLines!}
          rollup={rollup}
          onRefresh={loadData}
        />
      )}
      {shownTab === 3 && (
        <PpmRiskTab
          initiativeId={id!}
          risks={risks}
          onRefresh={loadData}
          // Stryker disable next-line OptionalChaining: equivalent: card is non-null here, the page returned the error view above when it is null
          initiativeName={card?.name}
        />
      )}
      {shownTab === 4 && <PpmTaskBoard initiativeId={id!} />}
      {shownTab === 5 && <PpmGanttTab initiativeId={id!} card={card ?? undefined} />}
      {shownTab === 6 && (
        <CardDetailContent
          key={card.id}
          card={card}
          perms={perms}
          onCardUpdate={(updated) => setCard(updated)}
          showBpmTabs={false}
          showPpmTab={false}
          autoFieldKeys={ppmAutoFieldKeys}
        />
      )}
    </Box>
  );
}
