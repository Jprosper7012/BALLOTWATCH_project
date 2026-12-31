import "dotenv/config";
import { createCipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import pg from "pg";

const email = String(process.argv[2] ?? "").trim().toLowerCase();
const password = process.env.BW_FIELD_AGENT_PASSWORD ?? "";
const mfaKey = process.env.MOBILE_MFA_ENCRYPTION_KEY ?? "";
if (!email || !password || !/^[0-9a-f]{64}$/i.test(mfaKey)) {
  console.error("Set BW_FIELD_AGENT_PASSWORD and a 32-byte hex MOBILE_MFA_ENCRYPTION_KEY, then run npm run provision:field-agent -- agent@example.org");
  process.exit(2);
}
if (password.length < 12 || password.length > 1024) {
  console.error("Password must contain at least 12 characters.");
  process.exit(2);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL must explicitly identify the intended database.");
  process.exit(2);
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await client.connect();
  await client.query("BEGIN");
  const { rows } = await client.query("SELECT id FROM users WHERE lower(email) = $1 AND role_id = 'field_agent' AND status = 'active' LIMIT 1 FOR UPDATE", [email]);
  if (!rows[0]) throw new Error("No active field-agent account exists for that email.");
  const existing = await client.query("SELECT user_id FROM mobile_credentials WHERE user_id = $1", [rows[0].id]);
  if (existing.rowCount && !process.argv.includes("--replace")) throw new Error("Mobile credentials already exist. Use --replace to revoke and replace them.");
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64).toString("hex");
  const encoded = `scrypt$${salt.toString("hex")}$${hash}`;
  const secret = base32(randomBytes(20));
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(mfaKey, "hex"), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  const encryptedSecret = `${iv.toString("hex")}.${cipher.getAuthTag().toString("hex")}.${ciphertext.toString("hex")}`;
  await client.query("INSERT INTO mobile_credentials(user_id, password_hash, mfa_secret_enc) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, mfa_secret_enc = EXCLUDED.mfa_secret_enc, failed_attempts = 0, last_totp_step = -1, locked_until = NULL, updated_at = now()", [rows[0].id, encoded, encryptedSecret]);
  await client.query("UPDATE mobile_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL", [rows[0].id]);
  await client.query("SELECT pg_advisory_xact_lock(73219041)");
  const previous = (await client.query("SELECT hash FROM bw_security_audit ORDER BY seq DESC LIMIT 1")).rows[0]?.hash ?? "genesis";
  const event = JSON.stringify({ actor: "operator", action: existing.rowCount ? "MOBILE_CREDENTIALS_REPLACED" : "MOBILE_CREDENTIALS_ENROLLED", target: rows[0].id, at: new Date().toISOString() });
  const digest = createHash("sha256").update(previous + "|" + event).digest("hex");
  await client.query("INSERT INTO bw_security_audit(event,previous_hash,hash) VALUES ($1::jsonb,$2,$3)", [event, previous, digest]);
  await client.query("COMMIT");
  console.log(`Mobile sign-in enabled for ${email}. Add this TOTP account to the agent's authenticator app through an approved secure channel: otpauth://totp/BallotWatch:${encodeURIComponent(email)}?secret=${secret}&issuer=BallotWatch&algorithm=SHA1&digits=6&period=30`);
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  console.error(error instanceof Error ? error.message : "Provisioning failed.");
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}

function base32(buffer) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const byte of buffer) bits += byte.toString(2).padStart(8, "0");
  let result = "";
  for (let i = 0; i < bits.length; i += 5) result += alphabet[Number.parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)];
  return result;
}
