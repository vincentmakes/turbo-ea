import { describe, expect, it } from "vitest";
import {
  arcBand,
  arcLift,
  gapHeight,
  graphHeight,
  layerTops,
  rowColumns,
  runOffset,
  stackLevels,
  stackRuns,
} from "./graphLayout";

describe("rowColumns", () => {
  it("spaces a row evenly and widens only the gaps with a direct line", () => {
    expect(rowColumns(3, new Set())).toEqual({ xs: [0, 208, 416], width: 576 });
    expect(rowColumns(3, new Set([1]))).toEqual({ xs: [0, 208, 488], width: 648 });
  });

  it("has no width without nodes", () => {
    expect(rowColumns(0, new Set())).toEqual({ xs: [], width: 0 });
  });
});

describe("stackLevels", () => {
  it("nests arcs, the narrowest nearest the nodes", () => {
    expect(
      stackLevels([
        { x1: 0, x2: 300 },
        { x1: 0, x2: 100 },
        { x1: 0, x2: 200 },
      ]),
    ).toEqual([2, 0, 1]);
  });

  it("lets arcs that do not overlap share a level, touching ones included", () => {
    expect(
      stackLevels([
        { x1: 100, x2: 200 },
        { x1: 0, x2: 100 },
        { x1: 200, x2: 300 },
        { x1: 50, x2: 250 },
      ]),
    ).toEqual([0, 0, 0, 1]);
  });

  it("keeps the given order for equal arcs", () => {
    const same = { x1: 0, x2: 100 };
    expect(stackLevels([same, same, same])).toEqual([0, 1, 2]);
  });
});

describe("arc band", () => {
  it("grows by one step a level and leaves room for the label", () => {
    expect([0, 1, 2].map(arcLift)).toEqual([28, 54, 80]);
    expect([0, 1, 3].map(arcBand)).toEqual([0, 46, 98]);
  });
});

describe("gapHeight", () => {
  it("is what the runs need once that is more than the default", () => {
    expect([0, 1, 5, 6].map((n) => gapHeight(n, 0))).toEqual([140, 140, 140, 162]);
  });

  it("lets a small arc band use the default gap, down to a minimum", () => {
    expect(gapHeight(1, 46)).toBe(94);
    expect(gapHeight(0, 98)).toBe(60);
    expect(gapHeight(3, 98)).toBe(96);
  });
});

describe("runOffset", () => {
  it("centres the levels in the gap", () => {
    expect(runOffset(0, 1, 140)).toBe(70);
    expect([0, 1, 2].map((l) => runOffset(l, 3, 140))).toEqual([48, 70, 92]);
  });
});

describe("stackRuns", () => {
  it("is empty without runs", () => {
    expect(stackRuns([])).toEqual({ levels: [], count: 0 });
  });

  it("shares a level between runs that are well apart only", () => {
    const at = (gap: number) => [
      { above: 0, below: 100 },
      { above: 100 + gap, below: 300 },
    ];
    expect(stackRuns(at(20))).toEqual({ levels: [0, 0], count: 1 });
    expect(stackRuns(at(19)).count).toBe(2);
  });

  it("puts the run that would cross the others where it does not", () => {
    // Both go right; the left one must run below, or it crosses the other twice.
    const left = { above: 0, below: 200 };
    const right = { above: 100, below: 300 };
    expect(stackRuns([left, right])).toEqual({ levels: [1, 0], count: 2 });
    expect(stackRuns([right, left])).toEqual({ levels: [0, 1], count: 2 });
    // Going left it is the other way round.
    const back = (r: typeof left) => ({ above: r.below, below: r.above });
    expect(stackRuns([back(left), back(right)])).toEqual({ levels: [0, 1], count: 2 });
  });

  it("never lets one line go on down where another comes down", () => {
    // `down` ends in the column `from` starts in: below it, both would be one line.
    const down = { above: 0, below: 200 };
    const from = { above: 202, below: -100 };
    // Costs a crossing, but the lines stay apart.
    expect(stackRuns([down, from])).toEqual({ levels: [1, 0], count: 2 });
    // 4 px apart is two lines, so only the crossing counts.
    expect(stackRuns([down, { above: 204, below: -100 }])).toEqual({ levels: [0, 1], count: 2 });
  });

  it("moves a level past several others", () => {
    const runs = [
      { above: 0, below: 400 },
      { above: 100, below: 500 },
      { above: 200, below: 600 },
      { above: 300, below: 700 },
    ];
    expect(stackRuns(runs)).toEqual({ levels: [3, 2, 1, 0], count: 4 });
  });
});

describe("layerTops", () => {
  it("has no tops without layers", () => {
    expect(layerTops([], [])).toEqual([]);
  });

  it("pushes the top layer down only once its arcs outgrow the padding", () => {
    expect(layerTops([46], [])).toEqual([80]);
    expect(layerTops([72], [])).toEqual([96]);
  });

  it("puts each gap and arc band above the layer it belongs to", () => {
    expect(layerTops([0, 0, 0], [140, 140, 140])).toEqual([80, 276, 472]);
    expect(layerTops([98, 46, 0], [94, 140, 140])).toEqual([122, 318, 514]);
  });
});

describe("graphHeight", () => {
  it("leaves the padding below the lowest layer", () => {
    expect(graphHeight([80])).toBe(216);
    expect(graphHeight([80, 276, 472])).toBe(608);
  });

  it("is just the padding without layers", () => {
    expect(graphHeight([])).toBe(160);
  });
});
