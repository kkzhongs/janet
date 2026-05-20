import { fetch } from "@tauri-apps/plugin-http";
import { writeFile, readDir, exists, mkdir } from "@tauri-apps/plugin-fs";
import { appDataDir, join } from "@tauri-apps/api/path";
import { getDb } from "@/services/db";

const IMAGE_BASE_DIR_NAME = "janet_images";

async function getImageBaseDir(): Promise<string> {
  const appData = await appDataDir();
  return join(appData, IMAGE_BASE_DIR_NAME);
}

function hashString(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(16).padStart(8, "0");
}

export async function saveImage(imageUrl: string, category: string, prompt?: string): Promise<string> {
  const baseDir = await getImageBaseDir();
  const categoryDir = await join(baseDir, category);

  const timestamp = Date.now();
  const urlHash = hashString(imageUrl);
  const fileName = `${timestamp}_${urlHash}.png`;
  const localPath = await join(categoryDir, fileName);

  const dirExists = await exists(categoryDir);
  if (!dirExists) {
    await mkdir(categoryDir, { recursive: true });
  }

  const response = await fetch(imageUrl);
  if (!response.ok) {
    throw new Error(`Failed to download image: ${response.status}`);
  }
  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  await writeFile(localPath, bytes);

  const db = await getDb();
  await db.execute(
    `INSERT INTO generated_images (original_url, local_path, category, prompt, created_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [imageUrl, localPath, category, prompt || null, timestamp]
  );

  return localPath;
}

export async function getImageByCategory(category: string): Promise<string | null> {
  const baseDir = await getImageBaseDir();
  const categoryDir = await join(baseDir, category);

  const dirExists = await exists(categoryDir);
  if (!dirExists) return null;

  const entries = await readDir(categoryDir);
  const files = entries.filter((e) => e.isFile && e.name.endsWith(".png"));
  if (files.length === 0) return null;

  const randomIndex = Math.floor(Math.random() * files.length);
  return join(categoryDir, files[randomIndex].name);
}

export async function getImageCount(category: string): Promise<number> {
  const baseDir = await getImageBaseDir();
  const categoryDir = await join(baseDir, category);

  const dirExists = await exists(categoryDir);
  if (!dirExists) return 0;

  const entries = await readDir(categoryDir);
  return entries.filter((e) => e.isFile && e.name.endsWith(".png")).length;
}

export interface GeneratedImageRecord {
  id: number;
  original_url: string;
  local_path: string;
  category: string;
  prompt: string | null;
  created_at: number;
}

export async function getAllImagesByCategory(category: string): Promise<GeneratedImageRecord[]> {
  const db = await getDb();
  return await db.select<GeneratedImageRecord[]>(
    "SELECT * FROM generated_images WHERE category = $1 ORDER BY created_at DESC",
    [category]
  );
}

export interface NsfwBankRecord {
  id: number;
  category: string;
  local_path: string;
  prompt_hash: string;
  use_count: number;
  created_at: number;
}

export async function getNsfwBankByCategory(
  category: string,
  orderBy: "least_used" | "random" = "least_used"
): Promise<NsfwBankRecord[]> {
  const db = await getDb();
  const query =
    orderBy === "least_used"
      ? "SELECT * FROM nsfw_bank WHERE category = $1 ORDER BY use_count ASC, RANDOM()"
      : "SELECT * FROM nsfw_bank WHERE category = $1 ORDER BY RANDOM()";
  return await db.select<NsfwBankRecord[]>(query, [category]);
}

export async function insertNsfwBankRecord(record: Omit<NsfwBankRecord, "id" | "use_count" | "created_at">): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO nsfw_bank (category, local_path, prompt_hash, use_count, created_at)
     VALUES ($1, $2, $3, 0, $4)`,
    [record.category, record.local_path, record.prompt_hash, Date.now()]
  );
}

export async function incrementNsfwUseCount(id: number): Promise<void> {
  const db = await getDb();
  await db.execute("UPDATE nsfw_bank SET use_count = use_count + 1 WHERE id = $1", [id]);
}

export async function getNsfwBankCountByCategory(category: string): Promise<number> {
  const db = await getDb();
  const rows = await db.select<Array<{ count: number }>>(
    "SELECT COUNT(*) as count FROM nsfw_bank WHERE category = $1",
    [category]
  );
  return rows[0]?.count ?? 0;
}
