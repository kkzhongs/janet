import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PetBubble from "./PetBubble";
import PetContextMenu from "./PetContextMenu";
import {
  type Outfit,
  type PetAction,
  type PetIntegrationHooks,
  type PetMood,
  type PetState,
  getPetSpriteCandidates,
  getPetSpriteSlot,
  getPetSpritePath,
} from "./petConfig";
import {
  closeDesktopPetWindow,
  getPetWindowPosition,
  hidePetWindow,
  focusMainWindow,
} from "@/services/petBridge";

const AUTONOMOUS_LINES = [
  "老板，我在这里。",
  "等你把 2D 图给我，我就能换上新皮肤了。",
  "你先忙，我自己待一会儿也行。",
  "记得喝水。",
];

interface PetAppProps {
  hooks?: PetIntegrationHooks;
  currentState?: PetState;
}

function isNightTime(): boolean {
  const hour = new Date().getHours();
  return hour >= 23 || hour < 7;
}

export default function PetApp({ hooks, currentState = "idle" }: PetAppProps) {
  const isDev = import.meta.env.DEV;
  const [bubble, setBubble] = useState<string | null>(null);
  const [mood, setMood] = useState<PetMood>("idle");
  const [outfit, setOutfit] = useState<Outfit>("default");
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef({ startX: 0, startY: 0, winX: 0, winY: 0, moved: false });
  const bubbleTimerRef = useRef<number | null>(null);
  const baseMoodRef = useRef<PetMood>("idle");
  const happyTimerRef = useRef<number | null>(null);
  const autoRevertTimerRef = useRef<number | null>(null);
  const manualOverrideRef = useRef(false);
  const menuJustActedRef = useRef(false);

  const setBaseMood = useCallback((next: PetMood) => {
    baseMoodRef.current = next;
    setMood(next);
  }, []);

  const clearHappyTimer = useCallback(() => {
    if (happyTimerRef.current !== null) {
      window.clearTimeout(happyTimerRef.current);
      happyTimerRef.current = null;
    }
  }, []);

  const clearAutoRevert = useCallback(() => {
    if (autoRevertTimerRef.current !== null) {
      window.clearTimeout(autoRevertTimerRef.current);
      autoRevertTimerRef.current = null;
    }
  }, []);

  const flashHappy = useCallback(() => {
    clearHappyTimer();
    setMood("happy");
    happyTimerRef.current = window.setTimeout(() => {
      setMood(baseMoodRef.current);
      happyTimerRef.current = null;
    }, 800);
  }, [clearHappyTimer]);

  const buildSnapshot = useCallback(
    (nextMood = mood, nextOutfit = outfit, nextBubble = bubble) => ({
      mood: nextMood,
      outfit: nextOutfit,
      bubble: nextBubble,
    }),
    [bubble, mood, outfit],
  );

  const showBubble = useCallback((text: string, duration = 2400) => {
    setBubble(text);
    if (bubbleTimerRef.current) {
      window.clearTimeout(bubbleTimerRef.current);
    }
    bubbleTimerRef.current = window.setTimeout(() => {
      setBubble(null);
      bubbleTimerRef.current = null;
    }, duration);
  }, []);

  useEffect(() => {
    hooks?.onReady?.(buildSnapshot());
  }, [buildSnapshot, hooks]);

  useEffect(() => {
    hooks?.onMoodChange?.(buildSnapshot());
  }, [buildSnapshot, hooks, mood, outfit, bubble]);

  useEffect(() => {
    if (isNightTime()) {
      setBaseMood("sleepy");
      showBubble("我先陪你安静待着。", 2600);
      manualOverrideRef.current = false;
    }

    const interval = window.setInterval(() => {
      if (dragging) return;

      if (isNightTime()) {
        if (baseMoodRef.current !== "sleepy") {
          setBaseMood("sleepy");
          showBubble("好困，不过我还在。", 2400);
          manualOverrideRef.current = false;
        }
      } else if (!manualOverrideRef.current && baseMoodRef.current === "sleepy") {
        setBaseMood("idle");
        showBubble("睡醒了。", 1800);
      } else if (!manualOverrideRef.current && baseMoodRef.current === "idle") {
        showBubble(
          AUTONOMOUS_LINES[Math.floor(Math.random() * AUTONOMOUS_LINES.length)],
          2400,
        );
      }
    }, 18000);

    return () => {
      window.clearInterval(interval);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      clearHappyTimer();
      clearAutoRevert();
    };
  }, [dragging, setBaseMood, showBubble, clearHappyTimer, clearAutoRevert]);

  const rafRef = useRef<number | null>(null);
  const invokeRef = useRef<((cmd: string, args?: Record<string, unknown>) => Promise<unknown>) | null>(null);
  const draggingRef = useRef(false);

  const startRafLoop = useCallback(() => {
    if (rafRef.current !== null) return;
    const tick = () => {
      if (!draggingRef.current || !invokeRef.current) {
        rafRef.current = null;
        return;
      }
      void invokeRef.current("set_pet_position", {
        x: dragRef.current.winX,
        y: dragRef.current.winY,
      });
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
  }, []);

  const onPointerDown = useCallback(async (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    if (!invokeRef.current) {
      const core = await import("@tauri-apps/api/core");
      invokeRef.current = core.invoke;
    }
    const pos = await getPetWindowPosition();
    draggingRef.current = false;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      winX: pos.x,
      winY: pos.y,
      moved: false,
    };
    setDragging(false);
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.buttons & 1) !== 1) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;

    if (!dragRef.current.moved && Math.abs(dx) < 2 && Math.abs(dy) < 2) {
      return;
    }

    if (!dragRef.current.moved) {
      dragRef.current.moved = true;
      setDragging(true);
      draggingRef.current = true;
      startRafLoop();
    }

    dragRef.current.winX = dragRef.current.winX + e.movementX;
    dragRef.current.winY = dragRef.current.winY + e.movementY;
  }, [startRafLoop]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const onPointerUp = useCallback(async (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (menuJustActedRef.current) {
      menuJustActedRef.current = false;
      return;
    }

    if (dragRef.current.moved) {
      if (invokeRef.current) {
        await invokeRef.current("set_pet_position", {
          x: dragRef.current.winX,
          y: dragRef.current.winY,
        });
      }
      setDragging(false);
      manualOverrideRef.current = false;
      setBaseMood(isNightTime() ? "sleepy" : "idle");
      showBubble("放这儿也行。", 1600);
      return;
    }

    flashHappy();
    try {
      await focusMainWindow();
    } catch (err) {
      console.error("[Pet] focusMainWindow failed", err);
    }
  }, [flashHappy, setBaseMood]);

  const onContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY });
  }, []);

  const handleMenuAction = useCallback(async (action: PetAction) => {
    clearAutoRevert();
    menuJustActedRef.current = true;

    if (action === "hide") {
      hooks?.onAction?.(action, buildSnapshot());
      await hidePetWindow();
      return;
    }

    if (action === "change") {
      const nextOutfit = outfit === "default"
        ? "casual"
        : outfit === "casual"
          ? "sport"
          : outfit === "sport"
            ? "pajamas"
            : "default";
      setOutfit(nextOutfit);
      hooks?.onAction?.(action, buildSnapshot(mood, nextOutfit));
      showBubble("先给你看占位换装，之后替换成真素材。", 2200);
      return;
    }

    if (action === "work") {
      manualOverrideRef.current = true;
      setBaseMood("work");
      hooks?.onAction?.(action, buildSnapshot("work"));
      showBubble("进入工作模式。", 1800);
      autoRevertTimerRef.current = window.setTimeout(() => {
        if (baseMoodRef.current === "work") {
          manualOverrideRef.current = false;
          setBaseMood(isNightTime() ? "sleepy" : "idle");
          showBubble("忙完了。", 1600);
        }
        autoRevertTimerRef.current = null;
      }, 30000);
      return;
    }

    if (action === "feed") {
      manualOverrideRef.current = true;
      setBaseMood("feed");
      hooks?.onAction?.(action, buildSnapshot("feed"));
      showBubble("好，吃口东西再陪你。", 1800);
      autoRevertTimerRef.current = window.setTimeout(() => {
        if (baseMoodRef.current === "feed") {
          manualOverrideRef.current = false;
          setBaseMood(isNightTime() ? "sleepy" : "idle");
          showBubble("我好了。", 1400);
        }
        autoRevertTimerRef.current = null;
      }, 20000);
      return;
    }

    manualOverrideRef.current = true;
    setBaseMood("sleepy");
    hooks?.onAction?.(action, buildSnapshot("sleepy"));
    showBubble("那我先打个盹。", 1800);
  }, [buildSnapshot, hooks, mood, outfit, showBubble, setBaseMood, clearAutoRevert]);

  const currentSprite = useMemo(() => getPetSpriteSlot(mood), [mood]);
  const currentSpritePath = useMemo(() => getPetSpritePath(mood), [mood]);
  const spriteCandidates = useMemo(() => getPetSpriteCandidates(mood), [mood]);
  const [spriteIndex, setSpriteIndex] = useState(0);

  useEffect(() => {
    setSpriteIndex(0);
  }, [mood]);

  const activeSpriteSrc = spriteCandidates[spriteIndex] ?? null;

  return (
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
        onMouseEnter={(e) => { (e.target as HTMLElement).style.opacity = "1"; }}
        onMouseLeave={(e) => { (e.target as HTMLElement).style.opacity = "0.5"; }}
        title="隐藏桌宠"
      >
        ×
      </button>

      {isDev && (
        <div
          style={{
            position: "absolute",
            top: 12,
            left: 12,
            zIndex: 55,
            borderRadius: 10,
            padding: "6px 8px",
            background: "rgba(15,23,42,0.72)",
            color: "#fff",
            fontSize: 11,
            lineHeight: 1.4,
            pointerEvents: "none",
            display: "none",
          }}
        >
          Janet Pet
          <br />
          mood: {mood} | state: {currentState}
        </div>
      )}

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
          onPointerLeave={() => {}}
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

          <div>
            {activeSpriteSrc ? (
              <img
                src={activeSpriteSrc}
                alt={currentSprite.label}
                draggable={false}
                onError={() => {
                  setSpriteIndex((prev) => {
                    if (prev >= spriteCandidates.length - 1) return prev;
                    return prev + 1;
                  });
                }}
                style={{
                  maxWidth: 300,
                  maxHeight: 420,
                  objectFit: "contain",
                  filter: "drop-shadow(0 4px 8px rgba(0,0,0,0.2))",
                }}
              />
            ) : (
              <div
                style={{
                  width: 240,
                  height: 320,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 26,
                  border: "2px dashed rgba(168,181,208,0.55)",
                  background: "rgba(15,23,42,0.78)",
                  backdropFilter: "blur(6px)",
                  padding: 16,
                  textAlign: "center",
                  color: "#e2e8f0",
                  fontSize: 13,
                  lineHeight: 1.5,
                  pointerEvents: "auto",
                }}
              >
                <div
                  style={{
                    width: 130,
                    height: 130,
                    borderRadius: "50%",
                    background: "linear-gradient(180deg, #ffd4a8, #ffb97a)",
                    border: "2px solid rgba(255,255,255,0.35)",
                    marginBottom: 14,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 30,
                    fontWeight: 700,
                    color: "#1e293b",
                    boxShadow: "0 4px 16px rgba(0,0,0,0.25)",
                  }}
                >
                  {mood === "happy" ? "^_^" : mood === "sleepy" ? "-_-" : mood === "work" ? "•_•" : mood === "feed" ? "◕‿◕" : "•ᴗ•"}
                </div>
                <div>把透明底角色图放到</div>
                <div style={{ fontSize: 10, opacity: 0.7 }}>{currentSpritePath}</div>
                <div style={{ marginTop: 4 }}>当前: {currentSprite.label}</div>
              </div>
            )}
          </div>
        </div>
      </div>

      {menu && (
        <PetContextMenu
          x={menu.x}
          y={menu.y}
          onAction={handleMenuAction}
          onClose={() => setMenu(null)}
        />
      )}


    </div>
  );
}
