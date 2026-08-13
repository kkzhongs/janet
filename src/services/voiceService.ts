import { invoke } from "@tauri-apps/api/core";
import { fetch as nativeFetch } from "@tauri-apps/plugin-http";
import { createVoiceCacheKey, loadVoiceCache, saveVoiceCache } from "./voiceCache";

export interface VoiceConfig {
  enabled: boolean;
  rootDir: string;
  refAudio: string;
  promptText: string;
  promptLang: string;
  speed: number;
}

const defaults: VoiceConfig = {
  enabled: false,
  rootDir: "G:\\F\\f\\GPT-SoVITS",
  refAudio: "",
  promptText: "",
  promptLang: "zh",
  speed: 1,
};

let audio: HTMLAudioElement | undefined;
let url: string | undefined;
let activeFetch: AbortController | undefined;
let playbackRequest = 0;

function releaseAudio() {
  audio?.pause();
  audio = undefined;
  if (url) URL.revokeObjectURL(url);
  url = undefined;
}

async function playBlob(blob: Blob, requestId: number) {
  if (requestId !== playbackRequest) return;
  url = URL.createObjectURL(blob);
  audio = new Audio(url);
  await audio.play();
}

export function cleanSpeakText(text: string) {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/^🔧.*$/gm, "")
    .replace(/[（(][^）)]*[）)]/g, "")
    .replace(/[#*_`>[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function speak(text: string, config: VoiceConfig) {
  const cleanText = cleanSpeakText(text);
  if (!cleanText) return;
  if (!config.refAudio || !config.promptText) {
    throw new Error("请先在设置中填写参考音频路径和对应文本");
  }

  // A new click invalidates every older request. Synthesis can take seconds,
  // so merely stopping the current Audio is not enough: older requests may
  // otherwise finish later and start playing over the newest reply.
  const requestId = ++playbackRequest;
  activeFetch?.abort();
  releaseAudio();
  const controller = new AbortController();
  activeFetch = controller;

  try {
    const cacheKey = await createVoiceCacheKey(cleanText, config);
    if (requestId !== playbackRequest) return;
    const cachedAudio = await loadVoiceCache(cacheKey);
    if (requestId !== playbackRequest) return;
    if (cachedAudio) {
      await playBlob(cachedAudio, requestId);
      return;
    }

    await invoke("ensure_voice_service", { config: { rootDir: config.rootDir } });
    if (requestId !== playbackRequest) return;

    // GPT-SoVITS does not send browser CORS headers. Use Tauri's native HTTP
    // client so local synthesis stays inside the desktop app instead of being
    // blocked by the WebView's browser fetch policy.
    const response = await nativeFetch("http://127.0.0.1:9880/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        text: cleanText,
        text_lang: "zh",
        ref_audio_path: config.refAudio,
        prompt_text: config.promptText,
        prompt_lang: config.promptLang,
        speed_factor: config.speed,
        media_type: "wav",
        streaming_mode: false,
      }),
    });
    if (requestId !== playbackRequest) return;
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500);
      throw new Error(`语音合成失败（HTTP ${response.status}）：${detail || "请检查 GPT-SoVITS 运行日志与 CUDA 环境"}`);
    }

    const blob = await response.blob();
    if (requestId !== playbackRequest) return;
    void saveVoiceCache(cacheKey, blob);
    await playBlob(blob, requestId);
  } catch (error) {
    // Cancellation is an expected result of a newer play/stop action.
    if (requestId !== playbackRequest || controller.signal.aborted) return;
    throw error;
  } finally {
    if (activeFetch === controller) activeFetch = undefined;
  }
}

export function stopVoice() {
  playbackRequest += 1;
  activeFetch?.abort();
  activeFetch = undefined;
  releaseAudio();
}

export { defaults as defaultVoiceConfig };

export function voiceConfigFromSettings(settings: {
  voiceReplyEnabled: boolean;
  voiceRootDir: string;
  voiceReferenceAudio: string;
  voiceReferenceText: string;
  voiceReferenceLanguage: string;
  voiceSpeed: number;
}): VoiceConfig {
  return {
    enabled: settings.voiceReplyEnabled,
    rootDir: settings.voiceRootDir,
    refAudio: settings.voiceReferenceAudio,
    promptText: settings.voiceReferenceText,
    promptLang: settings.voiceReferenceLanguage,
    speed: settings.voiceSpeed,
  };
}
