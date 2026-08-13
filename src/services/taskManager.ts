/**
 * 任务管理器 v2
 * 支持四种任务类型：once（一次性）/ daily（每天）/ weekly（每周）/ workday（工作日）/ holiday（周末）
 * 完整生命周期：前缀检测 → 交互式创建 / AI 提取 → 二次确认 → 落库
 * 任务管理：/list 内联键盘 → 按钮操作 / 文本指令
 * 定时提醒：每 60 秒 HH:MM 匹配 → 周期判断 → Telegram 推送
 */

import { useSettingsStore } from "@/stores/settingsStore";
import { AIAPIClient } from "@/services/api/client";
import { appDataDir, join } from "@tauri-apps/api/path";
import { readTextFile, writeTextFile, exists } from "@tauri-apps/plugin-fs";
import { fetchDynamicContent, type ContentProvider } from "@/services/dynamicContentService";
import { emitPetEvent } from "@/runtime/pet/petEventBus";

// ==================== 类型定义 ====================

export type TaskType = "once" | "daily" | "weekly" | "workday" | "holiday";

export type ContentFormat = "detailed" | "compact";

export interface TaskItem {
  id: string;
  title: string;
  type: TaskType;
  time: string;            // once: "YYYY-MM-DD HH:MM"  循环: "HH:MM"
  content: string;          // 提醒时发送给用户的内容（provider 存在时作为兜底文案）
  provider?: ContentProvider; // 动态内容源：github_trending / ai_news / weather
  format?: ContentFormat;   // 推送格式：detailed（详细）/ compact（紧凑）
  source: "user" | "preset"; // 用户自定 / 系统预设
  enabled: boolean;
  done: boolean;            // 仅 once 类型使用
  last_triggered: string;   // "YYYY-MM-DD" 最后一次触发日期，防止一天内重复
  created_at: string;       // "YYYY-MM-DD HH:MM"
}

export interface InlineKeyboardButton {
  text: string;
  callback_data: string;
}

export interface InlineKeyboardRow {
  buttons: InlineKeyboardButton[];
}

interface PendingConfirmTask {
  task: TaskItem;
  rawResponse: string;
}

// ==================== ID 生成 ====================

export function generateTaskId(): string {
  return Date.now().toString();
}

function nowDateTimeStr(): string {
  const n = new Date();
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())} ${pad(n.getHours())}:${pad(n.getMinutes())}`;
}

function todayStr(): string {
  const n = new Date();
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

// ==================== 预设推送文案 ====================

const PRESET_CONTENTS: Record<string, string> = {
  "财经": "早安，财经简报功能已启动，今日内容待接入。",
  "财经消息": "早安，财经简报功能已启动，今日内容待接入。",
  "吃饭": "到饭点了，记得按时吃饭。",
  "按时吃饭": "到饭点了，记得按时吃饭。",
  "午饭": "到饭点了，记得按时吃饭。",
  "运动": "起身活动一下，别久坐。",
  "起身活动": "起身活动一下，别久坐。",
  "喝水": "该喝水啦，一天八杯水别忘了~",
  "休息": "盯屏幕久了，闭眼休息一下。",
};

function getPresetContent(keyword: string): string | null {
  // 精确匹配
  if (PRESET_CONTENTS[keyword]) return PRESET_CONTENTS[keyword];
  // 模糊匹配
  for (const [key, value] of Object.entries(PRESET_CONTENTS)) {
    if (keyword.includes(key)) return value;
  }
  return null;
}

// ==================== 任务前缀检测 ====================

const ONCE_PREFIXES = ["待办：", "/task ", "/todo ", "记一下 "] as const;

const REMIND_PREFIXES = ["提醒我 ", "/remind "] as const;

const PUSH_PREFIXES = ["推送 ", "/push "] as const;

export type CreateMode = "once" | "remind" | "push";

export function detectTaskPrefix(text: string): { mode: CreateMode | null; cleanContent: string } {
  const trimmed = text.trim();

  for (const prefix of REMIND_PREFIXES) {
    if (trimmed.startsWith(prefix)) {
      return { mode: "remind", cleanContent: trimmed.slice(prefix.length).trim() };
    }
  }
  for (const prefix of PUSH_PREFIXES) {
    if (trimmed.startsWith(prefix)) {
      return { mode: "push", cleanContent: trimmed.slice(prefix.length).trim() };
    }
  }
  for (const prefix of ONCE_PREFIXES) {
    if (trimmed.startsWith(prefix)) {
      return { mode: "once", cleanContent: trimmed.slice(prefix.length).trim() };
    }
  }

  // 无前缀输入 "提醒我" 或 "推送" 也进入交互模式
  if (trimmed === "/remind" || trimmed === "提醒我") {
    return { mode: "remind", cleanContent: "" };
  }
  if (trimmed === "/push" || trimmed === "推送") {
    return { mode: "push", cleanContent: "" };
  }
  if (trimmed === "/task" || trimmed === "/todo") {
    return { mode: "once", cleanContent: "" };
  }

  return { mode: null, cleanContent: trimmed };
}

// ==================== 命令检测 ====================

export function isListCommand(text: string): boolean {
  const trimmed = text.trim().toLowerCase();
  return trimmed === "/list" || trimmed === "查看任务" || trimmed === "我的任务";
}

const DELETE_PATTERNS = [/^删除(.+)/, /^删掉(.+)/, /^移除(.+)/];

export function isDeleteCommand(text: string): string | null {
  const trimmed = text.trim();
  for (const pattern of DELETE_PATTERNS) {
    const match = trimmed.match(pattern);
    if (match) return match[1].trim();
  }
  return null;
}

export function isDirectCommand(text: string): { action: string; taskId: string } | null {
  const trimmed = text.trim();
  const delMatch = trimmed.match(/^\/del\s+(.+)/);
  if (delMatch) return { action: "del", taskId: delMatch[1].trim() };
  const pauseMatch = trimmed.match(/^\/pause\s+(.+)/);
  if (pauseMatch) return { action: "pause", taskId: pauseMatch[1].trim() };
  const resumeMatch = trimmed.match(/^\/resume\s+(.+)/);
  if (resumeMatch) return { action: "resume", taskId: resumeMatch[1].trim() };
  return null;
}

// ==================== 交互式创建状态机 ====================

type CreateStep = "idle" | "ask_type" | "ask_time" | "ask_content" | "confirm";

interface CreateState {
  step: CreateStep;
  mode: CreateMode;
  taskType?: TaskType;
  time?: string;
  content?: string;
}

let createState: CreateState = { step: "idle", mode: "once" };

export function getCreateState(): CreateState {
  return createState;
}

export function clearCreateState(): void {
  createState = { step: "idle", mode: "once" };
}

/**
 * 处理交互式创建流程的每一步，返回 Janet 的回复。
 * 返回 null 表示创建流程已完成（已落库或取消）。
 */
export async function handleCreateStep(userInput: string): Promise<string | null> {
  const input = userInput.trim();
  const cs = createState;

  // 用户取消
  if (input === "取消" || input === "算了") {
    clearCreateState();
    return "好的，不记了~";
  }

  if (cs.step === "ask_type") {
    const typeResult = parseTypeInput(input);
    if (!typeResult) {
      return "我没听懂，你说\u201C每天\u201D、\u201C工作日\u201D、\u201C周末\u201D还是\u201C每周几\u201D？";
    }
    cs.taskType = typeResult;
    cs.step = "ask_time";
    return "好的，几点提醒？（比如 12:00 或 15:00）";
  }

  if (cs.step === "ask_time") {
    const timeResult = parseTimeInput(input);
    if (!timeResult) {
      return "时间格式不太对，用 HH:MM 格式试试？比如 09:00";
    }
    cs.time = timeResult;
    if (cs.mode === "push") {
      // push 模式时间定好后还需要问内容
      cs.step = "ask_content";
      return "你要推送什么内容？比如\u201C财经消息\u201D\u201C按时吃饭\u201D\u201C起身活动\u201D\u201C喝水\u201D";
    } else {
      cs.step = "ask_content";
      return "提醒内容是什么？（比如\u201C按时吃饭\u201D\u201C交报告\u201D）";
    }
  }

  if (cs.step === "ask_content") {
    cs.content = input;

    // 构建最终任务确认
    const typeLabel = typeToLabel(cs.taskType || "daily");
    const taskId = generateTaskId();
    const now = nowDateTimeStr();

    // 对于 push 模式，尝试匹配预设文案
    let finalContent = input;
    let source: "user" | "preset" = "user";
    let provider: ContentProvider | undefined;

    if (cs.mode === "push") {
      const preset = getPresetContent(input);
      if (preset) {
        finalContent = preset;
        source = "preset";
      }

      // 检测动态内容 provider
      const inputLower = input.toLowerCase();
      if (/ai.?资讯|ai.?早报|ai.?新闻|人工智能/.test(inputLower)) {
        provider = "ai_news";
      } else if (/github|代码趋势|开源项目|热门项目|github.?热门|github.?趋势|技术趋势/.test(inputLower)) {
        provider = "github_trending";
      } else if (/天气|天气预报|今日天气|气象/.test(inputLower)) {
        provider = "weather";
      }
    }

    const task: TaskItem = {
      id: taskId,
      title: input,
      type: cs.taskType || "daily",
      time: cs.time || "09:00",
      content: finalContent,
      provider,
      source,
      enabled: true,
      done: false,
      last_triggered: "",
      created_at: now,
    };

    // 暂存，等待确认
    pendingConfirm = { task, rawResponse: "" };
    createState = { step: "idle", mode: "once" };

    const prefix = cs.mode === "push" ? "推送" : "提醒";
    return `收到！我会${typeLabel} ${cs.time} ${prefix}你\u201C${task.title}\u201D。回复\u201C确认\u201D就正式记下。`;
  }

  return null;
}

function parseTypeInput(input: string): TaskType | null {
  const t = input.trim();
  if (t.includes("每天") || t.includes("每日") || t === "daily") return "daily";
  if (t.includes("工作日") || t.includes("周一到周五") || t.includes("上班") || t === "workday") return "workday";
  if (t.includes("周末") || t.includes("双休") || t.includes("周六日") || t === "holiday") return "holiday";
  if (t.includes("每周") || t.includes("星期") || t === "weekly") return "weekly";
  // 匹配"周一"
  const weekMatch = t.match(/周(一|二|三|四|五|六|日|天)/);
  if (weekMatch) return "weekly";
  return null;
}

function parseTimeInput(input: string): string | null {
  const t = input.trim();
  // HH:MM
  const match = t.match(/^(\d{1,2}):(\d{2})$/);
  if (match) {
    const h = parseInt(match[1]);
    const m = parseInt(match[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${pad(h)}:${pad(m)}`;
    }
  }
  // 中文时间 "下午3点" → AI 提取，这里简单处理
  const cnMatch = t.match(/(上午|下午|晚上)?(\d{1,2})点(\d{1,2})?分?/);
  if (cnMatch) {
    let h = parseInt(cnMatch[2]);
    const m = cnMatch[3] ? parseInt(cnMatch[3]) : 0;
    if (cnMatch[1] === "下午" || cnMatch[1] === "晚上") {
      if (h < 12) h += 12;
    }
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${pad(h)}:${pad(m)}`;
    }
  }
  return null;
}

export function typeToLabel(type: TaskType): string {
  switch (type) {
    case "daily": return "每天";
    case "weekly": return "每周";
    case "workday": return "工作日";
    case "holiday": return "周末";
    case "once": return "在指定时间";
  }
}

// ==================== 智能解析（非交互） ====================

/**
 * 尝试从用户输入智能解析周期/推送任务。成功返回完整 TaskItem，失败返回 "interactive" 需进入交互模式。
 */
export function tryParseRemindOrPush(
  mode: "remind" | "push",
  content: string
): TaskItem | "interactive" | null {
  if (!content) return "interactive";

  let parsed: Partial<TaskItem> | null;
  if (mode === "remind") {
    parsed = smartParseRemind(content);
  } else {
    parsed = smartParsePush(content);
  }

  if (parsed && parsed.type && parsed.title) {
    const now = nowDateTimeStr();
    return {
      id: generateTaskId(),
      title: parsed.title,
      type: parsed.type,
      time: parsed.time || "09:00",
      content: parsed.content || parsed.title,
      provider: parsed.provider,
      source: parsed.source || "user",
      enabled: true,
      done: false,
      last_triggered: "",
      created_at: now,
    };
  }

  return "interactive";
}

function smartParseRemind(input: string): Partial<TaskItem> | null {
  if (!input) return null;
  const trimmed = input.trim();

  let taskType: TaskType | null = null;
  let remaining = trimmed;

  // 解析类型关键词
  const typePatterns: [RegExp, TaskType][] = [
    [/每天|每日/, "daily"],
    [/工作日|周一到周五|上班日/, "workday"],
    [/周末|双休|节假日/, "holiday"],
    [/每周(一|二|三|四|五|六|日|天)/, "weekly"],
  ];

  for (const [pattern, type] of typePatterns) {
    if (pattern.test(remaining)) {
      taskType = type;
      remaining = remaining.replace(pattern, "").trim();
      break;
    }
  }

  if (!taskType) return null;

  // 解析时间
  let timeResult: string | null = null;
  const timePatterns = [
    /(\d{1,2}):(\d{2})/,
    /(上午|下午|晚上)?(\d{1,2})点(\d{1,2})?分?/,
  ];

  for (const pattern of timePatterns) {
    const m = remaining.match(pattern);
    if (m) {
      if (m[1] && m[1].includes(":")) {
        timeResult = parseTimeInput(m[0]);
      } else {
        timeResult = parseTimeInput(m[0]);
      }
      if (timeResult) {
        remaining = remaining.replace(m[0], "").trim();
        break;
      }
    }
  }

  // 剩余内容即标题
  const title = remaining.replace(/提醒我|提醒|推送/g, "").trim() || "未命名任务";

  return { type: taskType, time: timeResult || "09:00", title, content: title };
}

function smartParsePush(input: string): Partial<TaskItem> | null {
  if (!input) return null;
  const trimmed = input.trim();

  let taskType: TaskType | null = null;
  let remaining = trimmed;

  const typePatterns: [RegExp, TaskType][] = [
    [/每天|每日/, "daily"],
    [/工作日|周一到周五|上班日/, "workday"],
    [/周末|双休|节假日/, "holiday"],
    [/每周(一|二|三|四|五|六|日|天)/, "weekly"],
  ];

  for (const [pattern, type] of typePatterns) {
    if (pattern.test(remaining)) {
      taskType = type;
      remaining = remaining.replace(pattern, "").trim();
      break;
    }
  }

  if (!taskType) return null;

  // 解析时间
  let timeResult: string | null = null;
  const timePatterns = [
    /(\d{1,2}):(\d{2})/,
    /(上午|下午|晚上)?(\d{1,2})点(\d{1,2})?分?/,
  ];

  for (const pattern of timePatterns) {
    const m = remaining.match(pattern);
    if (m) {
      timeResult = parseTimeInput(m[0]);
      if (timeResult) {
        remaining = remaining.replace(m[0], "").trim();
        break;
      }
    }
  }

  // 标题：剩余文字，去掉"推送"等前缀词
  const title = remaining.replace(/推送|提醒|消息/g, "").trim() || "未命名推送";

  // 检测 provider
  let provider: ContentProvider | undefined;
  const titleLower = title.toLowerCase();
  if (/ai.?资讯|ai.?早报|ai.?新闻|人工智能/.test(titleLower)) {
    provider = "ai_news";
  } else if (/github|代码趋势|开源项目|热门项目|github.?热门|github.?趋势|技术趋势/.test(titleLower)) {
    provider = "github_trending";
  } else if (/天气|天气预报|今日天气|气象/.test(titleLower)) {
    provider = "weather";
  }

  // 匹配预设内容
  const presetContent = getPresetContent(title);
  const source: "user" | "preset" = presetContent ? "preset" : "user";
  const content = presetContent || title;

  return { type: taskType, time: timeResult || "09:00", title, content, source, provider };
}

// ==================== 待确认任务暂存 ====================

let pendingConfirm: PendingConfirmTask | null = null;

export function getPendingConfirm(): PendingConfirmTask | null {
  return pendingConfirm;
}

export function clearPendingConfirm(): void {
  pendingConfirm = null;
}

export function setPendingConfirm(task: TaskItem): void {
  pendingConfirm = { task, rawResponse: "" };
  console.log(`[TaskManager] 暂存待确认任务: id="${task.id}", title="${task.title}"`);
}

// ==================== AI 提取（一次性任务） ====================

const TASK_EXTRACTION_SYSTEM_PROMPT = `你是一个任务提取助手。用户会给你一段包含时间和任务内容的文本，你需要：

1. 提取任务内容（做什么）
2. 将自然语言时间（如"明天下午三点"、"周五晚上8点"）转换为标准的 YYYY-MM-DD HH:MM 格式
3. 当前的实际时间是 {currentTime}，今天是 {currentWeekday}，请以此为基础推算

你必须严格按照以下格式回复：

好的，我会在 YYYY年MM月DD日 HH:MM 提醒你【任务内容】。回复"确认"就正式记下了。

[TASK]{"content":"任务内容","time":"YYYY-MM-DD HH:MM"}[/TASK]

注意：
- 不要在 [TASK] 标记前后添加任何多余文本
- 时间必须是 24 小时制
- 如果用户没有提供足够的时间信息，默认设为明天上午 9:00`;

export function parseTaskMarker(response: string): { content: string; time: string } | null {
  const match = response.match(/\[TASK\]([\s\S]*?)\[\/TASK\]/);
  if (!match) {
    console.log("[TaskManager] 未在回复中找到 [TASK] 标记");
    return null;
  }
  try {
    const data = JSON.parse(match[1].trim());
    if (!data.content || !data.time) return null;
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(data.time)) return null;
    return { content: data.content, time: data.time };
  } catch {
    return null;
  }
}

export async function extractOnceTask(
  userMessage: string
): Promise<{ janetReply: string; taskItem: TaskItem | null }> {
  const settings = useSettingsStore.getState();
  const safeRoute = settings.safeRoute;
  const apiConfig = settings.apiConfigs[safeRoute.provider];

  if (!apiConfig?.apiKey) {
    return { janetReply: "老板，我的提醒功能还没配置好，你帮我在设置里配置一下 DeepSeek API Key 就好啦~", taskItem: null };
  }

  const now = new Date();
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const systemPrompt = TASK_EXTRACTION_SYSTEM_PROMPT
    .replace("{currentTime}", now.toLocaleString("zh-CN", { hour12: false }))
    .replace("{currentWeekday}", weekdays[now.getDay()]);

  console.log("[TaskManager] AI 提取一次性任务:", userMessage);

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

    console.log("[TaskManager] AI 回复:", response);
    const extracted = parseTaskMarker(response);

    if (extracted) {
      const nowStr = nowDateTimeStr();
      const taskItem: TaskItem = {
        id: generateTaskId(),
        title: extracted.content,
        type: "once",
        time: extracted.time,
        content: `⏰ 老板提醒：${extracted.content}`,
        source: "user",
        enabled: true,
        done: false,
        last_triggered: "",
        created_at: nowStr,
      };

      pendingConfirm = { task: taskItem, rawResponse: response };
      console.log(`[TaskManager] 提取一次性任务: id="${taskItem.id}", time="${taskItem.time}"`);

      const janetReply = response.replace(/\[TASK\][\s\S]*?\[\/TASK\]/, "").trim();
      return { janetReply, taskItem };
    }

    return { janetReply: response, taskItem: null };
  } catch (error) {
    console.error("[TaskManager] API 调用失败:", error);
    return { janetReply: "抱歉老板，网络不太好，再说一遍？", taskItem: null };
  }
}

// ==================== 确认词检测 ====================

const CONFIRM_WORDS = ["确认", "好", "是的", "对", "记吧", "可以", "行", "ok", "OK", "嗯", "好的", "对的"];

export function isConfirmation(text: string): boolean {
  const t = text.trim();
  return CONFIRM_WORDS.some((w) => t === w || t.startsWith(w));
}

const CANCEL_WORDS = ["不对", "取消", "算了", "不用", "不要"];

export function isCancellation(text: string): boolean {
  const t = text.trim();
  return CANCEL_WORDS.some((w) => t.startsWith(w));
}

// ==================== tasks.json 读写 ====================

const TASKS_FILENAME = "tasks.json";

async function getTasksFilePath(): Promise<string> {
  const appData = await appDataDir();
  return join(appData, TASKS_FILENAME);
}

export async function loadTasks(): Promise<TaskItem[]> {
  try {
    const filePath = await getTasksFilePath();
    const fileExists = await exists(filePath);
    if (!fileExists) {
      console.log("[TaskManager] tasks.json 不存在，返回空列表");
      return [];
    }
    const content = await readTextFile(filePath);
    const raw: Record<string, unknown>[] = JSON.parse(content);
    const tasks = raw.map((item) => migrateTask(item));

    // 自动清理已完成的一次性任务
    const cleaned = tasks.filter((t) => !(t.type === "once" && t.done));
    if (cleaned.length < tasks.length) {
      await saveTasksRaw(cleaned);
      console.log(`[TaskManager] 已加载 ${cleaned.length} 个任务（清理了 ${tasks.length - cleaned.length} 个已完成的一次性任务）`);
    } else {
      console.log(`[TaskManager] 已加载 ${tasks.length} 个任务`);
    }
    return cleaned;
  } catch (error) {
    console.error("[TaskManager] 读取 tasks.json 失败:", error);
    return [];
  }
}

/** 兼容旧版本数据迁移 */
function migrateTask(raw: Record<string, unknown>): TaskItem {
  const now = nowDateTimeStr();
  const hasType = typeof raw.type === "string";

  if (hasType) {
    // v2+ 格式，补齐缺失字段
    const provider = raw.provider as ContentProvider | undefined;
    return {
      id: String(raw.id || generateTaskId()),
      title: String(raw.title || raw.content || ""),
      type: raw.type as TaskType,
      time: String(raw.time || "09:00"),
      content: String(raw.content || ""),
      provider,
      source: (raw.source === "preset" ? "preset" : "user") as "user" | "preset",
      enabled: raw.enabled !== false,
      done: raw.done === true,
      last_triggered: String(raw.last_triggered || ""),
      created_at: String(raw.created_at || now),
    };
  }

  // v1 旧格式迁移
  const oldTime = String(raw.time || "");
  const isOnceType = oldTime.includes("-") && oldTime.includes(":");

  return {
    id: String(raw.id || generateTaskId()),
    title: String(raw.content || ""),
    type: isOnceType ? "once" : "daily",
    time: isOnceType ? oldTime : oldTime.slice(-5), // "HH:MM"
    content: String(raw.content || ""),
    source: "user",
    enabled: raw.enabled !== false,
    done: raw.done === true,
    last_triggered: "",
    created_at: now,
  };
}

async function saveTasksRaw(tasks: TaskItem[]): Promise<void> {
  try {
    const filePath = await getTasksFilePath();
    await writeTextFile(filePath, JSON.stringify(tasks, null, 2));
    console.log(`[TaskManager] 已写入 ${tasks.length} 个任务`);
  } catch (error) {
    console.error("[TaskManager] 写入失败:", error);
  }
}

export { saveTasksRaw as saveTasks };

export async function confirmAndSaveTask(task: TaskItem): Promise<string> {
  const tasks = await loadTasks();
  tasks.push(task);
  await saveTasksRaw(tasks);
  pendingConfirm = null;

  if (task.type === "once") {
    const timeStr = task.time.replace(
      /(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/,
      (_, _y, m, d, h, min) => `${parseInt(m)}月${parseInt(d)}日 ${h}:${min}`
    );
    return `收到！我会在 ${timeStr} 提醒你${task.title}。放心吧老板~`;
  } else {
    const typeLabel = typeToLabel(task.type);
    return `收到！已设置${typeLabel} ${task.time} ${task.source === "preset" ? "推送" : "提醒"}\u201C${task.title}\u201D。`;
  }
}

// ==================== /list 任务清单渲染 ====================

function formatTaskTime(task: TaskItem): string {
  if (task.type === "once") {
    return task.time.replace(
      /(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/,
      (_, _y, m, d, h, min) => {
        const now = new Date();
        const taskDate = new Date(parseInt(_y), parseInt(m) - 1, parseInt(d));
        const diffDays = Math.ceil((taskDate.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86400000);
        if (diffDays === 0) return `今天 ${h}:${min}`;
        if (diffDays === 1) return `明天 ${h}:${min}`;
        return `${parseInt(m)}月${parseInt(d)}日 ${h}:${min}`;
      }
    );
  }
  return task.time;
}

export async function buildTaskListReply(): Promise<{
  text: string;
  replyMarkup: InlineKeyboardRow[];
}> {
  const tasks = await loadTasks();
  const activeTasks = tasks.filter((t) => !t.done && t.enabled);
  const pausedTasks = tasks.filter((t) => !t.done && !t.enabled);

  // 分类
  const onceTasks = activeTasks.filter((t) => t.type === "once");
  const recurringTasks = activeTasks.filter((t) => t.type !== "once");
  const pausedAll = pausedTasks;

  if (activeTasks.length === 0 && pausedAll.length === 0) {
    return {
      text: "📋 你还没有任务哦~\n\n老板想记什么？试试：\n\u201C待办：明天下午三点交报告\u201D\n\u201C提醒我 每天 12:00 按时吃饭\u201D\n\u201C推送 每天 09:00 财经消息\u201D",
      replyMarkup: [{ buttons: [{ text: "➕ 新增任务", callback_data: "add:new" }] }],
    };
  }

  const numberIcons = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];
  let text = "📋 **你的任务清单**\n\n";

  // 一次性任务区块
  if (onceTasks.length > 0) {
    text += "🕐 **一次性任务：**\n";
    for (let i = 0; i < onceTasks.length; i++) {
      const task = onceTasks[i];
      const icon = numberIcons[i] || `${i + 1}️⃣`;
      text += `${icon} ${formatTaskTime(task)} ${task.title}\n`;
    }
  }

  // 循环任务区块
  if (recurringTasks.length > 0) {
    text += "\n🔄 **循环任务：**\n";
    for (let i = 0; i < recurringTasks.length; i++) {
      const task = recurringTasks[i];
      const idx = onceTasks.length + i;
      const icon = numberIcons[idx] || `${idx + 1}️⃣`;
      const typeLabel = typeToLabel(task.type);
      const providerTag = task.provider === "ai_news" ? " 📰" : task.provider === "github_trending" ? " 🔥" : task.provider === "weather" ? " 🌤️" : "";
      text += `${icon} ${typeLabel} ${task.time} ${task.title}${providerTag}\n`;
    }
  }

  // 已暂停区块
  if (pausedAll.length > 0) {
    text += "\n⏸️ **已暂停：**\n";
    for (let i = 0; i < pausedAll.length; i++) {
      const task = pausedAll[i];
      const idx = onceTasks.length + recurringTasks.length + i;
      const icon = numberIcons[idx] || `${idx + 1}️⃣`;
      const providerTag = task.provider === "ai_news" ? " 📰" : task.provider === "github_trending" ? " 🔥" : task.provider === "weather" ? " 🌤️" : "";
      if (task.type === "once") {
        text += `${icon} ${formatTaskTime(task)} ${task.title}\n`;
      } else {
        text += `${icon} ${typeToLabel(task.type)} ${task.time} ${task.title}${providerTag}\n`;
      }
    }
  }

  // 构建按钮
  const replyMarkup: InlineKeyboardRow[] = [];
  const allListed = [...onceTasks, ...recurringTasks, ...pausedAll];

  for (let i = 0; i < allListed.length; i++) {
    const task = allListed[i];
    const icon = numberIcons[i] || `${i + 1}️⃣`;
    const row: InlineKeyboardButton[] = [{ text: icon, callback_data: `info:${task.id}` }];

    if (task.enabled) {
      if (task.type === "once") {
        row.push({ text: "🗑 删除", callback_data: `del:${task.id}` });
      } else {
        row.push({ text: "⏸️ 暂停", callback_data: `pause:${task.id}` });
        row.push({ text: "🗑 删除", callback_data: `del:${task.id}` });
      }
    } else {
      row.push({ text: "▶️ 恢复", callback_data: `resume:${task.id}` });
      row.push({ text: "🗑 删除", callback_data: `del:${task.id}` });
    }

    replyMarkup.push({ buttons: row });
  }

  replyMarkup.push({ buttons: [{ text: "➕ 新增任务", callback_data: "add:new" }] });

  // 统计
  const totalActive = onceTasks.length + recurringTasks.length;
  text += `\n📊 共 ${totalActive} 个生效中`;
  if (pausedAll.length > 0) text += `，${pausedAll.length} 个已暂停`;

  return { text, replyMarkup };
}

// ==================== Inline Keyboard 按钮回调处理 ====================

export type CallbackActionResult = {
  replyText: string;
};

export async function handleCallbackQuery(callbackData: string): Promise<CallbackActionResult> {
  console.log("[TaskManager] 按钮回调:", callbackData);

  const parts = callbackData.split(":");
  const action = parts[0];
  const taskId = parts.slice(1).join(":");

  if (action === "add") {
    return {
      replyText: "老板，告诉我你想记什么：\n\u2022 一次性：\u201C待办：明天下午三点交报告\u201D\n\u2022 每天：\u201C提醒我 每天 12:00 按时吃饭\u201D\n\u2022 工作日：\u201C提醒我 工作日 15:00 起身活动\u201D\n\u2022 推送：\u201C推送 每天 09:00 财经消息\u201D",
    };
  }

  if (action === "info") {
    return { replyText: "" };
  }

  const tasks = await loadTasks();
  const taskIndex = tasks.findIndex((t) => t.id === taskId);
  if (taskIndex === -1) {
    return { replyText: "这个任务已经不存在了哦~" };
  }

  const task = tasks[taskIndex];

  switch (action) {
    case "del":
      console.log(`[TaskManager] 用户点击删除，ID：${taskId}，标题：${task.title}`);
      tasks.splice(taskIndex, 1);
      await saveTasksRaw(tasks);
      return { replyText: `已删除【${task.title}】` };

    case "pause":
      console.log(`[TaskManager] 用户点击暂停，ID：${taskId}，标题：${task.title}`);
      task.enabled = false;
      await saveTasksRaw(tasks);
      return { replyText: `已暂停【${task.title}】，点\u201C恢复\u201D可重新开启` };

    case "resume":
      console.log(`[TaskManager] 用户点击恢复，ID：${taskId}，标题：${task.title}`);
      task.enabled = true;
      await saveTasksRaw(tasks);
      return { replyText: `已恢复【${task.title}】，到点会提醒你哦~` };

    default:
      return { replyText: "未知操作" };
  }
}

// ==================== 文本指令处理 ====================

export async function directCommandAction(action: string, taskId: string): Promise<string> {
  const tasks = await loadTasks();
  const idx = tasks.findIndex((t) => t.id === taskId);

  if (idx === -1) return `没找到任务 ID \u201C${taskId}\u201D，发 /list 看一下？`;

  const task = tasks[idx];

  switch (action) {
    case "del":
      console.log(`[TaskManager] 文本指令删除，ID：${taskId}，标题：${task.title}`);
      tasks.splice(idx, 1);
      await saveTasksRaw(tasks);
      return `已删除【${task.title}】`;

    case "pause":
      console.log(`[TaskManager] 文本指令暂停，ID：${taskId}，标题：${task.title}`);
      task.enabled = false;
      await saveTasksRaw(tasks);
      return `已暂停【${task.title}】，用 /resume ${taskId} 可恢复`;

    case "resume":
      console.log(`[TaskManager] 文本指令恢复，ID：${taskId}，标题：${task.title}`);
      task.enabled = true;
      await saveTasksRaw(tasks);
      return `已恢复【${task.title}】，到点会提醒你~`;

    default:
      return "未知指令";
  }
}

// ==================== 自然语言删除 ====================

let pendingDeleteChoices: TaskItem[] | null = null;

export function getPendingDeleteChoices(): TaskItem[] | null {
  return pendingDeleteChoices;
}

export function clearPendingDeleteChoices(): void {
  pendingDeleteChoices = null;
}

export async function fuzzyDeleteTask(keyword: string): Promise<string> {
  console.log(`[TaskManager] 自然语言删除：${keyword}`);

  const tasks = await loadTasks();
  const activeTasks = tasks.filter((t) => !t.done);

  if (activeTasks.length === 0) return "你还没有任务，没什么可删的~";

  const keywordChars = keyword.replace(/\s+/g, "").split("");
  const scored = activeTasks.map((task) => {
    const titleChars = task.title.replace(/\s+/g, "").split("");
    let matchCount = 0;
    for (const ch of keywordChars) {
      if (titleChars.includes(ch)) matchCount++;
    }
    const score = keywordChars.length > 0 ? matchCount / keywordChars.length : 0;
    const bonus = task.title.includes(keyword) ? 0.3 : 0;
    return { task, score: score + bonus };
  });

  const matched = scored.filter((s) => s.score >= 0.4).sort((a, b) => b.score - a.score);

  if (matched.length === 0) {
    return `没找到跟\u201C${keyword}\u201D相关的任务，说具体一点？或发 /list 看看`;
  }

  if (matched.length === 1) {
    const target = matched[0].task;
    const tasks = await loadTasks();
    const idx = tasks.findIndex((t) => t.id === target.id);
    if (idx !== -1) {
      tasks.splice(idx, 1);
      await saveTasksRaw(tasks);
      return `已删除【${target.title}】`;
    }
    return "删除出错，发 /list 看看？";
  }

  const icons = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"];
  let reply = `找到 ${matched.length} 个相关任务，发序号给我：\n\n`;
  for (let i = 0; i < Math.min(matched.length, 5); i++) {
    const t = matched[i].task;
    reply += `${icons[i]} ${t.title}\n`;
  }
  pendingDeleteChoices = matched.slice(0, 5).map((m) => m.task);
  return reply;
}

export async function deleteTaskByIndex(index: number): Promise<string> {
  if (!pendingDeleteChoices || index < 0 || index >= pendingDeleteChoices.length) {
    pendingDeleteChoices = null;
    return "序号不对，重新发 /list 看看~";
  }
  const target = pendingDeleteChoices[index];
  pendingDeleteChoices = null;

  const tasks = await loadTasks();
  const idx = tasks.findIndex((t) => t.id === target.id);
  if (idx !== -1) {
    console.log(`[TaskManager] 序号删除: id="${target.id}", title="${target.title}"`);
    tasks.splice(idx, 1);
    await saveTasksRaw(tasks);
    return `已删除【${target.title}】`;
  }
  return "这个任务已经不存在了哦~";
}

// ==================== 定时提醒 ====================

let taskTimerInterval: number | null = null;

export async function startTaskTimer(
  sendReminder?: (chatId: string, token: string, text: string) => Promise<void>
): Promise<void> {
  if (taskTimerInterval) return;

  console.log("[TaskManager] 启动定时器（每 60 秒）");
  taskTimerInterval = window.setInterval(async () => {
    await checkDueTasks(sendReminder);
  }, 60000);
  await checkDueTasks(sendReminder);
}

export function stopTaskTimer(): void {
  if (taskTimerInterval) {
    window.clearInterval(taskTimerInterval);
    taskTimerInterval = null;
    console.log("[TaskManager] 已停止定时器");
  }
}

async function sendInAppReminder(title: string, content: string): Promise<void> {
  try {
    const { useChatStore } = await import("@/stores/chatStore");
    const { ensureConversation, appendMessageToConversation } = useChatStore.getState();
    const conversationId = ensureConversation("定时任务", false);
    appendMessageToConversation(conversationId, {
      id: `task_reminder_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      role: "assistant",
      content: `⏰ **${title}**\n\n${content}`,
      timestamp: Date.now(),
    });
    console.log(`[TaskManager] 程序内提醒已发送: "${title}"`);
  } catch (e) {
    console.error("[TaskManager] 发送程序内提醒失败:", e);
  }
}

async function notifyPetTaskStarted(task: TaskItem): Promise<void> {
  await emitPetEvent({ type: "task:started", title: task.title }).catch(console.error);
}

async function notifyPetTaskDone(task: TaskItem): Promise<void> {
  await emitPetEvent({ type: "task:done", title: task.title }).catch(console.error);
}

async function checkDueTasks(
  sendReminder?: (chatId: string, token: string, text: string) => Promise<void>
): Promise<void> {
  const settings = useSettingsStore.getState();
  const telegramConfigured = settings.telegramBotEnabled && settings.telegramBotToken && settings.telegramChatId;

  const tasks = await loadTasks();
  if (tasks.length === 0) return;

  const now = new Date();
  const nowHHMM = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const nowDate = todayStr();
  const nowWeekday = now.getDay(); // 0=周日, 1=周一, ..., 6=周六
  const nowFull = `${nowDate} ${nowHHMM}`;

  let hasChanges = false;
  const inAppReminders: { title: string; content: string }[] = [];

  for (const task of tasks) {
    if (!task.enabled) continue;

    if (task.type === "once") {
      // 一次性：比较完整日期时间（任务时间只精确到分钟）
      if (task.done) continue;
      if (task.time > nowFull) continue;

      await notifyPetTaskStarted(task);

      console.log(`[TaskManager] 触发一次性提醒: "${task.title}"`);

      // 根据 provider 获取动态内容
      let text: string;
      if (task.provider) {
        console.log(`[TaskManager] 获取动态内容: provider=${task.provider}, task="${task.title}"`);
        text = await fetchDynamicContent(task.provider, task.format);
      } else {
        text = task.content;
      }

      // Telegram 推送
      if (sendReminder && telegramConfigured) {
        await sendReminder(settings.telegramChatId, settings.telegramBotToken, text);
      }

      // 程序内推送
      inAppReminders.push({ title: task.title, content: text });

      task.done = true;
      hasChanges = true;
      await notifyPetTaskDone(task);
    } else {
      // 循环任务：比较 HH:MM
      if (nowHHMM !== task.time) continue;

      // 工作日/周末判断
      if (task.type === "workday" && (nowWeekday === 0 || nowWeekday === 6)) continue;
      if (task.type === "holiday" && !(nowWeekday === 0 || nowWeekday === 6)) continue;

      // 防止同一天重复触发
      if (task.last_triggered === nowDate) continue;

      await notifyPetTaskStarted(task);

      // 根据 provider 获取动态内容
      let text: string;
      if (task.provider) {
        console.log(`[TaskManager] 获取动态内容: provider=${task.provider}, task="${task.title}"`);
        text = await fetchDynamicContent(task.provider, task.format);
      } else {
        text = task.content;
      }

      console.log(`[TaskManager] 触发循环提醒: "${task.title}" (${task.type} ${task.time})`);

      // Telegram 推送
      if (sendReminder && telegramConfigured) {
        await sendReminder(settings.telegramChatId, settings.telegramBotToken, text);
      }

      // 程序内推送
      inAppReminders.push({ title: task.title, content: text });

      task.last_triggered = nowDate;
      hasChanges = true;
      await notifyPetTaskDone(task);
    }
  }

  if (hasChanges) {
    await saveTasksRaw(tasks);
    console.log("[TaskManager] 已更新触发状态");

    // 发送程序内提醒
    for (const reminder of inAppReminders) {
      await sendInAppReminder(reminder.title, reminder.content);
    }
  }
}
