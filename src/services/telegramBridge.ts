import { useSettingsStore } from "@/stores/settingsStore";
import { useChatStore } from "@/stores/chatStore";
import { readFile } from "@tauri-apps/plugin-fs";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";

let pollingInterval: number | null = null;
let lastUpdateId = 0;

export async function startTelegramPolling() {
  if (pollingInterval) return;

  const settings = useSettingsStore.getState();
  if (!settings.telegramBotEnabled || !settings.telegramBotToken) {
    return;
  }

  console.log("[TelegramBridge] Starting polling...");
  pollingInterval = window.setInterval(pollTelegram, 3000);
}

export function stopTelegramPolling() {
  if (pollingInterval) {
    window.clearInterval(pollingInterval);
    pollingInterval = null;
    console.log("[TelegramBridge] Stopped polling.");
  }
}

export async function testTelegramConnection(token: string, proxyUrl?: string) {
  let rawProxy = proxyUrl || "https://api.telegram.org";
  if (!/^https?:\/\//i.test(rawProxy)) {
    rawProxy = "https://" + rawProxy;
  }
  const baseUrl = rawProxy.replace(/\/+$/, "");
  const url = `${baseUrl}/bot${token}/getMe`;
  try {
    const response = await tauriFetch(url);
    if (!response.ok) {
      throw new Error(`HTTP Error: ${response.status}`);
    }
    const data = await response.json();
    if (!data.ok) {
      throw new Error(data.description || "Unknown Telegram API error");
    }
    return `连接成功！Bot: ${data.result.first_name} (@${data.result.username})`;
  } catch (error) {
    throw new Error(`连接失败: ${error instanceof Error ? error.message : String(error)} (国内请使用代理URL或配置全局系统代理)`);
  }
}

let isPolling = false; // 添加一个标志位，防止并发请求叠加

async function pollTelegram() {
  const settings = useSettingsStore.getState();
  if (!settings.telegramBotEnabled || !settings.telegramBotToken) {
    return;
  }

  if (isPolling) return; // 如果上一个请求还没回来，就跳过这次轮询
  isPolling = true;

  const token = settings.telegramBotToken;
  // 确保 baseUrl 没有结尾的斜杠，且如果没有带 http 则自动补全
  let rawProxy = settings.telegramProxyUrl || "https://api.telegram.org";
  if (!/^https?:\/\//i.test(rawProxy)) {
    rawProxy = "https://" + rawProxy;
  }
  const baseUrl = rawProxy.replace(/\/+$/, "");
  const url = `${baseUrl}/bot${token}/getUpdates?offset=${lastUpdateId + 1}&timeout=2`;

  try {
    const response = await tauriFetch(url);
    if (!response.ok) {
      isPolling = false;
      return;
    }

    const data = await response.json();
    if (!data.ok || !data.result || data.result.length === 0) {
      isPolling = false;
      return;
    }

    for (const update of data.result) {
      lastUpdateId = Math.max(lastUpdateId, update.update_id);

      const message = update.message;
      if (!message || !message.text) continue;

      const chatId = message.chat.id.toString();

      // 安全校验：如果设置里绑定了 Chat ID，只能处理绑定用户的消息
      if (settings.telegramChatId && settings.telegramChatId !== chatId) {
        console.warn(`[TelegramBridge] Ignored message from unverified chat ID: ${chatId}`);
        continue;
      }

      // 如果还没有绑定，第一条消息的人自动绑定
      if (!settings.telegramChatId) {
        useSettingsStore.getState().setTelegramChatId(chatId);
        console.log(`[TelegramBridge] Auto-bound to chat ID: ${chatId}`);
      }

      // 处理消息
      await handleIncomingMessage(chatId, token, message.text);
    }
  } catch (error) {
    // 忽略因为网络超时导致的报错，不污染控制台
    if (error instanceof TypeError && error.message.includes("Failed to fetch")) {
      // 网络不通，静默失败
    } else {
      console.error("[TelegramBridge] Polling error:", error);
    }
  } finally {
    isPolling = false;
  }
}

async function handleIncomingMessage(chatId: string, token: string, text: string) {
  try {
    const chatStore = useChatStore.getState();
    
    if (!chatStore.activeConversationId) {
      chatStore.createConversation();
    }

    const result = await chatStore.sendMessage(text);

    if (result) {
      if (result.imagePath) {
        await sendTelegramPhoto(chatId, token, result.imagePath);
      }
      if (result.text) {
        await sendTelegramMessage(chatId, token, result.text);
      }
    }
  } catch (error) {
    console.error("[TelegramBridge] Error handling message:", error);
    await sendTelegramMessage(chatId, token, "不好意思老板，我手机信号不太好，等会儿再聊。");
  }
}

async function sendTelegramMessage(chatId: string, token: string, text: string) {
  const settings = useSettingsStore.getState();
  let rawProxy = settings.telegramProxyUrl || "https://api.telegram.org";
  if (!/^https?:\/\//i.test(rawProxy)) {
    rawProxy = "https://" + rawProxy;
  }
  const baseUrl = rawProxy.replace(/\/+$/, "");
  const url = `${baseUrl}/bot${token}/sendMessage`;
  try {
    await tauriFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: text,
      }),
    });
  } catch (error) {
    console.error("[TelegramBridge] Failed to send message back:", error);
  }
}

async function sendTelegramPhoto(chatId: string, token: string, localPath: string) {
  const settings = useSettingsStore.getState();
  let rawProxy = settings.telegramProxyUrl || "https://api.telegram.org";
  if (!/^https?:\/\//i.test(rawProxy)) {
    rawProxy = "https://" + rawProxy;
  }
  const baseUrl = rawProxy.replace(/\/+$/, "");
  const url = `${baseUrl}/bot${token}/sendPhoto`;

  try {
    console.log("[TelegramBridge] Reading image from:", localPath);
    const fileBytes = await readFile(localPath);
    const blob = new Blob([fileBytes], { type: "image/png" });
    const formData = new FormData();
    formData.append("chat_id", chatId);
    formData.append("photo", blob, "janet_photo.png");

    const response = await tauriFetch(url, {
      method: "POST",
      body: formData,
    });
    const data = await response.json();
    if (!data.ok) {
      console.error("[TelegramBridge] sendPhoto failed:", data.description);
    } else {
      console.log("[TelegramBridge] Photo sent successfully");
    }
  } catch (error) {
    console.error("[TelegramBridge] Failed to send photo:", error);
  }
}
