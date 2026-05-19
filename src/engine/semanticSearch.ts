import {
  generateEmbedding,
  getAllEmbeddings,
  ensureMemoryEmbedding,
  cosineSimilarity,
} from "@/services/embeddingService";

export interface MemoryItem {
  id: string;
  text: string;
  score?: number;
}

const STOP_WORDS = new Set([
  "的", "了", "在", "是", "我", "有", "和", "就", "不", "人", "都", "一", "一个", "上", "也", "很", "到", "说", "要", "去", "你", "会", "着", "没有", "看", "好", "自己", "这", "那", "啊", "呢", "吧", "吗", "哦", "嗯", "哈",
]);

function tokenizeSmart(text: string): string[] {
  const words: string[] = [];
  const chineseChunks = text.match(/[\u4e00-\u9fa5]+/g) || [];
  for (const chunk of chineseChunks) {
    for (let i = 0; i < chunk.length; i++) {
      const char = chunk[i];
      if (!STOP_WORDS.has(char)) words.push(char);
    }
    for (let i = 0; i < chunk.length - 1; i++) {
      const bigram = chunk.substring(i, i + 2);
      if (!STOP_WORDS.has(bigram)) words.push(bigram);
    }
    for (let i = 0; i < chunk.length - 2; i++) {
      const trigram = chunk.substring(i, i + 3);
      words.push(trigram);
    }
  }
  const enChunks = text.toLowerCase().match(/[a-z0-9]+/g) || [];
  words.push(...enChunks);
  return Array.from(new Set(words));
}

function computeTfIdfVectors(items: MemoryItem[]): Map<string, Map<string, number>> {
  const N = items.length;
  const df: Record<string, number> = {};
  const itemTokens: Record<string, string[]> = {};

  items.forEach((item) => {
    const tokens = tokenizeSmart(item.text);
    itemTokens[item.id] = tokens;
    const uniqueTokens = new Set(tokens);
    uniqueTokens.forEach((token) => {
      df[token] = (df[token] || 0) + 1;
    });
  });

  const vectors = new Map<string, Map<string, number>>();
  items.forEach((item) => {
    const tokens = itemTokens[item.id];
    const vector = new Map<string, number>();
    const tokenCounts: Record<string, number> = {};
    tokens.forEach((token) => {
      tokenCounts[token] = (tokenCounts[token] || 0) + 1;
    });
    Object.entries(tokenCounts).forEach(([token, count]) => {
      const tf = count / tokens.length;
      const idf = Math.log((N + 1) / (df[token] + 1)) + 1;
      vector.set(token, tf * idf);
    });
    vectors.set(item.id, vector);
  });
  return vectors;
}

function tfidfCosineSimilarity(
  vecA: Map<string, number>,
  vecB: Map<string, number>
): number {
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  vecA.forEach((value, key) => {
    normA += value * value;
    if (vecB.has(key)) dotProduct += value * vecB.get(key)!;
  });
  vecB.forEach((value) => {
    normB += value * value;
  });
  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function semanticSearch(
  query: string,
  memories: MemoryItem[],
  topK: number = 10,
  minScore: number = 0.05
): MemoryItem[] {
  if (!query.trim() || memories.length === 0) return [];
  const queryTokens = tokenizeSmart(query);
  if (queryTokens.length === 0) return [];

  const allItems = [{ id: "__QUERY__", text: query }, ...memories];
  const vectors = computeTfIdfVectors(allItems);
  const queryVector = vectors.get("__QUERY__")!;

  const results = memories
    .map((mem) => {
      const memVector = vectors.get(mem.id);
      if (!memVector) return { ...mem, score: 0 };
      const score = tfidfCosineSimilarity(queryVector, memVector);
      return { ...mem, score };
    })
    .filter((mem) => (mem.score ?? 0) >= minScore)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  return results.slice(0, topK);
}

export async function vectorSearch(
  query: string,
  memories: MemoryItem[],
  topK: number = 10,
  minScore: number = 0.3
): Promise<MemoryItem[]> {
  if (!query.trim() || memories.length === 0) return [];

  const queryEmbedding = await generateEmbedding(query);
  if (!queryEmbedding) return [];

  const allStored = await getAllEmbeddings();
  const embeddingMap = new Map(allStored.map((e) => [e.memoryKey, e.embedding]));

  const results = memories
    .map((mem) => {
      const memEmbedding = embeddingMap.get(mem.id);
      if (!memEmbedding) return { ...mem, score: 0 };
      const score = cosineSimilarity(queryEmbedding, memEmbedding);
      return { ...mem, score };
    })
    .filter((mem) => (mem.score ?? 0) >= minScore)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  return results.slice(0, topK);
}

export function hybridSearch(
  query: string,
  memories: MemoryItem[],
  topK: number = 10,
  keywordWeight: number = 0.3,
  semanticWeight: number = 0.7
): MemoryItem[] {
  if (!query.trim() || memories.length === 0) return [];

  const semanticResults = semanticSearch(query, memories, topK * 2, 0.01);

  const queryLower = query.toLowerCase();
  const keywordResults = memories
    .map((mem) => {
      const memLower = mem.text.toLowerCase();
      let score = 0;
      if (memLower.includes(queryLower)) score += 1.0;
      const queryWords = queryLower.split(/\s+/);
      let matchCount = 0;
      queryWords.forEach((word) => {
        if (word.length > 1 && memLower.includes(word)) matchCount++;
      });
      if (queryWords.length > 0) score += (matchCount / queryWords.length) * 0.5;
      return { ...mem, score };
    })
    .filter((mem) => (mem.score ?? 0) > 0)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  const scoreMap = new Map<string, number>();
  semanticResults.forEach((mem, index) => {
    const normalizedScore = 1 - index / semanticResults.length;
    scoreMap.set(mem.id, (scoreMap.get(mem.id) || 0) + normalizedScore * semanticWeight);
  });
  keywordResults.forEach((mem, index) => {
    const normalizedScore = 1 - index / keywordResults.length;
    scoreMap.set(mem.id, (scoreMap.get(mem.id) || 0) + normalizedScore * keywordWeight);
  });

  const merged = memories
    .map((mem) => ({ ...mem, score: scoreMap.get(mem.id) || 0 }))
    .filter((mem) => (mem.score ?? 0) > 0)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  return merged.slice(0, topK);
}

export async function hybridSearchWithVector(
  query: string,
  memories: MemoryItem[],
  topK: number = 10,
  tfidfWeight: number = 0.2,
  vectorWeight: number = 0.5,
  keywordWeight: number = 0.3
): Promise<MemoryItem[]> {
  if (!query.trim() || memories.length === 0) return [];

  const tfidfResults = semanticSearch(query, memories, topK * 2, 0.01);
  const vectorResults = await vectorSearch(query, memories, topK * 2, 0.2);

  const queryLower = query.toLowerCase();
  const keywordResults = memories
    .map((mem) => {
      const memLower = mem.text.toLowerCase();
      let score = 0;
      if (memLower.includes(queryLower)) score += 1.0;
      const queryWords = queryLower.split(/\s+/);
      let matchCount = 0;
      queryWords.forEach((word) => {
        if (word.length > 1 && memLower.includes(word)) matchCount++;
      });
      if (queryWords.length > 0) score += (matchCount / queryWords.length) * 0.5;
      return { ...mem, score };
    })
    .filter((mem) => (mem.score ?? 0) > 0)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  const scoreMap = new Map<string, number>();

  tfidfResults.forEach((mem, index) => {
    const normalizedScore = 1 - index / Math.max(tfidfResults.length, 1);
    scoreMap.set(mem.id, (scoreMap.get(mem.id) || 0) + normalizedScore * tfidfWeight);
  });

  vectorResults.forEach((mem, index) => {
    const normalizedScore = 1 - index / Math.max(vectorResults.length, 1);
    scoreMap.set(mem.id, (scoreMap.get(mem.id) || 0) + normalizedScore * vectorWeight);
  });

  keywordResults.forEach((mem, index) => {
    const normalizedScore = 1 - index / Math.max(keywordResults.length, 1);
    scoreMap.set(mem.id, (scoreMap.get(mem.id) || 0) + normalizedScore * keywordWeight);
  });

  const merged = memories
    .map((mem) => ({ ...mem, score: scoreMap.get(mem.id) || 0 }))
    .filter((mem) => (mem.score ?? 0) > 0)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  return merged.slice(0, topK);
}

export async function ensureEmbeddingsForMemories(memories: MemoryItem[]): Promise<void> {
  const batchSize = 10;
  for (let i = 0; i < memories.length; i += batchSize) {
    const batch = memories.slice(i, i + batchSize);
    const promises = batch.map((mem) => ensureMemoryEmbedding(mem.id, mem.text));
    await Promise.allSettled(promises);
  }
}
