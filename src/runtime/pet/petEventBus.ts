import type { EventCallback, UnlistenFn } from "@tauri-apps/api/event";
import type { PetRuntimeEvent } from "./petTypes";

export const PET_EVENT_CHANNEL = "janet-pet:event";

function isTauriRuntime(): boolean {
  return Boolean((globalThis as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);
}

export async function emitPetEvent(event: PetRuntimeEvent): Promise<void> {
  if (!isTauriRuntime()) return;

  const { emit } = await import("@tauri-apps/api/event");
  await emit(PET_EVENT_CHANNEL, event);
}

export async function listenPetEvents(handler: (event: PetRuntimeEvent) => void): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};

  const { listen } = await import("@tauri-apps/api/event");
  const callback: EventCallback<PetRuntimeEvent> = (event) => handler(event.payload);
  return listen<PetRuntimeEvent>(PET_EVENT_CHANNEL, callback);
}
