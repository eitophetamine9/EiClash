import type { ActiveUpgrade, Dataset, Village } from './types';
import { getVillageHelpers } from './progress';
import { completeUpgrade } from './upgrades';

const DAY_SEC = 86_400;

/**
 * Fast, safe O(1) heuristic check to detect whether arbitrary clipboard / pasted text
 * looks like an official Clash of Clans in-game JSON village export before attempting JSON.parse.
 */
export function looksLikeVillageExport(raw: string | null | undefined): boolean {
  if (!raw || raw.length < 30 || raw.length > 2_000_000) return false;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return false;
  return trimmed.includes('"buildings"') && trimmed.includes('"data"');
}

/**
 * Computes the effective completion timestamp (epoch ms) for an active upgrade,
 * optionally factoring in daily recurring Helper Hut boosts (Builder's Apprentice / Lab Assistant)
 * so countdowns stay accurate between manual village exports.
 */
export function effectiveUpgradeEndsAt(
  u: ActiveUpgrade,
  village: Village,
  dataset: Dataset,
  applyHelperSpeedup = true,
): { endsAt: number; savedMs: number } {
  if (!applyHelperSpeedup || u.status !== 'in_progress' || u.village !== 'home') {
    return { endsAt: u.endsAt, savedMs: 0 };
  }

  const assignments = village.helperAssignments;
  if (!assignments) return { endsAt: u.endsAt, savedMs: 0 };

  const helpers = getVillageHelpers(village, dataset);
  let dailySavedSec = 0;

  if (
    assignments.builderApprenticeUpgradeId === u.id &&
    assignments.builderApprenticeRecurrent &&
    helpers.builderApprentice.dailySavedSec > 0
  ) {
    dailySavedSec = helpers.builderApprentice.dailySavedSec;
  } else if (
    assignments.labAssistantUpgradeId === u.id &&
    assignments.labAssistantRecurrent &&
    helpers.labAssistant.dailySavedSec > 0
  ) {
    dailySavedSec = helpers.labAssistant.dailySavedSec;
  }

  if (dailySavedSec <= 0) {
    return { endsAt: u.endsAt, savedMs: 0 };
  }

  const baseTime = u.source === 'export' ? village.timerBase : u.createdAt;
  const rawSpanMs = Math.max(0, u.endsAt - baseTime);
  if (rawSpanMs === 0) return { endsAt: u.endsAt, savedMs: 0 };

  const speedFactor = (DAY_SEC + dailySavedSec) / DAY_SEC;
  const adjustedSpanMs = Math.round(rawSpanMs / speedFactor);
  const adjustedEndsAt = Math.min(u.endsAt, baseTime + adjustedSpanMs);
  return {
    endsAt: adjustedEndsAt,
    savedMs: Math.max(0, u.endsAt - adjustedEndsAt),
  };
}

export interface AutoAdvanceResult {
  village: Village;
  completed: ActiveUpgrade[];
}

/**
 * Automatically completes any running upgrades whose (optionally Helper-adjusted)
 * end timestamp has already passed. Non-mutating and safe to call repeatedly.
 */
export function autoAdvanceFinishedUpgrades(
  village: Village,
  dataset: Dataset,
  now: number,
  opts?: { applyHelperSpeedup?: boolean },
): AutoAdvanceResult {
  const applyHelper = opts?.applyHelperSpeedup ?? true;
  const due = village.upgrades.filter((u) => {
    if (u.status !== 'in_progress') return false;
    const { endsAt } = effectiveUpgradeEndsAt(u, village, dataset, applyHelper);
    return now >= endsAt;
  });

  if (due.length === 0) {
    return { village, completed: [] };
  }

  let current = village;
  const completed: ActiveUpgrade[] = [];

  for (const u of due) {
    const res = completeUpgrade(current, u.id, now, 'manual');
    if (res.ok) {
      current = res.village;
      completed.push(u);
    }
  }

  return { village: current, completed };
}
