import { beforeEach, describe, expect, it } from "vitest";
import { useSettingsStore } from "@/stores/settingsStore";
import { validateWorkspaceToolArgs } from "./workspace";

describe("Authorized workspace policy", () => {
  beforeEach(() => useSettingsStore.setState({ authorizedWorkspacePath: "" }));
  it("denies file tools until a workspace is explicitly selected", () => {
    expect(validateWorkspaceToolArgs("read_file", { path: "F:\\work\\note.md" })).toContain("Select an authorized workspace");
  });
  it("allows only absolute paths inside the selected workspace", () => {
    useSettingsStore.setState({ authorizedWorkspacePath: "F:\\work" });
    expect(validateWorkspaceToolArgs("read_file", { path: "F:\\work\\note.md" })).toBeNull();
    expect(validateWorkspaceToolArgs("read_file", { path: "F:\\other\\note.md" })).toContain("outside");
    expect(validateWorkspaceToolArgs("read_file", { path: "note.md" })).toContain("absolute path");
  });
  it("accepts a normal Windows path when the native workspace uses an extended-length prefix", () => {
    useSettingsStore.setState({ authorizedWorkspacePath: "\\\\?\\F:\\work" });
    expect(validateWorkspaceToolArgs("write_draft", { path: "F:\\work\\note.md" })).toBeNull();
  });
});
