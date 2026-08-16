import { Store } from "@tauri-apps/plugin-store";
import { invoke } from "@tauri-apps/api/core";
import { getRuntimeTools, replaceRuntimeTool, unregisterRuntimeTools } from "@/runtime/tool/registry";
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

export interface ExplicitMcpInvocation {
  toolName: string;
  displayName: string;
  args: Record<string, unknown>;
}

/** Turns standard MCP content blocks into the text a person expects to read. */
export function formatMcpResult(data: unknown): string {
  if (typeof data === "string") return data;
  if (data && typeof data === "object" && "content" in data && Array.isArray((data as { content?: unknown }).content)) {
    const text = (data as { content: unknown[] }).content
      .filter((item): item is { type?: unknown; text?: unknown } => Boolean(item) && typeof item === "object")
      .filter((item) => item.type === "text" && typeof item.text === "string")
      .map((item) => item.text as string)
      .join("\n");
    if (text) return text;
  }
  try { return JSON.stringify(data); } catch { return String(data); }
}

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

/**
 * Resolves only an explicit, named MCP request. This is deliberately narrow:
 * it never guesses a server or invents arguments, so ordinary chat still goes
 * through the model while a user-requested read-only call remains reliable.
 */
export function resolveExplicitMcpInvocation(content: string): ExplicitMcpInvocation | null {
  const match = content.match(/(?:\u8c03\u7528|\u4f7f\u7528)?\s*MCP\s*(?:\u5de5\u5177)?\s*(.+?)\s*\u7684\s*([a-z0-9_-]+)/i);
  if (!match) return null;

  const serverLabel = match[1].trim().toLowerCase();
  const requestedTool = match[2].trim().toLowerCase();
  const textMatch = content.match(/(?:\u6587\u672c|text)\s*[:\uff1a]\s*([^\n]+)/i);
  const args = textMatch ? { text: textMatch[1].trim() } : {};

  const tool = getRuntimeTools("chat").find((candidate) => {
    const name = candidate.definition.function.name.toLowerCase();
    const display = candidate.displayName.toLowerCase();
    return name.startsWith(PREFIX) && name.endsWith(`__${requestedTool}`) && display.includes(serverLabel);
  });
  if (!tool) return null;

  const parameters = tool.definition.function.parameters as { properties?: Record<string, unknown>; required?: unknown };
  const required = Array.isArray(parameters.required) ? parameters.required.filter((item): item is string => typeof item === "string") : [];
  if (required.some((field) => !(field in args))) return null;

  return { toolName: tool.definition.function.name, displayName: tool.displayName, args };
}

/** Discover explicitly enabled, allowlisted tools and expose them through Tool Runtime only. */
export async function refreshMcpToolRegistry(): Promise<string[]> {
  unregisterRuntimeTools((name) => name.startsWith(PREFIX));
  const servers = (await loadMcpServers()).filter((server) => server.enabled);
  const registered: string[] = [];
  for (const server of servers) {
    let discovered: McpToolDescriptor[];
    try {
      discovered = await invoke<McpToolDescriptor[]>("mcp_list_tools", { config: server });
    } catch (error) {
      // One stale or unavailable server must not prevent independently approved
      // MCP servers (including Plugin MCPs) from being discovered.
      console.warn(`MCP server ${server.id} was skipped during discovery`, error);
      continue;
    }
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
        format: (result) => result.ok ? formatMcpResult(result.data) : `MCP call failed: ${result.error || "unknown error"}`,
      };
      replaceRuntimeTool(runtimeTool);
      registered.push(name);
    }
  }
  return registered;
}
