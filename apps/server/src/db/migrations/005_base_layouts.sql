-- EiClash Milestone B: Persistent Base Builder layouts & shareable layout links

CREATE TABLE IF NOT EXISTS base_layouts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  village_id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'war',
  village_type TEXT NOT NULL DEFAULT 'home',
  layout_json JSONB NOT NULL,
  coc_layout_url TEXT,
  share_token TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (user_id, village_id)
    REFERENCES villages(user_id, village_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_base_layouts_user_village
  ON base_layouts(user_id, village_id, updated_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_base_layouts_share_token
  ON base_layouts(share_token)
  WHERE share_token IS NOT NULL;
