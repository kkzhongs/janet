import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PetBubble from "./PetBubble";
import PetContextMenu from "./PetContextMenu";
import {
  type Outfit,
  type PetAction,
  type PetIntegrationHooks,
  type PetMood,
  getPetSpriteCandidates,
  getPetSpritePath,
  getPetSpriteSlot,
} from "./petConfig";
import {
  closeDesktopPetWindow,
  getPetWindowPosition,
  hidePetWindow,
  movePetWindow,
} from "@/services/petBridge";

const AUTONOMOUS_LINES = [
  "老板，我在这里。",
  "等你把 2D 图给我，我就能换上新皮肤了。",
  "你先忙，我自己待一会儿也行。",
  "记得喝水。",
];

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max));
}

interface PetAppProps {
  hooks?: PetIntegrationHooks;
}

export default function PetApp({ hooks }: PetAppProps) {
  const isDev = import.meta.env.DEV;
  const [bubble, setBubble] = useState<string | null>(null);
  const [mood, setMood] = useState<PetMood>("idle");
  const [outfit, setOutfit] = useState<Outfit>("default");
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef({ startX: 0, startY: 0, winX: 0, winY: 0, moved: false });
  const bubbleTimerRef = useRef<number | null>(null);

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
    const hour = new Date().getHours();
    if (hour >= 23 || hour < 7) {
      setMood("sleepy");
      showBubble("我先陪你安静待着。", 2600);
    } else {
      showBubble("2D 桌宠就绪。", 2200);
    }

    const interval = window.setInterval(() => {
      const now = new Date().getHours();
      if (dragging) return;
      if (now >= 23 || now < 7) {
        setMood("sleepy");
        showBubble("好困，不过我还在。", 2400);
      } else {
        setMood("idle");
        showBubble(AUTONOMOUS_LINES[Math.floor(Math.random() * AUTONOMOUS_LINES.length)], 2400);
      }
    }, 18000);

    return () => {
      window.clearInterval(interval);
      if (bubbleTimerRef.current) {
        window.clearTimeout(bubbleTimerRef.current);
      }
    };
  }, [dragging, showBubble]);

  const onPointerDown = useCallback(async (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const pos = await getPetWindowPosition();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      winX: pos.x,
      winY: pos.y,
      moved: false,
    };
    setDragging(false);
  }, []);

  const onPointerMove = useCallback(async (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.buttons & 1) !== 1) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;

    if (!dragRef.current.moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) {
      return;
    }

    dragRef.current.moved = true;
    setDragging(true);

    const maxX = Math.max(0, window.screen.availWidth - window.innerWidth);
    const maxY = Math.max(0, window.screen.availHeight - window.innerHeight);
    const nextX = clamp(dragRef.current.winX + dx, 0, maxX);
    const nextY = clamp(dragRef.current.winY + dy, 0, maxY);
    await movePetWindow(nextX, nextY);
  }, []);

  const onPointerUp = useCallback(() => {
    if (dragRef.current.moved) {
      setDragging(false);
      setMood("idle");
      showBubble("放这儿也行。", 1600);
      return;
    }

    setMood("happy");
    showBubble("老板，你点到我了。", 1800);
    window.setTimeout(() => setMood("idle"), 600);
  }, [showBubble]);

  const onContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY });
  }, []);

  const handleMenuAction = useCallback(async (action: PetAction) => {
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
      setMood("work");
      hooks?.onAction?.(action, buildSnapshot("work"));
      showBubble("在工作模式里。", 1800);
      return;
    }

    if (action === "feed") {
      setMood("feed");
      hooks?.onAction?.(action, buildSnapshot("feed"));
      showBubble("好，吃口东西再陪你。", 1800);
      return;
    }

    setMood("sleepy");
    hooks?.onAction?.(action, buildSnapshot("sleepy"));
    showBubble("那我先打个盹。", 1800);
  }, [buildSnapshot, hooks, mood, outfit, showBubble]);

  const face = useMemo(() => {
    switch (mood) {
      case "happy":
        return "^_^";
      case "sleepy":
        return "-_-";
      case "work":
        return "•_•";
      case "feed":
        return "◕‿◕";
      default:
        return "•ᴗ•";
    }
  }, [mood]);

  const outfitLabel = useMemo(() => {
    if (outfit === "casual") return "休闲装";
    if (outfit === "sport") return "运动装";
    if (outfit === "pajamas") return "睡衣";
    return "职业装";
  }, [outfit]);

  const cardColor = useMemo(() => {
    if (outfit === "casual") return "linear-gradient(180deg, #f3a6c7, #de77aa)";
    if (outfit === "sport") return "linear-gradient(180deg, #7bbdff, #4f8ce1)";
    if (outfit === "pajamas") return "linear-gradient(180deg, #a993ff, #7f69dd)";
    return "linear-gradient(180deg, #69a8ee, #4d89d3)";
  }, [outfit]);

  const currentSprite = useMemo(() => getPetSpriteSlot(mood), [mood]);
  const currentSpritePath = useMemo(() => getPetSpritePath(mood), [mood]);
  const spriteCandidates = useMemo(() => getPetSpriteCandidates(mood), [mood]);
  const [spriteIndex, setSpriteIndex] = useState(0);

  useEffect(() => {
    setSpriteIndex(0);
  }, [mood]);

  const activeSpriteSrc = spriteCandidates[spriteIndex] ?? null;

  console.log("[PetApp] rendering, mood:", mood);

  return (
    <div
      className="relative h-full w-full select-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
      onContextMenu={onContextMenu}
      style={{
        cursor: dragging ? "grabbing" : "grab",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        background: "transparent",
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
        }}
        title="关闭桌宠"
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
          }}
        >
          Janet Pet Loaded
          <br />
          mood: {mood}
        </div>
      )}

      <div className="absolute inset-0 flex items-end justify-center pb-3">
        <div className="relative flex h-[312px] w-[220px] items-end justify-center">
          <div
            className="absolute bottom-1"
            style={{
              width: 140,
              height: 18,
              borderRadius: 999,
              background: "radial-gradient(circle, rgba(0,0,0,0.18), rgba(0,0,0,0))",
              filter: "blur(6px)",
            }}
          />

          <div
            className="relative flex h-[298px] w-[208px] flex-col items-center justify-end rounded-[26px] border"
            style={{
              background: isDev
                ? "linear-gradient(180deg, rgba(30,41,59,0.88), rgba(51,65,85,0.78))"
                : "linear-gradient(180deg, rgba(255,255,255,0.16), rgba(255,255,255,0.05))",
              borderColor: isDev ? "rgba(96,165,250,0.42)" : "rgba(255,255,255,0.18)",
              boxShadow: isDev
                ? "0 18px 40px rgba(15,23,42,0.42)"
                : "0 16px 36px rgba(15,23,42,0.22)",
              backdropFilter: "blur(10px)",
            }}
          >
            <div className="absolute top-5 text-[11px] tracking-wide text-white/70">
              2D 素材预留区
            </div>

            <div
              className="absolute top-10 flex items-center justify-center rounded-2xl border border-dashed text-center text-xs text-white/75"
              style={{
                width: 164,
                height: 148,
                borderColor: "rgba(255,255,255,0.22)",
                background: "rgba(255,255,255,0.05)",
                padding: 12,
                lineHeight: 1.5,
                overflow: "hidden",
              }}
            >
              {activeSpriteSrc ? (
                <img
                  src={activeSpriteSrc}
                  alt={currentSprite.label}
                  style={{
                    maxWidth: "100%",
                    maxHeight: "100%",
                    objectFit: "contain",
                  }}
                  onError={() => {
                    setSpriteIndex((prev) => {
                      if (prev >= spriteCandidates.length - 1) {
                        return prev;
                      }
                      return prev + 1;
                    });
                  }}
                />
              ) : (
                <>
                  把透明底角色图放到
                  <br />
                  {currentSpritePath}
                  <br />
                  当前动作: {currentSprite.label}
                </>
              )}
            </div>

            <div className="absolute top-[166px] px-4 text-center text-[10px] leading-4 text-white/55">
              {activeSpriteSrc
                ? `${currentSprite.label} 已尝试加载`
                : currentSprite.description}
            </div>

            <div
              className="absolute bottom-[90px] rounded-full border"
              style={{
                width: 118,
                height: 118,
                background: "linear-gradient(180deg, #ffe6d5, #ffd8c0)",
                borderColor: "rgba(255,255,255,0.26)",
              }}
            />

            <div
              className="absolute bottom-[176px]"
              style={{
                width: 128,
                height: 72,
                borderTopLeftRadius: 62,
                borderTopRightRadius: 62,
                borderBottomLeftRadius: 28,
                borderBottomRightRadius: 28,
                background: "linear-gradient(180deg, #3a271b, #25180f)",
              }}
            />

            <div className="absolute bottom-[132px] text-[26px] text-slate-800">{face}</div>

            <div
              className="absolute bottom-0 rounded-t-[28px]"
              style={{
                width: 172,
                height: 116,
                background: cardColor,
                border: "1px solid rgba(255,255,255,0.18)",
              }}
            />

            <div className="absolute bottom-4 text-xs text-white/80">{outfitLabel}</div>
          </div>
        </div>
      </div>

      <PetBubble text={bubble} />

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
