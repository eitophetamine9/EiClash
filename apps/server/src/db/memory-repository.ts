import {
  notificationIdempotencyKey,
  type ActiveUpgrade,
  type BaseLayoutRecord,
  type Dataset,
  type DiscountSelection,
  type PlayerSnapshot,
  type Village,
} from '@eiclashtracker/core';
import {
  DuplicateEmailError,
  computeVillageNextPollAt,
  defaultNotificationPreferences,
  shouldOverwriteVillage,
  toPublicUser,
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

interface InternalVillageEntry {
  userId: string;
  record: VillageRecord;
  activeUpgrades: ActiveUpgrade[];
  nextPollAt: number | null;
}

function villageKey(userId: string, villageId: string): string {
  return `${userId}\0${villageId}`;
}

export class MemoryRepository implements StoreRepository {
  readonly kind = 'memory' as const;

  private readonly usersById = new Map<string, StoredUser>();
  private readonly userIdsByEmail = new Map<string, string>();
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly villages = new Map<string, InternalVillageEntry>();
  private readonly notificationPrefs = new Map<string, NotificationPreferencesRecord>();
  private readonly pushSubscriptions = new Map<string, PushSubscriptionRecord>();
  private readonly deliveriesById = new Map<string, NotificationDeliveryRecord>();
  private readonly deliveryUniqueKeys = new Set<string>();
  private readonly sharesByToken = new Map<string, VillageShareRecord>();
  private readonly baseLayouts = new Map<string, { userId: string; record: BaseLayoutRecord }>();
  private readonly playerSnapshots = new Map<string, { userId: string; day: string; record: PlayerSnapshot }>();
  private readonly syncWebhooks = new Map<string, SyncWebhookRecord>();

  constructor(private readonly dataset?: Dataset) {}

  async healthCheck(): Promise<boolean> {
    return true;
  }

  async close(): Promise<void> {
    // No external handles to release
  }

  async createUser(input: CreateUserInput): Promise<PublicUser> {
    const normalizedEmail = input.email.trim().toLowerCase();
    if (this.userIdsByEmail.has(normalizedEmail)) {
      throw new DuplicateEmailError(normalizedEmail);
    }

    const stored: StoredUser = {
      id: input.id,
      email: normalizedEmail,
      passwordHash: input.passwordHash,
      displayName: input.displayName,
      createdAt: new Date().toISOString(),
    };

    this.usersById.set(stored.id, stored);
    this.userIdsByEmail.set(normalizedEmail, stored.id);
    return toPublicUser(stored);
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const userId = this.userIdsByEmail.get(email.trim().toLowerCase());
    if (!userId) return null;
    const user = this.usersById.get(userId);
    return user ? { ...user } : null;
  }

  async findUserById(id: string): Promise<PublicUser | null> {
    const user = this.usersById.get(id);
    return user ? toPublicUser(user) : null;
  }

  async createSession(input: CreateSessionInput): Promise<SessionRecord> {
    const nowIso = new Date().toISOString();
    const record: SessionRecord = {
      tokenHash: input.tokenHash,
      userId: input.userId,
      createdAt: nowIso,
      expiresAt: input.expiresAt.toISOString(),
      lastSeenAt: nowIso,
    };
    this.sessions.set(input.tokenHash, record);
    return { ...record };
  }

  async findSessionWithUser(tokenHash: string, now = new Date()): Promise<SessionWithUser | null> {
    const session = this.sessions.get(tokenHash);
    if (!session) return null;

    if (Date.parse(session.expiresAt) <= now.getTime()) {
      this.sessions.delete(tokenHash);
      return null;
    }

    const user = this.usersById.get(session.userId);
    if (!user) {
      this.sessions.delete(tokenHash);
      return null;
    }

    return {
      session: { ...session },
      user: toPublicUser(user),
    };
  }

  async touchSession(tokenHash: string, now = new Date()): Promise<void> {
    const session = this.sessions.get(tokenHash);
    if (session) {
      session.lastSeenAt = now.toISOString();
    }
  }

  async deleteSession(tokenHash: string): Promise<void> {
    this.sessions.delete(tokenHash);
  }

  async deleteExpiredSessions(now = new Date()): Promise<number> {
    let removed = 0;
    const nowMs = now.getTime();
    for (const [tokenHash, session] of this.sessions.entries()) {
      if (Date.parse(session.expiresAt) <= nowMs) {
        this.sessions.delete(tokenHash);
        removed += 1;
      }
    }
    return removed;
  }

  async listVillages(userId: string): Promise<VillageRecord[]> {
    const prefix = `${userId}\0`;
    const list: VillageRecord[] = [];
    for (const [key, entry] of this.villages.entries()) {
      if (key.startsWith(prefix)) {
        list.push(structuredClone(entry.record));
      }
    }
    list.sort((a, b) => {
      const timeDiff = Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
      if (timeDiff !== 0) return timeDiff;
      return a.id.localeCompare(b.id);
    });
    return list;
  }

  async getVillage(userId: string, villageId: string): Promise<VillageRecord | null> {
    const entry = this.villages.get(villageKey(userId, villageId));
    return entry ? structuredClone(entry.record) : null;
  }

  async upsertVillage(
    userId: string,
    villageId: string,
    village: Village,
    discounts?: DiscountSelection,
  ): Promise<VillageRecord> {
    const key = villageKey(userId, villageId);
    const existing = this.villages.get(key);
    const nextDiscounts: DiscountSelection =
      discounts !== undefined
        ? structuredClone(discounts)
        : existing
          ? structuredClone(existing.record.discounts)
          : {};

    const clonedVillage = structuredClone(village);
    const record: VillageRecord = {
      id: villageId,
      village: clonedVillage,
      discounts: nextDiscounts,
      updatedAt: new Date().toISOString(),
      lastApiSyncAt: clonedVillage.lastApiSyncAt ?? null,
      lastApiError: clonedVillage.lastApiError ?? null,
    };

    this.villages.set(key, {
      userId,
      record,
      activeUpgrades: structuredClone(clonedVillage.upgrades),
      nextPollAt: computeVillageNextPollAt(clonedVillage, this.dataset),
    });

    return structuredClone(record);
  }

  async deleteVillage(userId: string, villageId: string): Promise<boolean> {
    const deleted = this.villages.delete(villageKey(userId, villageId));
    if (deleted) {
      for (const [token, share] of this.sharesByToken.entries()) {
        if (share.userId === userId && share.villageId === villageId) {
          this.sharesByToken.delete(token);
        }
      }
    }
    return deleted;
  }

  async migrateVillages(
    userId: string,
    entries: MigrateVillageEntry[],
    options: MigrateVillagesOptions = {},
  ): Promise<MigrateVillagesResult> {
    const force = options.force === true;
    const staged = new Map<string, InternalVillageEntry>();

    // Snapshot user's existing entries so the batch applies atomically.
    const prefix = `${userId}\0`;
    for (const [key, entry] of this.villages.entries()) {
      if (key.startsWith(prefix)) {
        staged.set(key, structuredClone(entry));
      }
    }

    let imported = 0;
    let skipped = 0;
    const nowIso = new Date().toISOString();

    for (const entry of entries) {
      const villageId = entry.village.id;
      const key = villageKey(userId, villageId);
      const existing = staged.get(key);

      if (existing && !shouldOverwriteVillage(existing.record, entry.village, force)) {
        skipped += 1;
        continue;
      }

      const nextDiscounts: DiscountSelection =
        entry.discounts !== undefined
          ? structuredClone(entry.discounts)
          : existing
            ? structuredClone(existing.record.discounts)
            : {};

      const clonedVillage = structuredClone(entry.village);
      staged.set(key, {
        userId,
        record: {
          id: villageId,
          village: clonedVillage,
          discounts: nextDiscounts,
          updatedAt: nowIso,
          lastApiSyncAt: clonedVillage.lastApiSyncAt ?? null,
          lastApiError: clonedVillage.lastApiError ?? null,
        },
        activeUpgrades: structuredClone(clonedVillage.upgrades),
        nextPollAt: computeVillageNextPollAt(clonedVillage, this.dataset),
      });
      imported += 1;
    }

    // Commit staged writes
    for (const [key, entry] of staged.entries()) {
      this.villages.set(key, entry);
    }

    const villages = await this.listVillages(userId);
    return { imported, skipped, villages };
  }

  async listActiveUpgrades(userId: string, villageId: string): Promise<ActiveUpgrade[]> {
    const entry = this.villages.get(villageKey(userId, villageId));
    return entry ? structuredClone(entry.activeUpgrades) : [];
  }

  async updateVillageTag(
    userId: string,
    villageId: string,
    tag: string | null,
  ): Promise<VillageRecord | null> {
    const key = villageKey(userId, villageId);
    const entry = this.villages.get(key);
    if (!entry) return null;

    const nextVillage = structuredClone(entry.record.village);
    if (tag) {
      nextVillage.tag = tag;
    } else {
      delete nextVillage.tag;
    }

    const nextRecord: VillageRecord = {
      ...structuredClone(entry.record),
      village: nextVillage,
      updatedAt: new Date().toISOString(),
    };

    this.villages.set(key, {
      userId,
      record: nextRecord,
      activeUpgrades: structuredClone(nextVillage.upgrades),
      nextPollAt: computeVillageNextPollAt(nextVillage, this.dataset),
    });

    return structuredClone(nextRecord);
  }

  async listDuePollTargets(now: number, limit: number): Promise<DuePollTarget[]> {
    const due: DuePollTarget[] = [];
    for (const entry of this.villages.values()) {
      const tag = entry.record.village.tag;
      if (!tag) continue;
      if (entry.nextPollAt !== null && entry.nextPollAt > now) continue;
      due.push({
        userId: entry.userId,
        villageId: entry.record.id,
        playerTag: tag,
        nextPollAt: entry.nextPollAt,
        record: structuredClone(entry.record),
      });
    }
    due.sort((a, b) => (a.nextPollAt ?? 0) - (b.nextPollAt ?? 0));
    return due.slice(0, Math.max(0, limit));
  }

  async updatePollSchedule(
    userId: string,
    villageId: string,
    nextPollAt: number | null,
    lastApiSyncAt?: number | null,
    lastApiError?: string | null,
  ): Promise<void> {
    const entry = this.villages.get(villageKey(userId, villageId));
    if (!entry) return;
    entry.nextPollAt = nextPollAt;
    if (lastApiSyncAt !== undefined) {
      entry.record.lastApiSyncAt = lastApiSyncAt;
      if (lastApiSyncAt !== null) {
        entry.record.village.lastApiSyncAt = lastApiSyncAt;
      } else {
        delete entry.record.village.lastApiSyncAt;
      }
    }
    if (lastApiError !== undefined) {
      entry.record.lastApiError = lastApiError;
      if (lastApiError !== null) {
        entry.record.village.lastApiError = lastApiError;
      } else {
        delete entry.record.village.lastApiError;
      }
    }
  }

  async getNotificationPreferences(userId: string): Promise<NotificationPreferencesRecord> {
    const existing = this.notificationPrefs.get(userId);
    return existing ? { ...existing } : defaultNotificationPreferences(userId);
  }

  async upsertNotificationPreferences(
    userId: string,
    input: UpdateNotificationPreferencesInput,
  ): Promise<NotificationPreferencesRecord> {
    const prev = this.notificationPrefs.get(userId) ?? defaultNotificationPreferences(userId);
    const next: NotificationPreferencesRecord = {
      userId,
      webPushEnabled: input.webPushEnabled ?? prev.webPushEnabled,
      discordEnabled: input.discordEnabled ?? prev.discordEnabled,
      discordWebhookUrl:
        input.discordWebhookUrl !== undefined ? input.discordWebhookUrl : prev.discordWebhookUrl,
      emailEnabled: input.emailEnabled ?? prev.emailEnabled,
      emailAddress: input.emailAddress !== undefined ? input.emailAddress : prev.emailAddress,
      notifyFinished: input.notifyFinished ?? prev.notifyFinished,
      notifyShouldBeDone: input.notifyShouldBeDone ?? prev.notifyShouldBeDone,
      notifyStale: input.notifyStale ?? prev.notifyStale,
      updatedAt: new Date().toISOString(),
    };
    this.notificationPrefs.set(userId, next);
    return { ...next };
  }

  async upsertPushSubscription(
    input: UpsertPushSubscriptionInput,
  ): Promise<PushSubscriptionRecord> {
    const key = `${input.userId}\0${input.endpoint}`;
    const existing = this.pushSubscriptions.get(key);
    const record: PushSubscriptionRecord = {
      id: existing?.id ?? input.id,
      userId: input.userId,
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth: input.auth,
      userAgent: input.userAgent,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    this.pushSubscriptions.set(key, record);
    return { ...record };
  }

  async deletePushSubscription(userId: string, endpoint: string): Promise<boolean> {
    return this.pushSubscriptions.delete(`${userId}\0${endpoint}`);
  }

  async listPushSubscriptions(userId: string): Promise<PushSubscriptionRecord[]> {
    const list: PushSubscriptionRecord[] = [];
    for (const sub of this.pushSubscriptions.values()) {
      if (sub.userId === userId) list.push({ ...sub });
    }
    list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return list;
  }

  async claimDelivery(input: ClaimDeliveryInput): Promise<boolean> {
    const uniqueKey = `${input.userId}\0${notificationIdempotencyKey(
      input.villageId,
      input.upgradeId,
      input.channel,
      input.eventKind,
    )}`;
    if (this.deliveryUniqueKeys.has(uniqueKey)) {
      return false;
    }
    this.deliveryUniqueKeys.add(uniqueKey);
    const record: NotificationDeliveryRecord = {
      id: input.id,
      userId: input.userId,
      villageId: input.villageId,
      upgradeId: input.upgradeId,
      channel: input.channel,
      eventKind: input.eventKind,
      title: input.title,
      body: input.body,
      status: 'pending',
      error: null,
      sentAt: (input.sentAt ?? new Date()).toISOString(),
    };
    this.deliveriesById.set(record.id, record);
    return true;
  }

  async updateDeliveryStatus(
    id: string,
    status: DeliveryStatus,
    error: string | null = null,
  ): Promise<void> {
    const record = this.deliveriesById.get(id);
    if (!record) return;
    record.status = status;
    record.error = error;
  }

  async listDeliveryKeys(userId: string): Promise<Set<string>> {
    const keys = new Set<string>();
    for (const record of this.deliveriesById.values()) {
      if (record.userId === userId) {
        keys.add(
          notificationIdempotencyKey(
            record.villageId,
            record.upgradeId,
            record.channel,
            record.eventKind,
          ),
        );
      }
    }
    return keys;
  }

  async listDeliveries(userId: string, limit = 30): Promise<NotificationDeliveryRecord[]> {
    const list: NotificationDeliveryRecord[] = [];
    for (const record of this.deliveriesById.values()) {
      if (record.userId === userId) list.push({ ...record });
    }
    list.sort((a, b) => {
      const diff = Date.parse(b.sentAt) - Date.parse(a.sentAt);
      if (diff !== 0) return diff;
      return b.id.localeCompare(a.id);
    });
    return list.slice(0, Math.max(0, limit));
  }

  async listNotificationUsers(): Promise<NotificationUserTarget[]> {
    const targets: NotificationUserTarget[] = [];
    for (const [userId, prefs] of this.notificationPrefs.entries()) {
      if (!prefs.webPushEnabled && !prefs.discordEnabled && !prefs.emailEnabled) continue;
      const user = this.usersById.get(userId);
      if (!user) continue;
      targets.push({
        userId,
        email: user.email,
        preferences: { ...prefs },
      });
    }
    return targets;
  }

  async createOrGetShare(
    userId: string,
    villageId: string,
    token: string,
  ): Promise<VillageShareRecord | null> {
    const key = villageKey(userId, villageId);
    if (!this.villages.has(key)) {
      return null;
    }

    for (const share of this.sharesByToken.values()) {
      if (share.userId === userId && share.villageId === villageId && share.revokedAt === null) {
        return { ...share };
      }
    }

    const record: VillageShareRecord = {
      token,
      userId,
      villageId,
      createdAt: new Date().toISOString(),
      revokedAt: null,
    };
    this.sharesByToken.set(token, record);
    return { ...record };
  }

  async revokeShare(userId: string, villageId: string): Promise<boolean> {
    let revoked = false;
    const nowIso = new Date().toISOString();
    for (const share of this.sharesByToken.values()) {
      if (share.userId === userId && share.villageId === villageId && share.revokedAt === null) {
        share.revokedAt = nowIso;
        revoked = true;
      }
    }
    return revoked;
  }

  async getShareByToken(token: string): Promise<PublicShareRecord | null> {
    const share = this.sharesByToken.get(token);
    if (!share || share.revokedAt !== null) {
      return null;
    }
    const entry = this.villages.get(villageKey(share.userId, share.villageId));
    if (!entry) {
      return null;
    }
    return {
      token: share.token,
      sharedAt: share.createdAt,
      village: structuredClone(entry.record.village),
      discounts: structuredClone(entry.record.discounts),
    };
  }

  async listBaseLayouts(userId: string, villageId: string): Promise<BaseLayoutRecord[]> {
    const out: BaseLayoutRecord[] = [];
    for (const entry of this.baseLayouts.values()) {
      if (entry.userId === userId && entry.record.villageId === villageId) {
        out.push(structuredClone(entry.record));
      }
    }
    out.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    return out;
  }

  async getBaseLayout(
    userId: string,
    villageId: string,
    layoutId: string,
  ): Promise<BaseLayoutRecord | null> {
    const entry = this.baseLayouts.get(layoutId);
    if (!entry || entry.userId !== userId || entry.record.villageId !== villageId) return null;
    return structuredClone(entry.record);
  }

  async upsertBaseLayout(input: UpsertBaseLayoutInput): Promise<BaseLayoutRecord | null> {
    if (!this.villages.has(villageKey(input.userId, input.villageId))) {
      return null;
    }
    const existing = this.baseLayouts.get(input.id);
    if (existing && (existing.userId !== input.userId || existing.record.villageId !== input.villageId)) {
      return null;
    }
    const record: BaseLayoutRecord = {
      id: input.id,
      villageId: input.villageId,
      name: input.name,
      category: input.category,
      villageType: input.villageType,
      layout: structuredClone(input.layout),
      cocLayoutUrl: input.cocLayoutUrl,
      shareToken: existing?.record.shareToken ?? input.shareToken ?? null,
      isPublic: input.isPublic ?? existing?.record.isPublic ?? false,
      tags: input.tags ? [...input.tags] : existing?.record.tags ?? [],
      cloneCount: existing?.record.cloneCount ?? 0,
      updatedAt: new Date().toISOString(),
    };
    this.baseLayouts.set(input.id, { userId: input.userId, record });
    return structuredClone(record);
  }

  async deleteBaseLayout(userId: string, villageId: string, layoutId: string): Promise<boolean> {
    const entry = this.baseLayouts.get(layoutId);
    if (!entry || entry.userId !== userId || entry.record.villageId !== villageId) return false;
    return this.baseLayouts.delete(layoutId);
  }

  async getBaseLayoutByShareToken(token: string): Promise<PublicBaseLayoutShareRecord | null> {
    for (const entry of this.baseLayouts.values()) {
      if (entry.record.shareToken === token) {
        return {
          token,
          name: entry.record.name,
          category: entry.record.category,
          villageType: entry.record.villageType,
          layout: structuredClone(entry.record.layout),
          cocLayoutUrl: entry.record.cocLayoutUrl,
          tags: [...(entry.record.tags ?? [])],
          cloneCount: entry.record.cloneCount ?? 0,
          updatedAt: entry.record.updatedAt,
        };
      }
    }
    return null;
  }

  async listPublicBaseLayouts(
    filter: PublicBaseLayoutFilter = {},
  ): Promise<PublicBaseLayoutShareRecord[]> {
    const out: PublicBaseLayoutShareRecord[] = [];
    for (const entry of this.baseLayouts.values()) {
      const r = entry.record;
      if (!r.isPublic || !r.shareToken) continue;
      if (filter.villageType && r.villageType !== filter.villageType) continue;
      if (filter.category && r.category !== filter.category) continue;
      if (filter.townHallLevel && r.layout.townHallLevel !== filter.townHallLevel) continue;
      out.push({
        token: r.shareToken,
        name: r.name,
        category: r.category,
        villageType: r.villageType,
        layout: structuredClone(r.layout),
        cocLayoutUrl: r.cocLayoutUrl,
        tags: [...(r.tags ?? [])],
        cloneCount: r.cloneCount ?? 0,
        updatedAt: r.updatedAt,
      });
    }
    out.sort((a, b) => (b.cloneCount ?? 0) - (a.cloneCount ?? 0) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    return out.slice(0, filter.limit ?? 30);
  }

  async incrementPublicLayoutCloneCount(token: string): Promise<PublicBaseLayoutShareRecord | null> {
    for (const entry of this.baseLayouts.values()) {
      if (entry.record.shareToken === token && entry.record.isPublic) {
        entry.record.cloneCount = (entry.record.cloneCount ?? 0) + 1;
        return {
          token,
          name: entry.record.name,
          category: entry.record.category,
          villageType: entry.record.villageType,
          layout: structuredClone(entry.record.layout),
          cocLayoutUrl: entry.record.cocLayoutUrl,
          tags: [...(entry.record.tags ?? [])],
          cloneCount: entry.record.cloneCount,
          updatedAt: entry.record.updatedAt,
        };
      }
    }
    return null;
  }

  async recordPlayerSnapshot(input: RecordPlayerSnapshotInput): Promise<PlayerSnapshot | null> {
    if (!this.villages.has(villageKey(input.userId, input.villageId))) {
      return null;
    }
    const day = input.recordedAt.toISOString().slice(0, 10);
    const key = `${input.userId}::${input.villageId}::${day}`;
    const record: PlayerSnapshot = {
      id: this.playerSnapshots.get(key)?.record.id ?? input.id,
      villageId: input.villageId,
      recordedAt: input.recordedAt.toISOString(),
      townHall: input.townHall,
      trophies: input.trophies,
      bestTrophies: input.bestTrophies,
      builderBaseTrophies: input.builderBaseTrophies,
      warStars: input.warStars,
      attackWins: input.attackWins,
      defenseWins: input.defenseWins,
      donations: input.donations,
      leagueName: input.leagueName,
      activeSuperTroops: [...input.activeSuperTroops],
      equippedGear: structuredClone(input.equippedGear),
    };
    this.playerSnapshots.set(key, { userId: input.userId, day, record });
    return structuredClone(record);
  }

  async listPlayerSnapshots(
    userId: string,
    villageId: string,
    limit = 90,
  ): Promise<PlayerSnapshot[]> {
    const out: PlayerSnapshot[] = [];
    for (const entry of this.playerSnapshots.values()) {
      if (entry.userId === userId && entry.record.villageId === villageId) {
        out.push(structuredClone(entry.record));
      }
    }
    out.sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
    return out.slice(-Math.max(1, limit));
  }

  async getSyncWebhook(userId: string, villageId: string): Promise<SyncWebhookRecord | null> {
    for (const rec of this.syncWebhooks.values()) {
      if (rec.userId === userId && rec.villageId === villageId) return structuredClone(rec);
    }
    return null;
  }

  async upsertSyncWebhook(
    userId: string,
    villageId: string,
    token: string,
  ): Promise<SyncWebhookRecord | null> {
    if (!this.villages.has(villageKey(userId, villageId))) return null;
    for (const [oldTok, rec] of this.syncWebhooks.entries()) {
      if (rec.userId === userId && rec.villageId === villageId) {
        this.syncWebhooks.delete(oldTok);
      }
    }
    const created: SyncWebhookRecord = {
      token,
      userId,
      villageId,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
    };
    this.syncWebhooks.set(token, created);
    return structuredClone(created);
  }

  async deleteSyncWebhook(userId: string, villageId: string): Promise<boolean> {
    for (const [tok, rec] of this.syncWebhooks.entries()) {
      if (rec.userId === userId && rec.villageId === villageId) {
        return this.syncWebhooks.delete(tok);
      }
    }
    return false;
  }

  async findSyncWebhookByToken(token: string): Promise<SyncWebhookRecord | null> {
    const rec = this.syncWebhooks.get(token);
    return rec ? structuredClone(rec) : null;
  }

  async touchSyncWebhook(token: string, now = new Date()): Promise<void> {
    const rec = this.syncWebhooks.get(token);
    if (rec) rec.lastUsedAt = now.toISOString();
  }
}
