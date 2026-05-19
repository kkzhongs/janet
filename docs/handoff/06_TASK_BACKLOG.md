# 06. 任务清单

> 本文件中的任务，优先按顺序执行。
> 如果是交给外部 AI 工具，建议一次只做一个大任务，避免同时改太多层。

---

## P0-1：统一记忆模型

### 目标

将当前零散的“记忆性数据”统一成正式分层结构。

### 需要处理的现状

当前存在：

- 会话消息
- `user_memory`
- `event_stream`
- `diary_entries`
- `daily_interaction_xxx`
- `memoryStore`

### 交付物

1. 一份统一的 memory model 设计
2. 一组新的类型定义
3. 一层 memory service / runtime
4. 必要时增加迁移逻辑

### 完成标准

- 每一类记忆都有清晰定位
- 读取与写入入口明确
- 后续 skills / tasks 可以稳定使用

---

## P0-2：拆轻 `chatStore`

### 目标

把聊天状态和系统运行逻辑拆开。

### 任务

1. 识别 `chatStore` 中的职责边界
2. 抽离：
   - 模型路由
   - 记忆检索
   - 图片处理
   - 任务分流预处理
3. 保留 `chatStore` 只做：
   - 对话列表
   - 当前会话
   - 消息追加
   - 加载状态

### 完成标准

- `chatStore` 明显变薄
- 新能力不再直接往 `chatStore` 塞

---

## P0-3：建立最小 Conversation Runtime

### 目标

让聊天入口可以识别不同类型的请求。

### 任务

1. 定义 intent 类型
2. 定义 conversation runtime 入口
3. 在发送消息前做意图判断
4. 区分：
   - 普通聊天
   - 记忆查询
   - 工具/技能请求
   - 复杂任务

### 完成标准

- 输入请求不再都直接落到一个聊天分支

---

## P1-1：建立 Task Runtime

### 目标

支持结构化任务对象。

### 任务

1. 定义 Task 类型
2. 定义 TaskStep 类型
3. 定义任务状态流转
4. 增加任务执行记录

### 完成标准

- 至少一种简单任务可以被建模并执行

---

## P1-2：设计 Skill Manifest

### 目标

让 skill 成为正式运行单元，而不是页面数据。

### 任务

1. 重新设计 skill schema
2. 支持：
   - name
   - description
   - input schema
   - prompt template
   - allowed tools
   - confirm policy
   - output schema
3. 准备 2-3 个示例 skill

### 推荐首批 skill

- 文件整理
- 文本改写
- 项目总结

### 完成标准

- skill 数据结构可直接支撑 runtime 使用

---

## P1-3：建立 Tool Registry

### 目标

建立正式工具层。

### 推荐首批工具

- `read_file`
- `write_file`
- `list_directory`
- `search_text`
- `run_command`

### 任务

1. 定义 ToolDefinition
2. 实现工具注册机制
3. 实现输入校验
4. 实现确认策略
5. 实现统一结果结构

### 完成标准

- 工具不再是散落在各处的临时逻辑

---

## P1-4：实现第一个真实 Skill

### 目标

验证新架构是能跑起来的。

### 推荐 skill

`文件整理助手`

### 为什么先做它

- 输入清晰
- 步骤明确
- 风险可控
- 比较能验证 skill + tool + confirm policy 全链路

### 完成标准

- 用户通过聊天触发 skill
- runtime 识别 skill
- skill 调用工具
- 结果由 Janet 用自然口吻返回

---

## P2-1：建立 Workflow Runtime

### 目标

让 workflow 真正可执行。

### 任务

1. 定义 workflow context
2. 定义节点执行协议
3. 实现最小执行器
4. 支持日志和失败状态

### 完成标准

- 至少一个简单流程可运行

---

## P2-2：统一任务日志与执行历史

### 目标

让任务执行结果可回顾、可调试、可用于记忆回写。

### 任务

1. 记录任务日志
2. 记录工具调用历史
3. 记录 skill 执行结果
4. 建立失败原因与状态码模型

### 完成标准

- 能追踪任务为什么成功/失败

---

## P2-3：把执行结果写回记忆

### 目标

让 Janet 不只是“做完事”，而是“能从做过的事中积累记忆”。

### 任务

1. 定义 procedural memory
2. 决定哪些执行结果写回
3. 决定哪些任务经验进入长期偏好

### 完成标准

- Janet 对重复任务开始有经验积累

---

## P3-1：多 Agent 起步

### 前置条件

以下条件没完成，不要开做：

- 记忆模型统一
- task runtime 可用
- tool runtime 可用
- 至少一个 skill 跑通
- workflow runtime 有雏形

### 起步方案

先做两个：

- planner
- executor

### 完成标准

- 复杂请求可以先规划，再执行

---

## 不建议现在做的任务

以下内容暂不建议优先：

- 过早做 4 个以上 agent
- 做很多新的页面壳
- 做复杂的图形化 workflow 交互优化
- 做大量风格性 Prompt 微调而不补底层 runtime

---

## 任务执行建议

如果把任务丢给外部 AI 工具，建议采用以下模板：

1. 说明当前目标文件
2. 说明本次只允许改哪几个模块
3. 要求先输出设计，再动代码
4. 每次只做一个主题任务

推荐一次只让 AI 做：

- “统一记忆模型”
- 或“拆轻 chatStore”
- 或“建立 tool registry”

不要一次要求它同时做：

- 记忆
- skills
- workflow
- 多 agent

否则大概率会产出一堆混在一起、后续难维护的代码。
