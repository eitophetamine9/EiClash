import type { Dataset, DiscountConfig, DiscountSelection, Village } from './types';
import { getItem, maxLevelAt } from './dataset';
import { calculateProgress, type VillageProgress } from './progress';
import { activeUpgrades, remainingMs } from './upgrades';

export interface HeroWarStatus {
  itemId: number;
  name: string;
  level: number;
  targetMax: number;
  status: 'ready' | 'finishing_soon' | 'down_for_war';
  remainingSec: number;
}

export interface CwlReadinessReport {
  verdict: 'ready' | 'caution' | 'not_ready';
  windowHours: number;
  heroesReady: number;
  heroesTotal: number;
  heroesDown: number;
  offensePercent: number;
  heroes: HeroWarStatus[];
  alerts: string[];
}

const OFFENSE_BUILDING_IDS = new Set<number>([
  1000000, // Army Camp
  1000007, // Laboratory
  1000014, // Clan Castle
  1000020, // Spell Factory
  1000029, // Dark Spell Factory
  1000059, // Workshop
  1000068, // Pet House
  1000070, // Blacksmith
  1000071, // Hero Hall
  1000106, // Squad Barracks
]);

export function evaluateCwlReadiness(
  village: Village,
  opts: {
    dataset: Dataset;
    discounts: DiscountConfig;
    discountSelection: DiscountSelection;
    now: number;
    windowHours?: number;
    progress?: VillageProgress;
  },
): CwlReadinessReport {
  const { dataset, discounts, discountSelection, now } = opts;
  const windowHours = Math.max(1, opts.windowHours ?? 24);
  const windowSec = windowHours * 3600;
  const currentHall = village.townHall.value;

  const progress =
    opts.progress && opts.progress.villageType === 'home'
      ? opts.progress
      : calculateProgress(village, {
          dataset,
          discounts,
          discountSelection,
          now,
          villageType: 'home',
        });

  const runningByGroup = new Map(
    activeUpgrades(village)
      .filter((u) => u.village === 'home')
      .map((u) => [u.groupUid, u]),
  );

  const heroes: HeroWarStatus[] = [];
  for (const g of village.groups) {
    if (g.village !== 'home') continue;
    const item = getItem(dataset, g.itemId);
    if (!item || item.category !== 'hero') continue;

    const targetMax = maxLevelAt(dataset, item, currentHall);
    const active = runningByGroup.get(g.uid);
    const remSec = active ? Math.ceil(remainingMs(active, now) / 1000) : 0;

    let status: HeroWarStatus['status'] = 'ready';
    if (remSec > windowSec) status = 'down_for_war';
    else if (remSec > 0) status = 'finishing_soon';

    heroes.push({
      itemId: item.id,
      name: item.name,
      level: g.level.value,
      targetMax,
      status,
      remainingSec: remSec,
    });
  }

  heroes.sort((a, b) => a.name.localeCompare(b.name));

  // Offense completion % (Heroes + Core Offense buildings + Lab + Pets)
  let offCompleted = 0;
  let offTotal = 0;
  for (const entry of progress.items) {
    if (
      entry.item.category === 'hero' ||
      entry.item.category === 'pet' ||
      entry.item.queue === 'lab' ||
      OFFENSE_BUILDING_IDS.has(entry.item.id)
    ) {
      offCompleted += entry.completedLevels;
      offTotal += entry.totalLevels;
    }
  }
  const offensePercent = offTotal > 0 ? Math.min(100, (offCompleted / offTotal) * 100) : 100;

  const heroesDown = heroes.filter((h) => h.status === 'down_for_war').length;
  const finishingSoon = heroes.filter((h) => h.status === 'finishing_soon').length;
  const heroesReady = heroes.filter((h) => h.status === 'ready').length;

  const alerts: string[] = [];
  if (heroesDown > 0) {
    alerts.push(
      `${heroesDown} ${heroesDown === 1 ? 'hero is' : 'heroes are'} upgrading past your ${windowHours}h war window — consider a Book of Heroes or opting out.`,
    );
  }
  if (finishingSoon > 0) {
    alerts.push(
      `${finishingSoon} ${finishingSoon === 1 ? 'hero finishes' : 'heroes finish'} inside the next ${windowHours}h — time your attacks after completion.`,
    );
  }
  const unmaxedArmy = progress.items.filter(
    (it) => OFFENSE_BUILDING_IDS.has(it.item.id) && it.remainingUpgrades > 0,
  );
  if (unmaxedArmy.length > 0) {
    alerts.push(
      `Core offense upgrades pending: ${unmaxedArmy
        .slice(0, 3)
        .map((u) => u.item.name)
        .join(', ')}.`,
    );
  }

  const verdict: CwlReadinessReport['verdict'] =
    heroesDown >= 2 ? 'not_ready' : heroesDown === 1 || finishingSoon > 0 ? 'caution' : 'ready';

  return {
    verdict,
    windowHours,
    heroesReady,
    heroesTotal: heroes.length,
    heroesDown,
    offensePercent,
    heroes,
    alerts,
  };
}
