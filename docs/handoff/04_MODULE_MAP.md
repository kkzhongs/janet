# 04. 模块地图

> **历史交接快照（2026-05）：** `src/runtime/skill/` 与 `src/runtime/workflow/` 已落地；本文对 `skillStore`、`workflowStore` 的“占位层”判断仅代表当时状态。当前入口见 `docs/RUNTIME_STATUS.md`。

## 1. 顶层目录概览

### `docs/`

文档目录。

重点文件：

- `persona.md`
- `PROJECT_REQUIREMENTS.md`
- `ARCHITECTURE_ROADMAP.md`
- `handoff/`（本包）

### `src/`

前端主逻辑目录。

### `src-tauri/`

Tauri/Rust 侧配置与能力。

---

## 2. 当前关键模块及职责

## 2.1 `src/stores/personaStore.ts`

职责：

- Janet 的核心人设
- 生活状态
- 情绪与能量
- 用户关系
- 当前上下文与人格 Prompt

性质判断：

- 高价值核心资产
- 建议尽量保留，不做重构式破坏

---

## 2.2 `src/stores/chatStore.ts`

职责：

- 对话列表管理
- 发送消息
- 模型路由
- 历史上下文截取
- 记忆检索与注入
- 消息入库
- 部分图片生成分支
- 记忆抽取触发

性质判断：

- 当前主链路核心
- 也是未来最需要拆轻的模块

主要问题：

- 过重
- 职责混合
- 容易持续膨胀

---

## 2.3 `src/services/promptBuilder.ts`

职责：

- 拼装系统 Prompt
- 注入人格、上下文、记忆、时间线、回复指导

性质判断：

- 当前非常关键
- 未来仍保留，但只适合负责人格表达与风格控制

风险：

- 不应继续承载更多任务编排职责

---

## 2.4 `src/engine/memoryEngine.ts`

职责：

- 从聊天中提取长期记忆
- 调用模型生成结构化记忆
- 写入 SQLite

性质判断：

- 是当前长期记忆链路的核心入口
- 可保留，但未来应纳入正式 `memory runtime`

---

## 2.5 `src/engine/retrievalEngine.ts`

职责：

- 基于简单 token/BM25 风格匹配做记忆检索

性质判断：

- 当前可用
- 后续可继续升级

局限：

- 检索能力仍比较轻量
- 不适合未来复杂任务与大量记忆

---

## 2.6 `src/services/db.ts`

职责：

- SQLite 统一访问
- 聊天记录
- 事件流
- 用户记忆
- 日记

性质判断：

- 非常重要
- 后续所有 runtime 都会依赖

建议：

- 保持为统一数据访问层
- 后续可以继续往 repository/service 层演进

---

## 2.7 `src/engine/lifeEngine.ts`

职责：

- 推进 Janet 的生活状态
- 基于时间更新活动、情绪、能量
- 随机生成生活事件

性质判断：

- 活人感的重要组成部分
- 不建议用“任务系统”替代

---

## 2.8 `src/engine/dayScriptEngine.ts`

职责：

- 生成某一天的日程剧本
- 执行离线生活追溯
- 将生活剧本转为事件、消息、朋友圈材料

性质判断：

- 很适合作为“生活层”的能力保留

---

## 2.9 `src/engine/diaryEngine.ts`

职责：

- 根据事件流与聊天摘要生成 Janet 日记
- 写回 daily interaction memory

性质判断：

- 属于 episodic memory 的重要来源

---

## 2.10 `src/stores/socialStore.ts`

职责：

- 朋友圈
- 好友互动
- 评论与通知
- 自动生成动态

性质判断：

- 非任务型核心
- 是“活人感”的外显模块

---

## 2.11 `src/stores/skillStore.ts`

职责：

- 存储技能数据
- 管理安装/卸载状态

当前状态：

- `skillStore` 负责安装状态与页面状态。
- `src/runtime/skill/` 提供 Manifest v1、执行协议、输入输出校验、GitHub 生命周期与审计接入。

---

## 2.12 `src/stores/workflowStore.ts`

职责：

- 存储工作流结构

当前状态：

- `workflowStore` 仍负责工作流结构与编辑状态。
- 执行由 `src/runtime/workflow/executor.ts` 与 `repository.ts` 承担，支持运行记录、AI 判断、条件分支与确认后续跑。

---

## 2.13 `src/services/api/client.ts`

职责：

- 对接不同 provider
- 统一 chat / stream 请求

性质判断：

- 底层 API 能力层
- 可继续复用

注意：

- 当前虽有 `tool_calls` 相关类型预留，但未形成真正运行时闭环

---

## 3. 页面层现状

### 已有核心页面

- `ChatPage.tsx`
- `MomentsPage.tsx`
- `MemoryPage.tsx`
- `SettingsPage.tsx`

### 已有但能力未成型页面

- `SkillsPage.tsx`
- `WorkflowPage.tsx`
- `AppsPage.tsx`

原则：

- 页面存在 != 能力完整

---

## 4. 当前最关键的耦合点

### 耦合点 1：`chatStore`

几乎所有新能力都会想塞进这里。

### 耦合点 2：`promptBuilder`

一旦没有运行时支撑，很多系统逻辑会继续被迫写进 Prompt。

### 耦合点 3：记忆多路径

当前不同形式的记忆性数据还没有形成统一分层。

---

## 5. 推荐的后续模块拆分方向

建议新增：

- `src/runtime/conversation/`
- `src/runtime/task/`
- `src/runtime/tool/`
- `src/runtime/skill/`
- `src/runtime/workflow/`
- `src/runtime/memory/`

建议保留：

- `src/engine/` 作为“生活推进层”
- `src/stores/` 作为状态层

---

## 6. 接手时最先看的代码

如果接手者需要快速进入开发状态，建议按以下顺序看代码：

1. `src/stores/chatStore.ts`
2. `src/services/promptBuilder.ts`
3. `src/stores/personaStore.ts`
4. `src/services/db.ts`
5. `src/engine/memoryEngine.ts`
6. `src/engine/retrievalEngine.ts`
7. `src/engine/lifeEngine.ts`
8. `src/engine/dayScriptEngine.ts`
9. `src/engine/diaryEngine.ts`
10. `src/stores/skillStore.ts`
11. `src/stores/workflowStore.ts`

---

## 7. 一句话总结

当前 Janet 的代码结构中：

- `personaStore + life/social/diary/dayScript` 是“灵魂层”
- `chatStore + promptBuilder` 是“当前主控制层”
- `skillStore + workflowStore` 是运行时能力的状态与编辑入口；执行逻辑位于 `src/runtime/skill/` 和 `src/runtime/workflow/`。

后续真正要补的是：

**runtime 层。**
