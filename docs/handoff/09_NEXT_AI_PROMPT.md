# 09. 给下一个 AI 的建议提示词

> 这个文件用于把整个 handoff 包高效交给下一个 AI 工具。
> 你可以直接复制其中的模板，再按需要替换最后的具体任务。

---

## 1. 通用交接提示词模板

请先完整阅读以下文档，并把它们作为本次任务的最高优先级上下文：

- `docs/handoff/README.md`
- `docs/handoff/01_PROJECT_SUMMARY.md`
- `docs/handoff/02_CURRENT_STATE.md`
- `docs/handoff/03_TARGET_ARCHITECTURE.md`
- `docs/handoff/04_MODULE_MAP.md`
- `docs/handoff/05_IMPLEMENTATION_PLAN.md`
- `docs/handoff/06_TASK_BACKLOG.md`
- `docs/handoff/07_GUARDRAILS.md`
- `docs/handoff/08_PERSONA_BRIEF.md`

补充参考原始文档：

- `docs/ARCHITECTURE_ROADMAP.md`
- `docs/PROJECT_REQUIREMENTS.md`
- `docs/persona.md`

你需要基于这些文档理解 Janet 项目的目标、当前进度、架构问题和后续方向。

本项目的关键前提如下：

1. Janet 当前是一个“强人格聊天系统 + 初步记忆系统 + 生活化虚拟生命体”，还不是成熟的 Agent Runtime 平台。
2. 后续开发目标不是继续堆页面，而是在不破坏 Janet 人格和活人感的前提下，补出真正的 Assistant Runtime。
3. 不要误把现有的 `SkillsPage` / `WorkflowPage` 当成完整能力，它们目前主要是 UI/配置壳。
4. 不要过早做多 agent。优先级应当是：统一记忆模型 -> 拆轻 chatStore -> 建立 task/tool/skill runtime -> 再考虑 workflow 和多 agent。
5. 任何实现都要优先考虑 Janet 的人格一致性、长期记忆连续性、活人感和系统边界。

工作方式要求：

1. 先输出你对当前问题的理解。
2. 再输出你准备修改的模块和理由。
3. 再开始具体实现。
4. 尽量只做本次明确指定的任务，不要自由扩展太多额外改动。
5. 如果涉及重构，优先小步重构，不要大爆炸式推翻。

本次你的具体任务是：

【在这里填写这次要 DeepSeek 做的具体任务】

输出要求：

- 先给设计方案
- 再开始修改代码
- 最后给变更总结、影响范围和后续建议

---

## 2. 推荐一次只交给它的任务类型

建议优先交给下一个 AI 的任务：

### 任务 A：统一记忆模型

可替换到上面的“具体任务”位置：

请你只做“统一记忆模型”这一件事。目标是梳理当前项目中所有记忆相关数据的来源、结构和读取方式，提出一个可落地的 memory model，并完成必要的最小代码重构。不要同时做 skills、workflow、多 agent。

### 任务 B：拆轻 `chatStore`

请你只做“拆轻 chatStore”这一件事。目标是识别 `chatStore` 里的核心职责，把记忆检索、模型路由、图片分支等逐步抽离出去，保留 `chatStore` 作为更纯粹的对话状态层。不要同时引入多 agent。

### 任务 C：建立最小 Task Runtime

请你只做“建立最小 Task Runtime”这一件事。目标是让系统能够识别用户输入中的普通聊天、查询、执行请求，并把执行请求转成结构化任务对象。不要同时做完整 workflow。

### 任务 D：设计 Skill Manifest

请你只做“设计 Skill Manifest”这一件事。目标是把当前 `skillStore` 从页面配置结构升级为可以支撑 runtime 的结构化 manifest。至少要定义输入、输出、允许工具、确认策略。不要同时实现所有 skill。

### 任务 E：建立最小 Tool Registry

请你只做“建立最小 Tool Registry”这一件事。优先支持 `read_file`、`write_file`、`list_directory`、`search_text`、`run_command` 五类工具，并设计统一的输入校验、权限确认和返回结构。

---

## 3. 不建议直接交给它的任务

以下任务不要一上来就交给下一个 AI：

- 一次性重构整个项目
- 直接做 4 个以上 agent
- 同时改记忆 + chatStore + skills + workflow
- 先做大量新 UI 再补运行时
- 继续用 prompt 补齐本应由 runtime 承担的系统能力

---

## 4. 最佳实践

如果你后续和 DeepSeek 协作，建议遵循：

1. 一次只给一个主题任务
2. 每次都附上这整个 handoff 文件夹
3. 要求它先总结理解，再开始动手
4. 每次完成后，让它更新 handoff 文档中的对应部分

---

## 5. 一句话用法

这个文件的目的不是描述项目，而是：

**直接帮你把下一个 AI 拉到正确工作轨道上。**
