import { useState, useEffect, useCallback, useMemo } from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Accordion from "@mui/material/Accordion";
import AccordionSummary from "@mui/material/AccordionSummary";
import AccordionDetails from "@mui/material/AccordionDetails";
import TextField from "@mui/material/TextField";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import Alert from "@mui/material/Alert";
import LinearProgress from "@mui/material/LinearProgress";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import { useTranslation } from "react-i18next";
import MaterialSymbol from "@/components/MaterialSymbol";
import CardPicker, { type CardOption } from "@/components/CardPicker";
import ClickableCardName from "@/components/ClickableCardName";
import { useMetamodel } from "@/hooks/useMetamodel";
import { hasTypePermission } from "@/components/RequirePermission";
import { useAuthContext } from "@/hooks/AuthContext";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import { useSyncedExpanded } from "@/hooks/useSyncedExpanded";
import { api, isAbortError } from "@/api/client";
import { useLatestRequest } from "@/hooks/useLatestRequest";
import type { Card, Relation } from "@/types";
import { findSuccessorRelationType } from "@/lib/successorRelation";
import { STATUS_COLORS } from "@/theme/tokens";
import { useTrackOwnCardWrite } from "@/features/cards/ownCardWrite";
import { SECTION_SCROLL_MARGIN, sectionAnchor } from "@/features/cards/dataQualityJump";
import { relationListSignature, useReportLiveList } from "@/features/cards/liveListChange";

function SuccessorsSection({
  card,
  canEdit = true,
  initialExpanded = true,
  refreshKey = 0,
  expandOn,
}: {
  card: Card;
  canEdit?: boolean;
  initialExpanded?: boolean;
  /** Bumped by the card page when the card changed elsewhere (live updates):
   *  reloads the lineage. An open add dialog stays as it is. */
  refreshKey?: number;
  /** A new value expands the section (the live-update toast's Show). */
  expandOn?: number;
}) {
  const { t } = useTranslation(["cards", "common"]);
  const trackOwnWrite = useTrackOwnCardWrite();
  const { getType, relationTypes } = useMetamodel();
  const resolveTypeLabel = useTypeLabel();
  const typeConfig = getType(card.type);

  const successorRT = findSuccessorRelationType(relationTypes, card.type);

  const [expanded, setExpanded] = useSyncedExpanded(initialExpanded, expandOn);
  const [relations, setRelations] = useState<Relation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // A failed load: shown instead of the lists, whose empty hints would lie.
  const [loadError, setLoadError] = useState("");

  // Add dialog state
  const [addMode, setAddMode] = useState<"successor" | "predecessor" | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<CardOption | null>(null);

  // Inline create state
  const [createMode, setCreateMode] = useState(false);
  // A successor is a new card of this card's own type (discussion #1068).
  const { user } = useAuthContext();
  const canCreateOwnType = hasTypePermission(user, "inventory.create", card.type);
  const [createName, setCreateName] = useState("");
  const [createLoading, setCreateLoading] = useState(false);

  // Through the request hook, like the other sections' loads: a reload after a
  // write that lands late must not overwrite the list a newer one fetched.
  const listRequest = useLatestRequest();
  // What the lineage now shows, for the card page's live-update toast.
  const reportList = useReportLiveList();
  // `trigger`: the refresh key this load was started for — only the refresh
  // effect passes one.
  const loadRelations = useCallback((trigger?: unknown) => {
    // Nothing is rendered without the relation type, and it may yet arrive
    // with the metamodel: the lineage is still to be loaded then.
    if (!successorRT) return;
    void listRequest.run(async ({ signal, isCurrent }) => {
      try {
        const rels = await api.get<Relation[]>(
          `/relations?card_id=${card.id}&type=${successorRT.key}`,
          // Stryker disable next-line ObjectLiteral: the signal only cancels the request on the wire; the stale-reply guard, which is what the tests pin, is isCurrent()
          { signal },
        );
        if (!isCurrent()) return;
        setRelations(rels);
        setLoadError("");
        reportList(
          "successors",
          relationListSignature(rels),
          typeof trigger === "number" ? trigger : undefined,
        );
      } catch (err) {
        if (!isCurrent() || isAbortError(err)) return;
        setLoadError(err instanceof Error ? err.message : t("common:errors.generic"));
      } finally {
        if (isCurrent()) setLoading(false);
      }
    });
  }, [listRequest, card.id, successorRT, t, reportList]);

  // Also on `refreshKey`: a live update of the card reloads it.
  useEffect(() => {
    loadRelations(refreshKey);
  }, [loadRelations, refreshKey]);

  // Exclude self and already-related cards from the picker.
  const excludeIds = useMemo(() => {
    const ids = new Set(relations.flatMap((r) => [r.source_id, r.target_id]));
    ids.add(card.id);
    return [...ids];
  }, [relations, card.id]);

  // Successors: cards where THIS card is the source (this card succeeds nothing — those cards succeed this one)
  // Actually: if relation is "A succeeds B", then A is source, B is target.
  // So: successors of this card = relations where THIS card is the TARGET (source succeeds this card)
  // Predecessors of this card = relations where THIS card is the SOURCE (this card succeeds those)
  const successors = relations.filter((r) => r.target_id === card.id);
  const predecessors = relations.filter((r) => r.source_id === card.id);

  const handleAdd = async () => {
    if (!selected || !successorRT) return;
    try {
      setError("");
      if (addMode === "successor") {
        // "selected" succeeds this card → source=selected, target=this card
        await trackOwnWrite(() => api.post("/relations", {
          type: successorRT.key,
          source_id: selected.id,
          target_id: card.id,
        }));
      } else {
        // this card succeeds "selected" → source=this card, target=selected
        await trackOwnWrite(() => api.post("/relations", {
          type: successorRT.key,
          source_id: card.id,
          target_id: selected.id,
        }));
      }
      closeDialog();
      loadRelations();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("successors.errors.add"));
    }
  };

  const handleQuickCreate = async () => {
    if (!createName.trim() || !successorRT) return;
    setCreateLoading(true);
    setError("");
    try {
      const created = await api.post<{ id: string; name: string }>("/cards", {
        type: card.type,
        name: createName.trim(),
      });
      if (addMode === "successor") {
        await trackOwnWrite(() => api.post("/relations", {
          type: successorRT.key,
          source_id: created.id,
          target_id: card.id,
        }));
      } else {
        await trackOwnWrite(() => api.post("/relations", {
          type: successorRT.key,
          source_id: card.id,
          target_id: created.id,
        }));
      }
      closeDialog();
      loadRelations();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("successors.errors.create"));
    } finally {
      setCreateLoading(false);
    }
  };

  const handleRemove = async (relId: string) => {
    try {
      setError("");
      await trackOwnWrite(() => api.delete(`/relations/${relId}`));
      loadRelations();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("common:errors.generic"));
    }
  };

  const closeDialog = () => {
    setError("");
    setAddMode(null);
    setSelected(null);
    setSearch("");
    setCreateMode(false);
    setCreateName("");
  };

  if (!typeConfig?.has_successors || !successorRT) return null;

  const typeLabel = resolveTypeLabel(typeConfig) || card.type;
  const totalCount = successors.length + predecessors.length;

  return (
    <Accordion
      id={sectionAnchor("successors")}
      expanded={expanded}
      onChange={(_, v) => setExpanded(v)}
      disableGutters
      sx={{ scrollMarginTop: SECTION_SCROLL_MARGIN }}
    >
      <AccordionSummary
        expandIcon={<MaterialSymbol icon="expand_more" size={20} />}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, flex: 1 }}>
          <MaterialSymbol icon="arrow_forward" size={20} />
          <Typography fontWeight={600}>{t("successors.title")}</Typography>
          {totalCount > 0 && (
            <Chip
              size="small"
              label={totalCount}
              sx={{ ml: 1, height: 20, fontSize: "0.7rem" }}
            />
          )}
        </Box>
      </AccordionSummary>
      <AccordionDetails>
        {error && (
          <Alert severity="error" onClose={() => setError("")} sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        {loading ? (
          <LinearProgress />
        ) : loadError ? (
          <Alert severity="error">{loadError}</Alert>
        ) : (
          <Box>
            {/* Predecessors */}
            <Box sx={{ mb: 2 }}>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  mb: 1,
                }}
              >
                <Typography
                  variant="caption"
                  color="text.secondary"
                  fontWeight={600}
                >
                  {t("successors.predecessors")}
                </Typography>
                <Chip
                  size="small"
                  label={predecessors.length}
                  sx={{ height: 18, fontSize: "0.65rem" }}
                />
              </Box>
              {predecessors.length > 0 ? (
                <List dense disablePadding>
                  {predecessors.map((rel) => (
                    <ListItem
                      key={rel.id}
                      secondaryAction={
                        canEdit ? (
                          <IconButton
                            size="small"
                            onClick={() => handleRemove(rel.id)}
                            title={t("common:actions.remove")}
                          >
                            <MaterialSymbol
                              icon="link_off"
                              size={16}
                              color={STATUS_COLORS.error}
                            />
                          </IconButton>
                        ) : undefined
                      }
                    >
                      <ClickableCardName
                        name={rel.target?.name || rel.target_id}
                        to={`/cards/${rel.target_id}`}
                        icon={typeConfig.icon || "category"}
                        iconColor={typeConfig.color}
                      />
                    </ListItem>
                  ))}
                </List>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  {t("successors.noPredecessors")}
                </Typography>
              )}
              {canEdit && (
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<MaterialSymbol icon="add" size={16} />}
                  onClick={() => setAddMode("predecessor")}
                  sx={{ mt: 1 }}
                >
                  {t("successors.addPredecessor")}
                </Button>
              )}
            </Box>

            {/* Successors */}
            <Box>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  mb: 1,
                }}
              >
                <Typography
                  variant="caption"
                  color="text.secondary"
                  fontWeight={600}
                >
                  {t("successors.successorsList")}
                </Typography>
                <Chip
                  size="small"
                  label={successors.length}
                  sx={{ height: 18, fontSize: "0.65rem" }}
                />
              </Box>
              {successors.length > 0 ? (
                <List dense disablePadding>
                  {successors.map((rel) => (
                    <ListItem
                      key={rel.id}
                      secondaryAction={
                        canEdit ? (
                          <IconButton
                            size="small"
                            onClick={() => handleRemove(rel.id)}
                            title={t("common:actions.remove")}
                          >
                            <MaterialSymbol
                              icon="link_off"
                              size={16}
                              color={STATUS_COLORS.error}
                            />
                          </IconButton>
                        ) : undefined
                      }
                    >
                      <ClickableCardName
                        name={rel.source?.name || rel.source_id}
                        to={`/cards/${rel.source_id}`}
                        icon={typeConfig.icon || "category"}
                        iconColor={typeConfig.color}
                      />
                    </ListItem>
                  ))}
                </List>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  {t("successors.noSuccessors")}
                </Typography>
              )}
              {canEdit && (
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<MaterialSymbol icon="add" size={16} />}
                  onClick={() => setAddMode("successor")}
                  sx={{ mt: 1 }}
                >
                  {t("successors.addSuccessor")}
                </Button>
              )}
            </Box>
          </Box>
        )}

        {/* Add dialog */}
        <Dialog
          open={addMode !== null}
          onClose={closeDialog}
          maxWidth="sm"
          fullWidth
          disableRestoreFocus
        >
          <DialogTitle>
            {addMode === "successor"
              ? t("successors.addSuccessor")
              : t("successors.addPredecessor")}
          </DialogTitle>
          <DialogContent>
            {error && (
              <Alert
                severity="error"
                onClose={() => setError("")}
                sx={{ mb: 1, mt: 1 }}
              >
                {error}
              </Alert>
            )}
            {!createMode ? (
              <>
                <CardPicker
                  types={card.type}
                  value={selected}
                  onChange={setSelected}
                  onInputChange={setSearch}
                  excludeIds={excludeIds}
                  enabled={addMode !== null}
                  fullWidth
                  sx={{ mt: 1 }}
                  label={t("successors.search", { type: typeLabel })}
                />
                {canCreateOwnType && (
                  <Button
                    size="small"
                    sx={{ mt: 1 }}
                    startIcon={<MaterialSymbol icon="add" size={16} />}
                    onClick={() => {
                      setCreateMode(true);
                      setCreateName(search);
                    }}
                  >
                    {t("successors.createNew", { type: typeLabel })}
                  </Button>
                )}
              </>
            ) : (
              <Box
                sx={{
                  mt: 1,
                  p: 2,
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: 1,
                  bgcolor: "action.hover",
                }}
              >
                <Typography
                  variant="subtitle2"
                  fontWeight={600}
                  sx={{ mb: 1 }}
                >
                  {addMode === "successor"
                    ? t("successors.createAsSuccessor", { type: typeLabel })
                    : t("successors.createAsPredecessor", {
                        type: typeLabel,
                      })}
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  label={t("common:labels.name")}
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleQuickCreate()}
                  autoFocus
                  sx={{ mb: 1 }}
                />
                <Box sx={{ display: "flex", gap: 1 }}>
                  <Button
                    size="small"
                    variant="contained"
                    onClick={handleQuickCreate}
                    disabled={!createName.trim() || createLoading}
                  >
                    {t("successors.createAndAdd")}
                  </Button>
                  <Button size="small" onClick={() => setCreateMode(false)}>
                    {t("successors.backToSearch")}
                  </Button>
                </Box>
              </Box>
            )}
          </DialogContent>
          <DialogActions>
            <Button onClick={closeDialog}>{t("common:actions.cancel")}</Button>
            {!createMode && (
              <Button
                variant="contained"
                onClick={handleAdd}
                disabled={!selected}
              >
                {t("common:actions.add")}
              </Button>
            )}
          </DialogActions>
        </Dialog>
      </AccordionDetails>
    </Accordion>
  );
}

export default SuccessorsSection;
