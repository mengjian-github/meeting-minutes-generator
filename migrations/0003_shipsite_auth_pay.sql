-- Session and payment bookkeeping shared with the platform's auth/relay
-- modules (lib/shipsite-auth.mjs, lib/shipsite-relay.mjs).
CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_sub TEXT,
  user_email TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_shipsite_sessions_sub ON shipsite_sessions (user_sub);
CREATE TABLE IF NOT EXISTS shipsite_identities (
  user_sub TEXT PRIMARY KEY,
  name TEXT,
  picture TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
