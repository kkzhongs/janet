import { useCallback, useEffect, useRef, type MutableRefObject } from "react";
import {
  OUTFIT_LABELS,
  type PetAction,
  type PetIntegrationHooks,
  type Outfit,
  type PetMood,
} from "@/components/DesktopPet/petConfig";
import {
  PET_BUBBLE_LINES,
  PET_CLICK_LINES,
  PET_OUTFIT_ORDER,
} from "@/components/DesktopPet/petLines";
import type { PetReaction } from "@/components/DesktopPet/PetLayeredRenderer";
import type { PetRadialAction } from "@/components/DesktopPet/PetRadialMenu";
import { listenPetEvents } from "./petEventBus";
import { PET_EVENT_LINES } from "./petEventLines";
import { hidePetWindowNow, movePetWindowTo } from "./petBridgeAdapter";
import { isNightTime } from "./petScheduler";
import type { PetRuntimeSnapshot, PetWindowPosition } from "./petTypes";

export const WEATHER_OUTFIT_MAP: Record<string, Outfit> = {
  summer: "bikini",
  summer_hot: "bikini",
  mild: "casual",
  rainy: "casual",
  cloudy: "casual",
  winter: "default",
  default: "default",
};

interface UsePetRuntimeActionsOptions {
  mood: PetMood;
  outfit: Outfit;
  weatherOutfitKey: string;
  baseMoodRef: MutableRefObject<PetMood>;
  manualOverrideRef: MutableRefObject<boolean>;
  menuJustActedRef: MutableRefObject<boolean>;
  hooks?: PetIntegrationHooks;
  buildSnapshot: (mood?: PetMood, outfit?: Outfit, bubble?: string | null) => PetRuntimeSnapshot;
  setBaseMood: (mood: PetMood) => void;
  setOutfit: (outfit: Outfit) => void;
  setScale: (scale: number) => void;
  setPosition: (position: PetWindowPosition) => void;
  showBubble: (text: string, duration?: number) => void;
  flashHappy: (duration?: number) => void;
  playReaction: (reaction: PetReaction, duration?: number) => void;
}

type PetMenuAction = Extract<PetAction, "work" | "feed" | "sleep" | "hide">;

function randomItem<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function usePetRuntimeActions({
  mood,
  outfit,
  weatherOutfitKey,
  baseMoodRef,
  manualOverrideRef,
  menuJustActedRef,
  hooks,
  buildSnapshot,
  setBaseMood,
  setOutfit,
  setScale,
  setPosition,
  showBubble,
  flashHappy,
  playReaction,
}: UsePetRuntimeActionsOptions) {
  const autoRevertTimerRef = useRef<number | null>(null);
  const lastWeatherOutfitKeyRef = useRef(weatherOutfitKey);
  const outfitRef = useRef(outfit);

  useEffect(() => {
    outfitRef.current = outfit;
  }, [outfit]);

  const clearAutoRevert = useCallback(() => {
    if (autoRevertTimerRef.current !== null) {
      window.clearTimeout(autoRevertTimerRef.current);
      autoRevertTimerRef.current = null;
    }
  }, []);

  const scheduleMoodRevert = useCallback((
    expectedMood: PetMood,
    delay: number,
    bubbleText: string,
    bubbleDuration: number,
  ) => {
    autoRevertTimerRef.current = window.setTimeout(() => {
      if (baseMoodRef.current === expectedMood) {
        manualOverrideRef.current = false;
        setBaseMood(isNightTime() ? "sleepy" : "idle");
        showBubble(bubbleText, bubbleDuration);
      }
      autoRevertTimerRef.current = null;
    }, delay);
  }, [baseMoodRef, manualOverrideRef, setBaseMood, showBubble]);

  const handleMenuAction = useCallback(async (action: PetMenuAction) => {
    clearAutoRevert();
    menuJustActedRef.current = true;

    if (action === "hide") {
      hooks?.onAction?.(action, buildSnapshot());
      await hidePetWindowNow();
      return;
    }

    if (action === "work") {
      manualOverrideRef.current = true;
      setBaseMood("work");
      playReaction("task", 1500);
      hooks?.onAction?.(action, buildSnapshot("work"));
      showBubble(PET_BUBBLE_LINES.workStart, 1800);
      scheduleMoodRevert("work", 30000, PET_BUBBLE_LINES.workDone, 1600);
      return;
    }

    if (action === "feed") {
      manualOverrideRef.current = true;
      setBaseMood("feed");
      playReaction("celebrate", 1300);
      hooks?.onAction?.(action, buildSnapshot("feed"));
      showBubble(PET_BUBBLE_LINES.feedStart, 1800);
      scheduleMoodRevert("feed", 20000, PET_BUBBLE_LINES.feedDone, 1400);
      return;
    }

    manualOverrideRef.current = true;
    setBaseMood("sleepy");
    playReaction("notice", 1000);
    hooks?.onAction?.(action, buildSnapshot("sleepy"));
    showBubble(PET_BUBBLE_LINES.sleepStart, 1800);
  }, [
    buildSnapshot,
    clearAutoRevert,
    hooks,
    manualOverrideRef,
    menuJustActedRef,
    scheduleMoodRevert,
    setBaseMood,
    showBubble,
    playReaction,
  ]);

  const handleChangeOutfit = useCallback((nextOutfit: Outfit) => {
    menuJustActedRef.current = true;
    outfitRef.current = nextOutfit;
    setOutfit(nextOutfit);
    playReaction("weather", 1300);
    hooks?.onAction?.("change", buildSnapshot(mood, nextOutfit));
    showBubble(PET_BUBBLE_LINES.outfitChanged(OUTFIT_LABELS[nextOutfit]), 2000);
  }, [buildSnapshot, hooks, menuJustActedRef, mood, playReaction, setOutfit, showBubble]);

  const cycleOutfit = useCallback(() => {
    const currentIndex = Math.max(0, PET_OUTFIT_ORDER.indexOf(outfit));
    const nextOutfit = PET_OUTFIT_ORDER[(currentIndex + 1) % PET_OUTFIT_ORDER.length];
    handleChangeOutfit(nextOutfit);
  }, [handleChangeOutfit, outfit]);

  const handleRadialAction = useCallback((action: PetRadialAction) => {
    menuJustActedRef.current = true;

    if (action === "outfit") {
      cycleOutfit();
      return;
    }

    if (action === "work" || action === "hide") {
      void handleMenuAction(action);
      return;
    }

    if (action === "chat") {
      showBubble(randomItem(PET_CLICK_LINES), 1800);
      flashHappy(1200);
      playReaction("notice", 1200);
      return;
    }

    playReaction("notice", 1000);
    showBubble(PET_BUBBLE_LINES.settingsSoon, 1800);
  }, [cycleOutfit, flashHappy, handleMenuAction, menuJustActedRef, playReaction, showBubble]);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let disposed = false;

    listenPetEvents((event) => {
      if (disposed) return;

      if (event.type === "chat:user_message") {
        showBubble(PET_EVENT_LINES.userMessage, 1600);
        playReaction("notice", 1200);
        flashHappy(1200);
        return;
      }

      if (event.type === "chat:assistant_thinking") {
        manualOverrideRef.current = true;
        setBaseMood("work");
        playReaction("think", 1800);
        showBubble(PET_EVENT_LINES.thinking, 1800);
        return;
      }

      if (event.type === "chat:assistant_done") {
        manualOverrideRef.current = false;
        setBaseMood(isNightTime() ? "sleepy" : "idle");
        playReaction("celebrate", 1300);
        showBubble(PET_EVENT_LINES.done, 1600);
        return;
      }

      if (event.type === "memory:new_memory") {
        showBubble(event.text ? `${PET_EVENT_LINES.remembered} ${event.text}` : PET_EVENT_LINES.remembered, 2200);
        playReaction("remember", 1700);
        flashHappy(1600);
        return;
      }

      if (event.type === "life:mood_changed") {
        manualOverrideRef.current = false;
        setBaseMood(event.mood);
        return;
      }

      if (event.type === "task:started") {
        manualOverrideRef.current = true;
        setBaseMood("work");
        playReaction("task", 1600);
        showBubble(PET_EVENT_LINES.taskStarted(event.title), 2200);
        return;
      }

      if (event.type === "task:done") {
        manualOverrideRef.current = false;
        setBaseMood(isNightTime() ? "sleepy" : "idle");
        playReaction("celebrate", 1500);
        showBubble(PET_EVENT_LINES.taskDone(event.title), 2200);
        flashHappy(1600);
        return;
      }

      if (event.type === "weather:changed") {
        if (lastWeatherOutfitKeyRef.current === event.outfitKey) return;
        lastWeatherOutfitKeyRef.current = event.outfitKey;

        const nextOutfit = WEATHER_OUTFIT_MAP[event.outfitKey] || "default";
        if (nextOutfit === outfitRef.current) return;

        outfitRef.current = nextOutfit;
        setOutfit(nextOutfit);
        playReaction("weather", 1300);
        showBubble(PET_BUBBLE_LINES.weatherChanged(OUTFIT_LABELS[nextOutfit]), 2200);
        return;
      }

      if (event.type === "pet:set_mood") {
        manualOverrideRef.current = true;
        setBaseMood(event.mood);
        playReaction("notice", 1000);
        if (event.bubble) showBubble(event.bubble, 2200);
        return;
      }

      if (event.type === "pet:set_outfit") {
        outfitRef.current = event.outfit;
        setOutfit(event.outfit);
        playReaction("weather", 1300);
        showBubble(event.bubble ?? PET_BUBBLE_LINES.outfitChanged(OUTFIT_LABELS[event.outfit]), 2200);
        return;
      }

      if (event.type === "pet:set_scale") {
        setScale(event.scale);
        playReaction("notice", 1000);
        if (event.bubble) showBubble(event.bubble, 2200);
        return;
      }

      if (event.type === "pet:set_position") {
        setPosition(event.position);
        playReaction("notice", 1000);
        movePetWindowTo(event.position).catch((error) => {
          console.error("[Pet] set position event failed", error);
        });
        if (event.bubble) showBubble(event.bubble, 2200);
        return;
      }

      if (event.type === "pet:say") {
        playReaction("notice", 1000);
        showBubble(event.text, event.duration);
      }
    }).then((dispose) => {
      if (disposed) {
        dispose();
      } else {
        unlisten = dispose;
      }
    }).catch((error) => {
      console.error("[Pet] listenPetEvents failed", error);
    });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [
    flashHappy,
    manualOverrideRef,
    playReaction,
    setBaseMood,
    setOutfit,
    setPosition,
    setScale,
    showBubble,
  ]);

  useEffect(() => {
    if (lastWeatherOutfitKeyRef.current === weatherOutfitKey) return;
    lastWeatherOutfitKeyRef.current = weatherOutfitKey;

    const targetOutfit = WEATHER_OUTFIT_MAP[weatherOutfitKey] || "default";
    if (targetOutfit === outfitRef.current) return;

    outfitRef.current = targetOutfit;
    setOutfit(targetOutfit);
    playReaction("weather", 1300);
    showBubble(PET_BUBBLE_LINES.weatherChanged(OUTFIT_LABELS[targetOutfit] || targetOutfit), 2400);
  }, [playReaction, setOutfit, showBubble, weatherOutfitKey]);

  useEffect(() => clearAutoRevert, [clearAutoRevert]);

  return {
    handleMenuAction,
    handleChangeOutfit,
    handleRadialAction,
  };
}
