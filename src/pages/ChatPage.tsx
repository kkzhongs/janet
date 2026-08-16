import { useState, useEffect, useRef, useCallback } from "react";
import { Send, Plus, Image, MapPin, X, CloudSun, RefreshCw, Wrench, ChevronDown, ChevronRight, Volume2, Square, RotateCcw } from "lucide-react";
import { usePersonaStore } from "@/stores/personaStore";
import { useChatStore } from "@/stores/chatStore";
import { lifeEngine } from "@/engine/lifeEngine";
import { thinkAndReply } from "@/engine/thoughtChain";
import { useSocialStore } from "@/stores/socialStore";
import MarkdownRenderer from "@/components/MarkdownRenderer";
import { convertFileSrc } from "@tauri-apps/api/core";
import { useWeatherStore } from "@/stores/weatherStore";
import { getWeatherDisplayText } from "@/services/weatherService";
import { emitPetEvent } from "@/runtime/pet/petEventBus";
import { useNavigate } from "react-router-dom";
import { speak, stopVoice, voiceConfigFromSettings } from "@/services/voiceService";
import { useSettingsStore } from "@/stores/settingsStore";
import { useSkillStore } from "@/stores/skillStore";

function recoverSkillDraftRequirement(messages: Array<{ role: string; content: string }>, index: number, content: string): string | undefined {
  if (!/(技能名称|Skill|默认提示词|展示名称)/i.test(content)) return undefined;
  const source = messages.slice(0, index).reverse().find((message) => message.role === "user" && /^使用技能\s+skill-creator\s*[：:]/.test(message.content));
  return source?.content.match(/^使用技能\s+skill-creator\s*[：:]\s*([\s\S]+)$/)?.[1]?.trim() || undefined;
}

export default function ChatPage() {
  const navigate = useNavigate();
  const [input, setInput] = useState("");
  const [showThinking, setShowThinking] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [pendingImage, setPendingImage] = useState<{ blobUrl: string; file: File } | null>(null);
  const [weatherRefreshing, setWeatherRefreshing] = useState(false);
  const [expandedTools, setExpandedTools] = useState<Set<string>>(new Set());
  const [voiceError, setVoiceError] = useState("");
  const [voicePending, setVoicePending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const voicePendingRef = useRef(false);
  const voiceOperationRef = useRef(0);

  const { lifeState, profile, userRelation, updateUserRelation } = usePersonaStore();
  const { conversations, activeConversationId, createConversation, setActiveConversation, sendMessage, isLoading, streamingContent } = useChatStore();
  const { generateMomentFromEvent } = useSocialStore();
  const weatherStore = useWeatherStore();
  const voiceSettings = useSettingsStore((state) => state);
  const localWeather = useWeatherStore((s) => s.localWeather);
  const shanghaiWeather = useWeatherStore((s) => s.shanghaiWeather);

  const activeConv = conversations.find((c) => c.id === activeConversationId);
  const messages = activeConv?.messages || [];

  const playVoice = async (text: string) => {
    if (voicePendingRef.current) return;
    const operation = ++voiceOperationRef.current;
    voicePendingRef.current = true;
    setVoicePending(true);
    setVoiceError("");
    try {
      await speak(text, voiceConfigFromSettings(voiceSettings));
    } catch (error) {
      setVoiceError(error instanceof Error ? error.message : String(error));
    } finally {
      if (operation === voiceOperationRef.current) {
        voicePendingRef.current = false;
        setVoicePending(false);
      }
    }
  };

  const cancelVoice = () => {
    voiceOperationRef.current += 1;
    stopVoice();
    voicePendingRef.current = false;
    setVoicePending(false);
  };

  useEffect(() => {
    lifeEngine.start();
    return () => lifeEngine.stop();
  }, []);

  useEffect(() => {
    weatherStore.fetchAllWeather();
    const timer = window.setInterval(() => {
      weatherStore.fetchAllWeather();
    }, 30 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!localWeather) return;
    const greeting = weatherStore.getGreeting();
    if (greeting && activeConversationId) {
      const conv = useChatStore.getState().conversations.find((c) => c.id === activeConversationId);
      if (conv && conv.messages.length === 0) {
        useChatStore.getState().appendMessageToConversation(activeConversationId, {
          id: `weather-greeting-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          role: "assistant",
          content: greeting,
          timestamp: Date.now(),
        });
      }
    }
  }, [localWeather]);

  useEffect(() => {
    if (!localWeather || !shanghaiWeather) return;
    const crossCityMsg = weatherStore.getCrossCityGreeting();
    if (crossCityMsg && activeConversationId) {
      useChatStore.getState().appendMessageToConversation(activeConversationId, {
        id: `cross-city-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        role: "assistant",
        content: crossCityMsg,
        timestamp: Date.now(),
      });
    }
  }, [localWeather, shanghaiWeather]);

  useEffect(() => {
    if (!shanghaiWeather) return;
    const { location, activity } = weatherStore.getWeatherBasedActivity();
    const currentLocation = usePersonaStore.getState().lifeState.currentLocation;
    if (location !== currentLocation) {
      usePersonaStore.getState().updateLifeState({
        currentLocation: location,
        currentActivity: activity,
      });
    }
  }, [shanghaiWeather]);

  const handleWeatherRefresh = useCallback(async () => {
    setWeatherRefreshing(true);
    await weatherStore.fetchAllWeather(true);
    setWeatherRefreshing(false);
  }, [weatherStore]);

  // 自动滚动
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingContent]);

  // 清理 blob URL
  useEffect(() => {
    return () => {
      messages.forEach((m) => {
        if (m.imageUrl?.startsWith("blob:")) {
          URL.revokeObjectURL(m.imageUrl);
        }
      });
      if (pendingImage?.blobUrl) {
        URL.revokeObjectURL(pendingImage.blobUrl);
      }
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!input.trim() && !pendingImage) || isLoading) return;

    const userMsg = input.trim() || "请看看这张图片";

    let imageBase64: string | undefined;
    let displayImageUrl: string | undefined;
    if (pendingImage) {
      try {
        imageBase64 = await fileToBase64(pendingImage.file);
        displayImageUrl = pendingImage.blobUrl;
      } catch (err) {
        console.error("[ChatPage] Failed to convert image to base64:", err);
      }
    }
    
    setInput("");

    // 更新用户关系
    updateUserRelation({
      lastContactTime: Date.now(),
      totalConversations: userRelation.totalConversations + 1,
    });

    // 如果没有活跃对话，创建一个
    if (!activeConversationId) {
      createConversation();
    }

    // 思考链处理
    setShowThinking(true);
    const history = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const thoughtResult = await thinkAndReply(userMsg, history);
    setShowThinking(false);

    // 如果情绪强烈，发朋友圈
    if (thoughtResult.shouldPostMoment && thoughtResult.momentContent) {
      generateMomentFromEvent(thoughtResult.momentContent, lifeState.mood.value);
    }

    // 发送消息（使用原有的sendMessage，并带上图片）
    await emitPetEvent({ type: "chat:user_message" }).catch(console.error);
    await emitPetEvent({ type: "chat:assistant_thinking" }).catch(console.error);
    try {
      await sendMessage(userMsg, displayImageUrl || undefined, imageBase64);
    } finally {
      await emitPetEvent({ type: "chat:assistant_done" }).catch(console.error);
    }

    if (pendingImage) {
      setPendingImage(null);
    }
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    processImageFile(file);
    
    // 清空 input 值，以便重复选择同一张图片
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const processImageFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      alert("请选择有效的图片文件");
      return;
    }

    if (pendingImage) {
      URL.revokeObjectURL(pendingImage.blobUrl);
    }

    const blobUrl = URL.createObjectURL(file);
    setPendingImage({ blobUrl, file });
  };

  function fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf("image") !== -1) {
        const file = items[i].getAsFile();
        if (file) {
          processImageFile(file);
          // 阻止默认粘贴行为（如果粘贴的是纯图片数据），避免光标错乱
          e.preventDefault();
        }
        break;
      }
    }
  };

  // 格式化时间
  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // 获取情绪颜色
  const getMoodColor = (value: number) => {
    if (value >= 5) return "text-green-500";
    if (value >= 2) return "text-blue-500";
    if (value >= -1) return "text-gray-500";
    if (value >= -5) return "text-orange-500";
    return "text-red-500";
  };

  // 拆分动作和对话
  const splitMessageBlocks = (content: string) => {
    const regex = /(\([^)]*\)|（[^）]*）)/g;
    const blocks: { type: 'text' | 'action', content: string }[] = [];
    let lastIndex = 0;
    let match;
    while ((match = regex.exec(content)) !== null) {
      if (match.index > lastIndex) {
        const text = content.substring(lastIndex, match.index).trim();
        if (text) blocks.push({ type: 'text', content: text });
      }
      blocks.push({ type: 'action', content: match[0].trim() });
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < content.length) {
      const text = content.substring(lastIndex).trim();
      if (text) blocks.push({ type: 'text', content: text });
    }
    return blocks.length > 0 ? blocks : [{ type: 'text', content }];
  };

  // 检测内容中的图片URL（支持 http 和 data URL）
  const extractImageUrl = (content: string): string | null => {
    const match = content.match(/!\[.*?\]\((https?:\/\/[^)]+|data:[^)]+)\)/);
    return match ? match[1] : null;
  };

  // 移除内容中的Markdown图片语法
  const removeImageMarkdown = (content: string): string => {
    return content.replace(/!\[.*?\]\((https?:\/\/[^)]+|data:[^)]+)\)/g, "").trim();
  };

  return (
    <div className="flex h-full min-h-0">
      {/* 左侧对话列表 */}
      <div className="w-64 bg-white border-r border-gray-200 flex flex-col">
        <div className="p-3">
          <button
            onClick={() => createConversation()}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-janet-500 text-white rounded-xl hover:bg-janet-600 transition-colors"
          >
            <Plus size={18} />
            新建对话
          </button>
        </div>
        <div className="flex-1 overflow-y-auto scrollbar-thin px-3 pb-3 space-y-1">
          {conversations.map((conv) => (
            <div
              key={conv.id}
              onClick={() => setActiveConversation(conv.id)}
              className={`group flex items-center gap-2 px-3 py-2.5 rounded-lg cursor-pointer transition-colors ${
                conv.id === activeConversationId
                  ? "bg-janet-50 text-janet-700"
                  : "hover:bg-gray-100 text-gray-700"
              }`}
            >
              <div className="w-8 h-8 rounded-full overflow-hidden shrink-0">
                <img src="/assets/Janet头像.png" className="w-full h-full object-cover" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{conv.title}</p>
                <p className="text-xs text-gray-400 truncate">
                  {conv.messages[conv.messages.length - 1]?.content.slice(0, 20) || "暂无消息"}
                </p>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  useChatStore.getState().deleteConversation(conv.id);
                }}
                className="p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded opacity-0 group-hover:opacity-100 transition-all shrink-0"
                title="删除对话"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* 右侧聊天区域 */}
      <div className="flex min-h-0 flex-1 flex-col">
        {/* 顶部状态栏 - 生命体信息 */}
        <header className="flex items-center justify-between px-6 py-3 bg-white border-b border-gray-200">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-10 h-10 rounded-full overflow-hidden">
                <img src="/assets/Janet头像.png" className="w-full h-full object-cover" />
              </div>
              <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white bg-green-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-semibold text-gray-800">{profile.name}</h2>
                <span className={`text-xs ${getMoodColor(lifeState.mood.value)}`}>
                  {lifeState.mood.label}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <MapPin size={12} />
                <span>{lifeState.currentLocation}</span>
                <span>·</span>
                <span>{lifeState.currentActivity}</span>
                <span>·</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 rounded-lg text-sm text-gray-600 hover:bg-gray-100 transition-colors cursor-default" title={localWeather ? `${localWeather.city} · ${localWeather.conditionText} · ${localWeather.tempMin}°C ~ ${localWeather.tempMax}°C · 湿度${localWeather.humidity}%` : "天气获取中..."}>
              <CloudSun size={16} className="text-janet-500" />
              <span>{getWeatherDisplayText(localWeather)}</span>
              <button
                onClick={handleWeatherRefresh}
                className="ml-1 p-0.5 hover:text-janet-600 transition-colors"
                title="刷新天气"
                disabled={weatherRefreshing}
              >
                <RefreshCw size={12} className={weatherRefreshing ? "animate-spin" : ""} />
              </button>
            </div>
          </div>
        </header>

        {/* 消息区域 */}
        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin px-4 py-4 space-y-4">
          {/* 欢迎消息 */}
          {messages.length === 0 && (
            <div className="text-center py-12">
              <div className="w-16 h-16 rounded-full overflow-hidden mx-auto mb-4">
                <img src="/assets/Janet头像.png" className="w-full h-full object-cover" />
              </div>
              <h3 className="text-lg font-medium text-gray-800 mb-1">
                {profile.name}
              </h3>
              <p className="text-sm text-gray-500 mb-2">{profile.job} · {profile.location}</p>
              <p className="text-xs text-gray-400">
                她现在在{lifeState.currentLocation}，{lifeState.currentActivity}
              </p>
            </div>
          )}

          {messages.map((msg, index) => {
            const isUser = msg.role === "user";
            const showAvatar = index === 0 || messages[index - 1]?.role !== msg.role;
            const imageUrl = !isUser ? extractImageUrl(msg.content) : null;
            const textContent = !isUser && imageUrl ? removeImageMarkdown(msg.content) : msg.content;

            const toolCallMatch = !isUser ? textContent.match(/^((?:🔧[^\n]+\n?)+)\n\n([\s\S]*)$/) : null;
            const toolSummary = toolCallMatch ? toolCallMatch[1] : null;
            const actualContent = toolCallMatch ? toolCallMatch[2] : textContent;

            const blocks = isUser ? [{ type: 'text', content: msg.content }] : splitMessageBlocks(actualContent);
            const skillDraftRequirement = msg.skillDraftRequirement || (!isUser
              ? recoverSkillDraftRequirement(messages, index, actualContent)
              : undefined);

            let assistantImageSrc: string | null = null;
            if (!isUser && msg.imageUrl) {
              try {
                assistantImageSrc = convertFileSrc(msg.imageUrl);
              } catch {
                assistantImageSrc = msg.imageUrl;
              }
            }

            return (
              <div key={msg.id} className="flex flex-col gap-2">
                {/* 用户发送的图片 */}
                {(isUser && msg.imageUrl) && (
                  <div className="flex gap-3 justify-end mb-1">
                    <div className="max-w-[70%]">
                      <img 
                        src={msg.imageUrl} 
                        alt="发送的图片"
                        className="rounded-xl shadow-md cursor-pointer hover:shadow-lg transition-shadow max-w-full h-32 object-cover"
                        onClick={() => setPreviewImage(msg.imageUrl!)}
                      />
                    </div>
                  </div>
                )}
                
                {/* Janet 生成的图片（msg.imageUrl 本地路径） */}
                {!isUser && assistantImageSrc && (
                  <div className="flex gap-3 justify-start">
                    <div className="w-8 flex-shrink-0" />
                    <div className="max-w-[70%]">
                      <img 
                        src={assistantImageSrc} 
                        alt="Janet的照片"
                        className="rounded-xl shadow-md cursor-pointer hover:shadow-lg transition-shadow max-w-full"
                        onClick={() => setPreviewImage(assistantImageSrc!)}
                      />
                    </div>
                  </div>
                )}

                {/* Janet 回复中的 markdown 图片 */}
                {!isUser && imageUrl && (
                  <div className="flex gap-3 justify-start">
                    <div className="w-8 flex-shrink-0" />
                    <div className="max-w-[70%]">
                      <img 
                        src={imageUrl} 
                        alt="生成的图片"
                        className="rounded-xl shadow-md cursor-pointer hover:shadow-lg transition-shadow max-w-full"
                        onClick={() => setPreviewImage(imageUrl)}
                      />
                    </div>
                  </div>
                )}
                
                {/* 工具调用卡片 */}
                {!isUser && toolSummary && (
                  <div className="flex gap-3 justify-start">
                    <div className="w-8 flex-shrink-0" />
                    <div className="max-w-[70%]">
                      <button
                        onClick={() => {
                          setExpandedTools((prev) => {
                            const next = new Set(prev);
                            if (next.has(msg.id)) next.delete(msg.id);
                            else next.add(msg.id);
                            return next;
                          });
                        }}
                        className="flex items-center gap-2 px-3 py-2 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-700 hover:bg-blue-100 transition-colors w-full text-left"
                      >
                        <Wrench size={14} />
                        <span className="font-medium">工具调用</span>
                        {expandedTools.has(msg.id) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </button>
                      {expandedTools.has(msg.id) && (
                        <div className="mt-1 px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-600 space-y-1">
                          {toolSummary.split("\n").filter(Boolean).map((line, i) => (
                            <div key={i} className="flex items-center gap-1.5">
                              {line.includes("❌") ? (
                                <span className="text-red-500">{line.replace("🔧 ", "")}</span>
                              ) : (
                                <span className="text-green-600">{line.replace("🔧 ", "")}</span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {blocks.map((block, blockIndex) => {
                  const isFirstBlock = blockIndex === 0;
                  const currentShowAvatar = !isUser && (showAvatar ? isFirstBlock : false);
                  
                  return (
                    <div
                      key={`${msg.id}-${blockIndex}`}
                      className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}
                    >
                      {!isUser && currentShowAvatar && (
                        <div className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0">
                          <img src="/assets/Janet头像.png" className="w-full h-full object-cover" />
                        </div>
                      )}
                      {!isUser && !currentShowAvatar && <div className="w-8 flex-shrink-0" />}
                      
                      <div className={`max-w-[70%] ${isUser ? "order-1" : ""}`}>
                        {currentShowAvatar && (
                          <div className={`flex items-center gap-2 mb-1 ${isUser ? "justify-end" : ""}`}>
                            <span className="text-xs text-gray-500">
                              {profile.name}
                            </span>
                            <span className="text-xs text-gray-400">
                              {formatTime(msg.timestamp)}
                            </span>
                          </div>
                        )}
                        <div
                          role={block.type === "action" ? "button" : undefined}
                          tabIndex={block.type === "action" ? 0 : undefined}
                          onClick={block.type === "action" ? () => navigate("/agent-tasks") : undefined}
                          onKeyDown={block.type === "action" ? (event) => {
                            if (event.key === "Enter" || event.key === " ") navigate("/agent-tasks");
                          } : undefined}
                          title={block.type === "action" ? "打开智能体任务" : undefined}
                          className={`px-4 py-2.5 rounded-2xl ${
                            isUser
                              ? "bg-janet-500 text-white rounded-br-md"
                              : block.type === 'action'
                                ? "bg-pink-50 border border-pink-100 text-pink-600 italic rounded-bl-md text-sm shadow-sm cursor-pointer hover:bg-pink-100 transition-colors"
                                : "bg-white border border-gray-200 rounded-bl-md shadow-sm"
                          }`}
                        >
                          <MarkdownRenderer content={block.content} />
                        </div>
                        {!isUser && blockIndex === blocks.length - 1 && (
                          <div className="flex gap-1 mt-1">
                            <button onClick={() => playVoice(msg.content)} disabled={voicePending} title={voicePending ? "正在生成语音" : "播放此回复"} className="p-1 text-gray-400 hover:text-janet-600 disabled:cursor-wait disabled:opacity-50"><Volume2 size={14} /></button>
                            <button onClick={cancelVoice} title="停止朗读" className="p-1 text-gray-400 hover:text-red-500"><Square size={13} /></button>
                            <button onClick={() => playVoice(msg.content)} disabled={voicePending} title={voicePending ? "正在生成语音" : "重新播放"} className="p-1 text-gray-400 hover:text-janet-600 disabled:cursor-wait disabled:opacity-50"><RotateCcw size={14} /></button>
                            {voicePending && <span className="text-xs text-gray-400 self-center">正在生成语音…</span>}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                {!isUser && skillDraftRequirement && (
                  <div className="ml-11 mt-1 rounded-lg border border-violet-200 bg-violet-50 p-2">
                    <p className="mb-1 text-xs text-violet-800">设计已完成。生成草稿前仍可由你审查，安装需再次确认。</p>
                    <button
                      onClick={() => {
                        useSkillStore.getState().setPendingDraftRequirement(skillDraftRequirement);
                        navigate("/skills");
                      }}
                      className="rounded-lg border border-violet-300 bg-violet-50 px-3 py-2 text-sm text-violet-800 hover:bg-violet-100"
                    >
                      生成可审查的 SKILL.md 草稿
                    </button>
                  </div>
                )}
                {!isUser && msg.skillSuggestion && (
                  <div className="ml-11 mt-1 rounded-lg border border-cyan-200 bg-cyan-50 p-2">
                    <p className="mb-1 text-xs text-cyan-900">
                      建议使用 Skill「{msg.skillSuggestion.skillName}」。它尚未运行，也没有调用任何工具。
                    </p>
                    <button
                      onClick={() => {
                        void sendMessage(`使用技能 ${msg.skillSuggestion!.skillName}：${msg.skillSuggestion!.request}`);
                      }}
                      className="rounded-lg border border-cyan-300 bg-white px-3 py-2 text-sm text-cyan-800 hover:bg-cyan-100"
                    >
                      使用此 Skill
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {voiceError && (
            <div className="mx-11 px-3 py-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg">
              语音朗读失败：{voiceError}
            </div>
          )}

          {/* 思考中提示 */}
          {showThinking && (
            <div className="flex gap-3">
              <div className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0">
                <img src="/assets/Janet头像.png" className="w-full h-full object-cover" />
              </div>
              <div className="bg-white border border-gray-200 rounded-2xl rounded-bl-md px-4 py-2.5">
                <div className="flex items-center gap-2 text-sm text-gray-500">
                  <div className="flex gap-1">
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                  <span className="text-xs">{profile.name}正在思考...</span>
                </div>
              </div>
            </div>
          )}

          {/* 请求中的等待态 */}
          {isLoading && !streamingContent && (
            <div className="flex gap-3">
              <div className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0">
                <img src="/assets/Janet头像.png" className="w-full h-full object-cover" />
              </div>
              <div className="bg-white border border-gray-200 rounded-2xl rounded-bl-md px-4 py-2.5">
                <div className="flex items-center gap-2 text-sm text-gray-500">
                  <div className="flex gap-1">
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                  <span className="text-xs">{pendingImage ? `${profile.name}正在看图...` : `${profile.name}正在回复...`}</span>
                </div>
              </div>
            </div>
          )}

          {/* 流式输出 */}
          {isLoading && streamingContent && (
            <div className="flex gap-3">
              <div className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0">
                <img src="/assets/Janet头像.png" className="w-full h-full object-cover" />
              </div>
              <div className="bg-white border border-gray-200 rounded-2xl rounded-bl-md px-4 py-2.5 max-w-[70%]">
                <MarkdownRenderer content={streamingContent} />
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* 输入区域 */}
        <div className="px-4 py-3 bg-white border-t border-gray-200 flex flex-col">
          {pendingImage && (
            <div className="mb-3 flex items-start">
              <div className="relative inline-block">
                <img src={pendingImage.blobUrl} alt="已选择" className="h-20 w-auto rounded-lg object-cover border border-gray-200" />
                <button
                  onClick={() => {
                    URL.revokeObjectURL(pendingImage.blobUrl);
                    setPendingImage(null);
                  }}
                  className="absolute -top-2 -right-2 bg-white rounded-full p-0.5 shadow hover:bg-gray-100 text-gray-500"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
          )}
          <form onSubmit={handleSubmit} className="flex gap-2">
            <input 
              type="file" 
              accept="image/*" 
              className="hidden" 
              ref={fileInputRef} 
              onChange={handleImageSelect} 
            />
            <button
              type="button"
              className="p-2 hover:bg-gray-100 rounded-lg text-gray-500 transition-colors"
              onClick={() => fileInputRef.current?.click()}
              title="发送图片"
            >
              <Image size={20} />
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={handlePaste}
              placeholder={pendingImage ? "给图片添加描述..." : `给${profile.name}发消息...`}
              className="flex-1 px-4 py-2.5 bg-gray-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-janet-400"
            />
            <button
              type="submit"
              disabled={(!input.trim() && !pendingImage) || isLoading}
              className="px-4 py-2.5 bg-janet-500 text-white rounded-xl hover:bg-janet-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Send size={18} />
            </button>
          </form>
        </div>
      </div>

      {/* 图片预览弹窗 */}
      {previewImage && (
        <div 
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center"
          onClick={() => setPreviewImage(null)}
        >
          <div className="relative max-w-[90vw] max-h-[90vh]">
            <img 
              src={previewImage} 
              alt="预览"
              className="max-w-full max-h-[90vh] object-contain rounded-lg"
              onClick={(e) => e.stopPropagation()}
            />
            <button
              onClick={() => setPreviewImage(null)}
              className="absolute -top-10 right-0 p-2 text-white hover:text-gray-300 transition-colors"
            >
              <X size={24} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
