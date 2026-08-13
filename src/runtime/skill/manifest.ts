import { getRuntimeToolDefinitions } from "@/runtime/tool";

export type SkillInputSchema = { required: boolean; minLength?: number; maxLength?: number };
export type SkillOutputSchema = { minLength: number; requiredTerms?: string[] };

export interface SkillManifest {
  schemaVersion: 1;
  input: SkillInputSchema;
  output: SkillOutputSchema;
  allowedTools: string[];
  confirmationPolicy: "inherit_tool";
}

export interface ManifestValidation { valid: boolean; errors: string[]; }
export interface SkillManifestOwner { id: string; name: string; tools: string[]; manifest?: SkillManifest; }

export const LEGACY_TOOL_ALIASES: Record<string, string> = {
  read_directory: "list_dir", move_file: "file_move", create_folder: "dir_create",
};

/** Existing user skills receive a safe, explicit compatibility manifest. */
export function resolveSkillManifest(skill: SkillManifestOwner): SkillManifest {
  return skill.manifest || {
    schemaVersion: 1,
    input: { required: true, minLength: 1, maxLength: 8_000 },
    output: { minLength: 1 },
    allowedTools: skill.tools.map((tool) => LEGACY_TOOL_ALIASES[tool] || tool),
    confirmationPolicy: "inherit_tool",
  };
}

export function validateSkillManifest(skill: SkillManifestOwner, manifest = resolveSkillManifest(skill)): ManifestValidation {
  const errors: string[] = [];
  if (manifest.schemaVersion !== 1) errors.push("Only Skill Manifest v1 is supported");
  if (manifest.input.minLength !== undefined && manifest.input.minLength < 0) errors.push("Input minimum length cannot be negative");
  if (manifest.input.maxLength !== undefined && manifest.input.maxLength < (manifest.input.minLength || 0)) errors.push("Input maximum length is less than minimum length");
  if (manifest.output.minLength < 1) errors.push("Output minimum length must be at least one");
  if (manifest.confirmationPolicy !== "inherit_tool") errors.push("Confirmation policy must inherit from tool runtime");
  const exposed = new Set(getRuntimeToolDefinitions("chat").map((tool) => tool.function.name));
  for (const tool of manifest.allowedTools) if (!exposed.has(tool)) errors.push(`Tool is unavailable to chat Skills: ${tool}`);
  return { valid: errors.length === 0, errors };
}

export function validateSkillInput(manifest: SkillManifest, request: string): ManifestValidation {
  const value = request.trim(); const errors: string[] = [];
  if (manifest.input.required && !value) errors.push("Skill request cannot be empty");
  if (manifest.input.minLength !== undefined && value.length < manifest.input.minLength) errors.push(`Skill request needs at least ${manifest.input.minLength} characters`);
  if (manifest.input.maxLength !== undefined && value.length > manifest.input.maxLength) errors.push(`Skill request exceeds ${manifest.input.maxLength} characters`);
  return { valid: errors.length === 0, errors };
}

export function validateSkillOutput(manifest: SkillManifest, response: string): ManifestValidation {
  const value = response.trim(); const errors: string[] = [];
  if (value.length < manifest.output.minLength) errors.push("Skill returned no usable result");
  for (const term of manifest.output.requiredTerms || []) if (!value.includes(term)) errors.push(`Skill result is missing: ${term}`);
  return { valid: errors.length === 0, errors };
}
