import { appDataDir, join } from "@tauri-apps/api/path";
import { invoke } from "@tauri-apps/api/core";
import { fetch as nativeFetch } from "@tauri-apps/plugin-http";
import { exists, mkdir, readTextFile, remove, writeFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { inspectExternalPluginPackage, verifyPluginSignature, type PluginPackageReview, type PluginSignatureStatus } from "./packageRepository";
import { loadPluginRemoteGitHubToken } from "@/services/credentialStore";

export interface RemotePluginFile { path: string; url: string; sha256: string; bytes: number; }
export interface RemotePluginRelease { id: string; version: string; files: RemotePluginFile[]; }
export interface RemotePluginRegistry {
  schema: "janet-plugin-registry-v1";
  sourceId: string;
  name: string;
  updatedAt?: string;
  plugins: RemotePluginRelease[];
  signature: { algorithm: string; keyId: string; publicKey: string; value: string };
}
export interface RemoteSourceSignature extends PluginSignatureStatus { sourceId?: string; }
export interface RemoteSourceReview { url: string; registry: RemotePluginRegistry; signature: RemoteSourceSignature; }
export interface RemotePluginCandidate { source: RemoteSourceReview; release: RemotePluginRelease; sourcePath: string; review: PluginPackageReview; }

interface Trust { publicKey: string; fingerprint: string; trustedAt: number; url: string; }
const ROOT = "janet-plugin-remote";
const TRUST = "trusted-sources.json";
const MAX_FILES = 200;
const MAX_BYTES = 5 * 1024 * 1024;
const FETCH_ATTEMPTS = 3;
async function root() { return join(await appDataDir(), ROOT); }
async function trustPath() { return join(await root(), TRUST); }
function safeId(value: string) { return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 64; }
function safePath(value: string) { return value.length > 0 && value.length < 240 && !value.startsWith("/") && !value.split("/").some((part) => !part || part === "." || part === ".."); }
function https(url: string) { try { return new URL(url).protocol === "https:"; } catch { return false; } }
function sourceKey(sourceId: string, keyId: string) { return `${sourceId}:${keyId}`; }
function isGitHubDownloadHost(url: string) {
  try { return ["api.github.com", "raw.githubusercontent.com", "github.com"].includes(new URL(url).hostname.toLowerCase()); }
  catch { return false; }
}
function githubContentsApiUrl(rawUrl: string) {
  const parsed = new URL(rawUrl);
  if (parsed.hostname.toLowerCase() !== "raw.githubusercontent.com") return null;
  const [owner, repo, ref, ...path] = parsed.pathname.split("/").filter(Boolean);
  if (!owner || !repo || !ref || !path.length) return null;
  const endpoint = new URL(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path.map(encodeURIComponent).join("/")}`);
  endpoint.searchParams.set("ref", ref);
  return endpoint.toString();
}

/**
 * GitHub credentials are fetched from the OS vault only for GitHub hosts.
 * A registry controls its own artifact URLs, so never forward this token to
 * arbitrary HTTPS URLs declared by a registry.
 */
async function fetchRemoteFile(url: string) {
  const headers: Record<string, string> = {};
  if (isGitHubDownloadHost(url)) {
    const token = await loadPluginRemoteGitHubToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
      // Private GitHub raw URLs sometimes reset in the Windows native HTTP
      // stack. The Contents endpoint is the documented authenticated route;
      // it returns the same bytes when this media type is requested.
      const contentsApi = githubContentsApiUrl(url);
      if (contentsApi) {
        headers.Accept = "application/vnd.github.raw+json";
        headers["X-GitHub-Api-Version"] = "2022-11-28";
        url = contentsApi;
      }
    }
  }
  let lastError: unknown;
  // Artifact downloads are read-only and hash-checked below. Retrying a
  // transient native HTTP failure therefore cannot duplicate an action or
  // weaken the registry/author trust boundaries.
  for (let attempt = 1; attempt <= FETCH_ATTEMPTS; attempt += 1) {
    try {
      return await nativeFetch(url, Object.keys(headers).length ? { headers } : undefined);
    } catch (error) {
      lastError = error;
      if (attempt < FETCH_ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, attempt * 350));
    }
  }
  const message = lastError instanceof Error ? lastError.message : String(lastError || "unknown error");
  throw new Error(`远程下载失败（已重试 ${FETCH_ATTEMPTS} 次）：${message}`);
}

async function loadTrust(): Promise<Record<string, Trust>> {
  const path = await trustPath();
  if (!await exists(path)) return {};
  try { return JSON.parse(await readTextFile(path)) as Record<string, Trust>; } catch { return {}; }
}
async function saveTrust(value: Record<string, Trust>) { await mkdir(await root(), { recursive: true }); await writeTextFile(await trustPath(), JSON.stringify(value, null, 2)); }
function asRegistry(value: unknown): RemotePluginRegistry {
  const r = value as Partial<RemotePluginRegistry>;
  if (!r || r.schema !== "janet-plugin-registry-v1" || !safeId(r.sourceId || "") || typeof r.name !== "string" || !Array.isArray(r.plugins) || !r.signature) throw new Error("远程仓库索引格式无效");
  for (const item of r.plugins) {
    if (!safeId(item.id || "") || typeof item.version !== "string" || !Array.isArray(item.files) || item.files.length === 0 || item.files.length > MAX_FILES) throw new Error("远程仓库包含无效的插件条目");
    for (const file of item.files) if (!safePath(file.path) || !https(file.url) || !/^[a-f0-9]{64}$/i.test(file.sha256) || !Number.isInteger(file.bytes) || file.bytes < 0 || file.bytes > MAX_BYTES) throw new Error("远程仓库包含不安全的文件声明");
  }
  return r as RemotePluginRegistry;
}
async function sha256(buffer: ArrayBuffer) { return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", buffer))).map((b) => b.toString(16).padStart(2, "0")).join(""); }

/** Fetches an HTTPS registry, but does not trust it or download Plugin code. */
export async function inspectRemotePluginSource(url: string): Promise<RemoteSourceReview> {
  if (!https(url)) throw new Error("远程仓库必须使用 HTTPS 索引地址");
  const response = await fetchRemoteFile(url);
  if (!response.ok) throw new Error(`无法读取远程仓库（HTTP ${response.status}）`);
  const raw = await response.text();
  if (raw.length > 512_000) throw new Error("远程仓库索引超过 512 KB 上限");
  const registry = asRegistry(JSON.parse(raw));
  const native = await invoke<{ state: "valid" | "invalid" | "unsigned" | "unsupported"; keyId?: string; fingerprint?: string; publicKey?: string; message?: string }>("verify_plugin_registry_signature", { registryJson: raw });
  const trusted = native.state === "valid" && native.keyId && native.publicKey && (await loadTrust())[sourceKey(registry.sourceId, native.keyId)]?.publicKey === native.publicKey;
  return { url, registry, signature: { ...native, sourceId: registry.sourceId, state: native.state === "valid" ? (trusted ? "trusted" : "valid-untrusted") : native.state } };
}

/** First-use source trust is a separate user action from trusting a Plugin author. */
export async function trustRemotePluginSource(source: RemoteSourceReview): Promise<RemoteSourceReview> {
  const sig = source.signature;
  if (sig.state !== "valid-untrusted" && sig.state !== "trusted" || !sig.keyId || !sig.publicKey || !sig.fingerprint) throw new Error(sig.message || "只有有效签名的远程仓库可被信任");
  const trusts = await loadTrust();
  trusts[sourceKey(source.registry.sourceId, sig.keyId)] = { publicKey: sig.publicKey, fingerprint: sig.fingerprint, trustedAt: Date.now(), url: source.url };
  await saveTrust(trusts);
  return { ...source, signature: { ...sig, state: "trusted" } };
}

/** Downloads listed bytes only after the source signer has been trusted. */
export async function downloadRemotePluginCandidate(source: RemoteSourceReview, release: RemotePluginRelease): Promise<RemotePluginCandidate> {
  if (source.signature.state !== "trusted") throw new Error("请先信任远程仓库的签名密钥");
  const total = release.files.reduce((sum, file) => sum + file.bytes, 0);
  if (total > MAX_BYTES) throw new Error("远程插件超过 5 MB 上限");
  const destination = await join(await root(), "staged", `${release.id}-${Date.now()}`);
  await mkdir(destination, { recursive: true });
  try {
    for (const file of release.files) {
      const response = await fetchRemoteFile(file.url);
      if (!response.ok) throw new Error(`无法下载 ${file.path}（HTTP ${response.status}）`);
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength !== file.bytes || await sha256(bytes) !== file.sha256.toLowerCase()) throw new Error(`文件哈希不匹配：${file.path}`);
      const target = await join(destination, ...file.path.split("/"));
      const parent = target.replace(/[\\/][^\\/]+$/, "");
      await mkdir(parent, { recursive: true });
      await writeFile(target, new Uint8Array(bytes));
    }
    const review = await inspectExternalPluginPackage(destination);
    review.signature = await verifyPluginSignature(review);
    if (review.signature.state === "invalid" || review.signature.state === "unsupported") throw new Error(review.signature.message || "下载的插件作者签名无效");
    return { source, release, sourcePath: destination, review };
  } catch (error) { await remove(destination, { recursive: true }).catch(() => undefined); throw error; }
}
