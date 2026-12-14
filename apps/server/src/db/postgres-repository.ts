import type { ActiveUpgrade, DiscountSelection, Village } from '@eiclashtracker/core';
import type { Pool, PoolClient } from 'pg';
import {
  DuplicateEmailError,
  shouldOverwriteVillage,
  type CreateSessionInput,
  type CreateUserInput,
  type MigrateVillageEntry,
  type MigrateVillagesOptions,
  type MigrateVillagesResult,
  type PublicUser,
  type SessionRecord,
  type SessionWithUser,
  type StoredUser,
  type StoreRepository,
  type VillageRecord,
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

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapVillageRow(row: VillageRow): VillageRecord {
  return {
    id: row.village_id,
    village: row.village_json,
    discounts: row.discounts_json ?? {},
    updatedAt: toIso(row.updated_at),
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
): Promise<VillageRecord> {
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
        updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, NOW())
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
        updated_at = NOW()
      RETURNING village_id, village_json, discounts_json, updated_at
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

  constructor(private readonly pool: Pool) {}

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
        SELECT village_id, village_json, discounts_json, updated_at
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
        SELECT village_id, village_json, discounts_json, updated_at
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
        );
        existingMap.set(villageId, saved);
        imported += 1;
      }

      const finalRows = await client.query<VillageRow>(
        `
          SELECT village_id, village_json, discounts_json, updated_at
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
}
