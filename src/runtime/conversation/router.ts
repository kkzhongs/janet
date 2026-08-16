import { createAgentTask, type AgentTask } from "@/runtime/task";

export type ConversationRoute =
  | { kind: "chat"; reason: "default" | "simple_query" | "explicit_mcp" }
  | { kind: "task"; reason: "explicit_prefix" | "workspace_action" | "artifact_request" };

export interface ConversationTaskRequest {
  content: string;
  conversationId: string;
  traceId?: string;
}

// Unicode escapes avoid source-encoding differences causing Chinese intent rules to silently stop matching.
const SIMPLE_QUERY_PATTERN = /(?:\u5929\u6c14|\u6c14\u6e29|\u65b0\u95fb|\u6c47\u7387|\u65f6\u95f4|\u51e0\u70b9\u4e86?)/i;
const EXPLICIT_TASK_PREFIX = /^(?:\/task\b|\u4efb\u52a1[\uff1a:])/i;
const WINDOWS_ABSOLUTE_PATH_PATTERN = /[a-z]:[\\/]/i;
const ACTION_PATTERN = /(?:\u6574\u7406|\u5f52\u6863|\u68c0\u7d22|\u641c\u7d22|\u67e5\u627e|\u8bfb\u53d6|\u626b\u63cf|\u5206\u6790|\u603b\u7ed3|\u6c47\u603b|\u751f\u6210|\u521b\u5efa|\u5199\u5165|\u79fb\u52a8|\u590d\u5236|\u91cd\u547d\u540d|\u68c0\u67e5|\u6267\u884c|\u8fd0\u884c)/;
const WORKSPACE_TARGET_PATTERN = /(?:\u6587\u4ef6|\u76ee\u5f55|\u6587\u4ef6\u5939|\u5de5\u4f5c\u533a|\u9879\u76ee|\u62a5\u544a|\u6587\u6863|\u7f51\u9875|\u8d44\u6599|\u4ee3\u7801|\u6570\u636e|\u8def\u5f84|\u8868\u683c|\u6e05\u5355)/;
const ARTIFACT_PATTERN = /(?:\u751f\u6210|\u521b\u5efa|\u5199\u5165).{0,24}(?:\u62a5\u544a|\u6587\u6863|\u8349\u7a3f|\u6e05\u5355|\u8868\u683c|\u6458\u8981|\u603b\u7ed3|\u6587\u4ef6)/;
const EXPLICIT_MCP_PATTERN = /(?:\bmcp(?:__|\b)|\u6a21\u578b\u4e0a\u4e0b\u6587\u534f\u8bae)/i;

/**
 * An explicit MCP request is a direct tool request, not a request for Janet to
 * recommend a Skill with similar keywords. Keeping this separate also avoids
 * turning an MCP invocation into a generic file task merely because it says
 * "execute" or "search".
 */
export function isExplicitMcpRequest(content: string): boolean {
  return EXPLICIT_MCP_PATTERN.test(content.trim());
}

export function routeConversation(content: string): ConversationRoute {
  const normalized = content.trim();
  if (!normalized || SIMPLE_QUERY_PATTERN.test(normalized)) {
    return { kind: "chat", reason: "simple_query" };
  }

  if (isExplicitMcpRequest(normalized)) {
    return { kind: "chat", reason: "explicit_mcp" };
  }

  if (EXPLICIT_TASK_PREFIX.test(normalized)) {
    return { kind: "task", reason: "explicit_prefix" };
  }

  if (ARTIFACT_PATTERN.test(normalized)) {
    return { kind: "task", reason: "artifact_request" };
  }

  if (
    ACTION_PATTERN.test(normalized) &&
    (WORKSPACE_TARGET_PATTERN.test(normalized) || WINDOWS_ABSOLUTE_PATH_PATTERN.test(normalized))
  ) {
    return { kind: "task", reason: "workspace_action" };
  }

  return { kind: "chat", reason: "default" };
}

export async function createConversationTask(
  request: ConversationTaskRequest
): Promise<{ route: ConversationRoute; task?: AgentTask }> {
  const route = routeConversation(request.content);
  if (route.kind !== "task") return { route };

  const task = await createAgentTask({
    conversationId: request.conversationId,
    request: request.content.trim(),
    status: "draft",
    traceId: request.traceId,
  });
  return { route, task };
}
