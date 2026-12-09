import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { CSSProperties } from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";

import { LdvNode } from "./LayeredDependencyView";
import { LDV_HANDLE_SPECS } from "./ldvHandles";
import type { LdvNodeData } from "./layeredDependencyLayout";
import {
  ARCHIMATE_LAYER_FILL,
  ARCHIMATE_STENCIL_STROKE,
  SCREEN_INK,
  STATUS_COLORS,
  TIMELINE_COLORS,
} from "@/theme";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import { CacheProvider } from "@emotion/react";
import { rtlCache } from "@/theme/emotionCache";
import { readableTypeColor } from "@/lib/color";

/**
 * The card's chrome, rendered for real.
 *
 * `layeredDependencyLayout.test.ts` asserts on the objects `buildLdvFlow`
 * returns and `DependencyReport.test.tsx` mocks this view away entirely, so
 * until this file existed nothing rendered a card — which is how the connection
 * icons shipped once with invented path data and once positioned outside the
 * card.
 *
 * Only the node is mounted, never `LayeredDependencyView`: React Flow cannot
 * lay out under jsdom (no `SVGPathElement.getTotalLength`, no `CSS.escape`, no
 * `ResizeObserver`, every rect 0x0), and none of that lives in the node. The
 * one tie is its twenty `<Handle>`s, which read React Flow's store — stubbed
 * below so this is a plain MUI render.
 */
vi.mock("@xyflow/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@xyflow/react")>()),
  // A bare element carrying the handle's id and style, so a test can read
  // whether a used handle shows its dot; it reads nothing from the store.
  Handle: ({ id, style }: { id?: string; style?: CSSProperties }) => (
    <i data-handle-id={id} style={style} />
  ),
}));

function makeData(overrides: Partial<LdvNodeData> = {}): LdvNodeData {
  return {
    name: "NexaCore ERP",
    typeKey: "Application",
    typeLabel: "Application",
    typeColor: "#0f7eb5",
    typeIcon: "apps",
    category: "Application & Data",
    nodeId: "app-1",
    ...overrides,
  };
}

function renderNode(overrides: Partial<LdvNodeData> = {}) {
  // NodeProps carries React Flow plumbing the node never reads; only `data` is
  // destructured, so the rest is deliberately not fabricated.
  const props = { data: makeData(overrides) } as Parameters<typeof LdvNode>[0];
  return render(<LdvNode {...props} />);
}

const GAINED = '[title="Gains a connection here"]';
const LOST = '[title="Loses a connection here"]';
const marks = (sel: string) => Array.from(document.querySelectorAll(sel));

describe("LdvNode connection-change icons", () => {
  it("shows an icon only for the direction the node data claims", () => {
    renderNode({ gainedLink: true });
    expect(marks(GAINED)).toHaveLength(1);
    expect(marks(LOST)).toHaveLength(0);
  });

  it("shows the losing icon on a node that loses a connection", () => {
    renderNode({ lostLink: true });
    expect(marks(LOST)).toHaveLength(1);
    expect(marks(GAINED)).toHaveLength(0);
  });

  it("shows both when a card gains and loses at the same marker", () => {
    renderNode({ gainedLink: true, lostLink: true });
    expect(marks(GAINED)).toHaveLength(1);
    expect(marks(LOST)).toHaveLength(1);
  });

  it("shows neither on a card whose connections are unchanged", () => {
    renderNode();
    expect(marks(GAINED)).toHaveLength(0);
    expect(marks(LOST)).toHaveLength(0);
  });

  it("draws real geometry, never a font ligature", () => {
    // The export trap this component exists to avoid: image export runs with
    // `skipFonts: true`, so a MaterialSymbol here would render in the browser
    // and export as the literal text "link_off". MaterialSymbol puts the icon
    // name in the DOM as text, which is what the second assertion catches.
    renderNode({ gainedLink: true, lostLink: true });
    for (const sel of [GAINED, LOST]) {
      const d = marks(sel)[0].querySelector("svg > path")?.getAttribute("d");
      expect(d).toBeTruthy();
    }
    for (const ligature of ["add_link", "link_off"]) {
      expect(screen.queryByText(ligature)).toBeNull();
    }
  });

  it("wears the timeline's own arriving / retiring colours", () => {
    renderNode({ gainedLink: true, lostLink: true });
    const fillOf = (sel: string) =>
      marks(sel)[0].querySelector("svg")?.getAttribute("fill");
    expect(fillOf(GAINED)).toBe(TIMELINE_COLORS.goLive);
    expect(fillOf(LOST)).toBe(STATUS_COLORS.error);
  });

  it("sits inside the card, not below it", () => {
    // The bug this pins: the icons first shipped at `bottom: -7`, hanging off
    // the card. Only the sign is asserted — nudging 5px to 6px is a design
    // call, crossing zero is a regression.
    renderNode({ gainedLink: true });
    const corner = marks(GAINED)[0].parentElement as HTMLElement;
    const style = getComputedStyle(corner);
    expect(style.position).toBe("absolute");
    for (const edge of [style.bottom, style.right]) {
      expect(edge).toMatch(/^\d/);
      expect(parseFloat(edge)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("LdvNode badges and focus ring", () => {
  it("badges a proposed card as new, white on green", () => {
    renderNode({ proposed: true });
    expect(screen.getByText("NEW")).toHaveStyle({
      backgroundColor: STATUS_COLORS.success,
      color: createTheme().palette.common.white,
    });
  });

  it("badges a card retired by the viewed date, white on its change colour", () => {
    renderNode({ changeState: "retired" });
    expect(screen.getByText("RETIRED")).toHaveStyle({
      backgroundColor: STATUS_COLORS.error,
      color: createTheme().palette.common.white,
    });
  });

  it("leaves an ordinary card unbadged", () => {
    renderNode();
    expect(screen.queryByText("NEW")).toBeNull();
  });

  it("rings the centred card and leaves an ordinary one unringed", () => {
    // jsdom keeps the `outline` shorthand verbatim and never expands it into
    // longhands, so read the shorthand — `outlineStyle` is always "" here.
    const outlineOf = (c: HTMLElement) =>
      getComputedStyle(c.firstElementChild as Element).outline;

    const { container: plain } = renderNode();
    expect(outlineOf(plain)).toBe("");

    const { container: centre } = renderNode({ isCenter: true });
    expect(outlineOf(centre)).toContain("solid");
    // The ring wears the card type's colour, not a palette entry of its own.
    expect(outlineOf(centre)).toContain("#0f7eb5");
  });
});

describe("LdvNode card logo", () => {
  const logo = () => document.querySelector("img");
  const typeIcon = () => document.querySelector(".ldv-type-icon");

  it("renders no image at all when the card has no logo", () => {
    renderNode();
    expect(logo()).toBeNull();
    // The type icon keeps the corner it has always had.
    expect(typeIcon()).not.toBeNull();
  });

  it("renders the logo and keeps the type icon as a badge when one is supplied", () => {
    renderNode({ logoUrl: "/api/v1/cards/app-1/logo?v=2026-08-28T10%3A00%3A00Z" });
    expect(logo()?.getAttribute("src")).toBe(
      "/api/v1/cards/app-1/logo?v=2026-08-28T10%3A00%3A00Z",
    );
    // Both identities stay readable: the mark AND what kind of card it is.
    expect(typeIcon()).not.toBeNull();
  });

  it("keeps the logo out of the export drop list and the type icon in it", () => {
    // The image export filter drops `.ldv-type-icon` because a Material
    // Symbols ligature rasterises as its raw name. A real same-origin <img>
    // is the one thing html-to-image CAN inline, so tagging it would throw
    // away the logo for no reason.
    renderNode({ logoUrl: "/api/v1/cards/app-1/logo?v=1" });
    expect(logo()?.classList.contains("ldv-type-icon")).toBe(false);
    expect(typeIcon()).not.toBeNull();
  });

  it("starts the text below the logo's band, at the card's full width", () => {
    // The logo is out of the flow, so it costs no height; the text hangs from
    // its band instead. Narrowing the text to sit BESIDE the mark was measured
    // and is worse than doing nothing — ~124px breaks a name after its second
    // word — so the name keeps the whole width and drops below the logo.
    renderNode({ logoUrl: "/api/v1/cards/app-1/logo?v=1" });
    const img = logo() as HTMLElement;
    const imgStyle = getComputedStyle(img);
    expect(imgStyle.position).toBe("absolute");

    const block = (document.querySelector("p") as HTMLElement).parentElement as HTMLElement;
    const blockStyle = getComputedStyle(block);
    const logoBottom = parseFloat(imgStyle.top) + parseFloat(imgStyle.height);
    // Level with the bottom of the mark, give or take the line box's leading —
    // a few pixels of the box sit above the glyphs, so offsetting by the full
    // box would leave a gap a card without a logo does not have.
    const top = parseFloat(blockStyle.marginTop);
    expect(top).toBeGreaterThan(logoBottom - 6);
    expect(top).toBeLessThanOrEqual(logoBottom);
    // Full width: no side gutters eating into a long name.
    expect(parseFloat(blockStyle.paddingLeft) || 0).toBe(0);
    expect(parseFloat(blockStyle.paddingRight) || 0).toBe(0);
  });

  it("leaves a card with no logo exactly as it was before logos existed", () => {
    renderNode();
    const block = (document.querySelector("p") as HTMLElement).parentElement as HTMLElement;
    expect(parseFloat(getComputedStyle(block).marginTop) || 0).toBe(0);
  });

  it("shows a long name whole, wrapped, rather than cutting it short", () => {
    // The name used to be sliced at 26 characters in JS, before CSS ever saw
    // it — so no amount of room ever made a long name readable. The renderer
    // owns the cut now: the text is complete in the DOM and wraps.
    const long = "Salesforce Customer Community Portal";
    renderNode({ name: long, logoUrl: "/api/v1/cards/app-1/logo?v=1" });
    const nameEl = document.querySelector("p") as HTMLElement;
    expect(nameEl.textContent).toBe(long);
    expect(getComputedStyle(nameEl).whiteSpace).not.toBe("nowrap");
    expect(getComputedStyle(nameEl).webkitLineClamp).toBe("2");
  });

  it("gives the name one line when two extra fields need the other", () => {
    // Nothing clips a card — the badges deliberately overhang it — so the name
    // has to yield the line rather than let the card spill past its border.
    renderNode({
      logoUrl: "/api/v1/cards/app-1/logo?v=1",
      extraLines: [
        { label: "Subtype", value: "Business Application" },
        { label: "Owner", value: "A. Someone" },
      ],
    });
    const nameEl = document.querySelector("p") as HTMLElement;
    expect(getComputedStyle(nameEl).webkitLineClamp).toBe("1");
  });

  it("prints an Alias caption like any other detail line (#1211)", () => {
    // The alias row is built upstream as a plain `{label, value}` line, so
    // the node needs no rule of its own — this pins the contract it relies on.
    renderNode({ extraLines: [{ label: "Alias", value: "CRM-v2" }] });
    expect(screen.getByText("Alias:")).toBeInTheDocument();
    expect(screen.getByText(/CRM-v2/)).toBeInTheDocument();
  });

  it("keeps the type line when another line is ticked beside it (#1377)", () => {
    // The type used to be drawn only when no other line was: ticking Alias
    // beside Card type replaced the type instead of joining it.
    renderNode({ showType: true, extraLines: [{ label: "Alias", value: "CRM-v2" }] });
    expect(screen.getByText("[Application]")).toBeInTheDocument();
    expect(screen.getByText("Alias:")).toBeInTheDocument();
    // Two caption lines, so the name yields its second line.
    const nameEl = document.querySelector("p") as HTMLElement;
    expect(getComputedStyle(nameEl).webkitLineClamp).toBe("1");
  });

  it("prints the type first, then only as many lines as are left", () => {
    renderNode({
      showType: true,
      extraLines: [
        { label: "Subtype", value: "Business Application" },
        { label: "Alias", value: "CRM-v2" },
      ],
    });
    const captions = Array.from(document.querySelectorAll("span.MuiTypography-caption")).map(
      (el) => el.textContent,
    );
    expect(captions).toEqual(["[Application]", "Subtype: Business Application"]);
  });

  it("gives both lines to the picked fields when the type is unticked", () => {
    renderNode({
      showType: false,
      extraLines: [
        { label: "Subtype", value: "Business Application" },
        { label: "Alias", value: "CRM-v2" },
        { label: "Owner", value: "A. Someone" },
      ],
    });
    const captions = Array.from(document.querySelectorAll("span.MuiTypography-caption")).map(
      (el) => el.textContent,
    );
    expect(captions).toEqual(["Subtype: Business Application", "Alias: CRM-v2"]);
  });

  it("shows the type alone, on a two-line name, when nothing else is ticked", () => {
    renderNode({ showType: true });
    expect(screen.getByText("[Application]")).toBeInTheDocument();
    const nameEl = document.querySelector("p") as HTMLElement;
    expect(getComputedStyle(nameEl).webkitLineClamp).toBe("2");
  });

  it("prints no caption at all when everything is unticked", () => {
    renderNode({ showType: false });
    expect(document.querySelectorAll("span.MuiTypography-caption")).toHaveLength(0);
  });

  it("falls back to the plain type icon when the image fails to load", () => {
    // A wiped volume or a 404 must land on exactly the card this app drew
    // before logos existed — never a broken-image glyph.
    renderNode({ logoUrl: "/api/v1/cards/app-1/logo?v=1" });
    fireEvent.error(logo() as HTMLElement);
    expect(logo()).toBeNull();
    expect(typeIcon()).not.toBeNull();
  });
});

describe("LdvNode type icon placement", () => {
  // `sx` compiles to an emotion class, so the inline `style` attribute is
  // empty — read the resolved value, as the outline test above does.
  const iconPos = () => {
    const el = document.querySelector(".ldv-type-icon") as HTMLElement;
    const cs = getComputedStyle(el);
    return { top: cs.top, bottom: cs.bottom, left: cs.left, right: cs.right };
  };
  const isSet = (v: string) => v !== "" && v !== "auto";

  it("keeps the type icon at the top when there is no logo", () => {
    renderNode();
    const p = iconPos();
    expect(isSet(p.top)).toBe(true);
    expect(isSet(p.bottom)).toBe(false);
  });

  it("moves the type icon along the top edge when a logo takes the left corner", () => {
    // The logo owns the whole left side; the type icon joins the lifecycle dot
    // on the right, so the card's chrome reads as one row along the top.
    renderNode({ logoUrl: "/api/v1/cards/app-1/logo?v=1" });
    const p = iconPos();
    expect(isSet(p.top)).toBe(true);
    expect(isSet(p.right)).toBe(true);
    expect(isSet(p.bottom)).toBe(false);
    expect(isSet(p.left)).toBe(false);
  });

  it("sits clear of the lifecycle dot rather than under it", () => {
    // The dot is 9px plus a 1.5px border at right:6, so anything less than
    // ~18px of inset would overlap it.
    renderNode({ logoUrl: "/api/v1/cards/app-1/logo?v=1", lifecyclePhase: "active" });
    expect(parseFloat(iconPos().right)).toBeGreaterThanOrEqual(18);
  });

  it("takes the dot's own inset when there is no dot to clear", () => {
    // Reserving room for a dot that is not drawn would leave the icon
    // floating in from the edge for no reason.
    renderNode({ logoUrl: "/api/v1/cards/app-1/logo?v=1", lifecyclePhase: null });
    expect(parseFloat(iconPos().right)).toBeLessThan(18);
  });
});

/* ------------------------------------------------------------------ */
/*  Interaction: click vs drag, long press, keyboard, hierarchy hints  */
/* ------------------------------------------------------------------ */

/**
 * jsdom 25 has no `PointerEvent` constructor, and Testing Library's
 * `fireEvent.pointerDown` then falls back to a bare `Event` that carries no
 * coordinates — every pointer would read as "did not move" and the drag tests
 * below would pass vacuously. React dispatches on the event *type*, and the
 * node reads only `clientX` / `clientY` / `shiftKey`, all `MouseEvent` fields,
 * so a `MouseEvent` of the pointer type is a faithful stand-in.
 */
type PointerKind = "pointerdown" | "pointermove" | "pointerup";
function pointer(el: Element, type: PointerKind, x: number, y: number, shift = false) {
  fireEvent(
    el,
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      shiftKey: shift,
      button: 0,
    }),
  );
}

// The card is a focusable button whose accessible name is its detail text —
// the bare name when the view injected nothing more.
const cardEl = () => screen.getByRole("button", { name: "NexaCore ERP" });
// The long-press progress ring is the only <circle> a card ever draws.
const ring = () => document.querySelector("circle");

describe("LdvNode click versus drag", () => {
  it("reports a click, with the shift flag read at pointer-down", () => {
    const onClick = vi.fn();
    renderNode({ onClick });
    const el = cardEl();
    pointer(el, "pointerdown", 10, 10);
    pointer(el, "pointerup", 12, 13);
    expect(onClick).toHaveBeenCalledWith("app-1", false);

    // Shift is captured when the press starts: releasing the key before the
    // pointer comes up is still a shift-click.
    pointer(el, "pointerdown", 10, 10, true);
    pointer(el, "pointerup", 10, 10, false);
    expect(onClick).toHaveBeenLastCalledWith("app-1", true);
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("treats a release more than 5px from the press as a drag, not a click", () => {
    const onClick = vi.fn();
    renderNode({ onClick });
    const el = cardEl();
    pointer(el, "pointerdown", 10, 10);
    pointer(el, "pointerup", 16, 10);
    expect(onClick).not.toHaveBeenCalled();
    pointer(el, "pointerdown", 10, 10);
    pointer(el, "pointerup", 10, 17);
    expect(onClick).not.toHaveBeenCalled();

    // Exactly 5px is still a click: the threshold is "more than", so a
    // slightly unsteady tap on a touch screen keeps landing.
    pointer(el, "pointerdown", 10, 10);
    pointer(el, "pointerup", 15, 10);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("forgets the press as soon as the pointer is dragged, even if it comes back", () => {
    // Moving a card must never also activate it. Once the pointer has left
    // the 5px box the press is gone, so a release back at the origin is not a
    // click either.
    const onClick = vi.fn();
    renderNode({ onClick });
    const el = cardEl();
    pointer(el, "pointerdown", 10, 10);
    pointer(el, "pointermove", 40, 10);
    pointer(el, "pointerup", 10, 10);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("ignores a release that no press preceded", () => {
    const onClick = vi.fn();
    renderNode({ onClick });
    pointer(cardEl(), "pointerup", 10, 10);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("keeps a click to itself but lets a drag's release bubble", () => {
    // A click's release is stopped so React Flow does not fire its own click
    // handler on top of ours; a drag's release is React Flow's to finish.
    const onClick = vi.fn();
    const parentUp = vi.fn();
    const props = { data: makeData({ onClick }) } as Parameters<typeof LdvNode>[0];
    render(
      <div onPointerUp={parentUp}>
        <LdvNode {...props} />
      </div>,
    );
    const el = cardEl();
    pointer(el, "pointerdown", 10, 10);
    pointer(el, "pointerup", 10, 10);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(parentUp).not.toHaveBeenCalled();

    pointer(el, "pointerdown", 10, 10);
    pointer(el, "pointerup", 30, 10);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(parentUp).toHaveBeenCalledTimes(1);
  });

  it("does nothing on a card the view gave no id or handler", () => {
    // A static consumer (TurboLens Architect) renders cards with no click
    // wiring at all; a tap there must not throw.
    const onClick = vi.fn();
    renderNode({ onClick, nodeId: undefined });
    const el = cardEl();
    pointer(el, "pointerdown", 10, 10);
    pointer(el, "pointerup", 10, 10);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("LdvNode long press", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the ring after 150ms, fires at one second and swallows the click", () => {
    const onClick = vi.fn();
    const onLongPress = vi.fn();
    renderNode({ onClick, onLongPress });
    const el = cardEl();

    pointer(el, "pointerdown", 10, 10);
    expect(ring()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(150);
    });
    // The ring wears the card type's colour, like the focus ring does.
    expect(ring()?.getAttribute("stroke")).toBe("#0f7eb5");
    expect(onLongPress).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(850);
    });
    expect(onLongPress).toHaveBeenCalledWith("app-1");
    expect(ring()).toBeNull();

    // The release that ends a long press is not also a click — the card has
    // already been re-centred on, and a click on top would navigate away.
    pointer(el, "pointerup", 10, 10);
    expect(onClick).not.toHaveBeenCalled();

    // …and the flag does not leak into the next press on the same card.
    pointer(el, "pointerdown", 10, 10);
    pointer(el, "pointerup", 10, 10);
    expect(onClick).toHaveBeenCalledWith("app-1", false);
  });

  it("is a click when the pointer comes up before the second", () => {
    const onClick = vi.fn();
    const onLongPress = vi.fn();
    renderNode({ onClick, onLongPress });
    const el = cardEl();
    pointer(el, "pointerdown", 10, 10);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(ring()).not.toBeNull();
    pointer(el, "pointerup", 10, 10);
    expect(onClick).toHaveBeenCalledWith("app-1", false);
    expect(ring()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it("is cancelled by a drag", () => {
    const onClick = vi.fn();
    const onLongPress = vi.fn();
    renderNode({ onClick, onLongPress });
    const el = cardEl();
    pointer(el, "pointerdown", 10, 10);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(ring()).not.toBeNull();
    pointer(el, "pointermove", 40, 10);
    expect(ring()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    pointer(el, "pointerup", 40, 10);
    expect(onLongPress).not.toHaveBeenCalled();
    expect(onClick).not.toHaveBeenCalled();
  });

  it("never arms without a long-press handler, and a plain click still lands", () => {
    // The view wires `onLongPress` only when the consumer offers
    // `onNodeShiftClick`; without it a held finger must not draw a ring that
    // promises nothing.
    const onClick = vi.fn();
    renderNode({ onClick });
    const el = cardEl();
    pointer(el, "pointerdown", 10, 10);
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(ring()).toBeNull();
    pointer(el, "pointerup", 10, 10);
    expect(onClick).toHaveBeenCalledWith("app-1", false);
  });
});

describe("LdvNode keyboard activation", () => {
  it("activates on Enter and on Space, carrying the shift flag", () => {
    const onClick = vi.fn();
    renderNode({ onClick });
    const el = cardEl();
    // `false` means the default was prevented: Space must not scroll the
    // canvas, Enter must not reach React Flow's own key handling.
    expect(fireEvent.keyDown(el, { key: "Enter" })).toBe(false);
    expect(onClick).toHaveBeenLastCalledWith("app-1", false);
    expect(fireEvent.keyDown(el, { key: " ", shiftKey: true })).toBe(false);
    expect(onClick).toHaveBeenLastCalledWith("app-1", true);
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("leaves every other key to the browser", () => {
    const onClick = vi.fn();
    renderNode({ onClick });
    const el = cardEl();
    expect(fireEvent.keyDown(el, { key: "Tab" })).toBe(true);
    expect(fireEvent.keyDown(el, { key: "a" })).toBe(true);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("is reachable by keyboard as a button named after the card", () => {
    renderNode({ detailText: "NexaCore ERP\n[Application]\nLifecycle: Active" });
    // The accessible name is the detail text verbatim, newlines included.
    const el = screen.getByRole("button", {
      name: "NexaCore ERP\n[Application]\nLifecycle: Active",
    });
    expect(el.tabIndex).toBe(0);
    // The same text is the native tooltip.
    expect(el.getAttribute("title")).toBe("NexaCore ERP\n[Application]\nLifecycle: Active");
  });
});

describe("LdvNode hierarchy markers", () => {
  // reports.json: dependency.hasHiddenParent / dependency.hasHiddenChildren
  const PARENT = "Has a parent not shown — use Reveal parent";
  const CHILDREN = "Has children not shown — use Reveal children";
  const isSet = (v: string) => v !== "" && v !== "auto";

  it("shows nothing on a card whose family is all on the canvas", () => {
    renderNode();
    expect(screen.queryByTitle(PARENT)).toBeNull();
    expect(screen.queryByTitle(CHILDREN)).toBeNull();
    expect(document.querySelector(".ldv-hierarchy-marker")).toBeNull();
  });

  it("points up at a hidden parent and down at hidden children", () => {
    renderNode({ hiddenParent: true, hiddenChildren: true });
    const up = screen.getByTitle(PARENT);
    const down = screen.getByTitle(CHILDREN);
    expect(isSet(getComputedStyle(up).top)).toBe(true);
    expect(isSet(getComputedStyle(up).bottom)).toBe(false);
    expect(isSet(getComputedStyle(down).bottom)).toBe(true);
    expect(isSet(getComputedStyle(down).top)).toBe(false);
  });

  it("marks each direction on its own", () => {
    renderNode({ hiddenParent: true });
    expect(screen.getByTitle(PARENT)).toBeInTheDocument();
    expect(screen.queryByTitle(CHILDREN)).toBeNull();
  });

  it("is a hint, not a control: no pointer of its own, real geometry, no ligature", () => {
    // Revealing happens through the toolbar's Reveal-parent / Reveal-children
    // modes (the title says so), so the marker must neither steal the card's
    // click nor rasterise as its raw icon name on export (`skipFonts: true`).
    const onClick = vi.fn();
    renderNode({ onClick, hiddenParent: true, hiddenChildren: true });
    for (const title of [PARENT, CHILDREN]) {
      const marker = screen.getByTitle(title);
      expect(getComputedStyle(marker).pointerEvents).toBe("none");
      expect(marker.querySelector("svg polyline")?.getAttribute("points")).toBeTruthy();
    }
    for (const ligature of ["expand_less", "expand_more"]) {
      expect(screen.queryByText(ligature)).toBeNull();
    }
    // A press that starts on the marker is the card's click, nothing else.
    const up = screen.getByTitle(PARENT);
    pointer(up, "pointerdown", 10, 10);
    pointer(up, "pointerup", 10, 10);
    expect(onClick).toHaveBeenCalledWith("app-1", false);
  });

  it("wears the card type's accent", () => {
    renderNode({ hiddenParent: true });
    const svg = screen.getByTitle(PARENT).querySelector("svg");
    expect(svg?.getAttribute("stroke")).toBe("#0f7eb5");
  });
});

/* ------------------------------------------------------------------ */
/*  ArchiMate notation                                                 */
/* ------------------------------------------------------------------ */

describe("LdvNode in ArchiMate notation", () => {
  const LOGO = "/api/v1/cards/app-1/logo?v=1";
  const stencil = () => document.querySelector("svg[data-archimate-element]");
  const outlineOf = () => stencil()?.firstElementChild as SVGElement;
  const card = () => cardEl();
  // The lifecycle dot: the card's only 9px round box.
  const dot = () =>
    Array.from(document.querySelectorAll("div")).find((el) => {
      const cs = getComputedStyle(el);
      return cs.borderRadius === "50%" && cs.width === "9px";
    }) as HTMLElement | undefined;
  const isSet = (v: string) => v !== "" && v !== "auto";

  function renderDark(overrides: Partial<LdvNodeData>) {
    const props = { data: makeData(overrides) } as Parameters<typeof LdvNode>[0];
    return render(
      <ThemeProvider theme={createTheme({ palette: { mode: "dark" } })}>
        <LdvNode {...props} />
      </ThemeProvider>,
    );
  }

  it("draws the element's stencil as the card's first child", () => {
    renderNode({ archimateElement: "application-component" });
    const svg = stencil();
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute("data-archimate-element")).toBe("application-component");
    expect(card().firstElementChild).toBe(svg);
    expect(outlineOf().getAttribute("fill")).toBe(ARCHIMATE_LAYER_FILL.application);
  });

  it("takes off the CSS border and the tint but keeps the rounded box", () => {
    // The same card in the house notation wears a 1.5px solid border.
    const { unmount } = renderNode();
    expect(getComputedStyle(card()).border).toContain("solid");
    unmount();
    renderNode({ archimateElement: "application-component" });
    const cs = getComputedStyle(card());
    expect(cs.border).not.toMatch(/solid|dashed|px/);
    expect(cs.backgroundImage).toBe("none");
    expect(cs.backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(cs.borderRadius).toBe("8px");
  });

  it("draws no logo, even when the view handed one down, and no type icon", () => {
    renderNode({ archimateElement: "application-component", logoUrl: LOGO });
    expect(document.querySelector("img")).toBeNull();
    expect(document.querySelector(".ldv-type-icon")).toBeNull();
    expect(screen.queryByText("apps")).toBeNull();
  });

  it("moves the lifecycle dot to the top-left corner, with its light ring", () => {
    renderNode({ archimateElement: "application-component", lifecyclePhase: "active" });
    const cs = getComputedStyle(dot() as HTMLElement);
    expect(cs.top).toBe("6px");
    expect(cs.left).toBe("6px");
    expect(isSet(cs.right)).toBe(false);
    expect(cs.borderColor).toBe("rgba(255, 255, 255, 0.85)");
  });

  function renderRtl(overrides: Partial<LdvNodeData>) {
    const props = { data: makeData(overrides) } as Parameters<typeof LdvNode>[0];
    return render(
      <CacheProvider value={rtlCache}>
        <ThemeProvider theme={createTheme({ direction: "rtl" })}>
          <LdvNode {...props} />
        </ThemeProvider>
      </CacheProvider>,
    );
  }

  it("keeps the dot physically top-left under a right-to-left locale, clear of the glyph", () => {
    // The stencil is fixed geometry and is not mirrored, so its glyph stays
    // top-right in Arabic; the RTL style cache flips `left` in `sx`, which put
    // the dot on the glyph.
    renderRtl({ archimateElement: "application-component", lifecyclePhase: "active" });
    const cs = getComputedStyle(dot() as HTMLElement);
    expect(cs.top).toBe("6px");
    expect(cs.left).toBe("6px");
    expect(isSet(cs.right)).toBe(false);
  });

  it("still mirrors a house card's dot under a right-to-left locale, as before", () => {
    renderRtl({ lifecyclePhase: "active" });
    const el = dot() as HTMLElement;
    const cs = getComputedStyle(el);
    expect(cs.top).toBe("6px");
    expect(cs.left).toBe("6px");
    expect(isSet(cs.right)).toBe(false);
    // Placed through the (flipped) style sheet, not an inline style.
    expect(el.getAttribute("style")).toBeNull();
  });

  it("keeps the dot's light ring on the dark theme, where a house card's turns dark", () => {
    renderDark({ archimateElement: "application-component", lifecyclePhase: "active" });
    expect(getComputedStyle(dot() as HTMLElement).borderColor).toBe("rgba(255, 255, 255, 0.85)");
  });

  it("rings a house card's dot dark on the dark theme", () => {
    renderDark({ lifecyclePhase: "active" });
    expect(getComputedStyle(dot() as HTMLElement).borderColor).toBe("rgba(0, 0, 0, 0.4)");
  });

  it("prints a detail line's label in bold, in the card's ink on a stencil and its accent on a house card", () => {
    // jsdom reports a colour as the browser would: rgb(), whatever it was written as.
    const rgb = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      return `rgb(${r}, ${g}, ${b})`;
    };
    const { unmount } = renderNode({
      archimateElement: "application-component",
      extraLines: [{ label: "Alias", value: "CRM-v2" }],
    });
    const onStencil = getComputedStyle(screen.getByText("Alias:"));
    expect(onStencil.fontWeight).toBe("600");
    expect(onStencil.color).toBe(rgb(SCREEN_INK.onLightFill));
    unmount();
    renderNode({ extraLines: [{ label: "Alias", value: "CRM-v2" }] });
    const onHouse = getComputedStyle(screen.getByText("Alias:"));
    expect(onHouse.fontWeight).toBe("600");
    expect(onHouse.color).toBe(rgb(readableTypeColor("#0f7eb5", false)));
  });

  it("hangs the text below the glyph's band", () => {
    renderNode({ archimateElement: "application-component" });
    const block = (document.querySelector("p") as HTMLElement).parentElement as HTMLElement;
    const cs = getComputedStyle(block);
    expect(cs.marginTop).toBe("23px");
    expect(getComputedStyle(card()).justifyContent).toBe("flex-start");
  });

  it("puts the stencil behind the card's content, inside the card's own stacking context", () => {
    // The text block stays unpositioned, so it cannot stack above the
    // absolutely placed connection icons and steal their hover titles; the
    // stencil goes behind instead, and the card isolates so "behind" stops at
    // the card rather than dropping under React Flow's node wrapper.
    renderNode({ archimateElement: "application-component", gainedLink: true, lostLink: true });
    const block = (document.querySelector("p") as HTMLElement).parentElement as HTMLElement;
    expect(getComputedStyle(block).position).not.toBe("relative");
    expect((stencil() as SVGElement).style.zIndex).toBe("-1");
    expect(getComputedStyle(card()).isolation).toBe("isolate");
    // The icons are still the absolutely placed corner group, after the text
    // block's siblings would not matter: nothing positioned is drawn after them.
    const icons = marks(GAINED)[0].parentElement as HTMLElement;
    expect(getComputedStyle(icons).position).toBe("absolute");
  });

  it("leaves a house card's stacking exactly as it was", () => {
    renderNode({ gainedLink: true });
    const block = (document.querySelector("p") as HTMLElement).parentElement as HTMLElement;
    expect(getComputedStyle(block).position).not.toBe("relative");
    expect(getComputedStyle(card()).isolation).not.toBe("isolate");
  });

  it("prints every line in the dark ink of a pale fill, in both themes", () => {
    const lines = [{ label: "Owner", value: "A. Someone" }];
    for (const draw of [renderNode, renderDark]) {
      const { unmount } = draw({ archimateElement: "application-component", extraLines: lines });
      expect(document.querySelector("p")).toHaveStyle({ color: SCREEN_INK.onLightFill });
      expect(screen.getByText("[Application]")).toHaveStyle({ color: SCREEN_INK.onLightFill });
      expect(screen.getByText("Owner:")).toHaveStyle({ color: SCREEN_INK.onLightFill });
      expect(screen.getByText("Owner:").parentElement).toHaveStyle({
        color: SCREEN_INK.onLightFill,
      });
      unmount();
    }
  });

  it("strokes the hierarchy chevrons in the outline's ink, not the type accent", () => {
    renderNode({ archimateElement: "application-component", hiddenParent: true });
    const svg = screen.getByTitle("Has a parent not shown — use Reveal parent").querySelector("svg");
    expect(svg?.getAttribute("stroke")).toBe(ARCHIMATE_STENCIL_STROKE);
  });

  it("draws an ordinary card's outline as the stencil does", () => {
    renderNode({ archimateElement: "application-component" });
    expect(outlineOf().getAttribute("stroke")).toBe(ARCHIMATE_STENCIL_STROKE);
    expect(outlineOf().getAttribute("stroke-width")).toBe("1");
    expect(outlineOf().getAttribute("stroke-dasharray")).toBeNull();
  });

  it("draws an arriving card's outline solid in the future accent", () => {
    renderNode({ archimateElement: "application-component", changeState: "arriving" });
    expect(outlineOf().getAttribute("stroke")).toBe(TIMELINE_COLORS.future);
    expect(outlineOf().getAttribute("stroke-width")).toBe("2");
    expect(outlineOf().getAttribute("stroke-dasharray")).toBe("none");
    expect(getComputedStyle(card()).opacity).toBe("1");
  });

  it("draws a planned card's outline long-dashed in the future accent, ghosted", () => {
    renderNode({ archimateElement: "application-component", changeState: "planned" });
    expect(outlineOf().getAttribute("stroke")).toBe(TIMELINE_COLORS.future);
    expect(outlineOf().getAttribute("stroke-dasharray")).toBe("8 4");
    expect(getComputedStyle(card()).opacity).toBe("0.55");
    expect(screen.getByText("UPCOMING")).toBeInTheDocument();
  });

  it("draws a retired card's outline long-dashed in red", () => {
    renderNode({ archimateElement: "application-component", changeState: "retired" });
    expect(outlineOf().getAttribute("stroke")).toBe(STATUS_COLORS.error);
    expect(outlineOf().getAttribute("stroke-width")).toBe("2");
    expect(outlineOf().getAttribute("stroke-dasharray")).toBe("8 4");
  });

  it("draws a proposed card's outline long-dashed in ink and keeps its NEW badge", () => {
    renderNode({ archimateElement: "application-component", proposed: true });
    expect(outlineOf().getAttribute("stroke")).toBe(ARCHIMATE_STENCIL_STROKE);
    expect(outlineOf().getAttribute("stroke-width")).toBe("2");
    expect(outlineOf().getAttribute("stroke-dasharray")).toBe("8 4");
    expect(screen.getByText("NEW")).toBeInTheDocument();
  });

  it("keeps the focus ring in the card type's colour", () => {
    renderNode({ archimateElement: "application-component", isCenter: true });
    expect(getComputedStyle(card()).outline).toContain("#0f7eb5");
  });

  it("draws a card that maps to nothing exactly as the standard notation does", () => {
    const data = {
      logoUrl: LOGO,
      lifecyclePhase: "active",
      hiddenParent: true,
      extraLines: [{ label: "Owner", value: "A. Someone" }],
    };
    const { container: plain } = renderNode(data);
    const standard = plain.innerHTML;
    plain.remove();
    const { container: unmapped } = renderNode({ ...data, archimateElement: null });
    expect(unmapped.innerHTML).toBe(standard);
    expect(stencil()).toBeNull();
    expect(document.querySelector("img")).not.toBeNull();
  });

  describe("used-handle dots", () => {
    const [used, unused] = LDV_HANDLE_SPECS.map((spec) => spec.id);
    const handle = (id: string) =>
      document.querySelector(`[data-handle-id="${id}"]`) as HTMLElement;

    it("shows a used handle's dot in the type colour on a house card", () => {
      renderNode({ usedHandles: [used] });
      expect(handle(used).style.opacity).toBe("1");
      expect(handle(used).style.background).toBe("rgb(15, 126, 181)");
      expect(handle(unused).style.opacity).toBe("0");
    });

    it("hides every handle on a stencil card, the used one included", () => {
      renderNode({ archimateElement: "application-component", usedHandles: [used] });
      expect(document.querySelectorAll("[data-handle-id]")).toHaveLength(LDV_HANDLE_SPECS.length);
      for (const id of [used, unused]) {
        expect(handle(id).style.opacity).toBe("0");
        expect(handle(id).style.background).toBe("transparent");
      }
    });
  });
});
