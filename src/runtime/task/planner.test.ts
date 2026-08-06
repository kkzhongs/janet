import { describe, expect, it } from "vitest";
import type { RuntimeTool } from "@/runtime/tool/types";
import { parsePlanJson, validateAgentTaskPlan } from "./planner";

const tools: RuntimeTool[] = [
  { definition: { type: "function", function: { name: "list_dir", description: "List a directory", parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } } }, displayName: "List directory", risk: "read", timeoutMs: 1000, exposures: ["chat"], describe: () => "", execute: async () => ({ ok: true }), format: () => "" },
  { definition: { type: "function", function: { name: "write_file", description: "Write a file", parameters: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"] } } }, displayName: "Write file", risk: "write", timeoutMs: 1000, exposures: ["chat"], describe: () => "", execute: async () => ({ ok: true }), format: () => "" },
];

describe("Agent task planner validation", () => {
  it("parses fenced JSON and forces confirmation for writes", () => {
    const raw = parsePlanJson("```json\n{\"steps\":[{\"title\":\"Draft summary\",\"toolName\":\"write_file\",\"args\":{\"path\":\"summary.md\",\"content\":\"draft\"},\"requiresConfirmation\":false}]}\n```");
    expect(validateAgentTaskPlan(raw, tools).steps[0].requiresConfirmation).toBe(true);
  });
  it("rejects unavailable tools and invalid schema arguments", () => {
    expect(() => validateAgentTaskPlan({ steps: [{ title: "Run command", toolName: "exec", args: {} }] }, tools)).toThrow("unavailable tool");
    expect(() => validateAgentTaskPlan({ steps: [{ title: "List files", toolName: "list_dir", args: {} }] }, tools)).toThrow("missing required argument: path");
  });
});
