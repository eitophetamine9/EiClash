-- Migration 007: Public opt-in community gallery metadata for Base Builder layouts

ALTER TABLE base_layouts
  ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS clone_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_base_layouts_public_browse
  ON base_layouts (is_public, village_type, category, updated_at DESC)
  WHERE is_public = TRUE;
