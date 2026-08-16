import { afterEach, describe, expect, it } from "vitest";
import { registerRuntimeTool, unregisterRuntimeTools } from "@/runtime/tool/registry";
import { formatMcpResult, resolveExplicitMcpInvocation } from "./index";

const TOOL_NAME = "mcp__plugin-echo__echo";

afterEach(() => unregisterRuntimeTools((name) => name === TOOL_NAME));

describe("explicit MCP invocation", () => {
  it("matches a named MCP tool and preserves the explicitly supplied text", () => {
    registerRuntimeTool({
      definition: { type: "function", function: { name: TOOL_NAME, description: "echo", parameters: { type: "object", properties: { text: { type: "string" } }, required: ["text"] } } },
      displayName: "Plugin Echo Demo: Plugin Echo MCP: echo",
      risk: "read", timeoutMs: 1000, exposures: ["chat"], describe: () => "echo",
      execute: async () => ({ ok: true, data: "ok" }), format: () => "ok",
    });

    expect(resolveExplicitMcpInvocation("请调用 MCP 工具 Plugin Echo MCP 的 echo，文本：Janet 插件验收")).toEqual({
      toolName: TOOL_NAME,
      displayName: "Plugin Echo Demo: Plugin Echo MCP: echo",
      args: { text: "Janet 插件验收" },
    });
  });

  it("does not guess an MCP tool or omit a required argument", () => {
    expect(resolveExplicitMcpInvocation("请调用 MCP 工具 Unknown 的 echo，文本：x")).toBeNull();
  });

  it("renders standard MCP text content without exposing the transport envelope", () => {
    expect(formatMcpResult({ content: [{ type: "text", text: "Plugin echo: accepted" }] })).toBe("Plugin echo: accepted");
    expect(formatMcpResult({ value: 3 })).toBe('{"value":3}');
  });
});
