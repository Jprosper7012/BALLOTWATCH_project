import "dotenv/config";
import { readFile } from "node:fs/promises";
import pg from "pg";

const sql = await readFile(new URL("../drizzle/0001_mobile_auth.sql", import.meta.url), "utf8");
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL must explicitly identify the intended database.");
  process.exit(2);
}
if (!process.argv.includes("--confirm")) {
  console.error("Review the target and backup, then pass --confirm to apply this migration.");
  process.exit(2);
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await client.connect();
  await client.query("BEGIN");
  await client.query(sql);
  await client.query("COMMIT");
  console.log("Mobile authentication and incident idempotency migration applied.");
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  console.error(error instanceof Error ? error.message : "Migration failed.");
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
