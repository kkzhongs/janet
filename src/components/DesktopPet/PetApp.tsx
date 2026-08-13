import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PetBubble from "./PetBubble";
import PetContextMenu from "./PetContextMenu";
import PetHeartParticles from "./PetHeartParticles";
import PetLayeredRenderer, { type PetReaction } from "./PetLayeredRenderer";
import PetRadialMenu, { type PetRadialAction } from "./PetRadialMenu";
import PetSettingsPanel from "./PetSettingsPanel";
import { usePetIdleAnimations } from "./usePetIdleAnimations";
import {
  getPetSpriteSlot,
  type PetIntegrationHooks,
  type PetMood,
} from "./petConfig";
import { PET_BUBBLE_LINES, PET_CLICK_LINES } from "./petLines";
import { closeDesktopPetWindow } from "@/services/petBridge";
import { useWeatherStore } from "@/stores/weatherStore";
import { usePetStore } from "@/runtime/pet/petStore";
import { usePetScheduler } from "@/runtime/pet/petScheduler";
import { usePetMotion } from "@/runtime/pet/petMotion";
import { usePetRuntimeActions } from "@/runtime/pet/petActions";
import {
  clampPetPositionToBounds,
  getCurrentPetBounds,
  movePetHome,
  movePetWindowTo,
  restorePetWindowPosition,
} from "@/runtime/pet/petBridgeAdapter";

interface PetAppProps {
  hooks?: PetIntegrationHooks;
}

function randomItem<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export default function PetApp({ hooks }: PetAppProps) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [radialMenu, setRadialMenu] = useState<{ x: number; y: number } | null>(null);
  const [settingsPanel, setSettingsPanel] = useState<{ x: number; y: number } | null>(null);
  const [hearts, setHearts] = useState({ x: 0, y: 0, spawn: false });
  const [reaction, setReaction] = useState<PetReaction | null>(null);

  const bubble = usePetStore((s) => s.bubble);
  const mood = usePetStore((s) => s.mood);
  const outfit = usePetStore((s) => s.outfit);
  const scale = usePetStore((s) => s.scale);
  const savedPosition = usePetStore((s) => s.position);
  const setPetBubble = usePetStore((s) => s.setBubble);
  const setPetMood = usePetStore((s) => s.setMood);
  const setPetOutfit = usePetStore((s) => s.setOutfit);
  const setPetPosition = usePetStore((s) => s.setPosition);
  const setPetScale = usePetStore((s) => s.setScale);
  const markPetInteraction = usePetStore((s) => s.markInteraction);

  const weatherOutfitKey = useWeatherStore((s) => s.getOutfitKey());

  const baseMoodRef = useRef<PetMood>("idle");
  const bubbleTimerRef = useRef<number | null>(null);
  const happyTimerRef = useRef<number | null>(null);
  const reactionTimerRef = useRef<number | null>(null);
  const manualOverrideRef = useRef(false);
  const menuJustActedRef = useRef(false);

  const currentSprite = useMemo(() => getPetSpriteSlot(mood), [mood]);

  const buildSnapshot = useCallback(
    (nextMood = mood, nextOutfit = outfit, nextBubble = bubble) => ({
      mood: nextMood,
      outfit: nextOutfit,
      bubble: nextBubble,
      scale,
      position: savedPosition,
      lastInteractionAt: usePetStore.getState().lastInteractionAt,
    }),
    [bubble, mood, outfit, savedPosition, scale],
  );

  const showBubble = useCallback((text: string, duration = 2400) => {
    setPetBubble(text);
    markPetInteraction();
    if (bubbleTimerRef.current !== null) {
      window.clearTimeout(bubbleTimerRef.current);
    }
    bubbleTimerRef.current = window.setTimeout(() => {
      setPetBubble(null);
      bubbleTimerRef.current = null;
    }, duration);
  }, [markPetInteraction, setPetBubble]);

  const setBaseMood = useCallback((next: PetMood) => {
    baseMoodRef.current = next;
    setPetMood(next);
  }, [setPetMood]);

  const clearHappyTimer = useCallback(() => {
    if (happyTimerRef.current !== null) {
      window.clearTimeout(happyTimerRef.current);
      happyTimerRef.current = null;
    }
  }, []);

  const flashHappy = useCallback((duration = 800) => {
    clearHappyTimer();
    setPetMood("happy");
    happyTimerRef.current = window.setTimeout(() => {
      setPetMood(baseMoodRef.current);
      happyTimerRef.current = null;
    }, duration);
  }, [clearHappyTimer, setPetMood]);

  const clearReactionTimer = useCallback(() => {
    if (reactionTimerRef.current !== null) {
      window.clearTimeout(reactionTimerRef.current);
      reactionTimerRef.current = null;
    }
  }, []);

  const playReaction = useCallback((nextReaction: PetReaction, duration = 1200) => {
    clearReactionTimer();
    setReaction(nextReaction);
    reactionTimerRef.current = window.setTimeout(() => {
      setReaction(null);
      reactionTimerRef.current = null;
    }, duration);
  }, [clearReactionTimer]);

  useEffect(() => {
    hooks?.onReady?.(buildSnapshot());
  }, [buildSnapshot, hooks]);

  useEffect(() => {
    hooks?.onMoodChange?.(buildSnapshot());
  }, [buildSnapshot, hooks]);

  useEffect(() => {
    if (!savedPosition) return;
    restorePetWindowPosition(savedPosition).catch((error) => {
      console.error("[Pet] restore saved position failed", error);
    });
  }, []);

  const {
    handleMenuAction,
    handleChangeOutfit,
    handleRadialAction,
  } = usePetRuntimeActions({
    mood,
    outfit,
    weatherOutfitKey,
    baseMoodRef,
    manualOverrideRef,
    menuJustActedRef,
    hooks,
    buildSnapshot,
    setBaseMood,
    setOutfit: setPetOutfit,
    setScale: setPetScale,
    setPosition: setPetPosition,
    showBubble,
    flashHappy,
    playReaction,
  });

  const {
    dragging,
    onPointerDown,
    onPointerMove,
    onPointerUp,
  } = usePetMotion({
    baseMoodRef,
    manualOverrideRef,
    menuJustActedRef,
    setBaseMood,
    setMood: setPetMood,
    setPosition: setPetPosition,
    showBubble,
    onSingleClick: () => {
      showBubble(randomItem(PET_CLICK_LINES), 2600);
      flashHappy(2000);
      playReaction("notice", 1200);
    },
    onDoubleClick: (e) => {
      setHearts({ x: e.clientX, y: e.clientY, spawn: true });
      flashHappy(3000);
      playReaction("celebrate", 1400);
    },
    onLongPress: ({ clientX, clientY }) => {
      setMenu(null);
      setSettingsPanel(null);
      setRadialMenu({ x: clientX, y: clientY });
    },
  });

  usePetScheduler({
    dragging,
    baseMoodRef,
    manualOverrideRef,
    setBaseMood,
    showBubble,
  });

  const { currentAnim } = usePetIdleAnimations({
    mood: dragging ? "sleepy" : mood,
    showBubble,
  });

  const onContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    setSettingsPanel(null);
    setRadialMenu(null);
    setMenu({ x: e.clientX, y: e.clientY });
  }, []);

  const handleRadialSelect = useCallback((action: PetRadialAction) => {
    setRadialMenu(null);
    if (action === "settings" && radialMenu) {
      menuJustActedRef.current = true;
      setSettingsPanel(radialMenu);
      return;
    }
    handleRadialAction(action);
  }, [handleRadialAction, radialMenu]);

  const keepPetInsideBounds = useCallback((nextScale: number) => {
    if (!savedPosition) return;

    getCurrentPetBounds().then((bounds) => {
      const nextPosition = clampPetPositionToBounds(savedPosition, nextScale, bounds);
      if (nextPosition.x === savedPosition.x && nextPosition.y === savedPosition.y) return;
      setPetPosition(nextPosition);
      return movePetWindowTo(nextPosition);
    }).catch((error) => {
      console.error("[Pet] clamp position failed", error);
    });
  }, [savedPosition, setPetPosition]);

  const handleScaleChange = useCallback((nextScale: number) => {
    setPetScale(nextScale);
    keepPetInsideBounds(nextScale);
    showBubble(PET_BUBBLE_LINES.scaleChanged(Math.round(nextScale * 100)), 1200);
  }, [keepPetInsideBounds, setPetScale, showBubble]);

  const handleResetScale = useCallback(() => {
    setPetScale(1);
    keepPetInsideBounds(1);
    showBubble(PET_BUBBLE_LINES.scaleReset, 1400);
  }, [keepPetInsideBounds, setPetScale, showBubble]);

  const handleMoveHome = useCallback(() => {
    movePetHome(scale).then((position) => {
      setPetPosition(position);
      showBubble(PET_BUBBLE_LINES.positionReset, 1400);
    }).catch((error) => {
      console.error("[Pet] move home failed", error);
    });
  }, [scale, setPetPosition, showBubble]);

  useEffect(() => {
    return () => {
      if (bubbleTimerRef.current !== null) {
        window.clearTimeout(bubbleTimerRef.current);
      }
      clearHappyTimer();
      clearReactionTimer();
    };
  }, [clearHappyTimer, clearReactionTimer]);

  return (
    <>
      <div
        onContextMenu={onContextMenu}
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          overflow: "hidden",
          background: "transparent",
          pointerEvents: "none",
          userSelect: "none",
        }}
      >
        <button
          type="button"
          onClick={async (e) => {
            e.stopPropagation();
            try {
              await closeDesktopPetWindow();
            } catch (error) {
              console.error("[Pet] closeDesktopPetWindow failed", error);
              window.close();
            }
          }}
          style={{
            position: "absolute",
            top: 10,
            right: 10,
            zIndex: 60,
            width: 28,
            height: 28,
            borderRadius: 999,
            border: "1px solid rgba(148,163,184,0.4)",
            background: "rgba(15,23,42,0.72)",
            color: "#fff",
            fontSize: 16,
            lineHeight: "26px",
            textAlign: "center",
            cursor: "pointer",
            opacity: 0.5,
            transition: "opacity 0.2s",
            pointerEvents: "auto",
          }}
          onMouseEnter={(e) => { e.currentTarget.style.opacity = "1"; }}
          onMouseLeave={(e) => { e.currentTarget.style.opacity = "0.5"; }}
          title="隐藏桌宠"
        >
          x
        </button>

        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
            paddingBottom: 16,
            pointerEvents: "none",
          }}
        >
          <div
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            style={{
              position: "relative",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              pointerEvents: "auto",
              cursor: dragging ? "grabbing" : "grab",
            }}
          >
            <PetBubble text={bubble} />
            <PetLayeredRenderer
              mood={mood}
              outfit={outfit}
              dragging={dragging}
              idleAnimation={currentAnim}
              reaction={reaction}
              scale={scale}
              alt={currentSprite.label}
            />
          </div>
        </div>

        {menu && (
          <PetContextMenu
            x={menu.x}
            y={menu.y}
            onAction={handleMenuAction}
            onChangeOutfit={handleChangeOutfit}
            onClose={() => setMenu(null)}
          />
        )}

        {radialMenu && (
          <PetRadialMenu
            x={radialMenu.x}
            y={radialMenu.y}
            onSelect={handleRadialSelect}
            onClose={() => setRadialMenu(null)}
          />
        )}

        {settingsPanel && (
          <PetSettingsPanel
            x={settingsPanel.x}
            y={settingsPanel.y}
            scale={scale}
            onScaleChange={handleScaleChange}
            onResetScale={handleResetScale}
            onMoveHome={handleMoveHome}
            onClose={() => setSettingsPanel(null)}
          />
        )}
      </div>

      <PetHeartParticles
        spawn={hearts.spawn}
        x={hearts.x - 12}
        y={hearts.y - 20}
        onDone={() => setHearts((prev) => ({ ...prev, spawn: false }))}
      />
    </>
  );
}
