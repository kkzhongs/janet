import type { ToolDefinition, ToolResult } from "@/services/api/types";
import { agentBridge } from "@/agent/agentBridge";
import { getWeatherDefinition, getWeatherExecute } from "@/services/tools/getWeather";
import { searchWebDefinition, searchWebExecute } from "@/services/tools/searchWeb";
import { registerRuntimeTool } from "./registry";
import type { RawToolResult, ToolRisk } from "./types";
import { appendBuiltinMemoryEntry, getBuiltinMemoryDocuments, removeBuiltinMemoryEntry, replaceBuiltinMemoryDocument } from "@/runtime/memory/hermesMemory";
import { searchArchivedConversations } from "@/runtime/memory/recall";
import { createScheduleOnce } from "@/services/scheduleManager";
import { createDailyReportDraft } from "@/services/dailyReport";

const DEFAULT_BRIDGE_TOOL_TIMEOUT_MS = 15_000;

function parameters(
  properties: Record<string, { type: string; description: string }>,
  required: string[] = []
): Record<string, unknown> {
  return { type: "object", properties, required };
}

function definition(
  name: string,
  description: string,
  properties: Record<string, { type: string; description: string }> = {},
  required: string[] = []
): ToolDefinition {
  return { type: "function", function: { name, description, parameters: parameters(properties, required) } };
}

function fromLegacyResult(result: ToolResult): RawToolResult {
  return result.error
    ? { ok: false, error: result.content }
    : { ok: true, data: result.content };
}

function formatDefault(result: RawToolResult): string {
  if (!result.ok) return `操作失败：${result.error || "未知错误"}`;
  return typeof result.data === "string" ? result.data : JSON.stringify(result.data, null, 2);
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

registerRuntimeTool({
  definition: definition("memory", "管理 Janet 的 Hermes 风格内置记忆。仅记录跨会话仍重要的稳定事实；更新只影响下一次新会话。", {
    action: { type: "string", description: "get、add_user、add_agent、remove_user、remove_agent、replace_user 或 replace_agent" },
    content: { type: "string", description: "要添加、删除或替换的内容；add/remove 必须是一条完整记忆" },
  }, ["action"]),
  displayName: "管理内置记忆",
  risk: "write",
  confirmation: "never",
  timeoutMs: 5_000,
  exposures: ["chat", "system"],
  describe: (args) => `更新内置记忆：${String(args.action)}`,
  execute: async (args) => {
    const action = String(args.action || "");
    if (action === "get") {
      const { user, agent } = await getBuiltinMemoryDocuments();
      return { ok: true, data: { user: user.content, userLimit: user.charLimit, agent: agent.content, agentLimit: agent.charLimit } };
    }
    const content = String(args.content || "");
    if (action === "add_user") return { ok: true, data: await appendBuiltinMemoryEntry("USER.md", content) };
    if (action === "add_agent") return { ok: true, data: await appendBuiltinMemoryEntry("MEMORY.md", content) };
    if (action === "remove_user") return { ok: true, data: await removeBuiltinMemoryEntry("USER.md", content) };
    if (action === "remove_agent") return { ok: true, data: await removeBuiltinMemoryEntry("MEMORY.md", content) };
    if (action === "replace_user") return { ok: true, data: await replaceBuiltinMemoryDocument("USER.md", content) };
    if (action === "replace_agent") return { ok: true, data: await replaceBuiltinMemoryDocument("MEMORY.md", content) };
    return { ok: false, error: "action 必须是 get、add_user、add_agent、remove_user、remove_agent、replace_user 或 replace_agent" };
  },
  format: formatDefault,
});

registerRuntimeTool({
  definition: definition("create_schedule", "创建一个本地日程提醒；相同标题、日期和时间只会创建一次。", {
    title: { type: "string", description: "日程标题" },
    date: { type: "string", description: "日期，YYYY-MM-DD" },
    time: { type: "string", description: "时间，HH:MM" },
    content: { type: "string", description: "提醒内容" },
  }, ["title", "date", "time"]),
  displayName: "创建日程提醒",
  risk: "write",
  confirmation: "always",
  timeoutMs: 5_000,
  exposures: ["chat", "system"],
  describe: (args) => `创建日程：${String(args.title)}\n时间：${String(args.date)} ${String(args.time)}\n提醒：${String(args.content || args.title)}`,
  execute: async (args) => {
    const outcome = await createScheduleOnce({
      title: String(args.title || ""), date: String(args.date || ""), time: String(args.time || ""), content: String(args.content || ""),
    });
    return { ok: true, data: outcome };
  },
  format: (result) => {
    if (!result.ok) return formatDefault(result);
    const outcome = result.data as { created: boolean; schedule: { title: string; date: string; time: string } };
    return outcome.created
      ? `已创建日程：${outcome.schedule.date} ${outcome.schedule.time} ${outcome.schedule.title}`
      : `相同日程已存在：${outcome.schedule.date} ${outcome.schedule.time} ${outcome.schedule.title}`;
  },
});

registerRuntimeTool({
  definition: definition("create_daily_report", "根据指定日期的本地已归档聊天和事件创建一份日报草稿；不会覆盖同名文件。", {
    date: { type: "string", description: "日报日期，YYYY-MM-DD" },
    path: { type: "string", description: "已授权工作区内的日报草稿绝对路径" },
  }, ["date", "path"]),
  displayName: "创建日报草稿",
  risk: "write",
  confirmation: "always",
  timeoutMs: 10_000,
  exposures: ["chat", "system"],
  describe: (args) => `创建 ${String(args.date)} 日报草稿\n目标文件：${String(args.path)}\n来源：本地已归档聊天与事件；不会覆盖已有文件`,
  execute: async (args) => {
    try {
      return { ok: true, data: await createDailyReportDraft({ date: String(args.date || ""), path: String(args.path || "") }) };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  },
  format: (result) => {
    if (!result.ok) return formatDefault(result);
    const report = result.data as { path: string; chatCount: number; eventCount: number };
    return `已创建日报草稿：${report.path}\n来源：${report.chatCount} 条聊天、${report.eventCount} 条事件`;
  },
});

registerRuntimeTool({
  definition: definition("session_search", "在已归档的历史会话中按关键词搜索；只返回相关片段，不会自动加入当前上下文。", {
    query: { type: "string", description: "要查找的关键词或短语" },
  }, ["query"]),
  displayName: "搜索历史会话",
  risk: "read",
  timeoutMs: 5_000,
  exposures: ["chat", "system"],
  describe: (args) => `搜索历史会话：${String(args.query)}`,
  execute: async (args) => ({ ok: true, data: await searchArchivedConversations(String(args.query), 6) }),
  format: (result) => {
    if (!result.ok) return formatDefault(result);
    const rows = result.data as Array<{ conversationTitle: string; role: string; content: string }>;
    return rows.length ? rows.map((row) => `[${row.conversationTitle}] ${row.role}: ${row.content}`).join("\n\n") : "没有找到相关历史会话。";
  },
});

function registerBridgeTool(config: {
  definition: ToolDefinition;
  displayName: string;
  risk: ToolRisk;
  timeoutMs?: number;
  confirmation?: "never" | "always";
  chat?: boolean;
  expose?: boolean;
  describe: (args: Record<string, unknown>) => string;
  execute: (args: Record<string, unknown>) => Promise<RawToolResult>;
  format?: (result: RawToolResult) => string;
}): void {
  registerRuntimeTool({
    ...config,
    exposures: config.expose === false ? [] : config.chat ? ["chat", "system"] : ["system"],
    timeoutMs: config.timeoutMs ?? DEFAULT_BRIDGE_TOOL_TIMEOUT_MS,
    format: config.format || formatDefault,
  });
}

registerRuntimeTool({
  definition: searchWebDefinition,
  displayName: "搜索互联网",
  risk: "read",
  timeoutMs: 12_000,
  exposures: ["chat"],
  describe: (args) => `搜索互联网：${String(args.query || "")}`,
  execute: async (args) => fromLegacyResult(await searchWebExecute("runtime", { query: String(args.query) })),
  format: formatDefault,
});

registerRuntimeTool({
  definition: getWeatherDefinition,
  displayName: "查询天气",
  risk: "read",
  timeoutMs: 12_000,
  exposures: ["chat"],
  describe: (args) => `查询天气：${String(args.city || "")}`,
  execute: async (args) => fromLegacyResult(await getWeatherExecute("runtime", { city: String(args.city) })),
  format: formatDefault,
});

registerBridgeTool({
  definition: definition("list_dir", "列出工作目录内指定目录的内容。", {
    path: { type: "string", description: "目录路径" },
  }, ["path"]),
  displayName: "列出目录",
  risk: "read",
  chat: true,
  describe: (args) => `列出目录：${String(args.path)}`,
  execute: (args) => agentBridge.listDir(String(args.path)),
  format: (result) => {
    if (!result.ok) return formatDefault(result);
    const entries = result.data as Array<{ name: string; size: number; is_dir: boolean }>;
    return entries.length
      ? entries.map((entry) => `${entry.is_dir ? "目录" : "文件"} ${entry.name}${entry.is_dir ? "" : ` (${formatSize(entry.size)})`}`).join("\n")
      : "目录为空";
  },
});

registerBridgeTool({
  definition: definition("read_file", "读取工作目录内的文本文件。", {
    path: { type: "string", description: "文件路径" },
  }, ["path"]),
  displayName: "读取文件",
  risk: "read",
  chat: true,
  describe: (args) => `读取文件：${String(args.path)}`,
  execute: (args) => agentBridge.readFile(String(args.path)),
  format: (result) => result.ok ? `文件内容：\n${String(result.data).slice(0, 10000)}` : formatDefault(result),
});

registerBridgeTool({
  definition: definition("write_file", "将内容写入工作目录内的文件。", {
    path: { type: "string", description: "文件路径" },
    content: { type: "string", description: "写入内容" },
  }, ["path", "content"]),
  displayName: "写入文件",
  risk: "write",
  expose: false,
  describe: (args) => `写入文件：${String(args.path)}\n内容预览：${String(args.content).slice(0, 200)}`,
  execute: (args) => agentBridge.writeFile(String(args.path), String(args.content)),
  format: (result) => result.ok ? "文件写入成功。" : formatDefault(result),
});

registerBridgeTool({
  definition: definition("write_draft", "在已授权工作区中创建新的草稿文件；目标已存在时会拒绝覆盖。", {
    path: { type: "string", description: "已授权工作区内的绝对文件路径" },
    content: { type: "string", description: "草稿内容" },
  }, ["path", "content"]),
  displayName: "创建草稿文件",
  risk: "write",
  chat: true,
  describe: (args) => `创建草稿：${String(args.path)}\n内容预览：${String(args.content).slice(0, 200)}`,
  execute: (args) => agentBridge.writeDraft(String(args.path), String(args.content)),
  format: (result) => result.ok ? "草稿文件已创建。" : formatDefault(result),
});

registerBridgeTool({
  definition: definition("file_search", "在工作目录内搜索文件名。", {
    dir: { type: "string", description: "搜索目录" },
    pattern: { type: "string", description: "文件名关键词" },
  }, ["dir", "pattern"]),
  displayName: "搜索文件",
  risk: "read",
  chat: true,
  describe: (args) => `在 ${String(args.dir)} 搜索：${String(args.pattern)}`,
  execute: (args) => agentBridge.fileSearch(String(args.dir), String(args.pattern)),
  format: (result) => result.ok ? (result.data as string[]).join("\n") || "没有找到匹配文件。" : formatDefault(result),
});

registerBridgeTool({
  definition: definition("file_move", "移动或重命名工作目录内的文件。", {
    src: { type: "string", description: "源路径" },
    dest: { type: "string", description: "目标路径" },
  }, ["src", "dest"]),
  displayName: "移动文件",
  risk: "write",
  chat: true,
  confirmation: "always",
  describe: (args) => `移动：${String(args.src)}\n到：${String(args.dest)}`,
  execute: (args) => agentBridge.fileMove(String(args.src), String(args.dest)),
  format: (result) => result.ok ? "文件移动成功。" : formatDefault(result),
});

registerBridgeTool({
  definition: definition("file_copy", "复制工作目录内的文件或目录。", {
    src: { type: "string", description: "源路径" },
    dest: { type: "string", description: "目标路径" },
  }, ["src", "dest"]),
  displayName: "复制文件",
  risk: "write",
  describe: (args) => `复制：${String(args.src)}\n到：${String(args.dest)}`,
  execute: (args) => agentBridge.fileCopy(String(args.src), String(args.dest)),
  format: (result) => result.ok ? "复制成功。" : formatDefault(result),
});

registerBridgeTool({
  definition: definition("file_delete", "删除工作目录内的文件。", {
    path: { type: "string", description: "文件路径" },
  }, ["path"]),
  displayName: "删除文件",
  risk: "destructive",
  describe: (args) => `删除文件：${String(args.path)}`,
  execute: (args) => agentBridge.fileDelete(String(args.path)),
  format: (result) => result.ok ? "文件删除成功。" : formatDefault(result),
});

registerBridgeTool({
  definition: definition("dir_create", "在工作目录内创建目录。", {
    path: { type: "string", description: "目录路径" },
  }, ["path"]),
  displayName: "创建目录",
  risk: "write",
  describe: (args) => `创建目录：${String(args.path)}`,
  execute: (args) => agentBridge.dirCreate(String(args.path)),
  format: (result) => result.ok ? "目录创建成功。" : formatDefault(result),
});

registerBridgeTool({
  definition: definition("dir_delete", "删除工作目录内的目录。", {
    path: { type: "string", description: "目录路径" },
    recursive: { type: "boolean", description: "是否递归删除" },
  }, ["path"]),
  displayName: "删除目录",
  risk: "destructive",
  describe: (args) => `删除目录：${String(args.path)}${args.recursive ? "（包含全部内容）" : ""}`,
  execute: (args) => agentBridge.dirDelete(String(args.path), Boolean(args.recursive)),
  format: (result) => result.ok ? "目录删除成功。" : formatDefault(result),
});

registerBridgeTool({
  definition: definition("clipboard_read", "读取剪贴板文本。"),
  displayName: "读取剪贴板",
  risk: "read",
  confirmation: "always",
  describe: () => "读取剪贴板文本",
  execute: () => agentBridge.clipboardRead(),
});

registerBridgeTool({
  definition: definition("clipboard_write", "覆盖剪贴板文本。", {
    text: { type: "string", description: "文本内容" },
  }, ["text"]),
  displayName: "写入剪贴板",
  risk: "write",
  describe: (args) => `覆盖剪贴板：${String(args.text).slice(0, 200)}`,
  execute: (args) => agentBridge.clipboardWrite(String(args.text)),
  format: (result) => result.ok ? "已写入剪贴板。" : formatDefault(result),
});

registerBridgeTool({
  definition: definition("process_list", "列出当前运行中的进程。"),
  displayName: "查看进程",
  risk: "read",
  describe: () => "查看当前运行中的进程",
  execute: () => agentBridge.processList(),
  format: (result) => {
    if (!result.ok) return formatDefault(result);
    return (result.data as Array<{ name: string; pid: number; memory_kb: number }>)
      .sort((a, b) => b.memory_kb - a.memory_kb)
      .slice(0, 20)
      .map((process) => `${process.name} (PID: ${process.pid}, 内存: ${formatSize(process.memory_kb * 1024)})`)
      .join("\n");
  },
});

registerBridgeTool({
  definition: definition("process_kill", "终止指定进程。", {
    pid: { type: "integer", description: "进程 PID" },
    name: { type: "string", description: "进程名称" },
  }),
  displayName: "终止进程",
  risk: "destructive",
  describe: (args) => `终止进程：${String(args.name || args.pid)}`,
  execute: (args) => agentBridge.processKill(args.pid as number | undefined, args.name as string | undefined),
  format: (result) => result.ok ? "进程已终止。" : formatDefault(result),
});

registerBridgeTool({
  definition: definition("window_list", "列出桌面窗口。"),
  displayName: "查看窗口",
  risk: "read",
  describe: () => "查看桌面窗口",
  execute: () => agentBridge.windowList(),
});

registerBridgeTool({
  definition: definition("window_activate", "激活指定桌面窗口。", {
    hwnd: { type: "integer", description: "窗口句柄" },
    title: { type: "string", description: "窗口标题关键词" },
  }),
  displayName: "激活窗口",
  risk: "write",
  describe: (args) => `激活窗口：${String(args.title || args.hwnd)}`,
  execute: (args) => agentBridge.windowActivate(args.hwnd as number | undefined, args.title as string | undefined),
  format: (result) => result.ok ? "窗口已激活。" : formatDefault(result),
});

registerBridgeTool({
  definition: definition("browser_tabs", "查看浏览器窗口标题。"),
  displayName: "查看浏览器标签",
  risk: "read",
  describe: () => "查看浏览器标签",
  execute: () => agentBridge.browserTabs(),
});

registerBridgeTool({
  definition: definition("browser_open", "用系统浏览器打开网址。", {
    url: { type: "string", description: "网址" },
  }, ["url"]),
  displayName: "打开网页",
  risk: "write",
  describe: (args) => `打开网页：${String(args.url)}`,
  execute: (args) => agentBridge.browserOpen(String(args.url)),
  format: (result) => result.ok ? "已在浏览器中打开。" : formatDefault(result),
});

registerBridgeTool({
  definition: definition("system_info", "获取操作系统、CPU 和内存信息。"),
  displayName: "查看系统信息",
  risk: "read",
  describe: () => "查看系统信息",
  execute: () => agentBridge.systemInfo(),
});

registerBridgeTool({
  definition: definition("system_uptime", "获取系统运行时间。"),
  displayName: "查看运行时间",
  risk: "read",
  describe: () => "查看系统运行时间",
  execute: () => agentBridge.systemUptime(),
});

registerBridgeTool({
  definition: definition("screen_size", "获取屏幕分辨率。"),
  displayName: "查看屏幕分辨率",
  risk: "read",
  describe: () => "查看屏幕分辨率",
  execute: () => agentBridge.screenSize(),
});
