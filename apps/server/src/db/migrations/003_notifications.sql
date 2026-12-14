-- EiClashTracker Phase 4: Notifications preferences, push subscriptions, and idempotent delivery log

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  web_push_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  discord_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  discord_webhook_url TEXT,
  email_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  email_address TEXT,
  notify_finished BOOLEAN NOT NULL DEFAULT TRUE,
  notify_should_be_done BOOLEAN NOT NULL DEFAULT TRUE,
  notify_stale BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, endpoint)
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id
  ON push_subscriptions (user_id);

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  village_id TEXT NOT NULL,
  upgrade_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  event_kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL,
  error TEXT,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, village_id, upgrade_id, channel, event_kind)
);

CREATE INDEX IF NOT EXISTS idx_notification_deliveries_user_sent_at
  ON notification_deliveries (user_id, sent_at DESC);
