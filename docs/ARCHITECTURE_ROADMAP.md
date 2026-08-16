# Janet 项目架构与演进路线图

> **当前状态说明（2026-08-13）：** 本文原有“Skill / Workflow 没有执行器”的判断已被后续实现取代。当前已有 Skill Manifest v1、显式聊天 Skill Runtime、Tool Runtime 权限边界、工作流 V2 执行、SQLite 运行记录、AI 判断、条件分支与确认后断点续跑。本文保留作为历史架构背景；当前能力以 `docs/agent/TOOL_REGISTRY.md`、`docs/RUNTIME_STATUS.md` 和测试为准。

> 本文档用于统一 Janet 项目的中长期目标、当前进度、架构判断与后续开发计划。
> 目标读者：项目本人、后续协作开发者、外部 AI 工具。
> 项目路径：`G:\F\janet\janet`
> 更新时间：2026-08-15（历史路线图，当前能力以运行时状态页为准）

---

## 1. 文档目的

这份文档解决几个问题：

1. Janet 这个项目最终要做成什么。
2. 当前代码已经做到哪里，哪些是实装，哪些只是页面或概念占位。
3. 现有架构是否足以支撑未来的 `skills / 多 agent / 真正可执行助手` 目标。
4. 接下来短期该优先补什么，避免功能越做越多、核心越来越乱。
5. 给后续 AI 工具一个统一的上下文，避免每次都从零理解项目。

---

## 2. 项目终局目标

Janet 的终局，不应只是一个“会聊天的虚拟人格”，也不应只是一个“冰冷的任务执行器”。

更理想的目标形态是：

**一个兼具活人感、长期关系记忆、任务规划能力、工具调用能力、多 agent 扩展能力的桌面智能助手。**

可以拆成两个层面：

### 2.1 表层体验目标

- 像一个真实的人，而不是传统问答机器人
- 能持续聊天，有关系感、时间感、生活感
- 能记住用户、延续话题、保持长期陪伴
- 对外表达统一为 Janet 的人格和口吻

### 2.2 底层能力目标

- 有清晰的短期记忆、长期记忆、事件记忆、任务记忆体系
- 能把“聊天”转成“任务”
- 能进行规划、拆解、执行、校验、回写
- 能加载 `skills`
- 能调用本地/远程工具
- 后续能扩展到多 agent 协作
- 能逐步成长为类似 Claude Code / Lobster 一类“真正可以干活”的助手

---

## 3. 当前项目定位

### 3.1 当前最接近的产品形态

目前 Janet 更接近：

**强人格虚拟生命体 + 聊天陪伴系统 + 初步记忆系统 + 生活化叙事系统**

而不是：

**成熟的 Agent Runtime / 可执行任务中台**

### 3.2 当前最强的部分

- 人设与人格表达
- 时间感、生活感、状态感
- 聊天上下文组织
- 记忆抽取与注入的雏形
- 日记、朋友圈、离线生活追溯

### 3.3 当前较弱的部分

- 任务建模
- 工具调用闭环
- skill 真正运行机制
- workflow 执行机制
- 多 agent 调度
- 安全控制、权限确认、失败恢复

---

## 4. 当前代码进度评估

以下评估基于当前代码结构，而不是页面展示效果。

### 4.1 已经具备的核心能力

#### 1. 人格系统

已具备较完整的人格底座：

- `src/stores/personaStore.ts`
- `docs/persona.md`
- `src/services/promptBuilder.ts`

当前已经支持：

- 固定身份设定
- 情绪、能量、当前活动
- 与用户关系状态
- 不同时间段的表达风格
- Prompt 中的人格与上下文拼装

这部分是 Janet 的核心资产，也是项目和普通 AI 助手最不同的地方。

#### 2. 聊天主链路

主聊天链路集中在：

- `src/stores/chatStore.ts`
- `src/services/api/client.ts`
- `src/pages/ChatPage.tsx`

当前已经支持：

- 多会话聊天
- 多模型/多 provider 路由
- 流式输出
- 图片输入与视觉模型分流
- 历史消息截断
- Prompt 注入人格、记忆、时间线信息

#### 3. 初步记忆体系

相关模块：

- `src/engine/memoryEngine.ts`
- `src/engine/retrievalEngine.ts`
- `src/services/db.ts`
- `src/engine/diaryEngine.ts`

当前已经具备：

- 从聊天中提取长期记忆
- 存入 SQLite
- 回答时做简单语义检索
- 将最近互动摘要、历史事件、日记信息用于上下文补充

这说明 Janet 已经不只是“单轮 Prompt 角色扮演”，而是有初步多轮记忆能力。

#### 4. 生活化系统

相关模块：

- `src/engine/lifeEngine.ts`
- `src/engine/dayScriptEngine.ts`
- `src/stores/socialStore.ts`

当前已经具备：

- 每分钟/每小时状态推进
- 事件流记录
- 离线生活追溯
- 日程剧本
- 朋友圈生成与互动模拟
- 生活痕迹的时间线化

这部分对“活人感”帮助很大。

### 4.2 已经有页面，但尚未形成完整能力的部分

#### 1. Skills

相关模块：

- `src/stores/skillStore.ts`
- `src/pages/SkillsPage.tsx`

当前状态：

- 有技能数据结构
- 有安装/卸载/创建页面
- 有 prompt 和工具列表字段

当前运行能力：

- Skill Manifest v1：输入/输出 schema、允许工具集与确认策略
- 通过 `使用技能 <技能 ID 或名称>：<请求>` 显式进入聊天 Skill Runtime
- 模型仅可见 Manifest 允许的 chat 工具；写入仍继承 Tool Runtime 确认
- 输入、Manifest 和结果均会校验，并写入 `skill_run` 审计记录

仍缺失：

- 可视化 Skill 编排、非聊天触发器与跨 Skill 编排
- Skill 发布、版本回滚与权限管理工作台

结论：

**当前 Skills 是受控的聊天运行能力；技能页面仍主要是入口和展示层。**

#### 2. Workflow

相关模块：

- `src/stores/workflowStore.ts`
- `src/pages/WorkflowPage.tsx`

当前状态：

- 有工作流节点和边的数据结构
- 有编辑页面
- 可以创建工作流对象

当前运行能力：

- 工作流 V2 执行器、节点协议、运行上下文与 SQLite 审计
- AI 文本/布尔判断、`true` / `false` 分支
- 写入操作保持人工确认；确认或拒绝后从断点继续

仍缺失：

- 可视化参数编辑、事件/定时触发、并行分支、重试策略和工作流版本发布

结论：

**当前 Workflow 已是受控执行系统，画布编辑能力仍处于早期。**

#### 3. 多 agent

当前状态：

- 几乎没有真正的多 agent 基础设施

缺失部分：

- 没有 planner agent
- 没有 executor agent
- 没有 critic / reviewer agent
- 没有 agent 间消息协议
- 没有共享状态和任务总线

结论：

**多 agent 目前尚未进入实装阶段。**

---

## 5. 当前架构的总体判断

### 5.1 能达到的目标

当前架构可以继续支持：

- 更强的聊天体验
- 更稳定的活人感
- 更细致的长期/短期记忆
- 更自然的生活化表现
- 更强的人格沉浸感

### 5.2 暂时达不到的目标

当前架构不适合直接继续堆成：

- 可扩展的技能平台
- 稳定的任务执行助手
- 多 agent 协作系统
- 类 Claude Code 的通用执行型助手

### 5.3 核心原因

因为当前项目的中心仍然是：

**Persona + Prompt + Chat UI**

而不是：

**Task Runtime + Tool Runtime + Memory Runtime**

这两个方向不是冲突，而是层级不同。

Janet 现在已经有一个很强的“人格外层”，但还缺一个真正的“执行内核”。

---

## 6. 中长期架构方向

建议将未来 Janet 拆成两个大层：

### 6.1 上层：Janet Persona Layer

职责：

- 人格表达
- 活人感
- 用户关系
- 情绪与生活状态
- 对外的统一回复风格

包含：

- `personaStore`
- `lifeEngine`
- `socialStore`
- `diaryEngine`
- `promptBuilder` 中和人格强相关的部分

### 6.2 下层：Assistant Runtime Layer

职责：

- 任务理解
- 意图识别
- 任务拆解
- 技能加载
- 工具调用
- 执行记录
- 结果校验
- 记忆回写

建议未来新增以下核心模块：

#### 1. Task Runtime

负责把用户输入从“聊天内容”转换成“任务对象”。

示例：

- 聊天请求：继续普通聊天
- 查询请求：检索记忆 / 时间线 / 日记
- 执行请求：调用技能或工具
- 复杂请求：进入规划模式

#### 2. Tool Runtime

负责：

- 工具注册
- schema 校验
- 调用权限控制
- 调用日志
- 错误处理
- 工具结果标准化

#### 3. Skill Runtime

skill 不再只是 prompt，而是：

- `skill manifest`
- 输入定义
- 可调用工具
- 运行策略
- 确认策略
- 输出格式

#### 4. Memory Runtime

建议正式分层为：

- `working memory`：当前任务进行中的结构化状态
- `short-term memory`：近几轮对话与当前主题摘要
- `episodic memory`：具体事件、聊天、日记、时间线
- `semantic memory`：长期偏好、习惯、关系认知
- `procedural memory`：成功任务经验、常用流程、技能使用偏好

#### 5. Agent Runtime

不要一开始就做复杂多 agent。

建议顺序：

1. 单 agent
2. planner + executor 双 agent
3. 再考虑 critic / reviewer / memory curator

---

## 7. 推荐的目标目录结构

以下不是必须立刻重构，而是未来演进建议：

```text
src/
  agents/
    janetPersonaAgent/
    plannerAgent/
    executorAgent/
    memoryAgent/

  runtime/
    conversation/
    task/
    tool/
    skill/
    workflow/
    memory/

  stores/
    personaStore.ts
    chatStore.ts
    settingsStore.ts

  services/
    api/
    db.ts

  engine/
    lifeEngine.ts
    diaryEngine.ts
    dayScriptEngine.ts
```

其中原则是：

- `engine` 保留偏“世界状态推进”的逻辑
- `runtime` 放真正的运行时能力
- `agents` 放后续 agent 化实现
- `stores` 只负责状态，不承担越来越重的业务编排

---

## 8. 未来阶段规划

### Phase A：巩固“活人感聊天”底座

目标：

- 不破坏现有 Janet 体验
- 先把聊天与记忆体系做扎实

重点任务：

1. 清理和统一记忆模型
2. 把聊天上下文组织得更稳定
3. 把离线生活、日记、朋友圈与记忆体系更自然打通
4. 明确哪些数据属于人格，哪些属于记忆，哪些属于事件

### Phase B：补执行内核

目标：

- 在不破坏 Janet 外在人格的情况下，引入真正的任务执行层

重点任务：

1. 引入 `Task Runtime`
2. 引入 `Tool Registry`
3. 将 skill 从“页面配置”升级到“可执行单元”
4. 将 workflow 从“编辑器 UI”升级到“可执行流程”

### Phase C：单 agent 可干活

目标：

- 先让 Janet 真正能完成有限范围内的任务

示例能力：

- 文件整理
- 简单信息提取
- 文本生成与改写
- 查询与汇总
- 已授权的本地工具操作

### Phase D：多 agent

目标：

- 复杂任务由不同 agent 分工处理

建议顺序：

1. planner
2. executor
3. reviewer
4. memory curator

---

## 9. 短期计划（建议接下来 2-4 周优先做）

### 9.1 P0：统一记忆模型

原因：

当前已经存在多条记忆路径，后续如果继续叠加，很容易混乱。

短期任务：

1. 统一 `memoryStore` 与 SQLite 记忆逻辑的定位
2. 明确长期记忆分类标准
3. 为记忆增加基础元数据：
   - 来源
   - 更新时间
   - 记忆类型
   - 置信度
4. 增加冲突覆盖和人工修正策略

预期结果：

- Janet 的记忆不再只是“抽到什么存什么”
- 后续 skill / agent 才能稳定读写记忆

### 9.2 P0：拆轻 `chatStore`

原因：

`chatStore` 目前承担了过多职责，已经成为未来扩展的主要瓶颈。

短期任务：

1. 把记忆检索逻辑拆到 `memory runtime/service`
2. 把模型路由拆到 `conversation runtime`
3. 把图片生成相关逻辑拆出聊天主链路
4. 把“聊天”和“执行请求”分流

预期结果：

- 聊天链路更清晰
- 后续接 tools / skills 时不会越来越难改

### 9.3 P1：引入最小 Task Runtime

短期任务：

1. 建立任务对象结构，例如：
   - task id
   - task type
   - user intent
   - current status
   - steps
   - result
2. 让聊天输入先经过一次任务判断
3. 区分：
   - 普通聊天
   - 检索型请求
   - 执行型请求

预期结果：

- Janet 从“只能聊天”迈向“能识别任务”

### 9.4 P1：设计 Skill Manifest

短期任务：

把 skill 的定义升级为结构化 manifest，至少包括：

- `id`
- `name`
- `description`
- `input_schema`
- `allowed_tools`
- `confirm_policy`
- `prompt_template`
- `output_schema`

预期结果：

- skills 不再只是 UI 上的一段 prompt

### 9.5 P2：最小可运行工具链

建议先做最小集合，不要一上来铺太大：

- `read_file`
- `write_file`
- `list_directory`
- `search_text`
- `run_command`（必须带确认与权限控制）

预期结果：

- Janet 开始具备“能做事”的实际能力

---

## 10. 需要特别注意的要点

### 10.1 不要过早追求多 agent

如果单 agent 的任务状态、工具调用、记忆写回都没稳定，多 agent 只会把复杂度放大。

原则：

**先把单 agent 执行闭环做通，再谈多 agent。**

### 10.2 不要让 Prompt 继续承担过多系统职责

现在很多能力仍主要依赖 prompt 维持。

Prompt 应该负责：

- 语气
- 风格
- 人格表达
- 回答约束

而不是负责：

- 全部任务编排
- 工具调用状态管理
- 复杂执行流程

### 10.3 不要把“页面有了”误当成“系统完成了”

当前 `SkillsPage` 和 `WorkflowPage` 很容易让人误以为能力已经存在。

后续所有功能都要区分：

- 页面层
- 数据结构层
- 运行时层
- 实际执行层

### 10.4 不要破坏 Janet 的人格核心

后续即便引入工具、skills、agent，也不能把 Janet 变成一个只会机械执行的壳。

理想状态应当是：

- 内核是任务型 agent
- 外层始终由 Janet 人格统一表达

### 10.5 安全与权限要尽早设计

一旦开始支持“真正干活”，必须补：

- 高风险动作确认
- 权限边界
- 执行日志
- 可回滚/可中断机制
- 错误提示和失败恢复

---

## 11. 当前建议的产品策略

最适合 Janet 的路线不是纯粹模仿 Claude Code，而是：

**Janet Persona + Agent Runtime 的双层结构**

即：

1. 用户平时感知到的是 Janet，一个有生活感、有关系感、有记忆的人。
2. 当用户提出任务时，底层切换到任务执行模式。
3. 执行过程可以有 skills、tools、workflow、甚至多个 agent。
4. 最后由 Janet 的人格层把结果自然地表达出来。

这样做的好处：

- 保留项目最强的差异化优势
- 也为未来真正“干活”铺路
- 不会把 Janet 做成另一个普通工具助手

---

## 12. 给后续 AI 工具的协作说明

如果你是后续接手本项目的 AI 工具，请遵循以下原则：

1. 先理解 Janet 是“人格化助手”，不是纯工具机器人。
2. 当前阶段已经有较强的人设与聊天体验，不要轻易破坏。
3. 现阶段最需要补的是运行时中台，而不是继续增加页面数量。
4. 任何新能力都应优先考虑：
   - 是否有清晰的数据边界
   - 是否有运行时边界
   - 是否能和记忆体系整合
   - 是否会破坏 Janet 的表达一致性
5. 在没有明确需求前，不要贸然引入复杂多 agent。
6. 在执行型能力上，优先补：
   - task runtime
   - tool registry
   - skill manifest
   - memory layering

---

## 13. 一句话总结

当前 Janet：

**已经是一个很有潜力的“活人感虚拟生命体”，但还不是一个成熟的“可执行 Agent 平台”。**

接下来的关键不是继续堆更多页面，而是：

**在保留 Janet 人格与陪伴感的前提下，补出真正的 Assistant Runtime。**

只有这样，后续的长期记忆、skills、多 agent、真正干活，才会变成顺滑演进，而不是不断返工。
