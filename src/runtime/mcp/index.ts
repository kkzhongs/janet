import { Store } from "@tauri-apps/plugin-store";
import { invoke } from "@tauri-apps/api/core";
import { replaceRuntimeTool, unregisterRuntimeTools } from "@/runtime/tool/registry";
import type { RuntimeTool, ToolRisk } from "@/runtime/tool/types";

export interface McpServerConfig {
  id: string;
  name: string;
  command: string;
  args: string[];
  enabled: boolean;
  /** The owner must classify the whole V1 server; write-classified tools always require confirmation. */
  risk: "read" | "write";
  allowedTools: string[];
}

interface McpToolDescriptor { name: string; description: string; inputSchema: Record<string, unknown>; }
const STORE_NAME = "mcp-servers.json";
const KEY = "servers";
const PREFIX = "mcp__";

async function store() { return Store.load(STORE_NAME); }

export async function loadMcpServers(): Promise<McpServerConfig[]> {
  return (await (await store()).get<McpServerConfig[]>(KEY)) || [];
}

export async function saveMcpServers(servers: McpServerConfig[]): Promise<void> {
  const ids = new Set<string>();
  for (const server of servers) {
    if (!/^[a-z0-9_-]+$/i.test(server.id) || ids.has(server.id)) throw new Error("MCP server id must be unique and contain only letters, digits, _ or -");
    if (!server.command.trim()) throw new Error(`MCP server ${server.id} has no command`);
    ids.add(server.id);
  }
  const target = await store();
  await target.set(KEY, servers);
  await target.save();
}

function runtimeName(serverId: string, toolName: string): string {
  return `${PREFIX}${serverId}__${toolName}`;
}

/** Discover explicitly enabled, allowlisted tools and expose them through Tool Runtime only. */
export async function refreshMcpToolRegistry(): Promise<string[]> {
  unregisterRuntimeTools((name) => name.startsWith(PREFIX));
  const servers = (await loadMcpServers()).filter((server) => server.enabled);
  const registered: string[] = [];
  for (const server of servers) {
    const discovered = await invoke<McpToolDescriptor[]>("mcp_list_tools", { config: server });
    for (const tool of discovered) {
      if (!server.allowedTools.includes(tool.name)) continue;
      const name = runtimeName(server.id, tool.name);
      const risk: ToolRisk = server.risk;
      const runtimeTool: RuntimeTool = {
        definition: { type: "function", function: { name, description: `[MCP:${server.name}] ${tool.description || tool.name}`, parameters: tool.inputSchema } },
        displayName: `${server.name}: ${tool.name}`,
        risk,
        timeoutMs: 20_000,
        confirmation: risk === "write" ? "always" : "never",
        exposures: ["chat"],
        describe: (args) => `${server.name} / ${tool.name}: ${JSON.stringify(args)}`,
        execute: async (args) => {
          try {
            const result = await invoke<unknown>("mcp_call_tool", { config: server, toolName: tool.name, arguments: args });
            return { ok: true, data: result };
          } catch (error) {
            return { ok: false, error: error instanceof Error ? error.message : String(error) };
          }
        },
        format: (result) => result.ok ? JSON.stringify(result.data) : `MCP call failed: ${result.error || "unknown error"}`,
      };
      replaceRuntimeTool(runtimeTool);
      registered.push(name);
    }
  }
  return registered;
}
