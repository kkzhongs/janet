import { appDataDir, join } from "@tauri-apps/api/path";
import { exists, mkdir, readDir, readFile, remove, stat, writeFile } from "@tauri-apps/plugin-fs";
import type { VoiceConfig } from "./voiceService";

const CACHE_DIRECTORY = "voice-cache";
const CACHE_FORMAT_VERSION = "voice-cache-v1";
const MAX_CACHE_FILES = 80;
const MAX_CACHE_BYTES = 256 * 1024 * 1024;

async function cacheDirectory() {
  return join(await appDataDir(), CACHE_DIRECTORY);
}

async function cachePath(key: string) {
  return join(await cacheDirectory(), `${key}.wav`);
}

export async function createVoiceCacheKey(text: string, config: VoiceConfig) {
  const source = JSON.stringify({
    version: CACHE_FORMAT_VERSION,
    text,
    rootDir: config.rootDir,
    refAudio: config.refAudio,
    promptText: config.promptText,
    promptLang: config.promptLang,
    speed: config.speed,
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function loadVoiceCache(key: string): Promise<Blob | undefined> {
  try {
    const filePath = await cachePath(key);
    if (!(await exists(filePath))) return undefined;
    const bytes = await readFile(filePath);
    return bytes.byteLength > 0 ? new Blob([bytes], { type: "audio/wav" }) : undefined;
  } catch {
    // A cache miss must never prevent a normal synthesis request.
    return undefined;
  }
}

export async function saveVoiceCache(key: string, blob: Blob) {
  try {
    const directory = await cacheDirectory();
    if (!(await exists(directory))) await mkdir(directory, { recursive: true });
    await writeFile(await cachePath(key), new Uint8Array(await blob.arrayBuffer()));
    void pruneVoiceCache();
  } catch {
    // Caching is an optimization. Playback should continue even if disk I/O fails.
  }
}

export async function clearVoiceCache() {
  try {
    const directory = await cacheDirectory();
    if (!(await exists(directory))) return 0;
    const entries = await readDir(directory);
    const files = entries.filter((entry) => entry.isFile && entry.name.endsWith(".wav"));
    await Promise.all(files.map(async (entry) => remove(await join(directory, entry.name))));
    return files.length;
  } catch {
    return 0;
  }
}

async function pruneVoiceCache() {
  try {
    const directory = await cacheDirectory();
    const entries = await readDir(directory);
    const files = await Promise.all(entries
      .filter((entry) => entry.isFile && entry.name.endsWith(".wav"))
      .map(async (entry) => {
        const path = await join(directory, entry.name);
        const info = await stat(path);
        return { path, size: info.size, modified: info.mtime?.getTime() ?? 0 };
      }));

    let totalBytes = files.reduce((total, file) => total + file.size, 0);
    let remainingFiles = files.length;
    for (const file of files.sort((left, right) => left.modified - right.modified)) {
      if (remainingFiles <= MAX_CACHE_FILES && totalBytes <= MAX_CACHE_BYTES) break;
      await remove(file.path);
      totalBytes -= file.size;
      remainingFiles -= 1;
    }
  } catch {
    // Retention is best effort; cache entries remain safe to use if it cannot run.
  }
}
