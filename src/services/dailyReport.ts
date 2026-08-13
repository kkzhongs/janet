import { agentBridge } from "@/agent/agentBridge";
import { getChatMessagesByDate, getEventsByDate, type ChatHistoryRecord, type EventStreamRecord } from "@/services/db";

export interface DailyReportIntent {
  date: string;
}

const DATE_PATTERN = /\b(20\d{2}-\d{2}-\d{2})\b/;
const DAILY_REPORT_PATTERN = /(?:生成|创建|写(?:一份)?|导出|整理).{0,18}(?:日报|每日(?:工作)?总结)|(?:今(?:日|天)|昨天|昨日).{0,8}(?:日报|总结)/i;

function formatDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Recognizes a bounded, local daily-report request without asking a model to infer a file path. */
export function detectDailyReportIntent(content: string, now = new Date()): DailyReportIntent | null {
  const normalized = content.trim();
  if (!DAILY_REPORT_PATTERN.test(normalized)) return null;

  const explicitDate = normalized.match(DATE_PATTERN)?.[1];
  if (explicitDate) return { date: explicitDate };

  const date = new Date(now);
  if (/昨天|昨日/.test(normalized)) date.setDate(date.getDate() - 1);
  return { date: formatDate(date) };
}

export function defaultDailyReportPath(workspacePath: string, date: string): string {
  // Tauri canonicalization on Windows can return `\\?\G:\...`; report paths
  // must use the normal drive form so they are accepted by the same workspace
  // policy as every other user-visible file tool.
  const normalWorkspacePath = workspacePath.replace(/^\\\\\?\\/, "").replace(/[\\/]+$/, "");
  return `${normalWorkspacePath}\\daily-report-${date}.md`;
}

function oneLine(content: string, limit = 220): string {
  const normalized = content.replace(/\s+/g, " ").trim();
  return normalized.length > limit ? `${normalized.slice(0, limit)}…` : normalized;
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
}

export function buildDailyReport(
  date: string,
  chats: ChatHistoryRecord[],
  events: EventStreamRecord[],
  generatedAt = new Date()
): string {
  const safeChats = chats.slice(0, 80);
  const safeEvents = events.slice(0, 80);
  const userMessages = safeChats.filter((message) => message.role === "user");
  const assistantMessages = safeChats.filter((message) => message.role === "assistant");
  const lines = [
    `# 日报 · ${date}`,
    "",
    `生成时间：${generatedAt.toLocaleString("zh-CN", { hour12: false })}`,
    "",
    "## 数据概览",
    `- 对话记录：${safeChats.length} 条（用户 ${userMessages.length} 条，Janet ${assistantMessages.length} 条）`,
    `- 生活事件：${safeEvents.length} 条`,
    "",
    "## 关键互动",
  ];

  if (!safeChats.length) {
    lines.push("- 当天没有可归档的对话记录。", "");
  } else {
    for (const message of safeChats) {
      const speaker = message.role === "user" ? "用户" : "Janet";
      lines.push(`- ${formatTime(message.timestamp)} · ${speaker}：${oneLine(message.content)}`);
    }
    lines.push("");
  }

  lines.push("## 事件记录");
  if (!safeEvents.length) {
    lines.push("- 当天没有已记录的生活事件。", "");
  } else {
    for (const event of safeEvents) {
      const location = event.location ? ` · ${event.location}` : "";
      lines.push(`- ${formatTime(event.timestamp)} · ${oneLine(event.content)}${location}`);
    }
    lines.push("");
  }

  lines.push("## 备注", "- 本报告由本地已归档聊天与事件自动整理；未调用外部服务，也不会修改原始记录。", "");
  return lines.join("\n");
}

/** Builds content only after the user has approved creating the report draft. */
export async function createDailyReportDraft(input: { date: string; path: string }): Promise<{ path: string; chatCount: number; eventCount: number }> {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(input.date)) throw new Error("Report date must use YYYY-MM-DD");
  const [chats, events] = await Promise.all([getChatMessagesByDate(input.date), getEventsByDate(input.date)]);
  const content = buildDailyReport(input.date, chats, events);
  const writeResult = await agentBridge.writeDraft(input.path, content);
  if (!writeResult.ok) throw new Error(writeResult.error || "Unable to create daily report draft");
  return { path: input.path, chatCount: chats.length, eventCount: events.length };
}
