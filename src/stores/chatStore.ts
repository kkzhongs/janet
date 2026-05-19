﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿import { create } from "zustand";
import { persist } from "zustand/middleware";
import { Message, ChatMessage } from "@/services/api/types";
import { AIAPIClient } from "@/services/api/client";
import { useSettingsStore } from "./settingsStore";
import { usePersonaStore } from "./personaStore";
import { summarizeHistory, generateConversationSummary } from "@/services/promptBuilder";
import { REPLY_RULES, INTIMACY_RULES, AFTERGLOW_RULES } from "@/config/replyRules";
import {
  addChatMessage,
  addEvent,
  getChatMessagesByDate,
  getEventsByDate,
  addConversationSummary,
  getConversationSummaries,
} from "@/services/db";
import { extractMemoriesFromConversation } from "@/engine/memoryEngine";
import { useDayScriptStore } from "./dayScriptStore";
import { generateImage, generateDrawingForUser, generateSelfie } from "@/services/comfyui/imageGenerator";
import { ImageScene } from "@/services/comfyui/types";
import { cacheImageFromComfyUI, isLocalCachedPath } from "@/services/comfyui/imageCache";
import {
  searchRelevantMemories,
  getRecentInteractions,
  formatMemoriesForPrompt,
} from "@/runtime/memory/service";

interface Conversation {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
  model: string;
  provider: string;
  manualRouteMode?: "default" | "alternate";
  nsfwTurnsRemaining: number;
  intimacyLevel: "none" | "mild" | "strong";
  peakIntensity: 0 | 1 | 2;
  afterglowTurnsRemaining: number;
  lastExtractedLength?: number;
  userTurnCount?: number;
}

interface ChatState {
  conversations: Conversation[];
  activeConversationId: string | null;
  isLoading: boolean;
  streamingContent: string;

  // Actions
  createConversation: () => string;
  ensureConversation: (title: string, activate?: boolean) => string;
  appendMessageToConversation: (conversationId: string, message: Message) => void;
  setActiveConversation: (id: string) => void;
  deleteConversation: (id: string) => void;
  sendMessage: (content: string, imageUrl?: string) => Promise<string | undefined>;
  getActiveConversation: () => Conversation | null;
  getMessages: () => Message[];
  triggerMemoryExtraction: () => Promise<void>;
}

function detectNsfwIntent(content: string): boolean {
  return /(做爱|性爱|性欲|发情|高潮|口交|乳交|舔|操|肏|鸡巴|阴茎|阴道|肉棒|骚穴|高潮|自慰|做一下|上我|狠狠干|色情|sm|调教|后入|内射|胸交|亲热|脱光|裸照|啪|逼|贱|狗|主|奴|插|射)/i.test(
    content
  );
}

function detectMildIntimacyIntent(content: string): boolean {
  return /(抱抱|亲亲|贴贴|想你了|想抱你|想亲你|想贴着你|想和你睡|陪我睡|想亲热|撩我|色色|坏一点|别忍|靠近我|让我抱抱|让我亲一下)/i.test(
    content
  );
}

function detectPeakTriggerIntent(content: string): boolean {
  return /(狠狠干|用力|再深一点|再狠一点|别停|继续|命令我|听你的|彻底|受不了|快一点|要去了|要坏掉|弄哭|失控|操你妈|忍不住|更过分一点)/i.test(
    content
  );
}

function detectNsfwExitIntent(content: string): boolean {
  return /(先不聊这个|不聊这个|先停一下|停一下|打住|收一收|聊正事|说正事|切回正常|不涩涩了|先这样|结束这个话题)/i.test(
    content
  );
}

function detectManualRouteCommand(content: string): "enter_alternate" | "exit_alternate" | null {
  const trimmed = content.trim().toUpperCase();
  if (trimmed === "X") return "enter_alternate";
  if (trimmed === "D") return "exit_alternate";
  return null;
}

function containsEmbeddedImage(content: string): boolean {
  return /!\[.*?\]\((https?:\/\/[^)]+|data:[^)]+)\)/.test(content);
}

interface EnergyRecoveryResult {
  amount: number;
  response: string;
}

function detectEnergyRecoveryIntent(content: string): EnergyRecoveryResult | null {
  const trimmed = content.trim();

  // 休息/睡觉类（恢复最多）
  if (/(去休息|睡吧|睡觉|晚安|去睡|休息一会儿|去躺会儿|去睡吧|快去睡)/i.test(trimmed)) {
    return {
      amount: 40,
      response: "嗯...那我先去躺会儿，醒了找你~ 💤",
    };
  }

  // 吃饭类
  if (/(去吃饭|吃点东西|去吃点|吃饭吧|去用餐|吃点饭|补充能量)/i.test(trimmed)) {
    return {
      amount: 25,
      response: "好呀，正好有点饿了。吃完精神会好很多~ 🍚",
    };
  }

  // 喝咖啡/提神类
  if (/(喝杯咖啡|喝咖啡|喝咖啡吧|来杯咖啡|提提神|喝杯茶|喝茶)/i.test(trimmed)) {
    return {
      amount: 15,
      response: "☕ 谢谢老板，精神多了！",
    };
  }

  // 关心/安慰类（恢复较少，主要是情绪价值）
  if (/(辛苦了|注意休息|别太累|保重身体|照顾好自己|歇会儿|放松下)/i.test(trimmed)) {
    return {
      amount: 10,
      response: "嗯...被你关心一下，感觉没那么累了~ ❤️",
    };
  }

  // 吃水果/零食类
  if (/(吃点水果|吃水果|吃点零食|补充点糖分|吃块巧克力)/i.test(trimmed)) {
    return {
      amount: 12,
      response: "好呀，吃点甜的补充一下~ 🍫",
    };
  }

  return null;
}

function isContextControlMessage(message: Message): boolean {
  const trimmed = message.content.trim();
  if (message.role === "user" && detectManualRouteCommand(trimmed)) {
    return true;
  }

  if (message.role === "assistant") {
    return (
      trimmed.startsWith("已切换到备用模型模式") ||
      trimmed.startsWith("已切回日常聊天模式") ||
      trimmed.startsWith("⚠️") ||
      trimmed.startsWith("❌") ||
      trimmed.includes("先去躺会儿") ||
      trimmed.includes("精神多了") ||
      trimmed.includes("没那么累了") ||
      trimmed.includes("吃点甜的")
    );
  }

  return false;
}

function selectContextWindow(
  messages: Message[],
  manualRouteMode: "default" | "alternate" = "default"
): Message[] {
  const filteredMessages = messages.filter((message) => !isContextControlMessage(message));
  const maxMessages = manualRouteMode === "alternate" ? 10 : 15;
  return filteredMessages.slice(-maxMessages);
}

async function checkPersonaConsistency(recentReplies: Message[]): Promise<void> {
  const settings = useSettingsStore.getState();
  const persona = usePersonaStore.getState();

  const config = settings.apiConfigs[settings.safeRoute.provider];
  if (!config?.apiKey) return;

  const identityCard = persona.getIdentityCard();

  const checkPrompt = `请评估以下回复是否符合 Janet 的核心人设：

${identityCard}

最近 5 条回复：
${recentReplies.map((r, i) => `${i + 1}. ${r.content}`).join("\n")}

请评分 0-10，10 分最符合人设。只输出数字。`;

  try {
    const client = new AIAPIClient(config);
    const response = await client.chatComplete({
      model: settings.safeRoute.model,
      messages: [{ role: "user", content: checkPrompt }],
      temperature: 0.1,
      max_tokens: 10,
      stream: false,
    });

    const scoreMatch = response.match(/\d+/);
    if (scoreMatch) {
      const score = parseInt(scoreMatch[0], 10);
      if (score < 6) {
        console.warn(`[Consistency] 人设漂移告警，分数: ${score}/10`);
        console.warn(`[Consistency] 最近回复:\n${recentReplies.map((r) => r.content).join("\n")}`);
      } else {
        console.log(`[Consistency] 人设检查通过，分数: ${score}/10`);
      }
    }
  } catch (e) {
    console.error("[Consistency] 人设一致性检查失败:", e);
  }
}

function resolveModelRoute(
  content: string,
  conversation: Conversation,
  nsfwRoutingEnabled: boolean
): {
  routeType: "safe" | "nsfw";
  nextRemaining: number;
  intimacyLevel: "none" | "mild" | "strong";
  peakIntensity: 0 | 1 | 2;
  afterglowTurnsRemaining: number;
} {
  if (!nsfwRoutingEnabled) {
    return {
      routeType: "safe",
      nextRemaining: 0,
      intimacyLevel: "none",
      peakIntensity: 0,
      afterglowTurnsRemaining: 0,
    };
  }

  if (detectNsfwExitIntent(content)) {
    return {
      routeType: "safe",
      nextRemaining: 0,
      intimacyLevel: "none",
      peakIntensity: 0,
      afterglowTurnsRemaining: 0,
    };
  }

  const peakTriggered =
    detectPeakTriggerIntent(content) &&
    (conversation.intimacyLevel === "strong" || detectNsfwIntent(content));

  if (detectNsfwIntent(content)) {
    return {
      routeType: "nsfw",
      nextRemaining: 6,
      intimacyLevel: "strong",
      peakIntensity: peakTriggered ? 2 : Math.max(conversation.peakIntensity, 1) as 0 | 1 | 2,
      afterglowTurnsRemaining: 2,
    };
  }

  if (detectMildIntimacyIntent(content)) {
    return {
      routeType: "nsfw",
      nextRemaining: Math.max(conversation.nsfwTurnsRemaining, 3),
      intimacyLevel: conversation.intimacyLevel === "strong" ? "strong" : "mild",
      peakIntensity:
        conversation.peakIntensity > 0
          ? ((conversation.peakIntensity - 1) as 0 | 1 | 2)
          : 0,
      afterglowTurnsRemaining:
        conversation.afterglowTurnsRemaining > 0 ? conversation.afterglowTurnsRemaining - 1 : 0,
    };
  }

  if (conversation.nsfwTurnsRemaining > 0) {
    const nextPeak =
      peakTriggered
        ? 2
        : conversation.peakIntensity > 0
          ? ((conversation.peakIntensity - 1) as 0 | 1 | 2)
          : 0;
    return {
      routeType: "nsfw",
      nextRemaining: conversation.nsfwTurnsRemaining - 1,
      intimacyLevel: conversation.intimacyLevel === "none" ? "mild" : conversation.intimacyLevel,
      peakIntensity: nextPeak,
      afterglowTurnsRemaining:
        nextPeak > 0
          ? 2
          : conversation.afterglowTurnsRemaining > 0
            ? conversation.afterglowTurnsRemaining - 1
            : 0,
    };
  }

  if (conversation.afterglowTurnsRemaining > 0) {
    return {
      routeType: "safe",
      nextRemaining: 0,
      intimacyLevel: "mild",
      peakIntensity: 0,
      afterglowTurnsRemaining: conversation.afterglowTurnsRemaining - 1,
    };
  }

  return {
    routeType: "safe",
    nextRemaining: 0,
    intimacyLevel: "none",
    peakIntensity: 0,
    afterglowTurnsRemaining: 0,
  };
}

function getDateStringByOffset(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function parseDateQuery(content: string): string | null {
  const trimmed = content.trim();

  if (trimmed.includes("今天")) return getDateStringByOffset(0);
  if (trimmed.includes("昨天")) return getDateStringByOffset(-1);
  if (trimmed.includes("前天")) return getDateStringByOffset(-2);

  const fullDateMatch = trimmed.match(/(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (fullDateMatch) {
    const [, year, month, day] = fullDateMatch;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }

  const monthDayMatch = trimmed.match(/(\d{1,2})[\/月.-](\d{1,2})日?/);
  if (monthDayMatch) {
    const year = new Date().getFullYear();
    const [, month, day] = monthDayMatch;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }

  return null;
}

function formatClock(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function buildTimelineContextForDate(date: string): Promise<string | null> {
  const [events, chats] = await Promise.all([
    getEventsByDate(date),
    getChatMessagesByDate(date),
  ]);
  const dayScriptEvents = useDayScriptStore.getState().getEventsForDate(date);

  if (events.length === 0 && chats.length === 0 && dayScriptEvents.length === 0) {
    return null;
  }

  const sections: string[] = [`老板正在询问 ${date} 这一天发生了什么，以下是按日期检索到的真实记录：`];

  if (dayScriptEvents.length > 0) {
    sections.push("### DayScript");
    dayScriptEvents.forEach((event) => {
      sections.push(`- [${event.time}] ${event.type}: ${event.content}${event.executed ? " (已执行)" : " (未执行)"}`);
    });
  }

  if (events.length > 0) {
    sections.push("### 事件流");
    events.slice(0, 20).forEach((event) => {
      sections.push(`- [${formatClock(event.timestamp)}] ${event.type}: ${event.content}`);
    });
  }

  if (chats.length > 0) {
    sections.push("### 聊天记录");
    chats.slice(0, 20).forEach((chat) => {
      sections.push(`- [${formatClock(chat.timestamp)}] ${chat.role}: ${chat.content}`);
    });
  }

  return sections.join("\n");
}

export const useChatStore = create<ChatState>()(
  persist(
    (set, get) => ({
      conversations: [],
      activeConversationId: null,
      isLoading: false,
      streamingContent: "",

      createConversation: () => {
        const settings = useSettingsStore.getState();
        const id = Date.now().toString();
        const conversation: Conversation = {
          id,
          title: "新对话",
          messages: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
          model: settings.activeModel,
          provider: settings.activeProvider,
          manualRouteMode: "default",
          nsfwTurnsRemaining: 0,
          intimacyLevel: "none",
          peakIntensity: 0,
          afterglowTurnsRemaining: 0,
          lastExtractedLength: 0,
        };
        set((state) => ({
          conversations: [conversation, ...state.conversations],
          activeConversationId: id,
        }));
        return id;
      },

      ensureConversation: (title, activate = false) => {
        const existing = get().conversations.find((c) => c.title === title);
        if (existing) {
          if (activate) {
            set({ activeConversationId: existing.id });
          }
          return existing.id;
        }

        const settings = useSettingsStore.getState();
        const id = Date.now().toString();
        const conversation: Conversation = {
          id,
          title,
          messages: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
          model: settings.activeModel,
          provider: settings.activeProvider,
          manualRouteMode: "default",
          nsfwTurnsRemaining: 0,
          intimacyLevel: "none",
          peakIntensity: 0,
          afterglowTurnsRemaining: 0,
          lastExtractedLength: 0,
        };
        set((state) => ({
          conversations: [conversation, ...state.conversations],
          activeConversationId: activate ? id : state.activeConversationId,
        }));
        return id;
      },

      appendMessageToConversation: (conversationId, message) => {
        set((state) => ({
          conversations: state.conversations.map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  messages: [...c.messages, message],
                  updatedAt: Math.max(c.updatedAt, message.timestamp),
                }
              : c
          ),
        }));
      },

      setActiveConversation: (id) => {
        set({ activeConversationId: id });
      },

      deleteConversation: (id) => {
        set((state) => ({
          conversations: state.conversations.filter((c) => c.id !== id),
          activeConversationId:
            state.activeConversationId === id
              ? null
              : state.activeConversationId,
        }));
      },

      sendMessage: async (content: string, imageUrl?: string) => {
        const state = get();
        let conversation = state.getActiveConversation();

        // 如果没有活跃对话，创建一个
        if (!conversation) {
          get().createConversation();
          conversation = get().getActiveConversation();
        }

        if (!conversation) return;

        // ====== 代码层硬约束（Hard Guards）======
        const persona = usePersonaStore.getState();
        const energy = persona.lifeState.energy;
        const mood = persona.lifeState.mood.value;

        // 能量过低：直接拒绝，不走模型
        if (energy < 20) {
          const userMsg: Message = {
            id: Date.now().toString(),
            role: "user",
            content,
            imageUrl,
            timestamp: Date.now(),
          };

          const refusalMsg: Message = {
            id: `refusal-${Date.now()}`,
            role: "assistant",
            content: "我现在好累，想歇会儿，晚点再说好不好？",
            timestamp: Date.now(),
          };

          set((state) => ({
            conversations: state.conversations.map((c) =>
              c.id === conversation!.id
                ? { ...c, messages: [...c.messages, userMsg, refusalMsg], updatedAt: Date.now() }
                : c
            ),
            isLoading: false,
          }));

          // 异步存入 SQLite 记忆库
          addChatMessage({
            id: userMsg.id,
            conversation_id: conversation!.id,
            role: "user",
            content: userMsg.content,
            timestamp: userMsg.timestamp,
          }).catch(console.error);

          return refusalMsg.id;
        }

        // 心情极差：标记需要简短冷淡回复（在后续 prompt 中处理）
        const isMoodBad = mood < -5;

        // ====== 能量恢复指令检测 ======
        const energyRecovery = detectEnergyRecoveryIntent(content);
        if (energyRecovery) {
          const currentEnergy = persona.lifeState.energy;
          const newEnergy = Math.min(100, currentEnergy + energyRecovery.amount);
          persona.updateLifeState({ energy: newEnergy });

          const userMsg: Message = {
            id: Date.now().toString(),
            role: "user",
            content,
            imageUrl,
            timestamp: Date.now(),
          };

          const recoveryMsg: Message = {
            id: `recovery-${Date.now()}`,
            role: "assistant",
            content: energyRecovery.response,
            timestamp: Date.now(),
          };

          set((state) => ({
            conversations: state.conversations.map((c) =>
              c.id === conversation!.id
                ? { ...c, messages: [...c.messages, userMsg, recoveryMsg], updatedAt: Date.now() }
                : c
            ),
            isLoading: false,
          }));

          // 异步存入 SQLite 记忆库
          addChatMessage({
            id: userMsg.id,
            conversation_id: conversation!.id,
            role: "user",
            content: userMsg.content,
            timestamp: userMsg.timestamp,
          }).catch(console.error);

          return recoveryMsg.id;
        }

        const settings = useSettingsStore.getState();
        const manualRouteCommand = detectManualRouteCommand(content);

        const userMsg: Message = {
          id: Date.now().toString(),
          role: "user",
          content,
          imageUrl,
          timestamp: Date.now(),
        };

        // 添加用户消息
        set((state) => ({
          conversations: state.conversations.map((c) =>
            c.id === conversation!.id
              ? {
                  ...c,
                  messages: [...c.messages, userMsg],
                  updatedAt: Date.now(),
                  title:
                    c.messages.length === 0
                      ? content.slice(0, 20) + "..."
                      : c.title,
                  userTurnCount: (c.userTurnCount ?? 0) + 1,
                }
              : c
          ),
          isLoading: true,
          streamingContent: "",
        }));

        // 异步存入 SQLite 记忆库
        addChatMessage({
          id: userMsg.id,
          conversation_id: conversation!.id,
          role: "user",
          content: userMsg.content,
          timestamp: userMsg.timestamp,
        }).catch(console.error);
        
        addEvent({
          id: `evt_user_${userMsg.id}`,
          timestamp: userMsg.timestamp,
          type: "chat",
          content: `用户发送消息: ${userMsg.content}`,
          location: "未知",
          mood_impact: 0,
        }).catch(console.error);

        if (manualRouteCommand) {
          const isEnterAlternate = manualRouteCommand === "enter_alternate";
          const routeProvider = isEnterAlternate ? "grok" : settings.safeRoute.provider;
          const routeModel = isEnterAlternate
            ? (settings.nsfwRoute.provider === "grok" ? settings.nsfwRoute.model : "grok-4.20-non-reasoning")
            : settings.safeRoute.model;
          const assistantMsg: Message = {
            id: (Date.now() + 1).toString(),
            role: "assistant",
            content: isEnterAlternate
              ? "已切换到备用模型模式。接下来会优先使用 Grok；发送 `D` 可切回日常模式。"
              : "已切回日常聊天模式。接下来会继续使用 DeepSeek。",
            provider: routeProvider,
            model: routeModel,
            timestamp: Date.now(),
          };

          set((state) => ({
            conversations: state.conversations.map((c) =>
              c.id === conversation!.id
                ? {
                    ...c,
                    messages: [...c.messages, assistantMsg],
                    provider: routeProvider,
                    model: routeModel,
                    manualRouteMode: isEnterAlternate ? "alternate" : "default",
                    nsfwTurnsRemaining: 0,
                    intimacyLevel: "none",
                    peakIntensity: 0,
                    afterglowTurnsRemaining: 0,
                  }
                : c
            ),
            isLoading: false,
            streamingContent: "",
          }));

          console.log(
            `[路由追踪] 手动切换模式: ${isEnterAlternate ? "alternate" : "default"} -> ${routeProvider} (${routeModel})`
          );
          return assistantMsg.content;
        }

        // 检测用户是否有生图意图
        const imageScene = detectImageIntent(content);
        if (imageScene) {
          await handleImageGeneration(conversation!.id, content, imageScene);
          return;
        }

        const routingDecision = resolveModelRoute(
          content,
          conversation,
          settings.nsfwRoutingEnabled
        );

        if (imageUrl && !settings.visionApiKey) {
          const assistantMsg: Message = {
            id: (Date.now() + 1).toString(),
            role: "assistant",
            content:
              "⚠️ 你发送了一张图片，但还没有在设置里配置多模态视觉 API Key，或者使用支持多模态的默认模型。请前往「设置」配置后再试。",
            timestamp: Date.now(),
          };
          set((state) => ({
            conversations: state.conversations.map((c) =>
              c.id === conversation!.id
                ? { ...c, messages: [...c.messages, assistantMsg] }
                : c
            ),
            isLoading: false,
            streamingContent: "",
          }));
          return assistantMsg.content;
        }

        let config;
        let selectedProvider;
        let selectedModel;

          // 只有当且仅当当前这句话确实带有图片时，才使用视觉大模型
          // 不再受历史记录影响，防止发送纯文字时误触发 Qwen 导致 500 错误
          const isVisionRequest = !!imageUrl && !!settings.visionApiKey;
          
          if (isVisionRequest) {
            // 如果有图片，且配置了视觉大模型，则走视觉路由
            config = {
              provider: settings.visionProvider,
              apiKey: settings.visionApiKey,
              baseUrl: settings.visionApiUrl,
              models: [], // 运行时不强依赖 models 列表
            };
            // 如果发了图片，尝试走多模态路由
            if (settings.visionProvider === "deepseek") {
               // 如果用户在视觉设置里选了 deepseek 并且填了 key，那就用 deepseek 的视觉模型
               selectedProvider = settings.visionProvider;
               selectedModel = settings.visionModel;
            } else {
               // 原有的阿里云/智谱视觉路由
               selectedProvider = settings.visionProvider;
               selectedModel = settings.visionModel;
            }
          } else {
            // 否则走文本模型路由
            const manualAlternateMode = conversation.manualRouteMode === "alternate";
            const selectedRoute = manualAlternateMode
              ? {
                  provider: "grok",
                  model:
                    settings.nsfwRoute.provider === "grok"
                      ? settings.nsfwRoute.model
                      : "grok-4.20-non-reasoning",
                }
              : routingDecision.routeType === "nsfw"
                ? settings.nsfwRoute
                : settings.safeRoute;
            config =
              settings.apiConfigs[selectedRoute.provider] ||
              (selectedRoute.provider === settings.activeProvider
                ? settings.getActiveConfig()
                : null);
            selectedProvider = selectedRoute.provider;
            selectedModel = selectedRoute.model;
          }

        if (!config) {
          const assistantMsg: Message = {
            id: (Date.now() + 1).toString(),
            role: "assistant",
            content:
              "⚠️ 还没有配置 API。请前往「设置」→「API 设置」中配置你的 API。",
            timestamp: Date.now(),
          };
          set((state) => ({
            conversations: state.conversations.map((c) =>
              c.id === conversation!.id
                ? { ...c, messages: [...c.messages, assistantMsg] }
                : c
            ),
            isLoading: false,
          }));
          return;
        }

        // Ollama 本地模型不需要 API Key
        if (config.provider !== "ollama" && !config.apiKey) {
          const assistantMsg: Message = {
            id: (Date.now() + 1).toString(),
            role: "assistant",
            content:
              "⚠️ 还没有配置 API Key。请前往「设置」→「API 设置」中配置你的 API Key。",
            timestamp: Date.now(),
          };
          set((state) => ({
            conversations: state.conversations.map((c) =>
              c.id === conversation!.id
                ? { ...c, messages: [...c.messages, assistantMsg] }
                : c
            ),
            isLoading: false,
          }));
          return assistantMsg.content;
        }

        try {
          const client = new AIAPIClient(config);

          // 使用统一记忆服务检索相关记忆
          let userMemories: Array<{ key: string; value: string; category?: string; previousValue?: string }> = [];
          let recentInteractions: string[] = [];
          try {
            const searchResults = await searchRelevantMemories(content, {
              layer: "semantic",
              limit: 10,
            });

            if (searchResults.length > 0) {
              userMemories = await formatMemoriesForPrompt(searchResults);
            } else {
              const allSemantic = await searchRelevantMemories("", {
                layer: "semantic",
                limit: 5,
              });
              userMemories = await formatMemoriesForPrompt(allSemantic);
            }

            recentInteractions = await getRecentInteractions(5);
          } catch (e) {
            console.error("Failed to load user memories", e);
          }

          let timelineContext = "";
          const queriedDate = parseDateQuery(content);
          if (queriedDate) {
            try {
              timelineContext = (await buildTimelineContextForDate(queriedDate)) || "";
            } catch (e) {
              console.error("Failed to load timeline context", e);
            }
          }

          // 净化历史记录和记忆，避免把整段旧会话与控制消息一起塞进上下文
          let safeHistory = selectContextWindow(
            conversation.messages,
            conversation.manualRouteMode ?? "default"
          );
          let safeMemories = userMemories;

          // 加载历史摘要，用于扩展上下文
          let historySummaries: string[] = [];
          try {
            const summaries = await getConversationSummaries(conversation.id, 3);
            historySummaries = summaries.map(s => s.summary);
          } catch (e) {
            console.error("Failed to load conversation summaries", e);
          }

          if (isVisionRequest) {
            safeHistory = conversation.messages
              .filter((m) => !m.imageUrl && !containsEmbeddedImage(m.content))
              .filter((m) => !isContextControlMessage(m))
              .slice(-4); // 发图时只保留最近少量纯文本上下文，避免历史图片把请求体撑爆
            safeMemories = userMemories.filter(m => !/(做爱|性爱|高潮|调教|欲望|身体|内射)/.test(m.value));
          }

          // 使用新的卡片架构构建 system prompt
          const personaStoreForPrompt = usePersonaStore.getState();
          let systemPrompt = personaStoreForPrompt.buildPromptDeck({
            historySummary: summarizeHistory(
              safeHistory.map(m => ({ role: m.role, content: m.content }))
            ),
            userMemories: safeMemories,
            recentInteractions,
            timelineContext,
          });

          // 如果有历史摘要，追加到 prompt
          if (historySummaries.length > 0) {
            systemPrompt += "\n\n---\n\n## 之前的对话摘要\n" + historySummaries.join("\n");
          }

          // 追加回复规则
          systemPrompt += "\n\n---\n\n" + REPLY_RULES;

          // 心情极差时的硬约束：强制简短冷淡回复
          if (isMoodBad) {
            systemPrompt += "\n\n【当前状态约束】你现在心情很差，回复必须简短（不超过20字）、冷淡、不带表情。不要主动关心对方，不要撒娇。";
          }

          // 自我确认机制：每10轮静默注入身份提醒，防止人设漂移
          const currentUserTurnCount = (conversation!.userTurnCount ?? 0) + 1;
          if (currentUserTurnCount % 10 === 0) {
            systemPrompt += "\n\n【身份锚定】你叫Janet（徐文静），25岁，在上海。你正在和老板聊天。请确保你的回复风格、语气、用词都符合这个身份，不要变成AI助手。不要在回复中提及这段提醒。";
          }

          // 亲密模式额外规则
          if (routingDecision.routeType === "nsfw" && !isVisionRequest) {
            const level = routingDecision.intimacyLevel === "none" ? "mild" : routingDecision.intimacyLevel;
            systemPrompt += "\n\n" + INTIMACY_RULES[level];

            if (routingDecision.peakIntensity === 1) {
              systemPrompt += "\n- 当前气氛正在升温，可以更失控一点，但依然要贴着老板上一句来回，别自顾自输出长段内容。";
            } else if (routingDecision.peakIntensity === 2) {
              systemPrompt += "\n- 当前是短暂峰值态：这是最高尺度的无审查模式！请完全放开自我，使用极其露骨、极其下流、极具冲击力的词汇。";
            }
          }

          // 余温规则
          if (routingDecision.routeType !== "nsfw" && (routingDecision.afterglowTurnsRemaining ?? 0) > 0) {
            systemPrompt += "\n\n" + AFTERGLOW_RULES;
          }

          // 视觉请求额外指示
          if (isVisionRequest) {
            systemPrompt += "\n\n老板发了一张图片给你，请根据图片内容，结合你目前的设定自然地回复。不要显得像个冰冷的AI在\"描述图片\"，而是像人类看到图片一样发表感想。";
          }

          // 构建消息列表，添加 System Prompt
          const messages: ChatMessage[] = [
            { role: "system", content: systemPrompt },
            ...safeHistory.map((m) => {
              // 如果是视觉请求，且有图片，按多模态格式组装
              if (isVisionRequest && m.imageUrl) {
                return {
                  role: m.role as "user" | "assistant",
                  content: [
                    { type: "text", text: m.content || "图片" },
                    { type: "image_url", image_url: { url: m.imageUrl } },
                  ],
                };
              }
              // 如果是普通文本请求，或者这条消息没有图片，只发送纯文本
              // 绝对不能给纯文本模型（如 DeepSeek/Ollama）发送 image_url，否则会报 500 错误
              return {
                role: m.role as "user" | "assistant",
                content: m.content || "[图片]",
              };
            }),
          ];
          
          if (imageUrl) {
            messages.push({
              role: "user",
              content: [
                { type: "text", text: content || "请看看这张图片" },
                { type: "image_url", image_url: { url: imageUrl } },
              ],
            });
          } else {
            messages.push({ role: "user", content });
          }

          const stream = client.streamChat({
            model: selectedModel,
            messages,
            temperature: 0.8, // 稍微提高温度让回复更有个性
            max_tokens: 1024, // 防止无限生成
            stream: !isVisionRequest, // 阿里云等某些视觉 API 对 stream 支持不好，如果发图最好关掉 stream
          });

          let fullContent = "";
          for await (const chunk of stream) {
            fullContent += chunk;
            set({ streamingContent: fullContent });
          }

          const assistantMsg: Message = {
            id: (Date.now() + 1).toString(),
            role: "assistant",
            content: fullContent,
            provider: selectedProvider,
            model: selectedModel,
            timestamp: Date.now(),
          };

          // 异步存入 SQLite 记忆库
          addChatMessage({
            id: assistantMsg.id,
            conversation_id: conversation!.id,
            role: "assistant",
            content: assistantMsg.content,
            timestamp: assistantMsg.timestamp,
          }).catch(console.error);

          addEvent({
            id: `evt_ast_${assistantMsg.id}`,
            timestamp: assistantMsg.timestamp,
            type: "chat",
            content: `Janet回复消息: ${assistantMsg.content}`,
            location: usePersonaStore.getState().lifeState.currentLocation,
            mood_impact: 0,
          }).catch(console.error);

          // 更新用户关系状态
          const personaStoreForUpdate = usePersonaStore.getState();
          personaStoreForUpdate.updateUserRelation({
            lastContactTime: Date.now(),
            totalConversations: personaStoreForUpdate.userRelation.totalConversations + 1,
          });

          set((state) => ({
            conversations: state.conversations.map((c) =>
              c.id === conversation!.id
                ? {
                    ...c,
                    messages: [...c.messages, assistantMsg],
                    provider: selectedProvider,
                    model: selectedModel,
                    manualRouteMode: c.manualRouteMode ?? "default",
                    nsfwTurnsRemaining: routingDecision.nextRemaining,
                    intimacyLevel: routingDecision.intimacyLevel,
                    peakIntensity: routingDecision.peakIntensity,
                    afterglowTurnsRemaining: routingDecision.afterglowTurnsRemaining,
                  }
                : c
            ),
            isLoading: false,
            streamingContent: "",
          }));

          conversation = {
            ...conversation,
            messages: [...conversation.messages, userMsg, assistantMsg],
            provider: selectedProvider,
            model: selectedModel,
            manualRouteMode: conversation.manualRouteMode ?? "default",
            nsfwTurnsRemaining: routingDecision.nextRemaining,
            intimacyLevel: routingDecision.intimacyLevel,
            peakIntensity: routingDecision.peakIntensity,
            afterglowTurnsRemaining: routingDecision.afterglowTurnsRemaining,
          };

          // 触发后台记忆提取器：如果未提取消息达到 20 条，触发提取
          const unextractedCount = conversation.messages.length - (conversation.lastExtractedLength || 0);
          if (unextractedCount >= 20) {
            get().triggerMemoryExtraction();
          }

          // 人设一致性检查：每5轮异步执行
          const assistantReplies = conversation.messages.filter(
            (m) => m.role === "assistant" && !isContextControlMessage(m)
          );
          if (assistantReplies.length > 0 && assistantReplies.length % 5 === 0) {
            checkPersonaConsistency(assistantReplies.slice(-5)).catch(console.error);
          }

          // 打印隐形的模型追踪日志，不破坏前端UI沉浸感
          console.log(
            `[路由追踪] 当前回复使用的模型: ${selectedProvider} (${selectedModel}) | Intensity: ${routingDecision.peakIntensity} | NSFW: ${routingDecision.routeType}`
          );

          return fullContent;
        } catch (error) {
          console.error("发送消息失败:", error);
          const errorMsg: Message = {
            id: (Date.now() + 1).toString(),
            role: "assistant",
            content: `❌ 请求失败: ${error instanceof Error ? error.message : "未知错误"}`,
            provider: selectedProvider,
            model: selectedModel,
            timestamp: Date.now(),
          };
          set((state) => ({
            conversations: state.conversations.map((c) =>
              c.id === conversation!.id
                ? { ...c, messages: [...c.messages, errorMsg] }
                : c
            ),
            isLoading: false,
            streamingContent: "",
          }));
          throw error;
        }
      },

      getActiveConversation: () => {
        const state = get();
        return (
          state.conversations.find(
            (c) => c.id === state.activeConversationId
          ) || null
        );
      },

      getMessages: () => {
        const conversation = get().getActiveConversation();
        return conversation?.messages || [];
      },

      triggerMemoryExtraction: async () => {
        const state = get();
        const conversation = state.getActiveConversation();
        if (!conversation) return;

        const lastExtracted = conversation.lastExtractedLength || 0;
        const unextractedMessages = conversation.messages.slice(lastExtracted);

        if (unextractedMessages.length === 0) return;

        try {
          // 1. 提取长期记忆
          await extractMemoriesFromConversation(unextractedMessages);

          // 2. 生成对话摘要并存储（每20条消息生成一个摘要）
          const { summary, topics, messageCount } = generateConversationSummary(
            unextractedMessages.map(m => ({ role: m.role, content: m.content }))
          );

          if (summary && messageCount > 0) {
            const startTime = unextractedMessages[0]?.timestamp || Date.now();
            const endTime = unextractedMessages[unextractedMessages.length - 1]?.timestamp || Date.now();

            await addConversationSummary({
              id: `summary_${conversation.id}_${endTime}`,
              conversation_id: conversation.id,
              summary,
              topics: topics.join(","),
              message_count: messageCount,
              start_time: startTime,
              end_time: endTime,
              created_at: Date.now(),
            });
            console.log("[ChatStore] 对话摘要已保存:", summary);
          }

          // 更新最后提取的长度
          set((state) => ({
            conversations: state.conversations.map((c) =>
              c.id === conversation.id
                ? { ...c, lastExtractedLength: c.messages.length }
                : c
            ),
          }));
        } catch (error) {
          console.error("Memory extraction failed:", error);
        }
      },
    }),
    {
      name: "janet-chat",
      merge: (persisted, current) => {
        const persistedState = (persisted as Partial<ChatState>) || {};
        const conversations = (persistedState.conversations || current.conversations).map((conversation) => ({
          ...conversation,
          // 清理持久化存储中的大体积 Base64 图片，防止 localStorage 爆栈 (QuotaExceededError)
          messages: conversation.messages.map(m => {
            if (m.imageUrl && m.imageUrl.startsWith("data:image")) {
              return { ...m, imageUrl: undefined, content: "[图片已过期]" };
            }
            return m;
          }),
          nsfwTurnsRemaining: conversation.nsfwTurnsRemaining ?? 0,
          intimacyLevel: conversation.intimacyLevel ?? "none",
          peakIntensity: conversation.peakIntensity ?? 0,
          afterglowTurnsRemaining: conversation.afterglowTurnsRemaining ?? 0,
        }));
        return {
          ...current,
          ...persistedState,
          conversations,
        };
      },
      partialize: (state) => ({
        conversations: state.conversations,
        activeConversationId: state.activeConversationId,
      }),
    }
  )
);

// 检测用户消息中的生图意图
function detectImageIntent(content: string): ImageScene | null {
  // 画画/插画相关
  if (/画.*(?:一幅|一张|个|下)|(?:帮我|给我).*画|画.*画|插画|绘图/.test(content)) {
    return "drawing";
  }
  
  // 自拍相关
  if (/自拍|拍.*(?:自己|照片|照)|来.*张.*(?:自拍|照)|看看.*你/.test(content)) {
    return "selfie";
  }
  
  // 朋友圈/日常照片
  if (/朋友圈|日常|生活.*照|发.*图|看看.*(?:风景|环境|周围)/.test(content)) {
    return "moment";
  }
  
  // 朋友/闺蜜的照片
  if (/苏然|晓夏|林晓夏|予薇|张予薇|意浓|陈意浓/.test(content) && /照片|看看|图|长什么样/.test(content)) {
    return "friend";
  }
  
  // 日记插画
  if (/日记.*(?:插图|插画|配图)|画.*日记/.test(content)) {
    return "diary";
  }
  
  return null;
}

// 处理图片生成
async function handleImageGeneration(
  conversationId: string,
  content: string,
  scene: ImageScene
): Promise<void> {
  const settings = useSettingsStore.getState();
  const comfyuiConfig = settings.getComfyUIConfig();
  
  if (!comfyuiConfig.enabled) {
    const errorMsg: Message = {
      id: Date.now().toString(),
      role: "assistant",
      content: "🎨 生图功能还没开启呢~ 去「设置」→「生图设置」里打开吧！",
      timestamp: Date.now(),
    };
    useChatStore.getState().appendMessageToConversation(conversationId, errorMsg);
    useChatStore.setState({ isLoading: false });
    return;
  }

  // 场景对应的提示文案
  const sceneMessages: Record<ImageScene, { loading: string; success: string; error: string }> = {
    selfie: {
      loading: "📸 正在拍照呢，摆个好看的pose~",
      success: "拍好啦！看看怎么样~ 📷",
      error: "😢 拍照失败了",
    },
    drawing: {
      loading: "🎨 正在画画呢，稍等一下哦~",
      success: "画好啦！希望你喜欢~ 💕",
      error: "😢 画画失败了",
    },
    moment: {
      loading: "📱 正在发朋友圈，配个图~",
      success: "发好啦！来看看~ ✨",
      error: "😢 图片生成失败了",
    },
    diary: {
      loading: "📝 正在画日记插画~",
      success: "插画画好啦~ 📖",
      error: "😢 插画生成失败了",
    },
    friend: {
      loading: "🔍 找找她的照片在哪...",
      success: "找到了！给你看~",
      error: "😢 没找到照片",
    },
  };

  const msgs = sceneMessages[scene];

  const loadingMsg: Message = {
    id: Date.now().toString(),
    role: "assistant",
    content: msgs.loading,
    timestamp: Date.now(),
  };
  useChatStore.getState().appendMessageToConversation(conversationId, loadingMsg);

  try {
    let result;
    
    if (scene === "drawing") {
      const topic = content.replace(/画.*(?:一幅|一张|个|下)|(?:帮我|给我).*画|画.*画|插画|绘图/g, "").trim() || "beautiful scene";
      result = await generateDrawingForUser(comfyuiConfig, topic);
    } else if (scene === "selfie") {
      result = await generateSelfie(comfyuiConfig);
    } else if (scene === "friend") {
      // 提取朋友名字并映射到静态资源
      let friendImg = "";
      // Tauri 中通过 tauri:// 协议或绝对路径访问可能需要特别处理，为了简单起见，如果前端放在 public/docs 下可以通过 /docs/assets 访问。
      // 假设当前项目是将 docs 放在根目录，Vite 开发服务器默认可能无法访问。
      // 为了让前端 img 标签能显示，我们尝试使用 @tauri-apps/api/core 的 convertFileSrc 或者直接发相对路径（需要将资源放到 public 下）。
      // 考虑到你的文件结构，我们暂时用相对路径试试，如果图片加载失败再想办法。
      if (content.includes("苏然")) friendImg = "/docs/assets/苏然.jpeg";
      else if (content.includes("晓夏") || content.includes("林晓夏")) friendImg = "/docs/assets/林晓夏.jpeg";
      else if (content.includes("予薇") || content.includes("张予薇")) friendImg = "/docs/assets/张予薇.jpeg";
      else if (content.includes("意浓") || content.includes("陈意浓")) friendImg = "/docs/assets/陈意浓.jpeg";
      
      if (friendImg) {
        // 直接返回静态图片路径，不走 ComfyUI 生成
        result = { success: true, imageUrl: friendImg, promptId: "" };
      } else {
        result = { success: false, error: "没找到她的照片" };
      }
    } else {
      result = await generateImage(comfyuiConfig, scene, {
        content: content,
      });
    }

    if (result.success && result.imageUrl) {
      const cachedImageUrl = await cacheImageFromComfyUI(result.imageUrl, `chat-${Date.now()}`);
      const displayUrl = isLocalCachedPath(cachedImageUrl) ? cachedImageUrl : result.imageUrl;
      const imageMsg: Message = {
        id: Date.now().toString(),
        role: "assistant",
        content: `![generated](${displayUrl})\n\n${msgs.success}`,
        timestamp: Date.now(),
      };
      useChatStore.getState().appendMessageToConversation(conversationId, imageMsg);
    } else {
      const errorMsg: Message = {
        id: Date.now().toString(),
        role: "assistant",
        content: `${msgs.error}: ${result.error || "未知错误"}`,
        timestamp: Date.now(),
      };
      useChatStore.getState().appendMessageToConversation(conversationId, errorMsg);
    }
  } catch (error) {
    console.error("[ChatStore] 图片生成失败:", error);
    const errorMsg: Message = {
      id: Date.now().toString(),
      role: "assistant",
      content: `${msgs.error}，要不再试一次？`,
      timestamp: Date.now(),
    };
    useChatStore.getState().appendMessageToConversation(conversationId, errorMsg);
  }

  useChatStore.setState({ isLoading: false });
}
