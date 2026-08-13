/**
 * Compatibility surface for Hermes memory providers. Built-in memory remains
 * authoritative; at most one optional provider may enhance retrieval.
 */
export interface MemoryProviderTurn {
  conversationId: string;
  messages: Array<{ role: "user" | "assistant" | "system"; content: string; createdAt?: number }>;
}

export interface MemoryProvider {
  id: string;
  displayName: string;
  /** May return extra context for this one turn. Must never throw into chat. */
  prefetch(query: string, conversationId: string): Promise<string>;
  /** Receives completed turns after a response, never before it. */
  syncTurn(turn: MemoryProviderTurn): Promise<void>;
  shutdown(): Promise<void>;
}

const providers = new Map<string, MemoryProvider>();
let activeProviderId: string | "off" = "off";

export function registerMemoryProvider(provider: MemoryProvider): void {
  if (providers.has(provider.id)) throw new Error(`Memory provider already registered: ${provider.id}`);
  providers.set(provider.id, provider);
}

export function listMemoryProviders(): Array<{ id: string; displayName: string; active: boolean }> {
  return Array.from(providers.values()).map((provider) => ({
    id: provider.id,
    displayName: provider.displayName,
    active: provider.id === activeProviderId,
  }));
}

export async function setActiveMemoryProvider(id: string | "off"): Promise<void> {
  if (id !== "off" && !providers.has(id)) throw new Error(`Unknown memory provider: ${id}`);
  if (id === activeProviderId) return;
  const previous = activeProviderId === "off" ? undefined : providers.get(activeProviderId);
  activeProviderId = id;
  await previous?.shutdown();
}

export function getActiveMemoryProviderId(): string | "off" {
  return activeProviderId;
}

export async function prefetchProviderMemory(query: string, conversationId: string): Promise<string> {
  const provider = activeProviderId === "off" ? undefined : providers.get(activeProviderId);
  if (!provider || !query.trim()) return "";
  try {
    return await provider.prefetch(query, conversationId);
  } catch (error) {
    console.warn("[MemoryProvider] prefetch failed", error);
    return "";
  }
}

export async function syncMemoryProviderTurn(turn: MemoryProviderTurn): Promise<void> {
  const provider = activeProviderId === "off" ? undefined : providers.get(activeProviderId);
  if (!provider) return;
  try {
    await provider.syncTurn(turn);
  } catch (error) {
    console.warn("[MemoryProvider] turn sync failed", error);
  }
}
