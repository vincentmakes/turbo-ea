/**
 * `drawio-config/PreConfig.js` runs inside the DrawIO frame and tells the page
 * around it which card was clicked. The file ships only in this app's own
 * DrawIO build (`/drawio/` and `/drawio-embed/`), so that page is always on the
 * frame's origin, and the message is addressed to it and nobody else.
 *
 * The file is a plain script outside `src/`, so it is read off disk and run
 * here against a stand-in window.
 */
import fs from "node:fs";
import path from "node:path";

import * as ts from "typescript";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { describeSourceScan } from "@/test/sourceScan";
import { SRC, parse } from "@/test/sourceScanners";

const CONFIG_DIR = path.resolve(SRC, "..", "drawio-config");
const ORIGIN = "https://ea.example.com";

type Click = (event: { getCell: () => unknown }) => void;

/** Runs PreConfig.js in a frame at `search`; returns the graph's click and its parent. */
function frame(search: string) {
  const postMessage = vi.fn();
  const win: Record<string, unknown> = {
    location: { search, origin: ORIGIN },
    parent: { postMessage },
  };
  const script = fs.readFileSync(path.join(CONFIG_DIR, "PreConfig.js"), "utf8");
  new Function("window", script)(win);
  // What app.min.js does next: declare the class, then give it its click.
  const drawioClick = vi.fn();
  class Graph {}
  win.Graph = Graph;
  (Graph.prototype as { click?: Click }).click = drawioClick;
  const click = (cell: unknown) =>
    (new Graph() as { click: Click }).click({ getCell: () => cell });
  return { click, drawioClick, postMessage };
}

const cell = (cardId: string | null, parent: unknown = null) => ({
  value: { getAttribute: (name: string) => (name === "cardId" ? cardId : null) },
  parent,
});

/** The target of every `postMessage(message, target)` call in `file`. */
function targets(file: string): (string | undefined)[] {
  const sf = parse(file);
  const found: (string | undefined)[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "postMessage"
    ) {
      found.push(node.arguments[1]?.getText(sf));
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

describeSourceScan("the script inside the DrawIO frame", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(["?lightbox=1", "?chromeless=1"])(
    "reports a clicked card to its own origin only (%s)",
    (search) => {
      const { click, drawioClick, postMessage } = frame(search);
      click(cell(null, cell("card-7")));
      expect(postMessage.mock.calls).toEqual([
        [JSON.stringify({ event: "cardClicked", cardId: "card-7" }), ORIGIN],
      ]);
      expect(drawioClick).not.toHaveBeenCalled();
    },
  );

  it("leaves a click on anything else to DrawIO", () => {
    const { click, drawioClick, postMessage } = frame("?lightbox=1");
    click(cell(null));
    expect(postMessage).not.toHaveBeenCalled();
    expect(drawioClick).toHaveBeenCalledTimes(1);
  });

  it("stays out of the editor", () => {
    const { click, drawioClick, postMessage } = frame("?embed=1");
    click(cell("card-7"));
    expect(postMessage).not.toHaveBeenCalled();
    expect(drawioClick).toHaveBeenCalledTimes(1);
  });

  it("addresses every message of the config files to the frame's origin", () => {
    const files = fs.readdirSync(CONFIG_DIR).filter((name) => name.endsWith(".js"));
    expect(files.sort()).toEqual(["PostConfig.js", "PreConfig.js"]);
    expect(files.flatMap((name) => targets(path.join(CONFIG_DIR, name)))).toEqual([
      "window.location.origin",
    ]);
  });
});
