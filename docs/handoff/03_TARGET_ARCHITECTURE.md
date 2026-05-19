# 03. 目标架构

## 1. 总体设计原则

Janet 的目标架构必须同时满足两件事：

1. **保留 Janet 的人格和活人感**
2. **补出真正的任务执行运行时**

因此建议采用双层架构：

- 上层：`Janet Persona Layer`
- 下层：`Assistant Runtime Layer`

这两层对外看起来是一个整体，但职责必须分开。

---

## 2. Janet Persona Layer

### 2.1 职责

- 保持 Janet 的人格一致性
- 维护关系感、情绪感、时间感
- 负责自然表达
- 负责生活化表现
- 对外统一输出 Janet 的风格

### 2.2 包含内容

- 人设资料
- 情绪与能量
- 与用户的关系状态
- 生活状态与事件
- 日记、朋友圈、离线生活
- 回复风格控制

### 2.3 现有可复用模块

- `personaStore`
- `lifeEngine`
- `socialStore`
- `dayScriptEngine`
- `diaryEngine`
- `promptBuilder` 的人格相关部分

---

## 3. Assistant Runtime Layer

### 3.1 职责

- 识别用户意图
- 将聊天转换为任务对象
- 规划与拆解任务
- 调用技能与工具
- 管理执行状态
- 记录任务过程
- 回写记忆

这个层才是未来支持：

- skills
- workflow
- tool calling
- 多 agent
- 真正“干活”

的核心基础设施。

---

## 4. Runtime 子层设计

## 4.1 Conversation Runtime

职责：

- 统一处理用户输入
- 区分“闲聊 / 查询 / 执行 / 复杂任务”
- 管理当前会话状态
- 决定是否进入 task runtime

建议能力：

- 输入分类
- 模型路由
- 上下文构建
- 人格层与任务层的桥接

### 输出示例

```ts
type ConversationIntent =
  | "chat"
  | "memory_query"
  | "tool_task"
  | "complex_task";
```

---

## 4.2 Task Runtime

职责：

- 把请求变成结构化任务
- 跟踪任务生命周期
- 记录当前步骤
- 支撑后续中断恢复、失败重试、审计

建议任务对象：

```ts
interface Task {
  id: string;
  type: string;
  userIntent: string;
  status: "pending" | "running" | "waiting_confirm" | "done" | "failed";
  steps: TaskStep[];
  result?: unknown;
  createdAt: number;
  updatedAt: number;
}
```

---

## 4.3 Tool Runtime

职责：

- 注册工具
- 描述工具能力
- 校验输入
- 处理权限与确认
- 统一执行结果结构

建议每个工具包含：

- `id`
- `description`
- `input schema`
- `confirm policy`
- `executor`
- `output schema`

建议最小工具集：

- `read_file`
- `write_file`
- `list_directory`
- `search_text`
- `run_command`

---

## 4.4 Skill Runtime

skill 不应只是 prompt，而应是：

**具备输入定义、运行边界、调用工具、输出结构的可执行单元。**

建议结构：

```ts
interface SkillManifest {
  id: string;
  name: string;
  description: string;
  inputSchema: object;
  allowedTools: string[];
  confirmPolicy: "always" | "dangerous_only" | "never";
  promptTemplate: string;
  outputSchema?: object;
}
```

Skill Runtime 职责：

- 加载 manifest
- 参数校验
- 调用允许的工具
- 输出标准化结果
- 与 persona 层对接

---

## 4.5 Workflow Runtime

Workflow 应从“编辑器 UI”升级为“流程执行器”。

建议能力：

- 节点执行协议
- 上下文在节点间流转
- 条件分支
- 失败重试
- 运行日志
- 可暂停 / 可恢复

节点类型可保留：

- trigger
- ai
- condition
- action
- end

但必须补：

- `execute(node, context)` 这类正式运行时接口

---

## 4.6 Memory Runtime

建议正式分层：

### 1. Working Memory

当前任务进行中的状态。

例如：

- 当前目标
- 已完成步骤
- 仍待确认的问题

### 2. Short-term Memory

当前聊天窗口的近几轮上下文与摘要。

### 3. Episodic Memory

具体发生过的事情：

- 聊天
- 事件流
- 日记
- 时间线

### 4. Semantic Memory

长期稳定信息：

- 用户偏好
- 用户习惯
- 关系认知
- 重要事实

### 5. Procedural Memory

系统在执行中积累的经验：

- 常用任务套路
- 成功操作经验
- 用户偏好的工具用法

---

## 4.7 Agent Runtime

多 agent 不应一上来就铺开。

推荐路径：

### 阶段 1：单 Agent

先做一个可稳定运行的统一执行 agent。

### 阶段 2：Planner + Executor

把“规划”和“执行”拆开。

### 阶段 3：再加 Critic / Memory Curator

复杂任务稳定后，再引入：

- reviewer / critic
- memory curator

---

## 5. 数据流建议

建议未来主链路如下：

```text
用户输入
  -> Conversation Runtime
  -> 判断 intent
  -> 如果是普通聊天：走 Persona Layer 回复
  -> 如果是查询/任务：进入 Task Runtime
       -> Skill Runtime / Tool Runtime / Workflow Runtime
       -> 得到结果
       -> Memory Runtime 回写
       -> Persona Layer 用 Janet 口吻输出
```

这个设计的关键点是：

- **人格负责“怎么说”**
- **运行时负责“怎么做”**

---

## 6. 目标目录建议

不是要求立刻迁移完成，而是演进方向建议：

```text
src/
  agents/
    planner/
    executor/
    reviewer/
    memory-curator/

  runtime/
    conversation/
    task/
    tool/
    skill/
    workflow/
    memory/

  engine/
    lifeEngine.ts
    dayScriptEngine.ts
    diaryEngine.ts

  stores/
    personaStore.ts
    settingsStore.ts
    chatStore.ts
```

---

## 7. 目标状态下的 Janet

理想状态下：

- 聊天时她像活人
- 查询时她能检索并自然回应
- 做任务时她底层走运行时与工具链
- 输出结果时仍然是 Janet 的口吻

最终不应该做成：

- 一个只有角色 Prompt 的壳
- 或者一个没有灵魂的普通工具代理

而应该做成：

**有 Janet 灵魂的可执行 Agent Assistant。**
