import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

type Database = ReturnType<typeof drizzle>;
const globalForDb = globalThis as typeof globalThis & { __ballotWatchDb?: Database; __ballotWatchPool?: Pool };
function getPool(): Pool {
  if (globalForDb.__ballotWatchPool) return globalForDb.__ballotWatchPool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");
  const pool = new Pool({ connectionString });
  globalForDb.__ballotWatchPool = pool;
  return pool;
}
function getDb(): Database {
  return globalForDb.__ballotWatchDb ??= drizzle(getPool());
}
// Defer configuration and connections until a request actually uses the database.
export const db = new Proxy({} as Database, {
  get(_target, property) {
    const instance = getDb();
    const value = Reflect.get(instance, property, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
