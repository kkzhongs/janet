import { create } from "zustand";
import { persist } from "zustand/middleware";

// 身份档案
export interface IdentityProfile {
  name: string;
  identity: string;
  workStyle: string;
  writingStyle: string;
  customInstructions: string;
}

// 语义记忆条目
export interface SemanticMemory {
  id: string;
  content: string;
  category: string;
  createdAt: number;
  updatedAt: number;
}

// 自动沉淀的记忆更新
export interface MemoryUpdate {
  id: string;
  type: "identity" | "preference" | "fact";
  content: string;
  sourceConversationId: string;
  createdAt: number;
}

interface MemoryState {
  // 身份档案
  identity: IdentityProfile;

  // 语义记忆
  semanticMemories: SemanticMemory[];

  // 自动沉淀记录
  memoryUpdates: MemoryUpdate[];

  // Actions
  updateIdentity: (updates: Partial<IdentityProfile>) => void;
  addSemanticMemory: (content: string, category: string) => void;
  deleteSemanticMemory: (id: string) => void;
  addMemoryUpdate: (update: Omit<MemoryUpdate, "id" | "createdAt">) => void;
  getSystemPrompt: () => string;
  searchMemories: (query: string) => SemanticMemory[];
}

export const useMemoryStore = create<MemoryState>()(
  persist(
    (set, get) => ({
      identity: {
        name: "",
        identity: "",
        workStyle: "",
        writingStyle: "",
        customInstructions: "",
      },
      semanticMemories: [],
      memoryUpdates: [],

      updateIdentity: (updates) =>
        set((state) => ({
          identity: { ...state.identity, ...updates },
        })),

      addSemanticMemory: (content, category) => {
        const memory: SemanticMemory = {
          id: Date.now().toString(),
          content,
          category,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        set((state) => ({
          semanticMemories: [memory, ...state.semanticMemories],
        }));
      },

      deleteSemanticMemory: (id) =>
        set((state) => ({
          semanticMemories: state.semanticMemories.filter(
            (m) => m.id !== id
          ),
        })),

      addMemoryUpdate: (update) => {
        const memoryUpdate: MemoryUpdate = {
          ...update,
          id: Date.now().toString(),
          createdAt: Date.now(),
        };
        set((state) => ({
          memoryUpdates: [memoryUpdate, ...state.memoryUpdates],
        }));
      },

      getSystemPrompt: () => {
        const { identity, semanticMemories } = get();
        const parts: string[] = [];

        parts.push("你是 Janet，一个智能、温暖且高效的 AI 助手。");

        if (identity.name) {
          parts.push(`用户的名字是「${identity.name}」。`);
        }
        if (identity.identity) {
          parts.push(`用户的身份是：${identity.identity}`);
        }
        if (identity.workStyle) {
          parts.push(`用户的工作方式：${identity.workStyle}`);
        }
        if (identity.writingStyle) {
          parts.push(`用户的写作风格：${identity.writingStyle}`);
        }
        if (identity.customInstructions) {
          parts.push(`用户特殊指令：${identity.customInstructions}`);
        }

        // 加入最近的语义记忆
        const recentMemories = semanticMemories.slice(0, 5);
        if (recentMemories.length > 0) {
          parts.push("\n以下是你记住的关于用户的信息：");
          recentMemories.forEach((m) => {
            parts.push(`- [${m.category}] ${m.content}`);
          });
        }

        parts.push(
          "\n请根据以上信息，提供个性化、贴心的回复。如果用户要求提供方案，默认给出 A/B 两个选项。"
        );

        return parts.join("\n");
      },

      searchMemories: (query: string) => {
        const { semanticMemories } = get();
        if (!query.trim()) return [];
        const lowerQuery = query.toLowerCase();
        return semanticMemories.filter(
          (m) =>
            m.content.toLowerCase().includes(lowerQuery) ||
            m.category.toLowerCase().includes(lowerQuery)
        );
      },
    }),
    {
      name: "janet-memory",
    }
  )
);
