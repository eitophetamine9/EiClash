import type { ActiveUpgrade, DiscountSelection, Village } from '@eiclashtracker/core';
import {
  DuplicateEmailError,
  shouldOverwriteVillage,
  toPublicUser,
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

interface InternalVillageEntry {
  record: VillageRecord;
  activeUpgrades: ActiveUpgrade[];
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
    };

    this.villages.set(key, {
      record,
      activeUpgrades: structuredClone(clonedVillage.upgrades),
    });

    return structuredClone(record);
  }

  async deleteVillage(userId: string, villageId: string): Promise<boolean> {
    return this.villages.delete(villageKey(userId, villageId));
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
        record: {
          id: villageId,
          village: clonedVillage,
          discounts: nextDiscounts,
          updatedAt: nowIso,
        },
        activeUpgrades: structuredClone(clonedVillage.upgrades),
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
}
