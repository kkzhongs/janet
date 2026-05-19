# 11. 记忆与 Runtime 规格草案

> 本文件用于把“统一记忆模型”这件事具体化，方便后续 AI 或开发者直接基于这份草案落地。

---

## 1. 为什么这份文档必要

Janet 当前已经有多种“像记忆一样的数据”：

- 会话消息
- 用户长期记忆
- 事件流
- 日记
- 每日互动摘要
- 若干 store 中的临时状态

问题不是“没有记忆”，而是：

**记忆很多，但分层不正式，职责不够清晰。**

所以接下来的重点不是继续新增记忆来源，而是统一模型。

---

## 2. 建议的记忆分层

## 2.1 Working Memory

### 定义

当前任务执行中的临时结构化状态。

### 典型内容

- 当前任务目标
- 用户本轮明确要求
- 已完成步骤
- 待确认问题
- 当前工具结果摘要

### 生命周期

- 持续到任务完成或取消
- 不一定长期持久化

### 当前状态

- 基本缺失

---

## 2.2 Short-term Memory

### 定义

当前会话窗口中的近期上下文。

### 典型内容

- 最近若干轮消息
- 当前话题摘要
- 当前情绪走向
- 当前对话中的隐含上下文

### 当前实现基础

- `chatStore` 中的消息裁窗
- `summarizeHistory()` 的简化摘要

### 当前问题

- 太依赖原始消息裁切
- 摘要能力偏弱
- 不够结构化

---

## 2.3 Episodic Memory

### 定义

具体发生过的事情。

### 典型内容

- 某天聊过什么
- 某天发生了什么事件
- Janet 某天的日记
- 某个具体场景的互动痕迹

### 当前实现基础

- `chat_history`
- `event_stream`
- `diary_entries`
- `daily_interaction_xxx`

### 当前问题

- 数据分散
- 没有统一查询入口
- 没有统一抽象为“情节记忆”

---

## 2.4 Semantic Memory

### 定义

长期稳定、抽象化的信息。

### 典型内容

- 用户偏好
- 用户习惯
- 用户身份相关信息
- 长期关系认知

### 当前实现基础

- `user_memory`

### 当前问题

- 缺少 source / confidence / last_used_at
- key/value 结构偏轻
- 缺少冲突合并和人工修正策略

---

## 2.5 Procedural Memory

### 定义

系统在“做事”过程中积累下来的经验。

### 典型内容

- 用户更偏好哪种执行方式
- 某类任务常用的 skill 组合
- 某类工具调用的成功套路

### 当前状态

- 尚未建立

### 为什么以后需要

如果 Janet 后续真要“干活”，她不应每次都像第一次做某类事。

---

## 3. 建议的统一类型模型

## 3.1 基础记忆对象

```ts
type MemoryLayer =
  | "working"
  | "short_term"
  | "episodic"
  | "semantic"
  | "procedural";

interface MemoryRecord {
  id: string;
  layer: MemoryLayer;
  category: string;
  title?: string;
  content: string;
  sourceType?: string;
  sourceRef?: string;
  confidence?: number;
  createdAt: number;
  updatedAt: number;
  lastUsedAt?: number;
  tags?: string[];
}
```

---

## 3.2 Semantic Memory 建议字段

针对长期记忆，建议至少增加：

- `key`
- `content`
- `category`
- `source_type`
- `source_ref`
- `confidence`
- `created_at`
- `updated_at`
- `last_used_at`

如果短期不想大改 schema，至少应先补：

- `confidence`
- `last_used_at`
- `source_type`

---

## 3.3 Working Memory 建议结构

```ts
interface WorkingMemory {
  sessionId: string;
  taskId?: string;
  objective: string;
  constraints: string[];
  openQuestions: string[];
  completedSteps: string[];
  latestToolResults: string[];
  updatedAt: number;
}
```

这层未来应由：

- conversation runtime
- task runtime

共同维护。

---

## 4. 当前数据到目标分层的映射

### 当前 `chat_history`

建议归类：

- 原始数据层
- 可支撑 short-term / episodic

### 当前 `event_stream`

建议归类：

- episodic memory 原始来源

### 当前 `diary_entries`

建议归类：

- episodic memory 的高层摘要

### 当前 `user_memory`

建议归类：

- semantic memory 主表

### 当前 `daily_interaction_xxx`

建议归类：

- episodic summary
- 或语义化后的关系记忆输入源

### 当前 `memoryStore`

建议处理方式：

- 不要让它继续自由演进
- 要么明确为 UI/编辑层缓存
- 要么逐步废弃并迁移到正式 runtime

---

## 5. 读取策略建议

## 5.1 聊天回复时

优先读取：

1. short-term memory
2. 与 query 最相关的 semantic memory
3. 必要时查询 episodic memory

不要做的事：

- 把所有长期记忆全塞进 Prompt
- 把所有事件流都直接塞进去

---

## 5.2 用户问“之前发生过什么”时

优先读取：

1. episodic memory
2. diary
3. event timeline

---

## 5.3 用户发起任务时

优先读取：

1. working memory
2. procedural memory
3. 相关 semantic memory

---

## 6. 写回策略建议

## 6.1 聊天结束后

可写回：

- 新的 semantic memory
- 新的 episodic summary

## 6.2 任务执行后

可写回：

- procedural memory
- 与用户偏好相关的新 semantic memory
- task history / execution log

## 6.3 每日收束时

可写回：

- diary
- daily interaction summary
- event timeline compression

---

## 7. 当前最现实的重构顺序

推荐顺序：

1. 先不全量重建数据库
2. 先补 memory service 抽象层
3. 先统一读写接口
4. 再逐步补元数据字段
5. 最后再考虑更完整的 schema 演化

这样可以降低一次性重构风险。

---

## 8. 最低落地目标

如果只能先做一版最小可用，建议做到：

1. 明确四层：
   - short-term
   - episodic
   - semantic
   - working
2. 把 `memoryStore` 定位讲清楚
3. 为 `user_memory` 增加基础元数据
4. 把读取入口统一到 memory service

做到这一步，后续 skill / task runtime 才有稳定记忆基础。

---

## 9. 一句话结论

Janet 当前的核心问题不是“没有记忆”，而是：

**还没有一个正式、可扩展、可治理的 Memory Runtime。**
