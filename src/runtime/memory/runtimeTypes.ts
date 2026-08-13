export const MEMORY_KINDS = [
  "user_profile",
  "preference",
  "habit",
  "relationship",
  "project_fact",
  "environment_fact",
  "event_fact",
  "task_learning",
  "procedure_hint",
] as const;

export type MemoryKind = (typeof MEMORY_KINDS)[number];

export const MEMORY_STATUSES = [
  "candidate",
  "pending_review",
  "active",
  "superseded",
  "rejected",
  "forgotten",
  "expired",
] as const;

export type MemoryStatus = (typeof MEMORY_STATUSES)[number];
export type MemorySensitivity = "normal" | "sensitive" | "restricted";
export type MemoryScope = "user" | "janet" | "project" | "task";

export interface MemoryItem {
  id: string;
  canonicalKey?: string;
  kind: MemoryKind;
  scope: MemoryScope;
  status: MemoryStatus;
  title: string;
  content: string;
  metadata: Record<string, unknown>;
  confidence: number;
  importance: number;
  stability: number;
  sensitivity: MemorySensitivity;
  firstObservedAt: number;
  lastConfirmedAt?: number;
  expiresAt?: number;
  recallCount: number;
  lastRecalledAt?: number;
  revision: number;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface MemorySource {
  id: string;
  sourceKind: "conversation_message" | "event" | "task" | "manual" | "legacy_import";
  sourceRef?: string;
  conversationId?: string;
  messageId?: string;
  taskId?: string;
  traceId?: string;
  excerpt?: string;
  createdAt: number;
}

export interface ProposedMemory {
  canonicalKey?: string;
  kind: MemoryKind;
  scope: MemoryScope;
  title: string;
  content: string;
  confidence: number;
  importance: number;
  stability: number;
  sensitivity: MemorySensitivity;
  expiresAt?: number;
  sourceMessageIds: string[];
  reason: string;
}

export interface MemoryCandidate {
  id: string;
  extractionRunId?: string;
  proposed: ProposedMemory;
  decision: "pending_review" | "approved" | "rejected" | "merged";
  decisionReason?: string;
  duplicateOf?: string;
  conflictWith: string[];
  createdAt: number;
  decidedAt?: number;
  decidedBy?: "user" | "system";
}

export interface PromptMemory {
  id: string;
  kind: MemoryKind;
  content: string;
  confidence: number;
  sourceHint: "用户明确说明" | "多次确认" | "Janet 推断，待确认";
  freshness: "stable" | "may_be_stale";
}
