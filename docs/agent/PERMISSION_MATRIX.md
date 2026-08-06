# Janet Agent Permission Matrix (V1)

**Policy owner:** Project owner  
**Enforcement point:** Tool Runtime Policy Gate (Phase 1); until then, the current runtime confirmation dialog remains the guard.

| Action class | Examples | Current exposure | Runtime rule | Required evidence |
|---|---|---|---|---|
| Public read | weather, web search | chat | automatic only after schema validation | audit log + source/result |
| Workspace read | list/search/read file | chat, system | only inside authorized workspace; no confirmation by default | workspace scope + audit log |
| Sensitive local read | clipboard, browser titles, process/window list | system | clipboard always confirms; other items stay system-only | confirmation when required + audit log |
| Reversible write | directory create, move/copy, draft write | system; `write_file` also chat | show target and impact; explicit confirmation per call | confirmation record + before/after artifact references |
| Destructive write | file/directory delete, process kill | system only | never planned by V1 task runtime | explicit user request, confirmation, audit; no autonomous execution |
| External action | browser open; future email/API submission | system only | browser open confirms; external submissions are draft-only in V1 | confirmation + external response reference |
| Command execution | arbitrary shell | none | prohibited from all model catalogs | registration review; no executable model path |
| MCP read | future local stdio MCP query | none | explicit server enablement, allowed-tools list and schema mapping required | server/tool/version + audit log |
| MCP write | future external/local write | none | disabled until approval, rollback and audit controls exist | written design + owner approval + tests |

## Authorization rules

1. Interface visibility is never authorization. The runtime checks tool exposure and risk before execution.
2. Model text, web pages, files, tool output and MCP output are untrusted; none may escalate scope or suppress confirmation.
3. A confirmation is bound to one tool call, exact redacted preview, task ID (when available) and trace ID. It expires when the planned arguments change.
4. Workspace paths are an interim bridge restriction. Phase 2 replaces the app-start directory with user-selected authorized workspace scopes.
5. `taskId` becomes mandatory for every task-runtime tool attempt in Phase 1. Legacy chat/system actions may use a null task ID but always require a trace ID.

## Exceptions

No exception is permitted for arbitrary model-driven shell execution. Any exception to another rule must state the rule, business reason, risk, mitigation, approver, owner and review date in `DECISIONS.md`.

