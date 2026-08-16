import type { ToolDefinition, ToolResult } from "@/services/api/types";

export type ToolRisk = "read" | "write" | "destructive" | "execute";
export type ToolExposure = "chat" | "system";
export type ToolSource = "chat" | "system-agent";
export type ToolConfirmation = "never" | "always";

export interface RawToolResult {
  ok: boolean;
  data?: unknown;
  error?: string;
}

export interface ToolRuntimeContext {
  source: ToolSource;
  conversationId?: string;
  /** Future task-runtime identifier; empty for legacy chat and system actions. */
  taskId?: string;
  /** Correlates every tool attempt belonging to one user request. */
  traceId?: string;
  /** Only task controls may set this for a verified, allowlisted write approval. */
  approvedConfirmationId?: string;
  /** Skill runs may resolve a non-absolute read request to the user-selected workspace root. */
  workspaceFallbackPath?: string;
}

export interface RuntimeTool {
  definition: ToolDefinition;
  displayName: string;
  risk: ToolRisk;
  /** A hard upper bound for the runtime to wait for this tool. */
  timeoutMs: number;
  confirmation?: ToolConfirmation;
  exposures: ToolExposure[];
  describe: (args: Record<string, unknown>) => string;
  execute: (args: Record<string, unknown>) => Promise<RawToolResult>;
  format: (result: RawToolResult) => string;
}

export interface ToolExecutionOutcome {
  result: ToolResult;
  status: "success" | "error" | "denied";
}
