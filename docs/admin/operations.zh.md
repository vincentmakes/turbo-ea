# 运维与升级

本页是 Turbo EA 生产环境的运维指南：升级和数据库迁移如何工作、如何备份和回滚、建议运行哪些环境，以及大规模运行时容易踩到的坑。

## 生产镜像与版本锁定

发布在 `ghcr.io/vincentmakes/turbo-ea/*` 的镜像是运行生产环境的推荐方式——标准的 `docker-compose.yml` 默认拉取这些镜像，而从源码构建属于开发工作流。除了方便之外，发布的镜像还带有本地构建所不具备的供应链保障：每次发布都是多架构的（amd64 + arm64），使用 cosign 签名（无密钥 OIDC，可对照 GitHub Actions 工作流身份进行验证），并附带 SLSA 来源证明和 SBOM。镜像在发布时会因严重 CVE 被拦截，上线后每天重新扫描，并每周基于最新的 Alpine 仓库重新构建，因此基础镜像补丁会自动流入。如果贵组织在准入时强制执行镜像签名验证，cosign 签名可以直接接入——验证命令见[供应链](supply-chain.md)。

最重要的习惯：**锁定你的版本**。`:latest` 标签只在发布版本和每周重建时被重新指向——不是每次提交都会更新——因此它可能按照你无法控制的节奏发生变化。在 `.env` 中设置一个明确的标签：

```bash
TURBO_EA_TAG=2.23.1
```

基础用法见[锁定版本](../getting-started/setup.md)，完整的标签树和预发布渠道策略见[版本发布](../reference/releases.md)。

## 托管 PostgreSQL { #managed-postgresql }

在能够使用托管 PostgreSQL 服务的企业环境中——Azure Database for PostgreSQL、Amazon RDS / Aurora、Google Cloud SQL 或同类产品——让 Turbo EA 直接使用该服务是推荐的配置。自带的 `db` 容器只是一个零依赖的默认选项，并非必需：通过 `POSTGRES_*` 变量把后端指向你的实例，并跳过自带服务即可（见[使用现有 PostgreSQL](../getting-started/setup.md)）。

在 Kubernetes 上，[Helm chart](kubernetes.md) 将同样的托管数据库作为唯一受支持的数据库——它从不在集群内运行 PostgreSQL。

托管服务替你承担的事情：

- **备份与时间点恢复（PITR）**——自动化、保留期受管、可恢复到任意时刻，正是下文回滚策略所需要的。
- **高可用与故障转移**——可用区或跨区域冗余，无需自行运维复制。
- **引擎补丁、静态加密、网络隔离**——按贵组织的合规基线处理（私有终结点、IAM 集成）。

三件**不会**改变的事：后端在启动时仍会自行执行 Alembic 迁移（本页的升级模型完全相同）；`backend_data` 卷仍需要单独备份（文件附件和扩展不存放在 PostgreSQL 中）；`SECRET_KEY` 的保管责任仍在你。自带镜像搭载 PostgreSQL 18——你的服务商提供的任何较新的主版本都可以。

### 检查连接上限 { #check-the-connection-limit }

切换前唯一值得确认的设置就是连接上限。后端以单个进程运行，最多打开 **`DB_POOL_SIZE + DB_MAX_OVERFLOW` 个连接（默认为 30）**。自带的 `db` 容器允许 100 个连接，因此默认安装中从不会出现该问题；入门级托管套餐则常把数据库限制得更低，此时 PostgreSQL 会返回 `too many connections for database "turboea"`。

```sql
SELECT datname, datconnlimit FROM pg_database WHERE datname = 'turboea';
SELECT rolname, rolconnlimit FROM pg_roles    WHERE rolname = 'turboea';
SHOW max_connections;
```

`-1` 表示「无特定限制」。如果实际上限低于 30，请提高上限，或在 `.env` 中缩小连接池，并为备份和管理会话留出几个连接：

```dotenv
DB_POOL_SIZE=8
DB_MAX_OVERFLOW=2
DB_POOL_TIMEOUT=30
```

查看当前实际连接情况：

```sql
SELECT state, count(*) FROM pg_stat_activity WHERE datname = 'turboea' GROUP BY state;
```

## 升级如何工作：Alembic 迁移 { #how-upgrades-work-alembic-migrations }

数据库模式的兼容性由 [Alembic](https://alembic.sqlalchemy.org/) 自动处理。后端在启动时执行 `alembic upgrade head`，因此当前模式与新版本之间所有待执行的迁移都会——按顺序——在应用开始提供服务之前完成。

迁移按顺序编号且是累积的，这意味着跨版本升级是安全的：例如从 2.10 升级到 2.23，所有中间迁移都会依次执行。你不需要逐个经过每个次要版本。

几个值得了解的行为：

| 场景 | 启动时会发生什么 |
|---|---|
| 全新数据库 | 直接创建所有表并将数据库标记为 head——不会重放迁移。 |
| 已有数据库 | 待执行的迁移会在 API 可用之前自动运行。 |
| `RESET_DB=true` | 所有表被删除、重建并重新填充种子数据。切勿在生产环境设置。 |

在同一个主版本线内，迁移保持增量式且升级向后兼容——完整的约定见[兼容性策略](../reference/compatibility.md)。

!!! warning "切勿用旧版后端运行新版模式"
    Alembic 在启动时只向前迁移。旧代码面对更新的模式属于未定义行为——这是回滚的关键约束（见下文）。

## 升级流程 { #the-upgrade-procedure }

1. **阅读变更日志。** 查看当前版本与目标版本之间的 `CHANGELOG.md` 条目。不兼容的变更会提升主版本号。
2. **备份**数据库和数据卷（见下文）。
3. **提升标签并拉取：**

    ```bash
    TURBO_EA_TAG=2.24.0 docker compose pull
    docker compose up -d
    ```

4. **观察启动日志**，确认迁移在 API 开始提供服务之前顺利完成：

    ```bash
    docker compose logs -f backend
    ```

!!! note "维护窗口"
    迁移通常很快，但在大型清单上，某些数据迁移可能需要几分钟，期间后端不提供服务。请在维护窗口内安排升级。

### 及时知道有可用升级

与其盯着代码仓库，不如让实例主动告知：Turbo EA 每天检查是否有更新版本，并通过通知铃提醒管理员，附带版本号和发行说明。它从不下载或安装任何内容——上面的第 1 步仍然是先阅读变更日志。该检查默认开启，可在[管理 → 设置 → 常规](settings.md#update-notifications)中关闭；关闭后，气隙部署也不会再发出对外请求。升级完成后，所有用户都会在通知铃中收到应用已更新的提示，并可查看本次升级跨越版本的变更日志。 每条通知都始终显示自己当初公告的版本——说明内容来自镜像内置的变更日志——因此旧通知绝不会显示最新版本的说明。

## 备份

**每次升级前**都要备份，并且无论如何都应自动化每晚备份：

```bash
docker compose exec db pg_dump -U turboea turboea > backup-$(date +%F).sql
```

如果你修改过 `POSTGRES_USER` / `POSTGRES_DB`，请相应调整用户名和数据库名。对 `postgres_data` 卷做快照是等效的替代方案。若使用托管 PostgreSQL 服务（见上文「托管 PostgreSQL」一节），应优先使用服务商的自动备份和时间点恢复，而不是手工转储——不过偶尔做一次 `pg_dump` 作为可移植、不依赖服务商的副本仍然值得。

同时备份 **`backend_data`** 卷——它保存着文件附件、已安装的扩展和工作区传输包，这些都不存放在 PostgreSQL 中。

关于恢复能力还有两点：

- **定期测试恢复。** 从未被恢复过的备份只是一种希望，而不是一个方案。
- **归档的卡片是软删除的**，在永久清除前有 30 天的窗口——这是针对数据失误的安全网，与基础设施恢复是两回事。

## 回滚与恢复 { #rollback-and-recovery }

在生产环境中，模式迁移实际上是**只进不退的**：虽然 Alembic 技术上支持降级，但携带数据的迁移并不总能无损逆转，而且应用从不自动执行降级。可靠的回滚策略是：

1. 停止整个服务栈。
2. 恢复升级前做的数据库备份（托管 PostgreSQL：时间点恢复到升级前的那一刻）。
3. 将 `TURBO_EA_TAG` 改回上一个版本。
4. `docker compose up -d`——恢复后的数据库与旧代码的模式匹配，一切保持一致。

!!! warning "切勿只回滚镜像"
    只回滚镜像却保留已迁移的数据库，是自动迁移系统唯一无法保护你的组合。数据库备份和镜像标签必须一起变动。

## 恢复管理员访问权限 { #recovering-administrator-access }

Turbo EA 会拒绝最常把管理员挡在门外的两种改动：你无法把自己的角色改成非管理员，也无法停用自己的账户（见[用户与角色](users.md)）。剩下的就是普通情形——忘记密码，或者实例的唯一管理员已经离职。请按顺序逐条尝试；只有最后一步会触及数据库。

1. **请另一位管理员代劳。** 在 **Admin → 用户 → 编辑图标 → 密码** 中可以为任何本地账户设置新密码。这是常规途径，无需服务器访问权限。
2. **使用自助重置。** 登录页上的**忘记密码**链接会通过邮件发送重置链接。它只对本地账户有效，且必须[已配置 SMTP](settings.md)——没有邮件服务器的实例就没有自助重置。SSO 账户没有可重置的密码；请在身份提供方处修正。
3. **在数据库中重置。** 仅当已经没有任何人能以管理员身份登录时才这样做。

### 直接在数据库中重置密码

请使用应用自身的哈希函数生成哈希值，这样存入的值才与登录校验所期望的完全一致。不要用 `htpasswd` 或 `openssl` 自行拼凑：

```bash
docker compose exec -it backend python -c \
  "from app.core.security import hash_password; print(hash_password(input('New password: ')))"
```

在提示符处输入密码，可避免它进入 shell 历史记录。复制输出的 `$2b$…` 一行，然后：

```bash
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U turboea -d turboea -c \
  "UPDATE users
      SET password_hash = '<在此粘贴哈希值>',
          auth_provider = 'local',
          is_active = true,
          password_setup_token = NULL,
          sessions_valid_after = now()
    WHERE lower(email) = lower('admin@example.com');"
```

每个子句都有存在的理由，因为登录会逐一校验：

| 子句 | 为何需要 |
|---|---|
| `password_hash` | 新的凭据。请保留单引号——bcrypt 哈希中含有 `$`，否则会被 shell 展开。 |
| `auth_provider = 'local'` | 密码永远无法认证标记为 SSO 的账户。 |
| `is_active = true` | 未激活的账户是在密码校验*之后*被拒绝的，看上去与密码错误一模一样。 |
| `password_setup_token = NULL` | 作废尚未使用的邀请链接，使其日后无法覆盖你刚刚设置的密码。 |
| `sessions_valid_after = now()` | 在所有地方注销该账户：在此时刻之前开始的会话会被拒绝。 |

如果该账户同时被降级，可在同一条语句中加上 `role = 'admin'` 来恢复角色。

正常应返回 `UPDATE 1`。`UPDATE 0` 表示没有匹配到任何行——邮箱地址按录入时的原样存储，正是两侧的 `lower()` 才让比较不区分大小写。先确认目标行：

```bash
docker compose exec -T db psql -U turboea -d turboea -c \
  "SELECT email, role, is_active, auth_provider FROM users ORDER BY email;"
```

另有两点值得了解：

- **调整连接参数。** 若你改过 `POSTGRES_USER` / `POSTGRES_DB`，请换成自己的值。使用托管 PostgreSQL 服务时并没有 `db` 容器——请直接用 `psql` 连接。
- **AI 工具保持连接。** 上述语句结束的是账户的浏览器会话，而不是其 AI 工具的连接，这些连接会自行续期。如果账户可能已被滥用，请在[活动连接](mcp.md#active-connections)中撤销它们。在应用内更改密码会自动结束两者（参见[会话持续多久](#how-long-a-session-lasts)）。

!!! note "这是「不要直接编辑数据库」的唯一许可例外"
    直接编辑数据库在其他场合都是一个坑，这是有道理的。此处的做法之所以安全，是因为它只更新 `users` 表中某一行的少数几列：不改动任何模式，因而不会与未来的迁移冲突；而且从定义上讲，这正是界面和 API 无法自行修复的唯一状态——你需要访问权限才能恢复访问权限。

## 会话持续多久 { #how-long-a-session-lasts }

会话令牌的有效期为 24 小时（`ACCESS_TOKEN_EXPIRE_MINUTES`）。Web 应用在使用期间会为其续期，自登录起最长 **30 天**（`SESSION_MAX_AGE_DAYS`，至少为 1）；之后需要重新登录。AI 工具的连接有[其自身的期限](mcp.md#connection-lifetime)。

出现以下情况时，会话会提前结束：

- 账户的**密码**被本人或管理员更改或重置；
- 账户的**登录方式**在本地与 SSO 之间切换；
- 账户被**停用**，或其限时访问到期。

此时该用户会在所有浏览器中被注销，前三种情况还会断开其 AI 工具的连接。用户在某个浏览器中更改自己的密码时，该浏览器保持登录状态。

## 日志与审计流 { #logging-and-the-audit-stream }

Turbo EA 的每个容器都把日志写到标准输出，不会写自己的日志文件，因此应查看 `docker compose logs <service>`——或 `kubectl logs`，或您平台的日志查看器。需要关注三个数据流：

| 数据流 | 容器 | 内容 |
|--------|------|------|
| **应用日志** | `backend` | 启动、迁移、后台任务、警告和错误。在非开发环境（`ENVIRONMENT` 设为 `development` 以外的任何值）中，每一行都是一个带有 `timestamp`、`level`、`logger` 和 `message` 的 JSON 对象，可直接供日志聚合器使用；在开发环境中则是便于阅读的文本。后端不会记录每个请求——这由边缘 nginx 负责 |
| **审计流** | `backend` | [审计日志](audit-log.md)中**安全与管理**子标签页的每一条条目，在存储的同一时刻通过日志记录器 `turbo_ea.audit` 写为一行 JSON。按该日志记录器名称筛选即可将其与其他日志分开 |
| **访问日志** | `nginx` | 每个 HTTP 请求一行，采用 nginx 标准的 `combined` 格式——客户端地址、时间、请求行、状态、响应大小、引用页和用户代理——另有 nginx 的错误日志 |

```bash
docker compose logs -f backend | grep turbo_ea.audit   # 仅审计流
docker compose logs -f nginx                            # 每个 HTTP 请求
```

### 将日志发送到 SIEM

Turbo EA 没有内置的 SIEM 连接器，也不需要：像收集任何其他工作负载那样收集它的容器输出，并在接收端筛选或路由 `turbo_ea.audit` 行。

- **Docker Compose。** 针对 Docker 日志文件运行您的 SIEM 提供的采集器（Fluent Bit、Vector，或 Elastic、Splunk、Datadog 的代理），或在 compose 覆盖文件中为 `backend` 和 `nginx` 服务指定一个[日志驱动](https://docs.docker.com/engine/logging/configure/)：

    ```yaml
    services:
      backend:
        logging:
          driver: syslog
          options:
            syslog-address: "tcp://siem.example.internal:514"
            tag: "turbo-ea-backend"
    ```

- **Kubernetes。** 集群的日志采集器（例如 Fluent Bit 这样的 DaemonSet）已经在读取 Pod 输出；无需修改 [Helm chart](kubernetes.md)。
- **托管容器服务。** Azure Container Apps 把容器输出发送到 Log Analytics，Cloud Run 发送到 Cloud Logging，Fargate 上的 ECS 发送到 CloudWatch Logs（参见[托管容器服务](managed-containers.md)）；从那里转发即可。

Docker 默认的 `json-file` 驱动只会把容器日志保留到日志轮转或容器被删除为止，因此 SIEM 中的副本才是持久的那一份。数据库会在[保留期限](audit-log.md#retention)内（默认 365 天）保留审计条目的自身副本。

## 环境与发布治理

对大多数组织而言，**两套环境**（预发 + 生产）就足够了，因为升级用的是厂商发布的镜像，而不是自定义构建——你在做验证，不是在做开发。只有在构建自定义扩展或重度集成时，完整的 Dev/SIT/UAT/Prod 链路才更有价值。

| 环境 | 用途 | 说明 |
|---|---|---|
| 开发 / 沙箱（可选） | 试验元模型变更、演示 | `SEED_DEMO=true` 加载演示数据集；`RESET_DB=true` 提供全新起点。 |
| 预发（Staging） | 优先验证新版本 | 数据接近生产；最先接收新标签。 |
| 生产 | 锁定标签、备份、维护窗口内升级 | 永远不用 `latest`，永远不用 `RESET_DB`。 |

把真实数据引入预发环境的两种好方法：

- **[工作区传输](workspace-transfer.md)**：将生产工作区导出为 `.zip` 包并导入预发环境。预发环境保留自己的登录（SSO）、AI 提供商和电子邮件设置：这些设置以及所有密码和密钥，从不属于任何包。
- **数据库恢复**：把生产的 `pg_dump` 恢复到预发数据库（在托管服务上，克隆或对生产实例做时间点恢复同样很好用）。数据库中的加密密钥派生自 `SECRET_KEY`，因此预发环境要么使用相同的 `SECRET_KEY`，要么在那里重新录入集成凭据。

治理层面：

- 把 `.env` 文件和锁定的 `TURBO_EA_TAG` 当作「配置即代码」——保存在内部 Git 中，把升级变成一次经过评审的变更（一个提升标签的 pull request）。
- 由于预发和生产拉取的是同一个锁定的 GHCR 标签，你验证的正是将要晋级的、逐字节相同的制品。
- 先升级预发 → 观察运行几天 → 再把同一个标签晋级到生产。

## 常见的坑

1. **不锁定就运行 `latest`**——一次例行的 `docker compose pull` 会变成计划外的升级和计划外的迁移，节奏由发布日程决定而不是由你决定。
2. **不备份就升级**——迁移只进不退；备份*就是*你的回滚手段。
3. **丢失或更改 `SECRET_KEY`**——它既签发 JWT，*又*派生存储密钥的加密密钥（SMTP、SSO、ServiceNow 凭据）。更改它会让已存储的密钥无法解密，并且必须重新信任在「扩展」页面上信任的扩展发布者（参见[受信任发布者列表的保存位置](extensions.md#where-the-list-of-trusted-publishers-is-kept)）。请像对待数据库凭据一样对待它：入库保管、保持稳定、做好备份。
4. **环境文件里遗留 `RESET_DB=true`**——它每次启动都会不折不扣地执行字面含义。
5. **直接编辑数据库**——模式状态由 Alembic 掌管，手工 DDL 会与未来的迁移冲突。数据也一样：请通过 API 或界面操作，以保证权限、审计事件和数据质量重算的正确性。唯一获准的例外是[恢复管理员访问权限](#recovering-administrator-access)——也就是已经没有任何人能登录去使用 API 或界面的情形。
6. **不持久化数据卷**——`postgres_data` 和 `backend_data` 必须在容器重建后仍然存在；确认你的快照和备份工具同时覆盖两者。
7. **只回滚镜像而不恢复数据库**——见上文「回滚与恢复」一节。
8. **切换到托管 PostgreSQL 却未检查其连接上限**——后端默认最多需要 30 个连接。上限更低时，正常使用中就会出现 `too many connections for database "turboea"`；见上文「检查连接上限」一节。
