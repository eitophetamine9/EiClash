// ============================================================================
// Pure polling-schedule helpers for official API checks.
// Shared by the server poller (and usable in the browser for display).
// ============================================================================

import type { Category, Dataset, Village } from '../types';
import { getItem } from '../dataset';
import { normalizeTag } from '../util';

/** Check this long after an API-verifiable upgrade's end time. */
export const DEFAULT_EVENT_DELAY_MS = 3 * 60 * 1000;
/** Slow background safety-net poll for every registered tag. */
export const DEFAULT_SAFETY_INTERVAL_MS = 4 * 60 * 60 * 1000;
/** An upgrade the API still doesn't show this long after `endsAt` is flagged stale/cancelled. */
export const DEFAULT_STALE_GRACE_MS = 3 * 60 * 1000;
export const DEFAULT_BACKOFF_BASE_MS = 60 * 1000;
export const DEFAULT_BACKOFF_MAX_MS = 60 * 60 * 1000;

const VERIFIABLE: ReadonlySet<Category> = new Set<Category>(['hero', 'troop', 'siege', 'pet', 'spell', 'equipment']);

/** Categories whose levels the official player endpoint reports (and can therefore confirm). */
export function isApiVerifiableCategory(cat: Category | string | undefined | null): boolean {
  return cat != null && VERIFIABLE.has(cat as Category);
}

export interface PollPolicy {
  eventDelayMs?: number;
  safetyIntervalMs?: number;
}

export interface NextPoll {
  /** Epoch ms. May be in the past, meaning "due now". */
  at: number;
  reason: 'event' | 'safety';
  /** The upgrade that triggered an event-driven check. */
  upgradeId?: string;
}

/**
 * When should the server next ask the official API about this village?
 *  - `null` when the village has no valid registered player tag (never polled).
 *  - event: earliest `endsAt + eventDelayMs` over running upgrades on API-verifiable items
 *    (hero / troop / siege / pet / spell / equipment) not already checked after that moment.
 *    Building, wall and trap upgrades never trigger checks: the API can't see them.
 *  - safety: `(lastApiSyncAt ?? importedAt) + safetyIntervalMs`.
 * Returns whichever comes first.
 */
export function computeNextPollAt(village: Village, dataset: Dataset, now: number, policy: PollPolicy = {}): NextPoll | null {
  if (!normalizeTag(village.tag)) return null;
  const eventDelay = policy.eventDelayMs ?? DEFAULT_EVENT_DELAY_MS;
  const safetyInterval = policy.safetyIntervalMs ?? DEFAULT_SAFETY_INTERVAL_MS;
  const lastSync = typeof village.lastApiSyncAt === 'number' && Number.isFinite(village.lastApiSyncAt) ? village.lastApiSyncAt : undefined;

  let event: NextPoll | null = null;
  for (const u of village.upgrades) {
    if (u.status !== 'in_progress' || u.kind !== 'level') continue;
    const item = getItem(dataset, u.itemId);
    if (!item || !isApiVerifiableCategory(item.category)) continue;
    const at = u.endsAt + eventDelay;
    // Already checked after this moment (e.g. API had no data for the item): rely on the safety poll.
    if (lastSync !== undefined && lastSync >= at) continue;
    if (!event || at < event.at) event = { at, reason: 'event', upgradeId: u.id };
  }

  const base = lastSync ?? (Number.isFinite(village.importedAt) ? village.importedAt : now);
  const safety: NextPoll = { at: base + safetyInterval, reason: 'safety' };
  return event && event.at <= safety.at ? event : safety;
}

/**
 * Exponential backoff: base × 2^(failures-1), capped at `maxMs`. A server `Retry-After`
 * (seconds) is always honoured when it asks for a longer wait. 0 failures -> 0 ms.
 */
export function computeBackoffMs(
  consecutiveFailures: number,
  retryAfterSec?: number | null,
  baseMs: number = DEFAULT_BACKOFF_BASE_MS,
  maxMs: number = DEFAULT_BACKOFF_MAX_MS,
): number {
  const n = Number.isFinite(consecutiveFailures) ? Math.max(0, Math.floor(consecutiveFailures)) : 0;
  const exp = n <= 0 ? 0 : Math.min(maxMs, baseMs * 2 ** Math.min(n - 1, 40));
  const retryAfterMs = typeof retryAfterSec === 'number' && Number.isFinite(retryAfterSec) && retryAfterSec > 0 ? Math.ceil(retryAfterSec * 1000) : 0;
  return Math.max(exp, retryAfterMs);
}
