import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import LinkifiedText from "@/components/LinkifiedText";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import Alert from "@mui/material/Alert";
import CircularProgress from "@mui/material/CircularProgress";
import LinearProgress from "@mui/material/LinearProgress";
import Tabs from "@mui/material/Tabs";
import Tab from "@mui/material/Tab";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import MaterialSymbol from "@/components/MaterialSymbol";
import DeleteSurveyDialog from "@/features/admin/DeleteSurveyDialog";
import { api } from "@/api/client";
import { errorText } from "@/lib/errorText";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useExtensionSurveyTemplates } from "@/lib/extensionHost";
import type { Survey } from "@/types";
import { brand } from "@/theme/tokens";

const STATUS_COLORS: Record<string, "default" | "warning" | "success" | "info"> = {
  draft: "default",
  active: "info",
  closed: "success",
};

export default function SurveysAdmin() {
  const { t } = useTranslation(["admin", "common"]);
  const { formatDate } = useDateFormat();
  const navigate = useNavigate();
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState(0); // 0=all, 1=draft, 2=active, 3=closed
  const surveyTemplates = useExtensionSurveyTemplates();
  const [templateMenu, setTemplateMenu] = useState<HTMLElement | null>(null);
  const [creatingTemplate, setCreatingTemplate] = useState(false);
  // The per-survey actions menu, and the survey a delete is being confirmed for.
  const [rowMenu, setRowMenu] = useState<{ anchor: HTMLElement; survey: Survey } | null>(null);
  const [deleting, setDeleting] = useState<Survey | null>(null);

  // Mint a fresh draft survey from an extension template, then open it in the
  // builder for the admin to review and send. POST /surveys always creates a
  // draft; the extension's build() runs at click time (guarded — it's ext code).
  const createFromTemplate = async (tpl: (typeof surveyTemplates)[number]) => {
    setTemplateMenu(null);
    setCreatingTemplate(true);
    setError("");
    try {
      const payload = tpl.contribution.build();
      const created = await api.post<Survey>("/surveys", payload);
      navigate(`/admin/surveys/${created.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common:errors.generic"));
    } finally {
      setCreatingTemplate(false);
    }
  };

  const fetchSurveys = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<Survey[]>("/surveys");
      setSurveys(data);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  },
  // Stryker disable next-line ArrayDeclaration: a constant dependency never changes, so the callback is as stable as with []
  []);

  useEffect(() => {
    fetchSurveys();
  },
  // Stryker disable next-line ArrayDeclaration: fetchSurveys never changes identity, so [] runs the effect just as often
  [fetchSurveys]);

  const filtered = tab === 0
    ? surveys
    : surveys.filter((s) =>
        tab === 1 ? s.status === "draft" : tab === 2 ? s.status === "active" : s.status === "closed",
      );

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box>
      <Box sx={{ display: "flex", alignItems: "center", mb: 3 }}>
        <MaterialSymbol icon="assignment" size={28} color={brand.primary} />
        <Typography variant="h5" sx={{ ml: 1, fontWeight: 700, flex: 1 }}>
          {t("surveysAdmin.title")}
        </Typography>
        {surveyTemplates.length > 0 && (
          <>
            <Button
              variant="outlined"
              size="small"
              startIcon={<MaterialSymbol icon="bolt" size={18} />}
              endIcon={<MaterialSymbol icon="expand_more" size={18} />}
              sx={{ textTransform: "none", mr: 1 }}
              disabled={creatingTemplate}
              onClick={(e) => setTemplateMenu(e.currentTarget)}
            >
              {t("surveysAdmin.newFromTemplate")}
            </Button>
            <Menu
              anchorEl={templateMenu}
              open={!!templateMenu}
              onClose={() => setTemplateMenu(null)}
            >
              {surveyTemplates.map((tpl) => (
                <MenuItem
                  key={`${tpl.extKey}:${tpl.contribution.id}`}
                  onClick={() => createFromTemplate(tpl)}
                >
                  {tpl.contribution.icon && (
                    <ListItemIcon>
                      <MaterialSymbol icon={tpl.contribution.icon} size={18} />
                    </ListItemIcon>
                  )}
                  <ListItemText>{tpl.contribution.label}</ListItemText>
                </MenuItem>
              ))}
            </Menu>
          </>
        )}
        <Button
          variant="contained"
          size="small"
          startIcon={<MaterialSymbol icon="add" size={18} />}
          sx={{ textTransform: "none" }}
          onClick={() => navigate("/admin/surveys/new")}
        >
          {t("surveysAdmin.newSurvey")}
        </Button>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError("")}>
          {error}
        </Alert>
      )}

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab label={t("surveysAdmin.tabs.all", { count: surveys.length })} />
        <Tab label={t("surveysAdmin.tabs.draft", { count: surveys.filter((s) => s.status === "draft").length })} />
        <Tab label={t("surveysAdmin.tabs.active", { count: surveys.filter((s) => s.status === "active").length })} />
        <Tab label={t("surveysAdmin.tabs.closed", { count: surveys.filter((s) => s.status === "closed").length })} />
      </Tabs>

      {filtered.length === 0 && (
        <Alert severity="info">
          {tab === 0 ? t("surveysAdmin.emptyAll") : t("surveysAdmin.emptyCategory")}
        </Alert>
      )}

      {filtered.map((s) => {
        const total = s.total_responses ?? 0;
        const completed = s.completed_responses ?? 0;
        const pct = total > 0 ? Math.round((completed / total) * 100) : 0;

        return (
          <Card key={s.id} sx={{ mb: 1.5, position: "relative" }}>
            {/* Outside the action area: a button inside a button is invalid,
                and a click here must not open the survey. */}
            <Tooltip title={t("surveysAdmin.actions")}>
              <IconButton
                size="small"
                aria-label={t("surveysAdmin.actions")}
                onClick={(e) => setRowMenu({ anchor: e.currentTarget, survey: s })}
                sx={{ position: "absolute", top: 12, right: 8, zIndex: 1 }}
              >
                <MaterialSymbol icon="more_vert" size={20} />
              </IconButton>
            </Tooltip>
            <CardActionArea
              onClick={() =>
                s.status === "draft"
                  ? navigate(`/admin/surveys/${s.id}`)
                  : navigate(`/admin/surveys/${s.id}/results`)
              }
              sx={{ p: 2, pr: 6 }}
            >
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
                <MaterialSymbol icon="assignment" size={22} color={brand.primary} />
                <Typography sx={{ fontWeight: 600, flex: 1 }}>{s.name}</Typography>
                <Chip
                  label={t(`surveysAdmin.status.${s.status}`, { defaultValue: s.status })}
                  size="small"
                  color={STATUS_COLORS[s.status] ?? "default"}
                />
                <Chip
                  label={s.target_type_key}
                  size="small"
                  variant="outlined"
                />
              </Box>

              {s.description && (
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  <LinkifiedText text={s.description} />
                </Typography>
              )}

              {s.status !== "draft" && (
                <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
                  <Box sx={{ flex: 1 }}>
                    <LinearProgress
                      variant="determinate"
                      value={pct}
                      sx={{ height: 6, borderRadius: 3 }}
                    />
                  </Box>
                  <Typography variant="caption" color="text.secondary" sx={{ minWidth: 80 }}>
                    {t("surveysAdmin.responses", { completed, total, pct })}
                  </Typography>
                </Box>
              )}

              <Box sx={{ display: "flex", gap: 2, mt: 1 }}>
                {s.creator_name && (
                  <Typography variant="caption" color="text.secondary">
                    {t("surveysAdmin.byCreator", { name: s.creator_name })}
                  </Typography>
                )}
                {s.sent_at && (
                  <Typography variant="caption" color="text.secondary">
                    {t("surveysAdmin.sentDate", { date: formatDate(s.sent_at) })}
                  </Typography>
                )}
                {s.closed_at && (
                  <Typography variant="caption" color="text.secondary">
                    {t("surveysAdmin.closedDate", { date: formatDate(s.closed_at) })}
                  </Typography>
                )}
              </Box>
            </CardActionArea>
          </Card>
        );
      })}

      <Menu
        anchorEl={rowMenu?.anchor ?? null}
        open={!!rowMenu}
        onClose={() => setRowMenu(null)}
      >
        <MenuItem
          onClick={() => {
            setDeleting(rowMenu?.survey ?? null);
            setRowMenu(null);
          }}
          sx={{ color: "error.main" }}
        >
          <ListItemIcon sx={{ color: "inherit" }}>
            <MaterialSymbol icon="delete" size={20} />
          </ListItemIcon>
          <ListItemText>{t("common:actions.delete")}</ListItemText>
        </MenuItem>
      </Menu>

      <DeleteSurveyDialog
        survey={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => {
          const goneId = deleting?.id;
          setDeleting(null);
          setSurveys((prev) => prev.filter((x) => x.id !== goneId));
        }}
      />
    </Box>
  );
}
