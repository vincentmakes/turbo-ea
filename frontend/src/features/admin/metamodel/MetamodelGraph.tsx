import { useState, useMemo, memo } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { useTheme, darken } from "@mui/material/styles";
import type {
  CardType as FSType,
  RelationType as RType,
} from "@/types";
import { truncate } from "./helpers";
import { routeMetamodelGraph } from "./graphRouting";
import { readableTextColor } from "@/lib/color";
import { successorRelationKeys } from "@/lib/successorRelation";
import { groupCardTypesByCategory } from "@/lib/cardTypeOrder";
import { useCardTypeCategories } from "@/hooks/useCardTypeCategories";
import {
  NODE_W,
  NODE_H,
  NODE_RX,
  PAD_X,
  LAYER_LABEL_W,
  LABEL_W,
  LABEL_H,
} from "./constants";
import { RAG_COLORS, STATUS_COLORS } from "@/theme/tokens";

/** Hover / highlight accent of an edge (its stroke, arrowhead and label pill). */
const EDGE_HOVER = RAG_COLORS.amber;

/* ------------------------------------------------------------------ */
/*  Metamodel Graph  (SVG)                                             */
/* ------------------------------------------------------------------ */

export interface GraphProps {
  types: FSType[];
  relationTypes: RType[];
  onNodeClick: (key: string) => void;
}

const MetamodelGraph = memo(function MetamodelGraph({ types, relationTypes, onNodeClick }: GraphProps) {
  const { t, i18n } = useTranslation(["admin"]);
  const theme = useTheme();
  const { categories } = useCardTypeCategories();
  const visibleTypes = useMemo(() => types.filter((t) => !t.is_hidden), [types]);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);

  /* ================================================================ */
  /*  Build layers                                                     */
  /* ================================================================ */
  // One layer per category, in registry order — a custom category is a layer
  // of its own, never folded into a catch-all. Only types with no category
  // share the last, "Uncategorized" layer.
  const layers = useMemo(
    () =>
      groupCardTypesByCategory(types, { locale: i18n.language, categories }).map((g) => ({
        key: g.key,
        label: g.label ?? t("metamodel.uncategorized"),
        nodes: g.types,
      })),
    [types, i18n.language, categories, t],
  );

  // The relations drawn as edges. Each card type's ONE lineage relation is drawn by
  // the node itself, not as an edge — but any other self-pair relation type is a real
  // edge and must render.
  const visibleRelations = useMemo(() => {
    const successorKeys = successorRelationKeys(relationTypes);
    const drawn = new Set(layers.flatMap((l) => l.nodes.map((n) => n.key)));
    return relationTypes.filter(
      (r) =>
        !successorKeys.has(r.key) &&
        drawn.has(r.source_type_key) &&
        drawn.has(r.target_type_key),
    );
  }, [relationTypes, layers]);

  // Node positions, one routed line per relation type, and the size of the drawing.
  const layout = useMemo(
    () => routeMetamodelGraph(layers.map((l) => l.nodes.map((n) => n.key)), visibleRelations),
    [layers, visibleRelations],
  );

  /* ================================================================ */
  /*  Render                                                           */
  /* ================================================================ */

  if (visibleTypes.length === 0) {
    return (
      <Box sx={{ p: 4, textAlign: "center" }}>
        <Typography color="text.secondary">
          {t("metamodel.graph.noTypes")}
        </Typography>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        overflow: "auto",
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 2,
        bgcolor: "action.hover",
      }}
    >
      <svg
        width={layout.width}
        height={layout.height}
        style={{ display: "block", minWidth: layout.width }}
      >
        <style>{`
          .mm-edge:hover > path, .mm-edge-hl > path { stroke: ${EDGE_HOVER}; stroke-width: 2; }
          .mm-edge:hover > path[marker-end], .mm-edge-hl > path[marker-end] { marker-end: url(#mm-arrow-hover); }
          .mm-edge:hover .mm-edge-label rect, .mm-edge-hl .mm-edge-label rect { fill: ${EDGE_HOVER}; fill-opacity: 1; stroke: ${darken(EDGE_HOVER, 0.2)}; }
          .mm-edge:hover .mm-edge-label text, .mm-edge-hl .mm-edge-label text { fill: ${theme.palette.common.white}; font-weight: 600; }
        `}</style>
        <defs>
          <marker
            id="mm-arrow"
            markerWidth="9"
            markerHeight="6"
            refX="9"
            refY="3"
            orient="auto"
          >
            <path d="M0,0.5 L9,3 L0,5.5 Z" fill={theme.palette.grey[400]} />
          </marker>
          <marker
            id="mm-arrow-hover"
            markerWidth="9"
            markerHeight="6"
            refX="9"
            refY="3"
            orient="auto"
          >
            <path d="M0,0.5 L9,3 L0,5.5 Z" fill={EDGE_HOVER} />
          </marker>
          <filter
            id="mm-shadow"
            x="-8%"
            y="-8%"
            width="120%"
            height="140%"
          >
            <feDropShadow
              dx="0"
              dy="2"
              stdDeviation="4"
              floodColor={theme.palette.common.black}
              floodOpacity="0.12"
            />
          </filter>
        </defs>

        {/* ---- Layer backgrounds + labels ---- */}
        {layers.map((ll, li) => (
          <g key={ll.key}>
            <rect
              x={LAYER_LABEL_W - 4}
              y={layout.tops[li] - 16}
              width={layout.width - LAYER_LABEL_W + 4 - PAD_X + 20}
              height={NODE_H + 32}
              rx={10}
              fill={theme.palette.action.hover}
              stroke={theme.palette.divider}
              strokeWidth={1}
              strokeDasharray="6 3"
            />
            <text
              x={16}
              y={layout.tops[li] + NODE_H / 2 + 5}
              fontSize={12}
              fontWeight={600}
              fill={STATUS_COLORS.neutral}
              fontFamily="Inter, Roboto, system-ui, sans-serif"
            >
              {ll.label}
            </text>
          </g>
        ))}

        {/* ---- Edges ---- */}
        {layout.edges.map((e) => (
          <g key={e.key} className={`mm-edge${hoveredNode && (e.srcType === hoveredNode || e.tgtType === hoveredNode) ? " mm-edge-hl" : ""}`}>
            <path
              d={e.d}
              fill="none"
              stroke={theme.palette.divider}
              strokeWidth={1.2}
              markerEnd="url(#mm-arrow)"
            />
            {/* Invisible wider hit area for hover */}
            <path
              d={e.d}
              fill="none"
              stroke="transparent"
              strokeWidth={12}
            />
            <g className="mm-edge-label">
              <rect
                x={e.labelX - LABEL_W / 2}
                y={e.labelY - LABEL_H / 2}
                width={LABEL_W}
                height={LABEL_H}
                rx={5}
                fill={theme.palette.background.paper}
                fillOpacity={0.92}
                stroke={theme.palette.divider}
                strokeWidth={0.5}
              />
              <text
                x={e.labelX}
                y={e.labelY + 4}
                textAnchor="middle"
                fontSize={10}
                fill={theme.palette.text.secondary}
                fontFamily="Inter, Roboto, system-ui, sans-serif"
              >
                {truncate(e.label, 16)}
              </text>
            </g>
          </g>
        ))}

        {/* ---- Nodes ---- */}
        {visibleTypes.map((t) => {
          const pos = layout.nodes[t.key];
          if (!pos) return null;
          return (
            <g
              key={t.key}
              style={{ cursor: "pointer" }}
              onClick={() => onNodeClick(t.key)}
              onMouseEnter={() => setHoveredNode(t.key)}
              onMouseLeave={() => setHoveredNode(null)}
            >
              <rect
                x={pos.x}
                y={pos.y}
                width={NODE_W}
                height={NODE_H}
                rx={NODE_RX}
                fill={t.color}
                filter="url(#mm-shadow)"
              />
              {/* Icon via Material Symbols font */}
              <text
                x={pos.x + 14}
                y={pos.y + NODE_H / 2 + 7}
                fontFamily="Material Symbols Outlined"
                fontSize={22}
                fill={readableTextColor(t.color)}
                opacity={0.92}
              >
                {t.icon}
              </text>
              {/* Label */}
              <text
                x={pos.x + 42}
                y={pos.y + NODE_H / 2 + 5}
                fontSize={12}
                fontWeight={600}
                fill={readableTextColor(t.color)}
                fontFamily="Inter, Roboto, system-ui, sans-serif"
              >
                {truncate(t.label, 14)}
              </text>
            </g>
          );
        })}
      </svg>
    </Box>
  );
});

export default MetamodelGraph;
