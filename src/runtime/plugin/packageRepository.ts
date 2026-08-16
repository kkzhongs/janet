import { appDataDir, join } from "@tauri-apps/api/path";
import { invoke } from "@tauri-apps/api/core";
import { exists, mkdir, readDir, readFile, readTextFile, remove, writeTextFile } from "@tauri-apps/plugin-fs";
import { localPackageToRuntimeSkill, parseSkillPackage, type LocalSkillPackage } from "@/runtime/skill/packageRepository";
import type { Skill } from "@/stores/skillStore";
import type { McpServerConfig } from "@/runtime/mcp";

export type PluginManifestKind = "codex" | "janet";

export interface PluginPackageReview {
  sourcePath: string;
  manifestPath: string;
  manifestJson: string;
  files: Array<{ path: string; bytes: number }>;
  scriptPaths: string[];
  executablePaths: string[];
  totalBytes: number;
  /** Filled locally after byte-level author-signature verification. */
  signature?: PluginSignatureStatus;
}

export interface PluginUpdateReview {
  current: LocalPluginPackage;
  candidate: LocalPluginPackage;
  addedFiles: string[];
  removedFiles: string[];
  changedFiles: string[];
  addedPermissions: string[];
  removedPermissions: string[];
  signature: PluginSignatureStatus;
}

export interface LocalPluginPackage {
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  path: string;
  manifestKind: PluginManifestKind;
  enabled: boolean;
  declaredSkills: string[];
  hasMcp: boolean;
  hasUi: boolean;
  declaredPermissions: string[];
  hasScripts: boolean;
  mcpDeclarations: PluginMcpDeclaration[];
  uiDeclarations: PluginUiDeclaration[];
}

/** A Plugin-provided stdio MCP declaration. It remains inert until user approval. */
export interface PluginMcpDeclaration {
  id: string;
  name: string;
  command: string;
  args: string[];
  risk: "read" | "write";
  allowedTools: string[];
}

/** A host-rendered shortcut. Plugins provide data only; Janet owns the UI. */
export interface PluginUiDeclaration {
  id: string;
  title: string;
  description?: string;
  skillId: string;
  prompt: string;
}

export interface PluginEmbeddedSkill {
  plugin: LocalPluginPackage;
  skill: LocalSkillPackage;
}

export interface PluginIntegrityStatus {
  state: "verified" | "modified" | "untracked" | "error";
  changed: string[];
  missing: string[];
  unexpected: string[];
  checkedAt: number;
  message?: string;
}

/**
 * A Plugin signature is deliberately separate from its capability declaration:
 * validity proves that the reviewed bytes came from the holder of a key;
 * "trusted" additionally means that the user has approved that key for this
 * exact Plugin id on this device.
 */
export interface PluginSignatureStatus {
  state: "unsigned" | "valid-untrusted" | "trusted" | "invalid" | "unsupported";
  keyId?: string;
  fingerprint?: string;
  publicKey?: string;
  message?: string;
}

interface PluginIntegrityRecord {
  algorithm: "sha256";
  files: Record<string, string>;
  recordedAt: number;
}

interface PluginTrustRecord {
  publicKey: string;
  fingerprint: string;
  trustedAt: number;
}

type PluginIndex = Record<string, { enabled: boolean }>;
const ROOT_NAME = "janet-plugins";
const INDEX_NAME = "plugin-index.json";
const INTEGRITY_NAME = "plugin-integrity.json";
const TRUST_NAME = "plugin-trust.json";

/**
 * Plugin manifests request permissions; they do not receive Janet tools merely
 * by naming them in an embedded SKILL.md. Unknown tool names are denied until
 * Janet adds an explicit permission contract for them.
 */
const PLUGIN_TOOL_PERMISSION: Record<string, string> = {
  list_dir: "workspace.read",
  read_file: "workspace.read",
  file_search: "workspace.read",
  write_draft: "workspace.write",
  file_move: "workspace.write",
  file_copy: "workspace.write",
  dir_create: "workspace.write",
  file_delete: "workspace.delete",
  dir_delete: "workspace.delete",
  create_schedule: "schedule.write",
  create_daily_report: "workspace.write",
  memory: "memory.write",
  session_search: "memory.read",
  search_web: "network.read",
  get_weather: "network.read",
  system_info: "system.read",
  system_uptime: "system.read",
  screen_size: "system.read",
};

async function root(): Promise<string> { return join(await appDataDir(), ROOT_NAME); }
async function indexPath(): Promise<string> { return join(await root(), INDEX_NAME); }
async function integrityPath(): Promise<string> { return join(await root(), INTEGRITY_NAME); }
async function trustPath(): Promise<string> { return join(await root(), TRUST_NAME); }

function validId(value: string): boolean { return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 64; }
function stringList(value: unknown): string[] { return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0) : []; }

function parseMcpDeclarations(value: unknown): PluginMcpDeclaration[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((candidate) => {
    if (!candidate || typeof candidate !== "object") return [];
    const item = candidate as Record<string, unknown>;
    const id = typeof item.id === "string" ? item.id.trim() : "";
    const command = typeof item.command === "string" ? item.command.trim() : "";
    if (!validId(id) || !command) return [];
    return [{
      id,
      name: typeof item.name === "string" && item.name.trim() ? item.name.trim() : id,
      command,
      args: stringList(item.args),
      risk: item.risk === "write" ? "write" : "read",
      allowedTools: stringList(item.allowedTools),
    }];
  });
}

function declaredSkillId(path: string): string {
  const normalized = path.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  const parts = normalized.split("/");
  return parts[parts.length - 1] || "";
}

function parseUiDeclarations(value: unknown, declaredSkills: string[]): PluginUiDeclaration[] {
  if (!Array.isArray(value)) return [];
  const skillIds = new Set(declaredSkills.map(declaredSkillId).filter(validId));
  return value.flatMap((candidate) => {
    if (!candidate || typeof candidate !== "object") return [];
    const item = candidate as Record<string, unknown>;
    const id = typeof item.id === "string" ? item.id.trim() : "";
    const skillId = typeof item.skill === "string" ? item.skill.trim() : "";
    const prompt = typeof item.prompt === "string" ? item.prompt.trim() : "";
    const title = typeof item.title === "string" ? item.title.trim() : "";
    if (!validId(id) || !skillIds.has(skillId) || !title || title.length > 120 || !prompt || prompt.length > 2000) return [];
    const description = typeof item.description === "string" && item.description.trim()
      ? item.description.trim().slice(0, 400)
      : undefined;
    return [{ id, title, description, skillId, prompt }];
  });
}

function parseManifest(path: string, raw: string, kind: PluginManifestKind, index: PluginIndex): LocalPluginPackage {
  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(raw) as Record<string, unknown>; } catch { throw new Error("plugin.json 不是有效 JSON"); }
  const id = typeof parsed.name === "string" ? parsed.name.trim() : "";
  if (!validId(id)) throw new Error("Plugin name 只能使用小写字母、数字和连字符");
  const capabilities = parsed.capabilities && typeof parsed.capabilities === "object" ? parsed.capabilities as Record<string, unknown> : {};
  const declaredSkills = stringList(parsed.skills).concat(stringList(capabilities.skills));
  const mcpDeclarations = parseMcpDeclarations(parsed.mcpServers).concat(parseMcpDeclarations(capabilities.mcp));
  const uiDeclarations = parseUiDeclarations(parsed.ui, declaredSkills).concat(parseUiDeclarations(capabilities.ui, declaredSkills));
  return {
    id,
    name: typeof parsed.displayName === "string" ? parsed.displayName : id,
    version: typeof parsed.version === "string" ? parsed.version : "0.1.0",
    description: typeof parsed.description === "string" ? parsed.description : "未提供说明。",
    author: typeof parsed.author === "string" ? parsed.author : undefined,
    path,
    manifestKind: kind,
    enabled: index[id]?.enabled !== false,
    declaredSkills,
    hasMcp: Boolean(parsed.mcpServers || parsed.mcp || capabilities.mcp),
    hasUi: uiDeclarations.length > 0,
    declaredPermissions: stringList(parsed.permissions).concat(stringList(capabilities.permissions)),
    hasScripts: Boolean(parsed.scripts || capabilities.scripts),
    mcpDeclarations,
    uiDeclarations,
  };
}

async function loadIndex(): Promise<PluginIndex> {
  const path = await indexPath();
  if (!await exists(path)) return {};
  try { return JSON.parse(await readTextFile(path)) as PluginIndex; } catch { return {}; }
}
async function saveIndex(index: PluginIndex): Promise<void> { await writeTextFile(await indexPath(), JSON.stringify(index, null, 2)); }

async function loadIntegrityIndex(): Promise<Record<string, PluginIntegrityRecord>> {
  const path = await integrityPath();
  if (!await exists(path)) return {};
  try { return JSON.parse(await readTextFile(path)) as Record<string, PluginIntegrityRecord>; } catch { return {}; }
}
async function saveIntegrityIndex(index: Record<string, PluginIntegrityRecord>): Promise<void> {
  await writeTextFile(await integrityPath(), JSON.stringify(index, null, 2));
}

async function loadTrustIndex(): Promise<Record<string, PluginTrustRecord>> {
  const path = await trustPath();
  if (!await exists(path)) return {};
  try { return JSON.parse(await readTextFile(path)) as Record<string, PluginTrustRecord>; } catch { return {}; }
}
async function saveTrustIndex(index: Record<string, PluginTrustRecord>): Promise<void> {
  await writeTextFile(await trustPath(), JSON.stringify(index, null, 2));
}

function bytesToHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function hashPluginFile(plugin: LocalPluginPackage, relativePath: string): Promise<string> {
  const target = await join(plugin.path, ...relativePath.split("/"));
  return bytesToHex(await crypto.subtle.digest("SHA-256", await readFile(target)));
}

function signatureTrustKey(pluginId: string, keyId: string): string { return `${pluginId}:${keyId}`; }

interface NativePluginSignatureVerification {
  state: "unsigned" | "valid" | "invalid" | "unsupported";
  keyId?: string;
  fingerprint?: string;
  publicKey?: string;
  message?: string;
}

/**
 * Verifies an optional Ed25519 signature in the Rust host, rather than
 * WebView. This keeps verification independent from the installed WebView2
 * version and ensures the same result on every supported desktop runtime.
 */
export async function verifyPluginSignature(review: PluginPackageReview): Promise<PluginSignatureStatus> {
  const native = await invoke<NativePluginSignatureVerification>("verify_plugin_signature", { sourcePath: review.sourcePath });
  if (native.state !== "valid") return {
    state: native.state,
    keyId: native.keyId,
    fingerprint: native.fingerprint,
    publicKey: native.publicKey,
    message: native.message,
  };
  try {
    const plugin = parsePluginReview(review);
    const trusted = (await loadTrustIndex())[signatureTrustKey(plugin.id, native.keyId!)];
    if (!trusted || trusted.publicKey !== native.publicKey) return { ...native, state: "valid-untrusted", message: "签名有效，但此作者密钥尚未被信任" };
    return { ...native, state: "trusted" };
  } catch (error) {
    return { state: "invalid", keyId: native.keyId, fingerprint: native.fingerprint, publicKey: native.publicKey, message: error instanceof Error ? error.message : "无法读取本地信任库" };
  }
}

/** Explicit first-use trust. The UI must show the verified fingerprint before calling this. */
export async function trustPluginSigner(review: PluginPackageReview): Promise<PluginSignatureStatus> {
  const status = await verifyPluginSignature(review);
  if (status.state !== "valid-untrusted" && status.state !== "trusted") throw new Error(status.message || "只有有效签名可以被信任");
  const plugin = parsePluginReview(review);
  const index = await loadTrustIndex();
  index[signatureTrustKey(plugin.id, status.keyId!)] = { publicKey: status.publicKey!, fingerprint: status.fingerprint!, trustedAt: Date.now() };
  await saveTrustIndex(index);
  return { ...status, state: "trusted" };
}

export async function inspectExternalPluginPackage(sourcePath: string): Promise<PluginPackageReview> {
  return invoke<PluginPackageReview>("inspect_plugin_package", { sourcePath });
}

export function parsePluginReview(review: PluginPackageReview): LocalPluginPackage {
  const kind: PluginManifestKind = review.manifestPath.startsWith(".codex-plugin/") ? "codex" : "janet";
  return parseManifest(review.sourcePath, review.manifestJson, kind, {});
}

/** Computes the explicit update diff before any installed Plugin files are replaced. */
export async function inspectPluginUpdate(plugin: LocalPluginPackage, sourcePath: string): Promise<PluginUpdateReview> {
  const review = await inspectExternalPluginPackage(sourcePath);
  const candidate = parsePluginReview(review);
  if (candidate.id !== plugin.id) throw new Error("更新包的 Plugin 标识与当前安装项不一致");
  const current = await inspectExternalPluginPackage(plugin.path);
  const currentFiles = new Map(current.files.map((file) => [file.path, file.bytes]));
  const candidateFiles = new Map(review.files.map((file) => [file.path, file.bytes]));
  return {
    current: plugin,
    candidate: { ...candidate, path: plugin.path, enabled: plugin.enabled },
    addedFiles: [...candidateFiles.keys()].filter((path) => !currentFiles.has(path)),
    removedFiles: [...currentFiles.keys()].filter((path) => !candidateFiles.has(path)),
    changedFiles: [...candidateFiles.entries()].filter(([path, bytes]) => currentFiles.has(path) && currentFiles.get(path) !== bytes).map(([path]) => path),
    addedPermissions: candidate.declaredPermissions.filter((permission) => !plugin.declaredPermissions.includes(permission)),
    removedPermissions: plugin.declaredPermissions.filter((permission) => !candidate.declaredPermissions.includes(permission)),
    signature: await verifyPluginSignature(review),
  };
}

export async function listLocalPluginPackages(): Promise<LocalPluginPackage[]> {
  const pluginRoot = await root();
  if (!await exists(pluginRoot)) await mkdir(pluginRoot, { recursive: true });
  const index = await loadIndex();
  const entries = await readDir(pluginRoot);
  const packages = await Promise.all(entries.filter((entry) => entry.isDirectory).map(async (entry) => {
    const packagePath = await join(pluginRoot, entry.name);
    const codex = await join(packagePath, ".codex-plugin", "plugin.json");
    const janet = await join(packagePath, ".janet-plugin", "plugin.json");
    const manifestPath = await exists(codex) ? codex : await exists(janet) ? janet : null;
    if (!manifestPath) return null;
    return parseManifest(packagePath, await readTextFile(manifestPath), manifestPath === codex ? "codex" : "janet", index);
  }));
  return packages.filter((item): item is LocalPluginPackage => item !== null).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Projects only enabled Plugin-contained SKILL.md files into Janet's existing
 * Skill runtime. A declared path is accepted only when it resolves to a local
 * folder inside the installed Plugin and actually contains SKILL.md.
 */
export async function listEnabledPluginSkills(): Promise<PluginEmbeddedSkill[]> {
  const plugins = (await listLocalPluginPackages()).filter((plugin) => plugin.enabled);
  const embedded = await Promise.all(plugins.flatMap((plugin) => plugin.declaredSkills.map(async (declaredPath) => {
    const normalized = declaredPath.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    if (!normalized || normalized.split("/").some((part) => part === "..")) return null;
    const directory = await join(plugin.path, normalized);
    const skillFile = await join(directory, "SKILL.md");
    if (!await exists(skillFile)) return null;
    return { plugin, skill: parseSkillPackage(directory, await readTextFile(skillFile)) };
  })));
  return embedded.filter((item): item is PluginEmbeddedSkill => item !== null);
}

/** Returns the intersection of a Plugin Skill's request and reviewed manifest permissions. */
export function allowedPluginSkillTools(plugin: LocalPluginPackage, requestedTools: string[]): string[] {
  const granted = new Set(plugin.declaredPermissions.map((permission) => permission.trim().toLowerCase()));
  return requestedTools.filter((tool) => {
    const permission = PLUGIN_TOOL_PERMISSION[tool];
    return Boolean(permission && granted.has(permission));
  });
}

/** Converts a reviewed Plugin Skill to a normal Janet runtime Skill. */
export function pluginEmbeddedSkillToRuntimeSkill(item: PluginEmbeddedSkill): Skill {
  const base = localPackageToRuntimeSkill(item.skill);
  return {
    ...base,
    id: `plugin-${item.plugin.id}-${item.skill.id}`,
    name: `${item.plugin.name} · ${item.skill.name}`,
    installed: item.plugin.enabled && item.skill.enabled,
    category: `Plugin · ${item.plugin.name}`,
    version: item.plugin.version,
    author: item.plugin.author || item.plugin.name,
    source: "plugin-package",
    tools: allowedPluginSkillTools(item.plugin, base.tools),
  };
}

/** Prefixes the MCP id so a Plugin cannot overwrite a user-configured server. */
export function pluginMcpDeclarationToConfig(plugin: LocalPluginPackage, declaration: PluginMcpDeclaration): McpServerConfig {
  const args = declaration.args.map((arg) => {
    const normalized = arg.replace(/\\/g, "/").replace(/^\.\//, "");
    if (/^(scripts|server|bin)\//.test(normalized) && !normalized.split("/").includes("..")) {
      return `${plugin.path}\\${normalized.replace(/\//g, "\\")}`;
    }
    return arg;
  });
  return {
    id: `plugin-${plugin.id}-${declaration.id}`,
    name: `${plugin.name}: ${declaration.name}`,
    command: declaration.command,
    args,
    enabled: true,
    risk: declaration.risk,
    allowedTools: declaration.allowedTools,
  };
}

export async function installExternalPluginPackage(review: PluginPackageReview): Promise<LocalPluginPackage> {
  const signature = review.signature || await verifyPluginSignature(review);
  if (signature.state === "invalid" || signature.state === "unsupported") throw new Error(signature.message || "Plugin 作者签名无法验证");
  if (signature.state === "valid-untrusted") throw new Error("作者签名有效但尚未信任；请先在审查页确认信任该密钥");
  const plugin = parsePluginReview(review);
  await invoke<string>("install_plugin_package", { sourcePath: review.sourcePath, packageId: plugin.id });
  const installed = { ...plugin, path: await join(await root(), plugin.id), enabled: true };
  await recordPluginIntegrity(installed, review.files.map((file) => file.path));
  return installed;
}

/** Replaces a Plugin only after inspectPluginUpdate has been shown and approved. */
export async function updateExternalPluginPackage(update: PluginUpdateReview, sourcePath: string): Promise<LocalPluginPackage> {
  if (update.signature.state === "invalid" || update.signature.state === "unsupported") throw new Error(update.signature.message || "更新包作者签名无法验证");
  if (update.signature.state === "valid-untrusted") throw new Error("更新包使用了尚未信任的作者密钥；请先在审查页确认信任");
  await invoke<string>("update_plugin_package", { sourcePath, packageId: update.current.id });
  await recordPluginIntegrity(update.candidate, (await inspectExternalPluginPackage(update.candidate.path)).files.map((file) => file.path));
  return update.candidate;
}

/** Records the installed file set only after the user has reviewed and installed it. */
export async function recordPluginIntegrity(plugin: LocalPluginPackage, files: string[]): Promise<void> {
  const hashes = await Promise.all(files.map(async (file) => [file, await hashPluginFile(plugin, file)] as const));
  const index = await loadIntegrityIndex();
  index[plugin.id] = { algorithm: "sha256", files: Object.fromEntries(hashes), recordedAt: Date.now() };
  await saveIntegrityIndex(index);
}

/** Recomputes the package manifest and hashes, reporting any local tampering. */
export async function verifyLocalPluginIntegrity(plugin: LocalPluginPackage): Promise<PluginIntegrityStatus> {
  const checkedAt = Date.now();
  try {
    const expected = (await loadIntegrityIndex())[plugin.id];
    if (!expected) return { state: "untracked", changed: [], missing: [], unexpected: [], checkedAt };
    const current = await inspectExternalPluginPackage(plugin.path);
    const currentFiles = new Set(current.files.map((file) => file.path));
    const expectedFiles = Object.keys(expected.files);
    const missing = expectedFiles.filter((path) => !currentFiles.has(path));
    const unexpected = [...currentFiles].filter((path) => !(path in expected.files));
    const changed = (await Promise.all(expectedFiles.filter((path) => currentFiles.has(path)).map(async (path) => (
      (await hashPluginFile(plugin, path)) === expected.files[path] ? null : path
    )))).filter((path): path is string => path !== null);
    const state = changed.length || missing.length || unexpected.length ? "modified" : "verified";
    return { state, changed, missing, unexpected, checkedAt };
  } catch (error) {
    return { state: "error", changed: [], missing: [], unexpected: [], checkedAt, message: error instanceof Error ? error.message : String(error) };
  }
}

export async function setLocalPluginEnabled(plugin: LocalPluginPackage, enabled: boolean): Promise<void> {
  const index = await loadIndex();
  index[plugin.id] = { ...index[plugin.id], enabled };
  await saveIndex(index);
}

export async function deleteLocalPluginPackage(plugin: LocalPluginPackage): Promise<void> {
  const pluginRoot = (await root()).replace(/\\/g, "/").toLowerCase();
  const target = plugin.path.replace(/\\/g, "/").toLowerCase();
  if (!target.startsWith(`${pluginRoot}/`)) throw new Error("Plugin 不在 Janet 本地仓库中");
  await remove(plugin.path, { recursive: true });
  const index = await loadIndex();
  delete index[plugin.id];
  await saveIndex(index);
  const integrity = await loadIntegrityIndex();
  delete integrity[plugin.id];
  await saveIntegrityIndex(integrity);
}
