# 10. 代码阅读顺序

> **历史阅读顺序（2026-05）：** 阅读运行能力时，应优先查看 `src/runtime/task/`、`src/runtime/tool/`、`src/runtime/skill/` 与 `src/runtime/workflow/`，再查看 Store 与页面。

> 本文件的目的不是列出所有文件，而是告诉接手者：如果要快速进入开发状态，应该按什么顺序读代码，以及每一步在找什么。

---

## 1. 总原则

不要一上来就从页面开始读。

推荐顺序是：

1. 聊天主链路
2. Prompt 与人格层
3. 数据与记忆层
4. 生活化引擎
5. 技能与 Workflow Runtime

原因：

- Janet 当前是“聊天系统主导”，不是“页面主导”
- 关键问题在 runtime 和数据边界，不在 UI 细节

---

## 2. 第一组：先读聊天主链路

### 1. `src/stores/chatStore.ts`

为什么先读：

- 这是当前系统的主中枢
- 里面串起了会话、模型、记忆、事件、图片、提取等多个分支

阅读时重点看：

- `sendMessage()`
- 会话结构
- 上下文裁切逻辑
- 记忆检索与注入点
- 什么时候触发记忆提取

你要带着的问题去读：

- 哪些职责不该继续放在这里
- 将来 `conversation runtime` 和 `task runtime` 应从哪里切入

### 2. `src/pages/ChatPage.tsx`

为什么看：

- 这是 UI 入口
- 能看清消息发送前后发生了什么

重点看：

- 用户输入如何进入 `chatStore`
- `thoughtChain` 目前扮演的角色
- `lifeEngine.start()` 的启动位置

注意：

- `thoughtChain` 目前更像辅助气氛层，而不是正式任务推理中枢

---

## 3. 第二组：再读人格与 Prompt 层

### 3. `src/stores/personaStore.ts`

为什么看：

- 这是 Janet 的灵魂资产
- 后续所有重构都不应破坏这里的核心定位

重点看：

- profile / traits / userRelation / lifeState
- `getCurrentContext()`
- `getPersonalityPrompt()`

目标：

- 理解 Janet 为什么现在“像一个人”

### 4. `src/services/promptBuilder.ts`

为什么看：

- 当前几乎所有系统能力最终都要经过 Prompt 表达

重点看：

- `buildSystemPrompt()`
- `buildReplyGuidance()`
- 当前哪些东西是“人格表达”
- 当前哪些东西其实是在“用 Prompt 顶替 runtime”

你要识别的问题：

- 哪些逻辑应该保留在 Prompt
- 哪些逻辑以后应移出 Prompt

---

## 4. 第三组：读数据与记忆层

### 5. `src/services/db.ts`

为什么看：

- 这是所有持久化数据的入口
- 后续 memory runtime 和 task log 基本都会落在这里或其上层

重点看：

- `user_memory`
- `chat_history`
- `event_stream`
- `diary_entries`

目标：

- 理解当前有哪些“类似记忆的数据”

### 6. `src/engine/memoryEngine.ts`

为什么看：

- 当前长期记忆的提取入口在这里

重点看：

- 如何生成记忆提取 Prompt
- 如何决定 key / value / category
- 如何写入数据库

要识别的问题：

- 当前记忆提取缺哪些元数据
- 未来如何接入正式 memory runtime

### 7. `src/engine/retrievalEngine.ts`

为什么看：

- 当前记忆检索逻辑在这里

重点看：

- token 化方式
- score 计算方式
- 适用范围和局限

目标：

- 理解当前“长期记忆能被用起来”的最小基础是怎么做的

### 8. `src/stores/memoryStore.ts`

为什么看：

- 这是一个低耦合但定位模糊的记忆 store

重点看：

- 它现在实际有没有被主链路使用
- 它与 SQLite 记忆的关系是什么

目标：

- 为“统一记忆模型”做准备

---

## 5. 第四组：读生活化系统

### 9. `src/engine/lifeEngine.ts`

为什么看：

- Janet 的活人感很大一部分来自这里

重点看：

- 时间推进
- 情绪变化
- 活动变化
- 随机事件生成

### 10. `src/engine/dayScriptEngine.ts`

为什么看：

- 这是 Janet “离线生活”很关键的一层

重点看：

- 日程剧本生成
- 离线事件回放
- 消息与朋友圈如何从 day script 里产出

### 11. `src/engine/diaryEngine.ts`

为什么看：

- 这是 episodic memory 的重要来源

重点看：

- 事件流如何转成日记
- `daily_interaction` 如何生成

### 12. `src/stores/socialStore.ts`

为什么看：

- 朋友圈和好友互动是 Janet 生活感的外显模块

重点看：

- 动态生成
- 好友互动
- 自动评论与回复

目标：

- 理解为什么 Janet 不只是“收到消息才存在”

---

## 6. 第五组：读 Skill 与 Workflow Runtime

### 13. `src/stores/skillStore.ts`

为什么看：

- 这里能看出当前技能系统的边界只到哪里

重点看：

- 当前 skill 的字段
- 缺少哪些 runtime 所需字段

### 14. `src/pages/SkillsPage.tsx`

为什么看：

- 了解现有 UI 与数据结构

目标：

- 区分“页面可用”和“技能可运行”的差别

### 15. `src/stores/workflowStore.ts`

为什么看：

- 理解当前 workflow 数据模型

重点看：

- 节点类型
- 边结构

### 16. `src/pages/WorkflowPage.tsx`

为什么看：

- 了解现有 workflow UI 外壳

目标：

- 理解工作流 UI 如何调用现有 `src/runtime/workflow/executor.ts`

---

## 7. 第六组：读 API 与设置层

### 17. `src/services/api/client.ts`

为什么看：

- 多 provider 统一能力在这里

重点看：

- stream / non-stream 行为
- provider 格式兼容
- 类型里预留的 `tool_calls` 与现实落差

### 18. `src/stores/settingsStore.ts`

为什么看：

- 能看清有哪些“已经有开关但未必真正接入”的功能

重点看：

- `autoMemory`
- `semanticMemory`
- 路由配置
- 视觉模型设置

---

## 8. 阅读完成后的结论模板

一个合格的接手者，读完以上代码后，应该能清楚说出以下几点：

1. Janet 现在真正强的是什么
2. `chatStore` 为什么需要拆
3. 当前记忆为什么还不够正式
4. 为什么不能直接做多 agent
5. 后续 runtime 应该从哪里接入

如果还回答不清这五点，就不应该开始大改代码。

---

## 9. 一句话总结

这份阅读顺序的核心目的，是让接手者先理解：

**Janet 当前的核心问题不是 UI 不够，而是运行时边界还没正式长出来。**
