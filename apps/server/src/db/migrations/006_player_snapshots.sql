-- Migration 006: Historical player rank, trophy, war-star & active loadout snapshots
-- One deduplicated daily snapshot per village, updated on each official API sync.

CREATE TABLE IF NOT EXISTS player_snapshots (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  village_id TEXT NOT NULL,
  recorded_day TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  town_hall INTEGER NOT NULL,
  trophies INTEGER NOT NULL DEFAULT 0,
  best_trophies INTEGER NOT NULL DEFAULT 0,
  builder_base_trophies INTEGER NOT NULL DEFAULT 0,
  war_stars INTEGER NOT NULL DEFAULT 0,
  attack_wins INTEGER NOT NULL DEFAULT 0,
  defense_wins INTEGER NOT NULL DEFAULT 0,
  donations INTEGER NOT NULL DEFAULT 0,
  league_name TEXT,
  active_super_troops JSONB NOT NULL DEFAULT '[]'::jsonb,
  equipped_gear JSONB NOT NULL DEFAULT '[]'::jsonb,
  FOREIGN KEY (user_id, village_id) REFERENCES villages (user_id, village_id) ON DELETE CASCADE,
  UNIQUE (user_id, village_id, recorded_day)
);

CREATE INDEX IF NOT EXISTS idx_player_snapshots_user_village_time
  ON player_snapshots (user_id, village_id, recorded_at DESC);
