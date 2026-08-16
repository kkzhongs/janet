import { describe, expect, it } from "vitest";
import { diffSkillFiles, parseSkillPackage } from "./packageRepository";

describe("Codex-compatible SKILL.md parser", () => {
  it("reads frontmatter, package identity, allowlist, and enable state", () => {
    const item = parseSkillPackage("C:\\skills\\daily-summary", "---\nname: Daily Summary\ndescription: Summarize a day\nallowed-tools: [read_file, list_dir]\n---\n\n# Daily Summary\n\n## Scripts\n", { "daily-summary": { enabled: false } });
    expect(item).toMatchObject({ id: "daily-summary", name: "Daily Summary", description: "Summarize a day", enabled: false, allowedTools: ["read_file", "list_dir"], hasScripts: true });
  });

  it("produces a reviewable file-level update diff", () => {
    expect(diffSkillFiles(
      { "SKILL.md": "old", "references/old.md": "remove", "references/keep.md": "same" },
      { "SKILL.md": "new", "references/keep.md": "same", "references/new.md": "add" },
    )).toEqual({
      added: ["references/new.md"],
      removed: ["references/old.md"],
      changed: ["SKILL.md"],
    });
  });
});
