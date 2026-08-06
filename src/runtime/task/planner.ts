import { AIAPIClient } from "@/services/api/client";
import { useSettingsStore } from "@/stores/settingsStore";
import { getRuntimeTools } from "@/runtime/tool";
import type { RuntimeTool } from "@/runtime/tool/types";
import { saveAgentTaskPlan, updateAgentTaskStatus } from "./service";
import type { AgentTask, AgentTaskPlan, PlannedAgentTaskStep } from "./types";

const MAX_PLAN_STEPS = 8;

type ModelPlan = { steps?: unknown; clarification?: unknown };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validateArgs(tool: RuntimeTool, args: Record<string, unknown>): string | null {
  const schema = tool.definition.function.parameters as { properties?: Record<string, { type?: string }>; required?: string[] };
  for (const required of schema.required || []) {
    if (!(required in args) || args[required] === undefined || args[required] === null || args[required] === "") return `missing required argument: ${required}`;
  }
  for (const [key, value] of Object.entries(args)) {
    const expected = schema.properties?.[key]?.type;
    if (!expected) return `argument is not declared by tool schema: ${key}`;
    if (value === undefined || value === null) continue;
    if (expected === "integer" && (!Number.isInteger(value) || typeof value !== "number")) return `argument ${key} must be an integer`;
    if (expected !== "integer" && typeof value !== expected) return `argument ${key} must be a ${expected}`;
  }
  return null;
}

export function parsePlanJson(content: string): unknown {
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(trimmed); } catch {
    const first = trimmed.indexOf("{");
    const last = trimmed.lastIndexOf("}");
    if (first < 0 || last <= first) throw new Error("Planner did not return JSON");
    try { return JSON.parse(trimmed.slice(first, last + 1)); } catch { throw new Error("Planner returned invalid JSON"); }
  }
}

export function validateAgentTaskPlan(raw: unknown, tools: RuntimeTool[] = getRuntimeTools("chat")): AgentTaskPlan {
  if (!isRecord(raw)) throw new Error("Planner response must be a JSON object");
  const candidate = raw as ModelPlan;
  if (!Array.isArray(candidate.steps) || candidate.steps.length === 0 || candidate.steps.length > MAX_PLAN_STEPS) throw new Error(`Planner must return between 1 and ${MAX_PLAN_STEPS} steps`);
  const availableTools = new Map(tools.map((tool) => [tool.definition.function.name, tool]));
  const steps: PlannedAgentTaskStep[] = candidate.steps.map((value, index) => {
    if (!isRecord(value)) throw new Error(`Plan step ${index + 1} must be an object`);
    const { title, toolName, args } = value;
    if (typeof title !== "string" || !title.trim() || title.length > 160) throw new Error(`Plan step ${index + 1} needs a short title`);
    if (typeof toolName !== "string") throw new Error(`Plan step ${index + 1} is missing toolName`);
    const tool = availableTools.get(toolName);
    if (!tool) throw new Error(`Plan step ${index + 1} uses an unavailable tool: ${toolName}`);
    if (!isRecord(args)) throw new Error(`Plan step ${index + 1} args must be an object`);
    const argsError = validateArgs(tool, args);
    if (argsError) throw new Error(`Plan step ${index + 1}: ${argsError}`);
    return { title: title.trim(), toolName, args, requiresConfirmation: tool.confirmation === "always" || tool.risk !== "read" };
  });
  const clarification = typeof candidate.clarification === "string" && candidate.clarification.trim() ? candidate.clarification.trim().slice(0, 500) : undefined;
  return { steps, clarification };
}

function plannerPrompt(task: AgentTask, tools: RuntimeTool[]): string {
  const catalog = tools.map((tool) => ({ toolName: tool.definition.function.name, description: tool.definition.function.description, parameters: tool.definition.function.parameters, risk: tool.risk, requiresConfirmation: tool.confirmation === "always" || tool.risk !== "read" }));
  return [
    "You are Janet's task planner. Produce a plan only. Never execute tools, claim execution, or request arbitrary shell commands.",
    "Return exactly one JSON object with this shape: {\"steps\":[{\"title\":string,\"toolName\":string,\"args\":object}],\"clarification\"?:string}.",
    `Use 1 to ${MAX_PLAN_STEPS} steps. Only use a tool from the catalog and satisfy its JSON schema.`,
    "Do not include a requiresConfirmation field; the runtime decides approval deterministically.",
    `Task request: ${task.request}`,
    `Tool catalog: ${JSON.stringify(catalog)}`,
  ].join("\n");
}

export async function planAgentTask(task: AgentTask): Promise<AgentTaskPlan> {
  if (task.status !== "draft") throw new Error(`Only draft tasks can be planned; task is ${task.status}`);
  const tools = getRuntimeTools("chat");
  if (tools.length === 0) throw new Error("No authorized tools are available for planning");
  await updateAgentTaskStatus(task.id, "planning");
  try {
    const settings = useSettingsStore.getState();
    const config = settings.getActiveConfig();
    if (!config || (!config.apiKey && config.provider !== "ollama")) throw new Error("Configure an available model before creating a task plan");
    const content = await new AIAPIClient(config).chatComplete({ model: settings.activeModel, messages: [{ role: "system", content: plannerPrompt(task, tools) }], temperature: 0, max_tokens: 900, stream: false });
    const plan = validateAgentTaskPlan(parsePlanJson(content), tools);
    await saveAgentTaskPlan({ ...task, status: "planning" }, plan);
    return plan;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await updateAgentTaskStatus(task.id, "paused", { result: { planningError: message } });
    throw error;
  }
}

export function formatAgentTaskPlan(plan: AgentTaskPlan): string {
  const steps = plan.steps.map((step, index) => `${index + 1}. ${step.title}${step.requiresConfirmation ? "（需要确认）" : ""}`);
  const clarification = plan.clarification ? `\n\n需要你补充：${plan.clarification}` : "";
  return `我已拟定 ${plan.steps.length} 步执行计划：\n${steps.join("\n")}${clarification}\n\n只读步骤可以直接执行；涉及写入或高风险操作会逐项等待你的确认。`;
}
