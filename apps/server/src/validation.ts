import type { DiscountSelection, Village } from '@eiclashtracker/core';
import type { StoreRepository, VillageRecord } from './db/repository';

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; message: string };

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_SOURCES = new Set(['export', 'api', 'manual']);
const VALID_UPGRADE_KINDS = new Set(['level', 'supercharge', 'weapon']);
const VALID_UPGRADE_STATUSES = new Set(['in_progress', 'confirmed_finished', 'stale']);
const VALID_VILLAGE_TYPES = new Set(['home', 'builderBase']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateEmail(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { ok: false, message: 'Email is required.' };
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized.length === 0 || normalized.length > 254 || !EMAIL_REGEX.test(normalized)) {
    return { ok: false, message: 'Please enter a valid email address.' };
  }
  return { ok: true, value: normalized };
}

export function validatePassword(raw: unknown, checkLength = true): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { ok: false, message: 'Password is required.' };
  }
  if (checkLength) {
    if (raw.length < 8) {
      return { ok: false, message: 'Password must be at least 8 characters long.' };
    }
    if (raw.length > 128) {
      return { ok: false, message: 'Password must be at most 128 characters long.' };
    }
  } else if (raw.length === 0 || raw.length > 128) {
    return { ok: false, message: 'Password is required.' };
  }
  return { ok: true, value: raw };
}

export function validateDisplayName(raw: unknown): ValidationResult<string | null> {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: 'Display name must be a string.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: true, value: null };
  }
  if (trimmed.length > 64) {
    return { ok: false, message: 'Display name must be at most 64 characters.' };
  }
  return { ok: true, value: trimmed };
}

export function validateDiscounts(raw: unknown): ValidationResult<DiscountSelection> {
  if (!isPlainObject(raw)) {
    return { ok: false, message: 'Discounts must be an object mapping rule IDs to tier IDs.' };
  }
  const result: DiscountSelection = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key.length === 0 || key.length > 64) {
      return { ok: false, message: 'Invalid discount rule ID.' };
    }
    if (value !== null && value !== undefined && typeof value !== 'string') {
      return { ok: false, message: `Invalid discount value for rule "${key}".` };
    }
    if (typeof value === 'string' && value.length > 64) {
      return { ok: false, message: `Discount tier ID for "${key}" is too long.` };
    }
    result[key] = value;
  }
  return { ok: true, value: result };
}

function isValidSourcedNumber(raw: unknown): boolean {
  if (!isPlainObject(raw)) return false;
  return (
    typeof raw.value === 'number' &&
    Number.isFinite(raw.value) &&
    typeof raw.source === 'string' &&
    VALID_SOURCES.has(raw.source) &&
    typeof raw.at === 'number' &&
    Number.isFinite(raw.at)
  );
}

export function validateVillage(raw: unknown): ValidationResult<Village> {
  if (!isPlainObject(raw)) {
    return { ok: false, message: 'Village payload must be an object.' };
  }

  if (typeof raw.id !== 'string' || raw.id.trim().length === 0 || raw.id.length > 128) {
    return { ok: false, message: 'Village id must be a non-empty string (max 128 chars).' };
  }

  if (!isValidSourcedNumber(raw.townHall)) {
    return { ok: false, message: 'Village townHall must be a valid sourced number.' };
  }

  if (raw.builderHall !== undefined && !isValidSourcedNumber(raw.builderHall)) {
    return { ok: false, message: 'Village builderHall must be a valid sourced number.' };
  }

  if (!Array.isArray(raw.groups)) {
    return { ok: false, message: 'Village groups must be an array.' };
  }

  if (!Array.isArray(raw.upgrades)) {
    return { ok: false, message: 'Village upgrades must be an array.' };
  }

  for (const upgrade of raw.upgrades) {
    if (
      !isPlainObject(upgrade) ||
      typeof upgrade.id !== 'string' ||
      upgrade.id.length === 0 ||
      typeof upgrade.groupUid !== 'string' ||
      typeof upgrade.itemId !== 'number' ||
      !Number.isInteger(upgrade.itemId) ||
      typeof upgrade.village !== 'string' ||
      !VALID_VILLAGE_TYPES.has(upgrade.village) ||
      typeof upgrade.kind !== 'string' ||
      !VALID_UPGRADE_KINDS.has(upgrade.kind) ||
      typeof upgrade.fromLevel !== 'number' ||
      typeof upgrade.toLevel !== 'number' ||
      typeof upgrade.endsAt !== 'number' ||
      !Number.isFinite(upgrade.endsAt) ||
      typeof upgrade.source !== 'string' ||
      !VALID_SOURCES.has(upgrade.source) ||
      typeof upgrade.createdAt !== 'number' ||
      !Number.isFinite(upgrade.createdAt) ||
      typeof upgrade.status !== 'string' ||
      !VALID_UPGRADE_STATUSES.has(upgrade.status)
    ) {
      return { ok: false, message: 'Village upgrades contains an invalid ActiveUpgrade entry.' };
    }
  }

  if (!Array.isArray(raw.history)) {
    return { ok: false, message: 'Village history must be an array.' };
  }

  if (!Array.isArray(raw.unknownIds)) {
    return { ok: false, message: 'Village unknownIds must be an array.' };
  }

  if (typeof raw.importedAt !== 'number' || !Number.isFinite(raw.importedAt)) {
    return { ok: false, message: 'Village importedAt must be a finite timestamp.' };
  }

  if (typeof raw.timerBase !== 'number' || !Number.isFinite(raw.timerBase)) {
    return { ok: false, message: 'Village timerBase must be a finite timestamp.' };
  }

  if (typeof raw.datasetVersion !== 'string' || raw.datasetVersion.length === 0) {
    return { ok: false, message: 'Village datasetVersion must be a non-empty string.' };
  }

  if (!Array.isArray(raw.warnings)) {
    return { ok: false, message: 'Village warnings must be an array.' };
  }

  return { ok: true, value: raw as unknown as Village };
}

/**
 * Resolve a `:villageId` route parameter that may have had its leading `#` stripped
 * to avoid `%23` URL-fragment truncation on static-site rewrite proxies (e.g. Render).
 */
export function villageIdMatchesParam(paramId: string, bodyId: string): boolean {
  return paramId === bodyId || (!paramId.startsWith('#') && `#${paramId}` === bodyId);
}

export async function resolveUserVillageParam(
  repo: Pick<StoreRepository, 'getVillage'>,
  userId: string,
  rawParam: string | undefined,
): Promise<{ ok: true; villageId: string; record: VillageRecord | null } | { ok: false }> {
  const trimmed = rawParam?.trim();
  if (!trimmed || trimmed.length > 128) {
    return { ok: false };
  }

  const direct = await repo.getVillage(userId, trimmed);
  if (direct) {
    return { ok: true, villageId: trimmed, record: direct };
  }

  if (!trimmed.startsWith('#') && !trimmed.startsWith('local-')) {
    const withHash = `#${trimmed}`;
    const hashRecord = await repo.getVillage(userId, withHash);
    if (hashRecord) {
      return { ok: true, villageId: withHash, record: hashRecord };
    }
  }

  return { ok: true, villageId: trimmed, record: null };
}
