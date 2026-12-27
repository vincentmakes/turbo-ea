# AI Features

![AI Settings](../assets/img/en/26_admin_settings_ai.png)

Turbo EA includes AI-powered features that use a **Large Language Model (LLM)** to assist users. All AI features share a single **AI provider configuration** — set up once, use everywhere.

Currently available AI features:

- **Description Suggestions** — Automatically generate card descriptions using web search + LLM
- **Portfolio Insights** — Generate on-demand strategic analysis of the application portfolio

All features are **optional** and **fully admin-controlled**. They can run entirely on your own infrastructure using a local Ollama instance, or connect to commercial LLM providers.

---

## How It Works

The AI suggestion pipeline has two steps:

1. **Web search** — Turbo EA queries a search provider (DuckDuckGo, Google Custom Search, or SearXNG) using the card's name and type as context. For example, an Application card named "SAP S/4HANA" generates a search for "SAP S/4HANA software application".

2. **LLM extraction** — The search results are sent to the configured LLM along with a type-aware system prompt. The model produces a description, a confidence score (0–100%), and lists the sources it used.

The result is displayed to the user with:

- An **editable description** they can review and modify before applying
- A **confidence badge** showing how reliable the suggestion is
- **Source links** so the user can verify the information

---

## Supported LLM Providers

| Provider | Type | Configuration |
|----------|------|---------------|
| **Ollama** | Self-hosted | Provider URL (e.g., `http://ollama:11434`) + model name |
| **OpenAI** | Commercial | API key + model name (e.g., `gpt-4o`) |
| **Google Gemini** | Commercial | API key + model name |
| **Azure Hosted OpenAI** | Commercial | API key + Azure endpoint + deployment name + API version (default `2025-01-01`; not used with an endpoint ending in `/openai/v1/`) |
| **OpenRouter** | Commercial | API key + model name |
| **Anthropic Claude** | Commercial | API key + model name |
| **Amazon Bedrock** | Your AWS account | AWS region + model or inference profile ID; IAM role, or an optional access key |

Commercial providers require an API key, which is stored encrypted in the database using Fernet symmetric encryption. Amazon Bedrock is the exception: it authenticates with the IAM role of the container by default, so there is no key to store or rotate.

A stored key is only ever sent to the address it was saved for. When you change the **Provider URL** to another host, or pick another commercial provider, enter the key again. Switching to a provider that needs no key, such as Ollama, forgets the stored one.

### Azure Hosted OpenAI endpoints

Azure shows two different endpoints depending on the page you copy from, and the **Provider URL** accepts either:

- **The resource endpoint**, such as `https://your-resource.openai.azure.com`. Turbo EA calls your deployment with the **API Version** you enter. That is the version of the Azure OpenAI API, such as `2024-10-21`, not the version of the model (`2025-08-07` for GPT-5, for example).
- **The v1 endpoint**, ending in `/openai/v1/`. It takes no API version, so the **API Version** field is switched off. Azure AI Foundry shows only this endpoint for a deployment, and no API version anywhere: paste it as it is.

In both cases **Model** is the name of your deployment.

### OpenAI-compatible servers and gateways

The **OpenAI** provider type also works with any server that speaks the OpenAI Chat Completions API — LM Studio, vLLM, or a gateway in front of them — by entering that server's address as the **Provider URL**.

Turbo EA asks every such provider for a JSON answer (`response_format`) at a low `temperature`. Not every server or model accepts both. When a provider refuses one of them, Turbo EA sends the request again without it and reads the answer from the model's text instead, so there is nothing to configure. **Test Connection** makes the same request a suggestion does and tells you which parameter, if any, the provider refused.

---

## Search Providers

| Provider | Setup | Notes |
|----------|-------|-------|
| **DuckDuckGo** | No configuration needed | Default. Zero-dependency HTML scraping. No API key required. |
| **Google Custom Search** | Requires API key and Custom Search Engine ID | Enter as `API_KEY:CX` in the search URL field. Higher quality results. |
| **SearXNG** | Requires a self-hosted SearXNG instance URL | Privacy-focused meta-search engine. JSON API. |

---

## Setup

### Option A: Bundled Ollama (Docker Compose)

The simplest way to get started. Turbo EA includes an optional Ollama container in its Docker Compose configuration.

**1. Start with the AI profile:**

```bash
docker compose --profile ai up --build -d
```

**2. Enable auto-configuration** by adding these variables to your `.env`:

```dotenv
AI_AUTO_CONFIGURE=true
AI_MODEL=gemma3:4b          # or mistral, llama3:8b, etc.
```

On startup, the backend will:

- Detect the Ollama container
- Save the connection settings to the database
- Pull the configured model if it is not already downloaded (runs in the background, may take a few minutes)

**3. Verify** in the admin UI: go to **Settings > AI Suggestions** and confirm the status shows as connected.

### Option B: External Ollama Instance

If you already run Ollama on a separate server:

1. Go to **Settings > AI Suggestions** in the admin UI.
2. Select **Ollama** as the provider type.
3. Enter the **Provider URL** (e.g., `http://your-server:11434`).
4. Click **Test Connection** — the system will show available models.
5. Select a **model** from the dropdown.
6. Click **Save**.

### Option C: Commercial LLM Provider

1. Go to **Settings > AI Suggestions** in the admin UI.
2. Select your provider (OpenAI, Google Gemini, Azure OpenAI, OpenRouter, or Anthropic Claude). For Amazon Bedrock, see Option D below.
3. Enter your **API key** — it will be encrypted before storage.
4. Enter the **model name** (e.g., `gpt-4o`, `gemini-pro`, `claude-sonnet-4-20250514`).
5. Click **Test Connection** to verify.
6. Click **Save**.


### Option D: Amazon Bedrock

Models run inside your own AWS account, so prompts never leave the account boundary and there is no third-party API key to manage.

**1. Enable model access** in the AWS Bedrock console, under **Model access**, for the region you intend to use. Access is granted per model; some vendors ask for a one-time use-case description.

**2. Grant the permissions.** Turbo EA uses the IAM role of the container (an ECS task role, an EKS service account, or an EC2 instance profile). Attach this policy to it:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "bedrock:InvokeModel",
        "bedrock:InvokeModelWithResponseStream",
        "bedrock:ListFoundationModels",
        "bedrock:ListInferenceProfiles"
      ],
      "Resource": "*"
    }
  ]
}
```

**3. Configure Turbo EA:**

1. Go to **Settings > AI** in the admin UI.
2. Select **Amazon Bedrock** as the provider.
3. Enter the **AWS Region** — for example `eu-central-1`. This field takes a region, not a URL.
4. Leave the **API Key** field empty to use the IAM role. Outside AWS, enter `ACCESS_KEY_ID:SECRET_ACCESS_KEY` instead; it is encrypted before storage like any other provider key.
5. Click **Test Connection**. It lists every model and inference profile the region offers.
6. Pick the **model** from the list and click **Save**.

!!! warning "Newer models need an inference profile ID"
    Recent models — Claude Sonnet 4 among them — cannot be called by their plain model ID. Bedrock answers with a `ValidationException` saying on-demand throughput is not supported. Use the regional **inference profile ID** instead, which carries a geography prefix such as `eu.`, `us.` or `apac.`: `eu.anthropic.claude-sonnet-4-20250514-v1:0`. Test Connection lists the profile IDs first for this reason.
---

## Configuration Options

Once connected, you can fine-tune the AI features in **Settings > AI**. The settings page is split into three sections:

1. **AI Provider** — Shared provider configuration (type, URL, API key, model)
2. **AI Description Suggestions** — Enable/disable description suggestions and choose which card types support them
3. **Portfolio Insights** — Enable/disable AI-driven insights in the portfolio report

### Enable/Disable per Card Type

Not every card type benefits equally from AI suggestions. You can enable or disable AI for each type individually. For example, you might enable it for Application and IT Component cards but disable it for Organization cards where descriptions are company-specific.

Leaving **every** card type unchecked is not the same as switching the feature off — it means *no per-type restriction*, so the suggestion button appears on all card types.

### Search Provider

Choose which web search provider to use for gathering context before sending to the LLM. DuckDuckGo works out of the box with no configuration. Google Custom Search and SearXNG require additional setup (see the Search Providers table above).

### Model Selection

For Ollama, the admin UI shows all models currently downloaded on the Ollama instance. For commercial providers, enter the model identifier directly.

---

## Using AI Suggestions

![AI Suggestion Panel on Card Detail](../assets/img/en/27_ai_suggest_panel.png)

Once configured by an admin, users with the `ai.suggest` permission (granted to Admin, BPM Admin, and Member roles by default) will see a sparkle button on card detail pages and in the create card dialog.

The description is written in the language the user has chosen for Turbo EA. Product, vendor and technology names are kept as they are.

### On an Existing Card

1. Open any card's detail view.
2. Click the **sparkle button** (visible next to the description section when AI is enabled for that card type).
3. Wait a few seconds for the web search and LLM processing.
4. Review the suggestion: read the generated description, check the confidence score, and verify the source links.
5. **Edit** the text if needed — the suggestion is fully editable before applying.
6. Click **Apply** to set the description, or **Dismiss** to discard it.

If the save is refused, the panel stays open with the reason and your edited text, so you can try again. If the AI finds nothing to suggest, the panel says so; dismiss it to try again.

### When Creating a New Card

1. Open the **Create Card** dialog.
2. After entering the card name, the AI suggest button becomes available.
3. Click it to pre-fill the description before saving.

### Application-specific Suggestions

For **Application** cards, the AI can also suggest additional fields when it finds evidence in web search results:

- **Commercial Application** — toggled on if pricing, license information, or sales contact pages are found
- **Hosting Type** — suggested from the Hosting Type options of your Application card type (by default On-Premise, Cloud (SaaS), Cloud (PaaS), Cloud (IaaS) or Hybrid), based on the product's deployment model

These fields are only suggested when the AI finds clear evidence — they are not speculated. The user can review and adjust the values before applying.

The suggestions follow your metamodel. The Hosting Type choices are given to the AI with their labels, and the suggestion is always one of their keys. If an admin has removed one of these fields, changed its type, made it calculated or removed an option, or if the card's subtype hides the field, that suggestion is skipped and the description is still offered. If a suggested value is refused when you apply it, the description is saved on its own and a message says which value could not be saved.

!!! note
    Apart from Application-specific fields, AI suggestions primarily generate the **description** field. Custom fields for other card types are not yet covered.

### Custom EOL Products

The same button appears in the **Create a custom EOL product** and **Edit custom EOL product** dialogs ([EOL Administration](eol.md#custom-eol-products)), once the product has a name. The suggestion is drafted from the product name and its vendor link, with a search for the product's support lifecycle. A custom product is not a card type, so the per-type switch above does not apply: the feature only needs AI suggestions to be enabled and configured, plus the `ai.suggest` permission.

---

## Portfolio Insights

When enabled, the Application Portfolio report displays an **AI Insights** button. Clicking it sends a summary of the current portfolio view — grouping, attribute distributions, and lifecycle data — to the configured LLM, which returns 3–5 actionable insights.

Insights focus on:

- **Concentration risks** — too many applications in one group or state
- **Modernisation opportunities** — based on lifecycle and hosting data
- **Portfolio balance** — diversity across subtypes, groups, and attributes
- **Lifecycle concerns** — applications nearing end-of-life
- **Cost or complexity drivers** — based on attribute distributions

The insights panel is collapsible and can be regenerated at any time to reflect changes in filters or grouping.

### Enabling Portfolio Insights

1. Go to **Settings > AI > Portfolio Insights**.
2. Toggle **Portfolio insights** on.
3. Click **Save**.

!!! note
    Portfolio insights require the AI provider to be configured first. The feature uses the same provider and model as description suggestions.

---

## Permissions

| Role | Access |
|------|--------|
| **Admin** | Full access: configure AI settings, use suggestions, and generate portfolio insights |
| **BPM Admin** | Use suggestions and generate portfolio insights |
| **Member** | Use suggestions and generate portfolio insights |
| **Viewer** | No access to AI features |

Two permission keys control AI access:

- `ai.suggest` — Controls access to AI description suggestions
- `ai.portfolio_insights` — Controls access to AI portfolio insights

Custom roles can be granted these permissions through the Roles administration page.

---

## Privacy and Security

- **Self-hosted option**: When using Ollama, all AI processing happens on your own infrastructure. No data leaves your network.
- **Encrypted API keys**: Commercial provider API keys are encrypted with Fernet symmetric encryption before being stored in the database.
- **Search-only context**: The LLM receives web search results and the card's name/type — not your internal card data, relationships, or other sensitive metadata.
- **User control**: Every suggestion must be reviewed and explicitly applied by a user. AI never modifies cards automatically.
- **Your own AWS account**: With Amazon Bedrock, inference runs inside your AWS account. Prompts stay within the account boundary and are governed by your own service control policies.

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| AI suggest button not visible | Check that AI is enabled for the card type in Settings > AI Suggestions, and that the user has the `ai.suggest` permission. |
| "AI not configured" status | Go to Settings > AI Suggestions and complete the provider setup. Click Test Connection to verify. |
| Model not appearing in dropdown | For Ollama: ensure the model is downloaded (`ollama pull model-name`). For commercial providers: enter the model name manually. |
| Slow suggestions | LLM inference speed depends on hardware (for Ollama) or network latency (for commercial providers). Smaller models like `gemma3:4b` are faster than larger ones. |
| Low confidence scores | The LLM may not find enough relevant information via web search. Try a more specific card name, or consider using Google Custom Search for better results. |
| Apply saves the description but says the other values could not be saved | The card type no longer accepts one of the suggested values, for example because a Hosting Type option was removed in the metamodel. The description is saved; set the other fields by hand. |
| Connection test fails | Verify the provider URL is reachable from the backend container. For Docker setups, ensure both containers are on the same network. |
| "The AI provider rejected the request" | The provider was reached but refused the request, and the message carries its reason (with a 401 or 403, check the API key and the model access instead). Correct the model name or the provider setting it names, then click Test Connection: it sends the same request a suggestion does, so it now fails or passes the same way. |
| Bedrock returns "AccessDeniedException" | Two different causes: the IAM role is missing the `bedrock:InvokeModel` permission, or model access has not been enabled for that model in the Bedrock console. Check both. |
| Bedrock says on-demand throughput is not supported | The model is only reachable through a regional inference profile. Run Test Connection and pick an ID prefixed `eu.`, `us.` or `apac.`. |
| Test Connection says the provider does not accept `response_format` or `temperature` | Nothing to fix: the provider is working. Turbo EA leaves that parameter out of every request to it. Without `response_format` the answer depends on the model following the instruction to reply in JSON, so if suggestions come back empty, try a more capable model. |
| Azure Test Connection answers 404 | Azure answers 404 for three different mistakes. "Deployment not found" means the **Model** field does not match a deployment name. Otherwise the message names the path that was called: check that the **Provider URL** is your resource endpoint or ends in `/openai/v1/`, and that **API Version** holds an Azure OpenAI API version rather than the version of the model. If your portal shows no API version, use the endpoint ending in `/openai/v1/`, which needs none. |
| OpenAI refuses a model with 403 | The key is valid, but the OpenAI project may not call that model. Test Connection sends a short request to the configured model and shows OpenAI's own reason. Grant the project access to the model (or complete organization verification) in the OpenAI dashboard, or pick another model. |

---

## Environment Variables

These environment variables provide initial AI configuration. Once saved through the admin UI, the database settings take precedence.

| Variable | Default | Description |
|----------|---------|-------------|
| `AI_PROVIDER_URL` | *(empty)* | Ollama-compatible LLM provider URL |
| `AI_MODEL` | *(empty)* | LLM model name (e.g., `gemma3:4b`, `mistral`) |
| `AI_SEARCH_PROVIDER` | `duckduckgo` | Web search provider: `duckduckgo`, `google`, or `searxng` |
| `AI_SEARCH_URL` | *(empty)* | Search provider URL or API credentials |
| `AI_AUTO_CONFIGURE` | `false` | Auto-enable AI on startup if provider is reachable |
