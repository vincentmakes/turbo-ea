# API 参考

Turbo EA 提供了一套完整的 **REST API**，为 Web 界面中的所有操作提供支持。你可以使用它来自动化清单更新、与 CI/CD 流水线集成、构建自定义仪表板，或将 EA 数据接入其他工具（BI、GRC、ITSM、电子表格）。

完整的 OpenAPI 3 规范在本页下方实时渲染：每个端点、每个参数、每个响应结构，都在每次发布时由后端源代码重新生成。

---

## 基础 URL

所有 API 端点都位于 `/api/v1` 前缀之下：

```
https://your-domain.example.com/api/v1
```

本地（默认 Docker 配置）：

```
http://localhost:8920/api/v1
```

唯一的例外是健康检查端点，它挂载在 `/api/health`（无版本前缀）。

---

## 实时 OpenAPI 参考

下方的交互式 Swagger UI 由 FastAPI 源代码在每次发布时直接生成，并随用户手册一起发布 — 无需运行后端实例即可浏览。使用过滤框按标签缩小端点范围，展开任意操作即可查看参数、请求/响应结构和示例。原始规范也可作为 JSON 从 [`/api/openapi.json`](/api/openapi.json) 下载，可用于 `openapi-generator-cli` 等代码生成器。

<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css">
<div id="swagger-ui"></div>
<script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>
window.addEventListener('DOMContentLoaded', function () {
  window.SwaggerUIBundle({
    url: '/api/openapi.json',
    dom_id: '#swagger-ui',
    deepLinking: true,
    filter: true,
    docExpansion: 'list',
    defaultModelsExpandDepth: 1,
    supportedSubmitMethods: []
  });
});
</script>

!!! info "在自己的实例上尝试端点"
    本页面有意禁用了「Try it out」：文档站点不会代理您的 API。要发送真实请求，请以开发模式（`ENVIRONMENT=development`）运行 Turbo EA，并在自己的实例上打开 `/api/docs`：点击 **Authorize**，粘贴一个 JWT（不带 `Bearer ` 前缀），然后使用 **Try it out**。在生产部署中这些端点出于安全考虑被禁用；本页面始终保持只读浏览模式。

---

## 身份验证

除 `/auth/*`、健康检查和公共 Web 门户之外，所有端点都要求在 `Authorization` 头中发送 JSON Web Token：

```
Authorization: Bearer <access_token>
```

### 获取令牌

使用电子邮件和密码调用 `POST /api/v1/auth/login`：

```bash
curl -X POST https://your-domain.example.com/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "you@example.com", "password": "your-password"}'
```

响应中包含一个 `access_token`：

```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIs...",
  "token_type": "bearer"
}
```

令牌默认有效期为 24 小时（`ACCESS_TOKEN_EXPIRE_MINUTES`）。使用 `POST /api/v1/auth/refresh` 可以延长会话而无需重新输入凭据。此方式在登录后最多 30 天内有效（`SESSION_MAX_AGE_DAYS`）；超过该期限，或账户密码已更改后，请重新登录。

!!! tip "SSO 用户"
    通过单点登录进行登录的账户在这里没有密码，因此 `POST /api/v1/auth/login` 会对其返回 `403`。如需自动化，请让管理员创建一个单独的**本地**账户，设置独立的密码，并只授予脚本所需的角色；启用 SSO 时，本地账户仍可使用此端点。

    Web 应用从不向脚本暴露其令牌：浏览器将其保存在 `httpOnly` cookie 中。开发期间如需快速测试，可以在登录后从浏览器开发者工具（cookie 存储视图）中复制 `access_token` cookie 的值，并作为 `Bearer` 令牌发送。请像对待密码一样对待它，因为在过期之前它可完全访问您的账户。

### 使用令牌

```bash
curl https://your-domain.example.com/api/v1/cards \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIs..."
```

---

## 权限

API 强制执行**与 Web 界面相同的 RBAC 规则**。每个修改数据的端点都会检查调用者的应用级角色以及他在受影响 card 上持有的所有 stakeholder 角色。不存在单独的「API 权限」或服务账户旁路 — 自动化脚本以其使用的令牌所对应用户的权限运行。

如果请求返回 `403 Forbidden`，说明令牌有效但用户缺少所需权限。请查阅 [用户与角色](users.md) 页面中的权限注册表。

---

## 归档与恢复卡片 { #archiving-and-restoring-cards }

卡片的 `status` 只能通过其专用的两个路由更改：`POST /api/v1/cards/{id}/archive` 和 `POST /api/v1/cards/{id}/restore`，批量处理多张卡片则用 `POST /api/v1/cards/bulk-archive`。它们需要归档该卡片的权限。当 `PATCH /api/v1/cards/{id}` 和批量更新收到不同的 `status` 时会返回 `422`；原样发回当前值可被接受。原先用 `PATCH` 归档卡片的脚本必须改用归档路由。

---

## 常用端点分组

上方的实时参考是完整的真理来源；下表是最常用分组的快速地图：

| 前缀 | 用途 |
|------|------|
| `/auth` | 登录、注册、SSO 回调、令牌刷新、当前用户信息 |
| `/cards` | card（核心实体）的 CRUD、层级、历史、审批、CSV 导出 |
| `/relations` | card 之间关系的 CRUD |
| `/metamodel` | card 类型、字段、章节、子类型、关系类型 |
| `/reports` | 仪表板 KPI、组合、矩阵、生命周期、依赖、成本、数据质量 |
| `/bpm` | 业务流程管理 — 图、元素、流程版本、评估 |
| `/ppm` | 项目组合管理 — 计划、状态报告、WBS、任务、成本、风险 |
| `/turbolens` | AI 驱动的分析（厂商、重复项、安全、架构 AI） |
| `/risks` | EA 风险登记册（TOGAF 阶段 G） |
| `/diagrams` | DrawIO 图 |
| `/soaw` | Statement of Architecture Work 文档 |
| `/adr` | Architecture Decision Records |
| `/users`、`/roles` | 用户和角色管理（仅管理员） |
| `/settings` | 应用设置（徽标、货币、SMTP、AI、模块开关） |
| `/servicenow` | 与 ServiceNow CMDB 的双向同步 |
| `/events`、`/notifications` | 审计跟踪和用户通知（包括 SSE 流） |

---

## 分页、过滤和排序

列表端点接受一组一致的查询参数：

| 参数 | 描述 |
|------|------|
| `page` | 页码（从 1 开始） |
| `page_size` | 每页条目数（默认 50，最多 200） |
| `sort_by` | 排序字段（例如 `name`、`updated_at`） |
| `sort_dir` | `asc` 或 `desc` |
| `search` | 全文过滤（若支持） |

每个端点的资源专属过滤器都在上方的实时参考中文档化（例如 `/cards` 接受 `type`、`status`、`parent_id`、`approval_status`）。

---

## 实时事件（Server-Sent Events）

`GET /api/v1/events/stream` 是一个长连接 SSE，会在事件发生时实时推送（card 创建、更新、批准等）。任何支持 SSE 的 HTTP 客户端都可以订阅 — 适合构建实时仪表板或外部通知桥。

可选的查询参数 `scope` 决定该连接传送的内容：

| `scope` | 您会收到的内容 |
|---|---|
| `all` （默认） | 拥有 `admin.events` 权限时，接收实例上的所有事件；没有该权限时，仅接收发给您的事件（例如您自己的新通知）。 |
| `self` | 无论权限如何，仅接收发给您的事件。 |

Web 应用使用 `scope=self` 连接：它只需要您自己的通知来刷新铃铛和徽章。落后过多（超过 256 个未读事件）的客户端会被断开，停止读取 60 秒的客户端同样会被断开（服务器会放弃它）；请重新连接，并重新读取您需要保持同步的内容，因为断开期间发布的事件不会重放。标准 SSE 客户端（例如浏览器的 `EventSource`）会自动重连。已打开的连接还会每三分钟对照账户检查一次，当会话已结束或打开连接时所依据的权限已不存在时，连接会被关闭。

---

## 代码生成

由于 API 完全由 OpenAPI 3 描述，你可以为各主流语言生成强类型客户端：

```bash
# 下载规范（无需运行实例）
curl https://docs.turbo-ea.org/api/openapi.json -o turbo-ea-openapi.json

# 生成 Python 客户端
openapi-generator-cli generate \
  -i turbo-ea-openapi.json \
  -g python \
  -o ./turbo-ea-client-py

# …或 TypeScript、Go、Java、C# 等
```

对于 Python 自动化，最简单的做法通常是使用 `httpx` 或 `requests` 手写调用 — API 足够小，生成器很少值得引入这一额外依赖。

---

## 速率限制

身份验证敏感端点（登录、注册、重置密码）通过 `slowapi` 限速以防御暴力破解。其他端点默认不限速；如果需要为重型自动化脚本节流，请在客户端或反向代理层面进行控制。

---

## 版本控制与稳定性

- API 通过 `/api/v1` 前缀进行版本控制。破坏性变更将以并行的 `/api/v2` 形式引入。
- 在 `v1` 内，添加性变更（新端点、新可选字段）可能在次要版本和补丁版本中发布。删除或合同变更则保留给主版本号变更。
- 当前版本通过 `GET /api/health` 报告，便于自动化系统检测升级。

---

## 故障排查

| 问题 | 解决方案 |
|------|----------|
| 你自己的实例上 `/api/docs` 返回 404 | 生产环境禁用了 Swagger UI。设置 `ENVIRONMENT=development` 并重启后端，或使用上方的实时参考。 |
| 上方的实时参考为空 | 检查浏览器控制台 — 嵌入会加载 `/api/openapi.json`；企业代理或严格的广告拦截器有时会阻止 CDN 上的脚本。 |
| `401 Unauthorized` | 令牌缺失、格式不正确或已过期。通过 `/auth/login` 或 `/auth/refresh` 重新认证。 |
| `403 Forbidden` | 令牌有效但用户缺少所需权限。请在 [用户与角色](users.md) 中检查角色配置。 |
| `422 Unprocessable Entity` | Pydantic 验证失败。响应体会列出无效字段及原因。 |
| 浏览器应用出现 CORS 错误 | 将前端来源加入 `.env` 中的 `ALLOWED_ORIGINS` 并重启后端。 |
