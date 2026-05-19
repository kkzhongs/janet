import {
  getAllUserMemories,
  UserMemoryRecord,
  getRecentEvents,
  EventStreamRecord,
  updateMemoryAccess,
  getMemoryVersions,
} from "@/services/db";
import { hybridSearch, hybridSearchWithVector, MemoryItem } from "@/engine/semanticSearch";
import {
  MemoryRecord,
  SemanticMemoryRecord,
  EpisodicMemoryRecord,
  MemorySearchResult,
  MemorySearchOptions,
} from "./types";

function convertUserMemoryToRecord(mem: UserMemoryRecord): SemanticMemoryRecord {
  return {
    id: mem.key,
    layer: "semantic",
    key: mem.key,
    category: mem.category,
    content: mem.value,
    sourceType: "chat_extraction" as const,
    confidence: mem.confidence ?? 0.8,
    createdAt: mem.updated_at,
    updatedAt: mem.updated_at,
    lastUsedAt: mem.last_used_at,
  };
}

function convertEventToRecord(event: EventStreamRecord): EpisodicMemoryRecord {
  return {
    id: event.id,
    layer: "episodic",
    category: event.type,
    content: event.content,
    sourceType: "event",
    sourceRef: event.id,
    confidence: 1.0,
    timestamp: event.timestamp,
    createdAt: event.timestamp,
    updatedAt: event.timestamp,
    location: event.location,
    tags: event.mood_impact !== 0 ? [`mood:${event.mood_impact}`] : undefined,
  };
}

export async function getAllSemanticMemories(): Promise<SemanticMemoryRecord[]> {
  const allMemories = await getAllUserMemories();
  return allMemories
    .filter((m) => m.category !== "daily_interaction")
    .map(convertUserMemoryToRecord);
}

export async function getDailyInteractionMemories(): Promise<SemanticMemoryRecord[]> {
  const allMemories = await getAllUserMemories();
  return allMemories
    .filter((m) => m.category === "daily_interaction")
    .map(convertUserMemoryToRecord);
}

export async function getAllEpisodicMemories(): Promise<EpisodicMemoryRecord[]> {
  const events = await getRecentEvents(50);
  return events.map(convertEventToRecord);
}

export async function searchRelevantMemories(
  query: string,
  options: MemorySearchOptions = {}
): Promise<MemorySearchResult[]> {
  const { limit = 10, minScore = 0 } = options;

  let allRecords: MemoryRecord[] = [];

  if (!options.layer || options.layer === "semantic") {
    const semantic = await getAllSemanticMemories();
    allRecords = allRecords.concat(semantic);
  }

  if (!options.layer || options.layer === "episodic") {
    const episodic = await getAllEpisodicMemories();
    allRecords = allRecords.concat(episodic);
  }

  if (options.category) {
    allRecords = allRecords.filter((m) => m.category === options.category);
  }

  if (allRecords.length === 0 || !query.trim()) {
    return [];
  }

  const memoryItems: MemoryItem[] = allRecords.map((m) => ({
    id: m.id,
    text: `${m.category}: ${m.content}`,
  }));

  let searchResults: MemoryItem[];
  try {
    searchResults = await hybridSearchWithVector(query, memoryItems, limit);
  } catch {
    searchResults = hybridSearch(query, memoryItems, limit);
  }

  const results = searchResults
    .map((result) => {
      const memory = allRecords.find((m) => m.id === result.id);
      if (!memory) return null;
      return {
        memory,
        score: result.score ?? 0,
      };
    })
    .filter((r): r is MemorySearchResult => r !== null && r.score > (minScore ?? 0));

  const touchPromises = results
    .filter((r) => r.memory.layer === "semantic")
    .map((r) => updateMemoryAccess(r.memory.id).catch(() => {}));
  await Promise.all(touchPromises);

  return results;
}

export async function getRecentInteractions(limit: number = 5): Promise<string[]> {
  const interactions = await getDailyInteractionMemories();
  return interactions
    .sort((a, b) => b.id.localeCompare(a.id))
    .slice(0, limit)
    .map((m) => {
      const date = m.id.replace("daily_interaction_", "");
      return `[${date}] ${m.content}`;
    });
}

export async function formatMemoriesForPrompt(results: MemorySearchResult[]): Promise<Array<{
  key: string;
  value: string;
  category?: string;
  previousValue?: string;
}>> {
  const formatted = [];
  for (const r of results) {
    const memory = r.memory;
    let previousValue: string | undefined;
    if (memory.layer === "semantic") {
      try {
        const versions = await getMemoryVersions(memory.id, 1);
        if (versions.length > 0) {
          previousValue = versions[0].old_value;
        }
      } catch {}
    }
    formatted.push({
      key: memory.id,
      value: memory.content,
      category: memory.category,
      previousValue,
    });
  }
  return formatted;
}
