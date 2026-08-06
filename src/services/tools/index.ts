// Compatibility layer. New code should import from "@/runtime/tool".
import type { ToolCall } from "@/services/api/types";
import {
  executeRuntimeToolCall,
  getRuntimeToolDefinitions,
  getRuntimeToolDisplayName,
} from "@/runtime/tool";

export function getToolDefinitions() {
  return getRuntimeToolDefinitions("chat");
}

export function getToolDisplayName(name: string) {
  return getRuntimeToolDisplayName(name);
}

export function executeToolCall(toolCall: ToolCall) {
  return executeRuntimeToolCall(toolCall, {
    source: "chat",
    traceId: `legacy-chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  });
}
