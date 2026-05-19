export interface MemoryItem {
  id: string;
  text: string;
  score?: number;
}

// 简单的中文分词（按字和词）
function tokenize(text: string): string[] {
  const words = [];
  // 提取连续的中文字符
  const chineseChunks = text.match(/[\u4e00-\u9fa5]+/g) || [];
  for (const chunk of chineseChunks) {
    for (let i = 0; i < chunk.length; i++) {
      words.push(chunk[i]); // 单字
      if (i < chunk.length - 1) {
        words.push(chunk.substring(i, i + 2)); // 双字词
      }
    }
  }
  // 提取英文/数字
  const enChunks = text.toLowerCase().match(/[a-z0-9]+/g) || [];
  words.push(...enChunks);
  
  return Array.from(new Set(words));
}

// 计算文本之间的相似度得分 (简化版 BM25/TF-IDF)
export function searchMemories(query: string, memories: MemoryItem[], topK: number = 10): MemoryItem[] {
  if (!query.trim() || memories.length === 0) return [];

  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) return [];

  // 计算文档频率 DF
  const df: Record<string, number> = {};
  const memoryTokens: Record<string, string[]> = {};

  memories.forEach((mem) => {
    const tokens = tokenize(mem.text);
    memoryTokens[mem.id] = tokens;
    const uniqueTokens = new Set(tokens);
    uniqueTokens.forEach((token) => {
      df[token] = (df[token] || 0) + 1;
    });
  });

  const N = memories.length;

  // 计算每个记忆的得分
  const scoredMemories = memories.map((mem) => {
    let score = 0;
    const tokens = memoryTokens[mem.id];
    
    queryTokens.forEach((qToken) => {
      if (tokens.includes(qToken)) {
        // IDF (Inverse Document Frequency)
        const idf = Math.log((N - df[qToken] + 0.5) / (df[qToken] + 0.5) + 1);
        
        // TF (Term Frequency) - 简化处理，因为通常记忆都很短
        const tf = tokens.filter(t => t === qToken).length;
        
        score += tf * idf;
      }
    });

    return { ...mem, score };
  });

  // 过滤出有得分的，并按得分降序排序
  const results = scoredMemories
    .filter((mem) => mem.score! > 0)
    .sort((a, b) => b.score! - a.score!);

  return results.slice(0, topK);
}
