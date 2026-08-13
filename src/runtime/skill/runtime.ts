import { DEFAULT_SKILLS, useSkillStore, type Skill } from "@/stores/skillStore";
import {
  resolveSkillManifest,
  validateSkillInput,
  validateSkillManifest,
  validateSkillOutput,
  type SkillManifest,
} from "./manifest";

export interface SkillInvocation {
  skill: Skill;
  request: string;
  allowedToolNames: string[];
  manifest: SkillManifest;
}

/** Explicit syntax prevents normal conversation from accidentally becoming a Skill run. */
export function parseSkillInvocation(content: string): SkillInvocation | null {
  const match = content.trim().match(/^使用技能\s+([^：:\s]+)\s*[：:]\s*([\s\S]+)$/);
  if (!match) return null;
  const [, identifier, request] = match;
  const skill = useSkillStore.getState().getInstalledSkills().find((item) => item.id === identifier || item.name === identifier)
    || DEFAULT_SKILLS.find((item) => item.installed && (item.id === identifier || item.name === identifier));
  if (!skill) return null;

  const manifest = resolveSkillManifest(skill);
  const manifestValidation = validateSkillManifest(skill, manifest);
  const inputValidation = validateSkillInput(manifest, request);
  if (!manifestValidation.valid || !inputValidation.valid) {
    console.warn("[Skill] invocation rejected", skill.id, [...manifestValidation.errors, ...inputValidation.errors]);
    return null;
  }
  return { skill, request: request.trim(), allowedToolNames: manifest.allowedTools, manifest };
}

export function validateSkillResult(invocation: SkillInvocation, response: string): string | null {
  const validation = validateSkillOutput(invocation.manifest, response);
  return validation.valid ? null : validation.errors.join("; ");
}

export function skillSystemInstruction(invocation: SkillInvocation): string {
  const tools = invocation.allowedToolNames.length ? invocation.allowedToolNames.join(", ") : "none";
  return `【Skill execution】You are executing the installed Skill “${invocation.skill.name}” (version ${invocation.skill.version}, Manifest v${invocation.manifest.schemaVersion}).\n${invocation.skill.prompt}\n\nUser request: ${invocation.request}\n\nOnly use these authorized tools: ${tools}. Never call an unauthorized tool. All tool calls still obey Janet confirmation, workspace, and audit rules. Return a complete, non-empty result.`;
}
