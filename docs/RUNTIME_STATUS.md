# Janet 当前运行时状态（2026-09-01）

本文件是 Janet 智能体运行能力的当前简明入口；旧路线图与交接文档用于保留历史判断，不应覆盖本文件。

## 已完成

- **Tool Runtime：** 仅已注册工具可被模型调用；工作区权限、工具 schema、确认、超时和 SQLite 审计统一执行。通用 `exec` 已从模型、前端适配器和本地桥接完全移除。
- **Task Runtime：** 任务、步骤、尝试与确认均持久化；读操作可执行，受控写入必须由用户确认。
- **Skill Runtime：** 支持显式调用、普通聊天的本地匹配建议、Skill 页直接运行，以及自然语言生成后人工审查安装。Manifest v1 校验输入与输出，限制模型只看到该 Skill 允许的工具；工具仍继承权限、确认和审计。支持本地包、GitHub 审查导入、资源受限加载、更新差异审查与备份恢复；脚本绝不自动执行。每次调用写入 `skill_run`。
- **Workflow V2：** 节点执行、运行记录、AI 文本/布尔判断、条件分支、受控写入和确认后断点续跑均已实现。
- **Memory Runtime：** Hermes 路线的本地 SQLite 记忆、来源、版本、归档、召回与遗忘已启用。
- **Credential Runtime：** 主模型、视觉模型与通义万相的 API Key 均通过 Tauri 写入 Windows 凭据管理器；启动时统一重新加载，浏览器本地存储只保留空值和非敏感配置。
- **Plugin Runtime：** 支持本地审查安装、完整性基线、作者 Ed25519 签名与按 Plugin 的密钥信任、受控嵌入 Skill、显式 MCP 启动和本地审计。可信 HTTPS 远程仓库索引同样需要独立 Ed25519 签名；私有 GitHub 来源使用保存在 Windows 凭据管理器中的只读令牌下载，仍需逐版本下载、哈希、作者签名和权限审核。

## 明确边界

- 没有默认的任意 Shell 执行，也没有多 Agent 自动协作。
- Skill 是受控配方：建议不会自动运行，所有实际调用仍受 Manifest、工具权限、确认和审计约束；它不是独立定时任务平台。
- Workflow 仍缺少可视化编辑、事件/定时触发、并行分支、发布/回滚和复杂重试策略。

## 验收入口

- Skill 与 Codex 的边界对比：`docs/CODEX_SKILL_COMPARISON.md`
- Plugin v1 包、审查与安全边界：`docs/JANET_PLUGIN_V1.md`
- 私有远程仓库发布流程：`plugin-registry/README.md`

- 工具与 Skill 边界：`docs/agent/TOOL_REGISTRY.md`
- 工作流页面：执行“查看系统信息”或“草稿确认测试”，查看最近运行记录。
- Skill：发送 `使用技能 workspace-inspector：列出已授权工作区中的文件`，检查工具调用与回答结果。
- Skill 生命周期：在技能页对 GitHub 来源包执行“检查更新”；差异必须先审查，确认更新前会创建本地备份。
- Plugin 远程更新：在插件页审查已信任仓库，选择版本“下载并审核更新”；作者密钥变更时必须再次由用户确认信任。
