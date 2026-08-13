import { describe, expect, it } from "vitest";
import { resolveSkillManifest, validateSkillInput, validateSkillManifest, validateSkillOutput } from "./manifest";
import { DEFAULT_SKILLS } from "@/stores/skillStore";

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
});
