import { useSettingsStore } from "@/stores/settingsStore";
import { getDb } from "@/services/db";

const EMBEDDING_MODEL = "text-embedding-3-small";
const EMBEDDING_DIMENSIONS = 1536;
const EMBEDDING_TIMEOUT_MS = 5000;

interface EmbeddingResponse {
  object: string;
  data: Array<{
    object: string;
    index: number;
    embedding: number[];
  }>;
  model: string;
  usage: {
    prompt_tokens: number;
    total_tokens: number;
  };
}

function getEmbeddingConfig(): { baseUrl: string; apiKey: string; provider: string } | null {
  const settings = useSettingsStore.getState();
  const apiConfigs = settings.apiConfigs;
  if (!apiConfigs || Object.keys(apiConfigs).length === 0) return null;

  const openaiConfig = apiConfigs["openai"];
  if (openaiConfig?.apiKey) {
    return {
      baseUrl: openaiConfig.baseUrl || "https://api.openai.com/v1",
      apiKey: openaiConfig.apiKey,
      provider: "openai",
    };
  }

  const deepseekConfig = apiConfigs["deepseek"];
  if (deepseekConfig?.apiKey) {
    return {
      baseUrl: deepseekConfig.baseUrl || "https://api.deepseek.com/v1",
      apiKey: deepseekConfig.apiKey,
      provider: "deepseek",
    };
  }

  const customConfig = apiConfigs["custom"];
  if (customConfig?.apiKey) {
    return {
      baseUrl: customConfig.baseUrl || "",
      apiKey: customConfig.apiKey,
      provider: "custom",
    };
  }

  return null;
}

async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs: number = EMBEDDING_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    return response;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function generateEmbedding(text: string): Promise<Float32Array | null> {
  const config = getEmbeddingConfig();
  if (!config) return null;

  try {
    const response = await fetchWithTimeout(`${config.baseUrl}/embeddings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        input: text.slice(0, 2000),
        dimensions: EMBEDDING_DIMENSIONS,
      }),
    });

    if (!response.ok) {
      console.warn(`[Embedding] API 返回 ${response.status}`);
      return null;
    }

    const data: EmbeddingResponse = await response.json();
    if (!data.data || data.data.length === 0) return null;

    return new Float32Array(data.data[0].embedding);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      console.warn("[Embedding] 请求超时，降级到 TF-IDF 检索");
    } else {
      console.warn("[Embedding] 生成失败:", error);
    }
    return null;
  }
}

export async function generateEmbeddings(texts: string[]): Promise<(Float32Array | null)[]> {
  const config = getEmbeddingConfig();
  if (!config) return texts.map(() => null);

  try {
    const response = await fetchWithTimeout(`${config.baseUrl}/embeddings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        input: texts.map((t) => t.slice(0, 2000)),
        dimensions: EMBEDDING_DIMENSIONS,
      }),
    });

    if (!response.ok) {
      console.warn(`[Embedding] 批量 API 返回 ${response.status}`);
      return texts.map(() => null);
    }

    const data: EmbeddingResponse = await response.json();
    if (!data.data) return texts.map(() => null);

    const sorted = data.data.sort((a, b) => a.index - b.index);
    return sorted.map((item) => new Float32Array(item.embedding));
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      console.warn("[Embedding] 批量请求超时，降级到 TF-IDF 检索");
    } else {
      console.warn("[Embedding] 批量生成失败:", error);
    }
    return texts.map(() => null);
  }
}

function float32ToBlob(arr: Float32Array): Uint8Array {
  const buffer = new ArrayBuffer(arr.length * 4);
  const view = new DataView(buffer);
  for (let i = 0; i < arr.length; i++) {
    view.setFloat32(i * 4, arr[i], true);
  }
  return new Uint8Array(buffer);
}

function blobToFloat32(blob: any): Float32Array | null {
  try {
    if (!blob) return null;
    const uint8 = blob instanceof Uint8Array ? blob : new Uint8Array(blob as ArrayBuffer);
    const buffer = uint8.buffer;
    return new Float32Array(buffer);
  } catch {
    return null;
  }
}

export async function storeEmbedding(memoryKey: string, embedding: Float32Array): Promise<void> {
  const db = await getDb();
  const blob = float32ToBlob(embedding);
  const now = Date.now();
  await db.execute(
    `INSERT INTO memory_embedding (memory_key, embedding, model, dimensions, updated_at)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT(memory_key) DO UPDATE SET embedding = $2, model = $3, dimensions = $4, updated_at = $5`,
    [memoryKey, blob as any, EMBEDDING_MODEL, EMBEDDING_DIMENSIONS, now]
  );
}

export async function getEmbedding(memoryKey: string): Promise<Float32Array | null> {
  const db = await getDb();
  const rows = await db.select<Array<{ embedding: any }>>(
    "SELECT embedding FROM memory_embedding WHERE memory_key = $1",
    [memoryKey]
  );
  if (rows.length === 0) return null;
  return blobToFloat32(rows[0].embedding);
}

export async function getAllEmbeddings(): Promise<Array<{ memoryKey: string; embedding: Float32Array }>> {
  const db = await getDb();
  const rows = await db.select<Array<{ memory_key: string; embedding: any }>>(
    "SELECT memory_key, embedding FROM memory_embedding"
  );
  return rows
    .map((row) => {
      const embedding = blobToFloat32(row.embedding);
      if (!embedding) return null;
      return { memoryKey: row.memory_key, embedding };
    })
    .filter((r): r is { memoryKey: string; embedding: Float32Array } => r !== null);
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

export async function ensureMemoryEmbedding(memoryKey: string, text: string): Promise<Float32Array | null> {
  const existing = await getEmbedding(memoryKey);
  if (existing) return existing;

  const embedding = await generateEmbedding(text);
  if (!embedding) return null;

  await storeEmbedding(memoryKey, embedding);
  return embedding;
}
