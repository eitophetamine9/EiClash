import type { Village } from './types';
import { upgradeStatus } from './upgrades';

export const DEFAULT_AGING_AFTER_MS = 24 * 3600 * 1000;
export const DEFAULT_STALE_AFTER_MS = 72 * 3600 * 1000;

export type StaleLevel = 'fresh' | 'aging' | 'stale';

export interface StaleStatusOptions {
  agingAfterMs?: number;
  staleAfterMs?: number;
}

export interface StaleStatusResult {
  level: StaleLevel;
  inactiveMs: number;
  unconfirmedFinishedCount: number;
  shouldNudge: boolean;
  message: string;
}

function latestVillageActivityMs(village: Village): number {
  let latest = Number.isFinite(village.importedAt) ? village.importedAt : 0;

  if (typeof village.lastApiSyncAt === 'number' && Number.isFinite(village.lastApiSyncAt) && village.lastApiSyncAt > latest) {
    latest = village.lastApiSyncAt;
  }

  for (const entry of village.history) {
    if (Number.isFinite(entry.at) && entry.at > latest) {
      latest = entry.at;
    }
  }

  for (const u of village.upgrades) {
    const ts = u.statusAt ?? u.createdAt;
    if (Number.isFinite(ts) && ts > latest) {
      latest = ts;
    }
  }

  return latest;
}

/**
 * Evaluates whether a village's tracked data is fresh, aging, or stale based on
 * time since last import/sync/manual activity and unconfirmed finished timers.
 */
export function evaluateStaleStatus(
  village: Village,
  now: number,
  opts?: StaleStatusOptions,
): StaleStatusResult {
  const agingAfterMs = opts?.agingAfterMs ?? DEFAULT_AGING_AFTER_MS;
  const staleAfterMs = opts?.staleAfterMs ?? DEFAULT_STALE_AFTER_MS;

  const lastActivity = latestVillageActivityMs(village);
  const inactiveMs = Math.max(0, now - lastActivity);

  let unconfirmedFinishedCount = 0;
  for (const u of village.upgrades) {
    if (upgradeStatus(u, now) === 'probably_finished') {
      unconfirmedFinishedCount += 1;
    }
  }

  let level: StaleLevel = 'fresh';
  if (inactiveMs >= staleAfterMs) {
    level = 'stale';
  } else if (inactiveMs >= agingAfterMs) {
    level = 'aging';
  }

  const shouldNudge = level !== 'fresh' || unconfirmedFinishedCount > 0;

  let message: string;
  if (level === 'stale') {
    const days = Math.floor(inactiveMs / (24 * 3600 * 1000));
    const suffix =
      unconfirmedFinishedCount > 0
        ? ` and ${unconfirmedFinishedCount} upgrade${unconfirmedFinishedCount === 1 ? '' : 's'} likely finished`
        : '';
    message = `No village updates for ${days}d${suffix}. Paste a fresh in-game export to resync.`;
  } else if (level === 'aging') {
    const hours = Math.floor(inactiveMs / (3600 * 1000));
    const suffix =
      unconfirmedFinishedCount > 0
        ? ` (${unconfirmedFinishedCount} unconfirmed finished)`
        : '';
    message = `Last updated ${hours}h ago${suffix}. Re-import soon to keep timers accurate.`;
  } else if (unconfirmedFinishedCount > 0) {
    message = `${unconfirmedFinishedCount} upgrade${unconfirmedFinishedCount === 1 ? ' has' : 's have'} likely finished. Confirm or paste a new export.`;
  } else {
    message = 'Village data is up to date.';
  }

  return {
    level,
    inactiveMs,
    unconfirmedFinishedCount,
    shouldNudge,
    message,
  };
}
