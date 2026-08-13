import { create } from "zustand";
import { persist } from "zustand/middleware";
import { APIConfig } from "@/services/api/types";
import { PROVIDER_CONFIGS, getModelsByProvider } from "@/services/api/providers";
import {
  loadApiKeyCredential,
  loadVisionApiKeyCredential,
  loadWanxApiKeyCredential,
  saveApiKeyCredential,
  saveVisionApiKeyCredential,
  saveWanxApiKeyCredential,
} from "@/services/credentialStore";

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
  memoryProvider: string;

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
  authorizedWorkspacePath: string;
  voiceReplyEnabled: boolean;
  voiceRootDir: string;
  voiceReferenceAudio: string;
  voiceReferenceText: string;
  voiceReferenceLanguage: string;
  voiceSpeed: number;

  setApiKey: (provider: string, apiKey: string) => Promise<void>;
  setBaseUrl: (provider: string, baseUrl: string) => void;
  setActiveProvider: (provider: string) => void;
  setActiveModel: (model: string) => void;
  setSafeRoute: (route: ModelRoute) => void;
  setNsfwRoute: (route: ModelRoute) => void;
  setNsfwRoutingEnabled: (enabled: boolean) => void;
  toggleAutoMemory: () => void;
  toggleSemanticMemory: () => void;
  setMemoryProvider: (provider: string) => void;
  setThemeColor: (color: string) => void;
  setTelegramBotEnabled: (enabled: boolean) => void;
  setTelegramBotToken: (token: string) => void;
  setTelegramChatId: (chatId: string) => void;
  setTelegramProxyUrl: (url: string) => void;
  setVisionProvider: (provider: string) => void;
  setVisionApiKey: (key: string) => Promise<void>;
  setVisionApiUrl: (url: string) => void;
  setVisionModel: (model: string) => void;
  setWanxApiKey: (key: string) => Promise<void>;
  setDesktopPetEnabled: (enabled: boolean) => void;
  setUserCityOverride: (city: string) => void;
  setAuthorizedWorkspacePath: (path: string) => void;
  setVoiceSettings: (settings: Partial<Pick<SettingsState, "voiceReplyEnabled" | "voiceRootDir" | "voiceReferenceAudio" | "voiceReferenceText" | "voiceReferenceLanguage" | "voiceSpeed">>) => void;
  hydrateSecrets: () => Promise<void>;
  getActiveConfig: () => APIConfig | null;
}

function purgePersistedSecrets(): void {
  if (typeof window === "undefined") return;

  try {
    const raw = window.localStorage.getItem("janet-settings");
    if (!raw) return;

    const parsed = JSON.parse(raw);
    const state = parsed?.state;
    if (!state || typeof state !== "object") return;

    if (state.apiConfigs && typeof state.apiConfigs === "object") {
      state.apiConfigs = Object.fromEntries(
        Object.entries(state.apiConfigs).map(([provider, config]) => [
          provider,
          { ...(config as APIConfig), apiKey: "" },
        ])
      );
    }
    state.telegramBotEnabled = false;
    state.telegramBotToken = "";
    state.visionApiKey = "";
    state.wanxApiKey = "";
    window.localStorage.setItem("janet-settings", JSON.stringify(parsed));
  } catch (error) {
    console.warn("[Settings] 清理旧版明文凭据失败:", error);
  }
}

purgePersistedSecrets();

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
      memoryProvider: "off",

      themeColor: "janet",

      telegramBotEnabled: false,
      telegramBotToken: "",
      telegramChatId: "",
      telegramProxyUrl: "https://api.telegram.org",

      visionProvider: "aliyun",
      visionApiKey: "",
      visionApiUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
      visionModel: "qwen-vl-max",

      wanxApiKey: "",

      desktopPetEnabled: false,

      userCityOverride: "",
      authorizedWorkspacePath: "",
      voiceReplyEnabled: false, voiceRootDir: "G:\\F\\f\\GPT-SoVITS", voiceReferenceAudio: "", voiceReferenceText: "", voiceReferenceLanguage: "zh", voiceSpeed: 1,

      setApiKey: async (provider, apiKey) => {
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
        });
        await saveApiKeyCredential(provider, apiKey);
      },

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
      setMemoryProvider: (memoryProvider) => set({ memoryProvider }),

      setThemeColor: (color) =>
        set({ themeColor: color }),

      setTelegramBotEnabled: (enabled) => set({ telegramBotEnabled: enabled }),
      setTelegramBotToken: (token) => set({ telegramBotToken: token }),
      setTelegramChatId: (chatId) => set({ telegramChatId: chatId }),
      setTelegramProxyUrl: (url) => set({ telegramProxyUrl: url }),

      setVisionProvider: (provider) => set({ visionProvider: provider }),
      setVisionApiKey: async (visionApiKey) => {
        set({ visionApiKey });
        await saveVisionApiKeyCredential(visionApiKey);
      },
      setVisionApiUrl: (url) => set({ visionApiUrl: url }),
      setVisionModel: (model) => set({ visionModel: model }),

      setWanxApiKey: async (wanxApiKey) => {
        set({ wanxApiKey });
        await saveWanxApiKeyCredential(wanxApiKey);
      },

      setDesktopPetEnabled: (enabled) => set({ desktopPetEnabled: enabled }),

      setUserCityOverride: (city) => set({ userCityOverride: city }),
      setAuthorizedWorkspacePath: (path) => set({ authorizedWorkspacePath: path }),
      setVoiceSettings: (settings) => set(settings),

      hydrateSecrets: async () => {
        const providers = Object.keys(PROVIDER_CONFIGS);
        const [entries, visionApiKey, wanxApiKey] = await Promise.all([
          Promise.all(
          providers.map(async (provider) => {
            try {
              return [provider, await loadApiKeyCredential(provider)] as const;
            } catch (error) {
              console.warn(`[Settings] Failed to load credential for ${provider}:`, error);
              return [provider, null] as const;
            }
          }),
          ),
          loadVisionApiKeyCredential().catch((error) => {
            console.warn("[Settings] Failed to load vision credential:", error);
            return null;
          }),
          loadWanxApiKeyCredential().catch((error) => {
            console.warn("[Settings] Failed to load Wanx credential:", error);
            return null;
          }),
        ]);
        set((state) => ({
          apiConfigs: entries.reduce((configs, [provider, apiKey]) => {
            if (apiKey) {
              configs[provider] = {
                provider,
                apiKey,
                baseUrl: state.apiConfigs[provider]?.baseUrl || PROVIDER_CONFIGS[provider]?.baseUrl,
                models: state.apiConfigs[provider]?.models || getModelsByProvider(provider),
              };
            }
            return configs;
          }, { ...state.apiConfigs } as Record<string, APIConfig>),
          visionApiKey: visionApiKey || "",
          wanxApiKey: wanxApiKey || "",
        }));
      },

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
      partialize: (state) => ({
        ...state,
        apiConfigs: Object.fromEntries(
          Object.entries(state.apiConfigs).map(([provider, config]) => [
            provider,
            { ...config, apiKey: "" },
          ])
        ),
        telegramBotEnabled: false,
        telegramBotToken: "",
        visionApiKey: "",
        wanxApiKey: "",
      }),
      merge: (persistedState, currentState) => {
        const persisted = (persistedState || {}) as Partial<SettingsState>;
        if (persisted.voiceRootDir === "F:\\f\\GPT-SoVITS") {
          persisted.voiceRootDir = "G:\\F\\f\\GPT-SoVITS";
        }
        if (persisted.voiceReferenceAudio?.startsWith("F:\\f\\GPT-SoVITS\\")) {
          persisted.voiceReferenceAudio = persisted.voiceReferenceAudio.replace("F:\\f\\GPT-SoVITS\\", "G:\\F\\f\\GPT-SoVITS\\");
        }
        if (persisted.authorizedWorkspacePath?.startsWith("F:\\janet\\")) {
          persisted.authorizedWorkspacePath = persisted.authorizedWorkspacePath.replace("F:\\janet\\", "G:\\F\\janet\\");
        }
        const persistedConfigs = persisted.apiConfigs || {};
        return {
          ...currentState,
          ...persisted,
          apiConfigs: Object.fromEntries(
            Object.entries({
              ...currentState.apiConfigs,
              ...persistedConfigs,
            }).map(([provider, config]) => [
              provider,
              { ...config, apiKey: "" },
            ])
          ),
          telegramBotEnabled: false,
          telegramBotToken: "",
          visionApiKey: "",
          wanxApiKey: "",
        };
      },
    }
  )
);
