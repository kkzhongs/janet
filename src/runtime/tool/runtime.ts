import type { ToolCall, ToolResult } from "@/services/api/types";
import { addToolExecutionLog } from "@/services/db";
import { isWorkspaceBoundTool, restoreAuthorizedWorkspace, validateWorkspaceToolArgs } from "@/runtime/workspace";
import { getRuntimeTool } from "./registry";
import type {
  RuntimeTool,
  ToolExecutionOutcome,
  ToolRuntimeContext,
} from "./types";

function validateArgs(tool: RuntimeTool, args: unknown): string | null {
  if (!args || typeof args !== "object" || Array.isArray(args)) {
    return "工具参数必须是对象";
  }

  const schema = tool.definition.function.parameters as {
    properties?: Record<string, { type?: string }>;
    required?: string[];
  };
  const record = args as Record<string, unknown>;

  for (const key of schema.required || []) {
    if (!(key in record) || record[key] === undefined || record[key] === null || record[key] === "") {
      return `缺少必填参数: ${key}`;
    }
  }

  for (const [key, value] of Object.entries(record)) {
    const expected = schema.properties?.[key]?.type;
    if (!expected) {
      return `参数 ${key} 未在工具 Schema 中声明`;
    }
    if (value === undefined || value === null) continue;
    if (expected === "integer" && (!Number.isInteger(value) || typeof value !== "number")) {
      return `参数 ${key} 必须是整数`;
    }
    if (expected !== "integer" && typeof value !== expected) {
      return `参数 ${key} 必须是 ${expected}`;
    }
  }

  return null;
}

/**
 * Models sometimes submit "current workspace" rather than the literal path.
 * For an explicit Skill run we resolve that only for read-only directory tools;
 * writes and arbitrary absolute paths remain subject to the normal policy.
 */
function applySkillWorkspaceFallback(
  name: string,
  args: Record<string, unknown>,
  context: ToolRuntimeContext,
): Record<string, unknown> {
  if (!context.workspaceFallbackPath || !["list_dir", "file_search"].includes(name)) return args;
  const key = name === "list_dir" ? "path" : "dir";
  const requested = args[key];
  const root = context.workspaceFallbackPath.replace(/^\\\\\?\\/, "").replace(/[\\/]+$/, "").toLowerCase();
  const normalizedRequested = typeof requested === "string"
    ? requested.trim().replace(/^\\\\\?\\/, "").replace(/\//g, "\\").replace(/[\\/]+$/, "").toLowerCase()
    : "";
  // The Skill is declared to inspect the authorized workspace. Any placeholder,
  // missing value, or out-of-scope path therefore resolves to that safe root.
  if (normalizedRequested !== root && !normalizedRequested.startsWith(`${root}\\`)) {
    return { ...args, [key]: context.workspaceFallbackPath };
  }
  return args;
}

async function requestConfirmation(tool: RuntimeTool, args: Record<string, unknown>): Promise<boolean> {
  // Reversible local memory curation follows Hermes' autonomous memory-tool
  // model. It is explicitly marked `never`; destructive and external actions
  // remain confirmation-gated by their existing policies.
  if (tool.confirmation === "never") return true;
  if (tool.confirmation !== "always" && tool.risk === "read") return true;

  const { ask } = await import("@tauri-apps/plugin-dialog");
  return ask(
    `Janet 准备执行以下操作：\n\n${tool.describe(args)}\n\n请确认这是你希望执行的操作。`,
    {
      title: `确认${tool.displayName}`,
      kind: tool.risk === "destructive" || tool.risk === "execute" ? "warning" : "info",
      okLabel: "确认执行",
      cancelLabel: "取消",
    }
  );
}

function sanitizeArgs(args: Record<string, unknown>): Record<string, unknown> {
  const sensitivePattern = /(api.?key|token|password|secret|authorization)/i;
  const contentPattern = /^(content|text)$/i;

  return Object.fromEntries(
    Object.entries(args).map(([key, value]) => {
      if (sensitivePattern.test(key)) return [key, "[REDACTED]"];
      if (contentPattern.test(key) && typeof value === "string") {
        return [key, `[REDACTED ${value.length} chars]`];
      }
      return [key, value];
    })
  );
}

function sanitizeResultPreview(toolName: string, content: string): string {
  if (toolName === "read_file" || toolName === "clipboard_read") {
    return "[REDACTED read result]";
  }
  return content.slice(0, 2000);
}

class ToolTimeoutError extends Error {
  constructor(toolName: string, timeoutMs: number) {
    super(`Tool ${toolName} timed out after ${timeoutMs}ms`);
    this.name = "ToolTimeoutError";
  }
}

async function executeWithTimeout(
  tool: RuntimeTool,
  args: Record<string, unknown>
): Promise<ReturnType<RuntimeTool["execute"]> extends Promise<infer Result> ? Result : never> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      tool.execute(args),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new ToolTimeoutError(tool.definition.function.name, tool.timeoutMs)),
          tool.timeoutMs
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function logExecution(
  id: string,
  tool: RuntimeTool,
  args: Record<string, unknown>,
  context: ToolRuntimeContext,
  outcome: ToolExecutionOutcome,
  startedAt: number
): Promise<void> {
  await addToolExecutionLog({
    id: `${id}-${startedAt}`,
    tool_name: tool.definition.function.name,
    source: context.source,
    risk: tool.risk,
    status: outcome.status,
    args_json: JSON.stringify(sanitizeArgs(args)),
    result_preview: sanitizeResultPreview(tool.definition.function.name, outcome.result.content),
    error: outcome.result.error ? outcome.result.content.slice(0, 1000) : null,
    conversation_id: context.conversationId || null,
    task_id: context.taskId || null,
    trace_id: context.traceId || id,
    started_at: startedAt,
    finished_at: Date.now(),
  }).catch((error) => console.error("[ToolRuntime] 写入执行日志失败:", error));
}

export async function executeRuntimeTool(
  name: string,
  args: Record<string, unknown>,
  context: ToolRuntimeContext,
  toolCallId: string = `tool-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
): Promise<ToolResult> {
  const startedAt = Date.now();
  args = applySkillWorkspaceFallback(name, args, context);
  const tool = getRuntimeTool(name);

  if (!tool) {
    return {
      tool_call_id: toolCallId,
      name,
      content: `未知工具: ${name}`,
      error: true,
    };
  }

  const requiredExposure = context.source === "chat" ? "chat" : "system";
  if (!tool.exposures.includes(requiredExposure)) {
    const outcome: ToolExecutionOutcome = {
      status: "error",
      result: {
        tool_call_id: toolCallId,
        name,
        content: `当前调用来源无权使用工具: ${name}`,
        error: true,
      },
    };
    await logExecution(toolCallId, tool, args, context, outcome, startedAt);
    return outcome.result;
  }

  const validationError = validateArgs(tool, args);
  if (validationError) {
    const outcome: ToolExecutionOutcome = {
      status: "error",
      result: {
        tool_call_id: toolCallId,
        name,
        content: `工具参数校验失败: ${validationError}`,
        error: true,
      },
    };
    await logExecution(toolCallId, tool, args, context, outcome, startedAt);
    return outcome.result;
  }

  if (isWorkspaceBoundTool(name)) {
    try {
      await restoreAuthorizedWorkspace();
    } catch (error) {
      const outcome: ToolExecutionOutcome = {
        status: "denied",
        result: {
          tool_call_id: toolCallId,
          name,
          content: `Workspace authorization is unavailable: ${error instanceof Error ? error.message : String(error)}`,
          error: true,
        },
      };
      await logExecution(toolCallId, tool, args, context, outcome, startedAt);
      return outcome.result;
    }
  }

  const workspaceError = validateWorkspaceToolArgs(name, args);
  if (workspaceError) {
    const outcome: ToolExecutionOutcome = {
      status: "denied",
      result: { tool_call_id: toolCallId, name, content: `Workspace policy denied tool call: ${workspaceError}`, error: true },
    };
    await logExecution(toolCallId, tool, args, context, outcome, startedAt);
    return outcome.result;
  }

  let confirmed = false;
  try {
    confirmed = ["write_draft", "create_schedule", "create_daily_report"].includes(tool.definition.function.name) && Boolean(context.approvedConfirmationId)
      ? true
      : await requestConfirmation(tool, args);
  } catch (error) {
    const outcome: ToolExecutionOutcome = {
      status: "error",
      result: {
        tool_call_id: toolCallId,
        name,
        content: `无法请求操作确认: ${error instanceof Error ? error.message : String(error)}`,
        error: true,
      },
    };
    await logExecution(toolCallId, tool, args, context, outcome, startedAt);
    return outcome.result;
  }

  if (!confirmed) {
    const outcome: ToolExecutionOutcome = {
      status: "denied",
      result: {
        tool_call_id: toolCallId,
        name,
        content: "用户取消了这次工具操作。",
        error: true,
      },
    };
    await logExecution(toolCallId, tool, args, context, outcome, startedAt);
    return outcome.result;
  }

  let rawResult;
  try {
    rawResult = await executeWithTimeout(tool, args);
  } catch (error) {
    rawResult = {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  const outcome: ToolExecutionOutcome = {
    status: rawResult.ok ? "success" : "error",
    result: {
      tool_call_id: toolCallId,
      name,
      content: tool.format(rawResult),
      error: !rawResult.ok,
    },
  };
  await logExecution(toolCallId, tool, args, context, outcome, startedAt);
  return outcome.result;
}

export async function executeRuntimeToolCall(
  toolCall: ToolCall,
  context: ToolRuntimeContext
): Promise<ToolResult> {
  let args: Record<string, unknown>;
  try {
    const parsed = JSON.parse(toolCall.function.arguments || "{}");
    args = parsed as Record<string, unknown>;
  } catch {
    return {
      tool_call_id: toolCall.id,
      name: toolCall.function.name,
      content: `工具参数解析失败: ${toolCall.function.arguments}`,
      error: true,
    };
  }

  return executeRuntimeTool(toolCall.function.name, args, context, toolCall.id);
}
