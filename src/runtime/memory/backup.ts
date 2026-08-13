import { invoke } from "@tauri-apps/api/core";
import { closeDb } from "@/services/db";

/**
 * The database handle is deliberately closed before copying the file so a WAL
 * sidecar cannot leave us with an incomplete snapshot.
 */
export async function backupMemoryDatabase(): Promise<string> {
  await closeDb();
  return invoke<string>("backup_memory_database");
}
