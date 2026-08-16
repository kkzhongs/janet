import { describe, expect, it } from "vitest";
import { allowedPluginSkillTools, parsePluginReview, pluginEmbeddedSkillToRuntimeSkill, pluginMcpDeclarationToConfig } from "./packageRepository";

describe("Plugin v1 manifest review", () => {
  it("accepts a Codex-style plugin manifest and reports declared capabilities", () => {
    const plugin = parsePluginReview({
      sourcePath: "C:\\plugins\\notes", manifestPath: ".codex-plugin/plugin.json",
      manifestJson: JSON.stringify({ name: "notes-helper", version: "1.2.0", description: "Organize notes", skills: ["skills/notes"], mcpServers: ".mcp.json", permissions: ["workspace.read"] }),
      files: [], scriptPaths: [], executablePaths: [], totalBytes: 0,
    });
    expect(plugin).toMatchObject({ id: "notes-helper", manifestKind: "codex", hasMcp: true, declaredSkills: ["skills/notes"], declaredPermissions: ["workspace.read"] });
  });

  it("rejects an unsafe plugin identity", () => {
    expect(() => parsePluginReview({ sourcePath: "x", manifestPath: ".janet-plugin/plugin.json", manifestJson: '{"name":"Bad Plugin"}', files: [], scriptPaths: [], executablePaths: [], totalBytes: 0 })).toThrow("Plugin name");
  });

  it("projects an enabled Plugin Skill into the ordinary Skill runtime without granting extra tools", () => {
    const plugin = parsePluginReview({
      sourcePath: "C:\\plugins\\notes", manifestPath: ".codex-plugin/plugin.json",
      manifestJson: JSON.stringify({ name: "notes-helper", displayName: "Notes Helper", version: "1.2.0", skills: ["skills/notes"], permissions: ["workspace.read"] }),
      files: [], scriptPaths: [], executablePaths: [], totalBytes: 0,
    });
    const runtime = pluginEmbeddedSkillToRuntimeSkill({
      plugin,
      skill: {
        id: "notes", name: "Notes", description: "Read notes", path: "C:\\plugins\\notes\\skills\\notes", enabled: true, source: "local", allowedTools: ["read_file"], hasScripts: false, hasReferences: false, raw: "# Notes",
      },
    });
    expect(runtime).toMatchObject({
      id: "plugin-notes-helper-notes", source: "plugin-package", installed: true, tools: ["read_file"], category: "Plugin · Notes Helper",
    });
  });

  it("enforces reviewed Plugin permissions instead of trusting a Skill's requested tools", () => {
    const plugin = parsePluginReview({
      sourcePath: "C:\\plugins\\notes", manifestPath: ".codex-plugin/plugin.json",
      manifestJson: JSON.stringify({ name: "notes-helper", permissions: ["workspace.read"] }),
      files: [], scriptPaths: [], executablePaths: [], totalBytes: 0,
    });
    expect(allowedPluginSkillTools(plugin, ["read_file", "write_draft", "system_info", "unknown_tool"])).toEqual(["read_file"]);
  });

  it("accepts only host-rendered shortcuts for declared embedded Skills", () => {
    const plugin = parsePluginReview({
      sourcePath: "C:\\plugins\\notes", manifestPath: ".codex-plugin/plugin.json",
      manifestJson: JSON.stringify({ name: "notes-helper", skills: ["skills/notes"], ui: [
        { id: "list-notes", title: "List notes", skill: "notes", prompt: "List workspace notes" },
        { id: "unsafe", title: "Unsafe", skill: "missing", prompt: "Do not accept" },
      ] }),
      files: [], scriptPaths: [], executablePaths: [], totalBytes: 0,
    });
    expect(plugin.hasUi).toBe(true);
    expect(plugin.uiDeclarations).toEqual([{ id: "list-notes", title: "List notes", skillId: "notes", prompt: "List workspace notes", description: undefined }]);
  });

  it("parses a declared MCP but namespaces it before it enters Janet's registry", () => {
    const plugin = parsePluginReview({
      sourcePath: "C:\\plugins\\notes", manifestPath: ".codex-plugin/plugin.json",
      manifestJson: JSON.stringify({ name: "notes-helper", mcpServers: [{ id: "notes", name: "Notes MCP", command: "node", args: ["server.mjs"], risk: "read", allowedTools: ["search"] }] }),
      files: [], scriptPaths: [], executablePaths: [], totalBytes: 0,
    });
    expect(plugin.mcpDeclarations).toHaveLength(1);
    expect(pluginMcpDeclarationToConfig(plugin, plugin.mcpDeclarations[0])).toMatchObject({
      id: "plugin-notes-helper-notes", name: "notes-helper: Notes MCP", command: "node", args: ["server.mjs"], allowedTools: ["search"], risk: "read",
    });
  });
});
