import {
  DEFAULT_SAFETY_INTERVAL_MS,
  computeNextPollAt,
  normalizeTag,
  type ActiveUpgrade,
  type Dataset,
  type DiscountSelection,
  type Village,
} from '@eiclashtracker/core';

export interface PublicUser {
  id: string;
  email: string;
  displayName: string | null;
  createdAt: string;
}

export interface StoredUser extends PublicUser {
  passwordHash: string;
}

export interface CreateUserInput {
  id: string;
  email: string;
  passwordHash: string;
  displayName: string | null;
}

export interface SessionRecord {
  tokenHash: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
}

export interface CreateSessionInput {
  tokenHash: string;
  userId: string;
  expiresAt: Date;
}

export interface SessionWithUser {
  session: SessionRecord;
  user: PublicUser;
}

export interface VillageRecord {
  id: string;
  village: Village;
  discounts: DiscountSelection;
  updatedAt: string;
  lastApiSyncAt?: number | null;
  lastApiError?: string | null;
}

export type StoredVillageRecord = VillageRecord;

export interface DuePollTarget {
  userId: string;
  villageId: string;
  playerTag: string;
  nextPollAt: number | null;
  record: VillageRecord;
}

export function computeVillageNextPollAt(
  village: Village,
  dataset?: Dataset,
  now = Date.now(),
): number | null {
  if (!normalizeTag(village.tag)) return null;
  if (dataset) {
    return computeNextPollAt(village, dataset, now)?.at ?? null;
  }
  const base =
    typeof village.lastApiSyncAt === 'number' && Number.isFinite(village.lastApiSyncAt)
      ? village.lastApiSyncAt
      : Number.isFinite(village.importedAt)
        ? village.importedAt
        : now;
  return base + DEFAULT_SAFETY_INTERVAL_MS;
}

export interface MigrateVillageEntry {
  village: Village;
  discounts?: DiscountSelection;
}

export interface MigrateVillagesOptions {
  force?: boolean;
}

export interface MigrateVillagesResult {
  imported: number;
  skipped: number;
  villages: VillageRecord[];
}

export class DuplicateEmailError extends Error {
  readonly code = 'EMAIL_TAKEN';

  constructor(email: string) {
    super(`An account with email "${email}" already exists.`);
    this.name = 'DuplicateEmailError';
  }
}

export function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    createdAt: user.createdAt,
  };
}

/**
 * Computes the most recent activity timestamp (epoch ms) on a village,
 * factoring in export import time, history entries, and upgrade state updates.
 */
export function villageRecencyMs(village: Village): number {
  let latest = Number.isFinite(village.importedAt) ? village.importedAt : 0;

  for (const entry of village.history) {
    if (Number.isFinite(entry.at) && entry.at > latest) {
      latest = entry.at;
    }
  }

  for (const upgrade of village.upgrades) {
    const upgradeTs = upgrade.statusAt ?? upgrade.createdAt;
    if (Number.isFinite(upgradeTs) && upgradeTs > latest) {
      latest = upgradeTs;
    }
  }

  return latest;
}

/**
 * Determines whether an incoming Phase 1 migration entry should overwrite an existing
 * server-side village record. Never overwrites equal-or-newer server records unless `force` is true.
 */
export function shouldOverwriteVillage(
  existing: VillageRecord,
  incoming: Village,
  force: boolean,
): boolean {
  if (force) return true;
  const existingRecency = villageRecencyMs(existing.village);
  const incomingRecency = villageRecencyMs(incoming);
  return incomingRecency > existingRecency;
}

export interface StoreRepository {
  readonly kind: 'postgres' | 'memory';

  healthCheck(): Promise<boolean>;
  close(): Promise<void>;

  createUser(input: CreateUserInput): Promise<PublicUser>;
  findUserByEmail(email: string): Promise<StoredUser | null>;
  findUserById(id: string): Promise<PublicUser | null>;

  createSession(input: CreateSessionInput): Promise<SessionRecord>;
  findSessionWithUser(tokenHash: string, now?: Date): Promise<SessionWithUser | null>;
  touchSession(tokenHash: string, now?: Date): Promise<void>;
  deleteSession(tokenHash: string): Promise<void>;
  deleteExpiredSessions(now?: Date): Promise<number>;

  listVillages(userId: string): Promise<VillageRecord[]>;
  getVillage(userId: string, villageId: string): Promise<VillageRecord | null>;
  upsertVillage(
    userId: string,
    villageId: string,
    village: Village,
    discounts?: DiscountSelection,
  ): Promise<VillageRecord>;
  deleteVillage(userId: string, villageId: string): Promise<boolean>;
  migrateVillages(
    userId: string,
    entries: MigrateVillageEntry[],
    options?: MigrateVillagesOptions,
  ): Promise<MigrateVillagesResult>;

  /** Returns normalized active_upgrades rows for a village (useful for Phase 3/4 & verification). */
  listActiveUpgrades(userId: string, villageId: string): Promise<ActiveUpgrade[]>;

  /** Updates a village's registered player tag (or clears it when null) and recomputes poll schedule. */
  updateVillageTag(userId: string, villageId: string, tag: string | null): Promise<VillageRecord | null>;

  /** Lists registered-tag villages whose next_poll_at <= now (or IS NULL), oldest due first. */
  listDuePollTargets(now: number, limit: number): Promise<DuePollTarget[]>;

  /** Updates a village's poll schedule and optional last API sync/error metadata. */
  updatePollSchedule(
    userId: string,
    villageId: string,
    nextPollAt: number | null,
    lastApiSyncAt?: number | null,
    lastApiError?: string | null,
  ): Promise<void>;
}
