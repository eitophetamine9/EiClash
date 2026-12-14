-- EiClashTracker Phase 3: Official CoC API sync metadata & polling schedule

ALTER TABLE villages
  ADD COLUMN IF NOT EXISTS last_api_sync_at BIGINT,
  ADD COLUMN IF NOT EXISTS last_api_error TEXT,
  ADD COLUMN IF NOT EXISTS next_poll_at BIGINT;

CREATE INDEX IF NOT EXISTS idx_villages_poll_targets
  ON villages (player_tag, next_poll_at)
  WHERE player_tag IS NOT NULL;
