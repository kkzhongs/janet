import { fetch } from "@tauri-apps/plugin-http";

const WANX_BASE_URL = "https://dashscope.aliyuncs.com/api/v1/services/aigc/text2image/image-synthesis";
const WANX_TASK_URL = "https://dashscope.aliyuncs.com/api/v1/tasks";
const POLL_INTERVAL_MS = 2000;
const MAX_POLL_COUNT = 30;
const DEFAULT_SIZE = "1024*1440";

export interface WanxRequest {
  prompt: string;
  negativePrompt?: string;
  size?: string;
  n?: number;
}

export interface WanxResult {
  success: boolean;
  imageUrl?: string;
  error?: string;
}

export class WanxProvider {
  private apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async generate(req: WanxRequest): Promise<WanxResult> {
    try {
      const body: Record<string, unknown> = {
        model: "wanx2.1-t2i-turbo",
        input: {
          prompt: req.prompt,
        },
        parameters: {
          size: req.size || DEFAULT_SIZE,
          n: req.n || 1,
          ...(req.negativePrompt ? { negative_prompt: req.negativePrompt } : {}),
        },
      };

      const taskRes = await fetch(WANX_BASE_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          "X-DashScope-Async": "enable",
        },
        body: JSON.stringify(body),
      });

      if (!taskRes.ok) {
        const errText = await taskRes.text().catch(() => "");
        console.error("[Wanx] 提交任务失败:", taskRes.status, errText);
        return { success: false, error: `API 返回 ${taskRes.status}: ${errText.slice(0, 200)}` };
      }

      const taskData = await taskRes.json();

      if (taskData.code) {
        console.error("[Wanx] API 错误:", taskData.code, taskData.message);
        return { success: false, error: taskData.message || `API 错误: ${taskData.code}` };
      }

      const taskId = taskData.output?.task_id;
      if (!taskId) {
        console.error("[Wanx] 未返回 task_id:", JSON.stringify(taskData));
        return { success: false, error: "未返回 task_id" };
      }

      const resultUrl = await this.pollTaskResult(taskId);
      if (!resultUrl) {
        return { success: false, error: "轮询超时或任务失败" };
      }

      return { success: true, imageUrl: resultUrl };
    } catch (error) {
      console.error("[Wanx] 生成异常:", error);
      return {
        success: false,
        error: error instanceof Error ? error.message : "未知错误",
      };
    }
  }

  private async pollTaskResult(taskId: string): Promise<string | null> {
    for (let i = 0; i < MAX_POLL_COUNT; i++) {
      try {
        const res = await fetch(`${WANX_TASK_URL}/${taskId}`, {
          headers: { Authorization: `Bearer ${this.apiKey}` },
        });

        if (!res.ok) {
          console.warn(`[Wanx] 轮询请求失败 ${i + 1}/${MAX_POLL_COUNT}:`, res.status);
          await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
          continue;
        }

        const data = await res.json();

        if (data.output?.task_status === "SUCCEEDED") {
          const results = data.output.results;
          if (results && results.length > 0 && results[0].url) {
            return results[0].url;
          }
          console.error("[Wanx] 任务成功但无结果 URL");
          return null;
        }

        if (data.output?.task_status === "FAILED") {
          console.error("[Wanx] 任务失败:", data.output?.message);
          return null;
        }

        await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      } catch (error) {
        console.warn(`[Wanx] 轮询异常 ${i + 1}/${MAX_POLL_COUNT}:`, error);
        await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      }
    }

    console.error("[Wanx] 轮询超时，已等待", MAX_POLL_COUNT * POLL_INTERVAL_MS / 1000, "秒");
    return null;
  }
}