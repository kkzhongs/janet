/**
 * Natural-language router for local system tools.
 * Tool validation, confirmation, execution, and logging live in Tool Runtime.
 */

import { useSettingsStore } from "@/stores/settingsStore";
import { AIAPIClient } from "@/services/api/client";
import type { ChatCompletionRequest, ChatMessage } from "@/services/api/types";
import {
  executeRuntimeTool,
  getRuntimeTool,
  getRuntimeTools,
} from "@/runtime/tool";

interface ParsedAction {
  action: string;
  params: Record<string, unknown>;
}

function buildSystemToolsPrompt(): string {
  const catalog = getRuntimeTools("system")
    .map((tool) => {
      const schema = JSON.stringify(tool.definition.function.parameters);
      return `- ${tool.definition.function.name}: ${tool.definition.function.description}\n  参数 Schema: ${schema}`;
    })
    .join("\n");

  return `你是 Janet 的系统操作意图分类器。你的唯一任务是判断用户消息是否在请求本地系统操作。

可用系统工具：
${catalog}

如果用户明确请求以上系统操作，只返回：
{"action":"工具名","params":{参数对象}}

如果不是系统操作，只返回：
{"action":"none"}

规则：
- 只能选择清单中的工具
- 不要猜测缺失的路径、命令、PID 或重要参数
- 不要添加解释、Markdown 或其他文字`;
}

async function parseIntentWithLLM(userMessage: string): Promise<ParsedAction | null> {
  const settings = useSettingsStore.getState();
  const config = settings.getActiveConfig();
  if (!config) return null;

  const client = new AIAPIClient(config);
  const messages: ChatMessage[] = [
    { role: "system", content: buildSystemToolsPrompt() },
    { role: "user", content: userMessage },
  ];
  const request: ChatCompletionRequest = {
    model: settings.activeModel,
    messages,
    temperature: 0,
    max_tokens: 256,
    stream: false,
  };

  try {
    const response = await client.chatComplete(request);
    const jsonMatch = response.trim().match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    const parsed = JSON.parse(jsonMatch[0]) as Partial<ParsedAction>;
    if (!parsed.action || parsed.action === "none" || !getRuntimeTool(parsed.action)) {
      return null;
    }
    if (parsed.params !== undefined && (typeof parsed.params !== "object" || Array.isArray(parsed.params))) {
      return null;
    }
    return {
      action: parsed.action,
      params: parsed.params || {},
    };
  } catch (error) {
    console.error("[SystemAgent] 意图解析失败:", error);
    return null;
  }
}

export interface SystemAgentResult {
  isLocalAction: boolean;
  reply?: string;
}

export async function handleSystemAction(userMessage: string): Promise<SystemAgentResult> {
  const parsed = await parseIntentWithLLM(userMessage);
  if (!parsed) return { isLocalAction: false };

  const tool = getRuntimeTool(parsed.action);
  if (!tool?.exposures.includes("system")) {
    return { isLocalAction: false };
  }

  const result = await executeRuntimeTool(parsed.action, parsed.params, {
    source: "system-agent",
    traceId: `system-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  });
  return { isLocalAction: true, reply: result.content };
}
