import { formatRelativeTime, upgradeStatus, type Village } from '@eiclashtracker/core';

export const AGING_THRESHOLD_MS = 24 * 60 * 60 * 1000;
export const STALE_THRESHOLD_MS = 72 * 60 * 60 * 1000;
export const STALE_DISMISS_DURATION_MS = 24 * 60 * 60 * 1000;
export const STALE_DISMISS_STORAGE_KEY = 'eiclashtracker:stale-dismiss:v1';

export type StaleSeverity = 'fresh' | 'aging' | 'stale';

export interface StaleEvaluation {
  severity: StaleSeverity;
  ageMs: number;
  probablyFinishedCount: number;
  shouldNudge: boolean;
  headline: string;
  detail: string;
}

/**
 * Evaluate how stale a village's export snapshot is:
 * - `fresh`: imported < 24h ago and no unconfirmed finished timers
 * - `aging`: imported 24h–72h ago, OR has unconfirmed `probably_finished` timers
 * - `stale`: imported >= 72h ago (high drift risk for buildings & builders)
 */
export function evaluateStaleStatus(village: Village, now: number): StaleEvaluation {
  const ageMs = Math.max(0, now - village.importedAt);
  const probablyFinishedCount = village.upgrades.filter(
    (u) => upgradeStatus(u, now) === 'probably_finished',
  ).length;

  let severity: StaleSeverity = 'fresh';
  if (ageMs >= STALE_THRESHOLD_MS) {
    severity = 'stale';
  } else if (ageMs >= AGING_THRESHOLD_MS || probablyFinishedCount > 0) {
    severity = 'aging';
  }

  const relative = formatRelativeTime(village.importedAt, now);

  if (severity === 'stale') {
    const days = Math.floor(ageMs / (24 * 60 * 60 * 1000));
    const timerPart =
      probablyFinishedCount > 0
        ? ` and ${probablyFinishedCount} ${probablyFinishedCount === 1 ? 'timer has' : 'timers have'} passed`
        : '';
    return {
      severity,
      ageMs,
      probablyFinishedCount,
      shouldNudge: true,
      headline: `Village data is ${days}+ days old`,
      detail: `Last export was ${relative}${timerPart}. Re-import from Clash of Clans so building levels and builder timers stay accurate.`,
    };
  }

  if (severity === 'aging') {
    if (probablyFinishedCount > 0) {
      return {
        severity,
        ageMs,
        probablyFinishedCount,
        shouldNudge: true,
        headline: `${probablyFinishedCount} ${probablyFinishedCount === 1 ? 'upgrade' : 'upgrades'} likely finished`,
        detail:
          'Confirm finished timers below or paste a fresh export from Clash of Clans to reconcile your progress.',
      };
    }

    return {
      severity,
      ageMs,
      probablyFinishedCount,
      shouldNudge: true,
      headline: `Export imported ${relative}`,
      detail:
        'Paste a fresh export from Clash of Clans when convenient to keep building levels and active timers in sync.',
    };
  }

  return {
    severity: 'fresh',
    ageMs,
    probablyFinishedCount,
    shouldNudge: false,
    headline: 'Village data is fresh',
    detail: `Export imported ${relative}.`,
  };
}

function readDismissMap(): Record<string, number> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(STALE_DISMISS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, number>;
  } catch {
    return {};
  }
}

export function isStaleNudgeDismissed(villageId: string, now: number): boolean {
  const map = readDismissMap();
  const until = map[villageId];
  return typeof until === 'number' && Number.isFinite(until) && until > now;
}

export function dismissStaleNudgeFor24h(villageId: string, now: number): number {
  const until = now + STALE_DISMISS_DURATION_MS;
  if (typeof window === 'undefined' || !window.localStorage) return until;
  try {
    const map = readDismissMap();
    map[villageId] = until;
    window.localStorage.setItem(STALE_DISMISS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
  return until;
}
