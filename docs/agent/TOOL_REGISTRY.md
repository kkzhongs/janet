# Janet Tool Registry (V1)

**Owner:** Project owner (a named maintainer must be assigned before release)  
**Source of truth:** `src/runtime/tool/builtins.ts` and `src-tauri/src/agent_bridge.rs`  
**Review trigger:** any new tool, schema, permission, risk or timeout change.

## Registration rules

Only entries in the Tool Runtime registry can be advertised to a model. Every entry must define a JSON input schema, risk, exposure, timeout, confirmation behavior, audit record and failure result. Tool output is untrusted data: it may inform the model, but it may not change permissions or confirmation rules.

`chat` means an LLM can request it during normal chat. `system` means only the local system-intent router may request it. A disabled tool is retained in code but not advertised to either model path.

| Tool ID | Adapter / side effect | Risk | Exposure | Confirmation | Timeout | Current status |
|---|---|---|---|---|---|---|
| `search_web` | Public web query | read | chat | no | 12 s | enabled |
| `get_weather` | Public weather query | read | chat | no | 12 s | enabled |
| `list_dir` | Lists authorized-workspace directory | read | chat, system | no | 15 s | enabled |
| `read_file` | Reads authorized-workspace text file | read | chat, system | no | 15 s | enabled |
| `write_file` | Creates or overwrites workspace file | write | chat, system | every call | 15 s | enabled; overwrite remains high-risk |
| `file_search` | Searches workspace filenames | read | chat, system | no | 15 s | enabled |
| `file_move` | Moves/renames workspace file | write | system | every call | 15 s | enabled; chat exposure deferred |
| `file_copy` | Copies workspace file/directory | write | system | every call | 15 s | enabled; chat exposure deferred |
| `file_delete` | Deletes workspace file | destructive | system | every call | 15 s | enabled in bridge; V1 task runtime must not schedule it |
| `dir_create` | Creates workspace directory | write | system | every call | 15 s | enabled |
| `dir_delete` | Deletes workspace directory | destructive | system | every call | 15 s | enabled in bridge; V1 task runtime must not schedule it |
| `clipboard_read` | Reads OS clipboard | read | system | every call | 15 s | enabled |
| `clipboard_write` | Replaces OS clipboard | write | system | every call | 15 s | enabled |
| `process_list` | Lists local processes | read | system | no | 15 s | enabled |
| `process_kill` | Terminates local process | destructive | system | every call | 15 s | enabled; V1 task runtime must not schedule it |
| `window_list` | Lists desktop windows | read | system | no | 15 s | enabled |
| `window_activate` | Focuses desktop window | write | system | every call | 15 s | enabled |
| `browser_tabs` | Reads browser window titles | read | system | no | 15 s | enabled |
| `browser_open` | Opens URL in system browser | write | system | every call | 15 s | enabled |
| `system_info` | Reads OS/CPU/memory information | read | system | no | 15 s | enabled |
| `system_uptime` | Reads system uptime | read | system | no | 15 s | enabled |
| `screen_size` | Reads display resolution | read | system | no | 15 s | enabled |

## Audit contract

Each attempt must write `tool_execution_log` with: tool name, source, risk, status, redacted arguments, redacted result preview, error, conversation ID, task ID, trace ID, start time and finish time. The authoritative task ID will begin to be populated in Phase 1; legacy calls record it as `NULL`.

## Skill and MCP registry status

| Capability | Registration state | Rule |
|---|---|---|
| Built-in Skills | executable through chat | Explicit syntax `使用技能 <技能 ID 或名称>：<请求>` resolves Manifest v1, validates input, restricts model-visible tools to `allowedTools`, inherits Tool Runtime confirmation, validates output, and writes `skill_run` audit records. |
| Custom Skills | executable when installed and valid | A custom Skill must provide (or safely inherit) Manifest v1: schemas, allowed-tools list, tool-inherited confirmation, and output validation. Invalid manifests are rejected before model invocation. |
| MCP servers | not installed | V1 will permit only explicitly enabled local stdio servers mapped into this registry. |
