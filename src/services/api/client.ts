import {
  ChatCompletionRequest,
  APIConfig,
  ToolCall,
  ToolResult,
} from "./types";

export class AIAPIClient {
  private config: APIConfig;

  constructor(config: APIConfig) {
    this.config = config;
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    switch (this.config.provider) {
      case "openai":
      case "deepseek":
      case "glm":
      case "aliyun":
      case "zhipu":
      case "grok":
      case "custom":
        if (this.config.apiKey) {
          headers["Authorization"] = `Bearer ${this.config.apiKey}`;
        }
        break;
      case "anthropic":
        headers["x-api-key"] = this.config.apiKey;
        headers["anthropic-version"] = "2023-06-01";
        break;
      case "gemini":
        // Gemini uses query param for key
        break;
      case "ollama":
        // Ollama 本地模型不需要认证
        break;
    }

    return headers;
  }

  private getBaseUrl(): string {
    return this.config.baseUrl || "";
  }

  private async fetchWithTimeout(
    input: string,
    init: RequestInit,
    timeoutMs: number = 60000
  ): Promise<Response> {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(input, {
        ...init,
        signal: controller.signal,
      });
      return response;
    } catch (error) {
      console.error("[APIClient] fetch error details:", error, "input:", input);
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new Error("请求超时，请稍后重试");
      }
      
      // 提取更具体的网络错误原因
      let errMsg = "网络连接失败 (Failed to fetch)";
      if (error instanceof TypeError && error.message.includes("Failed to fetch")) {
        errMsg = "跨域拦截 (CORS) 或 网络不可达。请检查 API 地址是否拼写正确，或者代理软件是否拦截了请求。";
      }
      
      throw new Error(`${errMsg}. 详细信息: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  private buildEndpoint(model: string): string {
    const baseUrl = this.getBaseUrl().replace(/\/+$/, "");
    switch (this.config.provider) {
      case "openai":
      case "deepseek":
      case "ollama":
      case "glm":
      case "grok":
        return `${baseUrl}/chat/completions`;
      case "anthropic":
        return `${baseUrl}/messages`;
      case "gemini":
        return `${baseUrl}/models/${model}:streamGenerateContent?key=${this.config.apiKey}`;
      default:
        return `${baseUrl}/chat/completions`;
    }
  }

  private convertToProviderFormat(
    request: ChatCompletionRequest
  ): Record<string, unknown> {
    switch (this.config.provider) {
      case "anthropic": {
        const systemMsg = request.messages.find((m) => m.role === "system");
        const otherMsgs = request.messages.filter((m) => m.role !== "system");
        return {
          model: request.model,
          max_tokens: request.max_tokens || 4096,
          temperature: request.temperature ?? 0.7,
          stream: request.stream ?? true,
          system: systemMsg?.content,
          messages: otherMsgs.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        };
      }
      case "gemini": {
        const contents = request.messages
          .filter((m) => m.role !== "system")
          .map((m) => ({
            role: m.role === "user" ? "user" : "model",
            parts: [{ text: m.content }],
          }));
        return {
          contents,
          generationConfig: {
            temperature: request.temperature ?? 0.7,
            maxOutputTokens: request.max_tokens || 4096,
          },
        };
      }
      default: {
        const isDeepseek = this.config.provider === "deepseek" ||
          (this.config.baseUrl || "").toLowerCase().includes("deepseek");

        const messages = request.messages.map((m) => {
          if (m.imageUrl) {
            if (isDeepseek) {
              return {
                role: m.role,
                content: typeof m.content === "string" ? m.content : "[图片]",
              };
            }
            return {
              role: m.role,
              content: [
                { type: "text", text: typeof m.content === "string" ? m.content : "" },
                {
                  type: "image_url",
                  image_url: { url: m.imageUrl },
                },
              ],
            };
          }
          if (isDeepseek && Array.isArray(m.content)) {
            const textParts = m.content
              .filter((c: any) => c.type === "text")
              .map((c: any) => c.text)
              .join("\n");
            return {
              role: m.role,
              content: textParts || "[图片]",
            };
          }

          const base: any = {
            role: m.role,
            content: m.content,
          };

          if (m.role === "tool" && m.tool_call_id) {
            base.tool_call_id = m.tool_call_id;
          }

          if (m.role === "assistant" && m.tool_calls && m.tool_calls.length > 0) {
            base.tool_calls = m.tool_calls;
          }

          return base;
        });

        const payload: any = {
          ...request,
          messages,
          max_tokens: request.max_tokens || 1024,
          temperature: request.temperature ?? 0.8,
          top_p: 0.9,
          stream: request.stream ?? true,
        };

        if (request.tools && request.tools.length > 0) {
          payload.tools = request.tools;
        }

        // Grok-4 不支持某些参数（如 stop, repetition_penalty），做兼容处理
        if (this.config.provider === "grok" && request.model.startsWith("grok-4")) {
           // 不加 stop 和 repetition_penalty
        } else {
           // 为其他模型（特别是 Ollama 上的 Qwen）增加常见的停止词和惩罚
           payload.stop = ["<|im_end|>", "<|endoftext|>", "user:", "User:", "assistant:", "Assistant:"];
           payload.repetition_penalty = 1.2;
        }

        return payload;
      }
    }
  }

  async *streamChat(
    request: ChatCompletionRequest
  ): AsyncGenerator<string, void, unknown> {
    // 如果设置了非流式 (比如某些视觉API对流式支持不好)
    if (request.stream === false) {
      try {
        const fullResponse = await this.chatComplete(request);
        yield fullResponse;
        return;
      } catch (error) {
        throw error;
      }
    }

    const endpoint = this.buildEndpoint(request.model);
    const body = this.convertToProviderFormat(request);

    try {
      const response = await this.fetchWithTimeout(endpoint, {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`API 错误 (${response.status}): ${error}`);
      }

      if (!response.body) {
        throw new Error("响应体为空");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let isThinking = false;
      let textBuffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          let content = this.parseStreamLine(line);
          if (content) {
            textBuffer += content;

            while (textBuffer.length > 0) {
              if (isThinking) {
                const closeIdx = textBuffer.indexOf("</think>");
                if (closeIdx !== -1) {
                  isThinking = false;
                  textBuffer = textBuffer.slice(closeIdx + 8);
                  // fall through to process the rest of textBuffer
                } else {
                  if (textBuffer.length > 7) {
                    textBuffer = textBuffer.slice(-7);
                  }
                  break; // Wait for more content
                }
              }

              if (!isThinking) {
                const openIdx = textBuffer.indexOf("<think>");
                if (openIdx !== -1) {
                  const before = textBuffer.slice(0, openIdx);
                  if (before) yield before;
                  
                  isThinking = true;
                  textBuffer = textBuffer.slice(openIdx + 7);
                  continue; // loop again to handle potential </think> in remaining textBuffer
                }

                // No <think> found. Safely yield, but hold back partial "<think>" matches at the end
                let safeToYield = textBuffer;
                let keepInBuf = "";

                for (let i = 0; i < 7; i++) {
                  const partial = "<think>".slice(0, 7 - i);
                  if (textBuffer.endsWith(partial)) {
                    safeToYield = textBuffer.slice(0, textBuffer.length - partial.length);
                    keepInBuf = partial;
                    break;
                  }
                }

                if (safeToYield) {
                  yield safeToYield;
                }
                textBuffer = keepInBuf;
                break; // Processed all safe content, wait for more
              }
            }
          }
        }
      }

      // Yield any remaining text if not thinking
      if (!isThinking && textBuffer) {
        yield textBuffer;
      }
    } catch (error) {
      console.error("API 请求失败:", error);
      throw error;
    }
  }

  private parseStreamLine(line: string): string | null {
    const trimmed = line.trim();
    if (!trimmed || trimmed === "data: [DONE]") return null;

    if (trimmed.startsWith("data: ")) {
      try {
        const data = JSON.parse(trimmed.slice(6));

        switch (this.config.provider) {
          case "anthropic":
            if (data.type === "content_block_delta") {
              return data.delta?.text || "";
            }
            return null;
          case "gemini":
            return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
          default:
            return data.choices?.[0]?.delta?.content || "";
        }
      } catch {
        return null;
      }
    }

    return null;
  }

  async chatComplete(request: ChatCompletionRequest): Promise<string> {
    const result = await this.chatCompleteRaw(request);
    return result.text;
  }

  async chatCompleteRaw(
    request: ChatCompletionRequest
  ): Promise<{ text: string; tool_calls?: ToolCall[] }> {
    const endpoint = this.buildEndpoint(request.model);
    const body = this.convertToProviderFormat(request);
    body.stream = false;

    try {
      const response = await this.fetchWithTimeout(endpoint, {
        method: "POST",
        headers: this.getHeaders(),
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`API 错误 (${response.status}): ${error}`);
      }

      const data = await response.json();

      switch (this.config.provider) {
        case "anthropic": {
          const text = data.content?.[0]?.text || "";
          return { text };
        }
        case "gemini": {
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
          return { text };
        }
        default: {
          const message = data.choices?.[0]?.message;
          return {
            text: message?.content || "",
            tool_calls: message?.tool_calls,
          };
        }
      }
    } catch (error) {
      console.error("chatComplete API 请求失败:", error);
      throw error;
    }
  }

  async chatCompleteWithTools(
    request: ChatCompletionRequest,
    toolExecutor: (toolCall: ToolCall) => Promise<ToolResult>,
    onToolCallStart?: (toolCall: ToolCall) => void,
    onToolCallEnd?: (result: ToolResult) => void,
    maxRounds: number = 5
  ): Promise<string> {
    const messages = [...request.messages];
    let currentRequest = { ...request, stream: false as const };

    for (let round = 0; round < maxRounds; round++) {
      currentRequest.messages = messages;
      // A Skill may require a tool on its first turn. Once tool results are in
      // the conversation, allow the model to finish in natural language instead
      // of forcing an endless sequence of calls or provider-specific markup.
      if (round > 0 && currentRequest.tool_choice === "required") {
        currentRequest.tool_choice = "auto";
      }
      const result = await this.chatCompleteRaw(currentRequest);

      if (!result.tool_calls || result.tool_calls.length === 0) {
        return result.text;
      }

      messages.push({
        role: "assistant",
        content: result.text || "",
        tool_calls: result.tool_calls,
      });

      for (const toolCall of result.tool_calls) {
        onToolCallStart?.(toolCall);

        let toolResult: ToolResult;
        try {
          toolResult = await toolExecutor(toolCall);
        } catch (err) {
          toolResult = {
            tool_call_id: toolCall.id,
            name: toolCall.function.name,
            content: `工具执行失败: ${err instanceof Error ? err.message : String(err)}`,
            error: true,
          };
        }

        onToolCallEnd?.(toolResult);

        messages.push({
          role: "tool",
          content: toolResult.content,
          tool_call_id: toolCall.id,
          name: toolCall.function.name,
        });
      }
    }

    currentRequest.messages = messages;
    currentRequest.tools = undefined;
    const finalResult = await this.chatCompleteRaw(currentRequest);
    return finalResult.text;
  }

  async testConnection(model: string): Promise<string> {
    return await this.chatComplete({
      model,
      messages: [{ role: "user", content: "回复“连接成功”四个字。" }],
      temperature: 0.2,
      max_tokens: 32,
      stream: false,
    });
  }
}
