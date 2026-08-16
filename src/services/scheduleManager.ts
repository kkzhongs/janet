import { useSettingsStore } from "@/stores/settingsStore";
import { AIAPIClient } from "@/services/api/client";
import { appDataDir, join } from "@tauri-apps/api/path";
import { readTextFile, writeTextFile, exists } from "@tauri-apps/plugin-fs";

export interface ScheduleItem {
  id: string;
  title: string;
  date: string;
  time: string;
  content: string;
  remindBefore: number;
  reminded: boolean;
  done: boolean;
  createdAt: string;
}

export function generateScheduleId(): string {
  return Date.now().toString();
}

function scheduleKey(title: string, date: string, time: string): string {
  const source = `${title.trim()}|${date}|${time}`;
  let hash = 0;
  for (let index = 0; index < source.length; index += 1) hash = (hash * 31 + source.charCodeAt(index)) | 0;
  return `schedule-${date}-${time.replace(":", "")}-${(hash >>> 0).toString(36)}`;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function nowDateTimeStr(): string {
  const n = new Date();
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())} ${pad(n.getHours())}:${pad(n.getMinutes())}`;
}

function todayStr(): string {
  const n = new Date();
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
}

// ==================== schedules.json 读写 ====================

const SCHEDULES_FILENAME = "schedules.json";

async function getSchedulesFilePath(): Promise<string> {
  const appData = await appDataDir();
  return join(appData, SCHEDULES_FILENAME);
}

export async function loadSchedules(): Promise<ScheduleItem[]> {
  try {
    const filePath = await getSchedulesFilePath();
    const fileExists = await exists(filePath);
    if (!fileExists) {
      console.log("[ScheduleManager] schedules.json 不存在，返回空列表");
      return [];
    }
    const content = await readTextFile(filePath);
    const raw: ScheduleItem[] = JSON.parse(content);
    console.log(`[ScheduleManager] 已加载 ${raw.length} 条日程`);
    return raw;
  } catch (error) {
    console.error("[ScheduleManager] 读取 schedules.json 失败:", error);
    return [];
  }
}

export async function saveSchedules(schedules: ScheduleItem[]): Promise<void> {
  try {
    const filePath = await getSchedulesFilePath();
    await writeTextFile(filePath, JSON.stringify(schedules, null, 2));
    console.log(`[ScheduleManager] 已写入 ${schedules.length} 条日程`);
  } catch (error) {
    console.error("[ScheduleManager] 写入 schedules.json 失败:", error);
  }
}

export async function addSchedule(item: ScheduleItem): Promise<void> {
  const schedules = await loadSchedules();
  schedules.push(item);
  await saveSchedules(schedules);
}

/** Creates a reminder exactly once for the same title/date/time triple. */
export async function createScheduleOnce(input: Pick<ScheduleItem, "title" | "date" | "time" | "content">): Promise<{ created: boolean; schedule: ScheduleItem }> {
  const title = input.title.trim();
  if (!title) throw new Error("Schedule title is required");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new Error("Schedule date must use YYYY-MM-DD");
  if (!/^\d{2}:\d{2}$/.test(input.time)) throw new Error("Schedule time must use HH:MM");

  const id = scheduleKey(title, input.date, input.time);
  const schedules = await loadSchedules();
  const existing = schedules.find((schedule) => schedule.id === id);
  if (existing) return { created: false, schedule: existing };

  const schedule: ScheduleItem = {
    id,
    title,
    date: input.date,
    time: input.time,
    content: input.content.trim() || `📅 日程提醒：${title}`,
    remindBefore: 0,
    reminded: false,
    done: false,
    createdAt: nowDateTimeStr(),
  };
  await saveSchedules([...schedules, schedule]);
  return { created: true, schedule };
}

export async function updateSchedule(id: string, updates: Partial<ScheduleItem>): Promise<void> {
  const schedules = await loadSchedules();
  const idx = schedules.findIndex((s) => s.id === id);
  if (idx !== -1) {
    schedules[idx] = { ...schedules[idx], ...updates };
    await saveSchedules(schedules);
  }
}

export async function deleteSchedule(id: string): Promise<void> {
  const schedules = await loadSchedules();
  const filtered = schedules.filter((s) => s.id !== id);
  await saveSchedules(filtered);
}

// ==================== 对话意图检测 ====================

const SCHEDULE_PREFIXES = [
  "帮我记一下",
  "帮我记住",
  "记住",
  "记一下",
  "记着",
  "别忘了",
  "不要忘记",
  "提醒我",
  "提醒",
] as const;

export function detectScheduleIntent(text: string): { isSchedule: boolean; cleanContent: string } {
  const trimmed = text.trim();

  for (const prefix of SCHEDULE_PREFIXES) {
    if (trimmed.startsWith(prefix)) {
      const cleanContent = trimmed.slice(prefix.length).trim();
      if (cleanContent) {
        return { isSchedule: true, cleanContent };
      }
    }
  }

  const datePatterns = [
    /下个月\d{1,2}号/,
    /\d{1,2}月\d{1,2}[号日]/,
    /明天|后天|大后天/,
    /下周[一二三四五六日天]/,
    /这周[一二三四五六日天]/,
    /周[一二三四五六日天]/,
  ];

  for (const pattern of datePatterns) {
    if (pattern.test(trimmed)) {
      // A bare "记" is far too broad: "会议记录" must remain normal chat
      // so a relevant Skill can be suggested instead of creating a schedule.
      const hasReminder = /(提醒我|提醒|别忘|不要忘|记得在|帮我记下|帮我记住)/.test(trimmed);
      if (hasReminder) {
        return { isSchedule: true, cleanContent: trimmed };
      }
    }
  }

  return { isSchedule: false, cleanContent: trimmed };
}

// ==================== AI 提取日程 ====================

const SCHEDULE_EXTRACTION_SYSTEM_PROMPT = `你是一个日程提取助手。用户会给你一段包含日期和事件内容的文本，你需要：

1. 提取事件内容（做什么事）
2. 将自然语言日期（如"下个月15号"、"明天"、"6月1日"）转换为标准的 YYYY-MM-DD 格式
3. 如果用户提到了具体时间，提取为 HH:MM 格式；如果没有提到时间，设为 09:00
4. 当前的实际时间是 {currentTime}，今天是 {currentWeekday}，当前月份是 {currentMonth}，请以此为基础推算

你必须严格按照以下格式回复：

好的，我会在 YYYY年MM月DD日 HH:MM 提醒你【事件内容】。回复"确认"就正式记下了。

[SCHEDULE]{"content":"事件内容","date":"YYYY-MM-DD","time":"HH:MM"}[/SCHEDULE]

注意：
- 不要在 [SCHEDULE] 标记前后添加任何多余文本
- 时间必须是 24 小时制
- "下个月"指的是当前月份的下一个月
- "明天"指的是当前日期的下一个日期
- 如果用户说"xx号"没说月份，默认是本月或下月（根据是否已过）`;

export function parseScheduleMarker(response: string): { content: string; date: string; time: string } | null {
  const match = response.match(/\[SCHEDULE\]([\s\S]*?)\[\/SCHEDULE\]/);
  if (!match) {
    console.log("[ScheduleManager] 未在回复中找到 [SCHEDULE] 标记");
    return null;
  }
  try {
    const data = JSON.parse(match[1].trim());
    if (!data.content || !data.date) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date)) return null;
    if (!/^\d{2}:\d{2}$/.test(data.time || "")) data.time = "09:00";
    return { content: data.content, date: data.date, time: data.time || "09:00" };
  } catch {
    return null;
  }
}

export async function extractScheduleFromChat(
  userMessage: string
): Promise<{ janetReply: string; scheduleItem: ScheduleItem | null }> {
  const settings = useSettingsStore.getState();
  const safeRoute = settings.safeRoute;
  const apiConfig = settings.apiConfigs[safeRoute.provider];

  if (!apiConfig?.apiKey) {
    return {
      janetReply: "老板，我的日程功能还没配置好，你帮我在设置里配置一下 API Key 就好啦~",
      scheduleItem: null,
    };
  }

  const now = new Date();
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const systemPrompt = SCHEDULE_EXTRACTION_SYSTEM_PROMPT
    .replace("{currentTime}", now.toLocaleString("zh-CN", { hour12: false }))
    .replace("{currentWeekday}", weekdays[now.getDay()])
    .replace("{currentMonth}", `${now.getMonth() + 1}月`);

  console.log("[ScheduleManager] AI 提取日程:", userMessage);

  try {
    const client = new AIAPIClient({
      provider: apiConfig.provider,
      apiKey: apiConfig.apiKey,
      baseUrl: apiConfig.baseUrl,
      models: apiConfig.models,
    });
    const response = await client.chatComplete({
      model: safeRoute.model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userMessage },
      ],
      temperature: 0.1,
      max_tokens: 512,
      stream: false,
    });

    console.log("[ScheduleManager] AI 回复:", response);
    const extracted = parseScheduleMarker(response);

    if (extracted) {
      const scheduleItem: ScheduleItem = {
        id: generateScheduleId(),
        title: extracted.content,
        date: extracted.date,
        time: extracted.time,
        content: `📅 日程提醒：${extracted.content}`,
        remindBefore: 0,
        reminded: false,
        done: false,
        createdAt: nowDateTimeStr(),
      };

      pendingScheduleConfirm = { schedule: scheduleItem, rawResponse: response };
      console.log(`[ScheduleManager] 提取日程: id="${scheduleItem.id}", date="${scheduleItem.date}"`);

      const janetReply = response.replace(/\[SCHEDULE\][\s\S]*?\[\/SCHEDULE\]/, "").trim();
      return { janetReply, scheduleItem };
    }

    return { janetReply: response, scheduleItem: null };
  } catch (error) {
    console.error("[ScheduleManager] API 调用失败:", error);
    return { janetReply: "抱歉老板，网络不太好，再说一遍？", scheduleItem: null };
  }
}

// ==================== 待确认日程暂存 ====================

interface PendingConfirmSchedule {
  schedule: ScheduleItem;
  rawResponse: string;
}

let pendingScheduleConfirm: PendingConfirmSchedule | null = null;

export function getPendingScheduleConfirm(): PendingConfirmSchedule | null {
  return pendingScheduleConfirm;
}

export function clearPendingScheduleConfirm(): void {
  pendingScheduleConfirm = null;
}

export function setPendingScheduleConfirm(schedule: ScheduleItem): void {
  pendingScheduleConfirm = { schedule, rawResponse: "" };
  console.log(`[ScheduleManager] 暂存待确认日程: id="${schedule.id}", title="${schedule.title}"`);
}

const CONFIRM_WORDS = ["确认", "好", "是的", "对", "记吧", "可以", "行", "ok", "OK", "嗯", "好的", "对的"];

export function isScheduleConfirmation(text: string): boolean {
  const t = text.trim();
  return CONFIRM_WORDS.some((w) => t === w || t.startsWith(w));
}

const CANCEL_WORDS = ["不对", "取消", "算了", "不用", "不要"];

export function isScheduleCancellation(text: string): boolean {
  const t = text.trim();
  return CANCEL_WORDS.some((w) => t.startsWith(w));
}

export async function confirmAndSaveSchedule(schedule: ScheduleItem): Promise<string> {
  await addSchedule(schedule);
  pendingScheduleConfirm = null;

  const dateStr = schedule.date.replace(
    /(\d{4})-(\d{2})-(\d{2})/,
    (_, y, m, d) => `${y}年${parseInt(m)}月${parseInt(d)}日`
  );
  return `收到！我会在 ${dateStr} ${schedule.time} 提醒你${schedule.title}。放心吧老板~`;
}

// ==================== 日程列表查看 ====================

export async function buildScheduleListReply(): Promise<string> {
  const schedules = await loadSchedules();
  const today = todayStr();

  const upcoming = schedules
    .filter((s) => !s.done && s.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

  const past = schedules
    .filter((s) => !s.done && s.date < today)
    .sort((a, b) => b.date.localeCompare(a.date));

  const done = schedules
    .filter((s) => s.done)
    .sort((a, b) => b.date.localeCompare(a.date));

  if (schedules.length === 0) {
    return "📋 你还没有日程哦~\n\n试试跟我说：\n\"帮我记一下，6月1日提醒我带伞\"\n\"记住，下个月15号有个会议\"";
  }

  const numberIcons = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];
  let text = "📅 **你的日程**\n\n";

  if (upcoming.length > 0) {
    text += "🔜 **即将到来：**\n";
    for (let i = 0; i < upcoming.length; i++) {
      const s = upcoming[i];
      const icon = numberIcons[i] || `${i + 1}️⃣`;
      const isToday = s.date === today;
      const dateLabel = isToday ? "今天" : `${parseInt(s.date.split("-")[1])}月${parseInt(s.date.split("-")[2])}日`;
      text += `${icon} ${dateLabel} ${s.time} ${s.title}\n`;
    }
  }

  if (past.length > 0) {
    text += "\n⏰ **已过期：**\n";
    for (let i = 0; i < past.length; i++) {
      const s = past[i];
      const icon = numberIcons[upcoming.length + i] || `${upcoming.length + i + 1}️⃣`;
      text += `${icon} ${parseInt(s.date.split("-")[1])}月${parseInt(s.date.split("-")[2])}日 ${s.time} ${s.title}\n`;
    }
  }

  if (done.length > 0) {
    text += `\n✅ **已完成：${done.length} 条**\n`;
  }

  text += `\n📊 共 ${upcoming.length} 条待办`;
  if (past.length > 0) text += `，${past.length} 条已过期`;

  return text;
}

export function isScheduleListCommand(text: string): boolean {
  const trimmed = text.trim().toLowerCase();
  return trimmed === "/schedule" || trimmed === "查看日程" || trimmed === "我的日程" || trimmed === "日程";
}

// ==================== 自然语言删除日程 ====================

let pendingDeleteScheduleChoices: ScheduleItem[] | null = null;

export function getPendingDeleteScheduleChoices(): ScheduleItem[] | null {
  return pendingDeleteScheduleChoices;
}

export function clearPendingDeleteScheduleChoices(): void {
  pendingDeleteScheduleChoices = null;
}

export function isScheduleDeleteCommand(text: string): string | null {
  const trimmed = text.trim();
  const patterns = [/^删除日程(.+)/, /^删掉日程(.+)/, /^删除日程：(.+)/];
  for (const pattern of patterns) {
    const match = trimmed.match(pattern);
    if (match) return match[1].trim();
  }
  return null;
}

export async function fuzzyDeleteSchedule(keyword: string): Promise<string> {
  console.log(`[ScheduleManager] 自然语言删除日程：${keyword}`);

  const schedules = await loadSchedules();
  const activeSchedules = schedules.filter((s) => !s.done);

  if (activeSchedules.length === 0) return "你还没有日程，没什么可删的~";

  const keywordChars = keyword.replace(/\s+/g, "").split("");
  const scored = activeSchedules.map((schedule) => {
    const titleChars = schedule.title.replace(/\s+/g, "").split("");
    let matchCount = 0;
    for (const ch of keywordChars) {
      if (titleChars.includes(ch)) matchCount++;
    }
    const score = keywordChars.length > 0 ? matchCount / keywordChars.length : 0;
    const bonus = schedule.title.includes(keyword) ? 0.3 : 0;
    return { schedule, score: score + bonus };
  });

  const matched = scored.filter((s) => s.score >= 0.4).sort((a, b) => b.score - a.score);

  if (matched.length === 0) {
    return `没找到跟"${keyword}"相关的日程，说具体一点？或发 /schedule 看看`;
  }

  if (matched.length === 1) {
    const target = matched[0].schedule;
    await deleteSchedule(target.id);
    return `已删除日程【${target.title}】`;
  }

  const icons = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"];
  let reply = `找到 ${matched.length} 个相关日程，发序号给我：\n\n`;
  for (let i = 0; i < Math.min(matched.length, 5); i++) {
    const s = matched[i].schedule;
    reply += `${icons[i]} ${s.title}（${parseInt(s.date.split("-")[1])}月${parseInt(s.date.split("-")[2])}日）\n`;
  }
  pendingDeleteScheduleChoices = matched.slice(0, 5).map((m) => m.schedule);
  return reply;
}

export async function deleteScheduleByIndex(index: number): Promise<string> {
  if (!pendingDeleteScheduleChoices || index < 0 || index >= pendingDeleteScheduleChoices.length) {
    pendingDeleteScheduleChoices = null;
    return "序号不对，重新发 /schedule 看看~";
  }
  const target = pendingDeleteScheduleChoices[index];
  pendingDeleteScheduleChoices = null;

  await deleteSchedule(target.id);
  return `已删除日程【${target.title}】`;
}

// ==================== 定时提醒 ====================

let scheduleTimerInterval: number | null = null;

export async function startScheduleTimer(
  sendReminder?: (chatId: string, token: string, text: string) => Promise<void>
): Promise<void> {
  if (scheduleTimerInterval) return;

  console.log("[ScheduleManager] 启动日程定时器（每 60 秒）");
  scheduleTimerInterval = window.setInterval(async () => {
    await checkDueSchedules(sendReminder);
  }, 60000);
  await checkDueSchedules(sendReminder);
}

export function stopScheduleTimer(): void {
  if (scheduleTimerInterval) {
    window.clearInterval(scheduleTimerInterval);
    scheduleTimerInterval = null;
    console.log("[ScheduleManager] 已停止日程定时器");
  }
}

async function sendInAppScheduleReminder(title: string, content: string): Promise<void> {
  try {
    const { useChatStore } = await import("@/stores/chatStore");
    const { ensureConversation, appendMessageToConversation } = useChatStore.getState();
    const conversationId = ensureConversation("日程提醒", false);
    appendMessageToConversation(conversationId, {
      id: `schedule_reminder_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      role: "assistant",
      content: `📅 **${title}**\n\n${content}`,
      timestamp: Date.now(),
    });
    console.log(`[ScheduleManager] 程序内提醒已发送: "${title}"`);
  } catch (e) {
    console.error("[ScheduleManager] 发送程序内提醒失败:", e);
  }
}

async function checkDueSchedules(
  sendReminder?: (chatId: string, token: string, text: string) => Promise<void>
): Promise<void> {
  const settings = useSettingsStore.getState();
  const telegramConfigured = settings.telegramBotEnabled && settings.telegramBotToken && settings.telegramChatId;

  const schedules = await loadSchedules();
  if (schedules.length === 0) return;

  const now = new Date();
  const nowDate = todayStr();
  const nowHHMM = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const nowFull = `${nowDate} ${nowHHMM}`;

  let hasChanges = false;
  const inAppReminders: { title: string; content: string }[] = [];

  for (const schedule of schedules) {
    if (schedule.done || schedule.reminded) continue;

    const scheduleFull = `${schedule.date} ${schedule.time}`;

    if (scheduleFull > nowFull) continue;

    console.log(`[ScheduleManager] 触发日程提醒: "${schedule.title}"`);

    const text = schedule.content;

    if (sendReminder && telegramConfigured) {
      await sendReminder(settings.telegramChatId, settings.telegramBotToken, text);
    }

    inAppReminders.push({ title: schedule.title, content: text });

    schedule.reminded = true;
    hasChanges = true;
  }

  if (hasChanges) {
    await saveSchedules(schedules);
    console.log("[ScheduleManager] 已更新日程提醒状态");

    for (const reminder of inAppReminders) {
      await sendInAppScheduleReminder(reminder.title, reminder.content);
    }
  }
}

// ==================== 统计 ====================

export async function getScheduleStats(): Promise<{ total: number; upcoming: number; today: number; overdue: number }> {
  const schedules = await loadSchedules();
  const today = todayStr();
  const active = schedules.filter((s) => !s.done);

  return {
    total: active.length,
    upcoming: active.filter((s) => s.date > today).length,
    today: active.filter((s) => s.date === today).length,
    overdue: active.filter((s) => s.date < today).length,
  };
}
