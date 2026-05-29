import { useSettingsStore } from "@/stores/settingsStore";
import { useChatStore } from "@/stores/chatStore";
import { readFile } from "@tauri-apps/plugin-fs";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import {
  detectTaskPrefix,
  extractOnceTask,
  getPendingConfirm,
  clearPendingConfirm,
  isConfirmation,
  isCancellation,
  confirmAndSaveTask,
  startTaskTimer,
  stopTaskTimer,
  isListCommand,
  buildTaskListReply,
  handleCallbackQuery,
  isDeleteCommand,
  fuzzyDeleteTask,
  getPendingDeleteChoices,
  deleteTaskByIndex,
  clearPendingDeleteChoices,
  isDirectCommand,
  directCommandAction,
  getCreateState,
  clearCreateState,
  handleCreateStep,
  tryParseRemindOrPush,
  typeToLabel,
  setPendingConfirm,
  InlineKeyboardRow,
} from "./taskManager";
import {
  detectScheduleIntent,
  extractScheduleFromChat,
  getPendingScheduleConfirm,
  clearPendingScheduleConfirm,
  isScheduleConfirmation,
  isScheduleCancellation,
  confirmAndSaveSchedule,
  isScheduleListCommand,
  buildScheduleListReply,
  isScheduleDeleteCommand,
  fuzzyDeleteSchedule,
  getPendingDeleteScheduleChoices,
  deleteScheduleByIndex,
  clearPendingDeleteScheduleChoices,
  startScheduleTimer,
  stopScheduleTimer,
} from "./scheduleManager";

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

  try {
    await setupBotCommands(settings.telegramBotToken);
  } catch (e) {
    console.warn("[TelegramBridge] 设置 Bot 命令失败:", e);
  }

  await startTaskTimer(sendTelegramMessage);
  await startScheduleTimer(sendTelegramMessage);
}

export function stopTelegramPolling() {
  if (pollingInterval) {
    window.clearInterval(pollingInterval);
    pollingInterval = null;
    console.log("[TelegramBridge] Stopped polling.");
  }
  stopTaskTimer();
  stopScheduleTimer();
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

let isPolling = false;

async function pollTelegram() {
  const settings = useSettingsStore.getState();
  if (!settings.telegramBotEnabled || !settings.telegramBotToken) {
    return;
  }

  if (isPolling) return;
  isPolling = true;

  const token = settings.telegramBotToken;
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

      // ---- 处理 Inline Keyboard 按钮回调 ----
      if (update.callback_query) {
        const callbackQuery = update.callback_query;
        const callbackChatId = callbackQuery.message?.chat?.id?.toString();
        const callbackData = callbackQuery.data;

        if (callbackChatId && callbackData) {
          // 安全校验
          if (settings.telegramChatId && settings.telegramChatId !== callbackChatId) {
            console.warn(`[TelegramBridge] Ignored callback from unverified chat ID: ${callbackChatId}`);
            // 仍需应答 callback
            await answerCallbackQuery(token, callbackQuery.id);
            continue;
          }

          console.log("[TelegramBridge] 收到按钮回调:", callbackData);
          await handleCallbackAction(token, callbackChatId, callbackQuery.id, callbackQuery.message?.message_id, callbackData);
        }
        continue;
      }

      // ---- 处理普通消息 ----
      const message = update.message;
      if (!message || !message.text) continue;

      const chatId = message.chat.id.toString();

      if (settings.telegramChatId && settings.telegramChatId !== chatId) {
        console.warn(`[TelegramBridge] Ignored message from unverified chat ID: ${chatId}`);
        continue;
      }

      if (!settings.telegramChatId) {
        useSettingsStore.getState().setTelegramChatId(chatId);
        console.log(`[TelegramBridge] Auto-bound to chat ID: ${chatId}`);
      }

      await handleIncomingMessage(chatId, token, message.text);
    }
  } catch (error) {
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
    // ---- 处理日程模糊删除的多选序号 ----
    const deleteScheduleChoices = getPendingDeleteScheduleChoices();
    if (deleteScheduleChoices && /^[1-5]$/.test(text.trim())) {
      const idx = parseInt(text.trim()) - 1;
      const reply = await deleteScheduleByIndex(idx);
      clearPendingDeleteScheduleChoices();
      await sendTelegramMessage(chatId, token, reply);
      return;
    }

    // ---- 处理模糊删除任务的多选序号 ----
    const deleteChoices = getPendingDeleteChoices();
    if (deleteChoices && /^[1-5]$/.test(text.trim())) {
      const idx = parseInt(text.trim()) - 1;
      const reply = await deleteTaskByIndex(idx);
      clearPendingDeleteChoices();
      await sendTelegramMessage(chatId, token, reply);
      return;
    }

    // ---- 处理待确认日程流程 ----
    const pendingSchedule = getPendingScheduleConfirm();
    if (pendingSchedule) {
      if (isScheduleConfirmation(text)) {
        console.log("[TelegramBridge] 用户确认日程");
        const reply = await confirmAndSaveSchedule(pendingSchedule.schedule);
        await sendTelegramMessage(chatId, token, reply);
        return;
      }

      if (isScheduleCancellation(text)) {
        console.log("[TelegramBridge] 用户取消日程");
        clearPendingScheduleConfirm();
        await sendTelegramMessage(chatId, token, "好的，日程不记了~");
        return;
      }

      console.log("[TelegramBridge] 用户修改日程内容，重新提取");
      clearPendingScheduleConfirm();
      const { isSchedule, cleanContent } = detectScheduleIntent(text);
      if (isSchedule && cleanContent) {
        const { janetReply, scheduleItem } = await extractScheduleFromChat(cleanContent);
        await sendTelegramMessage(chatId, token, scheduleItem ? janetReply : janetReply);
      } else {
        const { janetReply, scheduleItem } = await extractScheduleFromChat(text);
        if (scheduleItem) {
          await sendTelegramMessage(chatId, token, janetReply);
        } else {
          await sendTelegramMessage(chatId, token, '老板，你再说一遍要记什么日程？比如\u201C帮我记一下，6月1日提醒我带伞\u201D~');
        }
      }
      return;
    }

    // ---- 处理待确认任务流程 ----
    const pending = getPendingConfirm();
    if (pending) {
      if (isConfirmation(text)) {
        console.log("[TelegramBridge] 用户确认任务");
        const reply = await confirmAndSaveTask(pending.task);
        await sendTelegramMessage(chatId, token, reply);
        return;
      }

      if (isCancellation(text)) {
        console.log("[TelegramBridge] 用户取消任务");
        clearPendingConfirm();
        await sendTelegramMessage(chatId, token, "好的，已经取消了。你说新的吧~");
        return;
      }

      console.log("[TelegramBridge] 用户修改任务内容，重新提取");
      clearPendingConfirm();
      const { mode, cleanContent } = detectTaskPrefix(text);
      if (mode === "once" && cleanContent) {
        const { janetReply, taskItem } = await extractOnceTask(cleanContent);
        await sendTelegramMessage(chatId, token, taskItem ? janetReply : janetReply);
      } else {
        const { janetReply, taskItem } = await extractOnceTask(text);
        if (taskItem) {
          await sendTelegramMessage(chatId, token, janetReply);
        } else {
          await sendTelegramMessage(chatId, token, '老板，你再说一遍要记什么？格式是\u201C待办：xxxx\u201D哦~');
        }
      }
      return;
    }

    // ---- 处理交互式创建流程 ----
    const createState = getCreateState();
    if (createState.step !== "idle") {
      console.log("[TelegramBridge] 交互式创建流程，步骤:", createState.step);
      const reply = await handleCreateStep(text);
      if (reply) {
        await sendTelegramMessage(chatId, token, reply);
      } else {
        clearCreateState();
        await sendTelegramMessage(chatId, token, "好的，不记了~");
      }
      return;
    }
    if (isListCommand(text)) {
      console.log("[TelegramBridge] 用户请求查看任务列表");
      const { text: listText, replyMarkup } = await buildTaskListReply();
      await sendTelegramMessageWithKeyboard(chatId, token, listText, replyMarkup);
      return;
    }

    // ---- 自然语言删除任务 ----
    const deleteKeyword = isDeleteCommand(text);
    if (deleteKeyword) {
      console.log("[TelegramBridge] 自然语言删除:", deleteKeyword);
      const reply = await fuzzyDeleteTask(deleteKeyword);
      await sendTelegramMessage(chatId, token, reply);
      return;
    }

    // ---- 文本指令 /del /pause /resume ----
    const directCmd = isDirectCommand(text);
    if (directCmd) {
      console.log(`[TelegramBridge] 文本指令: ${directCmd.action} ${directCmd.taskId}`);
      const reply = await directCommandAction(directCmd.action, directCmd.taskId);
      await sendTelegramMessage(chatId, token, reply);
      return;
    }

    // ---- 日程列表查看 ----
    if (isScheduleListCommand(text)) {
      console.log("[TelegramBridge] 用户请求查看日程列表");
      const listText = await buildScheduleListReply();
      await sendTelegramMessage(chatId, token, listText);
      return;
    }

    // ---- 自然语言删除日程 ----
    const scheduleDeleteKeyword = isScheduleDeleteCommand(text);
    if (scheduleDeleteKeyword) {
      console.log("[TelegramBridge] 自然语言删除日程:", scheduleDeleteKeyword);
      const reply = await fuzzyDeleteSchedule(scheduleDeleteKeyword);
      await sendTelegramMessage(chatId, token, reply);
      return;
    }

    // ---- 检测任务前缀 ----
    const { mode, cleanContent } = detectTaskPrefix(text);

    if (mode === "once") {
      if (cleanContent) {
        console.log("[TelegramBridge] 一次性任务模式:", cleanContent);
        const { janetReply, taskItem } = await extractOnceTask(cleanContent);
        await sendTelegramMessage(chatId, token, taskItem ? janetReply : janetReply);
        return;
      }
      await sendTelegramMessage(chatId, token, '老板，你要记什么呀？比如\u201C待办：明天上午十点开会\u201D~');
      return;
    }

    if (mode === "remind" || mode === "push") {
      const parsed = tryParseRemindOrPush(mode, cleanContent);

      if (parsed === "interactive") {
        // 智能解析失败，进入交互式创建流程
        console.log(`[TelegramBridge] 进入交互式${mode === "remind" ? "提醒" : "推送"}创建流程`);
        createState.step = "ask_type";
        createState.mode = mode;
        const prompt = mode === "remind"
          ? "好的，我来帮你设置提醒。先说说是\u201C每天\u201D\u201C工作日\u201D\u201C周末\u201D还是\u201C每周几\u201D？"
          : "好的，先说说推送频率：\u201C每天\u201D\u201C工作日\u201D\u201C周末\u201D还是\u201C每周几\u201D？";
        await sendTelegramMessage(chatId, token, prompt);
        return;
      }

      if (parsed) {
        // 智能解析成功，暂存待确认
        setPendingConfirm(parsed);
        const typeLabelText = typeToLabel(parsed.type);
        const actionLabel = mode === "remind" ? "提醒" : "推送";
        await sendTelegramMessage(chatId, token,
          `收到！我会${typeLabelText} ${parsed.time} ${actionLabel}你\u201C${parsed.title}\u201D。回复\u201C确认\u201D就正式记下。`);
        return;
      }
    }

    // ---- 检测日程意图 ----
    const scheduleIntent = detectScheduleIntent(text);
    if (scheduleIntent.isSchedule) {
      console.log("[TelegramBridge] 日程意图检测:", scheduleIntent.cleanContent);
      const { janetReply, scheduleItem } = await extractScheduleFromChat(scheduleIntent.cleanContent);
      if (scheduleItem) {
        await sendTelegramMessage(chatId, token, janetReply);
        return;
      }
    }

    // ---- 普通闲聊模式 ----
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

// ---- Inline Keyboard 按钮回调处理 ----

async function handleCallbackAction(
  token: string,
  chatId: string,
  callbackQueryId: string,
  _messageId: number | undefined,
  callbackData: string
) {
  try {
    // 先应答 callback，避免 Telegram 端一直显示 loading
    await answerCallbackQuery(token, callbackQueryId);

    const result = await handleCallbackQuery(callbackData);

    // 发送反馈消息
    if (result.replyText) {
      await sendTelegramMessage(chatId, token, result.replyText);
    }
  } catch (error) {
    console.error("[TelegramBridge] 按钮回调处理失败:", error);
    await answerCallbackQuery(token, callbackQueryId, "操作失败，请重试");
  }
}

async function answerCallbackQuery(token: string, callbackQueryId: string, text?: string) {
  const settings = useSettingsStore.getState();
  let rawProxy = settings.telegramProxyUrl || "https://api.telegram.org";
  if (!/^https?:\/\//i.test(rawProxy)) {
    rawProxy = "https://" + rawProxy;
  }
  const baseUrl = rawProxy.replace(/\/+$/, "");
  const url = `${baseUrl}/bot${token}/answerCallbackQuery`;

  try {
    await tauriFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        text: text || "",
      }),
    });
  } catch (error) {
    console.warn("[TelegramBridge] answerCallbackQuery 失败:", error);
  }
}

// ---- 消息发送（支持 Inline Keyboard） ----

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
        parse_mode: "Markdown",
      }),
    });
  } catch (error) {
    console.error("[TelegramBridge] Failed to send message back:", error);
  }
}

async function sendTelegramMessageWithKeyboard(
  chatId: string,
  token: string,
  text: string,
  replyMarkup: InlineKeyboardRow[]
) {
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
        parse_mode: "Markdown",
        reply_markup: {
          inline_keyboard: replyMarkup.map((row) =>
            row.buttons.map((btn) => ({
              text: btn.text,
              callback_data: btn.callback_data,
            }))
          ),
        },
      }),
    });
    console.log("[TelegramBridge] 已发送内联键盘消息");
  } catch (error) {
    console.error("[TelegramBridge] 发送内联键盘消息失败:", error);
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

// 设置 Telegram Bot 快捷命令
async function setupBotCommands(token: string) {
  const settings = useSettingsStore.getState();
  let rawProxy = settings.telegramProxyUrl || "https://api.telegram.org";
  if (!/^https?:\/\//i.test(rawProxy)) {
    rawProxy = "https://" + rawProxy;
  }
  const baseUrl = rawProxy.replace(/\/+$/, "");
  const url = `${baseUrl}/bot${token}/setMyCommands`;

  const commands = [
    { command: "task", description: "➕ 记待办" },
    { command: "remind", description: "⏰ 设置提醒" },
    { command: "push", description: "📢 定时推送" },
    { command: "list", description: "📋 查看任务" },
  ];

  try {
    const response = await tauriFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commands }),
    });
    const data = await response.json();
    if (data.ok) {
      console.log("[TelegramBridge] Bot 快捷命令已设置: /task /remind /push /list");
    } else {
      console.warn("[TelegramBridge] 设置 Bot 命令失败:", data.description);
    }
  } catch (error) {
    console.warn("[TelegramBridge] 设置 Bot 命令网络错误:", error);
  }
}