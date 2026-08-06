/**
 * agentBridge.ts — 封装所有对 Rust 后端 Agent Bridge 的 HTTP 调用
 * 后端运行在 127.0.0.1:18764
 */

const BASE_URL = "http://127.0.0.1:18764";
let agentTokenPromise: Promise<string> | null = null;

interface AgentResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

async function getAgentToken(): Promise<string> {
  if (!agentTokenPromise) {
    agentTokenPromise = import("@tauri-apps/api/core")
      .then(({ invoke }) => invoke<string>("get_agent_bridge_token"))
      .catch((error) => {
        agentTokenPromise = null;
        throw error;
      });
  }
  return agentTokenPromise;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  return { "X-Agent-Token": await getAgentToken() };
}

async function get<T = unknown>(path: string, params?: Record<string, string>): Promise<AgentResponse<T>> {
  const url = new URL(path, BASE_URL);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v);
    }
  }
  const res = await fetch(url.toString(), {
    headers: await getAuthHeaders(),
  });
  return res.json();
}

async function post<T = unknown>(path: string, body: Record<string, unknown>): Promise<AgentResponse<T>> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await getAuthHeaders()),
    },
    body: JSON.stringify(body),
  });
  return res.json();
}

// ============================================================
// 类型定义
// ============================================================

export interface FileEntry {
  name: string;
  size: number;
  is_dir: boolean;
}

export interface ExecResult {
  stdout: string;
  stderr: string;
  exit_code: number;
}

export interface ProcessEntry {
  name: string;
  pid: number;
  memory_kb: number;
}

export interface WindowEntry {
  title: string;
  hwnd: number;
  visible: boolean;
}

export interface SystemInfo {
  os: string;
  os_version: string;
  cpu_name: string;
  cpu_cores: number;
  total_memory_gb: number;
}

export interface ScreenSize {
  width: number;
  height: number;
}

// ============================================================
// 基础接口
// ============================================================

export const agentBridge = {
  /** GET /ping */
  ping: () => get<string>("/ping"),

  /** GET /list?path= */
  listDir: (path: string) => get<FileEntry[]>("/list", { path }),

  /** GET /read?path= */
  readFile: (path: string) => get<string>("/read", { path }),

  /** POST /write {path, content} */
  writeFile: (path: string, content: string) => post<string>("/write", { path, content }),

  /** POST /write/draft creates a new file and refuses to overwrite one. */
  writeDraft: (path: string, content: string) => post<string>("/write/draft", { path, content }),

  /** POST /exec {cmd} */
  exec: (cmd: string) => post<ExecResult>("/exec", { cmd }),

  // ============================================================
  // 文件系统增强
  // ============================================================

  /** POST /file/move {src, dest} */
  fileMove: (src: string, dest: string) => post<string>("/file/move", { src, dest }),

  /** POST /file/copy {src, dest} */
  fileCopy: (src: string, dest: string) => post<string>("/file/copy", { src, dest }),

  /** POST /file/delete {path} */
  fileDelete: (path: string) => post<string>("/file/delete", { path }),

  /** GET /file/search?dir=&pattern= */
  fileSearch: (dir: string, pattern: string) => get<string[]>("/file/search", { dir, pattern }),

  /** POST /dir/create {path} */
  dirCreate: (path: string) => post<string>("/dir/create", { path }),

  /** POST /dir/delete {path, recursive?} */
  dirDelete: (path: string, recursive: boolean = false) => post<string>("/dir/delete", { path, recursive }),

  // ============================================================
  // 剪贴板
  // ============================================================

  /** GET /clipboard/read */
  clipboardRead: () => get<string>("/clipboard/read"),

  /** POST /clipboard/write {text} */
  clipboardWrite: (text: string) => post<string>("/clipboard/write", { text }),

  // ============================================================
  // 进程管理
  // ============================================================

  /** GET /process/list */
  processList: () => get<ProcessEntry[]>("/process/list"),

  /** POST /process/kill {pid?} or {name?} */
  processKill: (pid?: number, name?: string) => post<string>("/process/kill", { pid, name }),

  // ============================================================
  // 窗口管理
  // ============================================================

  /** GET /window/list */
  windowList: () => get<WindowEntry[]>("/window/list"),

  /** POST /window/activate {hwnd?} or {title?} */
  windowActivate: (hwnd?: number, title?: string) => post<string>("/window/activate", { hwnd, title }),

  // ============================================================
  // 浏览器
  // ============================================================

  /** GET /browser/tabs */
  browserTabs: () => get<string[]>("/browser/tabs"),

  /** POST /browser/open {url} */
  browserOpen: (url: string) => post<string>("/browser/open", { url }),

  // ============================================================
  // 系统信息
  // ============================================================

  /** GET /system/info */
  systemInfo: () => get<SystemInfo>("/system/info"),

  /** GET /system/uptime */
  systemUptime: () => get<string>("/system/uptime"),

  /** GET /screen/size */
  screenSize: () => get<ScreenSize[]>("/screen/size"),
};
