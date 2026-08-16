import { loadMcpServers, refreshMcpToolRegistry, saveMcpServers } from "@/runtime/mcp";
import { inspectExternalPluginPackage, pluginMcpDeclarationToConfig, verifyLocalPluginIntegrity, verifyPluginSignature, type LocalPluginPackage, type PluginMcpDeclaration } from "./packageRepository";

/**
 * Explicitly adds one reviewed Plugin MCP declaration to Janet's existing MCP
 * registry and discovers its allowlisted tools. Plugin install/enable never
 * calls this function automatically.
 */
export async function activatePluginMcp(
  plugin: LocalPluginPackage,
  declaration: PluginMcpDeclaration,
): Promise<string[]> {
  const integrity = await verifyLocalPluginIntegrity(plugin);
  if (integrity.state === "modified" || integrity.state === "error") throw new Error("Plugin 完整性异常，已阻止启动其 MCP");
  const signature = await verifyPluginSignature(await inspectExternalPluginPackage(plugin.path));
  if (["invalid", "unsupported", "valid-untrusted"].includes(signature.state)) throw new Error(signature.message || "Plugin 作者签名未通过信任验证");
  const config = pluginMcpDeclarationToConfig(plugin, declaration);
  const previous = await loadMcpServers();
  const next = [...previous.filter((server) => server.id !== config.id), config];
  await saveMcpServers(next);
  try {
    return await refreshMcpToolRegistry();
  } catch (error) {
    await saveMcpServers(previous);
    await refreshMcpToolRegistry().catch(() => undefined);
    throw error;
  }
}
