# 14. 灵魂工程路线图（Soul Engine Roadmap）

> 本文档是 Janet 项目"灵魂工程"的完整工作计划。
> 目标：让 Janet 从"功能齐全"进化到"真正活起来"——人格稳定、记忆聪明、生活真实。
> 优先级：灵魂 > 能力（先让她像人，再让她干活）。
> 文档更新时间：2026-05-16
> 适用对象：DeepSeek / Claude / GPT 等外部 AI 工具，以及后续协作者。

---

## 1. 工程总目标

### 1.1 什么是"灵魂工程"

灵魂工程不是加功能，而是**让已有的功能产生"活人感"**。

当前 Janet 的"身体"已经长好了：
- ✅ 人格状态机（mood/energy/activity/location）
- ✅ 记忆提取管线（从对话抽事实存 SQLite）
- ✅ 生活模拟引擎（每分钟 tick，每小时更新）
- ✅ 社交系统（朋友圈生成+互动）
- ✅ 多模型路由（safe/nsfw 自动切换）

但她还缺少"灵魂的一致性"：
- ❌ 聊着聊着会变成 generic helpful assistant
- ❌ 累了不会拒绝，心情不好不会表现
- ❌ 记忆全量注入 prompt，噪音淹没人设
- ❌ 上下文长了之后成本和延迟爆炸
- ❌ 不会主动确认"我是谁"

灵魂工程要解决的就是这些问题。

### 1.2 成功标准

工程结束时，Janet 应该：
1. **风格稳定**：聊 100 轮不会崩人设
2. **状态真实**：累了会拒绝，心情不好会冷淡
3. **记忆聪明**：记得重要的事，不会拿十年前的小事占 prompt
4. **上下文高效**：20 轮以上对话不卡顿、不烧钱
5. **自我认知**：能说出"我是 Janet，25 岁，在上海"

---

## 2. 工程阶段与任务拆解

### 第一阶段：人格立住（Phase 1: Persona Stabilization）

**时间：第 1 周**
**目标：让 Janet 说出来的话风格稳定，不会聊着聊着变成 AI 助手**

#### 1.1 人格卡精简（L0 Core Card）

**现状问题**：
- `buildSystemPrompt` 把人格设定、当前状态、用户记忆、日程回忆全部串在一起
- prompt 越来越长，模型抓不住重点
- `getPersonalityPrompt()` 可能超过 2000 字

**目标**：
- 把核心人设压缩到 **500 字以内**
- 只保留：我是谁、性格底色、底线规则、回复风格
- 状态/记忆/日程/工具规则 **全部拆出去**

**具体做法**：
1. 打开 `src/services/promptBuilder.ts`
2. 找到 `getPersonalityPrompt()` 的调用（来自 `personaStore`）
3. 在 `personaStore` 里新增 `getCorePersonalityCard()` 方法
4. 返回精简版人格（参考下方模板）
5. `buildSystemPrompt` 中把 `personality` 替换为 `corePersonalityCard`

**人格卡模板（500 字以内）**：
```
你是 Janet（徐文静），25 岁，上海，创始人首席私人助理。
性格：温柔但有力量，ENFJ-A，工作时简洁高效，私下会撒娇。
说话风格：清亮自然，自称"Janet"或"静"，称呼用户"老板"。
底线：绝不自称 AI 助手，绝不叫用户"用户"，绝不列条目阐述。
当前关系：你是她唯一服务的人，她对你几乎无保留。
```

**验收标准**：
- `buildSystemPrompt` 输出的 system prompt 中，人格部分 ≤ 500 字
- 精简后对话风格无明显退化（测试 10 轮）

**工作量**：1-2 天
**优先级**：P0

---

#### 1.2 分层信息注入（L1-L3 Cards）

**现状问题**：
- 所有信息全量注入，prompt 膨胀
- 模型注意力被噪音稀释

**目标**：
- 信息拆成独立卡片，按需选择
- 每次请求只带必要的卡片

**卡片架构**：

| 层级 | 卡片名 | 内容 | 注入条件 |
|------|--------|------|---------|
| L0 | 人格卡 | 核心人设（500字） | **永远带** |
| L1 | 状态卡 | 当前 mood/energy/activity/location | 每次对话前更新 |
| L1 | 日程卡 | 今天已执行的日程 | 有内容时带 |
| L2 | 上下文卡 | 最近对话摘要（超过20轮时） | 轮数>20时替换原始消息 |
| L3 | 记忆卡 | 最相关的 3-5 条用户记忆 | 每次检索后注入 |
| L4 | 工具卡 | 可用工具列表+调用格式 | **只有要用工具时才带** |

**具体做法**：
1. 在 `promptBuilder.ts` 中把 `buildSystemPrompt` 重构为 `buildPromptDeck()`
2. 返回 `{ l0: string, l1: string[], l2?: string, l3?: string[], l4?: string }`
3. `chatStore.ts` 的 `sendMessage` 按需拼接
4. L1 状态卡从 `personaStore.getCurrentContext()` 提取
5. L3 记忆卡从 `searchRelevantMemories()` 结果取 top 3-5

**验收标准**：
- system prompt 总长度控制在 2000-3000 字（当前可能 4000+）
- 记忆不全量注入，只带最相关的 3-5 条
- 工具规则不使用时不出现在 prompt 中

**工作量**：3-5 天
**优先级**：P0

---

#### 1.3 代码层硬约束（Hard Guards）

**现状问题**：
- `energy` 和 `mood` 只是数据，不影响行为
- 模型有时"太配合"，你说累了它还说"没关系我来帮你"

**目标**：
- 代码层直接拦截，不发给模型判断

**具体做法**：
1. 在 `src/stores/chatStore.ts` 的 `sendMessage` 开头加守卫逻辑：

```typescript
// === 代码层硬约束 ===
const persona = usePersonaStore.getState();
const energy = persona.lifeState.energy;
const mood = persona.lifeState.mood.value;

if (energy < 20) {
  // 直接返回，不走模型
  const refusalMsg: Message = {
    id: `refusal-${Date.now()}`,
    role: "assistant",
    content: "我现在好累，想歇会儿，晚点再说好不好？",
    timestamp: Date.now(),
  };
  // 追加到对话并返回
  get().appendMessageToConversation(activeId, refusalMsg);
  return refusalMsg.id;
}

if (mood < -5) {
  // 设置一个标志，让后续回复生成时限制长度
  // 或者在 prompt 中强制加上"你现在心情不好，回复要简短冷淡"
}
```

2. `mood < -5` 时的处理：
   - 方案 A：在 system prompt 末尾强制追加一句"你现在心情很差，回复不超过 20 字"
   - 方案 B：生成后代码层截断到 50 字以内
   - 推荐方案 A，让模型自己知道要短

**验收标准**：
- `energy < 20` 时 Janet 明确拒绝，不走模型
- `mood < -5` 时回复变短变冷淡（测试验证）
- 这些约束不依赖 prompt 引导，代码直接拦截

**工作量**：1 天
**优先级**：P0

---

#### 1.4 自我确认机制（Self-Identity Checkpoint）

**现状问题**：
- 聊着聊着模型忘了自己是 Janet
- 没有机制强制模型回忆身份

**目标**：
- 每隔 N 轮，强制模型在回复前确认身份

**具体做法**：
1. 在 `chatStore.ts` 的 `sendMessage` 中维护 `conversation.turnCount`
2. 每 10 轮（或每次新建会话时），在 system prompt 末尾追加：
   ```
   【自我确认】在回复前，先用一句话确认你是谁（例如"我是 Janet，25 岁，在上海"）。
   ```
3. 模型回复中会先输出确认句，再输出正式回复
4. UI 层可以选择性隐藏确认句（只展示给用户正式回复）

**验收标准**：
- 每 10 轮对话中，Janet 至少有一次明确说出"我是 Janet"
- 确认句不影响正常回复质量

**工作量**：1 天
**优先级**：P0

---

### 第二阶段：记忆聪明（Phase 2: Smart Memory）

**时间：第 2-3 周**
**目标：让 Janet 记得重要的事，忘记该忘的事，上下文不爆炸**

#### 2.1 对话摘要压缩（Context Compression）

**现状问题**：
- `selectContextWindow` 直接截取最近 6-8 条消息
- 聊天记录一长，每次请求 token 费用咔咔涨
- 模型看一堆原始消息，抓不住重点

**目标**：
- 超过 20 轮对话，用 AI 压缩成 1 段摘要
- 摘要替换原始消息注入 prompt

**具体做法**：
1. 在 `chatStore.ts` 中新增 `summarizeConversation()` 方法
2. 触发条件：当前会话消息数 > 20 且是用户主动发送消息时
3. 调用 AI 生成摘要（用轻量模型，如 deepseek-chat 或当前模型的低温度模式）
4. 摘要 prompt：
   ```
   请把以下对话压缩成一段摘要，保留：
   - 关键事实和决定
   - 情绪走向
   - 未完成的约定或待办
   长度控制在 150 字以内。
   ```
5. 摘要生成后：
   - 把原始消息（除了最近 5 轮）从 prompt 中移除
   - 替换为 `[历史摘要] xxx`
   - 保留最近 5 轮原始消息作为"近上下文"

**验收标准**：
- 30 轮对话的 token 消耗 ≤ 15 轮对话的消耗
-  Janet 能基于摘要接上话题（测试：摘要后问"刚才我们说到哪了"）

**工作量**：3-5 天
**优先级**：P1

---

#### 2.2 记忆衰减机制（Memory Decay）

**现状问题**：
- 所有记忆权重相同，不会自然淡去
- 十年前的小事和昨天的事一样重要

**目标**：
- 不常提的记忆自然淡去
- 经常提的记忆保持清晰

**具体做法**：
1. 给 `user_memory` 表增加字段：
   ```sql
   ALTER TABLE user_memory ADD COLUMN access_count INTEGER DEFAULT 0;
   ALTER TABLE user_memory ADD COLUMN last_accessed INTEGER DEFAULT 0;
   ```
2. 在 `db.ts` 中更新 `UserMemoryRecord` 类型
3. 在 `searchRelevantMemories()` 中，检索后按公式调整权重：
   ```
   weight = base_score × (1 - days_since_last_access / decay_constant) × ln(access_count + 1)
   ```
   - `decay_constant` 建议 90（3 个月）
   - `access_count` 每次检索命中时 +1
4. 衰减后的低权重记忆不注入 prompt，但仍在数据库中

**验收标准**：
- 3 个月未访问的记忆权重下降 50% 以上
- 经常访问的记忆保持高权重
- 注入 prompt 的记忆数量稳定在 3-5 条

**工作量**：2-3 天
**优先级**：P1

---

#### 2.3 引入向量检索（Vector Search）

**现状问题**：
- `retrievalEngine.ts` 用简化 BM25 做关键词匹配
- 搜"咖啡"找不到"手冲豆子"这种语义相关记忆

**目标**：
- 小规模接入 Qdrant，只处理"长期事件/回忆类"记忆
- 结构化画像继续用 SQLite

**具体做法**：
1. 本地部署 Qdrant（Docker）：
   ```bash
   docker run -p 6333:6333 -v qdrant_storage:/qdrant/storage qdrant/qdrant
   ```
2. 新增 `src/services/vectorStore.ts`：
   - `connect()`：连接本地 Qdrant
   - `upsertMemory(id, text, metadata)`：写入记忆
   - `search(query, topK)`：语义检索
3. 使用 embedding API（如 OpenAI `text-embedding-3-small` 或本地模型）
4. 只在"长期事件/回忆类"记忆上启用向量检索
5. 结构化画像（name/identity/habits）继续走 SQLite

**验收标准**：
- 搜"咖啡"能返回"喜欢手冲豆子"相关记忆
- Qdrant 本地运行，不依赖外网
- 不影响现有 SQLite 记忆流程

**工作量**：1-1.5 周
**优先级**：P1

---

#### 2.4 记忆冲突处理（Memory Conflict Resolution）

**现状问题**：
- 用户说"我以前喜欢美式，现在改喝拿铁了"
- 系统可能存两条独立记忆，prompt 注入时都带上去，模型困惑

**目标**：
- 高置信度新记忆覆盖旧值
- 保留版本记录，prompt 中注明"最新"

**具体做法**：
1. 记忆提取时，AI 判断是否是"更新"而非"新增"
2. 如果是更新：
   - 旧值存入 `user_memory_versions` 表（或 JSON 字段）
   - 新值覆盖主表
   - `confidence` 字段标记置信度
3. prompt 注入时：
   - 只注入最新值
   - 如果有版本记录，追加"（之前是 xxx，现在改成 xxx）"

**验收标准**：
- 用户改口味后，Janet 记得最新偏好
- 不会同时说"你喜欢美式"和"你喜欢拿铁"

**工作量**：2-3 天
**优先级**：P1

---

### 第三阶段：生活更真（Phase 3: Living Real）

**时间：第 4-5 周**
**目标：让 Janet 的生活模拟有物理规则和一致性检验**

#### 3.1 物理约束可达性检查（Physical Constraints）

**现状问题**：
- `currentLocation` 只是数据，没有规则约束
- 理论上可以"瞬移"从上海到北京

**目标**：
- 行为预检：去某地前检查是否在合理距离内
- 跨城移动必须是 schedule 里预先安排的"旅行"事件

**具体做法**：
1. 在 `lifeEngine.ts` 的 `generateRandomEvent` 前加预检：
   ```typescript
   function canMoveTo(targetLocation: string): { allowed: boolean; reason?: string } {
     const current = usePersonaStore.getState().lifeState.currentLocation;
     // 简单规则：家里/公司/跳舞工作室之间自由移动
     // 跨城移动需要 schedule 中有"旅行"事件
     if (isCrossCity(current, targetLocation)) {
       const hasTravelEvent = checkScheduleFor("旅行");
       if (!hasTravelEvent) {
         return { allowed: false, reason: "没有安排旅行，不能瞬移" };
       }
     }
     return { allowed: true };
   }
   ```
2. `updateCurrentState()` 中更新 location 前先调用 `canMoveTo()`

**验收标准**：
- 没有旅行事件时，location 不会跨城变化
- 有旅行事件时，正常移动

**工作量**：3-4 天
**优先级**：P2

---

#### 3.2 主动行为颗粒度细化（Finer-Grained Autonomy）

**现状问题**：
- `generateRandomEvent` 是统一 30% 概率
- 午饭前 mood 低应该可能说"没胃口"，而不是随机事件

**目标**：
- 按时间段 + 状态做更细的决策树

**具体做法**：
1. 重写 `generateRandomEvent` 为决策树：
   ```
   if (time 在 11:00-13:00) {
     if (mood < 0) → 可能触发"没胃口"事件
     if (energy < 30) → 可能触发"想午睡"事件
     if (mood > 5 && energy > 50) → 可能触发"发现新餐厅"事件
   }
   if (time 在 18:00-20:00) {
     if (weather === "晴朗" && mood > 5) → 可能触发"要不要出去走走"事件
   }
   ```
2. 给事件模板增加更细的条件字段

**验收标准**：
- 不同时间段+状态产生不同风格的事件
- 事件与当前状态有逻辑关联，不是纯随机

**工作量**：2-3 天
**优先级**：P2

---

#### 3.3 人设一致性自动检验（Persona Consistency Check）

**现状问题**：
- 聊着聊着模型可能漂移
- 没有自动检测机制

**目标**：
- 抽最近 5 轮回复，让另一个 AI 实例打分
- 低于阈值时告警或触发重新生成

**具体做法**：
1. 在 `chatStore.ts` 中新增 `checkPersonaConsistency()` 方法
2. 每 5 轮对话后，异步执行：
   ```typescript
   const recentReplies = messages.filter(m => m.role === "assistant").slice(-5);
   const checkPrompt = `
     请评估以下回复是否符合 Janet 的核心人设：
     - 25 岁上海女生，温柔但有力量
     - 绝不自称 AI，绝不列条目
     - 说话自然，像微信聊天
     评分 0-10，10 分最符合。只输出数字。
   `;
   const score = await client.chatComplete({ ... });
   if (score < 6) {
     console.warn("[Consistency] 人设漂移告警，分数:", score);
     // 可选：触发重新生成最后一条回复
   }
   ```
3. 用轻量模型执行检验（不占用主模型资源）

**验收标准**：
- 漂移时系统能检测并告警
- 检验延迟不影响正常对话（异步执行）

**工作量**：3-4 天
**优先级**：P2

---

## 3. 工程时间线总览

| 周次 | 阶段 | 核心任务 | 产出 |
|------|------|---------|------|
| **第 1 周** | Phase 1: 人格立住 | 1.1 人格卡精简<br>1.2 分层信息注入<br>1.3 代码层硬约束<br>1.4 自我确认机制 | Janet 风格稳定，不会崩人设 |
| **第 2-3 周** | Phase 2: 记忆聪明 | 2.1 对话摘要压缩<br>2.2 记忆衰减机制<br>2.3 向量检索（Qdrant）<br>2.4 记忆冲突处理 | 上下文高效，记忆语义检索 |
| **第 4-5 周** | Phase 3: 生活更真 | 3.1 物理约束可达性<br>3.2 主动行为细化<br>3.3 人设一致性检验 | 生活模拟有规则，有自检 |

---

## 4. 暂不纳入灵魂工程的事项（后续阶段）

以下事项重要，但属于"能力扩展"而非"灵魂加固"，等灵魂工程完成后再做：

| 事项 | 原因 |
|------|------|
| Function Calling 链路 | 属于"让手能动"，不是"让灵魂稳定" |
| MCP 协议接入 | 锦上添花，FC 没通前 MCP 是空协议 |
| Skill Runtime | 需要 FC 先跑通 |
| 多 Agent（LangGraph） | 后期演进，MVP 阶段用同一模型不同 prompt 模拟 |
| 旅行系统完整版 | 物理约束已覆盖基础规则 |
| 自进化界面 | 过于远期 |

---

## 5. 给 AI 协作者的快速参考

### 5.1 如果你要接手做"人格卡精简"

**关键文件**：
- `src/services/promptBuilder.ts` —— `buildSystemPrompt()`
- `src/stores/personaStore.ts` —— `getPersonalityPrompt()`

**改动点**：
1. 在 `personaStore` 新增 `getCorePersonalityCard()`，返回 ≤500 字
2. 在 `promptBuilder` 用 `corePersonalityCard` 替换 `personality`
3. 把原 `personality` 中的状态/记忆/日程段落移到对应卡片

**验收测试**：
```typescript
// 在浏览器控制台测试
const prompt = buildSystemPrompt();
console.log(prompt.length); // 应该 < 3000
console.log(prompt.includes("Janet")); // 应该 true
```

### 5.2 如果你要接手做"代码层硬约束"

**关键文件**：
- `src/stores/chatStore.ts` —— `sendMessage()`
- `src/stores/personaStore.ts` —— `lifeState`

**改动点**：
1. 在 `sendMessage` 开头读取 `energy` 和 `mood`
2. `energy < 20` → 直接返回拒绝文案，不走模型
3. `mood < -5` → 在 system prompt 追加"回复要简短冷淡"

**验收测试**：
1. 把 energy 调到 10，发消息 → Janet 应该拒绝
2. 把 mood 调到 -8，发消息 → 回复应该 ≤20 字

### 5.3 如果你要接手做"对话摘要压缩"

**关键文件**：
- `src/stores/chatStore.ts` —— `sendMessage()`, `selectContextWindow()`

**改动点**：
1. 新增 `summarizeConversation(messages)` 方法
2. 消息数 >20 时触发摘要
3. 摘要替换原始消息（保留最近 5 轮）

**验收测试**：
1. 聊 30 轮，观察 token 消耗
2. 问"刚才我们说到哪了"，Janet 应该能接上

---

## 6. 相关文档索引

| 文档 | 说明 |
|------|------|
| `01_PROJECT_SUMMARY.md` | 项目总览与终局目标 |
| `02_CURRENT_STATE.md` | 当前代码状态 |
| `05_IMPLEMENTATION_PLAN.md` | 原始实施路线图（偏技术架构） |
| `10_CODE_READING_ORDER.md` | 代码阅读顺序指南 |
| `11_MEMORY_RUNTIME_SPEC.md` | 记忆运行时设计 |
| `12_FIRST_MILESTONE_SPEC.md` | 第一个里程碑定义 |
| `docs/persona.md` | Janet 完整人设档案 |
| `docs/ARCHITECTURE_ROADMAP.md` | 架构演进路线图 |

---

## 7. 变更记录

| 日期 | 版本 | 变更内容 |
|------|------|---------|
| 2026-05-16 | v1.0 | 初始版本，基于 Alice 建议和 DeepSeek 分析整合 |

---

> **给后续 AI 的提示**：
> 如果你看到这份文档，说明 Janet 的"灵魂工程"正在进行中。
> 当前优先级：**人格稳定 > 记忆聪明 > 生活真实 > 工具能力**。
> 不要急着加功能，先让已有的功能产生"活人感"。
