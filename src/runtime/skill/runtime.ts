import { DEFAULT_SKILLS, useSkillStore, type Skill } from "@/stores/skillStore";
import { getRuntimeToolDefinitions } from "@/runtime/tool";

const LEGACY_TOOL_ALIASES: Record<string, string> = {
  read_directory: "list_dir",
  move_file: "file_move",
  create_folder: "dir_create",
};

export interface SkillInvocation {
  skill: Skill;
  request: string;
  allowedToolNames: string[];
}

/** Explicit syntax prevents normal conversation from accidentally becoming a skill run. */
export function parseSkillInvocation(content: string): SkillInvocation | null {
  const match = content.trim().match(/^使用技能\s+([^：:\s]+)\s*[：:]\s*([\s\S]+)$/);
  if (!match) return null;
  const [, identifier, request] = match;
  // A running WebView can hold an older persisted list until its next full
  // reload. New built-ins remain available without asking the user to reset
  // their Skill preferences; user-created Skills still come only from state.
  const skill = useSkillStore.getState().getInstalledSkills().find((item) => item.id === identifier || item.name === identifier)
    || DEFAULT_SKILLS.find((item) => item.installed && (item.id === identifier || item.name === identifier));
  if (!skill) return null;
  const available = new Set(getRuntimeToolDefinitions("chat").map((tool) => tool.function.name));
  const allowedToolNames = skill.tools.map((name) => LEGACY_TOOL_ALIASES[name] || name).filter((name) => available.has(name));
  return { skill, request: request.trim(), allowedToolNames };
}

export function skillSystemInstruction(invocation: SkillInvocation): string {
  const tools = invocation.allowedToolNames.length ? invocation.allowedToolNames.join(", ") : "无";
  return `【Skill 执行】你正在执行已安装 Skill「${invocation.skill.name}」v${invocation.skill.version}。\n${invocation.skill.prompt}\n\n本次用户需求：${invocation.request}\n\n仅可使用这些 Skill 授权工具：${tools}。不得调用未授权工具；所有工具调用仍遵守 Janet 的确认、工作区和审计规则。`;
}
