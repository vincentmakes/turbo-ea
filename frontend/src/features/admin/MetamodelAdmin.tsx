import { useState, useEffect, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Tabs from "@mui/material/Tabs";
import Tab from "@mui/material/Tab";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import TextField from "@mui/material/TextField";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Alert from "@mui/material/Alert";
import MaterialSymbol from "@/components/MaterialSymbol";
import ColorPicker from "@/components/ColorPicker";
import IconPicker from "@/components/IconPicker";
import KeyInput, { isValidKey } from "@/components/KeyInput";
import CalculationsAdmin from "@/features/admin/CalculationsAdmin";
import PrinciplesAdmin from "@/features/admin/PrinciplesAdmin";
import RegulationsAdmin from "@/features/admin/RegulationsAdmin";
import ResourceTypesAdmin from "@/features/admin/ResourceTypesAdmin";
import TagsAdmin from "@/features/admin/TagsAdmin";
import { useMetamodel } from "@/hooks/useMetamodel";
import { api } from "@/api/client";
import type { CardType as FSType, RelationType as RType } from "@/types";
import { TypeDetailDrawer, MetamodelGraph } from "./metamodel";
import RelationsTabContent from "./metamodel/RelationsTabContent";
import LifecyclePhaseHelpPanel from "./metamodel/LifecyclePhaseHelpPanel";
import CategoryCombobox from "./metamodel/CategoryCombobox";
import ArchimateElementPicker from "./metamodel/ArchimateElementPicker";
import ManageCategoriesDialog from "./metamodel/ManageCategoriesDialog";
import PalettePresetDialog, { type PalettePreset } from "./metamodel/PalettePresetDialog";
import { categoryErrorMessage } from "./metamodel/categoryErrors";
import { useCardTypeCategories } from "@/hooks/useCardTypeCategories";
import { categoryDisplayName, defaultNewTypeCategory } from "@/lib/cardTypeOrder";
import { successorRelationKeys } from "@/lib/successorRelation";
import { useTheme } from "@mui/material/styles";
import { brand, RAG_COLORS } from "@/theme/tokens";

/* ================================================================== */
/*  Main Component                                                     */
/* ================================================================== */

type NewTypeDraft = {
  key: string;
  label: string;
  icon: string;
  color: string;
  /** The ArchiMate element cards of the type are drawn as, or `null` for none. */
  archimate_element: string | null;
  /** A category registry key, or `null` for uncategorized. */
  category: string | null;
  has_hierarchy: boolean;
  has_successors: boolean;
  description: string;
};

function emptyNewType(category: string | null): NewTypeDraft {
  return {
    key: "",
    label: "",
    icon: "category",
    color: brand.primary,
    archimate_element: null,
    category,
    has_hierarchy: false,
    has_successors: false,
    description: "",
  };
}

export default function MetamodelAdmin() {
  const theme = useTheme();
  const { t, i18n } = useTranslation(["admin", "common"]);
  const { invalidateCache } = useMetamodel();
  const { categories } = useCardTypeCategories();
  // A new type starts in "Application & Data" — the default before the
  // registry existed — or, when an instance has none, the first layer.
  const defaultCategory = defaultNewTypeCategory(categories);

  const [tab, setTab] = useState(0);
  const [types, setTypes] = useState<FSType[]>([]);
  const [relationTypes, setRelationTypes] = useState<RType[]>([]);
  const [loading, setLoading] = useState(true);
  const [showHidden, setShowHidden] = useState(false);

  /* --- Drawer state --- */
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedTypeKey, setSelectedTypeKey] = useState<string | null>(null);

  /* --- Create type dialog --- */
  const [createTypeOpen, setCreateTypeOpen] = useState(false);
  const [createTypeError, setCreateTypeError] = useState<string | null>(null);
  const [manageCategoriesOpen, setManageCategoriesOpen] = useState(false);
  /* --- Colour presets ("Apply ArchiMate colours" / "Restore default colours") --- */
  const [palettePreset, setPalettePreset] = useState<PalettePreset | null>(null);
  /* The bar's more-actions menu, where the two colour presets live. */
  const [moreMenu, setMoreMenu] = useState<HTMLElement | null>(null);
  const [newType, setNewType] = useState<NewTypeDraft>(() => emptyNewType(null));

  /* ---- Data fetching ---- */
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [t, r] = await Promise.all([
        api.get<FSType[]>("/metamodel/types?include_hidden=true"),
        api.get<RType[]>("/metamodel/relation-types?include_hidden=true"),
      ]);
      setTypes(t);
      setRelationTypes(r);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const refresh = useCallback(() => {
    invalidateCache();
    fetchData();
  }, [invalidateCache, fetchData]);

  /* ---- Derived ---- */
  const displayTypes = showHidden
    ? types
    : types.filter((ct) => !ct.is_hidden);

  /* ---- Handlers ---- */
  const openCreateType = () => {
    setNewType(emptyNewType(defaultCategory));
    setCreateTypeError(null);
    setCreateTypeOpen(true);
  };

  const handleCreateType = async () => {
    try {
      await api.post("/metamodel/types", {
        ...newType,
        fields_schema: [],
        built_in: false,
      });
    } catch (err) {
      setCreateTypeError(categoryErrorMessage(err, t));
      return;
    }
    refresh();
    setCreateTypeOpen(false);
    setNewType(emptyNewType(defaultCategory));
  };

  // Still needed by the card-types tab's per-type relation count: each type's
  // ONE lineage relation is managed by its "Supports Lineage" toggle, not
  // counted as an ordinary relation.
  const successorRelKeys = useMemo(() => successorRelationKeys(relationTypes), [relationTypes]);

  const handleNodeClick = (typeKey: string) => {
    setSelectedTypeKey(typeKey);
    setDrawerOpen(true);
  };

  /* ================================================================ */
  /*  Render                                                           */
  /* ================================================================ */

  return (
    <Box>
      <Typography variant="h5" fontWeight={600} sx={{ mb: 2 }}>
        {t("metamodel.title")}
      </Typography>

      <Tabs
        value={tab}
        onChange={(_, v) => setTab(v)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{ mb: 3 }}
      >
        <Tab label={t("metamodel.tabs.cardTypes")} />
        <Tab label={t("metamodel.tabs.relationTypes")} />
        <Tab label={t("metamodel.tabs.calculations")} />
        <Tab label={t("metamodel.tabs.tags")} />
        {/* The tab order is the display order: nothing deep-links by index. */}
        <Tab label={t("metamodel.tabs.lifecycle")} />
        <Tab label={t("metamodel.tabs.graph")} />
        <Tab label={t("metamodel.tabs.principles")} />
        <Tab label={t("metamodel.tabs.regulations")} />
        <Tab label={t("metamodel.tabs.resources")} />
      </Tabs>

      {/* ============================================================ */}
      {/*  TAB 0 -- Card Types                                   */}
      {/* ============================================================ */}
      {tab === 0 && (
        <Box>
          <Box
            sx={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              mb: 2,
            }}
          >
            <FormControlLabel
              control={
                <Switch
                  checked={showHidden}
                  onChange={(e) => setShowHidden(e.target.checked)}
                />
              }
              label={t("metamodel.showHiddenTypes")}
            />
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
              <Button
                variant="outlined"
                startIcon={<MaterialSymbol icon="layers" size={18} />}
                onClick={() => setManageCategoriesOpen(true)}
              >
                {t("metamodel.categories.manage")}
              </Button>
              <Button
                variant="contained"
                startIcon={<MaterialSymbol icon="add" size={18} />}
                onClick={openCreateType}
              >
                {t("metamodel.newType")}
              </Button>
              <Tooltip title={t("metamodel.moreActions")}>
                <IconButton
                  aria-label={t("metamodel.moreActions")}
                  aria-haspopup="menu"
                  aria-expanded={moreMenu ? "true" : undefined}
                  onClick={(e) => setMoreMenu(e.currentTarget)}
                >
                  <MaterialSymbol icon="more_vert" size={20} />
                </IconButton>
              </Tooltip>
              {/* Every direct child is a MenuItem: a wrapper breaks the menu's keyboard focus. */}
              <Menu anchorEl={moreMenu} open={!!moreMenu} onClose={() => setMoreMenu(null)}>
                <MenuItem
                  onClick={() => {
                    setMoreMenu(null);
                    setPalettePreset("archimate");
                  }}
                >
                  <ListItemIcon>
                    <MaterialSymbol icon="palette" size={18} />
                  </ListItemIcon>
                  <ListItemText>{t("metamodel.archimate.applyColours")}</ListItemText>
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    setMoreMenu(null);
                    setPalettePreset("default");
                  }}
                >
                  <ListItemIcon>
                    <MaterialSymbol icon="restart_alt" size={18} />
                  </ListItemIcon>
                  <ListItemText>{t("metamodel.archimate.restoreColours")}</ListItemText>
                </MenuItem>
              </Menu>
            </Box>
          </Box>

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "repeat(2, 1fr)",
              gap: 2,
            }}
          >
            {displayTypes.map((ct) => {
              const fieldCount = ct.fields_schema.reduce(
                (sum, s) => sum + s.fields.length,
                0,
              );
              const subtypeCount = (ct.subtypes || []).length;
              const relCount = relationTypes.filter(
                (r) =>
                  !successorRelKeys.has(r.key) &&
                  (r.source_type_key === ct.key ||
                  r.target_type_key === ct.key),
              ).length;

              return (
                <Card
                  key={ct.key}
                  sx={{
                    cursor: "pointer",
                    transition: "box-shadow 0.2s, transform 0.15s",
                    "&:hover": { boxShadow: 6, transform: "translateY(-2px)" },
                    opacity: ct.is_hidden ? 0.55 : 1,
                  }}
                  onClick={() => {
                    setSelectedTypeKey(ct.key);
                    setDrawerOpen(true);
                  }}
                >
                  <CardContent>
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 1.5,
                        mb: 1,
                      }}
                    >
                      <Box
                        sx={{
                          width: 40,
                          height: 40,
                          borderRadius: "50%",
                          bgcolor: ct.color,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <MaterialSymbol
                          icon={ct.icon}
                          size={22}
                          color={theme.palette.common.white}
                        />
                      </Box>
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography fontWeight={600} noWrap>
                          {ct.label}
                        </Typography>
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          noWrap
                        >
                          {categoryDisplayName(ct.category, categories, i18n.language) ??
                            t("metamodel.uncategorized")}
                        </Typography>
                      </Box>
                      <Tooltip title={ct.is_hidden ? t("common:actions.restore") : t("metamodel.hidden")}>
                        <IconButton
                          size="small"
                          onClick={(e) => {
                            e.stopPropagation();
                            api
                              .patch(`/metamodel/types/${ct.key}`, { is_hidden: !ct.is_hidden })
                              .then(refresh);
                          }}
                        >
                          <MaterialSymbol
                            icon={ct.is_hidden ? "visibility_off" : "visibility"}
                            size={18}
                            color={ct.is_hidden ? RAG_COLORS.amber : theme.palette.action.disabled}
                          />
                        </IconButton>
                      </Tooltip>
                    </Box>

                    <Box
                      sx={{
                        display: "flex",
                        gap: 0.5,
                        flexWrap: "wrap",
                        mb: 1,
                      }}
                    >
                      {ct.has_hierarchy && (
                        <Chip
                          size="small"
                          label={t("metamodel.hierarchy")}
                          variant="outlined"
                          sx={{ height: 22, fontSize: 11 }}
                        />
                      )}
                      {ct.has_successors && (
                        <Chip
                          size="small"
                          label={t("metamodel.successors")}
                          variant="outlined"
                          sx={{ height: 22, fontSize: 11 }}
                        />
                      )}
                      {ct.built_in && (
                        <Chip
                          size="small"
                          label={t("metamodel.builtIn")}
                          color="info"
                          sx={{ height: 22, fontSize: 11 }}
                        />
                      )}
                      {ct.is_hidden && (
                        <Chip
                          size="small"
                          label={t("metamodel.hidden")}
                          sx={{ height: 22, fontSize: 11 }}
                        />
                      )}
                    </Box>

                    <Box sx={{ display: "flex", gap: 2 }}>
                      <Typography variant="caption" color="text.secondary">
                        {t("metamodel.fields", { count: fieldCount })}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {t("metamodel.subtypes", { count: subtypeCount })}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {t("metamodel.relations", { count: relCount })}
                      </Typography>
                    </Box>
                  </CardContent>
                </Card>
              );
            })}
          </Box>

          {displayTypes.length === 0 && !loading && (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ mt: 2, textAlign: "center" }}
            >
              {t("metamodel.noCardTypes")}
            </Typography>
          )}
        </Box>
      )}

      {/* ============================================================ */}
      {/*  TAB 1 -- Relation Types                                     */}
      {/* ============================================================ */}
      {tab === 1 && (
        <Box>
          <RelationsTabContent
            types={types}
            relationTypes={relationTypes}
            onRefresh={refresh}
            loading={loading}
          />
        </Box>
      )}

      {/* ============================================================ */}
      {/*  TAB 2 -- Calculations                                       */}
      {/* ============================================================ */}
      {tab === 2 && <CalculationsAdmin />}

      {/* ============================================================ */}
      {/*  TAB 3 -- Tags                                               */}
      {/* ============================================================ */}
      {tab === 3 && <TagsAdmin />}

      {/* ============================================================ */}
      {/*  TAB 4 -- Lifecycle phase help                               */}
      {/* ============================================================ */}
      {tab === 4 && <LifecyclePhaseHelpPanel />}

      {/* ============================================================ */}
      {/*  TAB 5 -- Metamodel Graph                                    */}
      {/* ============================================================ */}
      {tab === 5 && (
        <MetamodelGraph
          types={types}
          relationTypes={relationTypes}
          onNodeClick={handleNodeClick}
        />
      )}

      {/* ============================================================ */}
      {/*  TAB 6 -- EA Principles                                      */}
      {/* ============================================================ */}
      {tab === 6 && <PrinciplesAdmin />}

      {/* ============================================================ */}
      {/*  TAB 7 -- Compliance Regulations                             */}
      {/* ============================================================ */}
      {tab === 7 && <RegulationsAdmin />}

      {/* ============================================================ */}
      {/*  TAB 8 -- Resource Types (link types & file categories)      */}
      {/* ============================================================ */}
      {tab === 8 && <ResourceTypesAdmin />}

      {/* ============================================================ */}
      {/*  Type Detail Dialog                                          */}
      {/* ============================================================ */}
      <TypeDetailDrawer
        open={drawerOpen}
        typeKey={selectedTypeKey}
        types={types}
        relationTypes={relationTypes}
        onClose={() => setDrawerOpen(false)}
        onRefresh={refresh}
        onDeleted={() => {
          setDrawerOpen(false);
          setSelectedTypeKey(null);
          refresh();
        }}
      />

      <ManageCategoriesDialog
        open={manageCategoriesOpen}
        onClose={() => setManageCategoriesOpen(false)}
        types={types}
      />

      {/* Hidden types are included: a preset recolours the whole metamodel. */}
      <PalettePresetDialog
        preset={palettePreset}
        types={types}
        onClose={() => setPalettePreset(null)}
        onApplied={refresh}
      />

      {/* ============================================================ */}
      {/*  Create Type Dialog                                          */}
      {/* ============================================================ */}
      <Dialog
        open={createTypeOpen}
        onClose={() => setCreateTypeOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>{t("metamodel.createCardType")}</DialogTitle>
        <DialogContent>
          <KeyInput
            fullWidth
            label={t("metamodel.keyLabel")}
            value={newType.key}
            onChange={(v) => setNewType({ ...newType, key: v })}
            sx={{ mt: 1, mb: 2 }}
            size="small"
            required={!!newType.label.trim()}
          />
          <TextField
            fullWidth
            label={t("common:labels.name")}
            value={newType.label}
            onChange={(e) => setNewType({ ...newType, label: e.target.value })}
            sx={{ mb: 2 }}
            error={!newType.label.trim()}
          />
          <TextField
            fullWidth
            label={t("common:labels.description")}
            value={newType.description}
            onChange={(e) =>
              setNewType({ ...newType, description: e.target.value })
            }
            sx={{ mb: 2 }}
          />
          <Box sx={{ mb: 2 }}>
            <Typography variant="caption" color="text.secondary" sx={{ mb: 0.5, display: "block" }}>
              {t("metamodel.iconLabel")}
            </Typography>
            <IconPicker
              value={newType.icon}
              onChange={(v) => setNewType({ ...newType, icon: v })}
              color={newType.color}
            />
          </Box>
          <Box sx={{ mb: 2 }}>
            <ColorPicker
              value={newType.color}
              onChange={(c) => setNewType({ ...newType, color: c })}
              label={t("tags.color")}
            />
          </Box>
          <Box sx={{ mb: 2 }}>
            <ArchimateElementPicker
              value={newType.archimate_element}
              onChange={(v) => setNewType({ ...newType, archimate_element: v })}
              label={t("metamodel.archimate.element")}
              helperText={t("metamodel.archimate.newTypeHelp")}
            />
          </Box>
          <Box sx={{ mb: 2 }}>
            <CategoryCombobox
              label={t("metamodel.category")}
              value={newType.category}
              onChange={(key) => setNewType({ ...newType, category: key })}
              helperText={t("metamodel.categories.helper")}
            />
          </Box>
          {createTypeError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {createTypeError}
            </Alert>
          )}
          <FormControlLabel
            control={
              <Switch
                checked={newType.has_hierarchy}
                onChange={(e) =>
                  setNewType({ ...newType, has_hierarchy: e.target.checked })
                }
              />
            }
            label={t("metamodel.supportsHierarchy")}
          />
          <FormControlLabel
            control={
              <Switch
                checked={newType.has_successors}
                onChange={(e) =>
                  setNewType({ ...newType, has_successors: e.target.checked })
                }
              />
            }
            label={t("metamodel.supportsSuccessors")}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateTypeOpen(false)}>{t("common:actions.cancel")}</Button>
          <Button
            variant="contained"
            onClick={handleCreateType}
            disabled={!newType.key || !newType.label || !isValidKey(newType.key)}
          >
            {t("common:actions.create")}
          </Button>
        </DialogActions>
      </Dialog>

    </Box>
  );
}
