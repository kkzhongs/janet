import { ComfyUIWorkflow, ImageScene, ImageGenRequest } from "./types";

interface WorkflowParams {
  positivePrompt: string;
  negativePrompt: string;
  width: number;
  height: number;
  seed: number;
  steps: number;
  cfg: number;
  checkpoint: string;
}

// 模型分类映射 - 根据场景智能选择
const MODEL_CATEGORIES = {
  // 写实/真人风格模型 - 用于自拍
  realistic: [
    "asianrealistic",
    "chilloutmix",
    "realisticvision",
    "majicmix",
    "uberrealistic",
    "cyberrealistic",
    "juggernautxl", // 万能模型也放这里
  ],
  // 插画/漫画风格模型 - 用于画画、日记
  illustration: [
    "illustrij",
    "anime",
    "cartoon",
    "comic",
    "manga",
    "illustration",
  ],
  // 日式风格
  japanese: [
    "japanesestyle",
  ],
};

// 场景默认尺寸 - 用户推荐竖图 832x1216
const SCENE_DEFAULT_SIZE: Record<ImageScene, { width: number; height: number }> = {
  moment: { width: 768, height: 1024 },
  drawing: { width: 1024, height: 768 },
  diary: { width: 768, height: 1024 },
  selfie: { width: 768, height: 1024 },
  friend: { width: 768, height: 1024 },
};

// 场景风格前缀
const SCENE_STYLE_PREFIX: Record<ImageScene, string> = {
  moment: "anime illustration, manga style, cel shading, clean lineart, warm colors, slice of life, ",
  drawing: "illustration, digital art, soft watercolor style, artistic, painterly, ",
  diary: "sketch style, hand-drawn feel, diary illustration, simple and warm, ",
  selfie: "selfie photo, close up, front-facing camera, natural lighting, casual portrait, detailed face, photorealistic, ",
  friend: "casual portrait, friend photo, ",
};

// 通用高质量前缀 - 用户最终版
const QUALITY_PREFIX = 
  "masterpiece, best quality, ultra photorealistic, 8k raw photo, extremely detailed, " +
  "realistic skin texture, film grain, ";

// 通用负面提示词 - 用户最终版
const UNIVERSAL_NEGATIVE = 
  "lowres, bad anatomy, bad hands, deformed, ugly, mutilated, disfigured, " +
  "blurry, out of focus, extra limbs, bad proportions, gross proportions, " +
  "long neck, username, watermark, text, error, cropped, " +
  "worst quality, low quality, jpeg artifacts, " +
  "3d render, plastic skin, barbie, doll-like, ";

const SCENE_NEGATIVE_PREFIX: Record<ImageScene, string> = {
  moment: UNIVERSAL_NEGATIVE + "photorealistic, raw photo, realistic skin texture, film grain, 3d render, realistic photography, human portrait focus, ",
  drawing: UNIVERSAL_NEGATIVE + "photorealistic, ",
  diary: UNIVERSAL_NEGATIVE + "photorealistic, complex background, ",
  selfie: UNIVERSAL_NEGATIVE + "distorted face, bad anatomy, extra fingers, ",
  friend: UNIVERSAL_NEGATIVE + "distorted face, bad anatomy, ",
};

// 缓存可用模型列表
let cachedModels: string[] | null = null;

// 设置可用模型（由 ImageGenerator 调用）
export function setAvailableModels(models: string[]): void {
  cachedModels = models;
  console.log("[Workflows] 已缓存模型列表:", models);
}

// 获取可用模型
export function getAvailableModels(): string[] {
  return cachedModels || [];
}

// 根据场景智能选择模型
function selectModelForScene(scene: ImageScene, availableModels: string[]): string {
  if (availableModels.length === 0) {
    throw new Error("没有可用的模型，请确保 ComfyUI 中已安装 checkpoint 模型");
  }

  const needsRealistic = scene === "selfie";
  const needsIllustration = scene === "moment" || scene === "drawing" || scene === "diary";

  console.log(`[Workflows] 场景=${scene}, 需要写实=${needsRealistic}, 需要插画=${needsIllustration}`);
  console.log(`[Workflows] 可用模型:`, availableModels);

  let candidates: string[] = [];

  if (needsRealistic) {
    candidates = availableModels.filter(model => {
      const lower = model.toLowerCase();
      const matched = MODEL_CATEGORIES.realistic.some(keyword =>
        lower.includes(keyword.toLowerCase())
      );
      if (matched) console.log(`[Workflows] 写实匹配: ${model}`);
      return matched;
    });
  } else if (needsIllustration) {
    candidates = availableModels.filter(model => {
      const lower = model.toLowerCase();
      const matched = MODEL_CATEGORIES.illustration.some(keyword =>
        lower.includes(keyword.toLowerCase())
      );
      if (matched) console.log(`[Workflows] 插画匹配: ${model}`);
      return matched;
    });
  }

  if (candidates.length === 0) {
    console.log(`[Workflows] 未找到匹配模型，使用全部可用模型`);
    candidates = availableModels;
  }

  // 对于写实场景，优先选择明确写实的模型，排除 XL 万能模型
  if (needsRealistic && candidates.length > 1) {
    const pureRealistic = candidates.filter(m => {
      const lower = m.toLowerCase();
      return !lower.includes("juggernaut") && !lower.includes("xl");
    });
    if (pureRealistic.length > 0) {
      console.log(`[Workflows] 写实场景优先选择纯写实模型: ${pureRealistic[0]}`);
      return pureRealistic[0];
    }
  }

  // 对于插画场景，优先选择 XL 模型
  if (needsIllustration) {
    const xlModels = candidates.filter(m =>
      m.toLowerCase().includes("xl") || m.toLowerCase().includes("pony")
    );
    if (xlModels.length > 0) {
      console.log(`[Workflows] 插画场景选择 XL 模型: ${xlModels[0]}`);
      return xlModels[0];
    }
  }

  console.log(`[Workflows] 最终选择模型: ${candidates[0]}`);
  return candidates[0];
}

export function buildWorkflow(request: ImageGenRequest): ComfyUIWorkflow {
  const sceneDefaults = SCENE_DEFAULT_SIZE[request.scene];
  const availableModels = getAvailableModels();

  // 智能选择模型
  const selectedCheckpoint = selectModelForScene(request.scene, availableModels);
  console.log(`[Workflows] 场景 ${request.scene} 选择模型:`, selectedCheckpoint);

  const params: WorkflowParams = {
    positivePrompt:
      SCENE_STYLE_PREFIX[request.scene] + request.positivePrompt,
    negativePrompt:
      SCENE_NEGATIVE_PREFIX[request.scene] +
      (request.negativePrompt || ""),
    width: request.width || sceneDefaults.width,
    height: request.height || sceneDefaults.height,
    seed: request.seed ?? Math.floor(Math.random() * 999999999999),
    steps: request.steps || 45,
    cfg: request.cfg || 4,
    checkpoint: selectedCheckpoint,
  };

  return request.refImageName
    ? buildFaceSwapWorkflow(params, request.refImageName)
    : buildSDXLWorkflow(params);
}

function buildSDXLWorkflow(params: WorkflowParams): ComfyUIWorkflow {
  return {
    "4": {
      inputs: { ckpt_name: params.checkpoint },
      class_type: "CheckpointLoaderSimple",
      _meta: { title: "加载模型" },
    },
    "6": {
      inputs: { text: params.positivePrompt, clip: ["4", 1] },
      class_type: "CLIPTextEncode",
      _meta: { title: "正向提示词" },
    },
    "7": {
      inputs: { text: params.negativePrompt, clip: ["4", 1] },
      class_type: "CLIPTextEncode",
      _meta: { title: "负向提示词" },
    },
    "5": {
      inputs: { width: params.width, height: params.height, batch_size: 1 },
      class_type: "EmptyLatentImage",
      _meta: { title: "空白画布" },
    },
    "3": {
      inputs: {
        seed: params.seed,
        steps: params.steps,
        cfg: params.cfg,
        sampler_name: "euler_ancestral",
        scheduler: "normal",
        denoise: 1,
        model: ["4", 0],
        positive: ["6", 0],
        negative: ["7", 0],
        latent_image: ["5", 0],
      },
      class_type: "KSampler",
      _meta: { title: "采样器" },
    },
    "8": {
      inputs: { samples: ["3", 0], vae: ["4", 2] },
      class_type: "VAEDecode",
      _meta: { title: "VAE解码" },
    },
    "9": {
      inputs: { filename_prefix: `janet_${params.seed}`, images: ["8", 0] },
      class_type: "SaveImage",
      _meta: { title: "保存图片" },
    },
  };
}

// ReActor + FaceDetailer 换脸工作流（硬编码用户指定的完美捧胸参数）
function buildFaceSwapWorkflow(_params: WorkflowParams, _refImageName: string): ComfyUIWorkflow {
  return {
    "2": { inputs: { model_name: "bbox/face_yolov9c.pt" }, class_type: "UltralyticsDetectorProvider" },
    "4": { inputs: { model_name: "sam_vit_b_01ec64.pth", device_mode: "AUTO" }, class_type: "SAMLoader" },
    "6": { inputs: { stop_at_clip_layer: -2, clip: ["28", 1] }, class_type: "CLIPSetLastLayer" },
    "9": { inputs: { filename_prefix: `janet_faceswap`, images: ["29", 0] }, class_type: "SaveImage" },
    "10": { inputs: { width: 832, height: 1216, batch_size: 1 }, class_type: "EmptyLatentImage" },
    "13": { inputs: { samples: ["22", 0], vae: ["28", 2] }, class_type: "VAEDecode" },
    "16": {
      inputs: {
        enabled: true, swap_model: "inswapper_128.onnx", facedetection: "retinaface_resnet50",
        face_restore_model: "codeformer.pth", face_restore_visibility: 0.7, codeformer_weight: 0.7,
        detect_gender_input: "no", detect_gender_source: "no", input_faces_index: "0", source_faces_index: "0",
        console_log_level: 1, input_image: ["13", 0], source_image: ["23", 0]
      },
      class_type: "ReActorFaceSwap"
    },
    "17": {
      inputs: { text: "masterpiece, best quality, ultra detailed, photorealistic, hyperrealistic, raw photo, detailed real human skin, natural asian facial features, symmetric eyes, soft lips, no makeup, high detail face, consistent identity, (detailed asian face:1.2), (natural expression:1.1)", clip: ["20", 0] },
      class_type: "CLIPTextEncode"
    },
    "18": {
      inputs: { text: "blurry face, deformed eyes, asymmetric face, plastic skin, over smooth, anime style, cartoon, low detail face, identity drift", clip: ["20", 0] },
      class_type: "CLIPTextEncode"
    },
    "20": { inputs: { stop_at_clip_layer: -2, clip: ["21", 1] }, class_type: "CLIPSetLastLayer" },
    "21": { inputs: { ckpt_name: "asianrealisticSdlife_v90.safetensors" }, class_type: "CheckpointLoaderSimple" },
    "22": {
      inputs: { add_noise: "enable", noise_seed: 754275552433222, steps: 30, cfg: 7, sampler_name: "dpmpp_2m", scheduler: "karras", start_at_step: 0, end_at_step: 10000, return_with_leftover_noise: "disable", model: ["28", 0], positive: ["24", 0], negative: ["25", 0], latent_image: ["10", 0] },
      class_type: "KSamplerAdvanced"
    },
    "23": { inputs: { image: "Janet头像.png" }, class_type: "LoadImage" },
    "24": {
      inputs: { text: "photorealistic, masterpiece, best quality, ultra detailed skin texture, natural lighting, 1girl, beautiful woman, detailed realistic face, nsfw, explicit, titfuck, 双手捧胸，bouncing breasts, 34D，三维比例1:0.7:1.1, surprised expression, aroused eyes, cum on face and breasts, steamy bathroom, tiled walls, shower steam, water droplets on skin, POV, highres, 8k", clip: ["6", 0] },
      class_type: "CLIPTextEncode"
    },
    "25": {
      inputs: { text: "blurry, deformed, bad anatomy, extra limbs, mutated hands, low quality, cartoon, anime, plastic skin, watermark, text, ugly, overexposure，多手，多胸，多脸", clip: ["6", 0] },
      class_type: "CLIPTextEncode"
    },
    "28": { inputs: { ckpt_name: "majicmixRealistic_v7.safetensors" }, class_type: "CheckpointLoaderSimple" },
    "29": {
      inputs: { guide_size: 1024, guide_size_for: true, max_size: 2432, seed: 967474836027308, steps: 20, cfg: 0, sampler_name: "dpmpp_2m", scheduler: "karras", denoise: 0.3, feather: 6, noise_mask: true, force_inpaint: false, bbox_threshold: 0.5, bbox_dilation: 30, bbox_crop_factor: 4, sam_detection_hint: "horizontal-2", sam_dilation: 30, sam_threshold: 0.93, sam_bbox_expansion: 30, sam_mask_hint_threshold: 0.7, sam_mask_hint_use_negative: "False", drop_size: 10, wildcard: "", cycle: 1, inpaint_model: false, noise_mask_feather: 25, tiled_encode: false, tiled_decode: false, image: ["16", 0], model: ["21", 0], clip: ["21", 1], vae: ["21", 2], positive: ["17", 0], negative: ["18", 0], bbox_detector: ["2", 0], sam_model_opt: ["4", 0] },
      class_type: "FaceDetailer"
    }
  };
}

export function getOutputNodeId(): string {
  return "9";
}

// 从朋友圈文案提取关键物品/场景
function extractSubjectFromContent(content: string): string {
  if (!content) return "daily life moment";

  const contentLower = content.toLowerCase();

  // 食物类
  const foodKeywords: Record<string, string> = {
    "番茄意面": "tomato pasta, spaghetti, plate of food, kitchen table",
    "咖啡": "cup of coffee, coffee shop, warm lighting",
    "蛋糕": "slice of cake, dessert, sweet food",
    "奶茶": "bubble tea, plastic cup, straw",
    "火锅": "hot pot, steaming food, dining table",
    "寿司": "sushi plate, japanese food",
    "拉面": "bowl of ramen, noodles, steam",
    "烧烤": "bbq grill, skewers, outdoor dining",
  };

  // 动物类
  const animalKeywords: Record<string, string> = {
    "年糕": "cute cat, fluffy cat, playing cat",
    "猫": "cute cat, fluffy cat",
    "狗": "cute dog, puppy",
    "鸟": "small bird, perched bird",
  };

  // 植物/自然类
  const natureKeywords: Record<string, string> = {
    "植物": "green plants, potted plants, indoor garden",
    "花": "flowers, bouquet, petals",
    "树": "trees, green leaves, nature",
    "雨": "rainy day, rain drops, wet window",
    "雪": "snowy scene, white snow, winter",
    "夕阳": "sunset, golden hour, sky",
    "海": "ocean, beach, waves",
  };

  // 活动类
  const activityKeywords: Record<string, string> = {
    "跳舞": "dance studio, dancing pose, ballet",
    "瑜伽": "yoga pose, mat, peaceful room",
    "健身": "gym, workout, exercise",
    "画画": "drawing, art supplies, canvas",
    "看书": "reading book, cozy corner, bookshelf",
    "播客": "headphones, microphone, recording",
    "拍照": "camera, photo shoot, scenic view",
    "旅行": "travel scenery, suitcase, landmark",
  };

  // 情绪/氛围类
  const moodKeywords: Record<string, string> = {
    "累": "tired, resting, cozy sofa",
    "困": "sleepy, bed, pillow",
    "开心": "happy, smiling, bright colors",
    "难过": "sad, rainy window, muted colors",
    "无聊": "bored, empty room, waiting",
  };

  const allKeywords = { ...foodKeywords, ...animalKeywords, ...natureKeywords, ...activityKeywords, ...moodKeywords };

  for (const [keyword, prompt] of Object.entries(allKeywords)) {
    if (contentLower.includes(keyword)) {
      return prompt;
    }
  }

  // 如果没匹配到，返回文案的前20个字符作为描述
  return content.slice(0, 40);
}

// 构建结构化生图 prompt
function buildStructuredPrompt(context: {
  mood?: string;
  activity?: string;
  location?: string;
  timeOfDay?: string;
  content?: string;
}): string {
  const parts: string[] = [];

  // 1. 从文案提取主体（最关键）
  const subject = extractSubjectFromContent(context.content || "");
  parts.push(subject);

  // 2. 地点氛围
  if (context.location) {
    parts.push(`at ${context.location}`);
  }

  // 3. 时间光线
  if (context.timeOfDay) {
    const timeLight: Record<string, string> = {
      "morning": "morning light, soft sunshine",
      "forenoon": "bright daylight",
      "noon": "midday sun, bright lighting",
      "afternoon": "afternoon golden light",
      "evening": "evening glow, warm light",
      "night": "night time, indoor lighting",
      "late night": "late night, dim light",
    };
    parts.push(timeLight[context.timeOfDay] || "natural lighting");
  }

  // 4. 情绪氛围
  if (context.mood) {
    parts.push(`${context.mood} atmosphere`);
  }

  return parts.filter(Boolean).join(", ");
}

// Janet 的形象描述 - 精简版（交给 ReActor 和 FaceDetailer 控制脸）
const JANET_APPEARANCE =
  "1girl, beautiful, chinese woman, 25 years old, elegant, ";

export function buildScenePrompt(
  scene: ImageScene,
  context: {
    mood?: string;
    activity?: string;
    location?: string;
    timeOfDay?: string;
    content?: string;
  }
): string {
  // 构建结构化 prompt
  const structuredPrompt = buildStructuredPrompt(context);

  switch (scene) {
    case "moment":
      return (
        "best quality, high detail, anime illustration, manga style, " +
        "subject-focused composition, no photorealism, " +
        structuredPrompt +
        ", warm slice of life, cozy colors"
      );

    case "drawing":
      return (
        QUALITY_PREFIX +
        JANET_APPEARANCE +
        [
          context.content || "beautiful scene",
          "illustration style, soft watercolor, artistic",
          "detailed, high quality, warm colors",
        ]
          .filter(Boolean)
          .join(", ")
      );

    case "diary":
      return (
        QUALITY_PREFIX +
        JANET_APPEARANCE +
        [
          context.content || "cozy daily life scene",
          "sketch style, hand-drawn, warm tones",
          context.activity || "reading, drinking tea",
          "simple background, diary illustration feel",
        ]
          .filter(Boolean)
          .join(", ")
      );

    case "selfie":
      return (
        QUALITY_PREFIX +
        JANET_APPEARANCE +
        [
          context.content ? `${context.content}` : "selfie, front camera, looking at camera, soft smile",
          context.activity && `${context.activity}`,
          context.location && `at ${context.location}`,
          context.mood && `${context.mood} expression`,
        ]
          .filter(Boolean)
          .join(", ")
      );

    case "friend":
      return (
        QUALITY_PREFIX +
        "1girl, beautiful, " +
        (context.content || "casual portrait")
      );
  }
}
