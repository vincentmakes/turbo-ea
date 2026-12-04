# 计算

**计算**功能（**管理 > 元模型 > 计算**标签页）允许您定义**在卡片保存时自动计算字段值的公式**。这对于从架构数据中派生指标、评分和聚合非常强大。

## 工作原理

1. 管理员定义一个针对特定卡片类型和字段的公式
2. 当该类型的任何卡片被创建或更新时，公式自动运行
3. 结果写入目标字段
4. 目标字段在卡片详情页面标记为**只读**（用户看到「计算字段」徽章）

## 创建计算

![计算编辑器](../assets/img/zh/83_admin_calculation_editor.png)

点击 **+ 新建计算**并配置：

| 字段 | 描述 |
|------|------|
| **名称** | 计算的描述性名称 |
| **目标类型** | 此计算适用的卡片类型 |
| **目标字段** | 存储结果的字段。可以是目标类型的数字、成本、百分比、文本、单选或布尔字段（参见[计算可以作用于什么](#what-a-calculation-can-target)） |
| **公式** | 要执行的表达式（参见下方语法） |
| **执行顺序** | 同一类型存在多个计算时的执行顺序（数字越小越先执行） |
| **将空数值视为零** | 空的数值字段按 `0` 求值，而不是报错（参见[处理空值](#handling-empty-values)） |
| **每晚重新计算** | 每天对该类型的每张活动卡片重新运行一次计算，适用于读取日期的公式（参见[使用日期](#working-with-dates)） |

新建的计算默认处于未激活状态。请在列表中使用**激活**开关将其打开。
在此之前它不会计算任何内容：其目标字段仍可编辑，保存卡片不会运行它，其所在行上的**重新计算**也不可用。

### 计算可以作用于什么 { #what-a-calculation-can-target }

**目标字段**列表提供所选卡片类型中以下类型的字段：

| 字段类型 | 公式应返回的内容 |
|------------|--------------------------------|
| **数字**、**成本**、**百分比** | 一个数字 |
| **文本** | 一段文本 |
| **单选** | 该字段某个选项的键 |
| **布尔** | `True` 或 `False` |

其他所有字段都不在列表中，无法被计算：

* **多行文本**、**日期**、**URL** 和**多选**字段；
* **标签**。标签组不是卡片类型的字段，因此计算既不能设置卡片的标签，也不能读取标签。若要根据其他值得出一个标签，请为该卡片类型添加一个单选字段并将其作为目标。

## 公式语法

公式使用安全的沙箱表达式语言。您可以引用当前卡片的字段、关联卡片与子卡片、父卡片以及生命周期日期。

!!! warning "请使用字段键，而非字段标签"
    字段通过其**键**引用，通常为驼峰式（`costTotalAnnual`），而不是卡片上显示的标签
    （`年度总成本`）。不存在的名称会解析为 `None`，对 `None` 做任何算术运算都会失败，
    并返回一个笼统的**求值错误**。

    您可以在**管理 > 元模型 >** *（卡片类型）* 中打开该字段，查看它的**键**。更简单的方式：
    在公式编辑器中，公式输入框下方的标签列出了所选类型每个字段的 `data.<键>`，输入
    `data.` 即可打开自动补全。

### 上下文变量

| 变量 | 描述 | 示例 |
|------|------|------|
| `data.<字段键>` | 当前卡片的任何自定义字段，通过其键引用 | `data.costTotalAnnual` |
| `data.name`、`data.description`、`data.status`、`data.subtype`、`data.approval_status`、`data.reference` | 卡片的内置属性 | `data.subtype` |
| `data.lifecycle.<阶段>` | 生命周期日期，阶段为 `plan`、`phaseIn`、`active`、`phaseOut` 或 `endOfLife` | `data.lifecycle.endOfLife` |
| `relations.<关系类型键>` | 通过该关系类型连接的卡片数组，两个方向均包含 | `relations.relAppToITC` |
| `relation_count.<关系类型键>` | 通过该关系类型连接的卡片数量 | `relation_count.relAppToITC` |
| `children` | 直接子卡片数组（层级类型） | `SUM(PLUCK(children, "attributes.costTotalAnnual"))` |
| `children_count` | 直接子卡片数量 | `children_count` |
| `parent` | 父卡片（包含 `id`、`name`、`type`、`subtype`、`attributes`、`lifecycle` 的对象），根卡片则为 `None` | `IF(parent, parent.attributes.businessCriticality, data.businessCriticality)` |
| `parent.lifecycle.<phase>` | 父卡片的某个生命周期日期，阶段与 `data.lifecycle` 相同 | `IF(parent, parent.lifecycle.endOfLife, None)` |
| `hierarchy_level` | 当前卡片在其父子层级中的深度（`1` = 根，无上限）。非层级卡片类型为 `1` | `hierarchy_level * 10` |

关系类型键即**管理 > 元模型 > 关系**中显示的键，例如 `relAppToITC` 或
`relInitiativeToApp`。方向无关紧要：无论卡片位于源端还是目标端，都能通过同一个键找到该关系
类型。已归档的卡片不会出现在 `relations`、`relation_count` 和 `children` 中。

### 读取关联卡片上的字段 { #reading-fields-off-a-related-card }

`relations.<关系类型键>` 和 `children` 中的每一项都是一个包装对象，而不是关联卡片字段本身：

```json
{
  "id": "8f1c…",
  "name": "NexaCore ERP",
  "type": "Application",
  "attributes":     { "costTotalAnnual": 45000, "businessCriticality": "missionCritical" },
  "lifecycle":      { "active": "2021-03-01", "endOfLife": "2029-12-31" },
  "rel_attributes": { "costTotalAnnual": 12000 },
  "rel_lifecycle":  { "active": "2024-01-01" }
}
```

* `attributes` 保存关联卡片自身的字段值。
* `lifecycle` 保存关联卡片的生命周期日期，阶段键与 `data.lifecycle` 相同（`plan`、`phaseIn`、
  `active`、`phaseOut`、`endOfLife`）。没有日期的卡片，其 `lifecycle` 为空。
* `rel_attributes` 保存**存放在连接本身上**的值，前提是该关系类型定义了属性模式。例如
  `relAppToITC` 自带一个 `costTotalAnnual`，因此您可以记录某个应用在某个 IT 组件上的支出。
* `rel_lifecycle` 保存**存放在连接本身上**的日期，前提是该关系有日期。`relations` 只列出今天
  生效的关系，因此这些日期是当前关系的开始和结束：已经结束或尚未开始的关系不在列表中。

`children` 中的条目以及 `parent` 也带有 `lifecycle`，但没有 `rel_attributes` 或
`rel_lifecycle`：父子连接不是关系。

这对 `PLUCK` 和 `FILTER` 很关键：它们接收的是键路径，因此需要 `attributes.` 前缀才能取到
字段：

```
# 汇总该应用所使用 IT 组件的年度成本
SUM(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))

# 改为汇总记录在每条「应用—组件」连接上的成本
SUM(PLUCK(relations.relAppToITC, "rel_attributes.costTotalAnnual"))

# 这些 IT 组件中最早的生命终止日期
EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife"))
```

直接提取 `"costTotalAnnual"` 这样的裸键，会在包装对象上查找，结果什么都找不到，返回一个全
是 `None` 的列表，而 `SUM` 会把它汇报为 `0`。一条关系公式若顽固地返回 `0`，几乎总是缺少
`attributes.` 前缀。

### 处理空值 { #handling-empty-values }

没有值的字段会解析为 `None`，而算术表达式中的 `None` 会引发错误。请用 `COALESCE` 包裹每个
可能为空的字段：

```
COALESCE(data.licenseCost, 0) + COALESCE(data.supportCost, 0) + COALESCE(data.infraCost, 0)
```

`SUM`、`AVG`、`MIN` 和 `MAX` 本身就会跳过非数值项，因此无需额外保护。

### 使用日期 { #working-with-dates }

日期字段以及每个生命周期日期，都会以 `YYYY-MM-DD` 格式的文本传入公式。以下函数可处理它们：

* `TODAY()` 以相同格式返回今天的日期。
* `DAYS_BETWEEN(start, end)` 返回从 `start` 到 `end` 的整天数。当 `end` 早于 `start` 时为负数；任一方为空或不是日期时为 `None`，因此空的日期字段不会导致公式报错。
* `YEAR(date)`、`MONTH(date)` 和 `DAY(date)` 以数字形式返回日期的一部分：年份、月份（1 到 12）和当月的日（1 到 31）。对于空值或不是日期的值，它们都返回 `None`。
* `EARLIEST(list)` 和 `LATEST(list)` 返回列表中最早和最晚的日期，例如 `PLUCK` 从关联卡片构建的列表。空条目会被跳过，列表中没有日期时结果为 `None`。`MIN` 和 `MAX` 只读取数字，因此无法做到这一点。

**距某个日期字段还剩多少天：**
```
DAYS_BETWEEN(TODAY(), data.endDate)
```

**卡片进入活动状态以来的天数：**
```
DAYS_BETWEEN(data.lifecycle.active, TODAY())
```

**用标记代替数字：**
```
IF(data.endDate is None, None, IF(data.endDate < TODAY(), "expired", "current"))
```

**某个日期是否落在当前年份？**
```
YEAR(data.endDate) == YEAR(TODAY())
```

**日期所在的季度（1 到 4）：**
```
IF(data.endDate is None, None, (MONTH(data.endDate) + 2) // 3)
```

**距离某应用使用的第一个 IT 组件到达生命终止还有多少天：**
```
DAYS_BETWEEN(TODAY(), EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife")))
```

**距离其中第一个关系本身结束还有多少天：**
```
DAYS_BETWEEN(TODAY(), EARLIEST(PLUCK(relations.relAppToITC, "rel_lifecycle.endOfLife")))
```

生命周期日期在所有出现的地方用法相同：卡片自身用 `data.lifecycle.<phase>`，其父卡片用 `parent.lifecycle.<phase>`，在关联卡片或 `children` 上则用键路径 `"lifecycle.<phase>"`（参见[读取关联卡片上的字段](#reading-fields-off-a-related-card)）。公式编辑器在**可用字段**下列出五个 `data.lifecycle` 日期，并在输入 `data.lifecycle.` 之后给出建议。

这种格式的日期可以直接用 `<`、`<=`、`>`、`>=` 和 `==` 正确比较，如最后一个示例所示。求差值请使用 `DAYS_BETWEEN`：把一个日期减去另一个日期会报错。

!!! warning "使用 TODAY() 的公式需要「每晚重新计算」"
    计算值是被存储的，默认只在卡片保存时重新计算（参见[计算何时运行](#when-calculations-run)）。因此倒计时会停留在每张卡片上次保存当天的数字。请在该计算上开启**每晚重新计算**以保持其最新。如果某个计算使用了 `TODAY()` 却未开启该开关，列表会显示警告。

「今天」是服务器所在的 UTC 日期，对所有用户相同：临近午夜时，它可能与您自己时钟上的日期不同。

### Initiative 卡片上的 PPM 数据 { #ppm-data-on-initiative-cards }

`ppm` 根将 PPM 模块的数据开放给公式：预算行与成本行，按 capex 与 opex 拆分并按财年细分 —— 这是卡片上汇总后的 `data.costBudget` / `data.costActual` 属性无法提供的细节 —— 以及举措的交付数据：整体完成率、工作包、任务与风险，以及最新的状态报告。

| 变量 | 描述 |
|----------|-------------|
| `ppm.capexBudget`, `ppm.opexBudget`, `ppm.totalBudget` | 计划预算，来自 PPM 预算行 |
| `ppm.capexPlanned`, `ppm.opexPlanned`, `ppm.totalPlanned` | PPM 成本行上的计划金额 |
| `ppm.capexActual`, `ppm.opexActual`, `ppm.totalActual` | PPM 成本行上的实际金额 |
| `ppm.byYear` | 按财年划分的同样九项指标，形式为列表 `{year, capexBudget, …}` |
| `ppm.currentFiscalYear` | 今天所属的财年 |
| `ppm.unscheduledPlanned`, `ppm.unscheduledActual` | 没有日期的成本行：计入合计，但不属于任何财年 |
| `ppm.unscheduledCapexActual` | 这些没有日期的成本行中的资本支出实际值 |
| `ppm.unscheduledOpexActual` | 这些没有日期的成本行中的运营支出实际值 |
| `ppm.completion` | 整体完成率（%）—— 顶层工作包的平均值，与举措「概览」选项卡上显示的数字完全一致 |
| `ppm.wbsCount`, `ppm.milestoneCount` | 工作包数量与里程碑数量 |
| `ppm.taskCount`, `ppm.tasksTodo`, `ppm.tasksInProgress`, `ppm.tasksDone`, `ppm.tasksBlocked` | 任务数量：总数及按状态统计 |
| `ppm.tasksOverdue` | 已过截止日期但尚未完成的任务 |
| `ppm.riskCount`, `ppm.risksOpen`, `ppm.riskScoreMax` | PPM 风险：全部、仍未关闭的，以及最高风险评分 |
| `ppm.reportCount`, `ppm.reportDate` | 状态报告的数量，以及最新一份的日期（尚无报告时为 `None`） |
| `ppm.scheduleHealth`, `ppm.costHealth`, `ppm.scopeHealth` | 最新状态报告的健康标记：`onTrack`、`atRisk` 或 `offTrack`（尚无报告时为 `None`） |

`data.costBudget` / `data.costActual` 和 `ppm.totalBudget` 是所有财年的合计。若计算成本字段要表示某一年的数字，应从 `ppm.byYear` 读取该年，并使用 `ppm.currentFiscalYear`，而不是在公式中手写年份，否则财年更替后就会过时。成本报告和仪表板已只按当前财年计入举措自身的预算和实际成本。

`byYear` 是列表而非以年份为键的对象，因此常规的 `FILTER` 和 `PLUCK` 函数可直接作用于它：

```
# 所有年度的 capex 预算合计
ppm.capexBudget

# 仅当前财年的 capex 预算
SUM(PLUCK(FILTER(ppm.byYear, "year", ppm.currentFiscalYear), "capexBudget"))

# 与此卡片关联的每个举措的 capex 预算
SUM(PLUCK(relations.relInitiativeToApp, "ppm.capexBudget"))

# 整体进度，以及来自最新状态报告的交付标记
ppm.completion
IF(ppm.tasksOverdue > 0, "At risk", COALESCE(ppm.scheduleHealth, "No report"))
```

* **财年以其结束所在的日历年命名。** 若财年起始月为 10 月，则 2025 年 10 月 15 日属于 FY2026，2025 年 9 月 30 日属于 FY2025。使用默认的 1 月起始时，财年就等于日历年。
* **预算行与成本行的年份来源不同。** 预算行携带的是您填写的财年；成本行的年份由其日期推导。若贵组织按期间*开始*的年份为财年命名，两者就会不一致。
* `total*` 是所有行的合计，而非 `capex + opex`。类别不属于两者之一的行（例如来自导入）仍计入合计。
* 非举措类型的卡片读取所有 `ppm` 指标均为 `0`，且 `byYear` 为空，因此在错误类型上的公式返回零而不是报错。最新报告的字段读取为 `None` 而非 `0` ——「尚无报告」与「进度正常」是两回事 —— 因此请用 `COALESCE` 加以保护。

编辑 PPM 预算行或成本行、工作包、任务、风险或状态报告都会重新运行该举措的计算，因此由此派生的一切会立即更新，且该变更会出现在卡片的**历史**选项卡中。通过关系读取*另一张*卡片 PPM 数据的卡片则不会刷新 —— 参见[计算何时运行](#when-calculations-run)。

#### 在卡片或门户上显示举措进度 { #show-initiative-progress-on-a-card-or-a-portal }

举措的进度显示在其「概览」选项卡上；而卡片和已发布的门户只会显示属性。要把同一个数字放到卡片和[门户网站](web-portals.md)中：

1. 在**管理 → 元模型**中，为 Initiative 类型添加一个**百分比**类型的字段 —— 例如 `progress`，标签为*进度*。它会渲染为进度条。
2. 在**管理 → 计算**中，为 Initiative 添加一项计算，公式为 `ppm.completion`，目标为该字段，并启用它。
3. 在门户的属性中，为卡片列表和详情视图勾选该字段。

此后，将任务标记为已完成、编辑工作包的完成率或删除其中一项，都会在卡片显示的任何位置移动这条进度条。

#### 沿举措层级汇总 PPM 数值 { #rolling-ppm-figures-up-the-initiative-hierarchy }

PPM 投资组合看板会为没有自己预算行或成本行的上级显示其下举措的合计，但该数值只存在于看板上。要在项目群上（包括清单、报表和门户中）显示其下所有内容的预算，只需使用一项读取其下级结果的计算：

1. 在**管理 → 元模型**中，为 Initiative 类型添加一个**成本**类型的字段 —— 例如 `rolledUpBudget`，标签为*汇总预算*。
2. 在**管理 → 计算**中，为 Initiative 添加一项计算，公式为 `ppm.totalBudget + SUM(PLUCK(children, "attributes.rolledUpBudget"))`，目标为该字段，并启用它。
3. 从列表中手动运行一次，为已有的举措填入数值。

同一个公式适用于每个层级：项目把自身预算加上零，项目群把自身预算加上其各项目的汇总值，依此向上类推。由于每个层级读取的是其下级持有的值，顺序很重要，而 Turbo EA 会处理好这一点：手动运行会从最深的层级开始处理层级结构；预算行、成本行、工作包、任务、风险或状态报告发生变更时，会从直接上级开始依次重新运行该举措所有上级的计算。把 `ppm.totalBudget` 换成 `ppm.totalActual`、`ppm.capexBudget` 或任何其他 `ppm` 度量，即可汇总其他数值 —— 每个数值一个字段。

### 内置函数

| 函数 | 描述 | 示例 |
|------|------|------|
| `IF(condition, true_val, false_val)` | 条件逻辑。只有被选中的分支会被求值 | `IF(data.businessCriticality == "missionCritical", 100, 25)` |
| `SUM(array)` | 数值求和 | `SUM(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))` |
| `AVG(array)` | 数值平均 | `AVG(PLUCK(children, "attributes.numberOfUsers"))` |
| `MIN(array)` | 最小值 | `MIN(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))` |
| `MAX(array)` | 最大值 | `MAX(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))` |
| `COUNT(array)` | 项目数量 | `COUNT(relations.relAppToInterface)` |
| `ROUND(value, decimals)` | 四舍五入 | `ROUND(data.costTotalAnnual / 12, 2)` |
| `ABS(value)` | 绝对值 | `ABS(data.budgetVariance)` |
| `LN(value)` | 自然对数。对零、负数和非数值输入返回 `None` | `LN(data.numberOfUsers)` |
| `COALESCE(a, b, ...)` | 第一个非空值 | `COALESCE(data.customScore, 0)` |
| `LOWER(text)` | 文本转小写 | `LOWER(data.productName)` |
| `UPPER(text)` | 文本转大写 | `UPPER(data.subtype)` |
| `CONCAT(a, b, ...)` | 连接字符串 | `CONCAT(data.name, " (", data.subtype, ")")` |
| `CONTAINS(text, search)` | 检查文本是否包含子串 | `CONTAINS(data.description, "legacy")` |
| `PLUCK(array, 键路径)` | 从每项中提取一个键路径 | `PLUCK(relations.relAppToITC, "attributes.costTotalAnnual")` |
| `FILTER(array, 键路径, value)` | 保留键路径等于指定值的项目 | `FILTER(relations.relOrgToApp, "attributes.hostingType", "onPremise")` |
| `MAP_SCORE(value, mapping)` | 将分类值映射为分数 | `MAP_SCORE(data.businessCriticality, {"missionCritical": 3, "businessCritical": 2})` |
| `TODAY()` | 今天的日期（UTC），格式为 `YYYY-MM-DD`，即日期字段的存储形式 | `data.endDate < TODAY()` |
| `DAYS_BETWEEN(start, end)` | 从 `start` 到 `end` 的整天数。任一方为空或不是日期时返回 `None` | `DAYS_BETWEEN(TODAY(), data.endDate)` |
| `YEAR(date)` | 日期的年份。为空或不是日期时返回 `None` | `YEAR(data.endDate) == YEAR(TODAY())` |
| `MONTH(date)` | 日期的月份，1 到 12。为空或不是日期时返回 `None` | `(MONTH(data.endDate) + 2) // 3` |
| `DAY(date)` | 日期在当月的日，1 到 31。为空或不是日期时返回 `None` | `DAY(data.lifecycle.active)` |
| `EARLIEST(array)` | 列表中最早的日期，格式为 `YYYY-MM-DD`。空条目会被跳过；没有日期时为 `None` | `EARLIEST(PLUCK(relations.relAppToITC, "lifecycle.endOfLife"))` |
| `LATEST(array)` | 列表中最晚的日期，格式为 `YYYY-MM-DD`。空条目会被跳过；没有日期时为 `None` | `LATEST(PLUCK(children, "lifecycle.active"))` |

安全的 Python 内置函数 `len`、`str`、`int`、`float`、`bool`、`abs`、`round`、`min`、`max`
和 `sum` 同样可用，常规运算符和比较运算符也可以使用。

### 公式示例 { #example-formulas }

**同一张卡片上多个成本字段求和：**
```
COALESCE(data.licenseCost, 0) + COALESCE(data.supportCost, 0) + COALESCE(data.infraCost, 0)
```

**某个应用所使用 IT 组件的年度总成本：**
```
SUM(PLUCK(relations.relAppToITC, "attributes.costTotalAnnual"))
```

**基于关键性的风险评分：**
```
IF(data.businessCriticality == "missionCritical", 100, IF(data.businessCriticality == "businessCritical", 75, 25))
```

**关联接口数量：**
```
relation_count.relAppToInterface
```

**某个组织中本地部署应用的数量：**
```
COUNT(FILTER(relations.relOrgToApp, "attributes.hostingType", "onPremise"))
```

**从子卡片汇总成本：**
```
SUM(PLUCK(children, "attributes.costTotalAnnual"))
```

**TIME 模型定位（Tolerate / Invest / Migrate / Eliminate）**，与您在新建计算时于**管理员 → 元模型 → 计算**中的**公式参考**面板看到的示例相同。目标类型 = `Application`，目标字段 = `timeModel`。它读取内置的**功能适用性**和**技术适用性**字段，因此在全新安装上无需添加任何字段即可使用：
```
# ── TIME Model (Tolerate / Invest / Migrate / Eliminate) ──
# Target: Application → TIME Model. Uses the built-in fields
# functionalSuitability and technicalSuitability.
#
# Each rating maps to a 1-4 score (4 = best); threshold 2.5:
#   Invest    = high functional + high technical
#   Migrate   = high functional + low technical
#   Tolerate  = low functional  + high technical
#   Eliminate = low functional  + low technical
#
ff = MAP_SCORE(data.functionalSuitability, {"perfect": 4, "appropriate": 3, "insufficient": 2, "unreasonable": 1})
tf = MAP_SCORE(data.technicalSuitability, {"fullyAppropriate": 4, "adequate": 3, "unreasonable": 2, "inappropriate": 1})
IF(ff is None or tf is None, None, IF(ff >= 2.5, IF(tf >= 2.5, "invest", "migrate"), IF(tf >= 2.5, "tolerate", "eliminate")))
```

如示例所示，公式可以跨多行书写。形如 `名称 = 表达式` 的一行会保存一个中间值供后续行复用，
而最后一行的值就是写入目标字段的结果。

这也是 [EA 新手指南](../beginners-guide/customise-the-metamodel.md#option-derive-a-field-automatically-with-a-calculation)所引用的工作示例。

支持使用 `#` 添加**注释**：
```
# Calculate weighted risk score
IF(data.businessCriticality == "missionCritical", data.riskScore * 2, data.riskScore)
```

## 验证与测试

公式编辑器提供两种不同的检查，两者行为并不相同：

* **验证**在一张合成卡片上运行公式。每个数值字段都会被赋予虚拟值 `1`，而且这张卡片
  **没有关系、没有子卡片、也没有自己的父卡片数据**。它可以确认语法能够解析、所用名称确实存
  在，但聚合 `relations` 或 `children` 的公式在这里始终显示 `0` 或空结果。这是预期行为，并
  不代表公式有问题。
* **测试**在已保存的计算上可用，它针对您选定的真实卡片运行。凡是涉及关系、子卡片或父卡片的
  情况都应使用它。测试不会写入卡片，结果只展示给您。

## 解读手动运行的结果

从列表运行计算会对目标类型的每一张卡片求值，并报告实际发生了什么，而不仅仅是处理了多少张卡片。
只有**激活**的计算才会运行：未激活计算所在行的**重新计算**按钮不可用，对没有激活计算的卡片类型运行时，
会提示未重新计算任何内容，而不是报告结果。结果横幅上的**查看详情**会展开明细：

* **每个计算一个区块**，显示成功计算的卡片数和失败的卡片数。该类型的所有启用计算会一起运行，
  因此这里能看出问题出在哪一个上。
* **每种不同的错误一行**，并标注触发该错误的卡片数。写错的公式在所有卡片上都以同样的方式出错，
  因此二十一次失败通常只需一次修改，而不是二十一次。
* **卡片本身**，列在各条错误下方并带有链接，可直接打开查看导致失败的数据。每种错误最多列出十张
  卡片；超出部分以数量形式显示。

**复制报告**会把整份明细以纯文本形式复制到剪贴板。

计算列表中的状态标记反映同一次运行：只要有卡片失败即为红色，全部计算成功时才是绿色。

## 计算何时运行 { #when-calculations-run }

在以下情况下，卡片的计算会被重新求值：

* 卡片被创建或保存；
* 涉及该卡片的关系被创建、修改或删除（关系两端都会重新计算）；
* 卡片被重新指定父级，此时其整个子树都会重新计算；
* 您从列表中手动运行该计算，此时它会对目标类型的每张卡片求值并保存结果；
* 对于举措，卡片上的 PPM 预算行、成本行、工作包、任务、风险或状态报告发生变化；
* 上述变更发生在层级中位置更低的举措上：其上方的每个举措也会从直接上级开始依次重新计算，因此[汇总值](#rolling-ppm-figures-up-the-initiative-hierarchy)会随变更更新；
* 夜间到来时，针对开启了**每晚重新计算**的计算（参见[每晚重新计算](#recalculating-every-night)）。

手动运行会从最深的层级开始对层级类型的卡片求值，先下级后上级，因此读取下级计算值的公式只需运行一次即可得出最终结果。 每晚运行的做法相同。

当公式所读取的**另一张**卡片被编辑时，计算**不会**重新求值。如果您修改了某个 IT 组件上的成
本，聚合该成本的应用不会随之变化，直到该应用被保存、它的某个关系发生变化，或您为该类型运行
了这项计算。对于聚合他人维护数据的场景，请定期运行计算，或在批量导入之后运行，或为其开启**每晚重新计算**。

!!! note "注意"
    `parent` 和 `hierarchy_level` 派生的值同理：它们在重新指定父级时以及手动运行时刷新，而
    非在每次编辑父卡片时刷新。请始终用 `IF(parent, …)` 保护 `parent` 引用，以免根卡片
    （此时 `parent` 为 `None`）报错。

### 每晚重新计算 { #recalculating-every-night }

**每晚重新计算**是每个计算上的一个开关，默认关闭。开启后，该计算会每天运行一次（UTC 午夜过后不久），针对其目标类型的每张活动卡片。它适用于读取日期的公式，例如[距结束日期的倒计时](#working-with-dates)，即使无人保存任何内容，其结果也会变化。

* **只有开启了开关的计算才会重新运行。** 同一类型的其他计算保留其上次运行的值。因此，读取夜间计算结果的计算也需要开启开关，并且[执行顺序](#execution-order)要更靠后。
* **该运行不算编辑。** 卡片的*修改*日期不会变化，其历史记录中也不会新增内容。其数据质量评分会刷新，因为计算字段会计入评分。
* **开启开关不会立即运行。** 数值会在下一次夜间运行时出现。若要立即得到，请使用列表中的**重新计算**。
* 列表中的**上次运行**显示计算最近一次运行的时间，包括夜间运行。

该运行每晚覆盖该类型的每张卡片，因此请只对需要的计算开启该开关。

## 执行顺序 { #execution-order }

当多个计算针对同一卡片类型时，它们按**执行顺序**值指定的顺序运行。当一个计算依赖于另一个计算的结果时，这很重要：将依赖项设置为先运行（较小的数字）。

Turbo EA 会拒绝形成循环的计算组合，例如字段 A 由字段 B 计算得出，而 B 又由 A 计算得出。
