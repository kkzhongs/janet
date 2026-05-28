import { useDayScriptStore, DayScriptEvent } from "@/stores/dayScriptStore";
import { usePersonaStore } from "@/stores/personaStore";
import { useChatStore } from "@/stores/chatStore";
import { useSocialStore } from "@/stores/socialStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { AIAPIClient } from "@/services/api/client";
import { addChatMessage, addEvent } from "@/services/db";
import { Message } from "@/services/api/types";

/**
 * 格式化当前日期
 */
function getTodayDateStr(): string {
  return formatDate(new Date());
}

function formatDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function parseDate(date: string): Date {
  return new Date(`${date}T00:00:00`);
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function listDatesBetween(startDateExclusive: string, endDateInclusive: string): string[] {
  const dates: string[] = [];
  let cursor = addDays(parseDate(startDateExclusive), 1);
  const end = parseDate(endDateInclusive);

  while (cursor <= end) {
    dates.push(formatDate(cursor));
    cursor = addDays(cursor, 1);
  }

  return dates;
}

function getTimestampForDateTime(date: string, time: string): number {
  return new Date(`${date}T${time}:00`).getTime();
}

const generatingDates = new Set<string>();

interface ParsedDayScriptEvent {
  time: string;
  type: "activity" | "message";
  content: string;
}

function buildDayScriptPrompt(date: string, personaName: string, retry = false): string {
  return `你是${personaName}的大脑。
请为你在 ${date} 这一天生成一份日程剧本。
要求：
1. 严格输出 3-5 个事件，绝对不能超过 5 个。
2. 事件时间必须从早到晚，格式必须是 HH:mm。
3. 必须输出合法 JSON 数组，每个元素都包含 time、type、content。
4. type 只能是 "activity" 或 "message"。
5. content 必须自然、简洁、符合 Janet 的日常，不要出现“徐总”“总裁”等第三人称称呼，统一直接称呼“老板”。
6. 不要输出 <think>、解释、分析、Markdown 代码块、项目符号、反引号。
7. 只输出最终 JSON 数组本身。
${retry ? "8. 这是一次重试，你上次没有严格遵守 JSON 输出要求，这次如果输出任何 JSON 以外内容都算失败。" : ""}

正确格式如下：
[
  { "time": "09:30", "type": "activity", "content": "在公司看上个月的报表" },
  { "time": "12:15", "type": "message", "content": "老板，我刚点了一份轻食，你记得按时吃午饭呀！" },
  { "time": "18:00", "type": "activity", "content": "下班去花店买了一束洋桔梗" }
]`;
}

function extractValidDayScriptEvents(rawText: string): ParsedDayScriptEvent[] | null {
  if (!rawText.trim()) return null;

  let cleaned = rawText.trim();
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();

  if (cleaned.startsWith("<think>")) {
    const firstArrayIndex = cleaned.indexOf("[");
    cleaned = firstArrayIndex >= 0 ? cleaned.slice(firstArrayIndex) : "";
  }

  cleaned = cleaned.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();

  const candidates: string[] = [];
  if (cleaned.startsWith("[")) {
    candidates.push(cleaned);
  }

  const matches = cleaned.match(/\[[\s\S]*?\]/g);
  if (matches) {
    candidates.push(...matches.reverse());
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (!Array.isArray(parsed)) continue;

      const normalized: ParsedDayScriptEvent[] = parsed
        .map((item): ParsedDayScriptEvent => ({
          time: typeof item?.time === "string" ? item.time.trim() : "",
          type: item?.type === "message" ? "message" : "activity",
          content: typeof item?.content === "string" ? item.content.trim() : "",
        }))
        .filter(
          (item) =>
            /^\d{2}:\d{2}$/.test(item.time) &&
            item.content.length > 0
        )
        .sort((a, b) => a.time.localeCompare(b.time))
        .slice(0, 5);

      if (normalized.length >= 3) {
        return normalized;
      }
    } catch {
      continue;
    }
  }

  return null;
}

async function generateDayScriptForDate(date: string): Promise<DayScriptEvent[]> {
  const store = useDayScriptStore.getState();
  const existingEvents = store.getEventsForDate(date);
  if (existingEvents.length > 0) {
    return existingEvents;
  }

  if (generatingDates.has(date)) {
    return existingEvents;
  }

  generatingDates.add(date);
  const settings = useSettingsStore.getState();
  const config = settings.getActiveConfig();
  if (!config) {
    generatingDates.delete(date);
    return [];
  }

  const persona = usePersonaStore.getState();

  try {
    console.log(`开始请求大模型生成 DayScript: ${date}`);
    const client = new AIAPIClient(config);

    let parsedEvents: ParsedDayScriptEvent[] | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await client.chatComplete({
        model: settings.activeModel,
        messages: [{ role: "user", content: buildDayScriptPrompt(date, persona.profile.name, attempt > 0) }],
        temperature: attempt === 0 ? 0.5 : 0.2,
        stream: false,
      });
      console.log(`DayScript API返回(${date}, 第${attempt + 1}次):`, result);

      parsedEvents = extractValidDayScriptEvents(result);
      if (parsedEvents) {
        break;
      }
    }

    if (parsedEvents) {
      const events: DayScriptEvent[] = parsedEvents.map((item, index) => ({
        id: `ds_${date}_${index}`,
        time: item.time,
        type: item.type,
        content: item.content,
        executed: false,
      }));

      useDayScriptStore.getState().setScript(date, events);
      console.log(`DayScript 生成成功 (${date}):`, events);
      return events;
    } else {
      console.log(`未匹配到合法的 DayScript JSON 结构，已放弃本轮生成 (${date})`);
    }
  } catch (error) {
    console.error("生成 DayScript 失败:", error);
  } finally {
    generatingDates.delete(date);
  }

  return [];
}

function pickMomentEvent(events: DayScriptEvent[]): DayScriptEvent | null {
  return (
    [...events]
      .reverse()
      .find((event) => event.type === "activity" && event.content.length > 0) ||
    events.find((event) => event.content.length > 0) ||
    null
  );
}

async function replayDayScriptForDate(date: string, replayAll = false) {
  const store = useDayScriptStore.getState();
  const record = store.scriptsByDate[date];
  if (!record || record.events.length === 0) return;

  const today = getTodayDateStr();
  if (date < today && record.replayedAt) {
    return;
  }

  const now = Date.now();
  let hasChanges = false;

  for (const event of record.events) {
    if (event.executed) continue;

    const eventTimestamp = getTimestampForDateTime(date, event.time);
    const shouldReplay = replayAll || eventTimestamp <= now;
    if (!shouldReplay) continue;

    console.log(`执行日程事件: [${date} ${event.time}] ${event.content}`);

    await addEvent({
      id: `catchup_${event.id}`,
      timestamp: eventTimestamp,
      type: "daily",
      content: `执行日程: ${event.content}`,
      location: usePersonaStore.getState().lifeState.currentLocation || "未知",
      mood_impact: 0,
    }).catch(console.error);

    if (event.type === "message") {
      const chatStore = useChatStore.getState();
      const conversationId = chatStore.ensureConversation("Janet 的离线生活", false);
      const assistantMsg: Message = {
        id: `offline_msg_${event.id}_${eventTimestamp}_${Math.random().toString(36).slice(2, 8)}`,
        role: "assistant",
        content: event.content,
        timestamp: eventTimestamp,
      };

      chatStore.appendMessageToConversation(conversationId, assistantMsg);
      addChatMessage({
        id: assistantMsg.id,
        conversation_id: conversationId,
        role: "assistant",
        content: assistantMsg.content,
        timestamp: assistantMsg.timestamp,
      }).catch(console.error);
    }

    if (event.type === "activity" && date === today) {
      usePersonaStore.getState().updateLifeState({
        currentActivity: event.content,
      });
    }

    useDayScriptStore.getState().markExecuted(date, event.id);
    hasChanges = true;
  }

  const updatedRecord = useDayScriptStore.getState().scriptsByDate[date];
  const allExecuted = updatedRecord?.events.every((event) => event.executed) ?? false;

  if (allExecuted && !updatedRecord?.replayedAt) {
    const momentSource = pickMomentEvent(updatedRecord?.events || []);
    if (momentSource) {
      useSocialStore.getState().generateMomentFromEvent(momentSource.content, usePersonaStore.getState().lifeState.mood.value, {
        createdAt: getTimestampForDateTime(date, momentSource.time),
      });
    }

    useDayScriptStore.getState().markDateReplayed(date, Date.now());
    hasChanges = true;
  }

  if (hasChanges) {
    useDayScriptStore.getState().updateLastCatchUpTime(Date.now());
  }
}

/**
 * 生成当天的剧本 (DayScript)
 */
export async function generateDayScript() {
  const today = getTodayDateStr();
  const events = await generateDayScriptForDate(today);
  if (events.length > 0) {
    await replayDayScriptForDate(today, false);
  }
}

/**
 * 追溯引擎 (Catch-up) - 检查并执行过去的事件
 * @param skipGenerate 如果为 true，则不尝试生成新剧本（防止死循环）
 */
export async function executeCatchUp(skipGenerate = false) {
  const store = useDayScriptStore.getState();
  const today = getTodayDateStr();
  const datesToProcess =
    store.lastOpenedDate && store.lastOpenedDate < today
      ? listDatesBetween(store.lastOpenedDate, today)
      : [today];

  for (const date of datesToProcess) {
    if (!skipGenerate) {
      await generateDayScriptForDate(date);
    }
    await replayDayScriptForDate(date, date < today);
  }

  useDayScriptStore.getState().setLastOpenedDate(today);
}
