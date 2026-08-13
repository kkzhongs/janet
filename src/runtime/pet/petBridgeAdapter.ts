import {
  getPetMonitorBounds,
  hidePetWindow,
  setPetPosition as movePetWindow,
  type PetMonitorBounds,
} from "@/services/petBridge";
import type { PetWindowPosition } from "./petTypes";

const DEFAULT_PET_WIDTH = 300;
const DEFAULT_PET_HEIGHT = 420;

export async function movePetWindowTo(position: PetWindowPosition): Promise<void> {
  await movePetWindow(position.x, position.y);
}

export async function restorePetWindowPosition(position: PetWindowPosition | null): Promise<void> {
  if (!position) return;
  await movePetWindowTo(position);
}

export async function hidePetWindowNow(): Promise<void> {
  await hidePetWindow();
}

export async function getCurrentPetBounds(): Promise<PetMonitorBounds> {
  const monitor = await getPetMonitorBounds();
  if (monitor) return monitor;
  const screenWithOrigin = window.screen as Screen & {
    availLeft?: number;
    availTop?: number;
  };

  return {
    x: screenWithOrigin.availLeft ?? 0,
    y: screenWithOrigin.availTop ?? 0,
    width: window.screen.availWidth,
    height: window.screen.availHeight,
  };
}

export function clampPetPositionToBounds(
  position: PetWindowPosition,
  scale: number,
  bounds: PetMonitorBounds,
): PetWindowPosition {
  const padding = 16;
  const width = DEFAULT_PET_WIDTH * scale;
  const height = DEFAULT_PET_HEIGHT * scale;
  const minX = bounds.x + padding;
  const minY = bounds.y + padding;
  const maxX = bounds.x + bounds.width - width - padding;
  const maxY = bounds.y + bounds.height - height - padding;

  return {
    x: Math.round(Math.min(Math.max(position.x, minX), Math.max(minX, maxX))),
    y: Math.round(Math.min(Math.max(position.y, minY), Math.max(minY, maxY))),
  };
}

export async function movePetHome(scale: number): Promise<PetWindowPosition> {
  const bounds = await getCurrentPetBounds();
  const target = clampPetPositionToBounds({
    x: bounds.x + bounds.width - DEFAULT_PET_WIDTH * scale - 32,
    y: bounds.y + bounds.height - DEFAULT_PET_HEIGHT * scale - 32,
  }, scale, bounds);
  await movePetWindowTo(target);
  return target;
}
