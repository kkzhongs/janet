import { isTauri } from "@tauri-apps/api/core";

const MOMENT_IMAGES_DIR = "moment_images";

async function getAppDataDir(): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    const { appDataDir } = await import("@tauri-apps/api/path");
    return await appDataDir();
  } catch {
    return null;
  }
}

async function ensureDir(dirPath: string): Promise<void> {
  try {
    const { exists, mkdir } = await import("@tauri-apps/plugin-fs");
    const dirExists = await exists(dirPath);
    if (!dirExists) {
      await mkdir(dirPath, { recursive: true });
    }
  } catch (e) {
    console.error("[ImageCache] 创建目录失败:", e);
  }
}

function extractFilenameFromUrl(url: string): string {
  try {
    const urlObj = new URL(url);
    const filename = urlObj.searchParams.get("filename");
    if (filename) return filename;
  } catch {}
  const parts = url.split("/");
  return parts[parts.length - 1] || `image_${Date.now()}.png`;
}

export function isComfyUITempUrl(url: string): boolean {
  return url.includes("/view?") && (url.includes("127.0.0.1") || url.includes("localhost"));
}

export function isLocalCachedPath(path: string): boolean {
  return path.includes(MOMENT_IMAGES_DIR) && !path.startsWith("http");
}

async function downloadImageWithTauriHttp(url: string): Promise<Uint8Array | null> {
  try {
    const { fetch: tauriFetch } = await import("@tauri-apps/plugin-http");
    const response = await tauriFetch(url, {
      method: "GET",
    });
    if (!response.ok) {
      console.error("[ImageCache] Tauri HTTP 下载失败:", response.status);
      return null;
    }
    const arrayBuffer = await response.arrayBuffer();
    return new Uint8Array(arrayBuffer);
  } catch (e) {
    console.error("[ImageCache] Tauri HTTP 下载异常:", e);
    return null;
  }
}

async function downloadImageWithFetch(url: string): Promise<Uint8Array | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      console.error("[ImageCache] fetch 下载失败:", response.status);
      return null;
    }
    const arrayBuffer = await response.arrayBuffer();
    return new Uint8Array(arrayBuffer);
  } catch (e) {
    console.error("[ImageCache] fetch 下载异常:", e);
    return null;
  }
}

export async function cacheImageFromComfyUI(
  comfyuiUrl: string,
  momentId: string
): Promise<string> {
  if (!isTauri()) return comfyuiUrl;

  try {
    const appDataDir = await getAppDataDir();
    if (!appDataDir) return comfyuiUrl;

    const originalFilename = extractFilenameFromUrl(comfyuiUrl);
    const ext = originalFilename.includes(".") ? originalFilename.split(".").pop() : "png";
    const cachedFilename = `${momentId}_${Date.now()}.${ext}`;
    const sep = appDataDir.includes("\\") ? "\\" : "/";
    const imagesDir = appDataDir.endsWith(sep) ? `${appDataDir}${MOMENT_IMAGES_DIR}` : `${appDataDir}${sep}${MOMENT_IMAGES_DIR}`;
    const cachedPath = `${imagesDir}${sep}${cachedFilename}`;

    await ensureDir(imagesDir);

    // 先检查 ComfyUI URL 是否可访问
    let data = await downloadImageWithTauriHttp(comfyuiUrl);
    if (!data) {
      data = await downloadImageWithFetch(comfyuiUrl);
    }
    if (!data) {
      console.error("[ImageCache] 所有下载方式都失败，返回原始 URL");
      return comfyuiUrl;
    }

    // 验证数据是否为空
    if (data.length === 0) {
      console.error("[ImageCache] 下载的数据为空");
      return comfyuiUrl;
    }

    const { writeFile } = await import("@tauri-apps/plugin-fs");
    await writeFile(cachedPath, data);

    // 验证文件是否写入成功
    const { exists } = await import("@tauri-apps/plugin-fs");
    const fileExists = await exists(cachedPath);
    if (!fileExists) {
      console.error("[ImageCache] 文件写入后不存在:", cachedPath);
      return comfyuiUrl;
    }

    console.log("[ImageCache] 图片已缓存到:", cachedPath);
    return cachedPath;
  } catch (e) {
    console.error("[ImageCache] 缓存图片失败:", e);
    return comfyuiUrl;
  }
}
