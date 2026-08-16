import { describe, expect, it } from "vitest";
import { resolveSkillManifest, validateSkillInput, validateSkillManifest, validateSkillOutput } from "./manifest";
import { DEFAULT_SKILLS, useSkillStore } from "@/stores/skillStore";
import { janetSafeSkillInstructions, parseSkillInvocation, sanitizeSkillResultText, selectSkillReferencePaths, suggestSkillForMessage } from "./runtime";

describe("Skill Manifest", () => {
  const inspector = { id: "workspace-inspector", name: "Workspace inspector", tools: ["list_dir"], manifest: { schemaVersion: 1 as const, input: { required: true, minLength: 1 }, output: { minLength: 1 }, allowedTools: ["list_dir"], confirmationPolicy: "inherit_tool" as const } };
  it("validates a versioned manifest and its request/result contracts", () => {
    const manifest = resolveSkillManifest(inspector);
    expect(validateSkillManifest(inspector, manifest)).toEqual({ valid: true, errors: [] });
    expect(validateSkillInput(manifest, "list files").valid).toBe(true);
    expect(validateSkillOutput(manifest, "hello.md").valid).toBe(true);
  });
  it("rejects unavailable tools and invalid requests", () => {
    const invalid = { ...inspector, manifest: { ...inspector.manifest, allowedTools: ["exec"] } };
    expect(validateSkillManifest(invalid).errors).toContain("Tool is unavailable to chat Skills: exec");
    expect(validateSkillInput(resolveSkillManifest(inspector), "").valid).toBe(false);
  });

  it("keeps every installed default Skill within the chat tool allowlist", () => {
    for (const skill of DEFAULT_SKILLS.filter((skill) => skill.installed)) {
      expect(validateSkillManifest(skill).valid, skill.id).toBe(true);
    }
  });

  it("accepts an imported Skill name containing spaces", () => {
    const originalSkills = useSkillStore.getState().skills;
    const originalInstalled = useSkillStore.getState().installedSkills;
    useSkillStore.setState({
      skills: [{ id: "local-imported-notes", name: "Imported Notes Inspector", description: "", icon: "🧩", prompt: "", tools: ["list_dir"], confirmBeforeRun: false, installed: true, category: "local", version: "1.0", author: "test", source: "local-package" }],
      installedSkills: ["local-imported-notes"],
    });
    expect(parseSkillInvocation("使用技能 Imported Notes Inspector：列出文件")).toMatchObject({ request: "列出文件", skill: { id: "local-imported-notes" } });
    useSkillStore.setState({ skills: originalSkills, installedSkills: originalInstalled });
  });

  it("loads only explicitly required or request-matched reference files, never scripts", () => {
    const body = "Read references/openai_yaml.md before generating UI metadata.\nUse references/finance.md only for finance work.\nDo not execute scripts/init_skill.py.";
    expect(selectSkillReferencePaths(body, "create a Skill package")).toEqual(["references/openai_yaml.md"]);
    expect(selectSkillReferencePaths(body, "review finance schema")).toEqual(["references/openai_yaml.md", "references/finance.md"]);
  });

  it("does not expose unavailable script or reference paths to Janet", () => {
    const body = "Read references/openai_yaml.md. Then run scripts/init_skill.py. Optional references/template.md.";
    const safe = janetSafeSkillInstructions(body, ["references/openai_yaml.md"]);
    expect(safe).toContain("references/openai_yaml.md");
    expect(safe).not.toContain("scripts/init_skill.py");
    expect(safe).not.toContain("references/template.md");
  });

  it("removes invented package paths from the final Skill result", () => {
    const result = sanitizeSkillResultText("Run scripts/init_skill.py.\nUse references/template.md.\nUse references/openai_yaml.md.", ["references/openai_yaml.md"]);
    expect(result).not.toContain("scripts/init_skill.py");
    expect(result).not.toContain("references/template.md");
    expect(result).toContain("references/openai_yaml.md");
  });

  it("only recommends a relevant installed Skill and never turns a greeting into a run", () => {
    const originalSkills = useSkillStore.getState().skills;
    const originalInstalled = useSkillStore.getState().installedSkills;
    useSkillStore.setState({
      skills: [{
        id: "meeting-minutes-organizer",
        name: "会议纪要整理",
        description: "将会议记录整理成正式纪要",
        icon: "📝",
        prompt: "把会议记录提炼为会议纪要，列出决议、负责人和待办事项。",
        tools: [],
        confirmBeforeRun: false,
        installed: true,
        category: "custom",
        version: "1.0",
        author: "test",
        source: "custom",
      }],
      installedSkills: ["meeting-minutes-organizer"],
    });
    expect(suggestSkillForMessage("请把这段会议记录整理成正式纪要，并列出负责人")).toMatchObject({
      skill: { id: "meeting-minutes-organizer" },
    });
    expect(suggestSkillForMessage("你好，今天怎么样？")).toBeNull();
    useSkillStore.setState({ skills: originalSkills, installedSkills: originalInstalled });
  });
});
