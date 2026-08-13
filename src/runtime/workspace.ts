import { useSettingsStore } from "@/stores/settingsStore";

const FILE_TOOL_ARGUMENTS: Record<string, string[]> = {
  list_dir: ["path"], read_file: ["path"], write_file: ["path"], write_draft: ["path"], create_daily_report: ["path"], file_search: ["dir"],
  file_move: ["src", "dest"], file_copy: ["src", "dest"], file_delete: ["path"],
  dir_create: ["path"], dir_delete: ["path"],
};

export function isWorkspaceBoundTool(toolName: string): boolean {
  return Boolean(FILE_TOOL_ARGUMENTS[toolName]);
}

function normalize(path: string): string {
  // Rust's Windows canonicalize can return an extended-length path such as
  // `\\\\?\\F:\\workspace`; tool calls use the normal drive form. They name the
  // same directory and must compare identically for the authorization check.
  return path.replace(/^\\\\\?\\/, "").replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
}

function isAbsolutePath(path: string): boolean {
  const normalPath = path.replace(/^\\\\\?\\/, "");
  return /^[a-z]:[\\/]/i.test(normalPath) || normalPath.startsWith("/");
}

/** Convert the one known project relocation before asking the native layer to resolve it. */
export function migrateWorkspacePath(path: string): string {
  const normalPath = path.replace(/^\\\\\?\\/, "");
  if (/^F:\\janet(?:\\|$)/i.test(normalPath)) {
    return normalPath.replace(/^F:\\janet/i, "G:\\F\\janet");
  }
  return normalPath;
}

export function validateWorkspaceToolArgs(toolName: string, args: Record<string, unknown>): string | null {
  const keys = FILE_TOOL_ARGUMENTS[toolName];
  if (!keys) return null;
  const root = useSettingsStore.getState().authorizedWorkspacePath;
  if (!root) return "Select an authorized workspace before using file tools";
  const normalizedRoot = normalize(root);
  for (const key of keys) {
    const value = args[key];
    if (typeof value !== "string" || !isAbsolutePath(value)) return `File tool argument ${key} must be an absolute path inside the authorized workspace`;
    const normalized = normalize(value);
    if (normalized !== normalizedRoot && !normalized.startsWith(`${normalizedRoot}\\`)) return `Path for ${key} is outside the authorized workspace`;
  }
  return null;
}

/**
 * The browser's localStorage is not a reliable source of authority for file
 * access: WebView data can be cleared or recreated during a desktop update.
 * Keep the user-selected root in Tauri's native store as well, then restore it
 * before a file tool is evaluated.
 */
async function loadPersistedWorkspacePath(): Promise<string> {
  const { Store } = await import("@tauri-apps/plugin-store");
  const store = await Store.load("agent-workspace.json");
  return (await store.get<string>("authorizedWorkspacePath")) || "";
}

async function persistWorkspacePath(path: string): Promise<void> {
  const { Store } = await import("@tauri-apps/plugin-store");
  const store = await Store.load("agent-workspace.json");
  await store.set("authorizedWorkspacePath", path);
  await store.save();
}

/** Restore the native authorization after a reload and before file execution. */
export async function restoreAuthorizedWorkspace(): Promise<string | null> {
  const settings = useSettingsStore.getState();
  const savedPath = settings.authorizedWorkspacePath || await loadPersistedWorkspacePath();
  if (!savedPath) return null;

  const migratedPath = migrateWorkspacePath(savedPath);

  const { invoke } = await import("@tauri-apps/api/core");
  const nativePath = await invoke<string | null>("get_agent_workspace");
  const resolved = nativePath || await invoke<string>("set_agent_workspace", { path: migratedPath });
  if (resolved !== savedPath) await persistWorkspacePath(resolved);
  settings.setAuthorizedWorkspacePath(resolved);
  return resolved;
}

export async function applyAuthorizedWorkspace(path: string): Promise<string> {
  const { invoke } = await import("@tauri-apps/api/core");
  const resolved = await invoke<string>("set_agent_workspace", { path });
  await persistWorkspacePath(resolved);
  useSettingsStore.getState().setAuthorizedWorkspacePath(resolved);
  return resolved;
}
