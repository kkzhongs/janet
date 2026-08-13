import { useCallback, useEffect, useRef, useState } from "react";
import type { AnimationName, PetMood } from "./petConfig";
import { PET_IDLE_LINES } from "./petLines";

export type { AnimationName } from "./petConfig";

export type IdleAnimationType = AnimationName | "bubble";

interface UsePetIdleAnimationsOptions {
  mood: PetMood;
  showBubble: (text: string, duration?: number) => void;
}

interface IdleAnimOutput {
  currentAnim: IdleAnimationType | null;
  stopAnimation: () => void;
}

function pickRandomAnimation(): IdleAnimationType {
  const r = Math.random();
  if (r < 0.5) return "blink";
  if (r < 0.7) return "bubble";
  if (r < 0.85) return "stretch";
  return "look";
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function randomItem<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function usePetIdleAnimations({ mood, showBubble }: UsePetIdleAnimationsOptions): IdleAnimOutput {
  const timerRef = useRef<number | null>(null);
  const endTimerRef = useRef<number | null>(null);
  const stoppedRef = useRef(false);
  const [currentAnim, setCurrentAnim] = useState<IdleAnimationType | null>(null);

  const clearAllTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (endTimerRef.current !== null) {
      window.clearTimeout(endTimerRef.current);
      endTimerRef.current = null;
    }
  }, []);

  const stopAnimation = useCallback(() => {
    clearAllTimers();
    setCurrentAnim(null);
  }, [clearAllTimers]);

  const scheduleNext = useCallback(() => {
    if (stoppedRef.current) return;
    clearAllTimers();

    timerRef.current = window.setTimeout(() => {
      if (stoppedRef.current) return;

      const anim = pickRandomAnimation();
      setCurrentAnim(anim);

      if (anim === "bubble") {
        showBubble(randomItem(PET_IDLE_LINES), 2200);
      }

      const duration = anim === "blink" ? 300 : anim === "stretch" ? 1800 : anim === "look" ? 2400 : 2500;
      endTimerRef.current = window.setTimeout(() => {
        setCurrentAnim(null);
        scheduleNext();
      }, duration);
    }, randomBetween(5000, 15000));
  }, [clearAllTimers, showBubble]);

  useEffect(() => {
    if (mood !== "idle") {
      stoppedRef.current = true;
      stopAnimation();
      return;
    }

    stoppedRef.current = false;
    scheduleNext();

    return () => {
      stoppedRef.current = true;
      clearAllTimers();
    };
  }, [clearAllTimers, mood, scheduleNext, stopAnimation]);

  return { currentAnim, stopAnimation };
}
