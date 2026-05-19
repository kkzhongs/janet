import { ComfyUIClient } from "./client";
import { buildWorkflow, getOutputNodeId, buildScenePrompt, setAvailableModels } from "./workflows";
import { ImageScene, ImageGenResult, ComfyUIConfig } from "./types";
import { usePersonaStore } from "@/stores/personaStore";

// Janet 参考图名称（用户已手动放到 ComfyUI/input 目录下）
const JANET_REF_IMAGE_NAME = "Janet头像.png";

let clientInstance: ComfyUIClient | null = null;
let lastConfig: ComfyUIConfig | null = null;
let modelsInitialized = false;

function getClient(config: ComfyUIConfig): ComfyUIClient {
  if (
    !clientInstance ||
    lastConfig?.baseUrl !== config.baseUrl ||
    lastConfig?.enabled !== config.enabled
  ) {
    clientInstance = new ComfyUIClient(config);
    lastConfig = { ...config };
    modelsInitialized = false; // 重置模型缓存
  }
  return clientInstance;
}

// 初始化模型列表
async function initModels(config: ComfyUIConfig): Promise<void> {
  if (modelsInitialized) return;
  
  try {
    const client = getClient(config);
    const models = await client.getAvailableModels();
    if (models.length > 0) {
      setAvailableModels(models);
      modelsInitialized = true;
    }
  } catch (e) {
    console.error("[ImageGenerator] 初始化模型列表失败:", e);
  }
}

// （已废弃）上传参考图到 ComfyUI
async function ensureRefImageUploaded(_config: ComfyUIConfig): Promise<string | null> {
  // 因为由于跨域和本地文件权限问题，改为让用户直接放到 ComfyUI 的 input 目录下
  // 直接返回文件名即可
  return JANET_REF_IMAGE_NAME;
}

export async function checkComfyUIStatus(
  config: ComfyUIConfig
): Promise<boolean> {
  if (!config.enabled) return false;
  const client = getClient(config);
  return client.checkConnection();
}

export async function generateImage(
  config: ComfyUIConfig,
  scene: ImageScene,
  context: {
    content?: string;
    mood?: string;
    activity?: string;
    location?: string;
    timeOfDay?: string;
  } = {}
): Promise<ImageGenResult> {
  if (!config.enabled) {
    return { success: false, error: "ComfyUI 未启用" };
  }

  // 确保模型列表已初始化
  await initModels(config);

  const persona = usePersonaStore.getState();
  const { lifeState } = persona;

  const enrichedContext = {
    mood: context.mood || lifeState.mood.label,
    activity: context.activity || lifeState.currentActivity,
    location: context.location || lifeState.currentLocation,
    timeOfDay: context.timeOfDay || getTimeOfDay(),
    content: context.content,
  };

  const positivePrompt = buildScenePrompt(scene, enrichedContext);

  const client = getClient(config);

  // 尝试上传参考图并使用 IPAdapter
  let refImageName: string | null = null;
  try {
    refImageName = await ensureRefImageUploaded(config);
  } catch {
    console.log("[ImageGenerator] 参考图不可用，使用普通模式");
  }

  const workflow = buildWorkflow({
    scene,
    positivePrompt,
    refImageName: refImageName || undefined,
  });

  const outputNodeId = getOutputNodeId();
  const result = await client.generateImage(workflow, outputNodeId);

  // 如果 IPAdapter 失败，回退到普通模式
  if (!result.success && refImageName) {
    console.log("[ImageGenerator] IPAdapter 失败，回退到普通模式");
    const fallbackWorkflow = buildWorkflow({
      scene,
      positivePrompt,
    });
    return client.generateImage(fallbackWorkflow, outputNodeId);
  }

  return result;
}

export async function generateMomentImage(
  config: ComfyUIConfig,
  content: string
): Promise<ImageGenResult> {
  return generateImage(config, "moment", {
    content,
  });
}

export async function generateDrawingForUser(
  config: ComfyUIConfig,
  topic: string
): Promise<ImageGenResult> {
  return generateImage(config, "drawing", {
    content: topic,
  });
}

export async function generateDiaryIllustration(
  config: ComfyUIConfig,
  diaryContent: string
): Promise<ImageGenResult> {
  return generateImage(config, "diary", {
    content: diaryContent,
  });
}

export async function generateSelfie(
  config: ComfyUIConfig,
  content?: string
): Promise<ImageGenResult> {
  const persona = usePersonaStore.getState();
  const { lifeState } = persona;

  return generateImage(config, "selfie", {
    activity: lifeState.currentActivity || undefined,
    location: lifeState.currentLocation || undefined,
    mood: lifeState.mood.label || undefined,
    content: content,
  });
}

function getTimeOfDay(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 8) return "morning";
  if (hour >= 8 && hour < 12) return "forenoon";
  if (hour >= 12 && hour < 14) return "noon";
  if (hour >= 14 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 19) return "evening";
  if (hour >= 19 && hour < 22) return "night";
  return "late night";
}