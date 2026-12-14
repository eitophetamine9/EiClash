-- EiClashTracker Phase 2 initial schema

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS villages (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  village_id TEXT NOT NULL,
  player_tag TEXT,
  name TEXT,
  town_hall_level INTEGER NOT NULL,
  builder_hall_level INTEGER,
  imported_at BIGINT NOT NULL,
  export_timestamp BIGINT,
  timer_base BIGINT NOT NULL,
  dataset_version TEXT NOT NULL,
  village_json JSONB NOT NULL,
  discounts_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, village_id)
);

CREATE INDEX IF NOT EXISTS idx_villages_user_updated
  ON villages(user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_villages_player_tag
  ON villages(player_tag)
  WHERE player_tag IS NOT NULL;

CREATE TABLE IF NOT EXISTS active_upgrades (
  user_id TEXT NOT NULL,
  village_id TEXT NOT NULL,
  upgrade_id TEXT NOT NULL,
  group_uid TEXT NOT NULL,
  item_id INTEGER NOT NULL,
  village_type TEXT NOT NULL,
  kind TEXT NOT NULL,
  from_level INTEGER NOT NULL,
  to_level INTEGER NOT NULL,
  ends_at BIGINT NOT NULL,
  duration_sec INTEGER,
  source TEXT NOT NULL,
  created_at_ms BIGINT NOT NULL,
  status TEXT NOT NULL,
  status_at_ms BIGINT,
  stale_reason TEXT,
  helper_active BOOLEAN NOT NULL DEFAULT FALSE,
  extra_builder BOOLEAN NOT NULL DEFAULT FALSE,
  ambiguous TEXT,
  PRIMARY KEY (user_id, village_id, upgrade_id),
  FOREIGN KEY (user_id, village_id)
    REFERENCES villages(user_id, village_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_active_upgrades_status_ends_at
  ON active_upgrades(status, ends_at);

CREATE INDEX IF NOT EXISTS idx_active_upgrades_user_village
  ON active_upgrades(user_id, village_id);
