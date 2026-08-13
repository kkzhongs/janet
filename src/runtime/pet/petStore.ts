import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Outfit, PetMood } from "@/components/DesktopPet/petConfig";
import type { PetWindowPosition } from "./petTypes";

interface PetStoreState {
  mood: PetMood;
  outfit: Outfit;
  bubble: string | null;
  scale: number;
  position: PetWindowPosition | null;
  lastInteractionAt: number;
  setMood: (mood: PetMood) => void;
  setOutfit: (outfit: Outfit) => void;
  setBubble: (bubble: string | null) => void;
  setScale: (scale: number) => void;
  setPosition: (position: PetWindowPosition | null) => void;
  markInteraction: () => void;
}

export const usePetStore = create<PetStoreState>()(
  persist(
    (set) => ({
      mood: "idle",
      outfit: "default",
      bubble: null,
      scale: 1,
      position: null,
      lastInteractionAt: Date.now(),
      setMood: (mood) => set({ mood }),
      setOutfit: (outfit) => set({ outfit }),
      setBubble: (bubble) => set({ bubble }),
      setScale: (scale) => set({ scale: Math.min(1.4, Math.max(0.7, scale)) }),
      setPosition: (position) => set({ position }),
      markInteraction: () => set({ lastInteractionAt: Date.now() }),
    }),
    {
      name: "janet-pet-runtime",
      partialize: (state) => ({
        outfit: state.outfit,
        scale: state.scale,
        position: state.position,
        lastInteractionAt: state.lastInteractionAt,
      }),
    },
  ),
);
