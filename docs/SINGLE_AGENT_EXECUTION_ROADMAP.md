# Janet 单智能体执行路线图（V1）

**状态：执行基线**  
**目标：** 先把 Janet 做成一个能安全、可追踪地完成真实任务的单智能体；在执行闭环稳定后，再升级记忆系统。  
**不做：** 多 Agent、开放式任意 Shell 执行、自动化高风险外部提交。Workflow V2 与本地 Skill 仓库已在受控边界内实现，仍不扩展为开放式技能市场。

## 当前进度

- [x] Phase 0.1：通用 `exec` 已从模型工具目录、前端适配器与本地桥接路由中完全移除。
- [x] Phase 0.2：现有 Tool Runtime 已具备统一超时、`taskId`/`traceId` 上下文与 SQLite 审计字段。
- [x] Phase 0.3：已补齐工具注册表、权限矩阵与决策记录，作为后续 Tool、Skill、MCP 接入的审查基线。
- [x] Phase 0.4：已建立 Vitest/lint 与 Tool Runtime 自动化测试基线；首批测试覆盖工具目录与超时审计。
- [x] Phase 1.1：已建立任务、步骤、尝试与确认记录的持久化底座，并由 SQLite migration v10 创建。
- [x] Phase 1.2：Conversation Router 已将普通聊天和待执行任务分流；任务先持久化为 draft，不自动执行。
- [x] Phase 1.2 hotfix：含 Windows 绝对路径的文件请求使用 Unicode 稳定规则进入 Task Runtime，并禁止回退到旧 SystemAgent。

- [x] Phase 1.3: Planner only receives registered chat tools, validates model JSON against the tool schema and risk policy, then persists the plan as `waiting_confirmation` without executing any tool.
- [x] Phase 1.4: The sequential executor runs only approved read-only task steps with task/trace audit records; it stops before every confirmation-bound step and persists one pending confirmation record.
- [x] Phase 1.5: Task details now provide review, approve, reject, refresh, and read-only recovery controls; approval is persisted but cannot enable write execution before Phase 2.
- [x] Phase 1.6: Startup recovery pauses interrupted work without replaying completed steps; active tasks can be paused or cancelled, and cancellation expires pending confirmations.
- [x] Phase 2.1: File tools now require one user-selected authorized workspace and absolute in-workspace paths; the native bridge defaults to deny and independently rejects relative or out-of-scope paths.
- [x] Phase 2.2a: Generic overwrite-capable write_file is hidden from models; write_draft is the sole planned write primitive and the native bridge rejects existing targets.
- [x] Phase 2.2b: A task-page approval can execute exactly one approved write_draft step, then resumes only permitted subsequent steps; the approval cannot authorize any other write tool.
- [x] Phase 2.3: Created draft artifacts are derived from completed authoritative task steps and shown in the task center without duplicating task state.
- [x] Credential persistence: provider API keys are excluded from browser storage and persisted through the Windows credential manager, then hydrated at app startup.
- [x] Legacy SystemAgent is removed from the chat execution path; task-capable requests now have one authoritative Task Runtime entry point.
- [x] Task database bootstrap now verifies and idempotently repairs the runtime tables on startup, preventing failed migrations from falling back to ordinary chat.

---

## 1. 成功标准

V1 完成时，用户可以从聊天窗口提交一项任务，Janet 能：

1. 识别这是聊天还是任务；
2. 将任务保存为持久化的结构化对象；
3. 生成可查看的执行计划；
4. 只调用已授权的 Tool、Skill 或 MCP 工具；
5. 对写入、删除、外部发送等操作逐项展示影响并等待确认；
6. 在退出、失败或重启后查看任务状态、日志与结果；
7. 用 Janet 的人格自然地汇报真实结果，而不伪造执行成功。

首批验收用例只保留三个：

- 在用户指定的工作区检索、总结文件；
- 生成文件整理计划，确认后执行可逆的移动操作；
- 查询公开信息并形成带来源的简报草稿。

## 2. 产品与架构边界

```text
用户输入
  -> Conversation Router（聊天 / 任务）
  -> Single Agent Runtime
       -> Task Store（权威状态）
       -> Planner（模型：只产出结构化计划）
       -> Policy Gate（确定性权限与确认判断）
       -> Tool Gateway
            -> Native Tool Adapter
            -> Skill Adapter
            -> MCP Adapter
       -> Audit Log / Artifact Store
  -> Persona Renderer（Janet 口吻汇报）
```

职责必须保持分离：

- **模型**负责意图理解、计划建议、结果解释；不拥有任务状态和权限决定权。
- **Runtime**负责状态机、超时、重试、取消、恢复、确认和审计。
- **Policy Gate**使用确定性代码决定工具是否允许执行。
- **Persona Layer**只决定“怎么说”，不得直接触发本地副作用。

现有 `chatStore` 要逐步瘦身为会话 UI 状态；`taskManager` 继续负责提醒类任务，但不能承担通用 Agent 任务运行时。

## 3. 核心对象（先定合同，再写功能）

### 3.1 Task

```ts
type TaskStatus =
  | "draft"
  | "planning"
  | "waiting_confirmation"
  | "running"
  | "paused"
  | "succeeded"
  | "failed"
  | "cancelled";

interface AgentTask {
  id: string;
  conversationId: string;
  request: string;
  status: TaskStatus;
  plan: TaskStep[];
  currentStep?: number;
  traceId: string;
  createdAt: number;
  updatedAt: number;
}

interface TaskStep {
  id: string;
  title: string;
  toolName?: string;
  args?: Record<string, unknown>;
  status: "pending" | "waiting_confirmation" | "running" | "succeeded" | "failed" | "skipped";
  requiresConfirmation: boolean;
  idempotencyKey?: string;
}
```

任务、步骤、确认记录、执行尝试和产物索引必须存入 SQLite；模型上下文只读取任务摘要，不能成为权威状态。

### 3.2 Tool Contract

每一个 Tool、Skill 和 MCP 工具都适配为同一份合同：

```ts
interface RuntimeTool {
  id: string;
  version: string;
  inputSchema: object;
  outputSchema: object;
  risk: "read" | "reversible_write" | "irreversible_write" | "external";
  allowedScopes: string[];
  timeoutMs: number;
  retryPolicy: { maxAttempts: number };
  requiresConfirmation: (args: unknown) => boolean;
  execute(ctx: ToolContext, args: unknown): Promise<ToolOutput>;
}
```

没有 schema、风险等级、超时、审计字段和失败语义的能力，不得注册给模型。

### 3.3 Skill 与 MCP 的定位

- **Tool：** 最小可执行动作，例如 `read_file`、`search_web`、`move_file`。
- **Skill：** 受版本控制的任务配方；声明 prompt、输入/输出 schema、允许的 tools、确认策略与验收器。Skill 不是一个页面或一段自由 prompt。
- **MCP：** 外部能力的协议适配层；每个 MCP server 必须显式安装、列出工具、限定权限，并映射到上述 Tool Contract。

V1 只支持本地 stdio MCP server，不自动安装、不自动启动未知 server；每个 server 由用户在设置页明确启用。HTTP MCP、远程 OAuth、动态市场和多 server 编排均延后。

## 4. 强制安全规则

| 风险 | 例子 | 执行规则 |
|---|---|---|
| read | 读取已选工作区的文本、天气查询 | 可自动执行；记录审计 |
| reversible_write | 在工作区创建草稿、移动文件到可恢复目录 | 计划预览后逐步确认 |
| irreversible_write | 删除文件、覆盖已有文件 | V1 默认禁用；未来需单独确认和恢复方案 |
| external | 发邮件、提交表单、访问带凭据服务 | V1 只生成草稿；真实发送必须逐次确认 |

额外红线：

- 删除通用 `exec` 工具对模型的暴露；不可用自然语言驱动任意命令行。
- 路径权限由用户选择的工作区决定，不使用应用当前启动目录作为授权根。
- 工具输出、网页、MCP 返回内容均视为不可信输入，不能改变权限、确认或系统提示规则。
- 不将 API Key、完整剪贴板内容、文件正文或完整模型上下文写入审计日志。
- API 配置迁移出浏览器 `localStorage`，使用 Tauri 安全存储或系统凭据库。

## 5. 分阶段执行计划

### Phase 0：冻结风险面与建立基线

**交付：** 可回归的基础工程和受控工具目录。

1. 将现有通用 `exec` 从模型工具目录、前端适配器与本地桥接中完全移除；后续能力只能通过受控适配器新增。
2. 为所有现有工具补齐 schema、风险等级、timeout、日志中的 `taskId` 与 `traceId`。
3. 建立 `docs/agent/`：工具注册表、权限矩阵、决策记录。
4. 配置 Vitest 与最小 lint；为 Tool Runtime 编写单测。
5. 将 API 密钥迁移方案列为独立变更，迁移完成前不得新增外部 MCP 凭据支持。

**验收：**

- 模型工具定义中没有通用 Shell；
- 参数校验、权限拒绝、用户取消、超时、审计脱敏均有自动化测试；
- `npm run build`、测试和 Rust `cargo check` 通过。

### Phase 1：最小 Single Agent Runtime

**交付：** 从聊天请求到结构化任务、计划、确认和结果的完整闭环。

1. 新建 `src/runtime/conversation/`、`task/`、`policy/`、`artifact/`。
2. 增加 SQLite migration：`agent_task`、`agent_task_step`、`agent_task_attempt`、`agent_confirmation`。
3. 实现 Router：普通聊天直接走 Persona；任务进入 Runtime。
4. 实现 Planner：模型只能输出经过 JSON schema 校验的计划；不合格则让模型修复一次，仍失败则转人工澄清。
5. 实现顺序执行状态机、取消、暂停、应用重启后的恢复与任务详情页。
6. 先接入 `search_web`、`read_file`、`list_directory` 三个只读工具。

**验收：**

- 三个首批用例均产生任务记录和逐步日志；
- 重启后不会重复执行已经成功的步骤；
- 每次模型回答均引用真实 Tool Result 或明确说明未执行原因；
- 任务相关自动化测试覆盖成功、拒绝、超时、重启恢复四种路径。

### Phase 2：受控写入与 Skill Runtime

**交付：** 用户确认后可完成小范围、可恢复的本地工作。

1. 引入“已授权工作区”选择和持久化授权范围。
2. 实现 `write_draft`、`move_file`；覆盖写入和永久删除仍不开放。
3. 增加操作预览：目标、差异、影响数量、回滚方式。
4. 实现 Skill Manifest loader 与 `file-organizer` 第一个真实 Skill。
5. 每个 write step 生成 idempotency key、前后快照与可回滚记录。

**验收：**

- 文件整理仅在用户选定目录内运行；
- 用户未确认前零写入；
- 移动操作可以回滚；
- Skill 能被聊天任务调用，且其允许工具集不可越权。

### Phase 3：MCP V1

**交付：** MCP 成为受控的外部工具来源，而不是旁路执行通道。

1. 建立 `McpServerConfig`：server id、命令、参数、启用状态、允许工具、授权范围、版本。
2. 实现 stdio MCP 生命周期：启动、初始化、工具发现、调用、超时、退出和日志。
3. MCP 工具在注册前映射到统一 Tool Contract；未知风险或无 schema 的工具不可暴露。
4. 首个试点选择只读 MCP（例如本地知识库或 Git 只读查询），不接入邮件、支付、浏览器自动化等高风险服务。

**验收：**

- 禁用 server 后无法被模型调用；
- MCP 崩溃、超时和返回异常不会使任务卡死；
- UI 能显示 MCP server、工具版本、调用记录与失败原因；
- MCP 工具同样遵守用户确认和审计规则。

### Phase 4：评测、发布与记忆准备

**交付：** 证明单智能体可稳定完成工作，为记忆升级建立反馈数据。

1. 建立至少 30 条任务评测集：路由、计划、参数、授权、工具选择、结果真实性。
2. 记录任务成功率、用户取消率、超时率、工具错误率、重试率和人工接管率。
3. 完成三个首批用例的端到端冒烟测试和人工验收。
4. 只有连续两个版本达到目标后，启动 Memory V2。

**建议门槛：** 任务正确路由 ≥95%，只读任务成功率 ≥90%，所有写入均有确认与审计，越权调用为 0。

## 6. Memory V2（Phase 4 达标后启动）

记忆不是聊天摘录功能，而是任务效果的长期上下文。届时按以下顺序实施：

1. 先让现有“自动记忆/语义记忆”开关真实控制运行行为；
2. 区分事实、偏好、情节、任务经验四类记忆；
3. 为每条记忆记录来源、置信度、创建/过期时间、用户可见性和删除权；
4. 检索时附带“引用理由”，低置信度信息不得当作事实陈述；
5. 从任务结果中提取 procedural memory（例如用户偏好的整理规则），但必须可查看、可编辑、可撤销；
6. 为记忆冲突、过期、错误提取和隐私删除增加评测集。

在此之前，不再新增记忆页面或记忆类型。

## 7. 暂缓事项与启动条件

| 暂缓项 | 允许启动条件 |
|---|---|
| Workflow executor | **已完成 Workflow V2**；后续仅在有真实重复场景时扩展并行、触发器和复杂重试 |
| Planner + Executor 双 Agent | 单 Agent 在评测集中稳定，且复杂任务确有规划质量瓶颈 |
| Critic / reviewer Agent | 有可量化的失败样本，且规则校验无法覆盖 |
| 远程 MCP / OAuth | 安全存储、授权撤销、外部写确认和审计均已上线 |
| 自动删除、自动发信、自动提交 | 明确业务授权、回滚或补偿方案、独立验收测试齐备 |

## 8. 执行纪律

- 一次只实现一个 Phase 的主要目标，完成验收再进入下一阶段。
- 每次跨模块、数据库或权限变更先补设计与 migration，再写代码。
- 每项工具能力必须提供：owner、版本、schema、风险、授权、超时、重试、审计和验收测试。
- 任何绕过本文件红线的需求，必须记录例外原因、风险、缓解措施、批准人和复审日期。
- 发布说明必须列出新增工具、权限变化、数据迁移、已验证项和未验证项。

## 9. 下一步（立即执行）

从 **Phase 0 / 第 1 项** 开始：盘点当前 Tool Registry 与本地桥接能力，移除模型可见的通用 `exec`，并为其余工具补齐统一 contract 和测试基线。完成后再进入 Single Agent Runtime 的数据模型与状态机实现。
