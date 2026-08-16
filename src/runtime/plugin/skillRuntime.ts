import { useSkillStore } from "@/stores/skillStore";
import { inspectExternalPluginPackage, listEnabledPluginSkills, pluginEmbeddedSkillToRuntimeSkill, verifyLocalPluginIntegrity, verifyPluginSignature } from "./packageRepository";

/**
 * Keeps the installed Skill list aligned with enabled Plugin packages.
 * Plugin scripts, MCP servers, and UI declarations remain inactive here.
 */
export async function syncPluginSkillsToRuntime(): Promise<number> {
  const embedded = await listEnabledPluginSkills();
  const verified = await Promise.all(embedded.map(async (item) => ({
    item,
    integrity: await verifyLocalPluginIntegrity(item.plugin),
    signature: await inspectExternalPluginPackage(item.plugin.path).then(verifyPluginSignature).catch(() => ({ state: "invalid" as const })),
  })));
  const runnable = verified
    .filter(({ integrity, signature }) => integrity.state !== "modified" && integrity.state !== "error" && !["invalid", "unsupported", "valid-untrusted"].includes(signature.state))
    .map(({ item }) => item);
  useSkillStore.getState().replacePluginPackageSkills(
    runnable.map(pluginEmbeddedSkillToRuntimeSkill),
  );
  return runnable.length;
}
