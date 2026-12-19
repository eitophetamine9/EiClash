import {
  DEFAULT_SAFETY_INTERVAL_MS,
  computeNextPollAt,
  normalizeTag,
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

export interface NotificationPreferencesRecord {
  userId: string;
  webPushEnabled: boolean;
  discordEnabled: boolean;
  discordWebhookUrl: string | null;
  emailEnabled: boolean;
  emailAddress: string | null;
  notifyFinished: boolean;
  notifyShouldBeDone: boolean;
  notifyStale: boolean;
  updatedAt: string;
}

export interface UpdateNotificationPreferencesInput {
  webPushEnabled?: boolean;
  discordEnabled?: boolean;
  discordWebhookUrl?: string | null;
  emailEnabled?: boolean;
  emailAddress?: string | null;
  notifyFinished?: boolean;
  notifyShouldBeDone?: boolean;
  notifyStale?: boolean;
}

export interface PushSubscriptionRecord {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
  createdAt: string;
}

export interface UpsertPushSubscriptionInput {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
}

export type DeliveryStatus = 'pending' | 'sent' | 'failed';

export interface NotificationDeliveryRecord {
  id: string;
  userId: string;
  villageId: string;
  upgradeId: string;
  channel: NotificationChannel;
  eventKind: NotificationEventKind;
  title: string;
  body: string;
  status: DeliveryStatus;
  error: string | null;
  sentAt: string;
}

export interface ClaimDeliveryInput {
  id: string;
  userId: string;
  villageId: string;
  upgradeId: string;
  channel: NotificationChannel;
  eventKind: NotificationEventKind;
  title: string;
  body: string;
  sentAt?: Date;
}

export interface NotificationUserTarget {
  userId: string;
  email: string;
  preferences: NotificationPreferencesRecord;
}

export interface VillageShareRecord {
  token: string;
  userId: string;
  villageId: string;
  createdAt: string;
  revokedAt: string | null;
}

export interface PublicShareRecord {
  token: string;
  sharedAt: string;
  village: Village;
  discounts: DiscountSelection;
}

export interface UpsertBaseLayoutInput {
  id: string;
  userId: string;
  villageId: string;
  name: string;
  category: BaseLayoutCategory;
  villageType: VillageType;
  layout: BaseLayoutData;
  cocLayoutUrl: string | null;
  shareToken: string | null;
  isPublic?: boolean;
  tags?: string[];
}

export interface PublicBaseLayoutShareRecord {
  token: string;
  name: string;
  category: BaseLayoutCategory;
  villageType: VillageType;
  layout: BaseLayoutData;
  cocLayoutUrl: string | null;
  tags?: string[];
  cloneCount?: number;
  updatedAt: string;
}

export interface PublicBaseLayoutFilter {
  villageType?: VillageType;
  townHallLevel?: number;
  category?: BaseLayoutCategory;
  limit?: number;
}

export function defaultNotificationPreferences(userId: string): NotificationPreferencesRecord {
  return {
    userId,
    webPushEnabled: false,
    discordEnabled: false,
    discordWebhookUrl: null,
    emailEnabled: false,
    emailAddress: null,
    notifyFinished: true,
    notifyShouldBeDone: true,
    notifyStale: true,
    updatedAt: new Date(0).toISOString(),
  };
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

export interface RecordPlayerSnapshotInput {
  id: string;
  userId: string;
  villageId: string;
  recordedAt: Date;
  townHall: number;
  trophies: number;
  bestTrophies: number;
  builderBaseTrophies: number;
  warStars: number;
  attackWins: number;
  defenseWins: number;
  donations: number;
  leagueName: string | null;
  activeSuperTroops: string[];
  equippedGear: HeroEquippedGear[];
}

export interface SyncWebhookRecord {
  token: string;
  userId: string;
  villageId: string;
  createdAt: string;
  lastUsedAt: string | null;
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

  getNotificationPreferences(userId: string): Promise<NotificationPreferencesRecord>;
  upsertNotificationPreferences(
    userId: string,
    input: UpdateNotificationPreferencesInput,
  ): Promise<NotificationPreferencesRecord>;

  upsertPushSubscription(input: UpsertPushSubscriptionInput): Promise<PushSubscriptionRecord>;
  deletePushSubscription(userId: string, endpoint: string): Promise<boolean>;
  listPushSubscriptions(userId: string): Promise<PushSubscriptionRecord[]>;

  /** Atomically claims a notification delivery slot; returns false if already claimed/sent. */
  claimDelivery(input: ClaimDeliveryInput): Promise<boolean>;
  updateDeliveryStatus(id: string, status: DeliveryStatus, error?: string | null): Promise<void>;
  listDeliveryKeys(userId: string): Promise<Set<string>>;
  listDeliveries(userId: string, limit?: number): Promise<NotificationDeliveryRecord[]>;

  /** Lists users with at least one notification channel enabled. */
  listNotificationUsers(): Promise<NotificationUserTarget[]>;

  /** Creates or returns the active share link for a user's village, or null if the village does not exist. */
  createOrGetShare(userId: string, villageId: string, token: string): Promise<VillageShareRecord | null>;

  /** Revokes any active share link for a user's village. Returns true if an active share was revoked. */
  revokeShare(userId: string, villageId: string): Promise<boolean>;

  /** Looks up an active (non-revoked) share link and returns a sanitized public village snapshot. */
  getShareByToken(token: string): Promise<PublicShareRecord | null>;

  /** Lists saved base layouts for a user's village, newest first. */
  listBaseLayouts(userId: string, villageId: string): Promise<BaseLayoutRecord[]>;

  /** Gets a single saved base layout owned by a user. */
  getBaseLayout(userId: string, villageId: string, layoutId: string): Promise<BaseLayoutRecord | null>;

  /** Creates or updates a saved base layout (returns null if the parent village does not exist). */
  upsertBaseLayout(input: UpsertBaseLayoutInput): Promise<BaseLayoutRecord | null>;

  /** Deletes a saved base layout owned by a user. */
  deleteBaseLayout(userId: string, villageId: string, layoutId: string): Promise<boolean>;

  /** Public read-only lookup of a shared base layout by share token. */
  getBaseLayoutByShareToken(token: string): Promise<PublicBaseLayoutShareRecord | null>;

  /** Lists opt-in public community layouts with optional filters. */
  listPublicBaseLayouts(filter?: PublicBaseLayoutFilter): Promise<PublicBaseLayoutShareRecord[]>;

  /** Increments clone count for a public layout by share token and returns updated record. */
  incrementPublicLayoutCloneCount(token: string): Promise<PublicBaseLayoutShareRecord | null>;

  /** Upserts today's daily rank/stats snapshot for a village. */
  recordPlayerSnapshot(input: RecordPlayerSnapshotInput): Promise<PlayerSnapshot | null>;

  /** Lists historical rank/stats snapshots for a village (oldest to newest). */
  listPlayerSnapshots(userId: string, villageId: string, limit?: number): Promise<PlayerSnapshot[]>;

  /** Gets the active personal Auto-Sync webhook for a user's village, if any. */
  getSyncWebhook(userId: string, villageId: string): Promise<SyncWebhookRecord | null>;

  /** Creates or rotates the personal Auto-Sync webhook token for a user's village. */
  upsertSyncWebhook(userId: string, villageId: string, token: string): Promise<SyncWebhookRecord | null>;

  /** Revokes any active Auto-Sync webhook for a user's village. */
  deleteSyncWebhook(userId: string, villageId: string): Promise<boolean>;

  /** Looks up an active Auto-Sync webhook by its bearer token. */
  findSyncWebhookByToken(token: string): Promise<SyncWebhookRecord | null>;

  /** Updates last_used_at timestamp when a webhook sync succeeds. */
  touchSyncWebhook(token: string, now?: Date): Promise<void>;
}
