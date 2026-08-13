import type { Outfit, PetMood } from "@/components/DesktopPet/petConfig";

export interface PetWindowPosition {
  x: number;
  y: number;
}

export type PetRuntimeEvent =
  | { type: "chat:user_message" }
  | { type: "chat:assistant_thinking" }
  | { type: "chat:assistant_done" }
  | { type: "memory:new_memory"; text?: string }
  | { type: "life:mood_changed"; mood: PetMood }
  | { type: "task:started"; title?: string }
  | { type: "task:done"; title?: string }
  | { type: "weather:changed"; outfitKey: string }
  | { type: "pet:set_mood"; mood: PetMood; bubble?: string }
  | { type: "pet:set_outfit"; outfit: Outfit; bubble?: string }
  | { type: "pet:set_scale"; scale: number; bubble?: string }
  | { type: "pet:set_position"; position: PetWindowPosition; bubble?: string }
  | { type: "pet:say"; text: string; duration?: number };

export interface PetRuntimeSnapshot {
  mood: PetMood;
  outfit: Outfit;
  bubble: string | null;
  scale: number;
  position: PetWindowPosition | null;
  lastInteractionAt: number;
}
