import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/api/client", () => ({
  api: { get: vi.fn(), patch: vi.fn(), post: vi.fn() },
}));

vi.mock("@/hooks/useMetamodel", () => ({
  useMetamodel: () => ({
    types: [
      {
        key: "Application",
        label: "Application",
        translations: {},
        is_hidden: false,
      },
    ],
    relationTypes: [],
  }),
}));

import { api } from "@/api/client";

import AiAdmin from "./AiAdmin";

const AI_DEFAULTS = {
  enabled: false,
  provider_type: "ollama",
  provider_url: "http://localhost:11434",
  api_key: "",
  model: "gemma3:4b",
  api_version: "2025-01-01",
  search_provider: "duckduckgo",
  search_url: "",
  enabled_types: [],
  portfolio_insights_enabled: false,
};

function mockLoad(overrides: Partial<typeof AI_DEFAULTS> = {}) {
  vi.mocked(api.get).mockImplementation((path: string) => {
    if (path === "/settings/ai") {
      return Promise.resolve({ ...AI_DEFAULTS, ...overrides });
    }
    if (path === "/auth/mcp/sessions?everyone=true") return Promise.resolve([]);
    return Promise.resolve({ enabled: false, sso_configured: false });
  });
}

async function renderLoaded(overrides: Partial<typeof AI_DEFAULTS> = {}) {
  mockLoad(overrides);
  render(<AiAdmin />);
  await waitFor(() => expect(screen.getByLabelText("AI Provider")).toBeInTheDocument());
}

async function selectProvider(label: string) {
  const user = userEvent.setup();
  await user.click(screen.getByLabelText("AI Provider"));
  await user.click(await screen.findByRole("option", { name: label }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("AiAdmin when the settings cannot be read", () => {
  it.each([
    ["its own message", new Error("Settings are locked"), "Settings are locked"],
    ["the translated fallback for a value without one", "offline", "Something went wrong"],
  ])("shows %s", async (_case, reason, text) => {
    vi.mocked(api.get).mockImplementation((path: string) =>
      path === "/settings/ai"
        ? Promise.reject(reason)
        : Promise.resolve({ enabled: false, sso_configured: false }),
    );
    render(<AiAdmin />);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("keeps the MCP switch off and locked, as nothing says it is on", async () => {
    vi.mocked(api.get).mockImplementation((path: string) =>
      path === "/settings/ai"
        ? Promise.reject(new Error("Settings are locked"))
        : Promise.resolve({ enabled: true, sso_configured: true }),
    );
    render(<AiAdmin />);
    const control = await screen.findByRole("checkbox", { name: /MCP integration is/ });
    expect(control).not.toBeChecked();
    expect(control).toBeDisabled();
  });
});

describe("AiAdmin provider selection", () => {
  it("offers Amazon Bedrock alongside the existing providers", async () => {
    await renderLoaded();
    const user = userEvent.setup();
    await user.click(screen.getByLabelText("AI Provider"));

    for (const name of [
      "Ollama (Self-hosted)",
      "OpenAI Compatible",
      "Azure Hosted OpenAI",
      "Anthropic Claude",
      "Amazon Bedrock",
    ]) {
      expect(await screen.findByRole("option", { name })).toBeInTheDocument();
    }
  });
});

describe("AiAdmin with Amazon Bedrock selected", () => {
  it("asks for an AWS region rather than a provider URL", async () => {
    await renderLoaded();
    await selectProvider("Amazon Bedrock");

    expect(screen.getByLabelText("AWS Region")).toBeInTheDocument();
    expect(screen.queryByLabelText("Provider URL")).not.toBeInTheDocument();
  });

  it("clears the previous provider's URL so it cannot be saved as a region", async () => {
    await renderLoaded({ provider_url: "http://localhost:11434" });
    await selectProvider("Amazon Bedrock");

    expect(screen.getByLabelText("AWS Region")).toHaveValue("");
  });

  it("shows the credentials field as optional", async () => {
    await renderLoaded();
    await selectProvider("Amazon Bedrock");

    expect(screen.getByLabelText("API Key")).toBeInTheDocument();
    expect(screen.getByText(/Leave empty to use the IAM role/i)).toBeInTheDocument();
  });

  it("does not show the Azure api-version field", async () => {
    await renderLoaded();
    await selectProvider("Amazon Bedrock");

    expect(screen.queryByLabelText("API Version")).not.toBeInTheDocument();
  });

  it("mentions inference profiles in the model helper", async () => {
    await renderLoaded();
    await selectProvider("Amazon Bedrock");

    expect(screen.getByText(/inference profile/i)).toBeInTheDocument();
  });

  it("saves the region in provider_url", async () => {
    const user = userEvent.setup();
    await renderLoaded({ provider_url: "" });
    await selectProvider("Amazon Bedrock");

    await user.type(screen.getByLabelText("AWS Region"), "eu-central-1");
    // The page has a Save button per section; the provider one comes first.
    await user.click(screen.getAllByRole("button", { name: /save/i })[0]);

    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith(
        "/settings/ai",
        expect.objectContaining({
          provider_type: "bedrock",
          provider_url: "eu-central-1",
        }),
      ),
    );
  });

  it("turns the model field into a picker once a connection test lists ids", async () => {
    const user = userEvent.setup();
    await renderLoaded({ provider_url: "" });
    await selectProvider("Amazon Bedrock");
    await user.type(screen.getByLabelText("AWS Region"), "eu-central-1");

    vi.mocked(api.post).mockResolvedValue({
      ok: true,
      available_models: ["eu.anthropic.claude-sonnet-4", "amazon.nova-lite"],
      model_found: false,
    });
    await user.click(screen.getByRole("button", { name: /test connection/i }));

    // The Model field is a text box until the test's answer lists ids; open it
    // once it has become the picker.
    await user.click(await screen.findByRole("combobox", { name: "Model" }));
    expect(
      await screen.findByRole("option", {
        name: "eu.anthropic.claude-sonnet-4",
      }),
    ).toBeInTheDocument();
  });
});

describe("AiAdmin connection test", () => {
  async function runTest(result: Record<string, unknown>) {
    const user = userEvent.setup();
    await renderLoaded({ provider_type: "openai", provider_url: "https://bionic.test" });
    vi.mocked(api.post).mockResolvedValue(result);
    await user.click(screen.getByRole("button", { name: /test connection/i }));
    expect(api.post).toHaveBeenCalledWith("/settings/ai/test");
  }

  it("names what the provider refused when the test had to leave it out", async () => {
    await runTest({
      ok: true,
      available_models: ["google/gemma-4-e4b"],
      model_found: true,
      adjusted: ["response_format", "temperature"],
    });

    expect(
      await screen.findByText(
        "Connection successful. This provider does not accept response_format, temperature, " +
          "so Turbo EA leaves it out of every request.",
      ),
    ).toBeInTheDocument();
  });

  it.each([
    ["nothing was refused", { adjusted: [] }],
    ["the provider reports no adjustments", {}],
  ])("reports a plain success when %s", async (_case, extra) => {
    await runTest({ ok: true, available_models: ["m"], model_found: true, ...extra });

    expect(await screen.findByText("Connection successful!")).toBeInTheDocument();
    expect(screen.queryByText(/does not accept/)).not.toBeInTheDocument();
  });
});

describe("AiAdmin keeps the other providers working", () => {
  it("hides the credentials field for Ollama", async () => {
    await renderLoaded();
    expect(screen.queryByLabelText("API Key")).not.toBeInTheDocument();
  });

  it("hides the URL field for Anthropic but still offers a connection test", async () => {
    await renderLoaded();
    await selectProvider("Anthropic Claude");

    expect(screen.queryByLabelText("Provider URL")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /test connection/i })).toBeInTheDocument();
  });

  it("shows the api-version field for Azure", async () => {
    await renderLoaded();
    await selectProvider("Azure Hosted OpenAI");

    expect(screen.getByLabelText("API Version")).toBeInTheDocument();
  });

  it("asks for an API version with the Azure resource endpoint", async () => {
    await renderLoaded({
      provider_type: "azure_openai",
      provider_url: "https://my-resource.openai.azure.com",
    });

    expect(screen.getByLabelText("API Version")).toBeEnabled();
    expect(
      screen.getByText(
        "Azure OpenAI API version (e.g. 2025-01-01). This is the version of the API, " +
          "not of the model. If your Azure portal shows only an endpoint ending in " +
          "/openai/v1/, enter that as the Provider URL instead: it needs no API version.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/takes no API version/)).not.toBeInTheDocument();
  });

  it("switches the API version off for the Azure v1 endpoint", async () => {
    await renderLoaded({
      provider_type: "azure_openai",
      provider_url: "https://my-resource.openai.azure.com/openai/v1/",
      api_version: "2025-08-07",
    });

    expect(screen.getByLabelText("API Version")).toBeDisabled();
    expect(
      screen.getByText("Not used: an endpoint ending in /openai/v1/ takes no API version."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/This is the version of the API/)).not.toBeInTheDocument();
  });

  it("follows the Provider URL as it is typed", async () => {
    const user = userEvent.setup();
    await renderLoaded({
      provider_type: "azure_openai",
      provider_url: "https://my-resource.openai.azure.com",
    });
    expect(screen.getByLabelText("API Version")).toBeEnabled();

    await user.type(screen.getByLabelText("Provider URL"), "/openai/v1/");

    expect(screen.getByLabelText("API Version")).toBeDisabled();
  });
});

describe("AiAdmin after saving the provider", () => {
  const KEY_MASK = "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";
  const KEY_IS_SET = "API key is set. Enter a new value to replace it.";

  /** An OpenAI setup with a stored key; from the save on, `/settings/ai` answers `after`. */
  async function switchToBedrockAndSave(after: () => Promise<unknown>) {
    const user = userEvent.setup();
    await renderLoaded({
      provider_type: "openai",
      provider_url: "https://api.openai.com",
      api_key: KEY_MASK,
    });
    expect(screen.getByLabelText("API Key")).toHaveValue(KEY_MASK);
    await selectProvider("Amazon Bedrock");
    await user.type(screen.getByLabelText("AWS Region"), "eu-central-1");

    vi.mocked(api.patch).mockImplementation(() => {
      vi.mocked(api.get).mockImplementation(after);
      return Promise.resolve({ ok: true });
    });
    await user.click(screen.getAllByRole("button", { name: /save/i })[0]);
  }

  it("empties the key field when the server forgot the stored key", async () => {
    await switchToBedrockAndSave(() =>
      Promise.resolve({ ...AI_DEFAULTS, provider_type: "bedrock", api_key: "" }),
    );

    await waitFor(() => expect(screen.getByLabelText("API Key")).toHaveValue(""));
    expect(screen.getByText(/Leave empty to use the IAM role/i)).toBeInTheDocument();
    expect(screen.queryByText(KEY_IS_SET)).not.toBeInTheDocument();
    expect(api.get).toHaveBeenLastCalledWith("/settings/ai");
  });

  it("keeps the mask when the server kept the key", async () => {
    await switchToBedrockAndSave(() =>
      Promise.resolve({ ...AI_DEFAULTS, provider_type: "bedrock", api_key: KEY_MASK }),
    );

    expect(await screen.findByText("AI settings saved")).toBeInTheDocument();
    expect(screen.getByLabelText("API Key")).toHaveValue(KEY_MASK);
  });

  it("still reports the save when reading the settings back fails", async () => {
    await switchToBedrockAndSave(() => Promise.reject(new Error("Gateway timeout")));

    expect(await screen.findByText("AI settings saved")).toBeInTheDocument();
    expect(screen.queryByText("Gateway timeout")).not.toBeInTheDocument();
    expect(screen.getByLabelText("API Key")).toHaveValue(KEY_MASK);
  });
});

describe("AiAdmin MCP connections", () => {
  it("shows the Active connections table once the MCP settings could be read", async () => {
    await renderLoaded();
    expect(await screen.findByTestId("mcp-connections")).toBeInTheDocument();
    expect(screen.getByText("Active connections")).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/auth/mcp/sessions?everyone=true", expect.anything());
  });

  it("leaves the table out, and never lists everyone's, without access to the MCP settings", async () => {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path === "/settings/ai") return Promise.resolve({ ...AI_DEFAULTS });
      if (path === "/settings/mcp") return Promise.reject(new Error("403"));
      return Promise.resolve({});
    });
    render(<AiAdmin />);
    await waitFor(() => expect(screen.getByLabelText("AI Provider")).toBeInTheDocument());
    expect(screen.queryByTestId("mcp-connections")).not.toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalledWith(
      "/auth/mcp/sessions?everyone=true",
      expect.anything(),
    );
  });
});

describe("AiAdmin MCP switch", () => {
  const HELP =
    "Switching MCP off pauses every AI tool connection at once. Connections are not ended: " +
    "when MCP is switched on again they resume, and nobody has to sign in again. A connection " +
    "still ends after its usual time without use, also while it is paused.";
  const PAUSED =
    "MCP is switched off, so these connections are paused. " +
    "They resume when it is switched on again.";

  async function renderMcp(enabled: boolean, sso: boolean) {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path === "/settings/ai") return Promise.resolve({ ...AI_DEFAULTS });
      if (path === "/auth/mcp/sessions?everyone=true") {
        return Promise.resolve([
          {
            id: "c1",
            client_name: "Claude",
            created_at: "2026-11-01T08:00:00Z",
            last_used_at: "2026-11-26T09:30:00Z",
            expires_at: "2026-12-26T09:30:00Z",
          },
        ]);
      }
      return Promise.resolve({ enabled, sso_configured: sso });
    });
    vi.mocked(api.patch).mockResolvedValue({ ok: true });
    render(<AiAdmin />);
    await screen.findByText("Claude");
    return screen.getByRole("checkbox", { name: /MCP integration is/ });
  }

  // One Save button per section; the MCP one comes last.
  const save = () => screen.getAllByRole("button", { name: /save/i }).slice(-1)[0];

  it("can be turned off without SSO, and says the connections are paused once saved", async () => {
    const user = userEvent.setup();
    const control = await renderMcp(true, false);
    expect(control).toBeEnabled();
    expect(control).toBeChecked();
    expect(screen.queryByText(PAUSED)).not.toBeInTheDocument();

    await user.click(control);
    expect(control).not.toBeChecked();
    // Not saved yet: it can be taken back, and nothing is paused.
    expect(control).toBeEnabled();
    expect(screen.queryByText(PAUSED)).not.toBeInTheDocument();

    await user.click(save());
    expect(await screen.findByText(PAUSED)).toBeInTheDocument();
    expect(api.patch).toHaveBeenCalledWith("/settings/mcp", { enabled: false });
    expect(control).toBeDisabled();
  });

  it("cannot be turned on without SSO", async () => {
    const control = await renderMcp(false, false);
    expect(control).toBeDisabled();
    expect(control).not.toBeChecked();
  });

  it("resumes the connections once it is saved as on", async () => {
    const user = userEvent.setup();
    const control = await renderMcp(false, true);
    expect(screen.getByText(PAUSED)).toBeInTheDocument();

    await user.click(control);
    expect(screen.getByText(PAUSED)).toBeInTheDocument();
    await user.click(save());

    await waitFor(() => expect(screen.queryByText(PAUSED)).not.toBeInTheDocument());
    expect(api.patch).toHaveBeenCalledWith("/settings/mcp", { enabled: true });
  });

  it("keeps the connections paused when saving fails", async () => {
    const user = userEvent.setup();
    const control = await renderMcp(false, true);
    vi.mocked(api.patch).mockRejectedValue(new Error("Gateway timeout"));

    await user.click(control);
    await user.click(save());

    expect(await screen.findByText("Gateway timeout")).toBeInTheDocument();
    expect(screen.getByText(PAUSED)).toBeInTheDocument();
  });

  it.each([true, false])("explains what off does, whatever its position (%s)", async (enabled) => {
    const control = await renderMcp(enabled, true);
    expect(screen.getByText(HELP)).toBeInTheDocument();
    expect(control).toHaveAccessibleDescription(HELP);
  });
});
