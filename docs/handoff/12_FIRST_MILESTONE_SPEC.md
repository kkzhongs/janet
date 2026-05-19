# 12. 第一阶段里程碑规格

> 本文件用于回答一个很实际的问题：
> DeepSeek 接手后，第一阶段到底应该做到什么程度，才算“做对了”。

---

## 1. 第一阶段目标

第一阶段不要试图“让 Janet 一下子变成完整 Agent 平台”。

第一阶段只做三件事：

1. 统一记忆模型
2. 拆轻聊天主链路
3. 建立最小任务识别入口

换句话说，第一阶段的目标是：

**让 Janet 从纯 Prompt 主导的聊天系统，开始过渡到 Runtime 主导的助手系统。**

---

## 2. 第一阶段不包含什么

以下内容不应纳入第一阶段：

- 多 agent
- 完整 workflow runtime
- 大量新 UI
- 大规模视觉效果升级
- 一次性重构整个项目

如果第一阶段把这些都带上，极大概率会把焦点打散。

---

## 3. 第一阶段必须产出的内容

## 3.1 记忆层产出

必须产出：

1. 一份统一后的 memory model
2. 一层明确的 memory service / runtime
3. 明确 `memoryStore` 的最终定位
4. 明确 `user_memory / event_stream / diary / chat_history` 分别属于哪种记忆层

### 验收标准

- 接手者可以清楚回答“系统现在有哪些记忆层”
- 读取和写入入口不再散落在各处

---

## 3.2 聊天主链路产出

必须产出：

1. `chatStore` 变薄
2. 部分逻辑从 `chatStore` 移出：
   - 记忆读取
   - 路由决策
   - 任务入口判断

### 验收标准

- `chatStore` 更接近对话状态层
- 新 runtime 已能介入消息处理链路

---

## 3.3 Conversation / Task 入口产出

必须产出：

1. 最小 intent 判断入口
2. 最小任务对象结构
3. 普通聊天与执行请求开始分流

### 验收标准

- 至少能把请求区分为：
  - 普通聊天
  - 查询
  - 执行型请求

---

## 4. 推荐的落地方式

## 第一步：先补类型和边界

优先做：

- Memory types
- Conversation intent types
- Task types

不要先做大量实现细节。

## 第二步：再补 service / runtime 雏形

优先做：

- memory service
- conversation runtime
- task runtime skeleton

## 第三步：最后接回聊天入口

把这些新层小步接回 `chatStore` / `ChatPage`

---

## 5. 第一阶段完成后的系统状态

完成后，系统应该达到：

### 能做到

- 更清楚地组织记忆
- 更清楚地区分聊天与任务
- 更容易继续往 skill / tool runtime 演进

### 还做不到

- 完整多 agent
- 完整 workflow
- 通用任务自动执行平台

这是正常的，不是失败。

---

## 6. 推荐的第一阶段文件落点

建议新增但不要求完全一致：

```text
src/
  runtime/
    memory/
      types.ts
      service.ts
    conversation/
      types.ts
      runtime.ts
    task/
      types.ts
      runtime.ts
```

---

## 7. 代码改动边界建议

第一阶段建议优先改动：

- `src/stores/chatStore.ts`
- `src/services/db.ts`
- `src/engine/memoryEngine.ts`
- 新增 `src/runtime/*`

第一阶段建议尽量不要重改：

- `personaStore`
- `lifeEngine`
- `socialStore`
- 大部分页面 UI

---

## 8. 第一阶段验收问题清单

如果第一阶段完成，应该能回答以下问题：

1. Janet 的记忆现在分成哪几层？
2. `memoryStore` 还保留吗？如果保留，定位是什么？
3. `chatStore` 还承担了哪些职责？哪些已移走？
4. 系统如何判断一个输入是聊天还是任务？
5. 下一步为什么能自然进入 tool / skill runtime？

只要这五个问题回答得清楚，说明第一阶段方向是对的。

---

## 9. 第一阶段的错误做法

以下是常见错误：

- 一开始就做完整 agent orchestration
- 先做 skill UI 优化
- 先做 workflow 拖拽体验
- 再继续把逻辑堆进 `chatStore`
- 只改 Prompt，不补 runtime

---

## 10. 一句话总结

第一阶段真正的成功标准不是“Janet 多了多少新功能”，而是：

**Janet 的底层边界开始清晰，后续架构终于有了可持续扩展的起点。**
