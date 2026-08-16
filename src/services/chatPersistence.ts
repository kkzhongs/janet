const DB_NAME = "janet-chat-db";
const DB_VERSION = 1;
const STORE_NAME = "conversations";

interface StoredConversation {
  id: string;
  title: string;
  messages: StoredMessage[];
  createdAt: number;
  updatedAt: number;
  model: string;
  provider: string;
  manualRouteMode?: "default" | "alternate";
  nsfwTurnsRemaining: number;
  intimacyLevel: "none" | "mild" | "strong";
  peakIntensity: 0 | 1 | 2;
  afterglowTurnsRemaining: number;
  userTurnCount?: number;
}

interface StoredMessage {
  id: string;
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  imageRef?: string;
  provider?: string;
  model?: string;
  timestamp: number;
  name?: string;
  tool_calls?: unknown[];
  tool_call_id?: string;
  skillDraftRequirement?: string;
  skillSuggestion?: {
    skillId: string;
    skillName: string;
    request: string;
  };
}

let dbInstance: IDBDatabase | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbInstance) return Promise.resolve(dbInstance);

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("updatedAt", "updatedAt", { unique: false });
      }
    };

    request.onsuccess = () => {
      dbInstance = request.result;
      resolve(request.result);
    };

    request.onerror = () => {
      console.error("[ChatDB] Failed to open IndexedDB:", request.error);
      reject(request.error);
    };
  });
}

export async function saveConversation(conversation: StoredConversation): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const request = store.put(conversation);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (e) {
    console.error("[ChatDB] saveConversation failed:", e);
  }
}

export async function loadAllConversations(): Promise<StoredConversation[]> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const request = store.getAll();
      request.onsuccess = async () => {
        const results = request.result as StoredConversation[];
        results.sort((a, b) => b.updatedAt - a.updatedAt);

        let needsCleanup = false;
        for (const conv of results) {
          if (!conv.messages || conv.messages.length === 0) continue;
          const seenIds = new Set<string>();
          const deduped = conv.messages.filter(m => {
            if (seenIds.has(m.id)) {
              needsCleanup = true;
              return false;
            }
            seenIds.add(m.id);
            return true;
          });
          if (needsCleanup && deduped.length !== conv.messages.length) {
            conv.messages = deduped;
            await saveConversation(conv);
          }
        }
        if (needsCleanup) {
          console.log("[ChatDB] 已清理重复消息");
        }

        resolve(results);
      };
      request.onerror = () => reject(request.error);
    });
  } catch (e) {
    console.error("[ChatDB] loadAllConversations failed:", e);
    return [];
  }
}

export async function deleteConversation(id: string): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const request = store.delete(id);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (e) {
    console.error("[ChatDB] deleteConversation failed:", e);
  }
}

export async function clearAll(): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const request = store.clear();
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (e) {
    console.error("[ChatDB] clearAll failed:", e);
  }
}

export async function migrateFromLocalStorage(): Promise<void> {
  const oldData = localStorage.getItem("janet-chat");
  if (!oldData) return;

  try {
    const parsed = JSON.parse(oldData);
    const conversations = parsed?.state?.conversations;
    if (!Array.isArray(conversations)) return;

    console.log(`[ChatDB] Migrating ${conversations.length} conversations from localStorage...`);

    for (const conv of conversations) {
      const cleanedMessages = (conv.messages || []).map((m: Record<string, unknown>) => {
        const msg: StoredMessage = {
          id: m.id as string || Date.now().toString(),
          role: m.role as StoredMessage["role"],
          content: (m.content as string) || "",
          provider: m.provider as string | undefined,
          model: m.model as string | undefined,
          timestamp: m.timestamp as number || Date.now(),
          name: m.name as string | undefined,
        };

        const imageUrl = m.imageUrl as string | undefined;
        if (imageUrl && !imageUrl.startsWith("data:image")) {
          msg.imageRef = imageUrl;
        } else if (imageUrl && imageUrl.startsWith("data:image")) {
          msg.content = "[图片已过期]";
        }

        return msg;
      });

      const stored: StoredConversation = {
        id: conv.id,
        title: conv.title || "新对话",
        messages: cleanedMessages,
        createdAt: conv.createdAt || Date.now(),
        updatedAt: conv.updatedAt || Date.now(),
        model: conv.model || "",
        provider: conv.provider || "",
        manualRouteMode: conv.manualRouteMode,
        nsfwTurnsRemaining: conv.nsfwTurnsRemaining ?? 0,
        intimacyLevel: conv.intimacyLevel ?? "none",
        peakIntensity: conv.peakIntensity ?? 0,
        afterglowTurnsRemaining: conv.afterglowTurnsRemaining ?? 0,
        userTurnCount: conv.userTurnCount,
      };

      await saveConversation(stored);
    }

    localStorage.removeItem("janet-chat");
    console.log("[ChatDB] Migration complete, localStorage cleared");
  } catch (e) {
    console.error("[ChatDB] Migration failed:", e);
  }
}

export type { StoredConversation, StoredMessage };
