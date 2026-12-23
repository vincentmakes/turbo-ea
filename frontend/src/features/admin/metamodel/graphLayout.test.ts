import { describe, expect, it } from "vitest";
import { graphHeight, layerTops, sameLayerArcLift } from "./graphLayout";

describe("sameLayerArcLift", () => {
  it.each([
    [-1, 0],
    [0, 0],
    [1, 32],
    [2, 50],
    [4, 86],
    [6, 122],
  ])("%i arcs rise %i above the nodes", (count, lift) => {
    expect(sameLayerArcLift(count)).toBe(lift);
  });
});

describe("layerTops", () => {
  it("has no tops without layers", () => {
    expect(layerTops([])).toEqual([]);
  });

  it("spaces layers without arcs evenly", () => {
    expect(layerTops([0, 0, 0])).toEqual([80, 276, 472]);
  });

  it("pushes the top layer down only once its arcs outgrow the padding", () => {
    // 1 arc needs 32 + 40 = 72, under the padding of 80; 2 arcs need 50 + 40 = 90.
    expect(layerTops([1])).toEqual([80]);
    expect(layerTops([2])).toEqual([90]);
  });

  it("shifts every following layer by what the top layer needed", () => {
    expect(layerTops([6, 0, 0])).toEqual([162, 358, 554]);
  });

  it("widens the gap above a lower layer only once its arcs outgrow it", () => {
    // 4 arcs need 86 + 40 = 126, under the gap of 140; 5 arcs need 104 + 40 = 144.
    expect(layerTops([0, 4, 0])).toEqual([80, 276, 472]);
    expect(layerTops([0, 5, 0])).toEqual([80, 280, 476]);
  });
});

describe("graphHeight", () => {
  it("leaves the padding below the lowest layer", () => {
    expect(graphHeight([80])).toBe(216);
    expect(graphHeight([80, 276, 472])).toBe(608);
    expect(graphHeight([162, 358])).toBe(494);
  });

  it("is just the padding without layers", () => {
    expect(graphHeight([])).toBe(160);
  });
});
