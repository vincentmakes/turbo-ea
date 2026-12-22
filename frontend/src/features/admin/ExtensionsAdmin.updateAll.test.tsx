/**
 * "Update all" on the Extensions page: when the button is offered, and how a
 * run is wired into the page (the queue and the dialog have their own tests).
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ExtensionsAdmin from "./ExtensionsAdmin";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn(), upload: vi.fn() },
  isAbortError: () => false,
  ApiError: class ApiError extends Error {},
}));
vi.mock("@/hooks/useMetamodel", () => ({
  invalidateCache: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/hooks/useExtensionCapabilities", async (original) => ({
  ...(await original<typeof import("@/hooks/useExtensionCapabilities")>()),
  invalidateExtensionCapabilities: vi.fn(),
}));

import { api } from "@/api/client";
import { invalidateExtensionCapabilities } from "@/hooks/useExtensionCapabilities";
import { invalidateCache } from "@/hooks/useMetamodel";
import { communityCatalog, communityItem } from "@/test/fixtures/community";

const CATALOG = "/admin/extensions/store/catalog";
const COMMUNITY = "/admin/extensions/community/catalog";

const storeItem = (key: string, name: string, over = {}) => ({
  key,
  name,
  description: "",
  price: "",
  payment_link: "",
  version: "1.1.0",
  installed_version: "1.0.0",
  update_available: true,
  entitlement_state: "free",
  free: true,
  ...over,
});
const extension = (key: string, name: string, status = "installed") => ({
  key,
  name,
  version: "1.0.0",
  status,
  enabled: true,
  capabilities: [],
  entitlement: { state: "free" },
});

let items: ReturnType<typeof storeItem>[];
let extensions: ReturnType<typeof extension>[];
let reachable: boolean;
let community: unknown;
/** Uploads whose apply was posted. */
let applied: Set<string>;

const callsTo = (path: string) =>
  vi.mocked(api.get).mock.calls.filter(([called]) => called === path).length;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  items = [storeItem("alpha", "Alpha"), storeItem("beta", "Beta")];
  extensions = [extension("alpha", "Alpha"), extension("beta", "Beta")];
  reachable = true;
  community = communityCatalog({ items: [] });
  applied = new Set();
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === "/admin/extensions") return extensions as never;
    if (path === CATALOG)
      return { configured: true, reachable, store_url: "https://store.test", items } as never;
    if (path === COMMUNITY) return community as never;
    if (path === "/settings/date-format") return { date_format: "YYYY-MM-DD" } as never;
    if (path.startsWith("/admin/extensions/install/")) {
      const id = path.split("/")[4];
      return { id, status: applied.has(id) ? "installed" : "previewed", diff: {} } as never;
    }
    throw new Error(`unexpected GET ${path}`);
  });
  vi.mocked(api.post).mockImplementation(async (path: string, body?: unknown) => {
    if (path === "/admin/extensions/store/install") {
      const id = `id-${(body as { key: string }).key}`;
      return { id, filename: `${id}.teax`, status: "verifying" } as never;
    }
    const id = path.split("/")[4];
    applied.add(id);
    return { id, status: "applying" } as never;
  });
});

afterEach(() => {
  vi.useRealTimers();
});

function renderPage(path = "/admin/extensions") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ExtensionsAdmin />
    </MemoryRouter>,
  );
}

const updateAllButton = () => screen.queryByRole("button", { name: /Update all/, hidden: true });
const click = (element: HTMLElement) => fireEvent.click(element);
const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe("ExtensionsAdmin — Update all button", () => {
  it("counts the store updates it can run, on both tabs", async () => {
    items.push(
      storeItem("gamma", "Gamma", { free: false, entitlement_state: "expired" }),
      storeItem("delta", "Delta", { update_available: false }),
    );
    renderPage();
    expect(await screen.findByRole("button", { name: /Update all \(2\)$/ })).toBeEnabled();
    click(screen.getByRole("tab", { name: "Installed" }));
    expect(screen.getByRole("button", { name: /Update all \(2\)$/ })).toBeEnabled();

    click(screen.getByRole("button", { name: /Update all/ }));
    const dialog = await screen.findByRole("dialog", { name: "Update 2 extensions?" });
    const left = within(dialog).getByRole("region", { name: "Not included" });
    expect(within(left).getByText("Gamma")).toBeInTheDocument();
    expect(within(dialog).queryByText("Delta")).not.toBeInTheDocument();
  });

  it("is absent when only the community library has an update", async () => {
    items = [storeItem("alpha", "Alpha", { update_available: false })];
    community = communityCatalog({
      items: [communityItem({ installed_version: "1.0.0", update_available: true })],
    });
    renderPage();
    expect(await screen.findByText("ISO 27001 controls")).toBeInTheDocument();
    expect(updateAllButton()).toBeNull();
  });

  it("is absent when the store cannot be reached", async () => {
    reachable = false;
    renderPage();
    expect(await screen.findByText(/could not be reached/)).toBeInTheDocument();
    expect(updateAllButton()).toBeNull();
  });

  it("is disabled while a single install is in flight, from its first request on", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let answerPost!: (row: unknown) => void;
    vi.mocked(api.post).mockReturnValueOnce(
      new Promise((resolve) => {
        answerPost = resolve;
      }) as never,
    );
    renderPage();
    click((await screen.findAllByRole("button", { name: /Update to 1\.1\.0/ }))[0]);
    await waitFor(() => expect(updateAllButton()).toBeDisabled());
    await act(async () => answerPost({ id: "id-alpha", filename: "a.teax", status: "verifying" }));
    expect(updateAllButton()).toBeDisabled();
  });
});

describe("ExtensionsAdmin — an Update all run", () => {
  async function openReview() {
    click(await screen.findByRole("button", { name: /Update all/ }));
    return screen.findByRole("dialog", { name: "Update 2 extensions?" });
  }

  it("updates every extension, blocks the page meanwhile, then refreshes it once", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPage("/admin/extensions");
    const review = await openReview();
    expect(await screen.findAllByText(/update available/)).not.toHaveLength(0);
    const before = { catalog: callsTo(CATALOG), community: callsTo(COMMUNITY) };

    click(within(review).getByRole("button", { name: /Update 2 extensions$/ }));
    expect(await screen.findByRole("dialog", { name: "Updating extensions" })).toBeInTheDocument();
    expect(updateAllButton()).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Install from file/, hidden: true }),
    ).toBeDisabled();
    for (const button of screen.getAllByRole("button", { name: /Update to/, hidden: true })) {
      expect(button).toBeDisabled();
    }
    expect(invalidateCache).not.toHaveBeenCalled();

    // The refreshed page no longer lists the updates as pending.
    items = items.map((item) => ({
      ...item,
      installed_version: "1.1.0",
      update_available: false,
    }));
    extensions = [extension("alpha", "Alpha"), extension("beta", "Beta", "needs_restart")];
    await tick(8100);

    const summary = await screen.findByRole("dialog", { name: "Updates finished" });
    expect(await within(summary).findByText(/2 updated/)).toBeInTheDocument();
    expect(await within(summary).findByText(/Restart the backend container/)).toBeInTheDocument();
    expect(vi.mocked(api.post).mock.calls).toEqual([
      ["/admin/extensions/store/install", { key: "alpha" }],
      ["/admin/extensions/install/id-alpha/apply"],
      ["/admin/extensions/store/install", { key: "beta" }],
      ["/admin/extensions/install/id-beta/apply"],
    ]);
    expect(invalidateCache).toHaveBeenCalledTimes(1);
    expect(invalidateExtensionCapabilities).toHaveBeenCalledTimes(1);
    expect(callsTo(CATALOG)).toBe(before.catalog + 1);
    await waitFor(() => expect(callsTo(COMMUNITY)).toBe(before.community + 1));

    // Nothing pending any more: the button is gone, the summary stays open.
    expect(updateAllButton()).toBeNull();
    expect(
      screen.getByRole("button", { name: /Install from file/, hidden: true }),
    ).toBeEnabled();
    click(within(summary).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("opens on a fresh review after an earlier run", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(api.post).mockRejectedValue(new Error("Store down"));
    renderPage();
    click(within(await openReview()).getByRole("button", { name: /Update 2 extensions$/ }));
    const summary = await screen.findByRole("dialog", { name: "Updates finished" });
    expect(within(summary).getAllByText("Store down")).toHaveLength(2);
    click(within(summary).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(await openReview()).toBeInTheDocument();
  });

  it("does not start anything when the review is cancelled", async () => {
    renderPage();
    click(within(await openReview()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.post).not.toHaveBeenCalled();
  });
});
