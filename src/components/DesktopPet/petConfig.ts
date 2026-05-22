export type PetMood = "idle" | "happy" | "sleepy" | "work" | "feed";
export type Outfit = "default" | "casual" | "sport" | "pajamas";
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

export function getPetSpriteSlot(mood: PetMood): PetSpriteSlot {
  return PET_SPRITE_SLOTS.find((slot) => slot.mood === mood) ?? PET_SPRITE_SLOTS[0];
}

export function getPetSpritePath(mood: PetMood): string {
  return `src/assets/pet/${getPetSpriteSlot(mood).fileName}`;
}

export function getPetSpriteCandidates(mood: PetMood): string[] {
  const fileName = getPetSpriteSlot(mood).fileName;
  return [
    `/assets/pet/${fileName}`,
    `/docs/assets/pet/${fileName}`,
    `/src/assets/pet/${fileName}`,
  ];
}
