import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn() },
  isAbortError: () => false,
  ApiError: class ApiError extends Error {},
}));

import { api } from "@/api/client";
import type { StoreItem } from "./types";
import UpdateAllDialog from "./UpdateAllDialog";
import type { UpdateAll } from "./useUpdateAll";

const item = (key: string, name: string, over: Partial<StoreItem> = {}): StoreItem => ({
  key,
  name,
  description: "",
  price: "",
  payment_link: "",
  version: "1.1.0",
  installed_version: "1.0.0",
  update_available: true,
  entitlement_state: "free",
  ...over,
});
const ALPHA = item("alpha", "Alpha");
const BETA = item("beta", "Beta", { installed_version: "2.0.0", version: "2.3.0" });
const GAMMA = item("gamma", "Gamma", { entitlement_state: "expired" });

function renderDialog(
  over: Partial<Parameters<typeof UpdateAllDialog>[0]> = {},
  run: Partial<UpdateAll> = {},
) {
  const updateAll: UpdateAll = {
    status: "idle",
    items: [],
    states: {},
    stopping: false,
    start: vi.fn(),
    stop: vi.fn(),
    reset: vi.fn(),
    ...run,
  };
  const onClose = vi.fn();
  render(
    <UpdateAllDialog
      open
      runnable={[ALPHA, BETA]}
      needsLicence={[]}
      updateAll={updateAll}
      restartKeys={[]}
      installedLogos={{}}
      onClose={onClose}
      {...over}
    />,
  );
  return { updateAll, onClose };
}

const rowOf = (name: string) => screen.getByText(name).closest("li") as HTMLElement;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.get).mockResolvedValue({
    version: "1.1.0",
    from_version: "1.0.0",
    notes: "### Added\n- A better thing",
    source: "store",
    changelog_url: "https://store.test/ext/alpha/",
  } as never);
});

describe("UpdateAllDialog — review", () => {
  it("lists every pending update and starts the run on one confirmation", async () => {
    const { updateAll, onClose } = renderDialog();
    expect(screen.getByRole("dialog", { name: "Update 2 extensions?" })).toBeInTheDocument();
    expect(screen.getByText("Alpha")).toBeInTheDocument();
    expect(screen.getByText("1.0.0 → 1.1.0")).toBeInTheDocument();
    expect(screen.getByText("Beta")).toBeInTheDocument();
    expect(screen.getByText("2.0.0 → 2.3.0")).toBeInTheDocument();
    expect(screen.queryByText("Not included")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Stop|Close/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Update 2 extensions$/ }));
    expect(updateAll.start).toHaveBeenCalledExactlyOnceWith([ALPHA, BETA]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("names the updates that need a license, apart from the ones it runs", async () => {
    const { updateAll } = renderDialog({ runnable: [ALPHA], needsLicence: [GAMMA] });
    const left = screen.getByRole("region", { name: "Not included" });
    expect(within(left).getByText("Gamma")).toBeInTheDocument();
    expect(within(left).getByText(/need a license first/)).toBeInTheDocument();
    expect(within(left).queryByText("Alpha")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Update 1 extension$/ }));
    expect(updateAll.start).toHaveBeenCalledWith([ALPHA]);
  });

  it("reads an extension's release notes when its row is opened, once", async () => {
    renderDialog();
    expect(api.get).not.toHaveBeenCalled();
    const row = screen.getByRole("button", { name: /Alpha/ });
    await userEvent.click(row);
    expect(await screen.findByText("A better thing")).toBeInTheDocument();
    expect(screen.getByText("Alpha 1.0.0 → 1.1.0")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Full changelog/ })).toHaveAttribute(
      "href",
      "https://store.test/ext/alpha/",
    );
    expect(vi.mocked(api.get).mock.calls.map(([path]) => path)).toEqual([
      "/admin/extensions/store/changelog/alpha?version=1.1.0&from_version=1.0.0",
    ]);

    await userEvent.click(row);
    await userEvent.click(row);
    expect(screen.getByText("A better thing")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("shows that notes are loading", async () => {
    vi.mocked(api.get).mockReturnValue(new Promise(() => {}) as never);
    renderDialog();
    await userEvent.click(screen.getByRole("button", { name: /Alpha/ }));
    expect(
      await screen.findByRole("progressbar", { name: "Loading release notes" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("The release notes could not be loaded.")).not.toBeInTheDocument();
  });

  it("says so when the notes cannot be read, and still offers the update", async () => {
    vi.mocked(api.get).mockRejectedValue(new Error("offline"));
    renderDialog();
    await userEvent.click(screen.getByRole("button", { name: /Alpha/ }));
    expect(await screen.findByText("The release notes could not be loaded.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Update 2 extensions$/ })).toBeEnabled();
  });

  it("says so when the answer carries no notes at all", async () => {
    vi.mocked(api.get).mockResolvedValue(undefined as never);
    renderDialog();
    await userEvent.click(screen.getByRole("button", { name: /Alpha/ }));
    expect(await screen.findByText("The release notes could not be loaded.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Update 2 extensions$/ })).toBeEnabled();
  });

  it("cannot start with nothing left to update", () => {
    renderDialog({ runnable: [] });
    expect(screen.getByRole("button", { name: /Update 0 extensions$/ })).toBeDisabled();
  });

  it("closes on Cancel and on Escape", async () => {
    const { onClose } = renderDialog();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("shows an installed extension's own logo", () => {
    renderDialog({ installedLogos: { alpha: "/ext-assets/alpha/1.0.0/logo.png" } });
    expect(document.querySelector('img[src="/ext-assets/alpha/1.0.0/logo.png"]')).not.toBeNull();
  });
});

describe("UpdateAllDialog — running", () => {
  const RUNNING: Partial<UpdateAll> = {
    status: "running",
    items: [ALPHA, BETA, GAMMA, item("delta", "Delta")],
    states: {
      alpha: { phase: "updated" },
      beta: { phase: "failed", reason: "error", message: "Bad signature" },
      gamma: { phase: "installing" },
      delta: { phase: "queued" },
    },
  };

  it("shows each extension's step and how far the run is", () => {
    renderDialog({ restartKeys: ["alpha"] }, RUNNING);
    expect(screen.getByRole("dialog", { name: "Updating extensions" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2 of 4 finished");
    expect(screen.getByRole("progressbar", { name: "Updating extensions" })).toHaveAttribute(
      "aria-valuenow",
      "50",
    );
    expect(within(rowOf("Alpha")).getByText("Updated")).toBeInTheDocument();
    expect(within(rowOf("Alpha")).getByText("check_circle")).toBeInTheDocument();
    expect(within(rowOf("Beta")).getByText("Failed")).toBeInTheDocument();
    expect(within(rowOf("Beta")).getByText("Bad signature")).toBeInTheDocument();
    expect(within(rowOf("Gamma")).getByText("Installing")).toBeInTheDocument();
    expect(within(rowOf("Gamma")).getByRole("progressbar")).toBeInTheDocument();
    expect(within(rowOf("Delta")).getByText("Waiting")).toBeInTheDocument();
    expect(within(rowOf("Delta")).queryByRole("progressbar")).not.toBeInTheDocument();
    // The summary, restart notice included, belongs to the end of the run.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("counts a skipped extension as finished", () => {
    renderDialog(
      {},
      {
        ...RUNNING,
        states: {
          alpha: { phase: "updated" },
          beta: { phase: "skipped", reason: "downgrade" },
          gamma: { phase: "installing" },
          delta: { phase: "queued" },
        },
      },
    );
    expect(screen.getByRole("status")).toHaveTextContent("2 of 4 finished");
    expect(screen.getByRole("progressbar", { name: "Updating extensions" })).toHaveAttribute(
      "aria-valuenow",
      "50",
    );
  });

  it("explains a row only when there is something to explain", () => {
    renderDialog({}, RUNNING);
    // Logo initial, name, versions, status icon (a spinner has no text), status.
    expect(rowOf("Alpha").textContent).toBe("AAlpha1.0.0 → 1.1.0check_circleUpdated");
    expect(rowOf("Gamma").textContent).toBe("GGamma1.0.0 → 1.1.0Installing");
    expect(rowOf("Delta").textContent).toBe("DDelta1.0.0 → 1.1.0scheduleWaiting");
    // A reason is a paragraph of its own, not loose text in the row.
    expect(within(rowOf("Beta")).getByText("Bad signature", { selector: "p" })).toBeInTheDocument();
  });

  it("cannot be closed, only stopped", async () => {
    const { updateAll, onClose } = renderDialog({}, RUNNING);
    expect(screen.queryByRole("button", { name: /Close|Cancel|Update/ })).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(document.querySelector(".MuiDialog-container") as HTMLElement);
    expect(onClose).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: /Stop$/ }));
    expect(updateAll.stop).toHaveBeenCalledTimes(1);
  });

  it("says it is stopping once Stop was pressed", () => {
    renderDialog({}, { ...RUNNING, stopping: true });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Stopping once the current extension has finished…",
    );
    expect(screen.getByRole("button", { name: /Stop$/ })).toBeDisabled();
  });
});

describe("UpdateAllDialog — summary", () => {
  it("counts the outcomes and gives every reason", async () => {
    const { onClose } = renderDialog(
      { restartKeys: ["beta"] },
      {
        status: "done",
        items: [ALPHA, BETA, GAMMA, item("d", "Delta"), item("e", "Epsilon"), item("z", "Zeta"), item("t", "Eta")],
        states: {
          alpha: { phase: "updated" },
          beta: { phase: "failed", reason: "preview" },
          gamma: { phase: "skipped", reason: "license" },
          d: { phase: "skipped", reason: "stopped" },
          e: { phase: "failed", reason: "error" },
          z: { phase: "skipped", reason: "downgrade" },
          t: { phase: "skipped", reason: "unfinished" },
        },
      },
    );
    expect(screen.getByRole("dialog", { name: "Updates finished" })).toBeInTheDocument();
    const alerts = screen.getAllByRole("alert");
    // Beta waits for a restart, but not because of this run.
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent("1 updated · 2 failed · 4 skipped");
    expect(alerts[0].className).toMatch(/Warning/);
    expect(rowOf("Beta")).toHaveTextContent(/The preview reported problems/);
    expect(rowOf("Gamma")).toHaveTextContent("This extension needs a license.");
    expect(rowOf("Delta")).toHaveTextContent("Not started, because the run was stopped.");
    expect(rowOf("Epsilon")).toHaveTextContent("The update failed without a message.");
    expect(rowOf("Zeta")).toHaveTextContent(/offers an older version/);
    expect(rowOf("Eta")).toHaveTextContent(
      "Not started, because the update before it did not finish.",
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    expect(screen.queryByRole("button", { name: /Stop|Update/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("reports a clean run, and the restart an updated extension waits for", () => {
    renderDialog(
      { restartKeys: ["other", "beta"] },
      {
        status: "done",
        items: [ALPHA, BETA],
        states: { alpha: { phase: "updated" }, beta: { phase: "updated" } },
      },
    );
    const [summary, restart, ...more] = screen.getAllByRole("alert");
    expect(summary).toHaveTextContent(/2 updated$/);
    expect(summary.className).toMatch(/Success/);
    expect(restart).toHaveTextContent(/Restart the backend container/);
    expect(more).toHaveLength(0);
  });

  it("closes on Escape", async () => {
    const { onClose } = renderDialog(
      {},
      { status: "done", items: [ALPHA], states: { alpha: { phase: "updated" } } },
    );
    screen.getByRole("button", { name: "Close" }).focus();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
