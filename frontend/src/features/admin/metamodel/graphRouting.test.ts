import { describe, expect, it } from "vitest";
import { LABEL_H, LABEL_W, LAYER_LABEL_W, NODE_H, NODE_W, PAD_Y } from "./constants";
import { fanSharedSlots, placeLabels, routeMetamodelGraph } from "./graphRouting";

/** One relation type per "source-target" pair. */
const rels = (...pairs: string[]) =>
  pairs.map((pair, i) => {
    const [source_type_key, target_type_key] = pair.split("-");
    return { key: `r${i}`, label: `verb${i}`, source_type_key, target_type_key };
  });

/** Each routed line as its corner points, "x,y x,y …". */
function corners(d: string): string {
  const commands = d.split(/ (?=[LQ])/).map((c) => c.split(" "));
  return commands
    .filter(([op], i) => op !== "L" || i === commands.length - 1)
    .map(([, x, y]) => `${+Number(x).toFixed(1)},${+Number(y).toFixed(1)}`)
    .join(" ");
}

const linesOf = (layers: string[][], ...pairs: string[]) =>
  routeMetamodelGraph(layers, rels(...pairs)).edges.map((e) => corners(e.d));

describe("routeMetamodelGraph", () => {
  it("keeps a sane size without layers or relations", () => {
    expect(routeMetamodelGraph([], [])).toEqual({
      nodes: {},
      tops: [],
      width: 500,
      height: 160,
      edges: [],
    });
    expect(routeMetamodelGraph([["A", "B"], ["C"]], [])).toEqual({
      nodes: { A: { x: 260, y: 80 }, B: { x: 468, y: 80 }, C: { x: 364, y: 276 } },
      tops: [80, 276],
      width: 708,
      height: 412,
      edges: [],
    });
  });

  it("joins aligned types of two layers with one straight line, ending at the target", () => {
    const graph = routeMetamodelGraph([["A"], ["B"]], rels("A-B"));
    expect(graph.edges).toEqual([
      {
        key: "r0",
        d: "M 340 136 L 340 276",
        label: "verb0",
        labelX: 340,
        labelY: 206,
        srcType: "A",
        tgtType: "B",
      },
    ]);
    expect(linesOf([["A"], ["B"]], "B-A")).toEqual(["340,276 340,136"]);
  });

  it("draws one line per relation type of a pair, each attached on its own", () => {
    expect(linesOf([["A"], ["B"]], "A-B", "A-B", "B-A")).toEqual([
      "308,136 308,276",
      "340,136 340,276",
      "372,276 372,136",
    ]);
  });

  it("joins neighbours side to side, with room for the label between them", () => {
    const graph = routeMetamodelGraph([["A", "B", "C"]], rels("A-B", "C-B"));
    expect(graph.nodes).toEqual({
      A: { x: 260, y: 80 },
      B: { x: 540, y: 80 },
      C: { x: 820, y: 80 },
    });
    expect(graph.edges.map((e) => [e.d, e.labelX, e.labelY])).toEqual([
      ["M 420 108 L 540 108", 480, 108],
      ["M 820 108 L 700 108", 760, 108],
    ]);
  });

  it("draws other same-layer relations as nested arcs above the row", () => {
    const graph = routeMetamodelGraph([["A", "B", "C"]], rels("A-B", "B-A", "A-C", "C-A"));
    expect(graph.edges.map((e) => corners(e.d))).toEqual([
      "420,150 540,150",
      "559.2,122 559.2,94 400.8,94 400.8,122",
      "372,122 372,68 767.2,68 767.2,122",
      "796,122 796,42 340,42 340,122",
    ]);
    // Three levels take 98, and the top one keeps 24 above its label.
    expect(graph.tops).toEqual([122]);
  });

  it("stacks the loops of self-relations above their node", () => {
    const graph = routeMetamodelGraph([["A", "B"]], rels("A-A", "A-A", "B-B"));
    expect(graph.edges.map((e) => corners(e.d))).toEqual([
      "327,96 327,68 353,68 353,96",
      "321,96 321,42 359,42 359,96",
      "532,96 532,68 564,68 564,96",
    ]);
    expect(graph.edges.map((e) => [e.labelX, e.labelY])).toEqual([
      [340, 68],
      [340, 42],
      [548, 68],
    ]);
  });

  it("leads a line past the layers it skips and never through a node", () => {
    const layers = [["A"], ["B"], ["C"]];
    expect(linesOf(layers, "A-C", "C-A")).toEqual([
      "340,136 340,206 248,206 248,402 340,402 340,472",
      "372,472 372,402 432,402 432,206 372,206 372,136",
    ]);
  });

  it("parts a line round the outside from the direct one on the same side", () => {
    expect(linesOf([["A"], ["B1", "B2"], ["C1", "C2"]], "C1-A", "C2-C1")).toEqual([
      "420,514 468,514 468,206 419.2,206 419.2,136",
      "540,500 420,500",
    ]);
  });

  it("takes another column when the engine's has moved into a node", () => {
    const layers = [["A1", "A2"], ["B1", "B2", "B3"], ["C1", "C2"]];
    expect(linesOf(layers, "C2-B2", "C2-C1", "B2-C2", "C2-B1", "A2-C2", "B2-B1")[4]).toBe(
      "748.8,136 748.8,206 738,206 738,424 756,424 756,472",
    );
  });

  it("does not leave through a side that a neighbour blocks", () => {
    const layers = [["A1", "A2", "A3", "A4"], ["B1", "B2"], ["C1", "C2"], ["D1", "D2"]];
    expect(linesOf(layers, "A1-A2", "D1-A2", "B1-D2", "A4-C1")[1]).toBe(
      "616,668 616,587 676,587 676,206 588,206 588,136",
    );
  });

  it("moves the rows right when lines pass left of them, off the layer names", () => {
    const graph = routeMetamodelGraph(
      [["A"], ["B1", "B2", "B3"], ["C"]],
      rels(...Array.from({ length: 40 }, () => "A-C")),
    );
    // Unmoved they would start at 260; the outermost line keeps 8 px to the names.
    expect([graph.nodes.B1.x, graph.width]).toEqual([344, 1276]);
    const xs = graph.edges.flatMap((e) => corners(e.d).split(" ").map(parseFloat));
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([LAYER_LABEL_W + 8, 1276 - 80]);
  });
});

describe("any metamodel", () => {
  /** A deterministic pseudo-random sequence. */
  const sequence = (seed: number) => () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };

  it("keeps lines and labels inside the drawing, off the nodes and apart at the ends", () => {
    const next = sequence(7);
    const below = (n: number) => Math.floor(next() * n);
    for (let round = 0; round < 150; round++) {
      const layers = Array.from({ length: 1 + below(5) }, (_, l) =>
        Array.from({ length: 1 + below(6) }, (_, i) => `${l}.${i}`),
      );
      const all = layers.flat();
      const pairs = Array.from({ length: below(40) }, () => {
        return `${all[below(all.length)]}-${all[below(all.length)]}`;
      });
      const graph = routeMetamodelGraph(layers, rels(...pairs));
      const boxes = Object.entries(graph.nodes);
      const lowest = Math.max(...boxes.map(([, n]) => n.y + NODE_H));
      expect(graph.height).toBe(lowest + PAD_Y);

      const ends = new Set<string>();
      const problems: string[] = [];
      for (const edge of graph.edges) {
        const points = corners(edge.d)
          .split(" ")
          .map((p) => p.split(",").map(Number));
        const first = points[0];
        const last = points[points.length - 1];
        ends.add(first.join()).add(last.join());

        const borders = (node: string, [x, y]: number[]) => {
          const n = graph.nodes[node];
          const inX = x >= n.x && x <= n.x + NODE_W;
          const inY = y >= n.y && y <= n.y + NODE_H;
          return inX && inY;
        };
        if (!borders(edge.srcType, first)) problems.push(`${edge.key} does not leave its source`);
        if (!borders(edge.tgtType, last)) problems.push(`${edge.key} does not reach its target`);

        const label = [
          [edge.labelX - LABEL_W / 2, edge.labelY - LABEL_H / 2],
          [edge.labelX + LABEL_W / 2, edge.labelY + LABEL_H / 2],
        ];
        for (const [x, y] of [...points, ...label]) {
          if (x < LAYER_LABEL_W || x > graph.width || y < 0 || y > lowest) {
            problems.push(`${edge.key} leaves the drawing at ${x},${y}`);
          }
        }
        for (const [[ax, ay], [bx, by]] of [
          label,
          ...points.slice(1).map((p, i) => [points[i], p]),
        ]) {
          if (points.length > 1 && ax !== bx && ay !== by && ax !== label[0][0]) {
            problems.push(`${edge.key} runs at an angle`);
          }
          for (const [key, n] of boxes) {
            const overX = Math.min(ax, bx) < n.x + NODE_W && Math.max(ax, bx) > n.x;
            const overY = Math.min(ay, by) < n.y + NODE_H && Math.max(ay, by) > n.y;
            if (overX && overY) problems.push(`${edge.key} lies over ${key}`);
          }
        }
      }
      expect(problems).toEqual([]);
      expect(ends.size).toBe(graph.edges.length * 2);
    }
  });
});

describe("fanSharedSlots", () => {
  const line = (...points: [number, number][]) => points.map(([x, y]) => ({ x, y }));

  it("leaves lines with an end of their own alone", () => {
    const lines = [line([0, 0], [0, 10], [50, 10], [50, 20]), line([10, 0], [10, 10], [60, 10], [60, 20])];
    expect(fanSharedSlots(lines)).toEqual(lines);
  });

  it("parts lines at a shared slot, the first to turn off on the outside", () => {
    const fanned = fanSharedSlots([
      line([0, 0], [0, 30], [90, 30], [90, 50]),
      line([0, 0], [0, 10], [80, 10], [80, 50]),
      line([0, 0], [0, 10], [-80, 10], [-80, 50]),
      line([0, 0], [0, 30], [-90, 30], [-90, 50]),
      // Ends there instead of starting there, and goes straight down.
      line([0, 50], [0, 40], [0, 40], [0, 0]),
    ]);
    expect(fanned.map((l) => l[0].x)).toEqual([4.5, 9, -9, -4.5, 0]);
    expect(fanned[4][3].x).toBe(0);
    // The bend moves with the end; the rest of the line stays.
    expect(fanned[0]).toEqual(line([4.5, 0], [4.5, 30], [90, 30], [90, 50]));
  });

  it("moves two lines 6 px apart and does not touch its input", () => {
    const lines = [line([0, 0], [0, 10], [50, 10], [50, 20]), line([0, 0], [0, 20], [60, 20], [60, 30])];
    expect(fanSharedSlots(lines).map((l) => l[0].x)).toEqual([3, -3]);
    expect(lines[0][0].x).toBe(0);
  });

  it("leaves an end in the side of a node where it is", () => {
    const side = line([0, 0], [20, 0], [20, 50], [60, 50], [60, 80]);
    expect(fanSharedSlots([side, side]).map((l) => l[0].x)).toEqual([0, 0]);
    expect(fanSharedSlots([side, side]).map((l) => l[4].x)).toEqual([57, 63]);
  });
});

describe("placeLabels", () => {
  const h = (y: number, x1: number, x2: number) => [
    { x: x1, y },
    { x: x2, y },
  ];

  it("puts a label in the middle of the longest horizontal run", () => {
    const line = [
      { x: 0, y: 0 },
      { x: 0, y: 200 },
      { x: 100, y: 200 },
      { x: 100, y: 300 },
    ];
    expect(placeLabels([line], [])).toEqual([{ x: 50, y: 200 }]);
    // A vertical run more than four times as long carries it instead.
    expect(placeLabels([[{ x: 0, y: -201 }, ...line.slice(1)]], [])).toEqual([{ x: 0, y: -0.5 }]);
  });

  it("slides a label along its line off a node and off an earlier label", () => {
    const node = { x1: 180, y1: 5, x2: 220, y2: 50 };
    expect(placeLabels([h(0, 0, 400)], [node])).toEqual([{ x: 128, y: 0 }]);
    expect(placeLabels([h(0, 0, 400), h(8, 0, 400)], [])).toEqual([
      { x: 200, y: 0 },
      { x: 112, y: 8 },
    ]);
    // Labels that only touch may both stay.
    expect(placeLabels([h(0, 0, 400), h(20, 0, 400)], [])).toEqual([
      { x: 200, y: 0 },
      { x: 200, y: 20 },
    ]);
  });

  it("slides a label off another line when that is near", () => {
    const crossing = [
      { x: 210, y: -100 },
      { x: 210, y: 300 },
    ];
    expect(placeLabels([h(0, 0, 400), crossing], [])).toEqual([
      { x: 168, y: 0 },
      { x: 210, y: 100 },
    ]);
  });
});
