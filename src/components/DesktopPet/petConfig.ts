export type PetMood = "idle" | "happy" | "sleepy" | "work" | "feed";
export type Outfit = "default" | "casual" | "sport" | "pajamas" | "bikini";
export type PetAction = "work" | "feed" | "sleep" | "change" | "hide";
export type PetState = "idle" | "working" | "reading" | "eating" | "sleeping" | "happy" | "surprised";

export interface PetSpriteSlot {
  mood: PetMood;
  fileName: string;
  label: string;
  description: string;
}

export interface PetSnapshot {
  mood: PetMood;
  outfit: Outfit;
  bubble: string | null;
}

export interface PetIntegrationHooks {
  onReady?: (snapshot: PetSnapshot) => void;
  onMoodChange?: (snapshot: PetSnapshot) => void;
  onAction?: (action: PetAction, snapshot: PetSnapshot) => void;
}

export const PET_SPRITE_SLOTS: PetSpriteSlot[] = [
  {
    mood: "idle",
    fileName: "janet-idle.png",
    label: "默认站立",
    description: "平时待机和跟随聊天时显示。",
  },
  {
    mood: "happy",
    fileName: "janet-happy.png",
    label: "开心互动",
    description: "点击、被叫到时显示。",
  },
  {
    mood: "sleepy",
    fileName: "janet-sleepy.png",
    label: "困倦休息",
    description: "夜间、睡觉或隐藏前显示。",
  },
  {
    mood: "work",
    fileName: "janet-work.png",
    label: "工作模式",
    description: "工作中、认真状态显示。",
  },
  {
    mood: "feed",
    fileName: "janet-feed.png",
    label: "吃饭互动",
    description: "喂食、放松互动时显示。",
  },
];

export const OUTFIT_LABELS: Record<Outfit, string> = {
  default: "默认套装",
  casual: "休闲装",
  sport: "运动装",
  pajamas: "睡衣",
  bikini: "比基尼",
};

export function getPetSpriteSlot(mood: PetMood): PetSpriteSlot {
  return PET_SPRITE_SLOTS.find((slot) => slot.mood === mood) ?? PET_SPRITE_SLOTS[0];
}

export function getPetSpritePath(mood: PetMood, outfit: Outfit = "default"): string {
  const fileName = getPetSpriteSlot(mood).fileName;
  return `/assets/pet/${outfit}/${fileName}`;
}

export function getPetSpriteCandidates(mood: PetMood, outfit: Outfit = "default"): string[] {
  const fileName = getPetSpriteSlot(mood).fileName;
  const outfitPath = `/assets/pet/${outfit}/${fileName}`;
  const defaultPath = `/assets/pet/default/${fileName}`;
  const rootPath = `/assets/pet/${fileName}`;
  return [outfitPath, defaultPath, rootPath];
}

// ============================================================
// 精灵帧动画系统
// 为 blink / stretch / look 提供真实的逐帧动画支持。
// 当用户将对应 PNG 放入 assets/pet/{outfit}/ 后自动生效；
// 图片缺失时回退到 CSS transform 动画（旧行为）。
// ============================================================

export type AnimationName = "blink" | "stretch" | "look";

export interface AnimationSpriteFrames {
  /** 文件名列表，按播放顺序排列 */
  files: string[];
  /** 每帧持续时间（ms） */
  frameDuration: number;
  /** 播放完毕后是否回到 idle */
  restoreToIdle: boolean;
}

/**
 * 眨眼：3 帧快速切换
 *   janet-blink-1.png — 半闭眼
 *   janet-blink-2.png — 全闭眼
 *   janet-blink-3.png — 半闭眼（回程）
 */
const blinkFrames: AnimationSpriteFrames = {
  files: ["janet-blink-1.png", "janet-blink-2.png", "janet-blink-3.png"],
  frameDuration: 55,
  restoreToIdle: true,
};

/**
 * 伸懒腰：3 帧
 *   janet-stretch-1.png — 举起双臂
 *   janet-stretch-2.png — 伸展最高点
 *   janet-stretch-3.png — 放松回落
 */
const stretchFrames: AnimationSpriteFrames = {
  files: ["janet-stretch-1.png", "janet-stretch-2.png", "janet-stretch-3.png"],
  frameDuration: 400,
  restoreToIdle: true,
};

/**
 * 转头：3 帧
 *   janet-look-1.png — 开始侧头
 *   janet-look-2.png — 侧头看向一边
 *   janet-look-3.png — 头转回来
 */
const lookFrames: AnimationSpriteFrames = {
  files: ["janet-look-1.png", "janet-look-2.png", "janet-look-3.png"],
  frameDuration: 500,
  restoreToIdle: true,
};

export const ANIMATION_FRAME_CONFIG: Record<AnimationName, AnimationSpriteFrames> = {
  blink: blinkFrames,
  stretch: stretchFrames,
  look: lookFrames,
};

/**
 * 根据动画名 + 服装生成帧图片路径列表。
 * 尝试顺序：指定服装 → 默认服装 → 根目录
 */
export function getAnimationFramePaths(
  anim: AnimationName,
  outfit: Outfit = "default",
): string[] {
  const config = ANIMATION_FRAME_CONFIG[anim];
  if (!config) return [];

  return config.files.map((file) => {
    const candidates = [
      `/assets/pet/${outfit}/${file}`,
      `/assets/pet/default/${file}`,
      `/assets/pet/${file}`,
    ];
    return {
      candidates,
      primary: candidates[0],
    };
  }).map((f) => f.primary);
}

/**
 * 获取动画帧路径（含回退顺序），供组件做 onError 降级。
 * 返回二维数组：每个帧的所有候选路径。
 */
export function getAnimationFrameCandidates(
  anim: AnimationName,
  outfit: Outfit = "default",
): string[][] {
  const config = ANIMATION_FRAME_CONFIG[anim];
  if (!config) return [];

  return config.files.map((file) => [
    `/assets/pet/${outfit}/${file}`,
    `/assets/pet/default/${file}`,
    `/assets/pet/${file}`,
  ]);
}
