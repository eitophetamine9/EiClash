-- Migration 008: Personal revocable Auto-Sync Webhooks (for iOS Shortcuts / Android MacroDroid)

CREATE TABLE IF NOT EXISTS sync_webhooks (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  village_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ,
  FOREIGN KEY (user_id, village_id) REFERENCES villages (user_id, village_id) ON DELETE CASCADE,
  UNIQUE (user_id, village_id)
);

CREATE INDEX IF NOT EXISTS idx_sync_webhooks_user_village
  ON sync_webhooks (user_id, village_id);
