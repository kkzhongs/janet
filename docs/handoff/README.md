# Janet Handoff Package（历史交接归档）

> **状态说明（2026-09-01）：** 本文件夹记录 2026-05-16 的架构诊断与当时的
> 实施计划，不是当前能力的权威来源。Task Runtime、受控 Tool Runtime、Skill
> Runtime 与 Workflow V2 均已在之后实现；Plugin v1、作者签名和可信私有远程
> 仓库也已上线。接手前请优先阅读 `docs/RUNTIME_STATUS.md`、
> `docs/JANET_PLUGIN_V1.md`、`docs/agent/TOOL_REGISTRY.md` 和测试，再把本目录
> 当作历史背景使用。

> 这是给后续 AI 工具或协作者使用的交接文档包。
> 目标：让接手者在尽量少来回沟通的情况下，快速理解 Janet 项目的现状、目标、架构问题与下一步工作。
> 项目根目录：`f:\janet\janet`
> 文档更新时间：2026-05-16

---

## 1. 这个文件夹是做什么的

这个文件夹不是项目原始需求文档的替代品，而是一个**面向开发交接**的“工作包”。

适用场景：

- 丢给 DeepSeek / Claude / GPT 等外部 AI 工具
- 后续自己隔几天回来继续做
- 给其他开发者快速补上下文

设计原则：

- 尽量自包含
- 优先讲清“接下来该做什么”
- 避免只讲概念，不讲代码现状

---

## 2. 推荐阅读顺序

如果你是第一次接手，请按以下顺序阅读：

1. `01_PROJECT_SUMMARY.md`
2. `02_CURRENT_STATE.md`
3. `03_TARGET_ARCHITECTURE.md`
4. `04_MODULE_MAP.md`
5. `10_CODE_READING_ORDER.md`
6. `11_MEMORY_RUNTIME_SPEC.md`
7. `12_FIRST_MILESTONE_SPEC.md`
8. `05_IMPLEMENTATION_PLAN.md`
9. `06_TASK_BACKLOG.md`
10. `13_OPEN_QUESTIONS_AND_DEFAULTS.md`
11. `07_GUARDRAILS.md`
12. `08_PERSONA_BRIEF.md`
13. `09_NEXT_AI_PROMPT.md`

---

## 3. 文件说明

### `01_PROJECT_SUMMARY.md`

项目总述：

- Janet 最终要做成什么
- 当前项目定位
- 当前最强和最弱的部分
- 一句话判断

### `02_CURRENT_STATE.md`

当前代码进度扫描：

- 已有能力
- 未完成但页面已存在的能力
- 当前实际架构问题
- 哪些模块可以复用，哪些要重构

### `03_TARGET_ARCHITECTURE.md`

目标架构设计：

- Janet Persona Layer
- Assistant Runtime Layer
- Task / Tool / Skill / Memory / Agent 等运行时分层

### `04_MODULE_MAP.md`

当前主要代码模块地图：

- 关键目录
- 关键模块职责
- 目前的耦合点和风险点

### `05_IMPLEMENTATION_PLAN.md`

中短期实施路线图：

- 2-4 周优先级
- 开发顺序
- 每阶段的目标和产出

### `06_TASK_BACKLOG.md`

可直接执行的任务清单：

- 适合后续 AI 工具直接接手实现
- 包含优先级、目标、交付结果、注意事项

### `07_GUARDRAILS.md`

开发边界与注意事项：

- 什么不能破坏
- 什么要优先
- 哪些坑要避开

### `08_PERSONA_BRIEF.md`

面向开发的 Janet 人设摘要：

- 只保留和系统行为、提示词、体验一致性相关的关键信息
- 不替代完整的 `docs/persona.md`

### `09_NEXT_AI_PROMPT.md`

给下一个 AI 的交接提示词模板：

- 可直接复制给 DeepSeek / Claude / GPT
- 限制其工作边界
- 让它按正确方式开始接手

### `10_CODE_READING_ORDER.md`

代码阅读顺序：

- 先读哪些模块
- 每个模块该重点看什么
- 读完后应该能回答哪些问题

### `11_MEMORY_RUNTIME_SPEC.md`

记忆与运行时规格草案：

- 当前记忆现状
- 目标分层
- 建议类型结构
- 读写策略与迁移方向

### `12_FIRST_MILESTONE_SPEC.md`

第一阶段里程碑规格：

- 第一阶段到底做什么
- 不能做什么
- 验收标准是什么

### `13_OPEN_QUESTIONS_AND_DEFAULTS.md`

待确认问题与默认决策：

- 目前尚未完全拍板的方向
- 缺少明确决策时的默认执行策略

---

## 4. 与原始文档的关系

本 handoff 包是“开发导向”的整理版。

如果还需要更完整的信息，可以进一步参考项目中的原始文档：

- `docs/persona.md`
- `docs/PROJECT_REQUIREMENTS.md`
- `docs/ARCHITECTURE_ROADMAP.md`

其中：

- `persona.md` 是完整人设原档
- `PROJECT_REQUIREMENTS.md` 是项目早期需求文档
- `ARCHITECTURE_ROADMAP.md` 是本次阶段性架构判断总纲

---

## 5. 最重要的结论

Janet 当前已经是一个：

**强人格聊天系统 + 初步记忆系统 + 生活化虚拟生命体**

但还不是一个：

**成熟的可执行 Agent Runtime 平台**

所以接下来最优路线不是继续堆页面，而是：

**在不破坏 Janet 人格与活人感的前提下，补出真正的 Assistant Runtime。**

---

## 6. 给后续 AI 工具的操作建议

如果你是接手的 AI 工具，请优先做以下事情：

1. 先明确本阶段到底是“补地基”还是“加功能”
2. 不要把现有 `SkillsPage` 和 `WorkflowPage` 误判为“系统已具备能力”
3. 优先梳理记忆、任务、工具、技能这四层运行时边界
4. 没有明确要求前，不要急着做多 agent
5. 任何新能力都要考虑是否破坏 Janet 的人格一致性
6. 优先按 `10_CODE_READING_ORDER.md` 的顺序读代码
7. 如果要直接开工，先按 `12_FIRST_MILESTONE_SPEC.md` 的范围执行
8. 如果遇到产品决策不明确的地方，按 `13_OPEN_QUESTIONS_AND_DEFAULTS.md` 中的默认决策推进

---

## 7. 建议的下一步

从工程优先级看，建议接手后先做：

1. 统一记忆模型
2. 拆轻 `chatStore`
3. 建立最小 `Task Runtime`
4. 设计可执行 `Skill Manifest`
5. 打通最小工具链

如果只做一件事，优先做：

**统一记忆模型 + 把聊天主链路从“Prompt 主导”升级到“Runtime 主导”。**
