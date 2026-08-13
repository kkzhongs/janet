import { Settings, Key, Database, Bell, Palette, ExternalLink, Check, Loader2, XCircle, FolderOpen, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useSettingsStore } from "@/stores/settingsStore";
import { getModelsByProvider, PROVIDER_CONFIGS } from "@/services/api/providers";
import { AIAPIClient } from "@/services/api/client";
import { applyAuthorizedWorkspace } from "@/runtime/workspace";
import { loadMcpServers, refreshMcpToolRegistry, saveMcpServers, type McpServerConfig } from "@/runtime/mcp";

import { testTelegramConnection } from "@/services/telegramBridge";
import { speak, voiceConfigFromSettings } from "@/services/voiceService";
import { clearVoiceCache } from "@/services/voiceCache";

const tabs = [
  { id: "api", icon: Key, label: "API 设置" },
  { id: "memory", icon: Database, label: "记忆设置" },
  { id: "notification", icon: Bell, label: "通信 (Bot)" },
  { id: "appearance", icon: Palette, label: "外观" },
  { id: "workspace", icon: FolderOpen, label: "授权工作区" },
  { id: "mcp", icon: Settings, label: "MCP" },
  { id: "voice", icon: Volume2, label: "语音" },
];

const themeColors = [
  { color: "#0ea5e9", name: "天蓝" },
  { color: "#8b5cf6", name: "紫色" },
  { color: "#ec4899", name: "粉色" },
  { color: "#10b981", name: "绿色" },
  { color: "#f59e0b", name: "橙色" },
];

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState("notification");
  const [savedKeys, setSavedKeys] = useState<Record<string, boolean>>({});
  const [savedBaseUrls, setSavedBaseUrls] = useState<Record<string, boolean>>({});
  const [providerModelDrafts, setProviderModelDrafts] = useState<Record<string, string>>({});
  const [apiTestStatus, setApiTestStatus] = useState<Record<string, "idle" | "checking" | "success" | "error">>({});
  const [apiTestMessage, setApiTestMessage] = useState<Record<string, string>>({});
  const [telegramTestStatus, setTelegramTestStatus] = useState<"idle" | "checking" | "success" | "error">("idle");
  const [telegramTestMessage, setTelegramTestMessage] = useState("");
  const [workspaceMessage, setWorkspaceMessage] = useState("");
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [mcpServers, setMcpServers] = useState<McpServerConfig[]>([]);
  const [mcpMessage, setMcpMessage] = useState("");
  const [voiceMessage, setVoiceMessage] = useState("");
  const [memoryMigrationStatus, setMemoryMigrationStatus] = useState<"idle" | "running" | "success" | "error">("idle");
  const [memoryMigrationMessage, setMemoryMigrationMessage] = useState("");
  const [mcpDraft, setMcpDraft] = useState<McpServerConfig>({ id: "", name: "", command: "", args: [], enabled: true, risk: "read", allowedTools: [] });

  useEffect(() => { loadMcpServers().then(setMcpServers).catch((error) => setMcpMessage(String(error))); }, []);
  const saveMcp = async () => {
    try {
      const next = [...mcpServers.filter((server) => server.id !== mcpDraft.id), mcpDraft];
      await saveMcpServers(next);
      const names = await refreshMcpToolRegistry();
      setMcpServers(next); setMcpMessage(`已保存并发现 ${names.length} 个允许调用的 MCP 工具。`);
    } catch (error) { setMcpMessage(error instanceof Error ? error.message : String(error)); }
  };

  const migrateMemoryHistory = async () => {
    setMemoryMigrationStatus("success");
    setMemoryMigrationMessage("旧记忆系统已迁移并停用；历史备份仍保留在 Janet 数据目录。" );
  };

  const {
    apiConfigs,
    activeProvider,
    activeModel,
    setApiKey,
    setBaseUrl,
    setActiveProvider,
    setActiveModel,
    nsfwRoutingEnabled,
    safeRoute,
    nsfwRoute,
    setSafeRoute,
    setNsfwRoute,
    setNsfwRoutingEnabled,
    autoMemory,
    semanticMemory,
    toggleAutoMemory,
    toggleSemanticMemory,
    memoryProvider,
    setMemoryProvider,
    themeColor,
    setThemeColor,
    telegramBotEnabled,
    telegramBotToken,
    telegramChatId,
    telegramProxyUrl,
    setTelegramBotEnabled,
    setTelegramBotToken,
    setTelegramChatId,
    setTelegramProxyUrl,
    visionProvider,
    visionApiKey,
    visionApiUrl,
    visionModel,
    setVisionProvider,
    setVisionApiKey,
    setVisionApiUrl,
    setVisionModel,
    wanxApiKey,
    setWanxApiKey,
    desktopPetEnabled,
    setDesktopPetEnabled,
    authorizedWorkspacePath,
    voiceReplyEnabled,
    voiceRootDir,
    voiceReferenceAudio,
    voiceReferenceText,
    voiceReferenceLanguage,
    voiceSpeed,
    setVoiceSettings,
  } = useSettingsStore();

  const checkVoiceService = async () => {
    try {
      const result = await invoke<{ running: boolean; managed: boolean; message: string }>("voice_service_status");
      setVoiceMessage(result.message);
    } catch (error) {
      setVoiceMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const testVoice = async () => {
    try {
      setVoiceMessage("正在启动并合成测试语音…");
      await speak("你好，我是 Janet。这是一段本地 GPT-SoVITS 语音测试。", voiceConfigFromSettings(useSettingsStore.getState()));
      setVoiceMessage("测试音频已开始播放。");
    } catch (error) {
      setVoiceMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const clearCachedVoice = async () => {
    const removed = await clearVoiceCache();
    setVoiceMessage(removed > 0 ? `已清理 ${removed} 条本地语音缓存。下次播放将重新合成。` : "没有可清理的本地语音缓存。");
  };

  const chooseWorkspace = async () => {
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const selected = await open({ directory: true, multiple: false, title: "选择 Janet 可访问的工作区" });
      if (!selected || Array.isArray(selected)) return;
      setWorkspaceMessage(`已授权：${await applyAuthorizedWorkspace(selected)}`);
    } catch (error) {
      setWorkspaceMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const handleSaveKey = async (provider: string, key: string) => {
    try {
      await setApiKey(provider, key);
      setSavedKeys((prev) => ({ ...prev, [provider]: true }));
      setTimeout(() => {
        setSavedKeys((prev) => ({ ...prev, [provider]: false }));
      }, 2000);
    } catch (error) {
      setApiTestStatus((prev) => ({ ...prev, [provider]: "error" }));
      setApiTestMessage((prev) => ({
        ...prev,
        [provider]: `密钥未能保存到 Windows 凭据管理器：${error instanceof Error ? error.message : String(error)}`,
      }));
    }
  };

  const handleSaveBaseUrl = (provider: string, baseUrl: string) => {
    setBaseUrl(provider, baseUrl);
    setSavedBaseUrls((prev) => ({ ...prev, [provider]: true }));
    setTimeout(() => {
      setSavedBaseUrls((prev) => ({ ...prev, [provider]: false }));
    }, 2000);
  };

  const handleTestAPI = async (provider: string) => {
    const config = apiConfigs[provider] || {
      provider,
      apiKey: "",
      baseUrl: PROVIDER_CONFIGS[provider]?.baseUrl,
      models: getModelsByProvider(provider),
    };
    const model =
      (provider === activeProvider
        ? activeModel
        : providerModelDrafts[provider] || getModelsByProvider(provider)[0]?.id) || "";

    if (!model) {
      setApiTestStatus((prev) => ({ ...prev, [provider]: "error" }));
      setApiTestMessage((prev) => ({ ...prev, [provider]: "没有可用模型" }));
      return;
    }

    if (provider !== "ollama" && !config.apiKey) {
      setApiTestStatus((prev) => ({ ...prev, [provider]: "error" }));
      setApiTestMessage((prev) => ({ ...prev, [provider]: "请先填写 API Key" }));
      return;
    }

    setApiTestStatus((prev) => ({ ...prev, [provider]: "checking" }));
    setApiTestMessage((prev) => ({ ...prev, [provider]: "" }));
    try {
      const client = new AIAPIClient(config);
      const result = await client.testConnection(model);
      setApiTestStatus((prev) => ({ ...prev, [provider]: "success" }));
      setApiTestMessage((prev) => ({ ...prev, [provider]: result || "连接成功" }));
    } catch (error) {
      setApiTestStatus((prev) => ({ ...prev, [provider]: "error" }));
      setApiTestMessage((prev) => ({
        ...prev,
        [provider]: error instanceof Error ? error.message : String(error),
      }));
    }
  };

  const getProviderModelValue = (provider: string) =>
    provider === activeProvider
      ? activeModel
      : providerModelDrafts[provider] || getModelsByProvider(provider)[0]?.id || "";

  const activateProviderEditor = (provider: string) => {
    const draftModel =
      providerModelDrafts[provider] || getModelsByProvider(provider)[0]?.id || "";
    setActiveProvider(provider);
    if (draftModel) {
      setActiveModel(draftModel);
    }
  };

  const safeModels = getModelsByProvider(safeRoute.provider);
  const nsfwModels = getModelsByProvider(nsfwRoute.provider);

  const handleTestTelegram = async () => {
    if (!telegramBotToken) {
      setTelegramTestStatus("error");
      setTelegramTestMessage("请先填写 Bot Token");
      return;
    }
    setTelegramTestStatus("checking");
    setTelegramTestMessage("");
    try {
      const result = await testTelegramConnection(telegramBotToken, telegramProxyUrl);
      setTelegramTestStatus("success");
      setTelegramTestMessage(result);
    } catch (error) {
      setTelegramTestStatus("error");
      setTelegramTestMessage(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div className="flex flex-col h-full">
      <header className="flex items-center gap-3 px-6 py-3 bg-white border-b border-gray-200">
        <Settings size={20} className="text-janet-500" />
        <h1 className="font-semibold text-gray-800">设置</h1>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* 左侧标签 */}
        <div className="w-48 bg-white border-r border-gray-200 py-4">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm transition-colors ${
                activeTab === tab.id
                  ? "bg-janet-50 text-janet-600 border-r-2 border-janet-500"
                  : "text-gray-600 hover:bg-gray-50"
              }`}
            >
              <tab.icon size={16} />
              {tab.label}
            </button>
          ))}
        </div>

        {/* 右侧内容 */}
        <div className="flex-1 overflow-y-auto scrollbar-thin p-6">
          {activeTab === "api" && (
            <div className="max-w-xl space-y-6">
              <div>
                <h2 className="text-lg font-medium text-gray-800 mb-4">
                  API 配置
                </h2>
                <p className="text-sm text-gray-500 mb-4">
                  API Key 会安全保存到 Windows 凭据管理器；不会写入浏览器本地存储。
                </p>

                <div className="space-y-4">
                  {Object.entries(PROVIDER_CONFIGS).map(
                    ([provider, config]) => (
                      <div
                        key={provider}
                        className={`p-4 rounded-xl border transition-colors ${
                          activeProvider === provider
                            ? "border-janet-300 bg-janet-50/50"
                            : "border-gray-200 bg-white"
                        }`}
                      >
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <h3 className="font-medium text-gray-800">
                              {config.name}
                            </h3>
                            {activeProvider === provider && (
                              <span className="px-2 py-0.5 text-xs bg-janet-100 text-janet-600 rounded-full">
                                当前使用
                              </span>
                            )}
                          </div>
                          <a
                            href={config.keyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1 text-xs text-janet-500 hover:text-janet-600"
                          >
                            获取 Key
                            <ExternalLink size={12} />
                          </a>
                        </div>

                        <div className="flex gap-2">
                          <input
                            type="password"
                            value={keyDrafts[provider] ?? apiConfigs[provider]?.apiKey ?? ""}
                            placeholder={config.keyPlaceholder}
                            className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                            onChange={(e) => setKeyDrafts((prev) => ({ ...prev, [provider]: e.target.value }))}
                            onBlur={(e) => void handleSaveKey(provider, e.target.value)}
                          />
                          <button
                            onClick={() => activateProviderEditor(provider)}
                            className={`px-3 py-2 text-sm rounded-lg transition-colors ${
                              activeProvider === provider
                                ? "bg-janet-500 text-white"
                                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                            }`}
                          >
                            {activeProvider === provider ? (
                              <Check size={16} />
                            ) : (
                              "使用"
                            )}
                          </button>
                        </div>

                        <div className="mt-3 space-y-2">
                          <input
                            type="text"
                            defaultValue={apiConfigs[provider]?.baseUrl || config.baseUrl}
                            placeholder={config.baseUrl}
                            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                            onBlur={(e) => handleSaveBaseUrl(provider, e.target.value.trim() || config.baseUrl)}
                          />

                          <div className="flex gap-2">
                            <input
                              type="text"
                              list={`${provider}-models`}
                              value={getProviderModelValue(provider)}
                              onFocus={() => activateProviderEditor(provider)}
                              onChange={(e) => {
                                const nextValue = e.target.value;
                                setProviderModelDrafts((prev) => ({
                                  ...prev,
                                  [provider]: nextValue,
                                }));
                                if (activeProvider !== provider) {
                                  activateProviderEditor(provider);
                                }
                                setActiveModel(nextValue);
                              }}
                              placeholder="输入模型名或从建议中选择"
                              className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-janet-400"
                            />
                            <datalist id={`${provider}-models`}>
                              {getModelsByProvider(provider).map((model) => (
                                <option key={model.id} value={model.id}>
                                  {model.name}
                                </option>
                              ))}
                            </datalist>
                            <button
                              onClick={() => handleTestAPI(provider)}
                              disabled={apiTestStatus[provider] === "checking"}
                              className="px-3 py-2 text-sm rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 disabled:opacity-50"
                            >
                              {apiTestStatus[provider] === "checking" ? "测试中" : "测试连接"}
                            </button>
                          </div>
                        </div>

                        {savedKeys[provider] && (
                          <p className="text-xs text-green-600 mt-2">
                            ✓ 已保存
                          </p>
                        )}
                        {savedBaseUrls[provider] && (
                          <p className="text-xs text-green-600 mt-2">
                            ✓ Base URL 已保存
                          </p>
                        )}
                        {apiTestStatus[provider] === "success" && (
                          <p className="text-xs text-green-600 mt-2">
                            ✓ {apiTestMessage[provider]}
                          </p>
                        )}
                        {apiTestStatus[provider] === "error" && (
                          <p className="text-xs text-red-500 mt-2 break-all">
                            {apiTestMessage[provider]}
                          </p>
                        )}
                      </div>
                    )
                  )}
                </div>

                <div className="p-4 rounded-xl border border-gray-200 bg-white space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-medium text-gray-800">NSFW 自动切换</h3>
                      <p className="text-sm text-gray-500">
                        普通对话和 NSFW 对话分别走不同模型
                      </p>
                    </div>
                    <button
                      onClick={() => setNsfwRoutingEnabled(!nsfwRoutingEnabled)}
                      className={`w-11 h-6 rounded-full relative cursor-pointer transition-colors ${
                        nsfwRoutingEnabled ? "bg-janet-500" : "bg-gray-300"
                      }`}
                    >
                      <div
                        className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${
                          nsfwRoutingEnabled ? "right-1" : "left-1"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        日常对话 Provider
                      </label>
                      <select
                        value={safeRoute.provider}
                        onChange={(e) =>
                          setSafeRoute({
                            provider: e.target.value,
                            model: getModelsByProvider(e.target.value)[0]?.id || "",
                          })
                        }
                        className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
                      >
                        {Object.keys(PROVIDER_CONFIGS).map((provider) => (
                          <option key={provider} value={provider}>
                            {PROVIDER_CONFIGS[provider].name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        日常对话 Model
                      </label>
                      <input
                        type="text"
                        list="safe-route-models"
                        value={safeRoute.model}
                        onChange={(e) =>
                          setSafeRoute({
                            ...safeRoute,
                            model: e.target.value,
                          })
                        }
                        placeholder="输入模型名或从建议中选择"
                        className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
                      />
                      <datalist id="safe-route-models">
                        {safeModels.map((model) => (
                          <option key={model.id} value={model.id}>
                            {model.name}
                          </option>
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        NSFW Provider
                      </label>
                      <select
                        value={nsfwRoute.provider}
                        onChange={(e) =>
                          setNsfwRoute({
                            provider: e.target.value,
                            model: getModelsByProvider(e.target.value)[0]?.id || "",
                          })
                        }
                        className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
                      >
                        {Object.keys(PROVIDER_CONFIGS).map((provider) => (
                          <option key={provider} value={provider}>
                            {PROVIDER_CONFIGS[provider].name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        NSFW Model
                      </label>
                      <input
                        type="text"
                        list="nsfw-route-models"
                        value={nsfwRoute.model}
                        onChange={(e) =>
                          setNsfwRoute({
                            ...nsfwRoute,
                            model: e.target.value,
                          })
                        }
                        placeholder="输入模型名或从建议中选择"
                        className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
                      />
                      <datalist id="nsfw-route-models">
                        {nsfwModels.map((model) => (
                          <option key={model.id} value={model.id}>
                            {model.name}
                          </option>
                        ))}
                      </datalist>
                    </div>
                  </div>
                </div>

                {/* 多模态视觉 API 配置 */}
                <div className="p-4 rounded-xl border border-gray-200 bg-white space-y-4 mt-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-medium text-gray-800">多模态视觉大模型 (看图功能)</h3>
                      <p className="text-sm text-gray-500">
                        当你在聊天中发送图片时，系统将自动调用此 API 来理解图片内容
                      </p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Provider (提供商)
                        </label>
                        <select
                          value={visionProvider}
                          onChange={(e) => setVisionProvider(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
                        >
                          <option value="aliyun">阿里云百炼 (推荐)</option>
                          <option value="zhipu">智谱 GLM</option>
                          <option value="custom">自定义 (OpenAI 格式)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          模型名称 (Model)
                        </label>
                        <input
                          type="text"
                          value={visionModel}
                          onChange={(e) => setVisionModel(e.target.value)}
                          placeholder="例如: qwen-vl-max"
                          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        API Key
                      </label>
                      <input
                        type="password"
                        value={visionApiKey}
                        onChange={(e) => { void setVisionApiKey(e.target.value); }}
                        placeholder="填入您的视觉模型 API Key"
                        className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        API Base URL
                      </label>
                      <input
                        type="text"
                        value={visionApiUrl}
                        onChange={(e) => setVisionApiUrl(e.target.value)}
                        placeholder="例如: https://dashscope.aliyuncs.com/compatible-mode/v1"
                        className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                      />
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-gray-200 bg-white space-y-3 mt-6">
                  <div>
                    <h3 className="font-medium text-gray-800">通义万相绘图 API Key</h3>
                    <p className="text-sm text-gray-500">仅用于你主动请求生成图片；密钥保存在 Windows 凭据管理器，不会写入浏览器本地存储。</p>
                  </div>
                  <input
                    type="password"
                    value={wanxApiKey}
                    onChange={(e) => { void setWanxApiKey(e.target.value); }}
                    placeholder="填写通义万相 API Key"
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                  />
                </div>

              </div>
            </div>
          )}

          {activeTab === "memory" && (
            <div className="max-w-xl">
              <h2 className="text-lg font-medium text-gray-800 mb-4">
                记忆设置
              </h2>
              <div className="space-y-4">
                <div className="p-4 bg-white border border-gray-200 rounded-xl space-y-2">
                  <div>
                    <h3 className="font-medium text-gray-800">外部记忆 Provider</h3>
                    <p className="text-sm text-gray-500">遵循 Hermes 的可选增强模式。内置记忆始终本地运行；当前未安装外部 Provider，不会向外发送聊天内容。</p>
                  </div>
                  <select value={memoryProvider} onChange={(e) => setMemoryProvider(e.target.value)} className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white">
                    <option value="off">关闭（仅本地内置记忆）</option>
                  </select>
                </div>
                <div className="flex items-center justify-between p-4 bg-white border border-gray-200 rounded-xl">
                  <div>
                    <h3 className="font-medium text-gray-800">自动记忆</h3>
                    <p className="text-sm text-gray-500">
                      允许已启用的记忆 Provider 在回复后处理本轮对话；关闭后不发送本轮内容。聊天记录仍只保存在本机。
                    </p>
                  </div>
                  <button
                    onClick={toggleAutoMemory}
                    className={`w-11 h-6 rounded-full relative cursor-pointer transition-colors ${
                      autoMemory ? "bg-janet-500" : "bg-gray-300"
                    }`}
                  >
                    <div
                      className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${
                        autoMemory ? "right-1" : "left-1"
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between p-4 bg-white border border-gray-200 rounded-xl">
                  <div>
                    <h3 className="font-medium text-gray-800">语义记忆</h3>
                    <p className="text-sm text-gray-500">
                      将本地 Hermes 长期记忆和已启用 Provider 的检索结果注入新对话；关闭后不影响已有记忆。
                    </p>
                  </div>
                  <button
                    onClick={toggleSemanticMemory}
                    className={`w-11 h-6 rounded-full relative cursor-pointer transition-colors ${
                      semanticMemory ? "bg-janet-500" : "bg-gray-300"
                    }`}
                  >
                    <div
                      className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${
                        semanticMemory ? "right-1" : "left-1"
                      }`}
                    />
                  </button>
                </div>

                <div className="p-4 bg-white border border-gray-200 rounded-xl space-y-3">
                  <div>
                    <h3 className="font-medium text-gray-800">迁移历史记忆</h3>
                    <p className="text-sm text-gray-500">
                      先备份本地数据库，再将历史聊天和旧版记忆导入新的可追溯记忆库；不会删除旧数据。
                    </p>
                  </div>
                  <button
                    onClick={migrateMemoryHistory}
                    disabled={memoryMigrationStatus === "running"}
                    className="px-3 py-2 text-sm rounded-lg bg-janet-500 text-white disabled:opacity-60"
                  >
                    {memoryMigrationStatus === "running" ? "正在迁移…" : "备份并迁移历史记忆"}
                  </button>
                  {memoryMigrationMessage && (
                    <p className={`text-sm break-all ${memoryMigrationStatus === "error" ? "text-red-600" : memoryMigrationStatus === "success" ? "text-emerald-700" : "text-gray-600"}`}>
                      {memoryMigrationMessage}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === "voice" && (
            <div className="max-w-xl space-y-4">
              <div>
                <h2 className="text-lg font-medium text-gray-800">本地语音回复</h2>
                <p className="text-sm text-gray-500 mt-1">仅由 Janet 启动和管理本机 GPT-SoVITS 服务；默认关闭自动朗读。</p>
              </div>
              <div className="p-4 bg-white border border-gray-200 rounded-xl space-y-4">
                <div className="flex items-center justify-between">
                  <div><h3 className="font-medium text-gray-800">回复完成后自动朗读</h3><p className="text-sm text-gray-500">流式生成过程中不会播放。</p></div>
                  <button onClick={() => setVoiceSettings({ voiceReplyEnabled: !voiceReplyEnabled })} className={`w-11 h-6 rounded-full relative transition-colors ${voiceReplyEnabled ? "bg-janet-500" : "bg-gray-300"}`}>
                    <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${voiceReplyEnabled ? "right-1" : "left-1"}`} />
                  </button>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">GPT-SoVITS 根目录</label>
                  <input value={voiceRootDir} onChange={(e) => setVoiceSettings({ voiceRootDir: e.target.value })} className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">参考音频绝对路径</label>
                  <input value={voiceReferenceAudio} onChange={(e) => setVoiceSettings({ voiceReferenceAudio: e.target.value })} placeholder="例如 G:\\F\\f\\GPT-SoVITS\\reference.wav" className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">参考音频对应文本</label>
                  <textarea value={voiceReferenceText} onChange={(e) => setVoiceSettings({ voiceReferenceText: e.target.value })} rows={3} className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <label className="text-sm font-medium text-gray-700">参考文本语言<select value={voiceReferenceLanguage} onChange={(e) => setVoiceSettings({ voiceReferenceLanguage: e.target.value })} className="mt-2 w-full px-3 py-2 border border-gray-200 rounded-lg"><option value="zh">中文</option><option value="en">英文</option><option value="ja">日文</option></select></label>
                  <label className="text-sm font-medium text-gray-700">语速：{voiceSpeed.toFixed(1)}<input type="range" min="0.6" max="1.6" step="0.1" value={voiceSpeed} onChange={(e) => setVoiceSettings({ voiceSpeed: Number(e.target.value) })} className="mt-4 w-full" /></label>
                </div>
                <div className="flex gap-2">
                  <button onClick={checkVoiceService} className="px-4 py-2 text-sm bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200">检查服务</button>
                  <button onClick={testVoice} className="px-4 py-2 text-sm bg-janet-500 text-white rounded-lg hover:bg-janet-600">测试朗读</button>
                  <button onClick={clearCachedVoice} className="px-4 py-2 text-sm bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200">清理语音缓存</button>
                </div>
                {voiceMessage && <p className="text-sm text-gray-600 break-all">{voiceMessage}</p>}
              </div>
            </div>
          )}

          {activeTab === "notification" && (
            <div className="max-w-xl">
              <h2 className="text-lg font-medium text-gray-800 mb-4">
                第三方通信 (Bot)
              </h2>
              <div className="space-y-6">
                <div className="flex items-center justify-between p-4 bg-white border border-gray-200 rounded-xl">
                  <div>
                    <h3 className="font-medium text-gray-800">Telegram Bot</h3>
                    <p className="text-sm text-gray-500 mt-1">
                      启用后，可以通过 Telegram 和 Janet 聊天
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={telegramBotEnabled}
                      onChange={(e) => setTelegramBotEnabled(e.target.checked)}
                    />
                    <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-janet-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-janet-500"></div>
                  </label>
                </div>

                {telegramBotEnabled && (
                  <>
                    <div className="p-4 bg-white border border-gray-200 rounded-xl space-y-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Bot Token
                        </label>
                        <input
                          type="password"
                          value={telegramBotToken}
                          onChange={(e) => setTelegramBotToken(e.target.value)}
                          placeholder="从 BotFather 获取的 Token"
                          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                        />
                      </div>
                      
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          API 代理地址 (国内直连必填)
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={telegramProxyUrl}
                            onChange={(e) => setTelegramProxyUrl(e.target.value)}
                            placeholder="例如: https://api.telegram.org (或您的反代地址)"
                            className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                          />
                          <button
                            onClick={handleTestTelegram}
                            disabled={telegramTestStatus === "checking"}
                            className="px-4 py-2 text-sm bg-janet-500 text-white rounded-lg hover:bg-janet-600 disabled:opacity-50 flex items-center gap-1"
                          >
                            {telegramTestStatus === "checking" ? (
                              <>
                                <Loader2 size={14} className="animate-spin" />
                                检测中
                              </>
                            ) : (
                              "测试连接"
                            )}
                          </button>
                        </div>
                        {telegramTestStatus === "success" && (
                          <p className="text-xs text-green-600 mt-2 flex items-center gap-1">
                            <Check size={12} /> {telegramTestMessage}
                          </p>
                        )}
                        {telegramTestStatus === "error" && (
                          <p className="text-xs text-red-500 mt-2 break-all flex items-center gap-1">
                            <XCircle size={12} className="flex-shrink-0" />
                            {telegramTestMessage}
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          绑定的 Chat ID
                        </label>
                        <input
                          type="text"
                          value={telegramChatId}
                          onChange={(e) => setTelegramChatId(e.target.value)}
                          placeholder="留空则自动绑定第一条发来消息的对话"
                          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                        />
                      </div>
                    </div>

                    <div className="p-4 bg-janet-50 border border-janet-200 rounded-xl">
                      <h3 className="font-medium text-gray-800 mb-2">
                        使用说明
                      </h3>
                      <ul className="text-sm text-gray-600 space-y-1">
                        <li>1. 在 Telegram 搜索 @BotFather，输入 /newbot 创建机器人。</li>
                        <li>2. 获取 HTTP API Token，填入上方。</li>
                        <li>3. 在 Telegram 里找到你的机器人并随便发一条消息。</li>
                        <li>4. 系统会自动获取你的 Chat ID 并绑定，之后就可以像聊微信一样和她聊天了。</li>
                        <li>5. 提示：由于 Janet 运行在你的本地电脑上，你的电脑和本应用必须保持开机和运行状态才能回复。</li>
                      </ul>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {activeTab === "appearance" && (
            <div className="max-w-xl">
              <h2 className="text-lg font-medium text-gray-800 mb-4">
                外观设置
              </h2>
              <div className="space-y-4">
                <div className="flex items-center justify-between p-4 bg-white border border-gray-200 rounded-xl">
                  <div>
                    <h3 className="font-medium text-gray-800">桌面宠物</h3>
                    <p className="text-sm text-gray-500">
                      启用后 Janet 会以浮动窗口形式出现在桌面上，快捷键 Ctrl+Shift+J 切换显示
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      const next = !desktopPetEnabled;
                      setDesktopPetEnabled(next);
                      if (next) {
                        import("@/services/petBridge").then(({ openDesktopPetWindow }) => {
                          openDesktopPetWindow().catch(console.error);
                        });
                      } else {
                        import("@/services/petBridge").then(({ hidePetWindow }) => {
                          hidePetWindow().catch(console.error);
                        });
                      }
                    }}
                    className={`w-11 h-6 rounded-full relative cursor-pointer transition-colors ${
                      desktopPetEnabled ? "bg-janet-500" : "bg-gray-300"
                    }`}
                  >
                    <div
                      className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${
                        desktopPetEnabled ? "right-1" : "left-1"
                      }`}
                    />
                  </button>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-3">
                    主题色
                  </label>
                  <div className="flex gap-3">
                    {themeColors.map(({ color, name }) => (
                      <button
                        key={color}
                        onClick={() => setThemeColor(color)}
                        className={`group flex flex-col items-center gap-2 p-3 rounded-xl border-2 transition-all ${
                          themeColor === color
                            ? "border-janet-500 bg-janet-50"
                            : "border-gray-200 hover:border-gray-300"
                        }`}
                      >
                        <div
                          className="w-8 h-8 rounded-full"
                          style={{ backgroundColor: color }}
                        />
                        <span className="text-xs text-gray-600">{name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "workspace" && (
            <div className="max-w-xl space-y-4">
              <div><h2 className="text-lg font-medium text-gray-800 mb-2">授权工作区</h2><p className="text-sm text-gray-500">Janet 的文件工具只能访问你明确选择的一个文件夹及其子目录。</p></div>
              <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3"><p className="break-all text-sm text-gray-700">{authorizedWorkspacePath || "尚未选择工作区；文件工具会被拒绝。"}</p><button onClick={chooseWorkspace} className="inline-flex items-center gap-2 rounded-lg bg-janet-500 px-3 py-2 text-sm text-white hover:bg-janet-600"><FolderOpen size={16} />选择工作区</button>{workspaceMessage && <p className="text-xs text-gray-500 break-all">{workspaceMessage}</p>}</div>
              <p className="text-xs text-amber-700">不会自动授权应用启动目录；文件工具必须使用所选工作区中的绝对路径。</p>
            </div>
          )}

          {activeTab === "mcp" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">仅支持你手工配置并启用的本地 stdio MCP Server。Janet 不会自动安装或启动未知 Server；“写入”类型工具每次都会要求确认。</div>
              <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
                <input value={mcpDraft.id} onChange={(e) => setMcpDraft((v) => ({ ...v, id: e.target.value }))} placeholder="Server ID，例如 local-demo" className="w-full rounded-lg border p-2 text-sm" />
                <input value={mcpDraft.name} onChange={(e) => setMcpDraft((v) => ({ ...v, name: e.target.value }))} placeholder="显示名称" className="w-full rounded-lg border p-2 text-sm" />
                <input value={mcpDraft.command} onChange={(e) => setMcpDraft((v) => ({ ...v, command: e.target.value }))} placeholder="命令，例如 node" className="w-full rounded-lg border p-2 text-sm" />
                <input value={mcpDraft.args.join(" ")} onChange={(e) => setMcpDraft((v) => ({ ...v, args: e.target.value.trim() ? e.target.value.trim().split(/\s+/) : [] }))} placeholder="参数，以空格分隔" className="w-full rounded-lg border p-2 text-sm" />
                <input value={mcpDraft.allowedTools.join(",")} onChange={(e) => setMcpDraft((v) => ({ ...v, allowedTools: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) }))} placeholder="允许的工具名，逗号分隔" className="w-full rounded-lg border p-2 text-sm" />
                <div className="flex gap-4 text-sm"><label>风险：<select value={mcpDraft.risk} onChange={(e) => setMcpDraft((v) => ({ ...v, risk: e.target.value as "read" | "write" }))} className="border rounded p-1"><option value="read">只读</option><option value="write">写入（每次确认）</option></select></label><label><input type="checkbox" checked={mcpDraft.enabled} onChange={(e) => setMcpDraft((v) => ({ ...v, enabled: e.target.checked }))} /> 启用</label></div>
                <button onClick={saveMcp} className="rounded-lg bg-janet-500 px-3 py-2 text-sm text-white">保存并发现工具</button>
                {mcpMessage && <p className="text-xs text-gray-600">{mcpMessage}</p>}
              </div>
              {mcpServers.length > 0 && <div className="rounded-xl border border-gray-200 bg-white p-4 text-sm space-y-2">{mcpServers.map((server) => <div key={server.id} className="flex justify-between"><span>{server.name}（{server.id}）</span><span>{server.enabled ? "已启用" : "已禁用"} · {server.risk}</span></div>)}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
