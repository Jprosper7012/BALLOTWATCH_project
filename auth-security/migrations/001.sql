CREATE TABLE IF NOT EXISTS bw_credentials (
 user_id uuid PRIMARY KEY REFERENCES users(id), password_hash text NOT NULL,
 totp_secret text, last_step bigint NOT NULL DEFAULT -1, recovery_hashes text[] NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS bw_sessions (
 token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id),
 expires_at timestamptz NOT NULL, revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS bw_sessions_user_idx ON bw_sessions(user_id);
CREATE TABLE IF NOT EXISTS bw_login_limits (
 key text PRIMARY KEY, attempts integer NOT NULL, reset_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS bw_security_audit (
 seq bigserial PRIMARY KEY, event jsonb NOT NULL, previous_hash text NOT NULL, hash text NOT NULL
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS ward_id text;
ALTER TABLE users ALTER COLUMN mfa_enabled SET DEFAULT false;
UPDATE users SET mfa_enabled = false WHERE NOT EXISTS (SELECT 1 FROM bw_credentials c WHERE c.user_id = users.id);
