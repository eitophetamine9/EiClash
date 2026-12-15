-- EiClashTracker Phase 5 shareable read-only progress links

CREATE TABLE IF NOT EXISTS village_shares (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  village_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  FOREIGN KEY (user_id, village_id)
    REFERENCES villages(user_id, village_id)
    ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_village_shares_active_unique
  ON village_shares(user_id, village_id)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_village_shares_user_village
  ON village_shares(user_id, village_id);
