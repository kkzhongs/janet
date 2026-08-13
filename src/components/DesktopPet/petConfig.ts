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
    description: "点击、双击或被呼唤时显示。",
  },
  {
    mood: "sleepy",
    fileName: "janet-sleepy.png",
    label: "困倦休息",
    description: "夜间、休息或拖动时显示。",
  },
  {
    mood: "work",
    fileName: "janet-work.png",
    label: "工作模式",
    description: "工作中或认真处理事情时显示。",
  },
  {
    mood: "feed",
    fileName: "janet-feed.png",
    label: "投喂互动",
    description: "投喂或放松互动时显示。",
  },
];

export const OUTFIT_LABELS: Record<Outfit, string> = {
  default: "默认套装",
  casual: "休闲装",
  sport: "运动装",
  pajamas: "睡衣",
  bikini: "泳装",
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
  return [
    `/assets/pet/${outfit}/${fileName}`,
    `/assets/pet/default/${fileName}`,
    `/assets/pet/${fileName}`,
  ];
}

export type AnimationName = "blink" | "stretch" | "look";

export interface AnimationSpriteFrames {
  files: string[];
  frameDuration: number;
  restoreToIdle: boolean;
}

const blinkFrames: AnimationSpriteFrames = {
  files: ["janet-blink-1.png", "janet-blink-2.png", "janet-blink-3.png"],
  frameDuration: 55,
  restoreToIdle: true,
};

const stretchFrames: AnimationSpriteFrames = {
  files: ["janet-stretch-1.png", "janet-stretch-2.png", "janet-stretch-3.png"],
  frameDuration: 400,
  restoreToIdle: true,
};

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

export function getAnimationFramePaths(
  anim: AnimationName,
  outfit: Outfit = "default",
): string[] {
  const config = ANIMATION_FRAME_CONFIG[anim];
  if (!config) return [];

  return config.files.map((file) => `/assets/pet/${outfit}/${file}`);
}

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
