import { useCallback, useEffect, useRef, useState } from "react";
import type { PetMood, AnimationName } from "./petConfig";

export type { AnimationName } from "./petConfig";

export type IdleAnimationType = AnimationName | "bubble";

interface UsePetIdleAnimationsOptions {
  mood: PetMood;
  showBubble: (text: string, duration?: number) => void;
}

interface IdleAnimOutput {
  /** 当前播放的动画名（blink/stretch/look/bubble），null 表示无动画 */
  currentAnim: IdleAnimationType | null;
  /** 强制停止当前动画 */
  stopAnimation: () => void;
}

const IDLE_WORDS = [
  "...",
  "嗯？",
  "好安静啊",
  "有点无聊",
  "你在干嘛呢",
];

/**
 * 概率分配：眨眼 50%、台词 20%、伸懒腰 15%、转头 15%
 */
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

export function usePetIdleAnimations({ mood, showBubble }: UsePetIdleAnimationsOptions): IdleAnimOutput {
  const timerRef = useRef<number | null>(null);
  const endTimerRef = useRef<number | null>(null);
  const [currentAnim, setCurrentAnim] = useState<IdleAnimationType | null>(null);
  const stoppedRef = useRef(false);
  const currentAnimRef = useRef<IdleAnimationType | null>(null);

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
    currentAnimRef.current = null;
  }, [clearAllTimers]);

  const scheduleNext = useCallback(() => {
    if (stoppedRef.current) return;
    clearAllTimers();
    const delay = randomBetween(5000, 15000);
    timerRef.current = window.setTimeout(() => {
      if (stoppedRef.current) return;
      const anim = pickRandomAnimation();
      currentAnimRef.current = anim;
      setCurrentAnim(anim);

      switch (anim) {
        case "blink":
          endTimerRef.current = window.setTimeout(() => {
            setCurrentAnim(null);
            currentAnimRef.current = null;
            scheduleNext();
          }, 300);
          break;

        case "stretch":
          endTimerRef.current = window.setTimeout(() => {
            setCurrentAnim(null);
            currentAnimRef.current = null;
            scheduleNext();
          }, 1800);
          break;

        case "look":
          endTimerRef.current = window.setTimeout(() => {
            setCurrentAnim(null);
            currentAnimRef.current = null;
            scheduleNext();
          }, 2400);
          break;

        case "bubble":
          showBubble(IDLE_WORDS[Math.floor(Math.random() * IDLE_WORDS.length)], 2200);
          endTimerRef.current = window.setTimeout(() => {
            setCurrentAnim(null);
            currentAnimRef.current = null;
            scheduleNext();
          }, 2500);
          break;
      }
    }, delay);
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
  }, [mood, scheduleNext, stopAnimation, clearAllTimers]);

  return { currentAnim, stopAnimation };
}