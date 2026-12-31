CREATE TABLE IF NOT EXISTS mobile_credentials (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  password_hash text NOT NULL,
  mfa_secret_enc text NOT NULL,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mobile_sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE INDEX IF NOT EXISTS mobile_sessions_user_idx ON mobile_sessions(user_id);
CREATE INDEX IF NOT EXISTS mobile_sessions_expiry_idx ON mobile_sessions(expires_at);

ALTER TABLE incident_reports ADD COLUMN IF NOT EXISTS client_id text;
CREATE UNIQUE INDEX IF NOT EXISTS incident_reports_client_id_idx ON incident_reports(client_id);
ALTER TABLE incident_reports ADD COLUMN IF NOT EXISTS latitude double precision;
ALTER TABLE incident_reports ADD COLUMN IF NOT EXISTS longitude double precision;

ALTER TABLE mobile_credentials ADD COLUMN IF NOT EXISTS last_totp_step integer NOT NULL DEFAULT -1;
ALTER TABLE incident_reports ADD COLUMN IF NOT EXISTS election_id text;
