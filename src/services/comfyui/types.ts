export interface ComfyUIConfig {
  baseUrl: string;
  enabled: boolean;
}

export interface ComfyUIWorkflow {
  [nodeId: string]: {
    inputs: Record<string, unknown>;
    class_type: string;
    _meta?: { title: string };
  };
}

export interface ComfyUIPromptRequest {
  prompt: ComfyUIWorkflow;
  client_id?: string;
}

export interface ComfyUIPromptResponse {
  prompt_id: string;
  number: number;
  node_errors: Record<string, unknown>;
}

export interface ComfyUIHistoryOutput {
  images: Array<{
    filename: string;
    subfolder: string;
    type: string;
  }>;
}

export interface ComfyUIHistoryEntry {
  prompt: [number, string, ComfyUIWorkflow];
  outputs: Record<string, ComfyUIHistoryOutput>;
  status: {
    status_str: string;
    completed: boolean;
    messages: Array<[string, Record<string, unknown>]>;
  };
}

export interface ComfyUIHistoryResponse {
  [promptId: string]: ComfyUIHistoryEntry;
}

export type ImageScene = "moment" | "drawing" | "diary" | "selfie" | "friend";

export interface ImageGenRequest {
  scene: ImageScene;
  positivePrompt: string;
  negativePrompt?: string;
  width?: number;
  height?: number;
  seed?: number;
  steps?: number;
  cfg?: number;
  refImageName?: string;
}

export interface ImageGenResult {
  success: boolean;
  imagePath?: string;
  imageUrl?: string;
  error?: string;
  promptId?: string;
}