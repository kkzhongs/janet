import { useCallback, useEffect, useRef, useState, type MutableRefObject, type PointerEvent } from "react";
import { PET_BUBBLE_LINES } from "@/components/DesktopPet/petLines";
import type { PetMood } from "@/components/DesktopPet/petConfig";
import { focusMainWindow, getPetWindowPosition } from "@/services/petBridge";
import type { PetWindowPosition } from "./petTypes";
import { isNightTime } from "./petScheduler";

interface UsePetMotionOptions {
  baseMoodRef: MutableRefObject<PetMood>;
  manualOverrideRef: MutableRefObject<boolean>;
  menuJustActedRef: MutableRefObject<boolean>;
  setBaseMood: (mood: PetMood) => void;
  setMood: (mood: PetMood) => void;
  setPosition: (position: PetWindowPosition) => void;
  showBubble: (text: string, duration?: number) => void;
  onSingleClick: (event: PointerEvent<HTMLDivElement>) => void;
  onDoubleClick: (event: PointerEvent<HTMLDivElement>) => void;
  onLongPress?: (point: { clientX: number; clientY: number }) => void;
}

export function usePetMotion({
  baseMoodRef,
  manualOverrideRef,
  menuJustActedRef,
  setBaseMood,
  setMood,
  setPosition,
  showBubble,
  onSingleClick,
  onDoubleClick,
  onLongPress,
}: UsePetMotionOptions) {
  const [dragging, setDragging] = useState(false);
  const edgeWalkRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const draggingRef = useRef(false);
  const invokeRef = useRef<((cmd: string, args?: Record<string, unknown>) => Promise<unknown>) | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const clickCountRef = useRef(0);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);
  const dragRef = useRef({ startX: 0, startY: 0, winX: 0, winY: 0, moved: false });

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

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

  const startEdgeWalk = useCallback(async (targetX: number, targetY: number) => {
    if (edgeWalkRef.current || !invokeRef.current) return;
    edgeWalkRef.current = true;

    const pos = await getPetWindowPosition();
    const startX = pos.x;
    const startY = pos.y;
    const steps = 30;

    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const eased = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
      const x = startX + (targetX - startX) * eased;
      const y = startY + (targetY - startY) * eased;
      const next = { x: Math.round(x), y: Math.round(y) };
      void invokeRef.current("set_pet_position", next);
      setPosition(next);
      await new Promise((resolve) => window.setTimeout(resolve, 16));
    }

    edgeWalkRef.current = false;
  }, [setPosition]);

  const handleDragEndEdgeCheck = useCallback((x: number, y: number) => {
    const screenW = window.screen.width;
    const screenH = window.screen.height;
    const petW = 200;

    if (x < 30) {
      setMood("work");
      showBubble(PET_BUBBLE_LINES.edgeRight, 1500);
      void startEdgeWalk(x + 100, y);
      window.setTimeout(() => setMood(baseMoodRef.current), 3000);
    } else if (x + petW > screenW - 30) {
      setMood("work");
      showBubble(PET_BUBBLE_LINES.edgeLeft, 1500);
      void startEdgeWalk(x - 100, y);
      window.setTimeout(() => setMood(baseMoodRef.current), 3000);
    } else if (y < 30) {
      setMood("work");
      showBubble(PET_BUBBLE_LINES.edgeDown, 1500);
      void startEdgeWalk(x, y + 100);
      window.setTimeout(() => setMood(baseMoodRef.current), 3000);
    } else if (y + 300 > screenH - 10) {
      setMood("sleepy");
      showBubble(PET_BUBBLE_LINES.almostFell, 2000);
      void startEdgeWalk(x, y - 150);
      window.setTimeout(() => setMood(baseMoodRef.current), 3000);
    }
  }, [baseMoodRef, setMood, showBubble, startEdgeWalk]);

  const onPointerDown = useCallback(async (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);

    if (!invokeRef.current) {
      const core = await import("@tauri-apps/api/core");
      invokeRef.current = core.invoke;
    }

    const pos = await getPetWindowPosition();
    setPosition(pos);
    draggingRef.current = false;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      winX: pos.x,
      winY: pos.y,
      moved: false,
    };
    setDragging(false);

    longPressFiredRef.current = false;
    clearLongPressTimer();
    if (onLongPress) {
      const point = { clientX: e.clientX, clientY: e.clientY };
      longPressTimerRef.current = window.setTimeout(() => {
        longPressFiredRef.current = true;
        menuJustActedRef.current = true;
        onLongPress(point);
      }, 650);
    }
  }, [clearLongPressTimer, menuJustActedRef, onLongPress, setPosition]);

  const onPointerMove = useCallback((e: PointerEvent<HTMLDivElement>) => {
    if ((e.buttons & 1) !== 1) return;

    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (!dragRef.current.moved && Math.abs(dx) < 2 && Math.abs(dy) < 2) return;

    if (!dragRef.current.moved) {
      dragRef.current.moved = true;
      clearLongPressTimer();
      setDragging(true);
      draggingRef.current = true;
      startRafLoop();
      setMood("sleepy");
    }

    dragRef.current.winX += e.movementX;
    dragRef.current.winY += e.movementY;
  }, [clearLongPressTimer, setMood, startRafLoop]);

  const onPointerUp = useCallback(async (e: PointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
    clearLongPressTimer();

    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // Pointer capture may already be released by the browser.
    }

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      setDragging(false);
      return;
    }

    if (menuJustActedRef.current) {
      menuJustActedRef.current = false;
      return;
    }

    if (dragRef.current.moved) {
      if (invokeRef.current) {
        const position = { x: dragRef.current.winX, y: dragRef.current.winY };
        await invokeRef.current("set_pet_position", position);
        setPosition(position);
      }
      setDragging(false);
      manualOverrideRef.current = false;
      setBaseMood(isNightTime() ? "sleepy" : "idle");
      showBubble(PET_BUBBLE_LINES.dragEnd, 1600);
      handleDragEndEdgeCheck(dragRef.current.winX, dragRef.current.winY);
      return;
    }

    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
    }

    clickCountRef.current += 1;
    if (clickCountRef.current >= 2) {
      clickCountRef.current = 0;
      clickTimerRef.current = null;
      onDoubleClick(e);
    } else {
      clickTimerRef.current = window.setTimeout(() => {
        clickCountRef.current = 0;
        clickTimerRef.current = null;
        onSingleClick(e);
      }, 400);
    }

    try {
      await focusMainWindow();
    } catch (err) {
      console.error("[Pet] focusMainWindow failed", err);
    }
  }, [
    clearLongPressTimer,
    handleDragEndEdgeCheck,
    manualOverrideRef,
    menuJustActedRef,
    onDoubleClick,
    onLongPress,
    onSingleClick,
    setBaseMood,
    setPosition,
    showBubble,
  ]);

  useEffect(() => {
    return () => {
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
      }
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      clearLongPressTimer();
    };
  }, [clearLongPressTimer]);

  return {
    dragging,
    onPointerDown,
    onPointerMove,
    onPointerUp,
  };
}
