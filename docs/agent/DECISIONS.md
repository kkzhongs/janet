# Janet Agent Decisions

## ADR-001: One single-agent runtime before multi-agent orchestration

- **Status:** accepted
- **Decision:** Build one persistent task runtime and one controlled tool gateway before adding Planner/Executor/Critic agents.
- **Reason:** Current value is blocked by reliable execution, not agent count. More agents would duplicate unclear state and permissions.
- **Consequences:** Phase 1 owns task lifecycle; multi-agent work remains deferred until the acceptance conditions in the roadmap are met.

## ADR-002: Tool Runtime is the only model tool gateway

- **Status:** accepted
- **Decision:** Tools, Skills and MCP tools must enter the model only through the Tool Runtime registry.
- **Reason:** This centralizes schema validation, risk, timeout, confirmation and auditing.
- **Consequences:** UI-only skill metadata and direct bridge calls are not executable agent capabilities.

## ADR-003: Arbitrary command execution is not a model capability

- **Status:** accepted
- **Decision:** Remove the native generic `exec` bridge route and its tool contract entirely. Future command-like capabilities must be introduced as dedicated, allowlisted adapters.
- **Reason:** One confirmation dialog is insufficient control for a general shell.
- **Consequences:** The bridge exposes no arbitrary-command endpoint. New command-like capability requires a dedicated Tool Contract with bounded arguments and a separate review.

## ADR-004: Every tool attempt has a trace; tasks add task identity later

- **Status:** accepted
- **Decision:** Tool Runtime generates/receives a `traceId` today and records nullable `taskId`; Phase 1 makes `taskId` mandatory for tasks.
- **Reason:** It creates useful audit correlation without blocking legacy conversation flows before the task database exists.
- **Consequences:** Logs are searchable by trace immediately; task-level reporting starts after the Phase 1 migration.

## ADR-005: MCP starts as explicit local stdio integration

- **Status:** accepted
- **Decision:** MCP V1 supports only user-enabled local stdio servers, with discovered tools mapped into the Tool Registry.
- **Reason:** It keeps credentials, remote authorization and dynamic tool discovery out of the first trusted execution loop.
- **Consequences:** Remote MCP, OAuth and automatic server installation require a later design and acceptance test.
