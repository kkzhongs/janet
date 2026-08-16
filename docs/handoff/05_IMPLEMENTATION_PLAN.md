# 05. 实施路线图

> **历史实施计划（2026-05）：** Tool、Task、Skill 与 Workflow Runtime 的核心阶段已完成。请以 `docs/RUNTIME_STATUS.md` 的已完成项和明确边界为当前计划依据。

## 1. 总原则

后续开发不要采取“想到一个功能就加一个页面”的方式。

应采用：

**先补底层运行时，再叠上层能力。**

推荐顺序：

1. 统一记忆
2. 拆轻聊天主链路
3. 建立任务运行时
4. 建立工具运行时
5. 建立技能运行时
6. 建立工作流运行时
7. 最后再考虑多 agent

---

## 2. 未来 2-4 周优先级

## P0：统一记忆模型

### 目标

让 Janet 的记忆从“能用”变成“可持续扩展”。

### 任务

1. 明确记忆分层：
   - working memory
   - short-term memory
   - episodic memory
   - semantic memory
   - procedural memory
2. 明确每种记忆的存储来源与读取方式
3. 统一 `memoryStore` 和 SQLite 方案的定位
4. 为长期记忆增加基础元数据：
   - source
   - confidence
   - last_used_at
   - created_at / updated_at
   - memory_type

### 产出

- 一份记忆结构设计
- 一版统一后的 memory service / runtime 雏形
- 新的 memory schema 或兼容升级方案

---

## P0：拆轻 `chatStore`

### 目标

让聊天主链路只负责对话，不再承担越来越多系统职责。

### 任务

1. 把记忆检索逻辑移出 `chatStore`
2. 把模型路由逻辑抽到 conversation runtime 或 route service
3. 把图片生成分支抽离
4. 把“聊天请求”和“任务请求”做初步分流

### 产出

- `chatStore` 变薄
- 主链路更可维护
- 为 task runtime 预留入口

---

## P1：建立最小 Conversation Runtime

### 目标

让系统能在聊天入口判断用户当前是在：

- 聊天
- 查询
- 执行任务
- 发起复杂请求

### 任务

1. 定义意图类型
2. 定义会话输入处理入口
3. 在主消息发送前做一次意图判断
4. 将不同路径分别交给 persona / task 系统

### 产出

- conversation runtime 雏形
- intent classification 接口

---

## P1：建立最小 Task Runtime

### 目标

把“用户一句话”转成“任务对象”。

### 任务

1. 定义 Task / TaskStep 结构
2. 定义任务状态：
   - pending
   - running
   - waiting_confirm
   - done
   - failed
3. 为简单请求建立任务执行流程
4. 让系统能记录任务过程和结果

### 产出

- task runtime 雏形
- 任务生命周期设计

---

## P1：设计 Skill Manifest

### 目标

让 skills 从页面配置升级为真正的“可执行单元描述”。

### 任务

1. 定义 manifest 结构
2. 定义输入输出 schema
3. 定义允许调用的工具集合
4. 定义确认策略和运行策略

### 产出

- 新 skill schema
- 至少 2-3 个示例 manifest

---

## P2：建立最小 Tool Runtime

### 目标

让 Janet 有一个正式、可控、可审计的工具调用系统。

### 首批工具建议

- `read_file`
- `write_file`
- `list_directory`
- `search_text`
- `run_command`

### 任务

1. 定义 ToolDefinition
2. 定义输入校验
3. 定义危险动作确认规则
4. 定义统一返回结构
5. 为工具调用记录日志

### 产出

- tool registry
- tool executor
- confirm policy

---

## P2：把 Skills 打通到对话入口

### 目标

让 Janet 在聊天中能识别并调用技能，而不是只会显示技能页面。

### 任务

1. 建立 skill lookup
2. 让 conversation runtime 可调用 skill runtime
3. 让结果再回到 persona 层表达

### 产出

- 第一个真实可运行 skill

---

## P3：Workflow Runtime

### 已完成

Workflow V2 已把可视化图升级为受控执行流程：节点协议、运行上下文、`trigger -> AI -> action -> end`、SQLite 运行记录、条件分支及确认后恢复均已实现。后续只扩展真实需求驱动的触发器、并行与复杂重试。

---

## P4：多 Agent（最后做）

### 原则

在以下条件全部满足前，不建议做多 agent：

1. 单 agent 聊天/任务切换稳定
2. Tool Runtime 成熟
3. Task Runtime 成熟
4. Skill Runtime 成熟
5. 记忆模型已统一

### 建议顺序

1. planner + executor
2. reviewer
3. memory curator

---

## 3. 推荐里程碑

## Milestone 1：记忆与聊天重构完成

完成标志：

- 记忆分层清晰
- `chatStore` 被明显拆轻
- 聊天主链路更清晰

## Milestone 2：最小任务执行能力可用

完成标志：

- 能识别简单任务
- 能调用最小工具集
- 能记录任务过程

## Milestone 3：第一个真实 skill 跑通

完成标志：

- skill 有 manifest
- 技能在聊天中可调用
- 技能结果可由 Janet 自然表达

## Milestone 4：workflow 可跑

完成标志：

- 至少一种简单工作流可执行

## Milestone 5：多 agent 起步

完成标志：

- planner / executor 分工稳定

---

## 4. 推荐开发节奏

### 每次开发应尽量遵循

1. 先设计数据结构
2. 再补 runtime
3. 再接聊天入口
4. 最后再补 UI

### 不推荐的顺序

1. 先做页面
2. 再补 store
3. 最后才想运行时

这种顺序会让系统继续“看起来功能很多，但底层很虚”。

---

## 5. 本阶段成功标准

接下来这一轮开发的成功标准不是：

- 页面更多
- Demo 更花哨
- 词更多更像人

而是：

- 架构变清晰
- 记忆变统一
- 聊天和任务开始分层
- 至少有一条真正可执行的 skill/tool 链路

---

## 6. 一句话总结

这轮开发的核心任务，不是做“更多功能”，而是做：

**能支撑未来 6 个月持续扩展的底层运行时。**
