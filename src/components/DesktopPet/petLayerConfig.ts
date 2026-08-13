import {
  getPetSpriteCandidates,
  type Outfit,
  type PetMood,
} from "./petConfig";

export type PetLayerId =
  | "base"
  | "body"
  | "head"
  | "hairBack"
  | "hairFront"
  | "eyes"
  | "mouth"
  | "leftArm"
  | "rightArm"
  | "accessory";

export interface PetLayerTransform {
  x?: number;
  y?: number;
  scale?: number;
  rotate?: number;
  opacity?: number;
  origin?: string;
}

export interface PetLayerMotion {
  name: string;
  duration?: string;
  timing?: string;
  delay?: string;
}

export interface PetLayerDefinition {
  id: PetLayerId;
  fileName: string;
  zIndex: number;
  label: string;
  optional?: boolean;
  useMoodSpriteFallback?: boolean;
  transform?: PetLayerTransform;
  motion?: PetLayerMotion;
}

const ARM_ORIGINS: Record<PetMood, { left: string; right: string }> = {
  idle: { left: "37% 34%", right: "63% 34%" },
  happy: { left: "34% 20%", right: "72% 20%" },
  sleepy: { left: "36% 55%", right: "58% 52%" },
  work: { left: "39% 50%", right: "61% 50%" },
  feed: { left: "43% 33%", right: "59% 46%" },
};

const HEAD_ORIGINS: Record<PetMood, string> = {
  idle: "50% 31%",
  happy: "50% 30%",
  sleepy: "49% 35%",
  work: "51% 34%",
  feed: "50% 32%",
};

const LAYER_MOTIONS: Record<PetMood, Partial<Record<PetLayerId, PetLayerMotion>>> = {
  idle: {
    body: { name: "body-idle", duration: "5.2s" },
    head: { name: "head-idle", duration: "6.2s" },
    leftArm: { name: "left-arm-idle", duration: "5.8s" },
    rightArm: { name: "right-arm-idle", duration: "5.8s", delay: "180ms" },
    eyes: { name: "eyes-idle", duration: "5.8s" },
    mouth: { name: "mouth-idle", duration: "5.2s" },
  },
  happy: {
    head: { name: "head-happy", duration: "1.65s", timing: "cubic-bezier(.2,.8,.2,1)" },
    leftArm: { name: "left-arm-happy", duration: "1.45s" },
    rightArm: { name: "right-arm-happy", duration: "1.45s", delay: "80ms" },
    eyes: { name: "eyes-blink-soft", duration: "3.6s" },
    mouth: { name: "mouth-happy", duration: "1.35s" },
    accessory: { name: "accessory-spark", duration: "1.9s" },
  },
  sleepy: {
    head: { name: "head-sleepy", duration: "7.2s" },
    eyes: { name: "eyes-blink-soft", duration: "8.4s" },
    accessory: { name: "accessory-float", duration: "4.8s" },
  },
  work: {
    head: { name: "head-work", duration: "4.4s" },
    leftArm: { name: "arm-work", duration: "980ms" },
    rightArm: { name: "arm-work", duration: "980ms", delay: "160ms" },
    accessory: { name: "accessory-pulse", duration: "1.8s" },
  },
  feed: {
    mouth: { name: "mouth-feed", duration: "940ms" },
    leftArm: { name: "left-arm-feed", duration: "1.45s" },
    rightArm: { name: "right-arm-feed", duration: "1.45s", delay: "120ms" },
    accessory: { name: "accessory-float", duration: "2.8s" },
  },
};

function getMoodLayers(mood: PetMood): PetLayerDefinition[] {
  const origins = ARM_ORIGINS[mood];
  const headOrigin = HEAD_ORIGINS[mood];
  const motions = LAYER_MOTIONS[mood];

  return [
    {
      id: "body",
      fileName: "body.png",
      zIndex: 30,
      label: "Body",
      transform: { origin: "50% 68%" },
      motion: motions.body,
    },
    {
      id: "leftArm",
      fileName: "left-arm.png",
      zIndex: 42,
      label: "Left arm",
      transform: { origin: origins.left },
      motion: motions.leftArm,
    },
    {
      id: "rightArm",
      fileName: "right-arm.png",
      zIndex: 43,
      label: "Right arm",
      transform: { origin: origins.right },
      motion: motions.rightArm,
    },
    {
      id: "head",
      fileName: "head.png",
      zIndex: 60,
      label: "Head",
      transform: { origin: headOrigin },
      motion: motions.head,
    },
    {
      id: "eyes",
      fileName: "eyes.png",
      zIndex: 70,
      label: "Eyes",
      transform: { origin: "50% 20%" },
      motion: motions.eyes,
    },
    {
      id: "mouth",
      fileName: "mouth.png",
      zIndex: 71,
      label: "Mouth",
      transform: { origin: "50% 30%" },
      motion: motions.mouth,
    },
    {
      id: "accessory",
      fileName: "accessory.png",
      zIndex: 82,
      label: "Mood accessory",
      transform: { origin: "50% 38%" },
      motion: motions.accessory,
    },
  ];
}

export const PET_LAYER_TEMPLATE: PetLayerDefinition[] = [
  {
    id: "hairBack",
    fileName: "hair-back.png",
    zIndex: 20,
    label: "Back hair",
    optional: true,
  },
  {
    id: "body",
    fileName: "body.png",
    zIndex: 30,
    label: "Body",
    optional: true,
  },
  {
    id: "leftArm",
    fileName: "left-arm.png",
    zIndex: 40,
    label: "Left arm",
    optional: true,
    transform: { origin: "58% 28%" },
  },
  {
    id: "rightArm",
    fileName: "right-arm.png",
    zIndex: 41,
    label: "Right arm",
    optional: true,
    transform: { origin: "42% 28%" },
  },
  {
    id: "head",
    fileName: "head.png",
    zIndex: 50,
    label: "Head",
    optional: true,
    transform: { origin: "50% 22%" },
  },
  {
    id: "eyes",
    fileName: "eyes.png",
    zIndex: 60,
    label: "Eyes",
    optional: true,
  },
  {
    id: "mouth",
    fileName: "mouth.png",
    zIndex: 61,
    label: "Mouth",
    optional: true,
  },
  {
    id: "hairFront",
    fileName: "hair-front.png",
    zIndex: 70,
    label: "Front hair",
    optional: true,
  },
  {
    id: "accessory",
    fileName: "accessory.png",
    zIndex: 80,
    label: "Accessory",
    optional: true,
  },
];

export function getPetLayerDefinitions(mood: PetMood, _outfit: Outfit): PetLayerDefinition[] {
  return getMoodLayers(mood);
}

export function getPetLayerCandidates(
  layer: PetLayerDefinition,
  mood: PetMood,
  outfit: Outfit,
): string[] {
  if (layer.useMoodSpriteFallback) {
    return getPetSpriteCandidates(mood, outfit);
  }

  return [
    `/assets/pet/${outfit}/layers/${mood}/${layer.fileName}`,
    `/assets/pet/${outfit}/layers/shared/${layer.fileName}`,
    `/assets/pet/default/layers/${mood}/${layer.fileName}`,
    `/assets/pet/default/layers/shared/${layer.fileName}`,
    `/assets/pet/layers/${mood}/${layer.fileName}`,
    `/assets/pet/layers/shared/${layer.fileName}`,
  ];
}
