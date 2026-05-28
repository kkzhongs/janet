import { create } from "zustand";
import { persist } from "zustand/middleware";
import { APIConfig } from "@/services/api/types";
import { PROVIDER_CONFIGS, getModelsByProvider } from "@/services/api/providers";

interface ModelRoute {
  provider: string;
  model: string;
}

interface SettingsState {
  apiConfigs: Record<string, APIConfig>;
  activeProvider: string;
  activeModel: string;
  nsfwRoutingEnabled: boolean;
  safeRoute: ModelRoute;
  nsfwRoute: ModelRoute;

  autoMemory: boolean;
  semanticMemory: boolean;

  themeColor: string;

  telegramBotEnabled: boolean;
  telegramBotToken: string;
  telegramChatId: string;
  telegramProxyUrl: string;

  visionProvider: string;
  visionApiKey: string;
  visionApiUrl: string;
  visionModel: string;

  wanxApiKey: string;

  desktopPetEnabled: boolean;

  userCityOverride: string;

  setApiKey: (provider: string, apiKey: string) => void;
  setBaseUrl: (provider: string, baseUrl: string) => void;
  setActiveProvider: (provider: string) => void;
  setActiveModel: (model: string) => void;
  setSafeRoute: (route: ModelRoute) => void;
  setNsfwRoute: (route: ModelRoute) => void;
  setNsfwRoutingEnabled: (enabled: boolean) => void;
  toggleAutoMemory: () => void;
  toggleSemanticMemory: () => void;
  setThemeColor: (color: string) => void;
  setTelegramBotEnabled: (enabled: boolean) => void;
  setTelegramBotToken: (token: string) => void;
  setTelegramChatId: (chatId: string) => void;
  setTelegramProxyUrl: (url: string) => void;
  setVisionProvider: (provider: string) => void;
  setVisionApiKey: (key: string) => void;
  setVisionApiUrl: (url: string) => void;
  setVisionModel: (model: string) => void;
  setWanxApiKey: (key: string) => void;
  setDesktopPetEnabled: (enabled: boolean) => void;
  setUserCityOverride: (city: string) => void;
  getActiveConfig: () => APIConfig | null;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      apiConfigs: {
        ollama: {
          provider: "ollama",
          apiKey: "",
          baseUrl: "http://localhost:11434/v1",
          models: [],
        },
      },
      activeProvider: "ollama",
      activeModel: "janet",
      nsfwRoutingEnabled: true,
      safeRoute: {
        provider: "deepseek",
        model: "deepseek-chat", // DeepSeek V3/V4 官方推荐统一使用此标识符
      },
      nsfwRoute: {
        provider: "grok",
        model: "grok-4.20-non-reasoning",
      },

      autoMemory: true,
      semanticMemory: true,

      themeColor: "janet",

      telegramBotEnabled: false,
      telegramBotToken: "",
      telegramChatId: "",
      telegramProxyUrl: "https://api.telegram.org",

      visionProvider: "aliyun",
      visionApiKey: "",
      visionApiUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
      visionModel: "qwen-vl-max",

      wanxApiKey: "sk-2686345afd36475da5f5dd5ffba4027e",

      desktopPetEnabled: false,

      userCityOverride: "",

      setApiKey: (provider, apiKey) =>
        set((state) => {
          const config = PROVIDER_CONFIGS[provider];
          return {
            apiConfigs: {
              ...state.apiConfigs,
              [provider]: {
                provider,
                apiKey,
                baseUrl: state.apiConfigs[provider]?.baseUrl || config?.baseUrl,
                models: state.apiConfigs[provider]?.models || getModelsByProvider(provider),
              },
            },
          };
        }),

      setBaseUrl: (provider, baseUrl) =>
        set((state) => ({
          apiConfigs: {
            ...state.apiConfigs,
            [provider]: {
              provider,
              apiKey: state.apiConfigs[provider]?.apiKey || "",
              baseUrl,
              models: state.apiConfigs[provider]?.models || getModelsByProvider(provider),
            },
          },
        })),

      setActiveProvider: (provider) =>
        set((state) => ({
          activeProvider: provider,
          activeModel:
            getModelsByProvider(provider)[0]?.id ||
            state.activeModel,
        })),

      setActiveModel: (model) =>
        set({ activeModel: model }),

      setSafeRoute: (route) =>
        set({ safeRoute: route }),

      setNsfwRoute: (route) =>
        set({ nsfwRoute: route }),

      setNsfwRoutingEnabled: (enabled) =>
        set({ nsfwRoutingEnabled: enabled }),

      toggleAutoMemory: () =>
        set((state) => ({ autoMemory: !state.autoMemory })),

      toggleSemanticMemory: () =>
        set((state) => ({ semanticMemory: !state.semanticMemory })),

      setThemeColor: (color) =>
        set({ themeColor: color }),

      setTelegramBotEnabled: (enabled) => set({ telegramBotEnabled: enabled }),
      setTelegramBotToken: (token) => set({ telegramBotToken: token }),
      setTelegramChatId: (chatId) => set({ telegramChatId: chatId }),
      setTelegramProxyUrl: (url) => set({ telegramProxyUrl: url }),

      setVisionProvider: (provider) => set({ visionProvider: provider }),
      setVisionApiKey: (key) => set({ visionApiKey: key }),
      setVisionApiUrl: (url) => set({ visionApiUrl: url }),
      setVisionModel: (model) => set({ visionModel: model }),

      setWanxApiKey: (key) => set({ wanxApiKey: key }),

      setDesktopPetEnabled: (enabled) => set({ desktopPetEnabled: enabled }),

      setUserCityOverride: (city) => set({ userCityOverride: city }),

      getActiveConfig: () => {
        const state = get();
        const current = state.apiConfigs[state.activeProvider];
        if (current) {
          return {
            ...current,
            models: current.models.length > 0 ? current.models : getModelsByProvider(state.activeProvider),
          };
        }
        const fallback = PROVIDER_CONFIGS[state.activeProvider];
        if (!fallback) return null;
        return {
          provider: state.activeProvider,
          apiKey: "",
          baseUrl: fallback.baseUrl,
          models: getModelsByProvider(state.activeProvider),
        };
      },
    }),
    {
      name: "janet-settings",
    }
  )
);
