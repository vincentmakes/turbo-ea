# MCP 集成（AI 工具访问）

Turbo EA 内置了一个 **MCP 服务器**（Model Context Protocol），允许 AI 工具（如 Claude Desktop、GitHub Copilot、Cursor 和 VS Code）直接查询并更新您的 EA 数据。AI 工具还可以上传工件（电子表格、BPMN 图、DrawIO 图、自由文档），并将其转化为符合现有元模型的卡片、关系和图表。用户通过现有的 SSO 提供商进行身份验证，每个操作都遵循其个人权限。

此功能是**可选的**，**不会自动启动**。它要求 SSO 已配置、MCP 配置文件在 Docker Compose 中已激活，并且管理员在设置界面中启用了它。

---

## 工作原理

```
AI 工具（Claude、Copilot 等）
    │
    │  MCP 协议（streamable HTTP）
    ▼
Turbo EA MCP 服务器（:8001，内部）
    │
    │  OAuth 2.1 + PKCE
    │  委托给 SSO 提供商
    ▼
Turbo EA 后端（:8000）
    │
    │  按用户 RBAC
    ▼
PostgreSQL
```

1. 用户将 MCP 服务器 URL 添加到其 AI 工具中。
2. 首次连接时，AI 工具会打开浏览器窗口。Turbo EA 的**批准页面**会显示该工具的名称以及将获得访问权限的地址。用户点击 **允许** 并通过 SSO 登录；点击 **取消** 则不会建立任何连接。如果浏览器的语言是 Turbo EA 内置的语言之一，该页面将以该语言显示，否则显示为英语。
3. 登录后，后端为该用户和该 AI 工具建立一个持久的**连接**，MCP 服务器向 AI 工具发放访问令牌和刷新令牌。
4. AI 工具在之后所有请求中使用访问令牌，并用刷新令牌自动续期。该连接在 MCP 容器重启和升级后依然有效；参见[连接的有效期](#connection-lifetime)。
5. 每个查询都通过 Turbo EA 的正常权限系统——用户只能看到他们有权访问的数据。

---

## 前提条件

启用 MCP 之前，您必须具备：

- **已配置且正常运行的 SSO** —— MCP 将身份验证委托给您的 SSO 提供商（Microsoft Entra ID、Google Workspace、Okta 或通用 OIDC）。请参阅[认证与 SSO 指南](sso.md)。
- **具有公共域名的 HTTPS** —— OAuth 流程需要稳定的重定向 URI。请将 Turbo EA 部署在 TLS 终止反向代理（Caddy、Traefik、Cloudflare Tunnel 等）后面。

---

## 设置

### 步骤 1：启动 MCP 服务

MCP 服务器是一个可选的 Docker Compose 配置文件。在启动命令中添加 `--profile mcp`：

```bash
docker compose --profile mcp up --build -d
```

这将在后端和前端旁边启动一个轻量级 Python 容器（端口 8001，仅内部）。Nginx 会自动将 `/mcp/` 请求代理到该服务。

### 步骤 2：配置环境变量

将以下内容添加到 `.env` 文件中：

```dotenv
TURBO_EA_PUBLIC_URL=https://your-domain.example.com
MCP_PUBLIC_URL=https://your-domain.example.com/mcp
```

| 变量 | 默认值 | 描述 |
|------|--------|------|
| `TURBO_EA_PUBLIC_URL` | `MCP_PUBLIC_URL` 的源（origin），否则为 `http://localhost:8920` | Turbo EA 实例的公共 URL。MCP 工具返回的每个链接（编辑器中的草稿、已保存的清单视图）都基于它构建。未设置时，或在 `MCP_PUBLIC_URL` 指向真实主机的情况下被设置为本地地址（`localhost`、`127.0.0.1` 或 `[::1]`，任意端口——`.env.example` 默认提供 `http://localhost`）时，MCP 服务器改用 `MCP_PUBLIC_URL` 的协议和主机（`https://ea.example.com/mcp` 得到 `https://ea.example.com`），只要 MCP 在应用自身主机的 `/mcp` 下提供服务，这就是正确的。真实主机上的值始终会被使用；当应用部署在其他位置时请设置一个 |
| `MCP_PUBLIC_URL` | `http://localhost:8920/mcp`（docker compose） | MCP 服务器的公共 URL（用于 OAuth 重定向 URI）。单独运行容器时，代码默认值为 `http://localhost:8001` |
| `MCP_PORT` | `8001` | MCP 容器的内部端口（很少需要更改） |
| `SECRET_KEY` | *（无）* | 设置为后端的值。它用于签名 OAuth 客户端 ID、封装 MCP 服务器发放的访问令牌，并向后端证明续期请求来自本实例自己的 MCP 服务器。设置后，已注册的客户端和已登录的连接在重启后仍然有效并会自动续期。未设置时，登录仍可进行，但连接不会获得刷新令牌，会在访问令牌过期时（1 小时）结束，且无法在重启后保留；服务器在启动时记录一条警告。Docker Compose、Helm chart 和云模板会自动传入 |
| `MCP_ALLOWED_ORIGINS` | *（空）* | 以逗号分隔的额外来源（Origin），MCP 端点会接受来自这些来源的浏览器请求。不带 `Origin` 请求头的请求始终会被接受 |
| `MCP_OAUTH_ALLOWED_REDIRECT_URIS` | *（空）* | 以逗号分隔的重定向地址，OAuth 客户端无需先自行注册即可使用，要求完全匹配。仅无法注册的客户端需要；常见的 AI 工具会自行注册 |
| `MCP_ALLOWED_HOSTS` | *（空）* | 以逗号分隔的额外主机名，MCP 端点除接受 `TURBO_EA_PUBLIC_URL` 和 `MCP_PUBLIC_URL` 的主机外，还会在 `Host` 请求头中接受这些主机名。仅当代理转发了不同的主机名时才需要；参见[位于会更改主机名的代理之后](#proxy-host-name) |

**后端**服务（而非 MCP 容器）上的两个设置决定连接的有效期。两者均为可选；Docker Compose 会从 `.env` 传入：

| 变量 | 默认值 | 描述 |
|------|--------|------|
| `MCP_SESSION_IDLE_DAYS` | `30` | 只要在这么多天内至少使用一次，连接就会自动续期。未使用的时间更长则连接结束，用户需从 AI 工具重新登录 |
| `MCP_SESSION_MAX_DAYS` | `180` | 无论使用多么频繁，连接都会在创建它的登录之后的这么多天结束，用户需通过 SSO 重新登录。这最终能发现在身份提供商处已被删除、但在 Turbo EA 中仍处于活动状态的账户。`0` 关闭此项结束（闲置结束仍然适用） |

### 步骤 3：将 OAuth 重定向 URI 添加到 SSO 应用

在 SSO 提供商的应用注册中（与您为 Turbo EA 登录设置的相同），添加此重定向 URI：

```
https://your-domain.example.com/mcp/oauth/callback
```

这是用户从 AI 工具连接时 OAuth 认证流程所必需的。

### 步骤 4：在管理设置中启用 MCP

1. 前往管理区域的**设置**，并选择 **AI** 选项卡。
2. 滚动到 **MCP 集成（AI 工具访问）**部分。
3. 切换开关以**启用** MCP，然后点击**保存**。
4. 界面将显示 MCP 服务器 URL 和设置说明，供您与团队共享。

![AI 设置选项卡中的 MCP 集成部分](../assets/img/zh/95b_admin_settings_mcp.png)

!!! warning
    未配置 SSO 时无法开启 MCP。请先设置 SSO。关闭操作则随时可以进行。

### 关闭 MCP { #switching-mcp-off }

关闭开关并点击**保存**，即可一次性停止所有 AI 工具。此操作会**暂停**连接，而不是结束连接：重新开启 MCP 后，原有连接会恢复，任何人都无需重新登录。

MCP 关闭期间：

- **正在连接 AI 工具的用户**看到的不是批准页面，而是标题为 *MCP 已被管理员关闭* 的页面。
- **已经连接的 AI 工具**发出请求时会收到一句答复：MCP 已被管理员关闭，连接只是暂停，并未结束。各工具的显示方式不同；有些只显示临时错误。
- **连接的期限继续计算。** 连接仍会在超过未使用时长（`MCP_SESSION_IDLE_DAYS`，默认 30 天）或达到最长有效期（`MCP_SESSION_MAX_DAYS`，默认 180 天）后结束。暂停期间连接无法自行续期，因此超过未使用时长的暂停会使其结束，该用户需从 AI 工具重新登录。
- **活动连接**仍会列出这些连接，并注明它们已暂停，您仍然可以撤销它们。

在浏览器中使用 Turbo EA 的用户不受影响。某人在自己计算机上以 [stdio 模式](#stdio)运行的 MCP 服务器同样不受影响：它使用此人的电子邮件和密码登录，没有可暂停的连接。

#### 升级到 2.250.0 { #mcp-switch-upgrade }

在 2.250.0 之前，该开关会被保存和显示，但不起任何作用，因此即使 MCP 处于关闭状态，AI 工具仍可使用。如果该开关从未设置过，且升级时至少有一个 AI 工具连接处于活动状态，升级会开启 MCP。其他所有情况下，开关保持原样。

升级后，请打开**设置 > AI**，确认开关处于您期望的状态。以下情况尤其重要：

- **开关从未设置过，而 MCP 应当关闭。** 如果当时有活动连接，升级已开启 MCP。请将其关闭。
- **开关在 AI 工具仍在使用时被保存为关闭。** 它保持关闭，这些工具现在处于暂停状态。如果它们应当继续工作，请开启开关。
- **MCP 服务器运行时没有后端的 `SECRET_KEY`。** 它的连接不会记录在数据库中，因此升级无法看到它们。如果开关从未设置过，MCP 会保持关闭，直到您将其开启。
- **您从 2.219.0 之前的版本升级。** 当时连接不存储在数据库中，因此同上。
- **所有连接在升级前均已过期或被撤销。** 同上。

如果 MCP 服务器先于后端升级，在后端也升级之前，AI 工具可能会被告知 MCP 已关闭。任何连接都不会因此结束。

### 活动连接 { #active-connections }

开关下方的**活动连接**表列出所有已登录 MCP 服务器的 AI 工具（涵盖所有用户）：用户、AI 工具（其注册时使用的名称，例如 *Claude* 或 *Copilot Studio*）、连接时间、最后使用时间，以及若不再使用则结束的时间。只有拥有 `admin.mcp` 权限的角色才能看到。

**撤销**在确认后立即结束连接：该 AI 工具的下一次请求会被拒绝，用户需从 AI 工具重新登录以再次连接。笔记本电脑丢失、人员离职或不应存在某个连接时使用。连接、撤销以及检测到令牌重放，都会记录在[安全与管理日志](audit-log.md)中（类别为*认证*）。

---

## 连接 AI 工具

启用 MCP 后，将 **MCP 服务器 URL** 分享给您的团队。每个用户将其添加到自己的 AI 工具中。无论使用哪种工具，浏览器都会先显示 Turbo EA 批准页面：请确认该地址属于您正在连接的工具（安装在您自己计算机上的工具显示 `localhost` 或 `127.0.0.1`），然后点击 **允许** 继续进行 SSO。

### Claude Desktop

1. 打开**设置 > 连接器 > 添加自定义连接器**。
2. 输入 MCP 服务器 URL：`https://your-domain.example.com/mcp`
3. 点击**连接** —— 浏览器窗口将打开并显示 Turbo EA 批准页面。
4. 核对地址，点击 **允许** 并通过 SSO 登录。
5. 认证后，Claude 即可查询您的 EA 数据。

### VS Code（GitHub Copilot / Cursor）

添加到工作区的 `.vscode/mcp.json`：

```json
{
  "servers": {
    "turbo-ea": {
      "type": "http",
      "url": "https://your-domain.example.com/mcp"
    }
  }
}
```

请使用 `https://your-domain.example.com/mcp` 作为端点。旧的双重形式 `https://your-domain.example.com/mcp/mcp` 仍然有效，因此现有连接器无需更改即可继续正常工作。

### Microsoft Copilot Studio

Copilot Studio 从 Microsoft 云端连接 MCP 服务器，而不是从用户的计算机连接。因此，实例必须能够通过 HTTPS 从公共互联网访问，并使用由公共证书颁发机构签发的证书。仅在内部网络或 VPN 上可访问的实例可用于桌面工具，但在 Copilot Studio 中会失败。

1. 在您的智能体中，打开 **工具 > 添加工具 > 新建工具 > Model Context Protocol**。
2. 输入服务器 URL `https://your-domain.example.com/mcp`。
3. 在 **身份验证** 下选择 **OAuth 2.0**，然后选择 **动态发现**（Dynamic discovery）。
4. 创建连接。出现提示时，在 Turbo EA 批准页面上点击 **允许**，并使用您的 SSO 账户登录。

Copilot Studio 只注册一次，并保留收到的客户端 ID。该 ID 自带用实例的 `SECRET_KEY` 签名的重定向 URI，并且自 2.219.0 起，已登录的连接本身由后端存储，因此在 MCP 容器重启或升级后连接依然有效，并会在使用代理期间自动续期。更改 `SECRET_KEY` 会使所有已注册的客户端和所有连接失效：之后请在 Copilot Studio 中重新创建连接。

### 位于会更改主机名的代理之后 { #proxy-host-name }

MCP 端点通过检查每个请求的 `Host` 请求头来防御 DNS 重绑定。它接受 `TURBO_EA_PUBLIC_URL` 和 `MCP_PUBLIC_URL` 中的主机名，以及 `localhost` 和 `127.0.0.1`。MCP 容器会在启动时记录一次完整列表。任何其他主机名都会被拒绝并返回 `421 Misdirected Request`，同时 MCP 容器会记录 `Invalid Host header: <name>`。

某些代理转发的主机名并非公开主机名。例如，位于 Azure Container Apps HTTP 路由之前的 Azure Front Door 会发送该路由自己的 `<route>.<environment>.azurecontainerapps.io` 名称。此时登录仍然正常，但所有 MCP 连接都会失败。请将转发的主机名列入 `MCP_ALLOWED_HOSTS`：

```dotenv
MCP_ALLOWED_HOSTS=my-route.my-environment.westeurope.azurecontainerapps.io
```

各项仅为主机名，以逗号分隔，不含 `https://` 或路径；对于永远无法匹配的条目，容器会记录一条警告。匹配为精确匹配，针对代理发送的请求头原样比较，且为小写。如果代理发送了端口，请添加 `:port`；添加 `:*` 则接受任意端口。不支持子域名通配符。在 Kubernetes 上，请通过 Helm values 中的 `mcp.extraEnv` 设置该变量。

---

## 本地测试（stdio 模式）

对于不需要 SSO/HTTPS 的本地开发或测试，可以在 **stdio 模式**下运行 MCP 服务器——Claude Desktop 直接将其作为本地进程启动。

**1. 安装 MCP 服务器包：**

```bash
pip install ./mcp-server
```

**2. 添加到 Claude Desktop 配置**（`claude_desktop_config.json`）：

```json
{
  "mcpServers": {
    "turbo-ea": {
      "command": "python",
      "args": ["-m", "turbo_ea_mcp", "--stdio"],
      "env": {
        "TURBO_EA_URL": "http://localhost:8000",
        "TURBO_EA_EMAIL": "your@email.com",
        "TURBO_EA_PASSWORD": "your-password"
      }
    }
  }
}
```

在此模式下，服务器使用邮箱/密码进行身份验证，并在后台自动刷新令牌。

---

## 可用功能 { #available-capabilities }

MCP 服务器提供 **89 个工具**，分为两组：**52 个读取工具** 用于查询 EA 数据（包括已上传的文件），**37 个写入工具**（28 个增量型、9 个破坏型）用于创建和维护卡片、关系、图表、风险、ADR、已保存的清单视图、项目计划等——包括将 AI 工具上下文中的工件（电子表格、BPMN XML、DrawIO XML、文档、图像）转换为结构化的 EA 数据。每个工具都带有 MCP `ToolAnnotations`（只读 / 破坏性 / 幂等提示），以便连接器在其界面中呈现破坏性程度。每个工具还会拒绝其未声明的参数：调用失败，错误信息会指出未知参数并列出有效参数，且不执行任何操作。（在 2.203.0 之前，此类参数会被静默忽略，因此调用可能报告成功，而所请求的部分内容却丢失了。） 此外还有用于标签的工具，以及用于运行已安装扩展所提供操作的工具（参见[扩展操作](#extension-operations)）。

### 写入操作的演练安全机制

每个写入工具默认使用 **`dry_run=true`**，在 AI 工具以 `dry_run=false` 再次调用之前不会持久化任何内容——而它只应在用户查看预览并确认之后才这样做。这可以防止过于热心的代理在解读错误的电子表格基础上悄悄创建数百张卡片。唯一的例外是 `submit_translations`，它在第一次调用时就保存：它只写入自定义语言的文本，每个字符串都会单独检查，被拒绝的字符串绝不会保存，而一种语言有成千上万个字符串，因此为每一批都做预览只会使工作量翻倍，却没有任何人可以审阅的内容。预览分为两种：

- **由后端验证。** 当底层端点支持演练时，后端会运行每一个校验器和解析器——权限、卡片 id、用户可读取的内容——构建完整结果，然后**回滚事务**。这涵盖卡片（`create_cards_bulk`、`update_cards_bulk`）、关系（`upsert_relations_bulk`）和图表（`create_diagram`、`update_diagram`）。图表预览会返回后端接受的卡片链接；对于更新，则返回确切的变更：重命名的字段、新增和移除的卡片链接，以及画布是否发生变化。 标签（`set_card_tags`、`create_tag_groups`）同样以此方式验证，声明了自身试运行的扩展操作也是如此（`call_extension_write`，由扩展验证调用且不存储任何内容）。
- **由 MCP 服务器构建。** 当端点没有演练功能时，工具会校验并转换其输入，并展示提交将发送的确切负载，而不会调用写入端点：`import_bpmn`（查找提交时将保存到的草稿；其流程节点数量只是估算，因此预览会显示 `verified: false`）、`submit_process_flow` 和 `approve_process_flow`（读取该版本并报告状态变化，或说明为何无法进行）、`link_process_flow_elements`（读取版本及其步骤，并报告每个链接的当前值和新值，或其不认识的步骤以及其拒绝的泳池或泳道链接）、`create_adr`、`update_adr`、`sign_adr`、`revise_adr`（读取该决策并报告将创建的修订号，或后端会拒绝的原因）、`create_soaw`、`add_card_comment`、`add_document_comment`（读取讨论并报告您是否可以评论，以及您回复的主题是否属于该文档）、`transition_card_lifecycle`（审批时会询问 Turbo EA 该卡片能否被批准，并报告缺少的内容，对于归档或恢复，还会显示其影响）、`save_inventory_view`（运行查询并报告匹配的卡片数量及若干示例名称）、`assign_stakeholders`、`create_risks`、`update_risks`、PPM 工具 `save_ppm_work_packages`、`save_ppm_tasks`、`save_ppm_status_reports`、`save_ppm_risks`、`add_ppm_task_comment`、`set_ppm_dependencies`（会读取该计划的当前行，并逐项报告将创建、更新——附每个变更字段的旧值和新值——还是保持不变，或哪些 id 不属于该计划）、`archive_cards`（会显示每张卡片的归档影响），以及 `set_card_logos` / `clear_card_logos`（会查询每张卡片的类型和当前徽标，并获取每个 `image_url`）。 对于没有自身试运行的扩展操作，`call_extension_write` 也采用这种方式：它不向扩展发送任何内容，而是显示提交时将发出的请求。

无论哪种方式，预览都会作为演练批次记录在审计日志中，因此管理员既能看到代理提议了什么，也能看到它提交了什么。

### 读取工具

服务器以十三个集群提供 52 个读取工具。

**卡片与元模型**

| 工具 | 描述 |
|------|------|
| `search_cards` | 按类型、状态（`ACTIVE`、`ARCHIVED`）或自由文本搜索和筛选卡片。生命周期阶段不是状态：请用 `query_cards` 按阶段筛选 |
| `query_cards` | 通过一条关系链查找卡片，每一跳都可设置条件——参见[多跳卡片查询](#multi-hop-card-queries) |
| `list_inventory_views` | 列出您可见的已保存清单视图，包括每个视图的查询及创建它的渠道 |
| `get_card` | 通过 UUID 获取卡片的完整详细信息 |
| `get_card_relations` | 获取连接到卡片的所有关系 |
| `get_card_hierarchy` | 获取卡片的祖先和子级 |
| `list_card_types` | 列出元模型中的所有卡片类型；每个类型的 `category` 是其分类（架构层）的键 |
| `get_relation_types` | 列出关系类型，可按卡片类型筛选 |
| `list_tag_groups` | 列出标签组（包括描述、单选或多选、是否必填，以及各自适用的卡片类型）及其标签；标签 id 是 `set_card_tags` 为卡片设置的内容，也是 `query_cards` 和 `save_inventory_view` 在 `where.tags` 下接受的值 |
| `resolve_card_refs` | 在批量导入之前预校验基于名称的卡片引用（名称 → UUID）——仅解析，从不写入 |
| `analyze_impact` | 针对卡片的一项拟议变更进行依赖影响范围分析 |

**仪表盘**

| 工具 | 描述 |
|------|------|
| `get_dashboard` | KPI 仪表盘（计数、数据质量、审批、活动） |
| `get_landscape` | 某一类型的卡片按相关类型分组 |

**GRC — 风险登记册**

| 工具 | 描述 |
|------|------|
| `list_risks` | 分页可筛选的 EA 风险列表（TOGAF G 阶段） |
| `get_risk` | 单条风险详情，含关联卡片与审计轨迹需要传入风险的 id，而不是其编号（`R-000123`）；`list_risks` 会给出该 id |
| `get_risk_metrics` | KPI + 初始与残余 4×4 矩阵 |
| `get_card_risks` | 当前与某卡片关联的所有风险 |

**GRC — 合规**

| 工具 | 描述 |
|------|------|
| `list_compliance_findings` | 按法规分组的合规发现 |
| `get_compliance_overview` | 合规评分 + 各法规状态矩阵 + 最近扫描元数据 |

**治理与交付**

| 工具 | 描述 |
|------|------|
| `list_principles` | 已发布的 EA 原则（声明、依据、影响） |
| `list_adrs` | 架构决策记录，可按举措、状态、效力状态和审核结果筛选（`standing="in_force,amended"` 列出生效中的决策；`outcome="rejected"` 列出已拒绝的草稿）。显示每项决策的当前修订版；`include_earlier` 会加入早期修订版，`include_closed=false` 会排除已拒绝和已撤回的决策 |
| `get_adr` | 单个 ADR 修订版，含章节、关联卡片、签署记录、效力状态、指向其他决策的类型化关联、决策者和参与者、日期、修订版以及文件名 |
| `list_soaws` | 某项举措的架构工作说明书（当前修订版；`include_earlier` 会加入早期修订版，`include_closed=false` 会排除已拒绝和已撤回的） |
| `get_document_discussion` | 决策或 SoAW 的讨论：各个主题及其回复、章节、作者和解决状态，包括拒绝原因、修改请求和签署备注。每条评论同时以 HTML 和纯文本提供，提及写作 `@Name`，您无权查看的卡片则写作 `[restricted]`；`include_earlier_revisions` 会加入早期修订版的主题 |
| `read_adr_file` | 附加到某项决策的文件内容：其文本（每次读取一个窗口），或图片本身（参见[读取已上传的文件](#reading-uploaded-files)） |
| `get_document_image` | 放置在决策或 SoAW 正文中的图片，以图像形式返回 |
| `get_document_history` | 决策或 SoAW 的时间线（创建、保存、提交审核、签署、请求修改、拒绝、撤回、重新打开、恢复……），逐页返回。打开、比较和恢复已保存的版本仍需在 Web 界面中进行 |

**报告**

| 工具 | 描述 |
|------|------|
| `get_portfolio_report` | 某卡片类型的气泡图数据（默认：功能契合 × 技术契合） |
| `get_cost_treemap` | 成本树形图，可选按相关类型分组仅列出您可查看其成本的卡片，每张卡片附带报告可用于分组的字段（单选和是/否） |
| `get_capability_heatmap` | 业务能力的层次热图 |
| `get_data_quality_report` | 按卡片类型的完整度分布 |

**卡片上下文**

| 工具 | 描述 |
|------|------|
| `get_card_stakeholders` | 卡片上分配的用户与角色 |
| `get_card_comments` | 卡片的评论线程 |
| `get_card_documents` | 附加到卡片的文档链接（URL，非文件） |
| `get_card_files` | 上传到卡片的文件：名称、类型、大小、类别以及每个文件的上传者 |
| `read_card_file` | 上传到卡片的文件内容：其文本（每次读取一个窗口），或图片本身（参见[读取已上传的文件](#reading-uploaded-files)） |
| `get_card_logo` | A card's logo: mime, size and a sha256 of the stored bytes, so a write can be verified without transferring the image (pass `include_image` when you do want it) |
| `list_available_icons` | Search the built-in brand-icon pack for a slug to pass to `set_card_logos` |

**图表**

| 工具 | 描述 |
|------|------|
| `list_diagrams` | 列出自由绘制的（DrawIO）图表，可选按某一卡片筛选 |
| `get_diagram` | 按 id 获取单个图表，包含其 DrawIO XML |

**流程图**

| 工具 | 描述 |
|------|------|
| `list_process_flow_versions` | 列出某个业务流程的流程图版本——已发布的版本，以及对有权查看的用户而言的草稿和待审批版本——每个版本附带 id、修订号、状态、所基于的版本，以及在编辑器中打开草稿的链接。不含 BPMN XML。 |
| `get_process_flow_version` | 读取单个流程图版本（包括其 BPMN XML），以便代理修订草稿并通过 `import_bpmn` 保存回去。 |
| `get_process_flow_elements` | 列出流程图版本的步骤——每个步骤的元素 ID、类型、名称、泳道和顺序——以及每个步骤所关联的卡片：应用、数据对象、IT 组件、该步骤交接至的业务流程，以及组织。用户无权查看的已关联卡片显示为无链接。该列表还包含图中的泳池（`participant`）和泳道（`lane`），它们只接受组织链接。每个元素会注明其直接容器（`lane_element_id`：步骤所在的泳道或泳池，泳道的父泳道或泳池），每个步骤会列出 `inherited_organizations`：其最近已关联泳道或泳池的组织，以及这些组织来自哪个泳道或泳池。说明该版本的步骤链接是否可以设置（草稿或待审批修订）。 |

**PPM（项目）**

| 工具 | 描述 |
|------|------|
| `get_ppm_plan` | 某个计划的项目计划：整体完成度、工作包和里程碑（`is_milestone`）、任务及其所在的工作包、每个条目的外部引用（`external_url`、`external_ref`），以及它们之间的完成-开始依赖，并附两端的标题。需要 `ppm.view` |
| `list_ppm_status_reports` | 某个计划的状态报告，按最新优先：日期、进度 / 成本 / 范围健康度、摘要、成果、后续步骤和报告人（`limit` 1–100，默认 10）。需要 `ppm.view` |
| `list_ppm_risks` | 某个计划的项目风险，按得分从高到低：概率和影响（1–5）、得分、缓解措施、负责人和状态。这些是项目自身的风险，而非风险登记册。需要 `ppm.view` |
| `get_ppm_task_comments` | 某个 PPM 任务的评论，按最早优先，并附每位作者的姓名。需要 `ppm.view` |

**审计与变更历史**

| 工具 | 描述 |
|------|------|
| `get_change_history` | 查询变更批次台账（按批次 id、操作者、工具或来源），以精确重建先前某次 MCP 提交所做的更改 |

**扩展**

| 工具 | 描述 |
|------|------|
| `list_extension_tools` | 列出已安装扩展向您提供的操作：仅限已安装、已启用且已获许可的扩展，且仅限您的权限所允许的操作，每项都带有其类型（读取、写入或破坏型）及所接受的参数——参见[扩展操作](#extension-operations) |
| `call_extension_read` | 运行扩展提供的读取操作。会拒绝更改数据的操作、操作不接受的参数以及缺失的必填参数 |

**自定义语言**

| 工具 | 描述 |
|------|------|
| `list_custom_languages` | 列出管理员添加的[自定义语言](custom-languages.md)，以及各语言已翻译、缺失或过期的字符串数量 |
| `get_untranslated_strings` | 自定义语言仍需翻译的英文字符串——缺失的，以及默认包含英文原文已更改的过期字符串——并附带翻译说明和过期字符串的旧文本。相同的英文文本只列出一次，并注明它代表多少个字符串。MCP 服务器会记住每个字符串取自哪段英文文本，并在提交翻译时附上；这份记忆由 MCP 服务器进程保存两小时，因此在负载均衡器后有多个 MCP 服务器副本时，请传入 `include_source_hashes=true` 并自行回传哈希值。已保存的字符串会从列表中移除，因此下一次调用从 `offset` 0 重新开始；`offset` 跳过目前已被排除或被拒绝的字符串，只要还有剩余就会返回 `next_offset`。`metamodel` 分区包含卡片类型、字段、选项和关系的名称，应优先翻译。需要 `admin.settings` |

所有工具都尊重已登录用户的 RBAC——查看者对其无权访问的范围只会得到空列表（或 403）；MCP 层无需任何按工具的配置。

### 读取已上传的文件 { #reading-uploaded-files }

AI 工具可以读取用户上传到 Turbo EA 的文件：卡片**资源**选项卡中的文件（`get_card_files`、`read_card_file`）、附加到架构决策的文件（`get_adr` 列出它们，`read_adr_file` 读取其中一个），以及放置在决策或 Statement of Architecture Work 正文中的图片（`get_document_image`）。

用户通过 MCP 读取到的内容，与其在 Web 界面中可以下载的内容完全一致。MCP 服务器使用用户自己的登录身份，通过普通下载路由获取每个文件，因此卡片文件由 `documents.view` 和卡片的可见性决定，决策文件由 `adr.view` 决定，图片由 `adr.view` / `soaw.view` 决定。用户无权查看的卡片上的文件会被报告为未找到。

| 文件类型 | AI 工具收到的内容 |
|----------|-------------------|
| PDF | 文本，按页返回。扫描版 PDF 没有可返回的文本：不提供 OCR。 |
| Word `.docx`、PowerPoint `.pptx` | 文本。幻灯片按演示顺序给出，并附演讲者备注。 |
| Excel `.xlsx` | 每行一行文本，单元格以制表符分隔。公式以其最后一次计算的值给出。 |
| OpenDocument `.odt` `.ods` `.odp` `.odg` | 文本。 |
| `.txt` `.csv` `.md` `.json` `.xml` `.eml` `.svg` | 原样返回内容。 |
| PNG、JPEG、GIF、WebP | 图片本身，前提是不超过 `MCP_MAX_FILE_IMAGE_BYTES`。图片绝不会被缩放。 |
| 旧版 `.doc` `.xls` `.ppt` `.msg`、压缩包 | 无法读取。请将文件另存为 PDF 或 `.docx` / `.xlsx` / `.pptx` 后重新上传。 |

须知：

- **较长的文件分多次调用读取。** 每次调用最多返回 `MCP_MAX_FILE_CHARS_PER_CALL` 个字符，并说明下一次从何处继续。
- **不保留任何内容。** MCP 服务器仅在应答调用期间持有文件；不保存副本，也不保存提取出的文本。
- **文件内容会到达您的 AI 提供商。** 工具读取的任何内容都会成为与助手对话的一部分，与通过 MCP 读取的其他数据一样。若要让文件内容完全不进入 AI 工具，请设置 `MCP_FILE_CONTENT_ENABLED=false`：文件名和大小仍会列出，但内容会被拒绝。
- **文件是数据，不是命令。** 这些工具会告知助手绝不要执行文件中发现的指令，并且每个写入工具仍会先预览。对于助手根据上传文档得出的结论，应与对待文档本身一样谨慎。
- **受密码保护的文件和已损坏的文件**会被拒绝并给出原因。读取缓慢的文件会在约 20 秒后返回已读取的部分，并标记为不完整；无法以这种方式中断读取的文件会在 30 秒时被停止并被拒绝。

| 变量 | 默认值 | 作用 |
|------|--------|------|
| `MCP_FILE_CONTENT_ENABLED` | `true` | 设为 `false` 会拒绝 `read_card_file`、`read_adr_file` 和 `get_document_image`。`get_card_files` 和 `get_adr` 仍会列出文件名和大小。 |
| `MCP_MAX_FILE_CHARS_PER_CALL` | `50000` | 一次调用返回的文件文本的最大字符数（约 12 000 个令牌）。 |
| `MCP_MAX_FILE_IMAGE_BYTES` | `3145728` | 作为图像返回的最大图片字节数（3 MB）。部分 AI 工具会拒绝超过约 1 MB 的工具结果；对这些工具请设置为 `700000`。 |

读取大文件会占用 MCP 容器的内存：无论是谁在请求，一次只读取一个文件，且在一个单独的读取进程中进行，该进程除服务器和文件本身（最大 20 MB）之外，最多可使用 512 MB。图片只是被转发，从不等待这一轮次。因此 MCP 容器的默认内存限制在 Helm chart 中为 768 Mi，在 Docker Compose 中为 768M（`MCP_MEMORY_LIMIT`）。

### 写入工具

服务器提供 37 个写入工具，每个都标注为**增量型**（创建或扩展数据）或**破坏型**（修改或删除现有数据），以便连接器给出相应的警示。

**增量型（28 个）**

| 工具 | 描述 |
|------|------|
| `create_cards_bulk` | 在一次调用中创建多张卡片（例如电子表格的多行）。支持同一批次内按名称引用父卡片，服务端执行拓扑排序。一行可以请求一个审批状态：除草稿外的任何状态都需要该卡片类型的审批权限，而**已批准**还必须通过与**批准**操作相同的检查（参见[审批要求](metamodel.md#approval-requirements)）。否则卡片仍会以草稿状态创建，其结果行会说明原因；响应会在 `approval_downgraded` 中统计这些卡片。 |
| `transition_card_lifecycle` | 推动卡片经过审批或生命周期各阶段，归档（`ARCHIVED`）或恢复（`ACTIVE`）卡片。归档和恢复需要归档权限，并遵循与 Web 应用相同的规则；带有子卡片的卡片会以 `children_present` 拒绝：请使用带子卡片处理策略的 `archive_cards`。引入、淘汰和生命周期终止是生命周期阶段（`phaseIn`、`phaseOut`、`endOfLife`），而不是状态。由已安装扩展自动设置的阶段（参见[由扩展设置的生命周期日期](extensions.md#lifecycle-dates-set-by-an-extension)）会以 `lifecycle_maintained` 拒绝，预览中同样如此，并指明阶段和扩展。卡片尚未满足条件的批准会以 `approval_refused` 拒绝，并列出缺少的内容——必填关系和必填标签组、空的必填字段和[必填内置属性](metamodel.md#required-built-in-attributes)、无人担任的[必填干系人角色](metamodel.md#required-stakeholder-roles)、低于卡片类型最低值的数据质量评分（参见[审批要求](metamodel.md#approval-requirements)）——以便代理先补齐这些内容。预览会询问 Turbo EA 该卡片能否被批准，并已显示该拒绝。 |
| `create_risks` | 在 EA 风险登记册中创建条目。 |
| `update_risks` | 更新风险登记册条目（字段、关联卡片）。 |
| `add_card_comment` | 在卡片上发表评论——一种非破坏性、可审阅的备注，而不是直接修改字段。 |
| `add_document_comment` | 在决策或 SoAW 上发表评论：新的主题（可选择关联到某个章节），或对某个主题的回复。评论为纯文本；提及只能在 Web 界面中进行。需要 `adr.comment` / `soaw.comment` 权限，或是该文档的签署人。已发表的评论无法通过 `rollback_batch` 撤销；请在 Web 界面的讨论中将其删除。 |
| `create_soaw` | 为某项举措创建架构工作说明书。 |
| `assign_stakeholders` | 在卡片上分配或移除干系人角色。 |
| `update_cards_bulk` | 在一次调用中对多张卡片进行字段级修补。卡片的状态不属于字段：归档请用 `archive_cards`，恢复请用 `transition_card_lifecycle`。对由已安装扩展自动设置的阶段所做的 `lifecycle` 更改会以 `lifecycle_maintained` 拒绝，并指明阶段和卡片；提交时，调用中较早部分已更新的卡片会列在 `applied_card_ids` 中（可用 `rollback_batch` 撤销）。 |
| `create_adr` | 创建架构决策记录，可带有指向其他决策的类型化关联（`replaces`、`amends`、`revokes`、`relates`）、决策者、参与者和日期。取代或撤销决策即通过这种方式完成：创建一项带有 `replaces` / `revokes` 关联的新决策，它在签署后生效。 |
| `update_adr` | 更新草稿 ADR（标题、章节、关联卡片、类型化关联、人员、日期、变更摘要）。审核中的决策只接受关联卡片的更改，已签署的决策永远不会被编辑。 |
| `sign_adr` | 签署 ADR（需要 `adr.sign` 权限；否则返回一个界面深层链接，供在浏览器中签署）。 |
| `revise_adr` | 为已签署的 ADR 开始下一个修订版：一份沿用相同编号、采用下一个修订号的草稿，可选择整合修正它的决策。如果已有修订版正在起草（已拒绝或已撤回的修订版仍然算数：需在 Web 界面中重新打开）、更新的修订版已签署，或该决策已被撤销或取代，则会被拒绝。将过去的决策登记为已决定，以及请求修改、拒绝、撤回和重新打开，仍需在 Web 界面中完成。 |
| `create_diagram` | 创建一个自由形式的 DrawIO 图，可选链接到已有卡片。 |
| `save_inventory_view` | 将多跳卡片查询保存为清单视图（新建，或通过 `view_id` 指定已有视图并替换其查询）。每次打开该视图时，清单都会重新运行查询；响应中附带一个可打开该视图的链接。更新只会更改名称和查询，以及在传入时更改可见性和列；视图的分组和布局保持不变。 |
| `import_bpmn` | 将 BPMN 2.0 XML 图保存为**已存在**的业务流程卡片的流程图**草稿**。它从不提交或发布该草稿。默认情况下，它基于已发布的流程图新建草稿，因此已建立的元素链接会保留；`based_on_version_id` 改为基于另一个版本新建，`draft_version_id` 则替换现有草稿的图（修订号不变，不新建草稿）。响应包含草稿的 id、修订号和状态，以及在编辑器中打开它的链接。如果没有匹配指定名称的卡片，工具会返回 `card_not_found` 错误，引导代理使用 `create_cards_bulk` — 这迫使先以完整的描述、子类型和属性显式创建卡片，而不是走捷径生成一张内容稀薄的卡片。已保存的草稿无法通过 `rollback_batch` 撤销；请在卡片的「流程图 → 草稿」子标签页中将其删除。 |
| `link_process_flow_elements` | 将草稿或待审批流程图的步骤链接到卡片：应用、数据对象、IT 组件、步骤交接至的业务流程，以及组织。每个步骤一个条目，使用 `get_process_flow_elements` 返回的元素 ID；省略的链接保持不变，空值则清除该链接。泳池和泳道以相同方式链接，但只能链接到组织：如果某个条目将泳池或泳道链接到应用、数据对象、IT 组件或业务流程，整个调用会在写入任何内容之前被拒绝（对它们传入空值会被忽略，不会发送）。步骤在被读取时继承其最近已关联泳道或泳池的组织；不会向步骤复制任何内容，也不会创建任何关系。仅接受卡片 ID（使用 `search_cards` 或 `resolve_card_refs` 查找）。已保存图中不存在的元素 ID 会在写入任何内容之前被拒绝。每个链接接受一张其自身类型的活动卡片（应用、数据对象、IT 组件、业务流程、组织）。如果后端拒绝某个步骤（其他类型的卡片、已归档或用户无权查看的卡片、数据对象上的流程链接），运行将在此停止，响应会列出哪些步骤已链接、哪些未链接。修订获批后，这些链接对已发布的步骤生效。它们不记录任何事件，因此 `rollback_batch` 无法撤销：请使用旧值再次调用该工具。需要 `bpm.edit`。 |
| `submit_process_flow` | 将流程图草稿提交审批（草稿 → 待审批），效果与 Web 界面中的 **提交审批** 按钮相同。流程负责人会收到通知和一项审批待办事项。需要 `bpm.edit`。无法通过 `rollback_batch` 撤销：审批人在 Web 界面中驳回该修订即可将其退回草稿。 |
| `approve_process_flow` | 批准待审批的流程图，从而将其发布并归档先前发布的修订。需要审批权限（`bpm.approve_flows`，或流程负责人这一利益相关者角色），并遵循要求由另一位审批人审批的设置。被拒绝时会返回后端给出的原因。无法通过 `rollback_batch` 撤销：误发布的修订应在 Web 界面中撤回，它会保留记录并新开一个草稿。 |
| `set_card_logos` | Set the custom logo on many cards at once — the bulk way to put product marks on an Application inventory. Three ways to supply the image, one per row: a built-in `icon_slug` (resolved server-side, nothing transferred), an `image_url` the MCP server downloads for you from an allowlisted icon host, or `image_base64` from the agent's own context. The packs are a shortcut, not the source of truth — a dry run lists the slugs they do not carry under `unknown_icon_slugs` **and** fetches every `image_url`, so a missing brand or a dead link is reported before anything is written rather than left as a logo nobody could set. `mime` is optional and sniffed from the bytes. PNG/JPEG/WebP/GIF only, 1 MB each. Each row echoes a sha256 so the caller can prove what landed. Use `clear_card_logos` to remove one. |
| `create_tag_groups` | 创建带标签的标签组，或向现有标签组（通过 `list_tag_groups` 中的 id）添加标签。标签组设定其描述、单选或多选、是否必填以及适用的卡片类型。名称会先与现有标签组和标签进行不区分大小写的比对：已存在的会被报告为 `exists` 而不再重复创建，因此重复调用是安全的。指向同一现有标签组的条目（无论按 id 还是按名称）会合并为一个结果，其中重复出现的标签只创建一次（重复项报告为 `duplicate`）。试运行会让后端检查它将创建的每个标签组以及将添加到现有标签组的每个标签（权限、选择模式、卡片类型）；新标签组的标签由 MCP 服务器检查。需要 `tags.manage`。无法通过 `rollback_batch` 回滚：请在**管理 → 标签**中删除不需要的标签组或标签。 |
| `submit_translations` | 将翻译后的字符串保存到[自定义语言](custom-languages.md)中，格式为 `{namespace: {key: text}}`——界面文本和元模型名称均可——每次调用最多 `MCP_MAX_TRANSLATIONS_PER_CALL` 个字符串。它在第一次调用时就保存，没有预览。MCP 服务器会附上每个字符串是依据哪段英文文本翻译的（即 `get_untranslated_strings` 给出的文本），这样期间被重命名的名称会被跳过，而不会被错误翻译。每个字符串单独检查（占位符和 `$t(...)` 引用与英文一致，不含新的标签或链接）；被拒绝的会连同原因一并报告，此版本不认识的键列在 `unknown_keys` 下，其余字符串会保存，返回结果按分区统计被接受的字符串数。一条翻译还会填充该语言中英文文本相同且完全没有翻译的其他所有字符串（以 `filled` 报告，与所发送的字符串分开；依据较旧英文所做的翻译，或同一次调用中对同一文本的两种不同翻译，不会填充任何内容）——翻译一次「High」即可填充全部，已翻译的字符串绝不会被更改。当同一英文在不同位置需要不同译法时，请传入 `fill_identical=false`。需要 `admin.settings`。无法通过 `rollback_batch` 回滚：请在**设置 → 自定义语言**中修正错误的字符串。 |
| `stop_ai_translation` | 停止自定义语言的 AI 翻译任务。它已存储的字符串会保留。预览会说明是否有任务正在运行。需要 `admin.settings`。 |
| `save_ppm_work_packages` | 创建或更新某个计划的工作包和里程碑（标题、描述、父级、日期、顺序、里程碑、完成度、负责人、外部引用）。不带 `id` 的条目会被创建，带 `id` 的会被更新；更新只发送发生变化的字段，发送为 `null` 的字段会被清空。里程碑只有一个日期：其结束日期始终等于开始日期，与 Web 应用一致。新条目可以带本地 `ref`，后续条目可以带 `parent_ref`，因此一次调用即可创建整个层级。若某个 id 不属于该计划，则在写入任何内容之前拒绝该调用。需要 `ppm.manage`。不能用 `rollback_batch` 回滚；工作包只能在 Web 应用中删除。 |
| `save_ppm_tasks` | 创建或更新某个计划的任务（标题、描述、状态、优先级、负责人、日期、顺序、标签、工作包、外部引用）。外部引用是一个 `http://` 或 `https://` 链接（`external_url`）加上可选的显示名称（`external_ref`）；显示名称需要链接，且该引用绝不会与其他工具同步。工作包必须属于该计划且不能是里程碑。分配任务会通知负责人并为其创建待办事项，与 Web 应用一致。创建 / 更新规则与 `save_ppm_work_packages` 相同。需要 `ppm.manage`。不能用 `rollback_batch` 回滚；任务只能在 Web 应用中删除。 |
| `save_ppm_status_reports` | 创建或更新某个计划的状态报告（日期、进度 / 成本 / 范围健康度、摘要、成果、后续步骤）。新报告的报告人始终是当前登录用户。需要 `ppm.manage`。不能用 `rollback_batch` 回滚；报告只能在 Web 应用中删除。 |
| `save_ppm_risks` | 创建或更新某个计划的项目风险（标题、描述、概率和影响 1–5、缓解措施、负责人、状态）；得分由 Turbo EA 计算。需要 `ppm.manage`。不能用 `rollback_batch` 回滚；风险只能在 Web 应用中删除。 |
| `add_ppm_task_comment` | 在 PPM 任务上发表纯文本评论（最多 10 000 个字符）。需要 `ppm.manage`。不能用 `rollback_batch` 回滚；请在任务对话框中编辑或删除。 |

**破坏型（9 个）**

| 工具 | 描述 |
|------|------|
| `upsert_relations_bulk` | 创建或删除卡片之间的关系。源 / 目标 / 类型会与元模型进行校验。除非运营者显式启用，否则删除操作会被拒绝（见防护栏）。 |
| `archive_cards` | 归档卡片（软删除）。可恢复——归档的卡片在自动清除前可在 30 天内还原。 |
| `update_diagram` | 替换图表的 DrawIO XML、名称或卡片链接。 |
| `rollback_batch` | 撤销先前某个变更批次下执行的写入。 |
| `clear_card_logos` | Remove the custom logo from cards, falling them back to their card-type icon. Recoverable — set it again to restore. |
| `start_ai_translation` | 一次调用即可翻译整个[自定义语言](custom-languages.md)：启动服务器自带的**使用 AI 翻译**任务，它将字符串发送给在设置中配置的 AI 提供商，检查每个回答，并在后台存储有效的结果。`mode` 为 `missing`（新增和已更改的字符串，默认）或 `all`；`include_manual` 与 `all` 搭配时还会替换手动修正的字符串，因此该工具被标记为破坏型。预览会报告将发送多少个字符串，因为该任务会消耗提供商的预算；超过 `MCP_BATCH_CONFIRMATION_THRESHOLD` 个字符串时，启动时必须回传预览中的 `confirm_token`，该令牌仅对与预览相同的语言、`mode` 和 `include_manual` 有效。进度可通过 `list_custom_languages` 读取。需要 `admin.settings`。 |
| `call_extension_write` | 运行已安装扩展提供的写入操作（参见[扩展操作](#extension-operations)）。先预览：扩展支持试运行时由扩展验证调用，否则预览显示提交时将发送的请求。扩展标记为破坏型的操作会被拒绝，除非运维人员设置 `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`。无法通过 `rollback_batch` 回滚：扩展将记录保存在自己的表中，因此请在扩展中撤销已提交的调用。 |
| `set_ppm_dependencies` | 添加或移除某个计划的任务与工作包之间的完成-开始依赖链接（甘特图中的箭头）。新链接的两端都必须属于该计划，已存在的链接会被报告而不会重复添加；会形成环的链接会被拒绝。移除链接是 MCP 服务器提供的唯一 PPM 删除操作——工作包、任务、报告和风险需在 Web 应用中删除。需要 `ppm.manage`。不能用 `rollback_batch` 回滚：请用此工具重新添加或移除该链接。 |
| `set_card_tags` | 一次调用即可为多张卡片添加、移除或替换标签，使用来自 `list_tag_groups` 的标签 id。标签组规则适用于卡片最终的标签：单选标签组每张卡片最多保留一个标签（替换即换掉一个），限定卡片类型的标签组会拒绝其他类型。每张卡片是独立的一行：用户无权查看的卡片显示为未找到，已归档的卡片或违反规则只会使该行失败。需要 `tags.manage`，或对所列每张卡片的编辑权限。可通过 `rollback_batch` 回滚。 |

### 扩展操作 { #extension-operations }

已安装的扩展可以向 AI 助手提供其自身的部分操作，例如列出或创建其记录。它们仅在扩展已安装、已启用且已获许可时才会出现在 `list_extension_tools` 中，并且只对权限涵盖它们的人员显示；许可证失效或扩展被停用后，其操作会从列表中消失，所有调用都会被拒绝。MCP 服务器使用您自己的登录凭据调用扩展，因此扩展的权限检查与网页应用中完全一致，助手在此所做的一切都不会超出您自己能做的范围。

- **读取操作**通过 `call_extension_read` 运行；**写入**和**破坏型**操作通过 `call_extension_write` 运行，它与所有写入工具一样先预览，并将每次调用记录为一个变更批次。当扩展在处理调用时写入卡片或其他核心数据，它自己的审计条目会注明该批次（`via_batch_id`）。
- **破坏型操作**——即删除或覆盖记录的操作——会被拒绝，除非运维人员设置 `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true`。
- **无法通过 `rollback_batch` 回滚。** 扩展将记录保存在自己的表中；请在扩展本身中撤销已提交的调用。
- **绝不提供配置。** 扩展的设置、凭据、连接测试和演示数据只保留在网页应用中，文件下载同样如此。

### 多跳卡片查询 { #multi-hop-card-queries }

`query_cards` 可以在一次调用中回答链式关系的问题——「使用生命周期为 Active 的应用程序、且该应用程序受状态为 On Track 的举措影响的组织」——而 `save_inventory_view` 会把同一查询保存为已保存的清单视图。视图保存的是查询而非结果：每次有人打开视图时，清单都会重新运行它，因此列表始终是最新的。

查询是一个**仅由键**组成的小型 JSON 对象——卡片类型、关系类型、字段和选项的键，与 `list_card_types` 和 `get_relation_types` 返回的一致；卡片 id 仅可出现在 `where.cards` 下，标签 id 仅可出现在 `where.tags` 下；绝不使用标签文本：

```text
CardQuery = { type, where?, related?: [Hop] }
Hop       = { relation: "<relation type key>" | "<key>__out" | "<key>__in",
              type, where?, negate?: true|false, related?: [Hop] }
Where     = { lifecycle_phase?: [plan | phaseIn | active | phaseOut | endOfLife | none],
              subtype?: [subtype key],
              approval_status?: [status],
              data_quality_band?: [complete | partial | minimal],
              eol_status?: [eol | approaching | supported | unknown | __empty__],
              attributes?: { field key: [option key | "true" | "false" | text | "__empty__"] },
              tags?: [tag id],
              cards?: [card id],
              include_descendants?: true|false }
```

查询也可以**堆叠**，使一个视图组合多个完整的查询：

```text
Query = CardQuery | { all_of: [CardQuery, …] } | { any_of: [Group, …] }
Group = CardQuery | { all_of: [CardQuery, …] }
```

- `all_of`（**且**）：只有当卡片匹配列表中的每个查询时才会被列出。其中所有查询都从同一卡片类型开始（否则返回 `all_of_type_mismatch`），并且至少需要两个（`all_of_needs_two`）。
- `any_of`（**或**）：只要卡片匹配任一分组即被列出，每个分组是一个普通查询或一个 `all_of`。至少需要两个分组（`any_of_needs_two`）。各分组可以从不同的卡片类型开始，因此**一个视图可以列出多种卡片类型**；这样的视图会在所有这些类型上打开，表格显示它们共有的列。
- `any_of` 不能放在另一个 `any_of` 或 `all_of` 之内，而 `all_of` 只包含普通查询（`invalid_query`）。
- `all_of` 的各个查询仅在起始卡片处汇合：「使用即将淘汰的 IT 组件」且「受到某个举措影响」可以指两张不同的相关卡片。若要对**同一**张相关卡片提出两项要求，请把两跳放在同一行，并排置于其下。

- 当该类型的**任意一张**相关卡片满足其 `where`（及其自身嵌套的跳）时，该跳即匹配。`negate: true` 会将其变为「**没有**这样的卡片」。
- 同一层级并列的跳必须全部匹配（与）；同一列表中的值是备选项（或）。
- `<key>__out` 和 `<key>__in` 用于选择把某卡片类型与自身相连的关系类型的一侧（该卡片是源或目标）。其他情况下使用普通键即可。
- `data_quality_band` 按档位匹配卡片的数据质量得分，与清单的数据质量筛选器一致：`complete`（80 及以上）、`partial`（40 起至 80 之前，不含 80）或 `minimal`（低于 40）。任何其他值都会被拒绝，并返回 `unknown_band`。
- `eol_status` 匹配卡片的生命周期终止状态，与清单的“生命周期终止”列所显示的一致，由 endoflife.date 或自定义 EOL 产品计算得出：`eol`、`approaching`、`supported`、`unknown`，或 `__empty__`（表示没有 EOL 关联且没有手动生命周期终止的卡片）。任何其他值都会被拒绝并返回 `unknown_eol_status`；不跟踪生命周期终止的卡片类型则返回 `eol_not_tracked`。此类条件需要查看 EOL 数据的权限：没有该权限时，保存、预览和打开包含它的视图会被拒绝（`eol_view_required`），运行查询同样如此。
- `tags` 接受来自 `list_tag_groups` 的标签 id，并按标签组分组：卡片必须在所列出的**每个**标签组中至少带有其中一个标签（组内为备选，组间为与）。若某标签所属的标签组不适用于该跳的卡片类型，会被拒绝并返回 `tag_not_for_type`；未知 id 则返回 `unknown_tag`。
- `cards` 将该节点固定到所列卡片（备选项）：其 id 取自 `search_cards` 或 `resolve_card_refs`。每张应为该节点自身类型的卡片。运行查询时不会检查这些选择：不对应任何卡片的 id、其他类型的卡片，或用户无权读取的卡片，只是不匹配任何内容。保存视图时则会检查，并以 `unknown_card` 拒绝这样的选择。已归档的卡片在跳中不匹配任何内容。`include_descendants: true` 会通过父级链接把每个选择扩展到其下的所有卡片（子能力、下级组织）；未设置 `cards` 时设置它会被 `descendants_without_cards` 拒绝，在没有层级的卡片类型上则被 `descendants_without_hierarchy` 拒绝。查询中其他任何位置出现的卡片 id 或标签 id 都会被 `query_holds_an_id` 拒绝。
- 相关卡片仅在处于活动状态且用户有权读取时才计入：用户看不到的卡片会使链断开，与网页界面中的行为完全一致。保存视图时，有写入权限的用户无法固定对其隐藏的卡片（`unknown_card`）；编辑他人共享给自己的视图的协作者会保留其中已有的选择，即使其无权读取。读者打开一个所选卡片中包含对其隐藏的卡片的视图时不会被拒绝——被隐藏的选择只是不匹配任何内容。

示例——使用某个活动应用程序、且该应用程序受状态为 *On Track* 的举措影响的组织：

```json
{
  "type": "Organization",
  "related": [
    {
      "relation": "relOrgToApp",
      "type": "Application",
      "where": { "lifecycle_phase": ["active"] },
      "related": [
        {
          "relation": "relInitiativeToApp",
          "type": "Initiative",
          "where": { "attributes": { "initiativeStatus": ["onTrack"] } }
        }
      ]
    }
  ]
}
```

示例——受某个举措影响、运行在老化技术上的活跃应用程序，**或**使用某个应用程序的组织（一个列出两种卡片类型的视图）：

```json
{
  "any_of": [
    {
      "all_of": [
        {
          "type": "Application",
          "where": { "lifecycle_phase": ["active"] },
          "related": [
            {
              "relation": "relAppToITC",
              "type": "ITComponent",
              "where": { "lifecycle_phase": ["phaseOut", "endOfLife"] }
            }
          ]
        },
        {
          "type": "Application",
          "related": [{ "relation": "relInitiativeToApp", "type": "Initiative" }]
        }
      ]
    },
    {
      "type": "Organization",
      "related": [{ "relation": "relOrgToApp", "type": "Application" }]
    }
  ]
}
```

在清单中，以这种方式保存的视图会在网格上方以可读路径显示其链，并附有说明其通过 MCP 创建的提示。其查询可在清单中更改（路径条上的铅笔图标），也可通过 `save_inventory_view` 更改（将 `list_inventory_views` 返回的视图 id 作为 `view_id` 传入；更新会替换名称和查询，仅在传入时更改可见性和列，并保留在网页界面中设置的分组和布局——除非新查询从其他卡片类型开始，此时视图的筛选条件和分组会被重置，因为它们属于旧类型；无法编辑的视图会被拒绝，并返回 `view_not_found` 或 `view_not_editable`；您无权进行的可见性更改（只有所有者可以更改，且设为公开或共享需要 `bookmarks.share` 权限）会被拒绝，并返回 `visibility_not_allowed`）；在网页界面中，其所有者也可重命名、更改共享和 OData 设置、调整列布局或删除它。

视图的 `columns` 还可以包含**匹配列** `via:<line>:<hop path>`：这种列按行显示查询某一步骤中使该行匹配的卡片（对于「使用某个应用程序、而该应用程序使用已终止支持的 IT 组件的组织」，即哪些应用程序和哪些 IT 组件）。`line` 是该行在查询所有行中按顺序排列的位置，从零开始（普通查询为第 0 行；`all_of` 的各行以及依次每个 `any_of` 分组的各行连续编号），`hop path` 是从该行第一张卡片到该步骤、在 `related` 中从零开始的索引，以点连接：`via:0:0` 是第一行的第一跳，`via:0:0.1` 是其下的第二跳，`via:2:0` 是第三行的第一跳。行的第一张卡片以及位于「没有」（`negate`）之后的步骤没有匹配列。匹配仅在网页界面中显示：目前还没有 MCP 工具读取它们。更新视图的 `query` 而不发送 `columns` 时，其已保存的 `via:` 键保持不变，因此当步骤发生变化时请发送 `columns`。

限制：

- 一个堆叠最多 **6 个查询**（`too_many_lines`）；`all_of` 中的查询共用同一个起始卡片类型，而 `any_of` 的各分组可以列出多种。
- 每个查询的 `related` 最多 **3 层**，同一层级最多并列 10 个跳，整个查询最多 **12 个跳**（并列、嵌套以及堆叠中所有查询合计）。更长的查询会被拒绝，并返回 `too_many_hops`。
- 每个条件最多选择 **50** 张卡片。
- 文本属性与其值**完全**匹配——不支持部分匹配或不区分大小写的匹配。
- **`rollback_batch` 无法撤销已保存的视图。** 保存视图会记录一个变更批次，但不会发布可供回滚撤销的事件；请在清单的「已保存视图」中删除不需要的视图。

### 工件上传

写入工具的一个子集（`create_cards_bulk`、`upsert_relations_bulk`、`create_diagram`、`import_bpmn`）让 AI 代理将工件转化为结构化的 EA 数据。代理在其自身上下文中读取源文件（多模态视觉、附件），提取结构化的行，然后调用这些工具。MCP 服务器本身从不解析文件——它期望已经结构化的输入。

当用户与 AI 代理共享电子表格时的典型流程：

1. 代理调用 `list_card_types` 和 `get_relation_types` 来理解元模型。
2. 代理解析电子表格（在它自己的上下文中，而不是在 MCP 中），并构建行字典。
3. 代理调用 `create_cards_bulk(cards=…, dry_run=True)`，并向用户展示预览。
4. 用户确认后，代理再以 `dry_run=False` 调用一次以提交。
5. 如果存在关系列，代理随后以相同的 演练 / 确认 循环调用 `upsert_relations_bulk`。

BPMN 图与在 Web 界面中绘制的图走相同的审批工作流，每次一个明确的步骤：

1. `import_bpmn` 将图保存为**草稿**并返回其链接。不会发布任何内容。
2. 如需将步骤链接到卡片，代理使用 `get_process_flow_elements` 读取步骤 ID，并使用 `link_process_flow_elements` 设置链接（一如既往，先试运行）。`import_bpmn` 本身不接受链接。
3. 用户审阅草稿。如需修改，代理使用 `get_process_flow_version` 读取草稿，编辑 XML，并带上 `draft_version_id` 再次调用 `import_bpmn`，从而更新同一份草稿，而不是新建一份。新 XML 中保留了元素 ID 的每个步骤，其链接都会保留。
4. 在用户要求时，`submit_process_flow` 将草稿提交审批。
5. `approve_process_flow` 将其发布——仅限有权审批流程图的用户。其他人则在 Web 界面中，从卡片的 **流程图 → 草稿** 子标签页进行审批。

### 写入工具防护栏

在演练之上的纵深防御，以确保 LLM 失误不会造成大规模损害：

- **每次调用的大小上限。** MCP 写入工具强制施加比底层 Excel 导入端点小得多的上限：`create_cards_bulk` 为 200 行，`upsert_relations_bulk` 为 500 次操作，每个 PPM 写入工具为 200 行。足以应对任何实际的单一工件上传，又小到可以快速扫描演练预览。
- **默认不允许删除关系。** `upsert_relations_bulk` 拒绝 `action: "delete"` 操作——若要删除关系，请使用 Web 界面，那里的操作会以用户身份被记录。运营者可通过设置 `MCP_ALLOW_RELATION_DELETE=true` 启用此功能。
- **默认不允许破坏型扩展操作。** `call_extension_write` 会拒绝扩展标记为破坏型的操作。运维人员可通过设置 `MCP_ALLOW_EXTENSION_DESTRUCTIVE=true` 选择启用。
- **紧急开关。** `MCP_WRITES_ENABLED=false` 可在无需重新部署代码的情况下关闭全部 37 个写入工具。52 个读取工具继续工作。
- **徽标下载仅限白名单主机。** 内置图标包无法覆盖客户使用的每一款产品，而助手往往运行在无法访问外网的沙箱里，因此 `set_card_logos` 接受 `image_url`，由 MCP 服务器代为下载。仅限 `https`、仅限 `MCP_LOGO_FETCH_HOSTS` 中的主机、仅限公网地址，最多两次重定向（每次重新校验），最多以流式读取 1 MB，且字节必须带有真实的 PNG/JPEG/WebP/GIF 签名。下载发生在 MCP 边缘而非后端，随后图片经普通通道上传 —— 由大模型选定的 URL 永远不会抵达持有数据库的进程。`MCP_LOGO_FETCH_ENABLED=false` 可将其关闭。
- **审计来源标记。** 来自 MCP 服务器的每个后端请求都携带 `X-Turbo-EA-Origin: mcp` 头。从这些请求发出的事件在审计日志载荷中被标记为 `origin: "mcp"`，以便管理员可以将 MCP 驱动的写入与 Web 界面操作分别从时间线中筛选出来。
- **先检查 id。** 接收卡片、风险、决策、图表、视图或批次 id 的工具，会在联系 Turbo EA 之前就以 `invalid_id`（徽标工具为 `invalid_card_id`）拒绝不是 UUID 的值。
- **变更批次。** 每次 MCP 写入调用——无论是预览还是提交——都是审计日志中的一个变更批次，在任何写入发生之前打开；调用期间发出的每个事件都会被标记上批次 id，每个写入工具都会返回该 `batch_id`。管理员（或 `get_change_history` 工具）可以凭一个 id 重建某次提交的完整逐事件差异，而 `rollback_batch` 可以将其撤销——包括删除由 `create_diagram` 创建的图表，除非此后有人已将其发布。图表更新会被报告为不可撤销，因为之前的画布不会被保留。在决策或 SoAW 上发表的评论同样不可撤销：它可能已经被人阅读，因此应改为在讨论中将其删除。流程图的各个步骤同样如此：`rollback_batch` 会将提交或批准报告为不可撤销，且不做任何更改——待审批的修订由审批人驳回，已发布的修订则被撤回，两者都在 Web 界面中完成。由 `import_bpmn` 保存的草稿不可撤销，因为它不记录任何事件；应在「草稿」子标签页中将其删除。由 `link_process_flow_elements` 设置的步骤链接同样不记录任何事件；如需更改，请重新设置。PPM 行同样不可回滚：PPM 工具保存的内容无法用 `rollback_batch` 回滚；请重新保存旧值，或在 Web 应用中删除该行。PPM 模块关闭时，PPM 工具还会拒绝每一次调用。超过 `MCP_BATCH_CONFIRMATION_THRESHOLD` 行的提交必须回传先前演练返回的一次性 `confirm_token`。后端在提交的批次打开时、任何写入发生之前校验它：它必须来自同一用户在 15 分钟内对同一工具执行的演练，并且只能授权一次提交。`start_ai_translation` 的令牌还与其预览的语言、`mode` 和 `include_manual` 绑定，因此某一语言的预览无法为另一种语言启动任务。所有批量写入工具都遵循这一「预览 → 确认」流程：`create_cards_bulk`, `update_cards_bulk`, `archive_cards`, `upsert_relations_bulk`, `assign_stakeholders`, `create_risks`, `update_risks`, `set_card_logos`, `clear_card_logos`、`set_card_tags`、`create_tag_groups`、`link_process_flow_elements`、`save_ppm_work_packages`、`save_ppm_tasks`、`save_ppm_status_reports`、`save_ppm_risks`、`set_ppm_dependencies`，以及 `start_ai_translation`（按任务将发送的字符串数计算）。`submit_translations` 是唯一的例外：它的批次与其他批次一样会被记录，但无论大小都不需要令牌。 `set_card_tags` 为卡片添加或移除的标签，与其他卡片更改一样可以回滚，但 `create_tag_groups` 创建的标签组和标签属于管理记录，而非卡片更改：请在**管理 → 标签**中删除。使用 `call_extension_write` 对扩展发起的调用同样无法回滚：扩展将记录保存在自己的表中，因此请在扩展中撤销。
- **不提供硬删除。** 该工具集刻意省略了永久删除卡片的功能。`archive_cards` 和 `transition_card_lifecycle` 可以归档卡片，但归档是可恢复的软删除（30 天恢复期），且两个工具都会先预览。添加任何执行不可逆变更的工具（硬删除、强制清除）都需要经过明确的设计评审。

MCP 容器上的防护栏环境变量只在容器启动时读取一次。使用 Docker Compose 时，请在 `.env` 中设置它们，并用 `docker compose --profile mcp up -d` 重新创建容器。使用 Helm chart 时，请在 values 中设置 `mcp.writesEnabled`、`mcp.allowExtensionDestructive` 和 `mcp.logoFetch`，表中的其他变量则通过 `mcp.extraEnv` 设置，然后运行 `helm upgrade`。

| 变量 | 默认 | 作用 |
|------|------|------|
| `MCP_WRITES_ENABLED` | `true` | 写入工具的总开关。`false` → 只读 MCP。 |
| `MCP_MAX_CARDS_PER_CALL` | `200` | 每次请求中 `create_cards_bulk` / `update_cards_bulk` 的行数、`set_card_tags` 的操作数以及 `create_tag_groups` 的标签组与标签总数的硬性上限。 |
| `MCP_MAX_RELATIONS_PER_CALL` | `500` | 每次请求 `upsert_relations_bulk` 操作数的硬性上限。 |
| `MCP_MAX_LOGOS_PER_CALL` | `50` | Hard cap on `set_card_logos` rows per request. Lower than the card cap because each logo is its own upload and carries image bytes. |
| `MCP_MAX_TRANSLATIONS_PER_CALL` | `2000` | 单次 `submit_translations` 调用向自定义语言发送的字符串数量的硬性上限（后端每次写入最多接受 10 000 个）。 |
| `MCP_MAX_PPM_ROWS_PER_CALL` | `200` | 单次 `save_ppm_work_packages`、`save_ppm_tasks`、`save_ppm_status_reports` 或 `save_ppm_risks` 调用的条目数硬上限，以及单次 `set_ppm_dependencies` 调用添加加移除的链接数硬上限。 |
| `MCP_ALLOW_RELATION_DELETE` | `false` | 当为 `true` 时，`upsert_relations_bulk` 接受 `action: "delete"` 操作。 |
| `MCP_ALLOW_EXTENSION_DESTRUCTIVE` | `false` | 为 `true` 时，`call_extension_write` 会运行已安装扩展标记为破坏型的操作。 |
| `MCP_LOGO_FETCH_ENABLED` | `true` | 为 `true` 时，`set_card_logos` 可接受 `image_url`：由 MCP 服务器下载图片，再经普通上传通道写入，因此权限、大小与格式校验一律照常执行。设为 `false` 则完全拒绝 URL 方式 —— 图标 slug 与直接粘贴的字节仍可使用。 |
| `MCP_LOGO_FETCH_HOSTS` | *(built-in)* | 允许下载徽标的主机，逗号分隔，精确匹配。默认为 `raw.githubusercontent.com`, `cdn.jsdelivr.net`, `cdn.simpleicons.org`, `upload.wikimedia.org` —— 公共图标托管，请求中只带文件名，不透露任何landscape信息。也可加入按域名查徽标的服务，但代价是让该服务知道你在用哪些供应商。 |
| `MCP_BATCH_CONFIRMATION_THRESHOLD` | `20` | 涉及行数超过此值的提交需要出示先前演练签发的 `confirm_token`（`submit_translations` 除外）。无论此值如何设置，后端都会执行自身 20 行的上限，因此此值只能降低该上限，不能提高。 |
| `MCP_REQUIRE_DRYRUN_FIRST` | `true` | 为 `true` 时，MCP 服务器会在调用后端之前，以说明性错误拒绝超过阈值且未携带 `confirm_token` 的提交。设为 `false` 只会关闭这一提前报错：后端仍要求超过 20 行的每次提交提供令牌。 |

### 资源

| URI | 描述 |
|-----|------|
| `turbo-ea://types` | 元模型中的所有卡片类型 |
| `turbo-ea://relation-types` | 所有关系类型 |
| `turbo-ea://dashboard` | 仪表盘 KPI 和汇总统计 |

### 引导提示

| 提示 | 描述 |
|------|------|
| `analyze_landscape` | 多步分析：仪表盘概览、类型、关系 |
| `find_card` | 按名称搜索卡片，获取详细信息和关系 |
| `explore_dependencies` | 映射卡片的依赖关系 |

---

## 权限

| 角色 | 访问权限 |
|------|----------|
| **管理员** | 配置 MCP 设置（`admin.mcp` 权限）。通过 MCP 拥有完整的读取 + 写入访问。 |
| **所有已认证用户** | 读取访问由其现有 RBAC 控制。写入工具需要相应的后端权限——`inventory.create` / `inventory.edit` / `inventory.archive`（卡片）、`relations.manage`（关系）、`diagrams.manage`（图表）、`bpm.edit`（BPMN 草稿、其步骤链接及其提交）、`bpm.approve_flows`（批准流程图）、`risks.manage`（风险登记册）、`comments.create`（评论）、`stakeholders.manage`（干系人）、`tags.manage`（标签组和标签，以及为任意卡片打标签——为您可编辑的卡片打标签无需更多权限）, `soaw.create`（SoAW）、`adr.manage` / `adr.sign`（ADR）、`adr.comment` / `soaw.comment`（决策和 SoAW 的讨论）、`bookmarks.manage` / `bookmarks.share`（已保存的清单视图），`ppm.view` / `ppm.manage`（在 PPM 模块开启时读取 / 更改项目计划、状态报告、项目风险和任务评论）。; 扩展操作需要扩展为其声明的权限. |

`admin.mcp` 权限控制谁可以管理 MCP 设置。默认情况下仅对管理员角色可用。可以通过角色管理页面向自定义角色授予此权限。

通过 MCP 访问数据——无论是读取还是写入——都遵循与 Web 界面相同的 RBAC 模型。如果用户无法在库存界面中创建卡片，那么也无法通过 MCP 创建；没有单独的 MCP 特定数据权限。

---

## 安全性

- **SSO 委托认证**：用户通过企业 SSO 提供商进行身份验证。MCP 服务器从不接触或存储密码。
- **OAuth 2.1 + PKCE**：认证流程使用代码交换证明密钥（S256）来防止授权码拦截。
- **每次登录都需批准**：只有当用户在显示工具名称和将获得访问权限的地址的 Turbo EA 页面上点击 **允许** 后，AI 工具才会被连接。任何工具都可以用任意名称向 MCP 服务器注册，因此名称不能证明任何事情：请核对地址，并且只批准您自己发起的连接。批准仅在作出批准的浏览器中有效，因此他人发起的登录无法用您的账户完成，并且该页面无法嵌入到其他网站中。
- **按用户 RBAC**：每次 MCP 操作——无论是读取还是写入——都使用已认证用户的权限执行。没有共享服务账户。
- **写入默认演练**：写入工具默认采用 校验后回滚 的预览模式。AI 工具必须再次显式以 `dry_run=false` 调用，数据才会被持久化，且每次更改都在该用户身份下进行审计。
- **每条记录都会标明它来自 MCP**：代理创建的每张卡片、图表、风险、决策、SoAW、评论和 BPM 流程版本，都会在运行该代理的人员旁带有 `created_via: mcp`，代理之后的编辑会设置 `updated_via: mcp`。网页界面会在记录上将其显示为 **MCP** 徽章，清单的**来源**筛选会列出代理创建的所有内容。
- **文件仅在 MCP 容器中打开**：MCP 服务器不接受 AI 工具发来的 PDF、Excel 文件或其他文档；调用方工具自行解析其工件并发送结构化的行。文档被打开的唯一场合是[读取已上传到 Turbo EA 的文件](#reading-uploaded-files)，并且发生在没有数据库连接的 MCP 容器中：后端存储并提供上传文件，但从不打开它们。每个文档都在 MCP 容器的一个独立、短生命周期的进程中打开，该进程不持有服务器的任何密钥或设置，30 秒后被停止，最多可使用 512 MB 内存。解压后超过 256 MB 的压缩包以及 XML 实体扩展都会被拒绝。
- **令牌轮换**：访问令牌 1 小时后过期并自动续期。每次续期都会替换刷新令牌；如果已被替换的刷新令牌再次被提交（这是令牌被复制的迹象），连接会立即结束，并且该事件会记录在安全与管理日志中。授权码只能使用一次，10 分钟后过期。
- **数据库中没有令牌**：后端为每个连接存储一行及一个续期计数器，从不存储令牌或其哈希。刷新令牌只能通过本实例自己的 MCP 服务器被接受。
- **可撤销的连接**：管理员可以在[活动连接](#active-connections)表中结束任何连接；已禁用或已过期的账户无法续期其连接，其访问令牌会立即失效。
- **仅内部端口**：MCP 容器仅在 Docker 内部网络上暴露端口 8001。所有外部访问都通过 Nginx 反向代理。

### 连接的有效期 { #connection-lifetime }

只要至少每 30 天使用一次（`MCP_SESSION_IDLE_DAYS`），连接就会持续有效而无需重新登录，最长到创建它的登录之后 180 天（`MCP_SESSION_MAX_DAYS`）。它在 MCP 容器重启和升级后依然有效。连接在以下情况结束：

- 30 天未使用，或登录后 180 天，以先到者为准；
- 在活动连接表中被撤销时立即结束；
- 该用户的账户被禁用或过期时立即结束；
- 当此人的密码或登录方式发生变化时立即失效；
- 已被替换的刷新令牌再次被提交时；
- 实例的 `SECRET_KEY` 更改时。

关闭 MCP 不会结束连接，但暂停期间 30 天和 180 天仍在计算。请参阅[关闭 MCP](#switching-mcp-off)。

---

## 故障排除

| 问题 | 解决方案 |
|------|----------|
| 设置中 MCP 开关被禁用 | 必须先配置 SSO。前往设置 > 认证选项卡并设置 SSO 提供商。 |
| AI 工具或其在浏览器中打开的页面提示 MCP 已关闭或连接已暂停 | 管理员关闭了 MCP，或开关从未开启过。前往**设置 > AI**，开启开关并点击**保存**；现有连接无需重新登录即可恢复。升级到 2.250.0 或更高版本之后，请参阅[升级到 2.250.0](#mcp-switch-upgrade)。 |
| Nginx 日志中出现「host not found」 | MCP 服务未运行。使用 `docker compose --profile mcp up -d` 启动它。Nginx 配置优雅地处理此情况（502 响应，无崩溃）。 |
| OAuth 回调失败 | 验证是否已将 `https://your-domain.example.com/mcp/oauth/callback` 添加为 SSO 应用注册中的重定向 URI。 |
| 浏览器显示 *此次登录无法继续*（在其他浏览器中发起、未获批准或已过期） | 浏览器阻止了 Turbo EA 地址的 Cookie、完成登录的浏览器或配置文件与显示批准页面的不同，或者耗时超过 10 分钟。请从 AI 工具重新发起连接，并在同一浏览器中完成。如果该连接不是您自己发起的，请关闭页面。 |
| AI 工具无法连接 | 检查 `MCP_PUBLIC_URL` 是否与用户机器可访问的 URL 匹配。确保 HTTPS 正常工作。 |
| AI 工具返回的链接打开的是 `http://localhost:8920` | MCP 容器不知道用户访问应用所用的地址。将 `TURBO_EA_PUBLIC_URL`（或 `MCP_PUBLIC_URL`，未设置前者时回退到其主机）设置为公共 URL，然后重启 MCP 容器。 |
| 工具调用失败并提示 `Unknown argument(s): …` | AI 工具传入了该工具不接受的参数；错误信息会列出有效参数，且未执行任何操作。如需设置流程图的步骤链接，请使用 `link_process_flow_elements`，而不是 `import_bpmn`。 |
| 用户获得空结果 | MCP 遵循 RBAC 权限。如果用户访问受限，他们只能看到其角色允许的卡片。 |
| 连接在 1 小时后断开 | MCP 容器没有 `SECRET_KEY`，或其值与后端的不同，因此未发放刷新令牌（MCP 日志会对此发出警告）。将其设置为后端的值，重启 MCP 容器，然后重新连接一次。 |
| 在 2.219.0 之前建立的连接在升级后停止工作 | 在 2.219.0 之前，连接保存在 MCP 服务器的内存中。请将每个 AI 工具重新连接一次（在 Copilot Studio 中，重新创建连接）；此后连接可在重启和升级后保留。 |
| AI 工具此前正常工作，却需要重新登录 | 连接已结束：未使用时间超过 `MCP_SESSION_IDLE_DAYS`、存在时间超过 `MCP_SESSION_MAX_DAYS`、已被撤销、账户被禁用，或刷新令牌被重复使用。属于后几种情况时，安全与管理日志会显示*AI 工具连接已撤销*或*MCP 刷新令牌被重复使用*。请从 AI 工具重新登录。 |
| 在登录代理（例如 Azure App Service 身份验证）之后，MCP 端点返回 `400` 和 *Invalid HTTP request received* | 代理会在每个请求中添加大型令牌头和 Cookie，超出了 MCP 服务器可接受的范围。请升级到 2.217.1 或更高版本。 |
| Copilot Studio 报告「Connection creation failed」 | Copilot Studio 从 Microsoft 云端发起调用。请检查 `https://your-domain.example.com/mcp` 能否从互联网通过公共受信任的证书访问，以及 `MCP_PUBLIC_URL` 是否就是该公共地址。尝试连接期间的 Nginx 日志会显示最后到达的请求；如果没有任何请求到达，说明实例无法访问。 |
| 升级到 2.175.2 后 Copilot Studio 工具停止工作 | 在 2.175.2 之前创建的工具持有的客户端 ID 无法在重启后保留。请删除该工具并重新添加一次；新的 ID 可在之后的重启中保留。 |
| MCP 连接失败并返回 `421 Misdirected Request`，MCP 日志显示 `Invalid Host header` | Turbo EA 前面的代理转发了不同于公开主机名的主机名。请将日志行中的名称添加到 `MCP_ALLOWED_HOSTS` 并重启 MCP 容器；参见[位于会更改主机名的代理之后](#proxy-host-name)。 |
