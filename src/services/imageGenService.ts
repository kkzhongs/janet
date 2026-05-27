import { WanxProvider, WanxResult } from "@/providers/WanxProvider";
import {
  buildAnimePrompt,
  buildMomentPrompt,
  selectReferenceImage,
  getOutfitPrompt,
  DEFAULT_NEGATIVE_PROMPT,
  ImageGenContext,
} from "@/engine/imagePromptEngine";
import { useSettingsStore } from "@/stores/settingsStore";
import { saveImage } from "@/services/imageStorageService";

export interface ImageGenRequest {
  ctx: ImageGenContext;
}

export interface ImageGenResponse {
  success: boolean;
  imageUrl?: string;
  localPath?: string;
  error?: string;
  prompt?: string;
}

let isGenerating = false;

export async function generateImage(req: ImageGenRequest): Promise<ImageGenResponse> {
  if (isGenerating) {
    return { success: false, error: "正在生成图片，请稍后再试" };
  }

  const apiKey = useSettingsStore.getState().wanxApiKey;
  if (!apiKey) {
    return { success: false, error: "未配置通义万相 API Key" };
  }

  isGenerating = true;

  try {
    const refKey = selectReferenceImage(req.ctx);
    const outfitDesc = getOutfitPrompt(refKey);
    const ctxWithOutfit: ImageGenContext = { ...req.ctx, outfit: outfitDesc };
    const prompt = buildAnimePrompt(ctxWithOutfit);

    console.log(`[ImageGen] outfit="${refKey}" →`, outfitDesc);
    console.log("[ImageGen] prompt:", prompt);

    const provider = new WanxProvider(apiKey);
    const result: WanxResult = await provider.generate({
      prompt,
      negativePrompt: DEFAULT_NEGATIVE_PROMPT,
    });

    if (!result.success) {
      return {
        success: false,
        error: result.error || "生图失败",
        prompt,
      };
    }

    let localPath: string | undefined;
    try {
      localPath = await saveImage(result.imageUrl!, "daily", prompt);
    } catch (saveErr) {
      console.warn("[imageGen] failed to save locally, returning URL only:", saveErr);
    }

    return {
      success: true,
      imageUrl: result.imageUrl,
      localPath,
      prompt,
    };
  } catch (error) {
    console.error("[imageGen] 生成异常:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "未知错误",
    };
  } finally {
    isGenerating = false;
  }
}

export async function generateMomentImage(req: ImageGenRequest): Promise<ImageGenResponse> {
  const apiKey = useSettingsStore.getState().wanxApiKey;
  if (!apiKey) {
    return { success: false, error: "未配置通义万相 API Key" };
  }

  try {
    const prompt = buildMomentPrompt(req.ctx);
    console.log("[ImageGen] 朋友圈配图 prompt:", prompt);

    const provider = new WanxProvider(apiKey);
    const result: WanxResult = await provider.generate({
      prompt,
      negativePrompt: DEFAULT_NEGATIVE_PROMPT,
    });

    if (!result.success) {
      return {
        success: false,
        error: result.error || "朋友圈配图生成失败",
        prompt,
      };
    }

    let localPath: string | undefined;
    try {
      localPath = await saveImage(result.imageUrl!, "moment", prompt);
    } catch (saveErr) {
      console.warn("[imageGen] 朋友圈配图保存失败:", saveErr);
    }

    return {
      success: true,
      imageUrl: result.imageUrl,
      localPath,
      prompt,
    };
  } catch (error) {
    console.error("[imageGen] 朋友圈配图生成异常:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "未知错误",
    };
  }
}