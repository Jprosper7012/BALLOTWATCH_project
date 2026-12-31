import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as SQLite from "expo-sqlite";

export type QueueItem = {
  clientId: string;
  ownerId: string;
  kind: "result" | "incident";
  label: string;
  payload: Record<string, unknown>;
  photoBase64?: string;
  documentPath?: string;
  state: "pending" | "sent" | "error";
  message?: string;
  createdAt: string;
};

let database: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDatabase() {
  if (!database) database = (async () => {
    let key = await SecureStore.getItemAsync("ballotwatch.queue-key");
    if (!key) {
      key = Array.from(await Crypto.getRandomBytesAsync(32), (byte) => byte.toString(16).padStart(2, "0")).join("");
      await SecureStore.setItemAsync("ballotwatch.queue-key", key, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
    }
    const db = await SQLite.openDatabaseAsync("field-queue.db");
    await db.execAsync(`PRAGMA key = '${key}';`);
    // Unknown PRAGMAs are silently ignored by ordinary SQLite builds.
    const cipher = await db.getFirstAsync<{ cipher_version: string }>("PRAGMA cipher_version");
    if (!cipher?.cipher_version) {
      await db.closeAsync();
      throw new Error("SQLCipher is required for the offline queue.");
    }
    await db.execAsync(`PRAGMA cipher_memory_security = ON; PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS field_queue (client_id TEXT PRIMARY KEY NOT NULL, item_json TEXT NOT NULL); CREATE TABLE IF NOT EXISTS field_cache (cache_key TEXT PRIMARY KEY NOT NULL, cache_json TEXT NOT NULL);`);
    return db;
  })();
  try { return await database; } catch (error) { database = null; throw error; }
}

export async function readQueue() {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ item_json: string }>("SELECT item_json FROM field_queue ORDER BY rowid DESC");
  return rows.map((row) => JSON.parse(row.item_json) as QueueItem).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function writeQueue(items: QueueItem[], ownerId: string) {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    if (items.some((item) => item.ownerId !== ownerId)) throw new Error("Queue owner mismatch.");
    await db.runAsync("DELETE FROM field_queue WHERE json_extract(item_json, '$.ownerId') = ?", ownerId);
    for (const item of items) await db.runAsync("INSERT INTO field_queue(client_id, item_json) VALUES (?, ?)", item.clientId, JSON.stringify(item));
  });
}

export async function writeCachedBootstrap(value: unknown) {
  const db = await getDatabase();
  await db.runAsync("INSERT INTO field_cache(cache_key, cache_json) VALUES ('bootstrap', ?) ON CONFLICT(cache_key) DO UPDATE SET cache_json = excluded.cache_json", JSON.stringify(value));
}

export async function readCachedBootstrap<T>() {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ cache_json: string }>("SELECT cache_json FROM field_cache WHERE cache_key = 'bootstrap'");
  return row ? JSON.parse(row.cache_json) as T : null;
}

export async function clearCachedBootstrap() {
  const db = await getDatabase();
  await db.runAsync("DELETE FROM field_cache WHERE cache_key = 'bootstrap'");
}
