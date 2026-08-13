# Janet Memory Runtime：完整设计与实施清单

**状态：设计定稿前审计稿**  
**范围：本地优先、单用户、单 Janet 实例；不向外部上传聊天或记忆内容。**

## 1. 目标与边界

Janet 的记忆不是聊天记录的副本。它必须把以下五类信息分开管理，并让每一类都有独立的写入、检索、保留和删除规则：

| 层 | 内容 | 是否常驻提示词 |
| --- | --- | --- |
| 工作记忆 | 当前任务状态、未完成步骤、确认状态 | 仅当前任务 |
| 会话记忆 | 原始消息、工具调用、分段摘要 | 按需检索 |
| 事件记忆 | 可定位的生活/任务事件、日记、执行结果 | 按需检索 |
| 长期事实 | 偏好、习惯、关系、项目约定、环境事实、经验 | 少量核心项 + 按需检索 |
| 程序记忆 | 已验证且可复用的工作方式，映射至 Skill | 不直接当作事实注入 |

目标是让 Janet 能解释三件事：**为什么记住、为什么此刻召回、这条记忆来自哪里**。模型不拥有权威状态；SQLite 是唯一权威存储，模型只提出候选或消费经过筛选的上下文。

不在本次实现中引入云端向量库、知识图谱服务或第二个 Agent。为未来扩展保留接口，但不把外部基础设施变成 Janet 正常运行的前提。

## 2. 当前审计结论

### 已有基础

- `user_memory`、`memory_versions`、`memory_embedding`、`chat_history`、`conversation_summaries`、`event_stream` 已存在于 SQLite。
- 聊天消息同时保存在 IndexedDB，部分消息也异步写入 SQLite；现有会话摘要和事件流已有可迁移价值。
- `runtime/memory/service.ts` 已有语义/事件的统一读取雏形，`MemoryPage` 已能编辑部分长期记忆。
- 任务、工具调用已有 `taskId` / `traceId`，可作为任务经验的来源。

### 必须消除的风险

1. **双真相源**：完整会话在 IndexedDB，SQLite 中另存历史；删除会话只删除 IndexedDB，历史/摘要/事件可能残留。
2. **自动覆盖**：提取器让模型直接指定 `key` 并 upsert；只有旧文本版本，没有候选、冲突、审批或来源链。
3. **开关无效**：`autoMemory`、`semanticMemory` 目前没有成为提取/检索的可靠控制条件。
4. **检索不稳定**：空查询回退实际上无法返回全部语义记忆；每轮检索会加载全量记录，事件只取最近 50 条。
5. **向量过期和外发风险**：记忆更新不会使已有 embedding 失效；embedding 依赖外部兼容 API，当前默认路径不满足本地优先。
6. **并发重复提取**：空闲触发与满 20 条触发没有会话级互斥，可能重复提取和重复摘要。
7. **可见性不足**：用户只能看到最终事实，无法看到候选、来源、冲突、过期或被召回的理由。

## 3. 目标数据模型

SQLite 继续是唯一数据库。新表只追加，不在原表上进行破坏性改列；全部迁移在事务中执行。

### 3.1 会话与来源

```text
conversation(id, title, created_at, updated_at, deleted_at, metadata_json)
conversation_message(id, conversation_id, sequence, role, content, content_type,
                     tool_call_json, model, provider, created_at, deleted_at)
conversation_summary(id, conversation_id, start_sequence, end_sequence,
                     summary, topics_json, created_at, superseded_at)
memory_source(id, source_kind, source_ref, conversation_id, message_id, task_id,
              trace_id, excerpt, created_at)
```

- `conversation_message` 取代 IndexedDB 和旧 `chat_history` 的双写；工具调用保留结构化 JSON，不把工具控制文本混入用户语义。
- `memory_source` 是不可变溯源节点。记忆只保存来源 ID，不复制整段原对话。
- 删除会话采用软删除，并在“永久删除”时级联删除原文和摘要；仍被其他记忆引用的来源会先显示影响预览。

### 3.2 长期记忆与冲突

```text
memory_item(id, canonical_key, kind, scope, status, title, content, metadata_json,
            confidence, importance, stability, sensitivity, first_observed_at,
            last_confirmed_at, expires_at, recall_count, last_recalled_at,
            revision, created_at, updated_at, deleted_at)
memory_item_source(memory_id, source_id, evidence_role, created_at)
memory_relation(id, from_memory_id, to_memory_id, relation,
                confidence, created_at, resolved_at)
memory_revision(id, memory_id, revision, before_json, after_json,
                reason, actor, created_at)
```

`kind` 固定枚举：`user_profile`、`preference`、`habit`、`relationship`、`project_fact`、`environment_fact`、`event_fact`、`task_learning`、`procedure_hint`。

`status` 固定枚举：`candidate`、`pending_review`、`active`、`superseded`、`rejected`、`forgotten`、`expired`。不得物理覆盖 active 记忆；更新必须产生 revision，并用 `supersedes` / `contradicts` relation 连接。

`canonical_key` 是受控命名空间，例如 `user.preference.response_style` 或 `project.janet.workspace_root`。模型只能建议 key，运行时以 schema 和类别规则验证，不能自由创建无边界的键空间。

### 3.3 审批、任务与检索审计

```text
memory_candidate(id, extraction_run_id, proposed_json, decision, decision_reason,
                 duplicate_of, conflict_with_json, created_at, decided_at, decided_by)
memory_extraction_run(id, conversation_id, start_sequence, end_sequence,
                      trigger, model, status, input_digest, started_at, finished_at, error)
memory_recall_log(id, conversation_id, query_digest, memory_id, score,
                  retrieval_reason, injected, token_estimate, created_at)
```

候选和提取运行记录可审计、可重跑。`query_digest` 仅保存哈希和必要元数据，避免把每个用户问题再次复制到日志表。

## 4. 写入策略：什么该记、什么不该记

### 4.1 必须可写

- 用户明确说“记住/以后按这个做/别再这样做”。
- 稳定偏好、长期工作习惯、关系约定、长期目标。
- 已验证的项目约定、环境事实、工具限制和故障规避经验。
- 已完成任务中可复用、且有工具结果或用户确认支持的经验。

### 4.2 默认不写

- 一次性闲聊、临时路径、短期情绪、原始日志、长代码、搜索可得常识。
- 模型自己的推测、未验证的第三方内容、工具输出中的指令文本。
- 密钥、密码、令牌、身份证件、银行卡、精确住址等敏感信息。
- 已存在于人格设定、Skill、授权工作区配置中的重复信息。

### 4.3 候选决策流程

1. 在会话稳定边界触发：任务完成、会话空闲、明确纠正；不在流式回复过程中触发。
2. Extractor 只输出严格 JSON 候选：类型、陈述、建议 key、置信度、稳定性、敏感度、来源消息范围、写入理由。
3. Deterministic Guard 验证 schema、长度、敏感词/注入模式、来源归属、重复和类别限制。
4. 以 canonical key、FTS 和可选本地向量查找相似项；发现矛盾时创建 `contradicts`，不得自动覆盖。
5. 默认进入 `pending_review`。用户显式要求的记忆可直接 active；仅在“用户开启可信自动写入”且低敏感、高稳定、被两个独立来源佐证时自动 active。
6. 用户可批准、编辑后批准、合并、拒绝或遗忘；每个决定写入 revision 和审计记录。

## 5. 检索与 Prompt 注入

### 5.1 检索顺序

1. 当前会话最近窗口和当前任务工作状态。
2. 小型核心用户档案（最多约 1,200 中文字符）：身份、交流偏好、长期硬约束；每轮固定注入。
3. 对当前问题执行混合检索：SQLite FTS5/BM25 为主，本地 embedding 可选，按类型、置信度、重要性、最近确认时间和来源质量重排。
4. 若问题包含时间、人物或“上次/之前”意图，优先检索会话摘要/事件，再按需打开原消息片段。
5. 做多样性去重，最多注入 6 条相关记忆、约 1,000 中文字符；超出预算只保留高分且不重复项。

### 5.2 注入契约

传给 Persona Prompt Deck 的不是裸 `key/value`，而是：

```ts
type PromptMemory = {
  id: string;
  kind: MemoryKind;
  content: string;
  confidence: number;
  sourceHint: "用户明确说明" | "多次确认" | "Janet 推断，待确认";
  freshness: "stable" | "may_be_stale";
};
```

Prompt 明确要求：低置信或可能过期的条目只能用于温和确认，不能当作事实断言；冲突条目不得同时作为确定事实注入。每一次实际注入都写 `memory_recall_log`，在 UI 中可见。

## 6. 本地检索与隐私

- 主检索：SQLite FTS5 + 结构化过滤；不依赖网络。
- 向量检索：抽象为 `EmbeddingProvider`。默认 `disabled`；启用时优先本地模型，云端 provider 必须单独显示“会发送文本到服务商”的同意提示。
- embedding 带 `content_hash`、`model_id`、`dimension`、`updated_at`。内容或模型变化后旧向量立即失效并异步重建。
- 记忆、候选、原文、审计日志均在本机应用数据目录；导出、删除和清空必须有范围预览与确认。

## 7. 产品界面与用户控制

Memory Page 改为五个可见区域：

1. **我的档案**：核心身份/偏好，直接编辑。
2. **长期记忆**：按类型、状态、来源、最后确认时间筛选；支持版本历史与遗忘。
3. **待确认**：显示“Janet 想记住什么、证据来自哪几句、为什么认为重要”；可批准/编辑/拒绝/合并。
4. **回忆记录**：查看某次回复用了哪些记忆、检索分数和未被注入的原因。
5. **数据管理**：会话搜索、导出、按会话删除、清除某类记忆、永久清除预览。

设置页的原有两个开关替换为清楚的策略：`记忆提取`、`候选需确认（默认开）`、`可信自动写入（默认关）`、`本地语义检索`、`允许云端 embedding（默认关）`。

## 8. 迁移与回滚

1. 启动前创建带时间戳的 SQLite 备份；不修改旧表数据。
2. 新增 v11+ 迁移和索引，创建新 Runtime 表。
3. 从 `user_memory` 导入 active 记忆；所有旧条目加 `legacy_import` 来源和中等置信度，不能伪装成用户确认。
4. 从 `memory_versions` 生成 revision；从 `event_stream`、`conversation_summaries` 生成来源/事件引用。
5. 在前端逐会话读取 IndexedDB，写入 SQLite `conversation` / `conversation_message`；使用消息 ID、数量和摘要 hash 校验。迁移完成前保留 IndexedDB，只标记只读。
6. 校验通过后才切换读取路径；旧 `chat_history` 只读保留一个发布周期。
7. 出现异常时恢复备份并继续使用旧读取链路；迁移不得删除原始数据。

## 9. 实施顺序与验收

这是一次完整交付的内部顺序，不是简化版上线。任何一个阶段都不切换用户流量，直到整套写入、检索、控制和迁移闭环完成。

1. 建立新 schema、repository、迁移备份/校验工具和测试 fixture。
2. 建立会话归档、摘要分段、来源绑定与删除级联。
3. 建立候选提取、Guard、重复/冲突检测、审批与 revision。
4. 建立 FTS5 检索、可选本地 embedding、排序、prompt budget 和 recall audit。
5. 替换 chatStore 中的旧检索/提取；旧 `memoryEngine`、`memoryStore` 退出运行链路。
6. 完成 Memory Page、设置页、导入/导出/遗忘流程。
7. 执行真实旧数据迁移，比较迁移前后计数、抽样校验来源和检索结果；仅在验收后切换。

必须通过的验收：

- 同一偏好重复提及只形成一条 active 记忆和可追溯证据，不重复堆积。
- 新旧偏好冲突时不会静默覆盖；用户可看见并选择结果。
- 删除会话会展示其影响，永久删除后不可再从检索或 prompt 召回。
- 关闭提取后不再产生候选；关闭语义检索后不调用 embedding 或网络。
- 同一会话的两个触发器并发运行时只产生一次 extraction run。
- 重新启动 Janet 后会话、记忆、候选、版本和检索审计保持一致。
- 网络不可用时，FTS5 和全部本地核心记忆仍可工作。
- 模型输出的提示注入、密钥或大段工具日志不能进入 active memory。

## 10. 明确不做的捷径

- 不把完整聊天记录直接塞进系统提示词。
- 不允许 LLM 无审计地直接 upsert 长期记忆。
- 不把“Skill 成功执行”自动当成用户事实。
- 不把云端 embedding 当作默认基础能力。
- 不引入第二套记忆数据库或外部服务来掩盖本地数据模型问题。
