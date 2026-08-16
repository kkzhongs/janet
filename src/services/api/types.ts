export interface AIModel {
  id: string;
  name: string;
  provider: string;
  description: string;
  maxTokens: number;
  supportsStreaming: boolean;
  supportsFunctionCalling: boolean;
}

export interface APIConfig {
  provider: string;
  apiKey: string;
  baseUrl?: string;
  models: AIModel[];
}

export interface Message {
  id: string;
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  imageUrl?: string;
  provider?: string;
  model?: string;
  timestamp: number;
  name?: string;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  /** A reviewed design can be handed to the Skill-draft screen; it is never an installed package. */
  skillDraftRequirement?: string;
  /** A normal chat turn may recommend an installed Skill, but never runs it automatically. */
  skillSuggestion?: {
    skillId: string;
    skillName: string;
    request: string;
  };
}

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | any[];
  name?: string;
  imageUrl?: string;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}

export interface ToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

export interface ChatCompletionRequest {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
  stream?: boolean;
  tools?: ToolDefinition[];
  /** Explicit Skill runs may require at least one declared tool call. */
  tool_choice?: "auto" | "required";
}

export interface ToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface ToolResult {
  tool_call_id: string;
  name: string;
  content: string;
  error?: boolean;
}

export interface ChatCompletionResponse {
  id: string;
  choices: {
    index: number;
    message: {
      role: string;
      content: string | null;
      tool_calls?: ToolCall[];
    };
    finish_reason: string | null;
  }[];
}

export interface StreamChunk {
  id: string;
  choices: {
    delta: {
      content?: string;
      role?: string;
      tool_calls?: ToolCall[];
    };
    finish_reason: string | null;
    index: number;
  }[];
}
