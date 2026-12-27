import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DRAWIO_BASE_URL,
  drawioBaseUrl,
  drawioOrigin,
  isEditorMessage,
  isFromDrawioFrame,
  isFromOwnWindow,
} from "./drawioMessages";

const OWN = window.location.origin;
const FOREIGN = "https://attacker.example";
const frameWindow = {} as Window;
const frame = { contentWindow: frameWindow } as HTMLIFrameElement;

const from = (source: unknown, origin: string) => ({ source, origin }) as MessageEvent;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("drawioBaseUrl", () => {
  it.each([
    ["a production build, which has no env", undefined, "/drawio/index.html"],
    ["an env without the setting", {}, "/drawio/index.html"],
    ["an empty setting", { VITE_DRAWIO_URL: "" }, "/drawio/index.html"],
    ["a configured address", { VITE_DRAWIO_URL: "https://draw.example/app" }, "https://draw.example/app"],
  ])("reads %s", (_name, env, url) => {
    expect(drawioBaseUrl(env)).toBe(url);
  });
});

describe("drawioOrigin", () => {
  it("is the app's own origin for the bundled DrawIO, served under /drawio/", () => {
    expect(DRAWIO_BASE_URL).toBe("/drawio/index.html");
    expect(drawioOrigin()).toBe(OWN);
    expect(drawioOrigin("/drawio/index.html")).toBe(OWN);
  });

  it("is the configured host's origin, path and query left out", () => {
    expect(drawioOrigin("https://embed.diagrams.net")).toBe("https://embed.diagrams.net");
    expect(drawioOrigin("https://draw.example:8443/app/index.html?x=1")).toBe("https://draw.example:8443");
  });

  it("follows VITE_DRAWIO_URL", async () => {
    vi.resetModules();
    vi.stubEnv("VITE_DRAWIO_URL", "https://embed.diagrams.net");
    const configured = await import("./drawioMessages");
    expect(configured.DRAWIO_BASE_URL).toBe("https://embed.diagrams.net");
    expect(configured.drawioOrigin()).toBe("https://embed.diagrams.net");
    expect(configured.isFromDrawioFrame(from(frameWindow, "https://embed.diagrams.net"), frame)).toBe(true);
    expect(configured.isFromDrawioFrame(from(frameWindow, OWN), frame)).toBe(false);
  });
});

describe("isFromDrawioFrame", () => {
  it("takes the frame's window on DrawIO's origin", () => {
    expect(isFromDrawioFrame(from(frameWindow, OWN), frame)).toBe(true);
  });

  it.each([
    ["another window on DrawIO's origin", {}, OWN],
    ["the page's own window", window, OWN],
    ["no window at all", null, OWN],
    ["the frame after it navigated to another origin", frameWindow, FOREIGN],
  ])("refuses %s", (_name, source, origin) => {
    expect(isFromDrawioFrame(from(source, origin), frame)).toBe(false);
  });

  it("refuses everything while there is no frame, a message without a source included", () => {
    expect(isFromDrawioFrame(from(null, OWN), null)).toBe(false);
    expect(isFromDrawioFrame(from(undefined, OWN), null)).toBe(false);
    expect(isFromDrawioFrame(from(null, OWN), { contentWindow: null } as HTMLIFrameElement)).toBe(false);
  });
});

describe("isFromOwnWindow", () => {
  it("takes this window on this origin only", () => {
    expect(isFromOwnWindow(from(window, OWN))).toBe(true);
    expect(isFromOwnWindow(from(window, FOREIGN))).toBe(false);
    expect(isFromOwnWindow(from(frameWindow, OWN))).toBe(false);
    expect(isFromOwnWindow(from(null, OWN))).toBe(false);
  });
});

describe("isEditorMessage", () => {
  it("takes the DrawIO frame and the page's own window, nothing else", () => {
    expect(isEditorMessage(from(frameWindow, OWN), frame)).toBe(true);
    expect(isEditorMessage(from(window, OWN), frame)).toBe(true);
    expect(isEditorMessage(from({}, OWN), frame)).toBe(false);
    expect(isEditorMessage(from({}, FOREIGN), frame)).toBe(false);
  });
});
