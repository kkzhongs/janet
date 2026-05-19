export type MemoryLayer =
  | "working"
  | "short_term"
  | "episodic"
  | "semantic"
  | "procedural";

export interface MemoryRecord {
  id: string;
  layer: MemoryLayer;
  category: string;
  title?: string;
  content: string;
  sourceType?: "chat_extraction" | "diary" | "event" | "manual" | "identity_profile";
  sourceRef?: string;
  confidence?: number;
  createdAt: number;
  updatedAt: number;
  lastUsedAt?: number;
  tags?: string[];
}

export interface SemanticMemoryRecord extends MemoryRecord {
  layer: "semantic";
  key: string;
}

export interface EpisodicMemoryRecord extends MemoryRecord {
  layer: "episodic";
  date?: string;
  timestamp: number;
  location?: string | null;
}

export interface MemorySearchResult {
  memory: MemoryRecord;
  score: number;
}

export interface MemorySearchOptions {
  layer?: MemoryLayer;
  category?: string;
  limit?: number;
  minScore?: number;
}
