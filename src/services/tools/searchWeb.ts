import { ToolDefinition, ToolResult } from "../api/types";

export const searchWebDefinition: ToolDefinition = {
  type: "function",
  function: {
    name: "search_web",
    description:
      "搜索互联网获取实时信息。当你需要查找最新新闻、天气、事实、价格、事件等信息时使用。不要用于你已经知道答案的问题。",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "搜索关键词",
        },
      },
      required: ["query"],
    },
  },
};

export async function searchWebExecute(
  toolCallId: string,
  args: { query: string }
): Promise<ToolResult> {
  const { query } = args;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
    const response = await fetch(url, {
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        tool_call_id: toolCallId,
        name: "search_web",
        content: `搜索请求失败，HTTP 状态码: ${response.status}`,
        error: true,
      };
    }

    const data = await response.json();
    const results: string[] = [];

    if (data.AbstractText) {
      results.push(`摘要: ${data.AbstractText}`);
    }
    if (data.Answer) {
      results.push(`答案: ${data.Answer}`);
    }
    if (data.Definition) {
      results.push(`定义: ${data.Definition}`);
    }

    const relatedTopics = (data.RelatedTopics || [])
      .filter((t: any) => t.Text)
      .slice(0, 5)
      .map((t: any, i: number) => `${i + 1}. ${t.Text}${t.FirstURL ? ` (${t.FirstURL})` : ""}`);

    if (relatedTopics.length > 0) {
      results.push(`相关话题:\n${relatedTopics.join("\n")}`);
    }

    if (results.length === 0) {
      return {
        tool_call_id: toolCallId,
        name: "search_web",
        content: `未找到关于"${query}"的相关结果。`,
      };
    }

    return {
      tool_call_id: toolCallId,
      name: "search_web",
      content: results.join("\n\n"),
    };
  } catch (err) {
    if (controller.signal.aborted) {
      return {
        tool_call_id: toolCallId,
        name: "search_web",
        content: "搜索超时（10秒），请稍后重试。",
        error: true,
      };
    }
    return {
      tool_call_id: toolCallId,
      name: "search_web",
      content: `搜索失败: ${err instanceof Error ? err.message : String(err)}`,
      error: true,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}