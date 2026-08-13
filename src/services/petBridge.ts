export async function openDesktopPetWindow() {
  const { invoke } = await import("@tauri-apps/api/core");
  return await invoke("create_pet_window");
}

export async function closeDesktopPetWindow() {
  const { invoke } = await import("@tauri-apps/api/core");
  return await invoke("close_pet_window");
}

export async function hidePetWindow() {
  const { invoke } = await import("@tauri-apps/api/core");
  return await invoke("hide_pet_window");
}

export async function togglePetWindow() {
  const { invoke } = await import("@tauri-apps/api/core");
  return await invoke("toggle_pet_window");
}

export async function startDraggingPetWindow() {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const currentWindow = getCurrentWindow();
  await currentWindow.startDragging();
}

export async function setPetPosition(x: number, y: number) {
  const { invoke } = await import("@tauri-apps/api/core");
  return await invoke("set_pet_position", { x, y });
}

export async function getPetWindowPosition(): Promise<{ x: number; y: number }> {
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const currentWindow = getCurrentWindow();
    const pos = await currentWindow.outerPosition();
    return { x: pos.x, y: pos.y };
  } catch {
    return { x: 0, y: 0 };
  }
}

export interface PetMonitorBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export async function getPetMonitorBounds(): Promise<PetMonitorBounds | null> {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<PetMonitorBounds | null>("get_pet_monitor_bounds");
  } catch {
    return null;
  }
}

export async function focusMainWindow() {
  const { invoke } = await import("@tauri-apps/api/core");
  return await invoke("focus_main_window");
}

export async function isPetWindowVisible(): Promise<boolean> {
  const { invoke } = await import("@tauri-apps/api/core");
  return await invoke("is_pet_window_visible");
}
