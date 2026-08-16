import { describe, expect, it } from "vitest";
import { skillGeneratorSystemPrompt, validateGeneratedSkillDraft } from "./generator";

describe("Skill draft least-privilege policy", () => {
  it("requires a zero-permission default in the generation prompt", () => {
    expect(skillGeneratorSystemPrompt("read_file, write_draft")).toContain("default to allowed-tools: []");
    expect(skillGeneratorSystemPrompt("read_file")).toContain("Use at most 4 tools");
  });

  it("rejects an over-broad generated tool manifest", () => {
    const draft = "---\nname: too-broad\ndescription: test\nallowed-tools: [read_file, list_dir, file_search, write_draft, file_move]\n---\n\n# Test";
    expect(validateGeneratedSkillDraft(draft)).toContain("最小权限上限");
  });
});
