/**
 * Runtime meanings for the two user-facing memory switches.
 *
 * Chat history is always archived locally for durability and audit. These
 * switches only control whether long-term memory participates in a turn and
 * whether an optional provider receives a completed turn.
 */
export interface MemoryRuntimeSettings {
  autoMemory: boolean;
  semanticMemory: boolean;
}

/** Whether frozen USER.md / MEMORY.md and provider recall may enter the prompt. */
export function shouldInjectLongTermMemory(settings: MemoryRuntimeSettings): boolean {
  return settings.semanticMemory;
}

/** Whether an optional memory provider may process a completed conversation turn. */
export function shouldSyncAutomaticMemory(settings: MemoryRuntimeSettings): boolean {
  return settings.autoMemory;
}

