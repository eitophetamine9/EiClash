import {
  notificationIdempotencyKey,
  type ActiveUpgrade,
  type BaseLayoutCategory,
  type BaseLayoutData,
  type BaseLayoutRecord,
  type Dataset,
  type DiscountSelection,
  type HeroEquippedGear,
  type NotificationChannel,
  type NotificationEventKind,
  type PlayerSnapshot,
  type Village,
  type VillageType,
} from '@eiclashtracker/core';
import type { Pool, PoolClient } from 'pg';
import {
  DuplicateEmailError,
  computeVillageNextPollAt,
  defaultNotificationPreferences,
  shouldOverwriteVillage,
  type ClaimDeliveryInput,
  type CreateSessionInput,
  type CreateUserInput,
  type DeliveryStatus,
  type DuePollTarget,
  type MigrateVillageEntry,
  type MigrateVillagesOptions,
  type MigrateVillagesResult,
  type NotificationDeliveryRecord,
  type NotificationPreferencesRecord,
  type NotificationUserTarget,
  type PublicBaseLayoutFilter,
  type PublicBaseLayoutShareRecord,
  type PublicShareRecord,
  type PublicUser,
  type PushSubscriptionRecord,
  type RecordPlayerSnapshotInput,
  type SessionRecord,
  type SessionWithUser,
  type StoredUser,
  type StoreRepository,
  type SyncWebhookRecord,
  type UpdateNotificationPreferencesInput,
  type UpsertBaseLayoutInput,
  type UpsertPushSubscriptionInput,
  type VillageRecord,
  type VillageShareRecord,
} from './repository';

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  display_name: string | null;
  created_at: Date | string;
}

interface SessionJoinRow {
  token_hash: string;
  user_id: string;
  session_created_at: Date | string;
  expires_at: Date | string;
  last_seen_at: Date | string;
  email: string;
  display_name: string | null;
  user_created_at: Date | string;
}

interface VillageRow {
  village_id: string;
  village_json: Village;
  discounts_json: DiscountSelection;
  updated_at: Date | string;
  last_api_sync_at?: string | number | null;
  last_api_error?: string | null;
}

interface DuePollTargetRow extends VillageRow {
  user_id: string;
  player_tag: string;
  next_poll_at: string | number | null;
}

interface ActiveUpgradeRow {
  upgrade_id: string;
  group_uid: string;
  item_id: number;
  village_type: ActiveUpgrade['village'];
  kind: ActiveUpgrade['kind'];
  from_level: number;
  to_level: number;
  ends_at: string | number;
  duration_sec: number | null;
  source: ActiveUpgrade['source'];
  created_at_ms: string | number;
  status: ActiveUpgrade['status'];
  status_at_ms: string | number | null;
  stale_reason: ActiveUpgrade['staleReason'] | null;
  helper_active: boolean;
  extra_builder: boolean;
  ambiguous: string | null;
}

interface NotificationPreferencesRow {
  user_id: string;
  web_push_enabled: boolean;
  discord_enabled: boolean;
  discord_webhook_url: string | null;
  email_enabled: boolean;
  email_address: string | null;
  notify_finished: boolean;
  notify_should_be_done: boolean;
  notify_stale: boolean;
  updated_at: Date | string;
}

interface NotificationUserJoinRow extends NotificationPreferencesRow {
  email: string;
}

interface PushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  created_at: Date | string;
}

interface NotificationDeliveryRow {
  id: string;
  user_id: string;
  village_id: string;
  upgrade_id: string;
  channel: NotificationChannel;
  event_kind: NotificationEventKind;
  title: string;
  body: string;
  status: DeliveryStatus;
  error: string | null;
  sent_at: Date | string;
}

interface VillageShareRow {
  token: string;
  user_id: string;
  village_id: string;
  created_at: Date | string;
  revoked_at: Date | string | null;
}

interface PublicShareJoinRow {
  token: string;
  created_at: Date | string;
  village_json: Village;
  discounts_json: DiscountSelection;
}

function mapNotificationPreferencesRow(
  row: NotificationPreferencesRow,
): NotificationPreferencesRecord {
  return {
    userId: row.user_id,
    webPushEnabled: row.web_push_enabled,
    discordEnabled: row.discord_enabled,
    discordWebhookUrl: row.discord_webhook_url,
    emailEnabled: row.email_enabled,
    emailAddress: row.email_address,
    notifyFinished: row.notify_finished,
    notifyShouldBeDone: row.notify_should_be_done,
    notifyStale: row.notify_stale,
    updatedAt: toIso(row.updated_at),
  };
}

function mapPushSubscriptionRow(row: PushSubscriptionRow): PushSubscriptionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    endpoint: row.endpoint,
    p256dh: row.p256dh,
    auth: row.auth,
    userAgent: row.user_agent,
    createdAt: toIso(row.created_at),
  };
}

function mapNotificationDeliveryRow(row: NotificationDeliveryRow): NotificationDeliveryRecord {
  return {
    id: row.id,
    userId: row.user_id,
    villageId: row.village_id,
    upgradeId: row.upgrade_id,
    channel: row.channel,
    eventKind: row.event_kind,
    title: row.title,
    body: row.body,
    status: row.status,
    error: row.error,
    sentAt: toIso(row.sent_at),
  };
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapVillageRow(row: VillageRow): VillageRecord {
  const lastApiSyncAt =
    row.last_api_sync_at !== undefined && row.last_api_sync_at !== null
      ? Number(row.last_api_sync_at)
      : (row.village_json.lastApiSyncAt ?? null);
  const lastApiError =
    row.last_api_error !== undefined
      ? row.last_api_error
      : (row.village_json.lastApiError ?? null);
  return {
    id: row.village_id,
    village: row.village_json,
    discounts: row.discounts_json ?? {},
    updatedAt: toIso(row.updated_at),
    lastApiSyncAt,
    lastApiError,
  };
}

function mapActiveUpgradeRow(row: ActiveUpgradeRow): ActiveUpgrade {
  const upgrade: ActiveUpgrade = {
    id: row.upgrade_id,
    groupUid: row.group_uid,
    itemId: row.item_id,
    village: row.village_type,
    kind: row.kind,
    fromLevel: row.from_level,
    toLevel: row.to_level,
    endsAt: Number(row.ends_at),
    source: row.source,
    createdAt: Number(row.created_at_ms),
    status: row.status,
  };
  if (row.duration_sec !== null) upgrade.durationSec = row.duration_sec;
  if (row.status_at_ms !== null) upgrade.statusAt = Number(row.status_at_ms);
  if (row.stale_reason !== null) upgrade.staleReason = row.stale_reason;
  if (row.helper_active) upgrade.helperActive = true;
  if (row.extra_builder) upgrade.extraBuilder = true;
  if (row.ambiguous !== null) upgrade.ambiguous = row.ambiguous;
  return upgrade;
}

async function upsertVillageWithClient(
  client: PoolClient,
  userId: string,
  villageId: string,
  village: Village,
  discounts: DiscountSelection,
  dataset?: Dataset,
): Promise<VillageRecord> {
  const nextPollAt = computeVillageNextPollAt(village, dataset);
  const lastApiSyncAt =
    typeof village.lastApiSyncAt === 'number' && Number.isFinite(village.lastApiSyncAt)
      ? Math.trunc(village.lastApiSyncAt)
      : null;
  const lastApiError = village.lastApiError ?? null;

  const result = await client.query<VillageRow>(
    `
      INSERT INTO villages (
        user_id,
        village_id,
        player_tag,
        name,
        town_hall_level,
        builder_hall_level,
        imported_at,
        export_timestamp,
        timer_base,
        dataset_version,
        village_json,
        discounts_json,
        last_api_sync_at,
        last_api_error,
        next_poll_at,
        updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, $13, $14, $15, NOW())
      ON CONFLICT (user_id, village_id)
      DO UPDATE SET
        player_tag = EXCLUDED.player_tag,
        name = EXCLUDED.name,
        town_hall_level = EXCLUDED.town_hall_level,
        builder_hall_level = EXCLUDED.builder_hall_level,
        imported_at = EXCLUDED.imported_at,
        export_timestamp = EXCLUDED.export_timestamp,
        timer_base = EXCLUDED.timer_base,
        dataset_version = EXCLUDED.dataset_version,
        village_json = EXCLUDED.village_json,
        discounts_json = EXCLUDED.discounts_json,
        last_api_sync_at = EXCLUDED.last_api_sync_at,
        last_api_error = EXCLUDED.last_api_error,
        next_poll_at = EXCLUDED.next_poll_at,
        updated_at = NOW()
      RETURNING village_id, village_json, discounts_json, last_api_sync_at, last_api_error, updated_at
    `,
    [
      userId,
      villageId,
      village.tag ?? null,
      village.name ?? null,
      village.townHall.value,
      village.builderHall?.value ?? null,
      Math.trunc(village.importedAt),
      village.exportTimestamp !== undefined ? Math.trunc(village.exportTimestamp) : null,
      Math.trunc(village.timerBase),
      village.datasetVersion,
      JSON.stringify(village),
      JSON.stringify(discounts),
      lastApiSyncAt,
      lastApiError,
      nextPollAt !== null ? Math.trunc(nextPollAt) : null,
    ],
  );

  // Keep normalized active_upgrades table synchronized for Phase 3/4 polling & notifications.
  await client.query(
    'DELETE FROM active_upgrades WHERE user_id = $1 AND village_id = $2',
    [userId, villageId],
  );

  for (const upgrade of village.upgrades) {
    await client.query(
      `
        INSERT INTO active_upgrades (
          user_id,
          village_id,
          upgrade_id,
          group_uid,
          item_id,
          village_type,
          kind,
          from_level,
          to_level,
          ends_at,
          duration_sec,
          source,
          created_at_ms,
          status,
          status_at_ms,
          stale_reason,
          helper_active,
          extra_builder,
          ambiguous
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
      `,
      [
        userId,
        villageId,
        upgrade.id,
        upgrade.groupUid,
        upgrade.itemId,
        upgrade.village,
        upgrade.kind,
        upgrade.fromLevel,
        upgrade.toLevel,
        Math.trunc(upgrade.endsAt),
        upgrade.durationSec !== undefined ? Math.trunc(upgrade.durationSec) : null,
        upgrade.source,
        Math.trunc(upgrade.createdAt),
        upgrade.status,
        upgrade.statusAt !== undefined ? Math.trunc(upgrade.statusAt) : null,
        upgrade.staleReason ?? null,
        Boolean(upgrade.helperActive),
        Boolean(upgrade.extraBuilder),
        upgrade.ambiguous ?? null,
      ],
    );
  }

  return mapVillageRow(result.rows[0]!);
}

export class PostgresRepository implements StoreRepository {
  readonly kind = 'postgres' as const;

  constructor(
    private readonly pool: Pool,
    private readonly dataset?: Dataset,
  ) {}

  async healthCheck(): Promise<boolean> {
    try {
      await this.pool.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async createUser(input: CreateUserInput): Promise<PublicUser> {
    const normalizedEmail = input.email.trim().toLowerCase();
    try {
      const result = await this.pool.query<UserRow>(
        `
          INSERT INTO users (id, email, password_hash, display_name)
          VALUES ($1, $2, $3, $4)
          RETURNING id, email, password_hash, display_name, created_at
        `,
        [input.id, normalizedEmail, input.passwordHash, input.displayName],
      );
      const row = result.rows[0]!;
      return {
        id: row.id,
        email: row.email,
        displayName: row.display_name,
        createdAt: toIso(row.created_at),
      };
    } catch (err: unknown) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: string }).code === '23505'
      ) {
        throw new DuplicateEmailError(normalizedEmail);
      }
      throw err;
    }
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const result = await this.pool.query<UserRow>(
      `
        SELECT id, email, password_hash, display_name, created_at
        FROM users
        WHERE email = $1
      `,
      [email.trim().toLowerCase()],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      passwordHash: row.password_hash,
      displayName: row.display_name,
      createdAt: toIso(row.created_at),
    };
  }

  async findUserById(id: string): Promise<PublicUser | null> {
    const result = await this.pool.query<UserRow>(
      `
        SELECT id, email, password_hash, display_name, created_at
        FROM users
        WHERE id = $1
      `,
      [id],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      displayName: row.display_name,
      createdAt: toIso(row.created_at),
    };
  }

  async createSession(input: CreateSessionInput): Promise<SessionRecord> {
    const result = await this.pool.query<{
      token_hash: string;
      user_id: string;
      created_at: Date | string;
      expires_at: Date | string;
      last_seen_at: Date | string;
    }>(
      `
        INSERT INTO sessions (token_hash, user_id, expires_at)
        VALUES ($1, $2, $3)
        RETURNING token_hash, user_id, created_at, expires_at, last_seen_at
      `,
      [input.tokenHash, input.userId, input.expiresAt.toISOString()],
    );
    const row = result.rows[0]!;
    return {
      tokenHash: row.token_hash,
      userId: row.user_id,
      createdAt: toIso(row.created_at),
      expiresAt: toIso(row.expires_at),
      lastSeenAt: toIso(row.last_seen_at),
    };
  }

  async findSessionWithUser(tokenHash: string, now = new Date()): Promise<SessionWithUser | null> {
    const result = await this.pool.query<SessionJoinRow>(
      `
        SELECT
          s.token_hash,
          s.user_id,
          s.created_at AS session_created_at,
          s.expires_at,
          s.last_seen_at,
          u.email,
          u.display_name,
          u.created_at AS user_created_at
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = $1 AND s.expires_at > $2
      `,
      [tokenHash, now.toISOString()],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      session: {
        tokenHash: row.token_hash,
        userId: row.user_id,
        createdAt: toIso(row.session_created_at),
        expiresAt: toIso(row.expires_at),
        lastSeenAt: toIso(row.last_seen_at),
      },
      user: {
        id: row.user_id,
        email: row.email,
        displayName: row.display_name,
        createdAt: toIso(row.user_created_at),
      },
    };
  }

  async touchSession(tokenHash: string, now = new Date()): Promise<void> {
    await this.pool.query(
      'UPDATE sessions SET last_seen_at = $2 WHERE token_hash = $1',
      [tokenHash, now.toISOString()],
    );
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
  }

  async deleteExpiredSessions(now = new Date()): Promise<number> {
    const result = await this.pool.query(
      'DELETE FROM sessions WHERE expires_at <= $1',
      [now.toISOString()],
    );
    return result.rowCount ?? 0;
  }

  async listVillages(userId: string): Promise<VillageRecord[]> {
    const result = await this.pool.query<VillageRow>(
      `
        SELECT village_id, village_json, discounts_json, last_api_sync_at, last_api_error, updated_at
        FROM villages
        WHERE user_id = $1
        ORDER BY updated_at DESC, village_id ASC
      `,
      [userId],
    );
    return result.rows.map(mapVillageRow);
  }

  async getVillage(userId: string, villageId: string): Promise<VillageRecord | null> {
    const result = await this.pool.query<VillageRow>(
      `
        SELECT village_id, village_json, discounts_json, last_api_sync_at, last_api_error, updated_at
        FROM villages
        WHERE user_id = $1 AND village_id = $2
      `,
      [userId, villageId],
    );
    const row = result.rows[0];
    return row ? mapVillageRow(row) : null;
  }

  async upsertVillage(
    userId: string,
    villageId: string,
    village: Village,
    discounts?: DiscountSelection,
  ): Promise<VillageRecord> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      let effectiveDiscounts: DiscountSelection;
      if (discounts !== undefined) {
        effectiveDiscounts = discounts;
      } else {
        const existing = await client.query<{ discounts_json: DiscountSelection }>(
          'SELECT discounts_json FROM villages WHERE user_id = $1 AND village_id = $2 FOR UPDATE',
          [userId, villageId],
        );
        effectiveDiscounts = existing.rows[0]?.discounts_json ?? {};
      }

      const record = await upsertVillageWithClient(
        client,
        userId,
        villageId,
        village,
        effectiveDiscounts,
        this.dataset,
      );
      await client.query('COMMIT');
      return record;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async deleteVillage(userId: string, villageId: string): Promise<boolean> {
    const result = await this.pool.query(
      'DELETE FROM villages WHERE user_id = $1 AND village_id = $2',
      [userId, villageId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async migrateVillages(
    userId: string,
    entries: MigrateVillageEntry[],
    options: MigrateVillagesOptions = {},
  ): Promise<MigrateVillagesResult> {
    const force = options.force === true;
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const existingRows = await client.query<VillageRow>(
        `
          SELECT village_id, village_json, discounts_json, updated_at
          FROM villages
          WHERE user_id = $1
          FOR UPDATE
        `,
        [userId],
      );

      const existingMap = new Map<string, VillageRecord>();
      for (const row of existingRows.rows) {
        const record = mapVillageRow(row);
        existingMap.set(record.id, record);
      }

      let imported = 0;
      let skipped = 0;

      for (const entry of entries) {
        const villageId = entry.village.id;
        const existing = existingMap.get(villageId);

        if (existing && !shouldOverwriteVillage(existing, entry.village, force)) {
          skipped += 1;
          continue;
        }

        const effectiveDiscounts: DiscountSelection =
          entry.discounts !== undefined
            ? entry.discounts
            : existing
              ? existing.discounts
              : {};

        const saved = await upsertVillageWithClient(
          client,
          userId,
          villageId,
          entry.village,
          effectiveDiscounts,
          this.dataset,
        );
        existingMap.set(villageId, saved);
        imported += 1;
      }

      const finalRows = await client.query<VillageRow>(
        `
          SELECT village_id, village_json, discounts_json, last_api_sync_at, last_api_error, updated_at
          FROM villages
          WHERE user_id = $1
          ORDER BY updated_at DESC, village_id ASC
        `,
        [userId],
      );

      await client.query('COMMIT');
      return {
        imported,
        skipped,
        villages: finalRows.rows.map(mapVillageRow),
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async listActiveUpgrades(userId: string, villageId: string): Promise<ActiveUpgrade[]> {
    const result = await this.pool.query<ActiveUpgradeRow>(
      `
        SELECT
          upgrade_id,
          group_uid,
          item_id,
          village_type,
          kind,
          from_level,
          to_level,
          ends_at,
          duration_sec,
          source,
          created_at_ms,
          status,
          status_at_ms,
          stale_reason,
          helper_active,
          extra_builder,
          ambiguous
        FROM active_upgrades
        WHERE user_id = $1 AND village_id = $2
        ORDER BY ends_at ASC, upgrade_id ASC
      `,
      [userId, villageId],
    );
    return result.rows.map(mapActiveUpgradeRow);
  }

  async updateVillageTag(
    userId: string,
    villageId: string,
    tag: string | null,
  ): Promise<VillageRecord | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query<VillageRow>(
        `
          SELECT village_id, village_json, discounts_json, last_api_sync_at, last_api_error, updated_at
          FROM villages
          WHERE user_id = $1 AND village_id = $2
          FOR UPDATE
        `,
        [userId, villageId],
      );
      const row = existing.rows[0];
      if (!row) {
        await client.query('ROLLBACK');
        return null;
      }

      const nextVillage: Village = { ...row.village_json };
      if (tag) {
        nextVillage.tag = tag;
      } else {
        delete nextVillage.tag;
      }
      const nextPollAt = computeVillageNextPollAt(nextVillage, this.dataset);

      const updated = await client.query<VillageRow>(
        `
          UPDATE villages
          SET
            player_tag = $3,
            village_json = $4::jsonb,
            next_poll_at = $5,
            updated_at = NOW()
          WHERE user_id = $1 AND village_id = $2
          RETURNING village_id, village_json, discounts_json, last_api_sync_at, last_api_error, updated_at
        `,
        [
          userId,
          villageId,
          tag,
          JSON.stringify(nextVillage),
          nextPollAt !== null ? Math.trunc(nextPollAt) : null,
        ],
      );
      await client.query('COMMIT');
      return mapVillageRow(updated.rows[0]!);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async listDuePollTargets(now: number, limit: number): Promise<DuePollTarget[]> {
    const result = await this.pool.query<DuePollTargetRow>(
      `
        SELECT
          user_id,
          village_id,
          player_tag,
          next_poll_at,
          village_json,
          discounts_json,
          last_api_sync_at,
          last_api_error,
          updated_at
        FROM villages
        WHERE player_tag IS NOT NULL
          AND (next_poll_at IS NULL OR next_poll_at <= $1)
        ORDER BY next_poll_at ASC NULLS FIRST, village_id ASC
        LIMIT $2
      `,
      [Math.trunc(now), Math.max(0, Math.trunc(limit))],
    );
    return result.rows.map((row) => ({
      userId: row.user_id,
      villageId: row.village_id,
      playerTag: row.player_tag,
      nextPollAt: row.next_poll_at !== null ? Number(row.next_poll_at) : null,
      record: mapVillageRow(row),
    }));
  }

  async updatePollSchedule(
    userId: string,
    villageId: string,
    nextPollAt: number | null,
    lastApiSyncAt?: number | null,
    lastApiError?: string | null,
  ): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query<{ village_json: Village }>(
        'SELECT village_json FROM villages WHERE user_id = $1 AND village_id = $2 FOR UPDATE',
        [userId, villageId],
      );
      const row = existing.rows[0];
      if (!row) {
        await client.query('ROLLBACK');
        return;
      }

      const nextVillage: Village = { ...row.village_json };
      if (lastApiSyncAt !== undefined) {
        if (lastApiSyncAt !== null) nextVillage.lastApiSyncAt = lastApiSyncAt;
        else delete nextVillage.lastApiSyncAt;
      }
      if (lastApiError !== undefined) {
        if (lastApiError !== null) nextVillage.lastApiError = lastApiError;
        else delete nextVillage.lastApiError;
      }

      await client.query(
        `
          UPDATE villages
          SET
            next_poll_at = $3,
            last_api_sync_at = COALESCE($4, last_api_sync_at),
            last_api_error = CASE WHEN $5::boolean THEN $6 ELSE last_api_error END,
            village_json = $7::jsonb
          WHERE user_id = $1 AND village_id = $2
        `,
        [
          userId,
          villageId,
          nextPollAt !== null ? Math.trunc(nextPollAt) : null,
          lastApiSyncAt !== undefined && lastApiSyncAt !== null ? Math.trunc(lastApiSyncAt) : null,
          lastApiError !== undefined,
          lastApiError ?? null,
          JSON.stringify(nextVillage),
        ],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getNotificationPreferences(userId: string): Promise<NotificationPreferencesRecord> {
    const result = await this.pool.query<NotificationPreferencesRow>(
      `
        SELECT
          user_id,
          web_push_enabled,
          discord_enabled,
          discord_webhook_url,
          email_enabled,
          email_address,
          notify_finished,
          notify_should_be_done,
          notify_stale,
          updated_at
        FROM notification_preferences
        WHERE user_id = $1
      `,
      [userId],
    );
    const row = result.rows[0];
    return row ? mapNotificationPreferencesRow(row) : defaultNotificationPreferences(userId);
  }

  async upsertNotificationPreferences(
    userId: string,
    input: UpdateNotificationPreferencesInput,
  ): Promise<NotificationPreferencesRecord> {
    const current = await this.getNotificationPreferences(userId);
    const merged = {
      webPushEnabled: input.webPushEnabled ?? current.webPushEnabled,
      discordEnabled: input.discordEnabled ?? current.discordEnabled,
      discordWebhookUrl:
        input.discordWebhookUrl !== undefined ? input.discordWebhookUrl : current.discordWebhookUrl,
      emailEnabled: input.emailEnabled ?? current.emailEnabled,
      emailAddress: input.emailAddress !== undefined ? input.emailAddress : current.emailAddress,
      notifyFinished: input.notifyFinished ?? current.notifyFinished,
      notifyShouldBeDone: input.notifyShouldBeDone ?? current.notifyShouldBeDone,
      notifyStale: input.notifyStale ?? current.notifyStale,
    };

    const result = await this.pool.query<NotificationPreferencesRow>(
      `
        INSERT INTO notification_preferences (
          user_id,
          web_push_enabled,
          discord_enabled,
          discord_webhook_url,
          email_enabled,
          email_address,
          notify_finished,
          notify_should_be_done,
          notify_stale,
          updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
        ON CONFLICT (user_id)
        DO UPDATE SET
          web_push_enabled = EXCLUDED.web_push_enabled,
          discord_enabled = EXCLUDED.discord_enabled,
          discord_webhook_url = EXCLUDED.discord_webhook_url,
          email_enabled = EXCLUDED.email_enabled,
          email_address = EXCLUDED.email_address,
          notify_finished = EXCLUDED.notify_finished,
          notify_should_be_done = EXCLUDED.notify_should_be_done,
          notify_stale = EXCLUDED.notify_stale,
          updated_at = NOW()
        RETURNING
          user_id,
          web_push_enabled,
          discord_enabled,
          discord_webhook_url,
          email_enabled,
          email_address,
          notify_finished,
          notify_should_be_done,
          notify_stale,
          updated_at
      `,
      [
        userId,
        merged.webPushEnabled,
        merged.discordEnabled,
        merged.discordWebhookUrl,
        merged.emailEnabled,
        merged.emailAddress,
        merged.notifyFinished,
        merged.notifyShouldBeDone,
        merged.notifyStale,
      ],
    );
    return mapNotificationPreferencesRow(result.rows[0]!);
  }

  async upsertPushSubscription(
    input: UpsertPushSubscriptionInput,
  ): Promise<PushSubscriptionRecord> {
    const result = await this.pool.query<PushSubscriptionRow>(
      `
        INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (user_id, endpoint)
        DO UPDATE SET
          p256dh = EXCLUDED.p256dh,
          auth = EXCLUDED.auth,
          user_agent = EXCLUDED.user_agent
        RETURNING id, user_id, endpoint, p256dh, auth, user_agent, created_at
      `,
      [input.id, input.userId, input.endpoint, input.p256dh, input.auth, input.userAgent],
    );
    return mapPushSubscriptionRow(result.rows[0]!);
  }

  async deletePushSubscription(userId: string, endpoint: string): Promise<boolean> {
    const result = await this.pool.query(
      'DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2',
      [userId, endpoint],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async listPushSubscriptions(userId: string): Promise<PushSubscriptionRecord[]> {
    const result = await this.pool.query<PushSubscriptionRow>(
      `
        SELECT id, user_id, endpoint, p256dh, auth, user_agent, created_at
        FROM push_subscriptions
        WHERE user_id = $1
        ORDER BY created_at DESC
      `,
      [userId],
    );
    return result.rows.map(mapPushSubscriptionRow);
  }

  async claimDelivery(input: ClaimDeliveryInput): Promise<boolean> {
    const result = await this.pool.query(
      `
        INSERT INTO notification_deliveries (
          id,
          user_id,
          village_id,
          upgrade_id,
          channel,
          event_kind,
          title,
          body,
          status,
          error,
          sent_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', NULL, $9)
        ON CONFLICT (user_id, village_id, upgrade_id, channel, event_kind)
        DO NOTHING
      `,
      [
        input.id,
        input.userId,
        input.villageId,
        input.upgradeId,
        input.channel,
        input.eventKind,
        input.title,
        input.body,
        (input.sentAt ?? new Date()).toISOString(),
      ],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async updateDeliveryStatus(
    id: string,
    status: DeliveryStatus,
    error: string | null = null,
  ): Promise<void> {
    await this.pool.query(
      'UPDATE notification_deliveries SET status = $2, error = $3 WHERE id = $1',
      [id, status, error],
    );
  }

  async listDeliveryKeys(userId: string): Promise<Set<string>> {
    const result = await this.pool.query<{
      village_id: string;
      upgrade_id: string;
      channel: NotificationChannel;
      event_kind: NotificationEventKind;
    }>(
      `
        SELECT village_id, upgrade_id, channel, event_kind
        FROM notification_deliveries
        WHERE user_id = $1
      `,
      [userId],
    );
    const keys = new Set<string>();
    for (const row of result.rows) {
      keys.add(
        notificationIdempotencyKey(row.village_id, row.upgrade_id, row.channel, row.event_kind),
      );
    }
    return keys;
  }

  async listDeliveries(userId: string, limit = 30): Promise<NotificationDeliveryRecord[]> {
    const result = await this.pool.query<NotificationDeliveryRow>(
      `
        SELECT
          id,
          user_id,
          village_id,
          upgrade_id,
          channel,
          event_kind,
          title,
          body,
          status,
          error,
          sent_at
        FROM notification_deliveries
        WHERE user_id = $1
        ORDER BY sent_at DESC, id DESC
        LIMIT $2
      `,
      [userId, Math.max(0, Math.trunc(limit))],
    );
    return result.rows.map(mapNotificationDeliveryRow);
  }

  async listNotificationUsers(): Promise<NotificationUserTarget[]> {
    const result = await this.pool.query<NotificationUserJoinRow>(
      `
        SELECT
          p.user_id,
          u.email,
          p.web_push_enabled,
          p.discord_enabled,
          p.discord_webhook_url,
          p.email_enabled,
          p.email_address,
          p.notify_finished,
          p.notify_should_be_done,
          p.notify_stale,
          p.updated_at
        FROM notification_preferences p
        JOIN users u ON u.id = p.user_id
        WHERE p.web_push_enabled = TRUE
           OR p.discord_enabled = TRUE
           OR p.email_enabled = TRUE
      `,
    );
    return result.rows.map((row) => ({
      userId: row.user_id,
      email: row.email,
      preferences: mapNotificationPreferencesRow(row),
    }));
  }

  async createOrGetShare(
    userId: string,
    villageId: string,
    token: string,
  ): Promise<VillageShareRecord | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const villageCheck = await client.query(
        'SELECT 1 FROM villages WHERE user_id = $1 AND village_id = $2 FOR SHARE',
        [userId, villageId],
      );
      if ((villageCheck.rowCount ?? 0) === 0) {
        await client.query('ROLLBACK');
        return null;
      }

      const existing = await client.query<VillageShareRow>(
        `
          SELECT token, user_id, village_id, created_at, revoked_at
          FROM village_shares
          WHERE user_id = $1 AND village_id = $2 AND revoked_at IS NULL
          LIMIT 1
        `,
        [userId, villageId],
      );
      if (existing.rows[0]) {
        await client.query('COMMIT');
        const row = existing.rows[0];
        return {
          token: row.token,
          userId: row.user_id,
          villageId: row.village_id,
          createdAt: toIso(row.created_at),
          revokedAt: row.revoked_at ? toIso(row.revoked_at) : null,
        };
      }

      const inserted = await client.query<VillageShareRow>(
        `
          INSERT INTO village_shares (token, user_id, village_id)
          VALUES ($1, $2, $3)
          RETURNING token, user_id, village_id, created_at, revoked_at
        `,
        [token, userId, villageId],
      );
      await client.query('COMMIT');
      const row = inserted.rows[0]!;
      return {
        token: row.token,
        userId: row.user_id,
        villageId: row.village_id,
        createdAt: toIso(row.created_at),
        revokedAt: row.revoked_at ? toIso(row.revoked_at) : null,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async revokeShare(userId: string, villageId: string): Promise<boolean> {
    const result = await this.pool.query(
      `
        UPDATE village_shares
        SET revoked_at = NOW()
        WHERE user_id = $1 AND village_id = $2 AND revoked_at IS NULL
      `,
      [userId, villageId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async getShareByToken(token: string): Promise<PublicShareRecord | null> {
    const result = await this.pool.query<PublicShareJoinRow>(
      `
        SELECT
          s.token,
          s.created_at,
          v.village_json,
          v.discounts_json
        FROM village_shares s
        JOIN villages v
          ON v.user_id = s.user_id AND v.village_id = s.village_id
        WHERE s.token = $1 AND s.revoked_at IS NULL
        LIMIT 1
      `,
      [token],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      token: row.token,
      sharedAt: toIso(row.created_at),
      village: row.village_json,
      discounts: row.discounts_json ?? {},
    };
  }

  async listBaseLayouts(userId: string, villageId: string): Promise<BaseLayoutRecord[]> {
    interface BaseLayoutRow {
      id: string;
      village_id: string;
      name: string;
      category: BaseLayoutCategory;
      village_type: VillageType;
      layout_json: BaseLayoutData;
      coc_layout_url: string | null;
      share_token: string | null;
      is_public: boolean;
      tags: string[];
      clone_count: number;
      updated_at: Date | string;
    }
    const result = await this.pool.query<BaseLayoutRow>(
      `
        SELECT id, village_id, name, category, village_type, layout_json, coc_layout_url, share_token, is_public, tags, clone_count, updated_at
        FROM base_layouts
        WHERE user_id = $1 AND village_id = $2
        ORDER BY updated_at DESC, id ASC
      `,
      [userId, villageId],
    );
    return result.rows.map((r) => ({
      id: r.id,
      villageId: r.village_id,
      name: r.name,
      category: r.category,
      villageType: r.village_type,
      layout: r.layout_json,
      cocLayoutUrl: r.coc_layout_url,
      shareToken: r.share_token,
      isPublic: Boolean(r.is_public),
      tags: Array.isArray(r.tags) ? r.tags : [],
      cloneCount: r.clone_count ?? 0,
      updatedAt: toIso(r.updated_at),
    }));
  }

  async getBaseLayout(
    userId: string,
    villageId: string,
    layoutId: string,
  ): Promise<BaseLayoutRecord | null> {
    interface BaseLayoutRow {
      id: string;
      village_id: string;
      name: string;
      category: BaseLayoutCategory;
      village_type: VillageType;
      layout_json: BaseLayoutData;
      coc_layout_url: string | null;
      share_token: string | null;
      is_public: boolean;
      tags: string[];
      clone_count: number;
      updated_at: Date | string;
    }
    const result = await this.pool.query<BaseLayoutRow>(
      `
        SELECT id, village_id, name, category, village_type, layout_json, coc_layout_url, share_token, is_public, tags, clone_count, updated_at
        FROM base_layouts
        WHERE id = $1 AND user_id = $2 AND village_id = $3
        LIMIT 1
      `,
      [layoutId, userId, villageId],
    );
    const r = result.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      villageId: r.village_id,
      name: r.name,
      category: r.category,
      villageType: r.village_type,
      layout: r.layout_json,
      cocLayoutUrl: r.coc_layout_url,
      shareToken: r.share_token,
      isPublic: Boolean(r.is_public),
      tags: Array.isArray(r.tags) ? r.tags : [],
      cloneCount: r.clone_count ?? 0,
      updatedAt: toIso(r.updated_at),
    };
  }

  async upsertBaseLayout(input: UpsertBaseLayoutInput): Promise<BaseLayoutRecord | null> {
    interface BaseLayoutRow {
      id: string;
      village_id: string;
      name: string;
      category: BaseLayoutCategory;
      village_type: VillageType;
      layout_json: BaseLayoutData;
      coc_layout_url: string | null;
      share_token: string | null;
      is_public: boolean;
      tags: string[];
      clone_count: number;
      updated_at: Date | string;
    }
    const villageExists = await this.pool.query(
      'SELECT 1 FROM villages WHERE user_id = $1 AND village_id = $2 LIMIT 1',
      [input.userId, input.villageId],
    );
    if (villageExists.rowCount === 0) return null;

    const result = await this.pool.query<BaseLayoutRow>(
      `
        INSERT INTO base_layouts (
          id, user_id, village_id, name, category, village_type, layout_json, coc_layout_url, share_token, is_public, tags, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11::jsonb, NOW())
        ON CONFLICT (id) DO UPDATE
          SET name = EXCLUDED.name,
              category = EXCLUDED.category,
              village_type = EXCLUDED.village_type,
              layout_json = EXCLUDED.layout_json,
              coc_layout_url = EXCLUDED.coc_layout_url,
              share_token = COALESCE(base_layouts.share_token, EXCLUDED.share_token),
              is_public = EXCLUDED.is_public,
              tags = EXCLUDED.tags,
              updated_at = NOW()
        WHERE base_layouts.user_id = $2 AND base_layouts.village_id = $3
        RETURNING id, village_id, name, category, village_type, layout_json, coc_layout_url, share_token, is_public, tags, clone_count, updated_at
      `,
      [
        input.id,
        input.userId,
        input.villageId,
        input.name,
        input.category,
        input.villageType,
        JSON.stringify(input.layout),
        input.cocLayoutUrl,
        input.shareToken,
        Boolean(input.isPublic),
        JSON.stringify(input.tags ?? []),
      ],
    );
    const r = result.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      villageId: r.village_id,
      name: r.name,
      category: r.category,
      villageType: r.village_type,
      layout: r.layout_json,
      cocLayoutUrl: r.coc_layout_url,
      shareToken: r.share_token,
      isPublic: Boolean(r.is_public),
      tags: Array.isArray(r.tags) ? r.tags : [],
      cloneCount: r.clone_count ?? 0,
      updatedAt: toIso(r.updated_at),
    };
  }

  async deleteBaseLayout(userId: string, villageId: string, layoutId: string): Promise<boolean> {
    const result = await this.pool.query(
      'DELETE FROM base_layouts WHERE id = $1 AND user_id = $2 AND village_id = $3',
      [layoutId, userId, villageId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async getBaseLayoutByShareToken(token: string): Promise<PublicBaseLayoutShareRecord | null> {
    interface PublicLayoutRow {
      share_token: string;
      name: string;
      category: BaseLayoutCategory;
      village_type: VillageType;
      layout_json: BaseLayoutData;
      coc_layout_url: string | null;
      tags: string[];
      clone_count: number;
      updated_at: Date | string;
    }
    const result = await this.pool.query<PublicLayoutRow>(
      `
        SELECT share_token, name, category, village_type, layout_json, coc_layout_url, tags, clone_count, updated_at
        FROM base_layouts
        WHERE share_token = $1
        LIMIT 1
      `,
      [token],
    );
    const r = result.rows[0];
    if (!r) return null;
    return {
      token: r.share_token,
      name: r.name,
      category: r.category,
      villageType: r.village_type,
      layout: r.layout_json,
      cocLayoutUrl: r.coc_layout_url,
      tags: Array.isArray(r.tags) ? r.tags : [],
      cloneCount: r.clone_count ?? 0,
      updatedAt: toIso(r.updated_at),
    };
  }

  async listPublicBaseLayouts(
    filter: PublicBaseLayoutFilter = {},
  ): Promise<PublicBaseLayoutShareRecord[]> {
    interface PublicLayoutRow {
      share_token: string;
      name: string;
      category: BaseLayoutCategory;
      village_type: VillageType;
      layout_json: BaseLayoutData;
      coc_layout_url: string | null;
      tags: string[];
      clone_count: number;
      updated_at: Date | string;
    }
    const clauses: string[] = ['is_public = TRUE', 'share_token IS NOT NULL'];
    const params: unknown[] = [];
    if (filter.villageType) {
      params.push(filter.villageType);
      clauses.push(`village_type = $${params.length}`);
    }
    if (filter.category) {
      params.push(filter.category);
      clauses.push(`category = $${params.length}`);
    }
    if (filter.townHallLevel) {
      params.push(filter.townHallLevel);
      clauses.push(`(layout_json->>'townHallLevel')::int = $${params.length}`);
    }
    params.push(Math.max(1, Math.min(60, Math.trunc(filter.limit ?? 30))));
    const result = await this.pool.query<PublicLayoutRow>(
      `
        SELECT share_token, name, category, village_type, layout_json, coc_layout_url, tags, clone_count, updated_at
        FROM base_layouts
        WHERE ${clauses.join(' AND ')}
        ORDER BY clone_count DESC, updated_at DESC
        LIMIT $${params.length}
      `,
      params,
    );
    return result.rows.map((r) => ({
      token: r.share_token,
      name: r.name,
      category: r.category,
      villageType: r.village_type,
      layout: r.layout_json,
      cocLayoutUrl: r.coc_layout_url,
      tags: Array.isArray(r.tags) ? r.tags : [],
      cloneCount: r.clone_count ?? 0,
      updatedAt: toIso(r.updated_at),
    }));
  }

  async incrementPublicLayoutCloneCount(token: string): Promise<PublicBaseLayoutShareRecord | null> {
    interface PublicLayoutRow {
      share_token: string;
      name: string;
      category: BaseLayoutCategory;
      village_type: VillageType;
      layout_json: BaseLayoutData;
      coc_layout_url: string | null;
      tags: string[];
      clone_count: number;
      updated_at: Date | string;
    }
    const result = await this.pool.query<PublicLayoutRow>(
      `
        UPDATE base_layouts
        SET clone_count = clone_count + 1
        WHERE share_token = $1 AND is_public = TRUE
        RETURNING share_token, name, category, village_type, layout_json, coc_layout_url, tags, clone_count, updated_at
      `,
      [token],
    );
    const r = result.rows[0];
    if (!r) return null;
    return {
      token: r.share_token,
      name: r.name,
      category: r.category,
      villageType: r.village_type,
      layout: r.layout_json,
      cocLayoutUrl: r.coc_layout_url,
      tags: Array.isArray(r.tags) ? r.tags : [],
      cloneCount: r.clone_count ?? 0,
      updatedAt: toIso(r.updated_at),
    };
  }

  async recordPlayerSnapshot(input: RecordPlayerSnapshotInput): Promise<PlayerSnapshot | null> {
    const day = input.recordedAt.toISOString().slice(0, 10);
    interface SnapshotRow {
      id: string;
      village_id: string;
      recorded_at: Date | string;
      town_hall: number;
      trophies: number;
      best_trophies: number;
      builder_base_trophies: number;
      war_stars: number;
      attack_wins: number;
      defense_wins: number;
      donations: number;
      league_name: string | null;
      active_super_troops: string[];
      equipped_gear: HeroEquippedGear[];
    }
    const result = await this.pool.query<SnapshotRow>(
      `
        INSERT INTO player_snapshots (
          id, user_id, village_id, recorded_day, recorded_at,
          town_hall, trophies, best_trophies, builder_base_trophies,
          war_stars, attack_wins, defense_wins, donations,
          league_name, active_super_troops, equipped_gear
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16::jsonb)
        ON CONFLICT (user_id, village_id, recorded_day) DO UPDATE SET
          recorded_at = EXCLUDED.recorded_at,
          town_hall = EXCLUDED.town_hall,
          trophies = EXCLUDED.trophies,
          best_trophies = EXCLUDED.best_trophies,
          builder_base_trophies = EXCLUDED.builder_base_trophies,
          war_stars = EXCLUDED.war_stars,
          attack_wins = EXCLUDED.attack_wins,
          defense_wins = EXCLUDED.defense_wins,
          donations = EXCLUDED.donations,
          league_name = EXCLUDED.league_name,
          active_super_troops = EXCLUDED.active_super_troops,
          equipped_gear = EXCLUDED.equipped_gear
        RETURNING
          id, village_id, recorded_at, town_hall, trophies, best_trophies,
          builder_base_trophies, war_stars, attack_wins, defense_wins,
          donations, league_name, active_super_troops, equipped_gear
      `,
      [
        input.id,
        input.userId,
        input.villageId,
        day,
        input.recordedAt,
        input.townHall,
        input.trophies,
        input.bestTrophies,
        input.builderBaseTrophies,
        input.warStars,
        input.attackWins,
        input.defenseWins,
        input.donations,
        input.leagueName,
        JSON.stringify(input.activeSuperTroops),
        JSON.stringify(input.equippedGear),
      ],
    );
    const r = result.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      villageId: r.village_id,
      recordedAt: toIso(r.recorded_at),
      townHall: r.town_hall,
      trophies: r.trophies,
      bestTrophies: r.best_trophies,
      builderBaseTrophies: r.builder_base_trophies,
      warStars: r.war_stars,
      attackWins: r.attack_wins,
      defenseWins: r.defense_wins,
      donations: r.donations,
      leagueName: r.league_name,
      activeSuperTroops: Array.isArray(r.active_super_troops) ? r.active_super_troops : [],
      equippedGear: Array.isArray(r.equipped_gear) ? r.equipped_gear : [],
    };
  }

  async listPlayerSnapshots(
    userId: string,
    villageId: string,
    limit = 90,
  ): Promise<PlayerSnapshot[]> {
    interface SnapshotRow {
      id: string;
      village_id: string;
      recorded_at: Date | string;
      town_hall: number;
      trophies: number;
      best_trophies: number;
      builder_base_trophies: number;
      war_stars: number;
      attack_wins: number;
      defense_wins: number;
      donations: number;
      league_name: string | null;
      active_super_troops: string[];
      equipped_gear: HeroEquippedGear[];
    }
    const result = await this.pool.query<SnapshotRow>(
      `
        SELECT
          id, village_id, recorded_at, town_hall, trophies, best_trophies,
          builder_base_trophies, war_stars, attack_wins, defense_wins,
          donations, league_name, active_super_troops, equipped_gear
        FROM (
          SELECT *
          FROM player_snapshots
          WHERE user_id = $1 AND village_id = $2
          ORDER BY recorded_at DESC
          LIMIT $3
        ) recent
        ORDER BY recorded_at ASC
      `,
      [userId, villageId, Math.max(1, Math.min(365, Math.trunc(limit)))],
    );
    return result.rows.map((r) => ({
      id: r.id,
      villageId: r.village_id,
      recordedAt: toIso(r.recorded_at),
      townHall: r.town_hall,
      trophies: r.trophies,
      bestTrophies: r.best_trophies,
      builderBaseTrophies: r.builder_base_trophies,
      warStars: r.war_stars,
      attackWins: r.attack_wins,
      defenseWins: r.defense_wins,
      donations: r.donations,
      leagueName: r.league_name,
      activeSuperTroops: Array.isArray(r.active_super_troops) ? r.active_super_troops : [],
      equippedGear: Array.isArray(r.equipped_gear) ? r.equipped_gear : [],
    }));
  }

  async getSyncWebhook(userId: string, villageId: string): Promise<SyncWebhookRecord | null> {
    interface Row {
      token: string;
      user_id: string;
      village_id: string;
      created_at: Date | string;
      last_used_at: Date | string | null;
    }
    const res = await this.pool.query<Row>(
      `
        SELECT token, user_id, village_id, created_at, last_used_at
        FROM sync_webhooks
        WHERE user_id = $1 AND village_id = $2
        LIMIT 1
      `,
      [userId, villageId],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      token: r.token,
      userId: r.user_id,
      villageId: r.village_id,
      createdAt: toIso(r.created_at),
      lastUsedAt: r.last_used_at ? toIso(r.last_used_at) : null,
    };
  }

  async upsertSyncWebhook(
    userId: string,
    villageId: string,
    token: string,
  ): Promise<SyncWebhookRecord | null> {
    const exists = await this.pool.query(
      'SELECT 1 FROM villages WHERE user_id = $1 AND village_id = $2 LIMIT 1',
      [userId, villageId],
    );
    if ((exists.rowCount ?? 0) === 0) return null;

    interface Row {
      token: string;
      user_id: string;
      village_id: string;
      created_at: Date | string;
      last_used_at: Date | string | null;
    }
    const res = await this.pool.query<Row>(
      `
        INSERT INTO sync_webhooks (token, user_id, village_id, created_at, last_used_at)
        VALUES ($1, $2, $3, NOW(), NULL)
        ON CONFLICT (user_id, village_id) DO UPDATE SET
          token = EXCLUDED.token,
          created_at = NOW(),
          last_used_at = NULL
        RETURNING token, user_id, village_id, created_at, last_used_at
      `,
      [token, userId, villageId],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      token: r.token,
      userId: r.user_id,
      villageId: r.village_id,
      createdAt: toIso(r.created_at),
      lastUsedAt: r.last_used_at ? toIso(r.last_used_at) : null,
    };
  }

  async deleteSyncWebhook(userId: string, villageId: string): Promise<boolean> {
    const res = await this.pool.query(
      'DELETE FROM sync_webhooks WHERE user_id = $1 AND village_id = $2',
      [userId, villageId],
    );
    return (res.rowCount ?? 0) > 0;
  }

  async findSyncWebhookByToken(token: string): Promise<SyncWebhookRecord | null> {
    interface Row {
      token: string;
      user_id: string;
      village_id: string;
      created_at: Date | string;
      last_used_at: Date | string | null;
    }
    const res = await this.pool.query<Row>(
      `
        SELECT token, user_id, village_id, created_at, last_used_at
        FROM sync_webhooks
        WHERE token = $1
        LIMIT 1
      `,
      [token],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      token: r.token,
      userId: r.user_id,
      villageId: r.village_id,
      createdAt: toIso(r.created_at),
      lastUsedAt: r.last_used_at ? toIso(r.last_used_at) : null,
    };
  }

  async touchSyncWebhook(token: string, now = new Date()): Promise<void> {
    await this.pool.query('UPDATE sync_webhooks SET last_used_at = $2 WHERE token = $1', [
      token,
      now,
    ]);
  }
}
