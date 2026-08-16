# 02. 当前代码状态

> **历史快照说明（2026-08-13）：** 本文以下“Skills / Workflow 只是 UI”的旧判断已失效。当前状态以 `docs/RUNTIME_STATUS.md` 和 `docs/agent/TOOL_REGISTRY.md` 为准。

## 1. 当前项目技术栈

- 桌面框架：Tauri v2
- 前端：React 18 + TypeScript
- 状态管理：Zustand
- 构建：Vite
- 本地存储：SQLite（Tauri plugin-sql）+ Zustand persist
- 多模型接入：OpenAI / Anthropic / DeepSeek / Gemini / Ollama / Grok 等

---

## 2. 当前已具备的能力

### 2.1 人格系统

当前已具备：

- 完整人设资料
- 人格 prompt 构建
- 时间段、情绪、关系状态参与回复风格
- 生活状态、活动、地点等上下文注入

主要文件：

- `src/stores/personaStore.ts`
- `src/services/promptBuilder.ts`
- `docs/persona.md`

### 2.2 聊天系统

当前已具备：

- 多会话
- 模型路由
- 流式响应
- 图片消息和视觉分流
- 对话持久化
- 上下文裁切

主要文件：

- `src/stores/chatStore.ts`
- `src/services/api/client.ts`
- `src/pages/ChatPage.tsx`

### 2.3 记忆系统雏形

当前已具备：

- 从聊天中提取长期记忆
- 存储到 SQLite
- 基于 query 的简单语义检索
- 回答时把记忆注入 Prompt
- 结合 diary / event timeline 做上下文补充

主要文件：

- `src/engine/memoryEngine.ts`
- `src/engine/retrievalEngine.ts`
- `src/services/db.ts`
- `src/engine/diaryEngine.ts`

### 2.4 生活化系统

当前已具备：

- 生活状态推进
- 随机事件
- 日程剧本生成
- 离线追溯
- 朋友圈及好友互动模拟
- 日记生成

主要文件：

- `src/engine/lifeEngine.ts`
- `src/engine/dayScriptEngine.ts`
- `src/stores/socialStore.ts`
- `src/engine/diaryEngine.ts`

---

## 3. 当前存在但尚不完整的能力

### 3.1 Skills

当前已有：

- 技能数据结构
- 技能中心 UI
- 安装/卸载/创建技能的本地状态

当前已有：

- Manifest v1、输入/输出 schema、工具 allowlist 与 Tool Runtime 继承确认
- 显式聊天调用、模型工具限制、结果校验与 `skill_run` 审计

当前缺失：

- 非聊天触发、可视化编排、发布/回滚工作台

结论：

**当前 Skills 已是受控的聊天运行能力。**

### 3.2 Workflow

当前已有：

- workflow 数据结构
- workflow 编辑 UI
- 节点与边模型

当前已有：

- 工作流 V2 执行器、节点协议、上下文、SQLite 运行记录与失败收尾
- AI 判断、条件分支及写入确认后的断点续跑

当前缺失：

- 可视化编辑、事件/定时触发、并行与发布/回滚

结论：

**当前 Workflow 已具备受控执行引擎。**

### 3.3 Tool Calling

当前已有：

- API type 中预留了 `tool_calls` 等字段
- 某些“工具感”能力零散存在于聊天逻辑中

当前缺失：

- 正式 Tool Registry
- 统一工具接口
- 统一权限确认策略
- 统一执行日志和错误模型

结论：

**工具调用目前还没有形成正式运行时。**

### 3.4 多 agent

当前状态：

- 基本没有实装基础

缺失：

- planner
- executor
- critic / reviewer
- agent bus
- 共享任务状态

结论：

**多 agent 尚未开始。**

---

## 4. 当前架构中的主要问题

### 4.1 `chatStore` 过重

`chatStore` 目前同时承担了：

- 会话管理
- 模型路由
- prompt 拼装
- 记忆检索
- 消息入库
- 图片生成分支
- 记忆提取触发

问题：

- 后续接 tools / skills / tasks 会越来越难维护
- 任何新能力都会继续往 `chatStore` 塞
- 单点复杂度越来越高

### 4.2 记忆路径不够统一

当前至少存在以下几类“记忆式数据”：

- 会话消息
- SQLite 用户记忆
- event stream
- diary entry
- daily interaction summary
- Zustand `memoryStore`（但主链路里存在感很低）

问题：

- 容易多头演进
- 后续很难定义“到底什么是真正的长期记忆”
- skill / agent 未来无法稳定读写

### 4.3 Prompt 在承担太多系统职责

Prompt 现在不仅负责人格表达，还承担了很多：

- 上下文组织
- 行为约束
- 某些系统分流逻辑的补偿

问题：

- 适合聊天，不适合复杂执行
- 一旦任务复杂，Prompt 很容易变成难维护的大黑盒

### 4.4 页面和能力不对齐

很多页面已经存在，但运行时没跟上。

风险：

- 容易让接手者误判能力成熟度
- 容易优先做“看起来有”的东西，而不是“真正能跑”的东西

---

## 5. 当前可复用与需重构部分

### 可强力复用

- `personaStore`
- `promptBuilder` 中与人格强相关部分
- `lifeEngine`
- `socialStore`
- `dayScriptEngine`
- `diaryEngine`
- `db.ts`
- `AIAPIClient`

### 需要逐步拆分/重构

- `chatStore`
- `memoryStore` 的定位
- skill 定义结构
- workflow 定义结构
- 工具调用入口

---

## 6. 现阶段最现实的结论

当前 Janet 可以继续高质量推进的方向：

- 更像活人
- 更会聊天
- 更能记住人
- 更有生活感

当前 Janet 不适合直接硬上去的方向：

- 全面工具执行平台
- 通用 workflow 平台
- 多 agent 大系统

所以当前开发重点应当是：

**把 Janet 从“Prompt 驱动的强人格聊天系统”，演进成“带人格外壳的 Runtime 驱动助手”。**
