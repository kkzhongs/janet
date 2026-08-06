import type { ToolDefinition } from "@/services/api/types";
import type { RuntimeTool, ToolExposure } from "./types";

const registry = new Map<string, RuntimeTool>();

export function registerRuntimeTool(tool: RuntimeTool): void {
  const name = tool.definition.function.name;
  if (registry.has(name)) {
    throw new Error(`工具重复注册: ${name}`);
  }
  registry.set(name, tool);
}

/** MCP discovery is repeatable; replacing only names in its reserved namespace is intentional. */
export function replaceRuntimeTool(tool: RuntimeTool): void {
  registry.set(tool.definition.function.name, tool);
}

export function unregisterRuntimeTools(predicate: (name: string) => boolean): void {
  for (const name of registry.keys()) if (predicate(name)) registry.delete(name);
}

export function getRuntimeTool(name: string): RuntimeTool | undefined {
  return registry.get(name);
}

export function getRuntimeTools(exposure?: ToolExposure): RuntimeTool[] {
  const tools = Array.from(registry.values());
  return exposure ? tools.filter((tool) => tool.exposures.includes(exposure)) : tools;
}

export function getRuntimeToolDefinitions(exposure: ToolExposure): ToolDefinition[] {
  return getRuntimeTools(exposure).map((tool) => tool.definition);
}

export function getRuntimeToolDisplayName(name: string): string {
  return registry.get(name)?.displayName || name;
}
