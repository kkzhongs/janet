import { getDb } from "@/services/db";
import type { LocalPluginPackage, PluginPackageReview } from "./packageRepository";

function auditId(): string { return `plugin-audit-${Date.now()}-${crypto.randomUUID()}`; }

export async function recordPluginInstalled(plugin: LocalPluginPackage, review: PluginPackageReview): Promise<void> {
  const db = await getDb();
  const now = Date.now();
  await db.execute(
    `INSERT INTO plugin_package (id, name, version, manifest_kind, source_path, status, manifest_json, installed_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,'enabled',$6,$7,$7)
     ON CONFLICT(id) DO UPDATE SET name=$2, version=$3, manifest_kind=$4, source_path=$5, status='enabled', manifest_json=$6, updated_at=$7`,
    [plugin.id, plugin.name, plugin.version, plugin.manifestKind, plugin.path, review.manifestJson, now],
  );
  await db.execute("INSERT INTO plugin_audit_log (id, plugin_id, action, detail_json, created_at) VALUES ($1,$2,'installed',$3,$4)", [auditId(), plugin.id, JSON.stringify({ files: review.files.map((file) => file.path), scripts: review.scriptPaths }), now]);
}

export async function recordPluginUpdated(plugin: LocalPluginPackage, review: PluginPackageReview, detail: Record<string, unknown>): Promise<void> {
  const db = await getDb();
  const now = Date.now();
  await db.execute(
    `UPDATE plugin_package SET name=$1, version=$2, manifest_kind=$3, source_path=$4, manifest_json=$5, updated_at=$6 WHERE id=$7`,
    [plugin.name, plugin.version, plugin.manifestKind, review.sourcePath, review.manifestJson, now, plugin.id],
  );
  await db.execute("INSERT INTO plugin_audit_log (id, plugin_id, action, detail_json, created_at) VALUES ($1,$2,'updated',$3,$4)", [auditId(), plugin.id, JSON.stringify(detail), now]);
}

export async function recordPluginStatus(plugin: LocalPluginPackage, enabled: boolean): Promise<void> {
  const db = await getDb();
  const now = Date.now();
  await db.execute("UPDATE plugin_package SET status=$1, updated_at=$2 WHERE id=$3", [enabled ? "enabled" : "disabled", now, plugin.id]);
  await db.execute("INSERT INTO plugin_audit_log (id, plugin_id, action, detail_json, created_at) VALUES ($1,$2,$3,'{}',$4)", [auditId(), plugin.id, enabled ? "enabled" : "disabled", now]);
}

export async function recordPluginDeleted(plugin: LocalPluginPackage): Promise<void> {
  const db = await getDb();
  const now = Date.now();
  await db.execute("INSERT INTO plugin_audit_log (id, plugin_id, action, detail_json, created_at) VALUES ($1,$2,'deleted',$3,$4)", [auditId(), plugin.id, JSON.stringify({ path: plugin.path }), now]);
  await db.execute("DELETE FROM plugin_package WHERE id=$1", [plugin.id]);
}
