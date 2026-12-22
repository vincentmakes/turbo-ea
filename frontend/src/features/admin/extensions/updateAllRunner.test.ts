import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
  ApiError: class ApiError extends Error {
    status: number;
    detail: unknown;
    constructor(message: string, status: number, detail: unknown) {
      super(message);
      this.status = status;
      this.detail = detail;
    }
  },
}));

import { api, ApiError } from "@/api/client";
import {
  MAX_POLL_ERRORS,
  MAX_POLLS,
  runUpdateQueue,
  type UpdateState,
} from "./updateAllRunner";

/**
 * A scripted server. `rows` are the answers to successive status reads of an
 * upload (the last one repeats); an Error is thrown instead of answered.
 */
interface Script {
  start?: unknown;
  rows?: unknown[];
  apply?: unknown;
  discard?: unknown;
}

const calls: string[] = [];
let scripts: Record<string, Script>;

function answer(value: unknown) {
  if (value instanceof Error || typeof value === "string") throw value;
  return value;
}

const PREVIEWED = { status: "previewed", diff: { totals: { failed: 0 } } };
const INSTALLED = { status: "installed" };

beforeEach(() => {
  calls.length = 0;
  scripts = {};
  vi.clearAllMocks();
  vi.mocked(api.post).mockImplementation(async (path: string, body?: unknown) => {
    calls.push(`POST ${path}${body ? ` ${JSON.stringify(body)}` : ""}`);
    if (path === "/admin/extensions/store/install") {
      const key = (body as { key: string }).key;
      return answer(scripts[key]?.start ?? { id: `id-${key}`, status: "verifying" }) as never;
    }
    const key = path.split("/")[4].slice(3);
    return answer(scripts[key]?.apply ?? { id: `id-${key}`, status: "applying" }) as never;
  });
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    calls.push(`GET ${path}`);
    const rows = (scripts[path.split("/")[4].slice(3)] ??= {}).rows ??= [PREVIEWED, INSTALLED];
    return answer(rows.length > 1 ? rows.shift() : rows[0]) as never;
  });
  vi.mocked(api.delete).mockImplementation(async (path: string) => {
    calls.push(`DELETE ${path}`);
    return answer(scripts[path.split("/")[4].slice(3)]?.discard ?? {}) as never;
  });
});

const happyCalls = (key: string) => [
  `POST /admin/extensions/store/install {"key":"${key}"}`,
  `GET /admin/extensions/install/id-${key}`,
  `POST /admin/extensions/install/id-${key}/apply`,
  `GET /admin/extensions/install/id-${key}`,
];
const DISCARD = "DELETE /admin/extensions/install/id-alpha";
const APPLY = "POST /admin/extensions/install/id-alpha/apply";

async function run(keys: string[], shouldStop: () => boolean = () => false) {
  const progress: [string, UpdateState][] = [];
  await runUpdateQueue(
    keys.map((key) => ({ key })),
    { onProgress: (key, state) => progress.push([key, state]), shouldStop, pollMs: 0 },
  );
  return {
    progress,
    outcome: (key: string) => progress.filter(([k]) => k === key).at(-1)?.[1],
  };
}

describe("runUpdateQueue", () => {
  it("takes one extension after another through download, preview and apply", async () => {
    const { progress } = await run(["alpha", "beta"]);
    expect(calls).toEqual([...happyCalls("alpha"), ...happyCalls("beta")]);
    expect(progress).toEqual([
      ["alpha", { phase: "downloading" }],
      ["alpha", { phase: "installing" }],
      ["alpha", { phase: "updated" }],
      ["beta", { phase: "downloading" }],
      ["beta", { phase: "installing" }],
      ["beta", { phase: "updated" }],
    ]);
  });

  it("keeps reading the status until each step is over", async () => {
    scripts.alpha = {
      rows: [
        { status: "verifying" },
        { status: "verifying" },
        // A preview that carries no report at all is a clean one.
        { status: "previewed", diff: null },
        { status: "previewed" },
        { status: "applying" },
        INSTALLED,
      ],
    };
    const { outcome } = await run(["alpha"]);
    expect(outcome("alpha")).toEqual({ phase: "updated" });
    expect(calls.map((c) => c.split(" ")[0])).toEqual([
      "POST", "GET", "GET", "GET", "POST", "GET", "GET", "GET",
    ]);
  });

  it("waits the given pause before every status read", async () => {
    vi.useFakeTimers();
    try {
      void runUpdateQueue([{ key: "alpha" }], {
        onProgress: () => {},
        shouldStop: () => false,
        pollMs: 2000,
      });
      await vi.advanceTimersByTimeAsync(1999);
      expect(calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(calls).toHaveLength(3);
      await vi.advanceTimersByTimeAsync(2000);
      expect(calls).toEqual(happyCalls("alpha"));
    } finally {
      vi.useRealTimers();
    }
  });

  it.each<[string, Script, UpdateState, string[]]>([
    [
      "the download is refused",
      { start: new ApiError("Store answered 502", 502, null) },
      { phase: "failed", reason: "error", message: "Store answered 502" },
      [],
    ],
    [
      "the download fails with something that is not an Error",
      { start: "boom" },
      { phase: "failed", reason: "error", message: "boom" },
      [],
    ],
    [
      "verification fails",
      { rows: [{ status: "failed", error_message: "Bad signature" }] },
      { phase: "failed", reason: "error", message: "Bad signature" },
      [],
    ],
    [
      "verification fails without a message",
      { rows: [{ status: "failed", error_message: null }] },
      { phase: "failed", reason: "error", message: undefined },
      [],
    ],
    [
      "the preview reports failed rows",
      { rows: [{ status: "previewed", diff: { totals: { failed: 2 } } }] },
      { phase: "failed", reason: "preview" },
      [DISCARD],
    ],
    [
      "the preview flags a downgrade",
      {
        rows: [
          {
            status: "previewed",
            diff: { downgrade: { from: "2.0.0", to: "1.0.0" }, totals: { failed: 1 } },
          },
        ],
      },
      { phase: "skipped", reason: "downgrade" },
      [DISCARD],
    ],
    [
      "apply answers with a downgrade refusal",
      { apply: new ApiError("Conflict", 409, { code: "version_downgrade" }) },
      { phase: "skipped", reason: "downgrade" },
      [APPLY, DISCARD],
    ],
    [
      "apply answers 409 for another reason",
      { apply: new ApiError("Busy", 409, { code: "other" }) },
      { phase: "failed", reason: "error", message: "Busy" },
      [APPLY, DISCARD],
    ],
    [
      "apply answers 409 without a detail",
      { apply: new ApiError("Busy", 409, null) },
      { phase: "failed", reason: "error", message: "Busy" },
      [APPLY, DISCARD],
    ],
    [
      "another status carries the downgrade code",
      { apply: new ApiError("Odd", 400, { code: "version_downgrade" }) },
      { phase: "failed", reason: "error", message: "Odd" },
      [APPLY, DISCARD],
    ],
    [
      "apply needs a license",
      { apply: new ApiError("No usable license", 403, "No usable license") },
      { phase: "skipped", reason: "license" },
      [APPLY, DISCARD],
    ],
    [
      "apply answers with the last status that is still a refusal",
      { apply: new ApiError("Refused", 499, null) },
      { phase: "failed", reason: "error", message: "Refused" },
      [APPLY, DISCARD],
    ],
    [
      "apply ends failed",
      { rows: [PREVIEWED, { status: "failed", error_message: "3 content section error(s)" }] },
      { phase: "failed", reason: "error", message: "3 content section error(s)" },
      [APPLY],
    ],
  ])("reports it and moves on when %s", async (_name, script, expected, writes) => {
    scripts.alpha = script;
    const { outcome } = await run(["alpha", "beta"]);
    expect(outcome("alpha")).toEqual(expected);
    expect(outcome("beta")).toEqual({ phase: "updated" });
    const alphaWrites = calls.filter((c) => c.includes("id-alpha") && !c.startsWith("GET"));
    expect(alphaWrites).toEqual(writes);
    expect(calls.slice(-4)).toEqual(happyCalls("beta"));
  });

  it("does not let a failed discard end the run", async () => {
    scripts.alpha = {
      rows: [{ status: "previewed", diff: { totals: { failed: 1 } } }],
      discard: new Error("gone"),
    };
    const { outcome } = await run(["alpha", "beta"]);
    expect(outcome("alpha")).toEqual({ phase: "failed", reason: "preview" });
    expect(outcome("beta")).toEqual({ phase: "updated" });
  });

  it("survives status reads that fail for a while", async () => {
    const blip = Array.from({ length: MAX_POLL_ERRORS - 1 }, () => new Error("offline"));
    // Two short outages: the count starts again after an answer.
    scripts.alpha = {
      rows: [...blip, { status: "verifying" }, ...blip, PREVIEWED, INSTALLED],
    };
    const { outcome } = await run(["alpha"]);
    expect(outcome("alpha")).toEqual({ phase: "updated" });
  });

  it("gives up on an upload whose status cannot be read, and discards it", async () => {
    scripts.alpha = { rows: [new Error("offline")] };
    const { outcome } = await run(["alpha", "beta"]);
    expect(outcome("alpha")).toEqual({ phase: "failed", reason: "noAnswer" });
    expect(calls.filter((c) => c === "GET /admin/extensions/install/id-alpha")).toHaveLength(
      MAX_POLL_ERRORS,
    );
    expect(calls).toContain(DISCARD);
    expect(outcome("beta")).toEqual({ phase: "updated" });
  });

  // The backend does not serialise applies: after one that may still be
  // running, nothing else may be started.
  it.each<[string, Script, UpdateState, number]>([
    [
      "never ends",
      { rows: [PREVIEWED, { status: "applying" }] },
      { phase: "failed", reason: "noAnswer" },
      MAX_POLLS + 1,
    ],
    [
      "can no longer be read",
      { rows: [PREVIEWED, new Error("offline")] },
      { phase: "failed", reason: "noAnswer" },
      MAX_POLL_ERRORS + 1,
    ],
    [
      "answers with a server error",
      { apply: new ApiError("Internal error", 500, null) },
      { phase: "failed", reason: "error", message: "Internal error" },
      1,
    ],
    [
      "loses its connection",
      { apply: new TypeError("Failed to fetch") },
      { phase: "failed", reason: "error", message: "Failed to fetch" },
      1,
    ],
  ])("ends the run when an apply %s", async (_name, script, expected, reads) => {
    scripts.beta = script;
    // Stop pressed as well: the unfinished apply is the reason that matters.
    const { progress } = await run(["alpha", "beta", "gamma", "delta"], () =>
      calls.includes("POST /admin/extensions/install/id-beta/apply"),
    );
    expect(progress).toEqual([
      ["alpha", { phase: "downloading" }],
      ["alpha", { phase: "installing" }],
      ["alpha", { phase: "updated" }],
      ["beta", { phase: "downloading" }],
      ["beta", { phase: "installing" }],
      ["beta", expected],
      ["gamma", { phase: "skipped", reason: "unfinished" }],
      ["delta", { phase: "skipped", reason: "unfinished" }],
    ]);
    expect(calls.filter((c) => c.startsWith("POST /admin/extensions/store/install"))).toEqual([
      'POST /admin/extensions/store/install {"key":"alpha"}',
      'POST /admin/extensions/store/install {"key":"beta"}',
    ]);
    expect(calls.filter((c) => c === "GET /admin/extensions/install/id-beta")).toHaveLength(reads);
    expect(calls.filter((c) => c.startsWith("DELETE"))).toEqual([]);
  });

  it("finishes the extension in flight when stopped, and starts no other", async () => {
    let stop = false;
    vi.mocked(api.get).mockImplementationOnce(async () => {
      stop = true;
      return PREVIEWED as never;
    });
    scripts.alpha = { rows: [INSTALLED] };
    const { progress } = await run(["alpha", "beta", "gamma"], () => stop);
    expect(progress).toEqual([
      ["alpha", { phase: "downloading" }],
      ["alpha", { phase: "installing" }],
      ["alpha", { phase: "updated" }],
      ["beta", { phase: "skipped", reason: "stopped" }],
      ["gamma", { phase: "skipped", reason: "stopped" }],
    ]);
    expect(api.post).toHaveBeenCalledTimes(2);
  });
});
