import { AIAPIClient } from "@/services/api/client";
import { getRuntimeToolDefinitions } from "@/runtime/tool";
import { useSettingsStore } from "@/stores/settingsStore";

const MAX_SKILL_LENGTH = 24_000;
const MAX_ALLOWED_TOOLS = 4;

function unwrapMarkdownFence(value: string): string {
  const trimmed = value.trim();
  const match = trimmed.match(/^```(?:markdown|md|text)?\s*\n([\s\S]*?)\n```$/i);
  return (match ? match[1] : trimmed).trim();
}

export function validateGeneratedSkillDraft(raw: string): string | null {
  if (!raw.trim()) return "生成结果为空";
  if (raw.length > MAX_SKILL_LENGTH) return "Skill 草稿超过 24 KB 上限";
  const frontmatter = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!frontmatter) return "Skill 草稿必须以 YAML frontmatter 开始";
  if (!/^name:\s*.+$/m.test(frontmatter[1])) return "Skill 草稿缺少 name";
  if (!/^description:\s*.+$/m.test(frontmatter[1])) return "Skill 草稿缺少 description";
  const allowed = frontmatter[1].match(/^allowed-tools:\s*\[([^\]]*)\]\s*$/m)?.[1]
    .split(",").map((item) => item.trim().replace(/^['"]|['"]$/g, "")).filter(Boolean) || [];
  const exposed = new Set(getRuntimeToolDefinitions("chat").map((tool) => tool.function.name));
  const invalid = allowed.find((tool) => !exposed.has(tool));
  if (invalid) return `Skill 请求了 Janet 不支持的工具：${invalid}`;
  if (new Set(allowed).size !== allowed.length) return "Skill 的 allowed-tools 包含重复工具";
  if (allowed.length > MAX_ALLOWED_TOOLS) return `Skill 一次申请了 ${allowed.length} 个工具，超过最小权限上限 ${MAX_ALLOWED_TOOLS}`;
  return null;
}

export function skillGeneratorSystemPrompt(allowedTools: string): string {
  return `You create concise Janet Skill packages compatible with Codex-style SKILL.md. Return ONLY one SKILL.md document, no explanation and no code fence. The frontmatter must contain name, description, and allowed-tools as an inline YAML list. Use a short lowercase-hyphen name. Use only these Janet tools: [${allowedTools}]. Apply least privilege: default to allowed-tools: []. Add a tool only when the user's requirement explicitly asks the Skill to access or change external state. Do not grant tools merely because they might be useful. A meeting-notes or text-formatting Skill supplied with text requires no tools. Never include file_move, schedule_create, memory, web_search, or get_weather unless the requirement explicitly requests that exact kind of operation. Use at most 4 tools. Do not include scripts, shell commands, API keys, URLs requiring authentication, or claims that a tool is available when it is not. Keep the body under 180 lines, imperative, and include explicit safety/confirmation guidance for any write-capable tool.`;
}

export async function generateSkillDraft(requirement: string): Promise<string> {
  const request = requirement.trim();
  if (request.length < 4) throw new Error("请至少描述四个字的 Skill 目标");

  const settings = useSettingsStore.getState();
  const route = settings.safeRoute;
  const config = settings.apiConfigs[route.provider]
    || (route.provider === settings.activeProvider ? settings.getActiveConfig() : null);
  if (!config || (config.provider !== "ollama" && !config.apiKey)) {
    throw new Error("请先在 API 设置中配置当前安全模型的 API Key");
  }

  const allowedTools = getRuntimeToolDefinitions("chat").map((tool) => tool.function.name).join(", ");
  const client = new AIAPIClient(config);
  const response = await client.chatComplete({
    model: route.model,
    temperature: 0.2,
    max_tokens: 1_500,
    stream: false,
    messages: [
      {
        role: "system",
        content: skillGeneratorSystemPrompt(allowedTools),
      },
      { role: "user", content: `Create a reusable Skill for this requirement:\n${request}` },
    ],
  });
  const draft = unwrapMarkdownFence(response);
  const issue = validateGeneratedSkillDraft(draft);
  if (issue) throw new Error(`生成的 Skill 未通过审查：${issue}`);
  return draft;
}
