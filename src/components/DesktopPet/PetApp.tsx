import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PetBubble from "./PetBubble";
import PetContextMenu from "./PetContextMenu";
import PetHeartParticles from "./PetHeartParticles";
import {
  OUTFIT_LABELS,
  type Outfit,
  type PetIntegrationHooks,
  type PetMood,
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
import { useWeatherStore } from "@/stores/weatherStore";

const WEATHER_OUTFIT_MAP: Record<string, Outfit> = {
  summer: "bikini",
  summer_hot: "bikini",
  mild: "casual",
  rainy: "casual",
  cloudy: "casual",
  winter: "default",
  default: "default",
};

const AUTONOMOUS_LINES = [
  "老板，我在这里。",
  "等你把 2D 图给我，我就能换上新皮肤了。",
  "你先忙，我自己待一会儿也行。",
  "记得喝水。",
];

interface PetAppProps {
  hooks?: PetIntegrationHooks;
}

function isNightTime(): boolean {
  const hour = new Date().getHours();
  return hour >= 23 || hour < 7;
}

// ---- 模块一：单击话术池 ----
const CLICK_LINES = [
  "怎么啦？",
  "我在这里哦",
  "今天也要加油",
  "点我有什么事吗",
];

export default function PetApp({ hooks }: PetAppProps) {
  const [bubble, setBubble] = useState<string | null>(null);
  const [mood, setMood] = useState<PetMood>("idle");
  const [outfit, setOutfit] = useState<Outfit>("default");
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const weatherOutfitKey = useWeatherStore((s) => s.getOutfitKey());

  // ---- 模块一状态 ----
  const [hearts, setHearts] = useState<{ x: number; y: number; spawn: boolean }>({ x: 0, y: 0, spawn: false });
  const clickCountRef = useRef(0);
  const clickTimerRef = useRef<number | null>(null);

  // ---- 模块四：边缘恢复 ----
  const edgeWalkRef = useRef(false);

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

  const flashHappy = useCallback((duration = 800) => {
    clearHappyTimer();
    setMood("happy");
    happyTimerRef.current = window.setTimeout(() => {
      setMood(baseMoodRef.current);
      happyTimerRef.current = null;
    }, duration);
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
    const targetOutfit = WEATHER_OUTFIT_MAP[weatherOutfitKey] || "default";
    if (targetOutfit !== outfit) {
      setOutfit(targetOutfit);
      const label = OUTFIT_LABELS[targetOutfit] || targetOutfit;
      showBubble(`天气变了，换了${label}~`, 2400);
    }
  }, [weatherOutfitKey]);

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

  // ---- 模块四：边缘恢复动画 ----
  const startEdgeWalk = useCallback(async (targetX: number, targetY: number) => {
    if (edgeWalkRef.current || !invokeRef.current) return;
    edgeWalkRef.current = true;

    const pos = await getPetWindowPosition();
    const startX = pos.x;
    const startY = pos.y;
    const steps = 30;
    const interval = 16;

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const eased = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
      const cx = startX + (targetX - startX) * eased;
      const cy = startY + (targetY - startY) * eased;
      if (invokeRef.current) {
        void invokeRef.current("set_pet_position", { x: Math.round(cx), y: Math.round(cy) });
      }
      await new Promise((r) => window.setTimeout(r, interval));
    }

    edgeWalkRef.current = false;
  }, []);

  // ---- 处理拖拽结束后的边缘检测 ----
  const handleDragEndEdgeCheck = useCallback(async (x: number, y: number) => {
    const screenW = window.screen.width;
    const screenH = window.screen.height;
    const petW = 200;

    if (x < 30) {
      setMood("work");
      showBubble("我往右边走走。", 1500);
      startEdgeWalk(x + 100, y);
      window.setTimeout(() => setMood(baseMoodRef.current), 3000);
    } else if (x + petW > screenW - 30) {
      setMood("work");
      showBubble("我往左边走走。", 1500);
      startEdgeWalk(x - 100, y);
      window.setTimeout(() => setMood(baseMoodRef.current), 3000);
    } else if (y < 30) {
      setMood("work");
      showBubble("我往下走走。", 1500);
      startEdgeWalk(x, y + 100);
      window.setTimeout(() => setMood(baseMoodRef.current), 3000);
    } else if (y + 300 > screenH - 10) {
      // 掉落感
      setMood("sleepy");
      showBubble("差点掉下去！", 2000);
      startEdgeWalk(x, y - 150);
      window.setTimeout(() => setMood(baseMoodRef.current), 3000);
    }
  }, [showBubble, startEdgeWalk]);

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
      setMood("sleepy");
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

    // ---- 模块三：拖拽结束处理 ----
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

      // ---- 模块四：拖拽结束后边缘检测 ----
      handleDragEndEdgeCheck(dragRef.current.winX, dragRef.current.winY);
      return;
    }

    // ---- 模块一：单击/双击检测 ----
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
    }

    clickCountRef.current += 1;

    if (clickCountRef.current >= 2) {
      // 双击：爱心粒子 + happy 3 秒
      clickCountRef.current = 0;
      if (clickTimerRef.current) {
        window.clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
      setHearts({ x: e.clientX, y: e.clientY, spawn: true });
      flashHappy(3000);
    } else {
      // 等待 400ms 判断是单击还是双击
      clickTimerRef.current = window.setTimeout(() => {
        clickCountRef.current = 0;
        clickTimerRef.current = null;
        // 单击：随机气泡 + happy 2 秒
        const line = CLICK_LINES[Math.floor(Math.random() * CLICK_LINES.length)];
        showBubble(line, 2600);
        flashHappy(2000);
      }, 400);
    }

    try {
      await focusMainWindow();
    } catch (err) {
      console.error("[Pet] focusMainWindow failed", err);
    }
  }, [flashHappy, showBubble, setBaseMood, handleDragEndEdgeCheck]);

  const onContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY });
  }, []);

  const handleMenuAction = useCallback(async (action: "work" | "feed" | "sleep" | "hide") => {
    clearAutoRevert();
    menuJustActedRef.current = true;

    if (action === "hide") {
      hooks?.onAction?.(action, buildSnapshot());
      await hidePetWindow();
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

  const handleChangeOutfit = useCallback((nextOutfit: Outfit) => {
    menuJustActedRef.current = true;
    setOutfit(nextOutfit);
    hooks?.onAction?.("change", buildSnapshot(mood, nextOutfit));
    showBubble(`换上了${OUTFIT_LABELS[nextOutfit]}！`, 2000);
  }, [buildSnapshot, hooks, mood, showBubble]);

  // ---- 图片路径 ----
  const currentSprite = useMemo(() => getPetSpriteSlot(mood), [mood]);
  const currentSpritePath = useMemo(() => getPetSpritePath(mood, outfit), [mood, outfit]);
  const spriteCandidates = useMemo(() => getPetSpriteCandidates(mood, outfit), [mood, outfit]);
  const [spriteIndex, setSpriteIndex] = useState(0);

  useEffect(() => {
    setSpriteIndex(0);
  }, [mood]);

  const activeSpriteSrc = spriteCandidates[spriteIndex] ?? null;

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
          onMouseEnter={(e) => { (e.target as HTMLElement).style.opacity = "1"; }}
          onMouseLeave={(e) => { (e.target as HTMLElement).style.opacity = "0.5"; }}
          title="隐藏桌宠"
        >
          ×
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

        {menu && (
          <PetContextMenu
            x={menu.x}
            y={menu.y}
            onAction={handleMenuAction}
            onChangeOutfit={handleChangeOutfit}
            onClose={() => setMenu(null)}
          />
        )}
      </div>

      {/* ---- 模块一：爱心粒子 ----
          点击人物中心位置（clientX/Y 相对于窗口）触发飘爱心
      */}
      <PetHeartParticles
        spawn={hearts.spawn}
        x={hearts.x - 12}
        y={hearts.y - 20}
        onDone={() => setHearts((prev) => ({ ...prev, spawn: false }))}
      />

    </>
  );
}