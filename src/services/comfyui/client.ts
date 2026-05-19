import {
  ComfyUIConfig,
  ComfyUIWorkflow,
  ComfyUIPromptResponse,
  ComfyUIHistoryResponse,
  ImageGenResult,
} from "./types";

const POLL_INTERVAL_MS = 2000;
const MAX_WAIT_MS = 300000;

// 全局队列锁：同时只能有一个生图任务在跑
let isGenerating = false;
let pendingQueue: Array<{
  workflow: ComfyUIWorkflow;
  outputNodeId: string;
  resolve: (result: ImageGenResult) => void;
  reject: (error: Error) => void;
}> = [];

let _fetch: typeof fetch | null = null;

async function resolveFetch(): Promise<typeof fetch> {
  if (_fetch) return _fetch;

  try {
    const mod = await import("@tauri-apps/plugin-http");
    _fetch = mod.fetch;
    console.log("[ComfyUI] 使用 Tauri HTTP 插件");
    return _fetch;
  } catch {
    console.log("[ComfyUI] 回退到 window.fetch");
    _fetch = window.fetch.bind(window);
    return _fetch;
  }
}

export class ComfyUIClient {
  private config: ComfyUIConfig;

  constructor(config: ComfyUIConfig) {
    this.config = config;
  }

  private getUrl(path: string): string {
    return `${this.config.baseUrl.replace(/\/+$/, "")}${path}`;
  }

  async checkConnection(): Promise<boolean> {
    try {
      const f = await resolveFetch();
      const url = this.getUrl("/system_stats");
      console.log("[ComfyUI] 测试连接:", url);
      const response = await f(url, { method: "GET" });
      console.log("[ComfyUI] 响应状态:", response.status);
      return response.ok;
    } catch (e) {
      console.error("[ComfyUI] 连接失败:", e);
      return false;
    }
  }

  async generateImage(
    workflow: ComfyUIWorkflow,
    outputNodeId: string
  ): Promise<ImageGenResult> {
    // 队列锁：如果正在生成，加入队列等待
    if (isGenerating) {
      console.log("[ComfyUI] 已有任务在运行，加入队列等待");
      return new Promise((resolve, reject) => {
        pendingQueue.push({ workflow, outputNodeId, resolve, reject });
      });
    }

    isGenerating = true;

    try {
      const result = await this._doGenerate(workflow, outputNodeId);
      return result;
    } finally {
      // 处理队列中的下一个任务
      isGenerating = false;
      const next = pendingQueue.shift();
      if (next) {
        console.log("[ComfyUI] 处理队列中的下一个任务");
        this.generateImage(next.workflow, next.outputNodeId)
          .then(next.resolve)
          .catch(next.reject);
      }
    }
  }

  private async _doGenerate(
    workflow: ComfyUIWorkflow,
    outputNodeId: string
  ): Promise<ImageGenResult> {
    try {
      const promptId = await this.queuePrompt(workflow);
      if (!promptId) {
        return { success: false, error: "提交工作流失败" };
      }

      const images = await this.waitForResult(promptId, outputNodeId);
      if (!images || images.length === 0) {
        return { success: false, error: "生成超时或未产出图片", promptId };
      }

      const imageUrl = await this.getImageUrl(images[0]);
      if (!imageUrl) {
        return { success: false, error: "图片URL获取失败", promptId };
      }

      // 不再转换为 Base64 避免 LocalStorage 溢出，直接使用 ComfyUI 的 view URL
      return {
        success: true,
        imagePath: imageUrl,
        imageUrl: imageUrl,
        promptId,
      };
    } catch (e) {
      return {
        success: false,
        error: e instanceof Error ? e.message : "未知错误",
      };
    }
  }

  private async queuePrompt(
    workflow: ComfyUIWorkflow
  ): Promise<string | null> {
    const f = await resolveFetch();
    const url = this.getUrl("/prompt");
    const body = JSON.stringify({ prompt: workflow });

    const response = await f(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });

    if (!response.ok) {
      const text = await response.text();
      console.error("[ComfyUI] prompt 错误:", text);
      return null;
    }

    const data: ComfyUIPromptResponse = await response.json();
    return data.prompt_id;
  }

  private async waitForResult(
    promptId: string,
    outputNodeId: string,
  ): Promise<Array<{ filename: string; subfolder: string; type: string }> | null> {
    const startTime = Date.now();

    while (Date.now() - startTime < MAX_WAIT_MS) {
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));

      try {
        const f = await resolveFetch();
        const url = this.getUrl(`/history/${promptId}`);
        const response = await f(url, { method: "GET" });
        if (!response.ok) continue;

        const data: ComfyUIHistoryResponse = await response.json();
        const entry = data[promptId];
        if (!entry) continue;

        if (entry.status.completed) {
          const output = entry.outputs[outputNodeId];
          if (output?.images?.length) {
            return output.images;
          }

          for (const [, nodeOutput] of Object.entries(entry.outputs)) {
            if (nodeOutput?.images?.length) {
              return nodeOutput.images;
            }
          }
          return null;
        }
      } catch {
        continue;
      }
    }

    return null;
  }

  private async getImageUrl(
    image: { filename: string; subfolder: string; type: string }
  ): Promise<string | null> {
    try {
      const params = new URLSearchParams({
        filename: image.filename,
        subfolder: image.subfolder,
        type: image.type,
      });

      return this.getUrl(`/view?${params}`);
    } catch (e) {
      console.error("[ComfyUI] 获取图片URL失败:", e);
      return null;
    }
  }

  // 获取可用的模型列表
  async getAvailableModels(): Promise<string[]> {
    try {
      const f = await resolveFetch();
      const url = this.getUrl("/object_info/CheckpointLoaderSimple");
      const response = await f(url, { method: "GET" });
      
      if (!response.ok) {
        console.error("[ComfyUI] 获取模型列表失败:", response.status);
        return [];
      }

      const data = await response.json();
      const models = data?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] || [];
      console.log("[ComfyUI] 可用模型:", models);
      return models;
    } catch (e) {
      console.error("[ComfyUI] 获取模型列表出错:", e);
      return [];
    }
  }

  // (已废弃) 上传图片到 ComfyUI input 目录
  async uploadImage(_filePath: string, fileName: string): Promise<string | null> {
    return fileName;
  }
}