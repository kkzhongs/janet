export interface ImageGenContext {
  scene: string;
  outfit?: string;
  mood?: number;
  timeOfDay?: "早上" | "下午" | "晚上";
  location?: string;
}

export type ReferenceImageKey = "suit" | "casual" | "bathrobe" | "pajamas" | "bikini";

const CHARACTER_LOCK = [
  "anime style",
  "detailed illustration",
  "half body shot",
  "correct body proportions",
  "natural head-to-body ratio",
  "soft shading",
  "clean line art",
  "25-year-old Chinese anime girl",
  "long straight black hair in high ponytail",
  "no bangs, forehead fully visible",
  "dark brown eyes, black pupils",
  "thin natural eyebrows",
  "small nose, soft jawline",
  "gentle warm expression",
  "slim elegant figure with natural curves",
  "fair skin, slight natural blush",
];

const QUALITY_TAIL = [
  "shallow depth of field",
  "soft bokeh background",
  "high quality illustration",
  "detailed facial features",
  "beautiful color palette",
  "masterpiece",
];

const SHOT_TYPES = [
  "medium shot, natural candid angle",
  "three-quarter view, slightly off-center",
  "soft environmental portrait, cozy background detail",
  "relaxed seated pose, natural body language",
];

function getActivityPrompt(scene: string): string {
  const s = scene.toLowerCase();
  if (s.includes("书") || s.includes("读"))
    return "holding an open book, looking down at the pages, absorbed in reading";
  if (s.includes("咖啡") || s.includes("喝"))
    return "holding a warm coffee cup, gentle relaxed posture";
  if (s.includes("睡") || s.includes("床"))
    return "lying down comfortably, eyes closed, peaceful resting expression";
  if (s.includes("走") || s.includes("散步"))
    return "walking leisurely, natural stride, soft wind in hair";
  if (s.includes("自拍") || s.includes("拍照"))
    return "holding phone at arm length, looking at camera, casual selfie angle";
  return "natural relaxed pose, authentic candid moment";
}

export function buildAnimePrompt(ctx: ImageGenContext): string {
  const mood = ctx.mood ?? 0;

  const moodDesc =
    mood > 5
      ? "bright cheerful smile, sparkling eyes"
      : mood > 0
        ? "soft gentle gaze, calm and warm expression"
        : mood > -5
          ? "slightly thoughtful, quiet and composed"
          : "gentle melancholic look, soft dim lighting";

  const lighting =
    ctx.timeOfDay === "晚上"
      ? "warm indoor lighting, cozy atmosphere, soft shadows"
      : ctx.timeOfDay === "下午"
        ? "afternoon sunlight, warm golden tones, gentle glow"
        : "bright natural lighting, clear and fresh atmosphere";

  const activity = getActivityPrompt(ctx.scene);
  const shotType = SHOT_TYPES[ctx.scene.length % SHOT_TYPES.length];

  const parts = [
    ...CHARACTER_LOCK,
    shotType,
    ctx.outfit ? `wearing ${ctx.outfit}` : null,
    activity,
    ctx.scene,
    lighting,
    moodDesc,
    ...QUALITY_TAIL,
  ];

  return parts.filter(Boolean).join(", ");
}

export function buildMomentPrompt(ctx: ImageGenContext): string {
  const lighting =
    ctx.timeOfDay === "晚上"
      ? "warm indoor lighting, cozy atmosphere, soft shadows"
      : ctx.timeOfDay === "下午"
        ? "afternoon sunlight, warm golden tones, gentle glow"
        : "bright natural lighting, clear and fresh atmosphere";

  const moodDesc =
    (ctx.mood ?? 0) > 0
      ? "warm, inviting, pleasant atmosphere"
      : (ctx.mood ?? 0) < -3
        ? "slightly moody, quiet atmosphere"
        : "calm, neutral atmosphere";

  const parts = [
    "anime style illustration",
    ctx.scene,
    lighting,
    moodDesc,
    "detailed, high quality illustration",
    "beautiful color palette",
    "soft shading, clean line art",
  ];

  return parts.filter(Boolean).join(", ");
}

export const DEFAULT_NEGATIVE_PROMPT = [
  "photorealistic",
  "3d render",
  "photography",
  "western cartoon",
  "disney style",
  "low quality",
  "blurry",
  "deformed face",
  "extra fingers",
  "bad anatomy",
  "big head",
  "oversized head",
  "disproportionate anatomy",
  "long neck",
  "watermark",
  "text",
  "signature",
  "oversaturated",
  "dark gloomy",
].join(", ");

export function selectReferenceImage(ctx: ImageGenContext): ReferenceImageKey {
  const scene = ctx.scene.toLowerCase();

  if (/(比基尼|泳池|泳装|游泳|沙滩|海边|海岛|度假|水上|温泉|夏天|海滩)/.test(scene)) {
    return "bikini";
  }
  if (/(浴室|浴缸|洗澡|浴巾|浴袍|睡衣|卧室|床边|床上|起床|睡)/.test(scene)) {
    return "bathrobe";
  }
  if (/(职场|工作|开会|上班|西装|衬衫|正式|office|公司)/.test(scene)) {
    return "suit";
  }
  if (/(休闲|街景|逛街|购物|咖啡|出游|旅行|公园|散步|外面)/.test(scene)) {
    return "casual";
  }
  if (/(居家|家里|做饭|客厅|沙发|电视|休息|美食|懒)/.test(scene)) {
    return "pajamas";
  }

  return "casual";
}

export function getOutfitPrompt(key: ReferenceImageKey): string {
  const map: Record<ReferenceImageKey, string> = {
    suit: "a black blazer, white blouse, black pencil skirt, black stockings",
    casual: "a beige knit sweater, cream wide-leg trousers",
    bathrobe: "a white fluffy bathrobe",
    pajamas: "a loose white t-shirt, grey cotton shorts",
    bikini: "a stylish two-piece bikini",
  };
  return map[key];
}