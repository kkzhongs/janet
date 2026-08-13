import { getDb } from "@/services/db";
import type {
  MemoryCandidate,
  MemoryItem,
  MemoryKind,
  MemoryScope,
  MemorySensitivity,
  MemorySource,
  MemoryStatus,
  ProposedMemory,
} from "./runtimeTypes";

type MemoryItemRow = {
  id: string;
  canonical_key: string | null;
  kind: MemoryKind;
  scope: MemoryScope;
  status: MemoryStatus;
  title: string;
  content: string;
  metadata_json: string;
  confidence: number;
  importance: number;
  stability: number;
  sensitivity: MemorySensitivity;
  first_observed_at: number;
  last_confirmed_at: number | null;
  expires_at: number | null;
  recall_count: number;
  last_recalled_at: number | null;
  revision: number;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
};

type MemoryCandidateRow = {
  id: string;
  extraction_run_id: string | null;
  proposed_json: string;
  decision: MemoryCandidate["decision"];
  decision_reason: string | null;
  duplicate_of: string | null;
  conflict_with_json: string;
  created_at: number;
  decided_at: number | null;
  decided_by: MemoryCandidate["decidedBy"] | null;
};

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${crypto.randomUUID()}`;
}

function parseObject(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {};
  } catch {
    return {};
  }
}

function parseStringArray(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function mapMemoryItem(row: MemoryItemRow): MemoryItem {
  return {
    id: row.id,
    canonicalKey: row.canonical_key || undefined,
    kind: row.kind,
    scope: row.scope,
    status: row.status,
    title: row.title,
    content: row.content,
    metadata: parseObject(row.metadata_json),
    confidence: row.confidence,
    importance: row.importance,
    stability: row.stability,
    sensitivity: row.sensitivity,
    firstObservedAt: row.first_observed_at,
    lastConfirmedAt: row.last_confirmed_at || undefined,
    expiresAt: row.expires_at || undefined,
    recallCount: row.recall_count,
    lastRecalledAt: row.last_recalled_at || undefined,
    revision: row.revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at || undefined,
  };
}

function mapCandidate(row: MemoryCandidateRow): MemoryCandidate {
  return {
    id: row.id,
    extractionRunId: row.extraction_run_id || undefined,
    proposed: JSON.parse(row.proposed_json) as ProposedMemory,
    decision: row.decision,
    decisionReason: row.decision_reason || undefined,
    duplicateOf: row.duplicate_of || undefined,
    conflictWith: parseStringArray(row.conflict_with_json),
    createdAt: row.created_at,
    decidedAt: row.decided_at || undefined,
    decidedBy: row.decided_by || undefined,
  };
}

export async function getMemoryItem(id: string): Promise<MemoryItem | undefined> {
  const db = await getDb();
  const rows = await db.select<MemoryItemRow[]>("SELECT * FROM memory_item WHERE id = $1 LIMIT 1", [id]);
  return rows[0] ? mapMemoryItem(rows[0]) : undefined;
}

export async function listMemoryItems(options: {
  status?: MemoryStatus;
  kind?: MemoryKind;
  includeDeleted?: boolean;
  limit?: number;
} = {}): Promise<MemoryItem[]> {
  const where = [options.includeDeleted ? "1 = 1" : "deleted_at IS NULL"];
  const params: unknown[] = [];
  if (options.status) {
    where.push("status = $" + (params.length + 1));
    params.push(options.status);
  }
  if (options.kind) {
    where.push("kind = $" + (params.length + 1));
    params.push(options.kind);
  }
  const limit = options.limit ?? 100;
  params.push(limit);
  const db = await getDb();
  const rows = await db.select<MemoryItemRow[]>(
    `SELECT * FROM memory_item WHERE ${where.join(" AND ")} ORDER BY updated_at DESC LIMIT $${params.length}`,
    params,
  );
  return rows.map(mapMemoryItem);
}

export async function createMemorySource(source: Omit<MemorySource, "id" | "createdAt"> & {
  id?: string;
  createdAt?: number;
}): Promise<MemorySource> {
  const record: MemorySource = {
    id: source.id || createId("memory-source"),
    sourceKind: source.sourceKind,
    sourceRef: source.sourceRef,
    conversationId: source.conversationId,
    messageId: source.messageId,
    taskId: source.taskId,
    traceId: source.traceId,
    excerpt: source.excerpt,
    createdAt: source.createdAt ?? Date.now(),
  };
  const db = await getDb();
  await db.execute(
    `INSERT OR IGNORE INTO memory_source
      (id, source_kind, source_ref, conversation_id, message_id, task_id, trace_id, excerpt, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [record.id, record.sourceKind, record.sourceRef || null, record.conversationId || null,
      record.messageId || null, record.taskId || null, record.traceId || null,
      record.excerpt || null, record.createdAt],
  );
  return record;
}

export async function createMemoryItem(input: Omit<MemoryItem, "id" | "revision" | "createdAt" | "updatedAt" | "recallCount"> & {
  id?: string;
  sourceIds?: string[];
  actor: "user" | "system" | "migration";
  reason: string;
}): Promise<MemoryItem> {
  const now = Date.now();
  const item: MemoryItem = {
    ...input,
    id: input.id || createId("memory"),
    recallCount: 0,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  };
  const db = await getDb();
  await db.execute(
    `INSERT INTO memory_item
      (id, canonical_key, kind, scope, status, title, content, metadata_json, confidence, importance,
       stability, sensitivity, first_observed_at, last_confirmed_at, expires_at, recall_count,
       last_recalled_at, revision, created_at, updated_at, deleted_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 0, NULL, 1, $16, $17, $18)`,
    [item.id, item.canonicalKey || null, item.kind, item.scope, item.status, item.title, item.content,
      JSON.stringify(item.metadata), item.confidence, item.importance, item.stability, item.sensitivity,
      item.firstObservedAt, item.lastConfirmedAt || null, item.expiresAt || null, now, now, item.deletedAt || null],
  );
  await db.execute(
    `INSERT INTO memory_revision (id, memory_id, revision, before_json, after_json, reason, actor, created_at)
     VALUES ($1, $2, 1, NULL, $3, $4, $5, $6)`,
    [createId("memory-revision"), item.id, JSON.stringify(item), input.reason, input.actor, now],
  );
  try {
    await db.execute("INSERT INTO memory_item_fts (memory_id, title, content, kind) VALUES ($1, $2, $3, $4)", [item.id, item.title, item.content, item.kind]);
  } catch (error) {
    console.warn("[MemoryRuntime] FTS index update skipped", error);
  }
  for (const sourceId of input.sourceIds || []) {
    await db.execute(
      "INSERT OR IGNORE INTO memory_item_source (memory_id, source_id, evidence_role, created_at) VALUES ($1, $2, $3, $4)",
      [item.id, sourceId, "supports", now],
    );
  }
  return item;
}

export async function createMemoryCandidate(input: {
  extractionRunId?: string;
  proposed: ProposedMemory;
  duplicateOf?: string;
  conflictWith?: string[];
}): Promise<MemoryCandidate> {
  const candidate: MemoryCandidate = {
    id: createId("memory-candidate"),
    extractionRunId: input.extractionRunId,
    proposed: input.proposed,
    decision: "pending_review",
    duplicateOf: input.duplicateOf,
    conflictWith: input.conflictWith || [],
    createdAt: Date.now(),
  };
  const db = await getDb();
  await db.execute(
    `INSERT INTO memory_candidate
      (id, extraction_run_id, proposed_json, decision, decision_reason, duplicate_of, conflict_with_json,
       created_at, decided_at, decided_by)
     VALUES ($1, $2, $3, $4, NULL, $5, $6, $7, NULL, NULL)`,
    [candidate.id, candidate.extractionRunId || null, JSON.stringify(candidate.proposed), candidate.decision,
      candidate.duplicateOf || null, JSON.stringify(candidate.conflictWith), candidate.createdAt],
  );
  return candidate;
}

export async function listMemoryCandidates(decision: MemoryCandidate["decision"] = "pending_review"): Promise<MemoryCandidate[]> {
  const db = await getDb();
  const rows = await db.select<MemoryCandidateRow[]>(
    "SELECT * FROM memory_candidate WHERE decision = $1 ORDER BY created_at DESC",
    [decision],
  );
  return rows.map(mapCandidate);
}

export async function reviewMemoryCandidate(input: {
  id: string;
  decision: "approved" | "rejected";
  reason: string;
  decidedBy: "user" | "system";
}): Promise<MemoryItem | undefined> {
  const db = await getDb();
  const rows = await db.select<MemoryCandidateRow[]>("SELECT * FROM memory_candidate WHERE id = $1 LIMIT 1", [input.id]);
  const candidate = rows[0] ? mapCandidate(rows[0]) : undefined;
  if (!candidate || candidate.decision !== "pending_review") return undefined;

  const now = Date.now();
  if (input.decision === "rejected") {
    await db.execute(
      "UPDATE memory_candidate SET decision = 'rejected', decision_reason = $1, decided_at = $2, decided_by = $3 WHERE id = $4",
      [input.reason, now, input.decidedBy, input.id],
    );
    return undefined;
  }

  const existingRows = candidate.proposed.canonicalKey
    ? await db.select<MemoryItemRow[]>("SELECT * FROM memory_item WHERE canonical_key = $1 AND status = 'active' AND deleted_at IS NULL LIMIT 1", [candidate.proposed.canonicalKey])
    : [];
  const existing = existingRows[0] ? mapMemoryItem(existingRows[0]) : undefined;
  if (existing) {
    const nextRevision = existing.revision + 1;
    const updated: MemoryItem = {
      ...existing,
      kind: candidate.proposed.kind,
      scope: candidate.proposed.scope,
      title: candidate.proposed.title,
      content: candidate.proposed.content,
      confidence: candidate.proposed.confidence,
      importance: candidate.proposed.importance,
      stability: candidate.proposed.stability,
      sensitivity: candidate.proposed.sensitivity,
      expiresAt: candidate.proposed.expiresAt,
      lastConfirmedAt: now,
      revision: nextRevision,
      updatedAt: now,
    };
    await db.execute(
      `UPDATE memory_item SET kind = $1, scope = $2, title = $3, content = $4, confidence = $5, importance = $6,
       stability = $7, sensitivity = $8, expires_at = $9, last_confirmed_at = $10, revision = $11, updated_at = $12 WHERE id = $13`,
      [updated.kind, updated.scope, updated.title, updated.content, updated.confidence, updated.importance,
        updated.stability, updated.sensitivity, updated.expiresAt || null, now, nextRevision, now, existing.id],
    );
    await db.execute(
      "INSERT INTO memory_revision (id, memory_id, revision, before_json, after_json, reason, actor, created_at) VALUES ($1, $2, $3, $4, $5, $6, 'user', $7)",
      [createId("memory-revision"), existing.id, nextRevision, JSON.stringify(existing), JSON.stringify(updated), input.reason, now],
    );
    try {
      await db.execute("DELETE FROM memory_item_fts WHERE memory_id = $1", [existing.id]);
      await db.execute("INSERT INTO memory_item_fts (memory_id, title, content, kind) VALUES ($1, $2, $3, $4)", [existing.id, updated.title, updated.content, updated.kind]);
    } catch (error) {
      console.warn("[MemoryRuntime] FTS index refresh skipped", error);
    }
    await db.execute(
      "UPDATE memory_candidate SET decision = 'merged', decision_reason = $1, duplicate_of = $2, decided_at = $3, decided_by = $4 WHERE id = $5",
      [input.reason, existing.id, now, input.decidedBy, input.id],
    );
    return updated;
  }

  const item = await createMemoryItem({
    canonicalKey: candidate.proposed.canonicalKey,
    kind: candidate.proposed.kind,
    scope: candidate.proposed.scope,
    status: "active",
    title: candidate.proposed.title,
    content: candidate.proposed.content,
    metadata: { approvedCandidateId: candidate.id },
    confidence: candidate.proposed.confidence,
    importance: candidate.proposed.importance,
    stability: candidate.proposed.stability,
    sensitivity: candidate.proposed.sensitivity,
    firstObservedAt: now,
    lastConfirmedAt: now,
    expiresAt: candidate.proposed.expiresAt,
    actor: input.decidedBy,
    reason: input.reason,
  });
  await db.execute(
    "UPDATE memory_candidate SET decision = 'approved', decision_reason = $1, decided_at = $2, decided_by = $3 WHERE id = $4",
    [input.reason, now, input.decidedBy, input.id],
  );
  return item;
}

export async function forgetMemory(id: string, reason: string): Promise<void> {
  const item = await getMemoryItem(id);
  if (!item || item.status !== "active") return;
  const db = await getDb();
  const now = Date.now();
  await db.execute("UPDATE memory_item SET status = 'forgotten', deleted_at = $1, updated_at = $1 WHERE id = $2", [now, id]);
  await db.execute(
    "INSERT INTO memory_revision (id, memory_id, revision, before_json, after_json, reason, actor, created_at) VALUES ($1, $2, $3, $4, $5, $6, 'user', $7)",
    [createId("memory-revision"), id, item.revision + 1, JSON.stringify(item), JSON.stringify({ ...item, status: "forgotten", deletedAt: now }), reason, now],
  );
}

export async function listRecentMemoryRevisions(limit = 12): Promise<Array<{ memoryId: string; reason: string; actor: string; createdAt: number }>> {
  const db = await getDb();
  return db.select("SELECT memory_id AS memoryId, reason, actor, created_at AS createdAt FROM memory_revision ORDER BY created_at DESC LIMIT $1", [limit]);
}

export async function listRecentMemoryRecalls(limit = 12): Promise<Array<{ memoryId: string; retrievalReason: string; createdAt: number }>> {
  const db = await getDb();
  return db.select("SELECT memory_id AS memoryId, retrieval_reason AS retrievalReason, created_at AS createdAt FROM memory_recall_log ORDER BY created_at DESC LIMIT $1", [limit]);
}
