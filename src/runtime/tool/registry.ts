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
