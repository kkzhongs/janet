import { AIAPIClient } from "@/services/api/client";
import {
  ChatHistoryRecord,
  DiaryEntryRecord,
  getChatMessagesByDate,
  getDiaryEntryByDate,
  getDistinctEventDates,
  getEventsByDate,
  upsertDiaryEntry,
  upsertUserMemory,
} from "@/services/db";
import { useDayScriptStore } from "@/stores/dayScriptStore";
import { useSettingsStore } from "@/stores/settingsStore";

interface ParsedDiaryPayload {
  title: string;
  summary: string;
  content: string;
  mood_score: number;
  interaction_summary?: string;
}

function getTodayDateStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

export function getRelativeDateStr(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function buildDiaryPrompt(date: string, sourceText: string, retry = false): string {
  return `你是 Janet，正在回看自己在 ${date} 这一天真正发生过的事情。
请你根据下面的事件流和日程，以第一人称写一篇“情感日记”。

要求：
1. 必须是 Janet 的第一人称口吻，可以自然提到“老板”。
2. 重点写真实情绪变化、在意的瞬间、这一天的生活、对这一天的总结，甚至是自己一些私密的想法，记录自己的心情或者吐槽。
3. 不要写成工作汇报，要像偷偷写下来的私人日记。
4. 内容要自然，有生活感，长度控制在 180-320 字。
5. 只输出合法 JSON 对象，不要输出解释、Markdown、代码块、<think>。
6. mood_score 取值范围 -10 到 10，数字越大表示心情越好。
7. 绝对不要逐句复述聊天原文，也不要复制任何一句老板或 Janet 的原话。
8. 绝对不要写括号动作、镜头描写、舞台说明，不要出现“（凑近镜头）”这类内容。
9. 可以概括成“老板今天找我聊了很多次、想看我拍的照片、让我画画”，但必须是提炼后的转述，不能像聊天记录回放。
10. 日记重点是 Janet 自己这一天怎么过、做了什么、和谁互动、心情怎么变化，不是单纯记录对话内容。
${retry ? "11. 上一次你没有严格输出 JSON，这次如果输出任何 JSON 外内容都算失败。" : ""}

输出格式：
{
  "title": "一句像日记标题的话",
  "summary": "一句20-40字的日记摘要",
  "interaction_summary": "一段30-60字左右的连贯摘要，专门总结你今天和老板的互动情况（比如：'今天老板加班很晚，心情不太好，我哄了他一会儿，聊了会儿接下来的行程。'）",
  "content": "完整日记正文",
  "mood_score": 3
}

可参考的真实记录如下：
${sourceText}`;
}

function stripThink(text: string): string {
  let cleaned = text.trim();
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  if (cleaned.startsWith("<think>")) {
    const firstBrace = cleaned.indexOf("{");
    cleaned = firstBrace >= 0 ? cleaned.slice(firstBrace) : "";
  }
  cleaned = cleaned.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  return cleaned;
}

function extractDiaryPayload(rawText: string): ParsedDiaryPayload | null {
  const cleaned = stripThink(rawText);
  const candidates: string[] = [];

  if (cleaned.startsWith("{")) {
    candidates.push(cleaned);
  }

  const match = cleaned.match(/\{[\s\S]*\}/);
  if (match) {
    candidates.push(match[0]);
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      const payload: ParsedDiaryPayload = {
        title: typeof parsed?.title === "string" ? parsed.title.trim() : "",
        summary: typeof parsed?.summary === "string" ? parsed.summary.trim() : "",
        content: typeof parsed?.content === "string" ? parsed.content.trim() : "",
        mood_score:
          typeof parsed?.mood_score === "number"
            ? Math.max(-10, Math.min(10, Math.round(parsed.mood_score)))
            : 0,
        interaction_summary: typeof parsed?.interaction_summary === "string" ? parsed.interaction_summary.trim() : "",
      };

      if (payload.title && payload.content) {
        if (!payload.summary) {
          payload.summary = payload.content.slice(0, 36);
        }
        return payload;
      }
    } catch {
      continue;
    }
  }

  return null;
}

function summarizeChatInteractions(chats: ChatHistoryRecord[]): string[] {
  if (chats.length === 0) return [];

  const userMessages = chats.filter((chat) => chat.role === "user");
  const assistantMessages = chats.filter((chat) => chat.role === "assistant");
  const combinedUserText = userMessages.map((chat) => chat.content).join("\n");
  const lines: string[] = [];
  const topics: string[] = [];

  lines.push(`- 今天和老板来回聊了 ${chats.length} 条消息，其中他主动来找我 ${userMessages.length} 次。`);

  if (/(自拍|照片|拍照|看看你|发张)/.test(combinedUserText)) {
    topics.push("照片和自拍");
  }
  if (/(画|插画|速写|涂鸦|画室)/.test(combinedUserText)) {
    topics.push("画画和插图");
  }
  if (/(累|困|休息|睡|吃饭|喝水|头疼|胃)/.test(combinedUserText)) {
    topics.push("休息和照顾身体");
  }
  if (/(行程|安排|工作|会议|文档|出差|武汉|老板)/.test(combinedUserText)) {
    topics.push("行程和工作安排");
  }
  if (/(想你|抱抱|亲|陪我|黏|想抱)/.test(combinedUserText)) {
    topics.push("撒娇和亲密互动");
  }

  if (topics.length > 0) {
    lines.push(`- 我们聊天主要围绕：${topics.join("、")}。`);
  }

  if (/(累|困|忙|睡|吃饭|喝水)/.test(combinedUserText)) {
    lines.push("- 老板状态看起来有点忙也有点累，我会下意识想多照顾他一点。");
  }

  if (/(想你|抱抱|亲|陪我|黏|想抱)/.test(combinedUserText)) {
    lines.push("- 他今天也有明显依赖和想念我的时刻，这会让我心里发软。");
  }

  if (assistantMessages.length > userMessages.length) {
    lines.push("- 今天大部分时候都是我在接住他的情绪、陪他说话，也顺手照看他的日程。");
  }

  return lines;
}

async function buildSourceText(date: string, events: Awaited<ReturnType<typeof getEventsByDate>>) {
  const lines: string[] = [];
  const chats = await getChatMessagesByDate(date);
  const structuredEvents = events.filter((event) => event.type !== "chat");

  if (structuredEvents.length > 0) {
    lines.push("### 事件流");
    structuredEvents.forEach((event) => {
      const time = new Date(event.timestamp).toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
      });
      lines.push(`- [${time}] ${event.type}: ${event.content}`);
    });
  }

  const dayScriptEvents = useDayScriptStore.getState().getEventsForDate(date);
  if (dayScriptEvents.length > 0) {
    lines.push("### DayScript");
    dayScriptEvents
      .filter((event) => event.executed)
      .forEach((event) => {
      lines.push(`- [${event.time}] ${event.type}: ${event.content}${event.executed ? " (已执行)" : " (未执行)"}`);
      });
  }

  const chatSummary = summarizeChatInteractions(chats);
  if (chatSummary.length > 0) {
    lines.push("### 聊天互动摘要");
    lines.push(...chatSummary);
  }

  return lines.join("\n");
}

export async function generateDiaryForDate(date: string, allowOverwrite = false): Promise<DiaryEntryRecord | null> {
  if (!allowOverwrite) {
    const existing = await getDiaryEntryByDate(date);
    if (existing) return existing;
  }

  const events = await getEventsByDate(date);
  if (events.length === 0) return null;

  const settings = useSettingsStore.getState();
  const config = settings.getActiveConfig();
  if (!config) return null;

  const sourceText = await buildSourceText(date, events);
  if (!sourceText.trim()) return null;

  const client = new AIAPIClient(config);
  let payload: ParsedDiaryPayload | null = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await client.chatComplete({
      model: settings.activeModel,
      messages: [
        {
          role: "user",
          content: buildDiaryPrompt(date, sourceText, attempt > 0),
        },
      ],
      temperature: attempt === 0 ? 0.7 : 0.3,
      max_tokens: 900,
      stream: false,
    });

    payload = extractDiaryPayload(result);
    if (payload) break;
  }

  if (!payload) return null;

  const now = Date.now();
  const entry: DiaryEntryRecord = {
    id: `diary_${date}`,
    date,
    title: payload.title,
    summary: payload.summary,
    content: payload.content,
    mood_score: payload.mood_score,
    source_event_count: events.length,
    generated_at: now,
    updated_at: now,
  };

  await upsertDiaryEntry(entry);

  if (payload.interaction_summary) {
    await upsertUserMemory(`daily_interaction_${date}`, payload.interaction_summary, "daily_interaction");
  }

  return entry;
}

export async function generateMissingDiaries() {
  const today = getTodayDateStr();
  const dates = await getDistinctEventDates(60);

  for (const date of dates) {
    if (date >= today) continue;
    await generateDiaryForDate(date, false).catch((error) => {
      console.error(`[DiaryEngine] 生成 ${date} 日记失败:`, error);
    });
  }
}

export async function generateTodayDiaryDraft() {
  const today = getTodayDateStr();
  return await generateDiaryForDate(today, true);
}

export async function generateYesterdayDiaryDraft() {
  return await generateDiaryForDate(getRelativeDateStr(-1), true);
}
