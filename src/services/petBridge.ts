export async function openDesktopPetWindow() {
  const { invoke } = await import("@tauri-apps/api/core");
  return await invoke("create_pet_window");
}

export async function closeDesktopPetWindow() {
  const { invoke } = await import("@tauri-apps/api/core");
  return await invoke("close_pet_window");
}

export async function movePetWindow(x: number, y: number) {
  const [{ PhysicalPosition }, { getCurrentWindow }] = await Promise.all([
    import("@tauri-apps/api/dpi"),
    import("@tauri-apps/api/window"),
  ]);
  const currentWindow = getCurrentWindow();
  await currentWindow.setPosition(new PhysicalPosition(x, y));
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

export async function hidePetWindow() {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  const currentWindow = getCurrentWindow();
  await currentWindow.hide();
}
