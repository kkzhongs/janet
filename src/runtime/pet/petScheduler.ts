import { useEffect, type MutableRefObject } from "react";
import type { PetMood } from "@/components/DesktopPet/petConfig";
import { PET_AUTONOMOUS_LINES, PET_BUBBLE_LINES } from "@/components/DesktopPet/petLines";

interface UsePetSchedulerOptions {
  dragging: boolean;
  baseMoodRef: MutableRefObject<PetMood>;
  manualOverrideRef: MutableRefObject<boolean>;
  setBaseMood: (mood: PetMood) => void;
  showBubble: (text: string, duration?: number) => void;
}

export function isNightTime(): boolean {
  const hour = new Date().getHours();
  return hour >= 23 || hour < 7;
}

function randomItem<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function usePetScheduler({
  dragging,
  baseMoodRef,
  manualOverrideRef,
  setBaseMood,
  showBubble,
}: UsePetSchedulerOptions) {
  useEffect(() => {
    if (isNightTime()) {
      setBaseMood("sleepy");
      showBubble(PET_BUBBLE_LINES.nightStart, 2600);
      manualOverrideRef.current = false;
    }

    const interval = window.setInterval(() => {
      if (dragging) return;

      if (isNightTime()) {
        if (baseMoodRef.current !== "sleepy") {
          setBaseMood("sleepy");
          showBubble(PET_BUBBLE_LINES.nightStillHere, 2400);
          manualOverrideRef.current = false;
        }
        return;
      }

      if (!manualOverrideRef.current && baseMoodRef.current === "sleepy") {
        setBaseMood("idle");
        showBubble(PET_BUBBLE_LINES.wakeUp, 1800);
        return;
      }

      if (!manualOverrideRef.current && baseMoodRef.current === "idle") {
        showBubble(randomItem(PET_AUTONOMOUS_LINES), 2400);
      }
    }, 18000);

    return () => window.clearInterval(interval);
  }, [baseMoodRef, dragging, manualOverrideRef, setBaseMood, showBubble]);
}
