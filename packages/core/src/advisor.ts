import type {
  Category,
  Cost,
  Dataset,
  DatasetItem,
  DiscountConfig,
  DiscountSelection,
  Village,
  VillageType,
} from './types';
import {
  BUILDER_HALL_ID,
  TOWN_HALL_ID,
  getLevel,
} from './dataset';
import { applyCostDiscount, applyTimeDiscount, getItemMultipliers } from './discounts';
import { calculateProgress, type VillageProgress } from './progress';
import { activeUpgrades } from './upgrades';

export type Playstyle = 'rush' | 'balanced' | 'max';
export type AdvisorQueue = 'builder' | 'hero' | 'lab' | 'pet';

export interface UpgradeRecommendation {
  itemId: number;
  itemName: string;
  category: Category;
  village: VillageType;
  queue: AdvisorQueue;
  groupUid?: string;
  unbuilt: boolean;
  fromLevel: number;
  toLevel: number;
  targetMax: number;
  durationSec: number;
  cost: Cost;
  score: number;
  tag: string;
  reason: string;
}

export interface PlaystyleReport {
  playstyle: Playstyle;
  villageType: VillageType;
  currentHall: number;
  bottleneck: 'builder' | 'lab' | 'balanced';
  bottleneckSummary: string;
  queues: Record<AdvisorQueue, UpgradeRecommendation[]>;
  topOverall: UpgradeRecommendation[];
}

export interface AdvisorOptions {
  dataset: Dataset;
  discounts: DiscountConfig;
  discountSelection: DiscountSelection;
  now: number;
  playstyle: Playstyle;
  villageType?: VillageType;
  progress?: VillageProgress;
  limitPerQueue?: number;
}

// Home Village strategic ID tiers (verified against packages/data/upgrades.json)
const HOME_CORE_OFFENSE = new Set<number>([
  1000014, // Clan Castle
  1000007, // Laboratory
  1000000, // Army Camp
  1000071, // Hero Hall
  1000070, // Blacksmith
  1000020, // Spell Factory
  1000029, // Dark Spell Factory
  1000068, // Pet House
  1000059, // Workshop
  1000006, // Barracks
  1000026, // Dark Barracks
  1000106, // Squad Barracks
]);

const HOME_STORAGES = new Set<number>([
  1000005, // Gold Storage
  1000003, // Elixir Storage
  1000024, // Dark Elixir Storage
]);

const HOME_SIGNATURE_DEFENSES = new Set<number>([
  1000077, // Monolith
  1000031, // Eagle Artillery
  1000067, // Scattershot
  1000027, // Inferno Tower
  1000021, // X-Bow
  1000012, // Air Defense
  1000072, // Spell Tower
  1000089, // Firespitter
  1000084, // Multi-Archer Tower
  1000085, // Ricochet Cannon
  1000079, // Multi-Gear Tower
  1000086, // Revenge Tower
  1000102, // Super Wizard Tower
  1000107, // Spiky Tower
  1000108, // Firecracker Tower
  1000015, // Builder's Hut (battle builder repair)
]);

const HOME_COLLECTORS = new Set<number>([
  1000004, // Gold Mine
  1000002, // Elixir Collector
  1000023, // Dark Elixir Drill
]);

// Builder Base strategic ID tiers
const BB_CORE_OFFENSE = new Set<number>([
  1000046, // Star Laboratory
  1000040, // Builder Barracks
  1000042, // Army Camp
  1000049, // Reinforcement Camp
  1000039, // Clock Tower
  1000065, // B.O.B Control
  1000078, // O.T.T.O's Outpost
  1000082, // Healing Hut
]);

const BB_STORAGES = new Set<number>([
  1000038, // BB Gold Storage
  1000036, // BB Elixir Storage
]);

const BB_SIGNATURE_DEFENSES = new Set<number>([
  1000052, // Mega Tesla
  1000063, // Lava Launcher
  1000056, // Roaster
  1000057, // Giant Cannon
  1000045, // Multi Mortar (also Gear-Up / B.O.B defense target)
  1000055, // Crusher
  1000054, // Air Bombs
  1000081, // BB X-Bow
]);

/** Build a lookup of itemId -> names of merged buildings that consume it. */
function buildMergePrereqMap(dataset: Dataset): Map<number, string[]> {
  const map = new Map<number, string[]>();
  for (const item of Object.values(dataset.items)) {
    if (!item.merge) continue;
    for (const c of item.merge.consumes) {
      const list = map.get(c.id) ?? [];
      if (!list.includes(item.name)) list.push(item.name);
      map.set(c.id, list);
    }
  }
  return map;
}

function advisorQueueOf(item: DatasetItem): AdvisorQueue | null {
  if (item.category === 'hero') return 'hero';
  if (item.queue === 'builder') return 'builder';
  if (item.queue === 'lab') return 'lab';
  if (item.queue === 'pet') return 'pet';
  return null;
}

function formatDaysShort(sec: number): string {
  const days = sec / 86400;
  if (days >= 10) return `${Math.round(days)}d`;
  return `${days.toFixed(1)}d`;
}

/**
 * Compute prioritized upgrade recommendations tailored to the user's playstyle:
 * - `rush`: Offense, Heroes, Storages, Merge prereqs, and fast Hall progression (or B.O.B 6th Builder in BB)
 * - `balanced`: Offense & Heroes first, then signature defenses, then point defenses
 * - `max`: Full completion of every category at the current Hall before advancing Hall
 */
export function recommendUpgrades(village: Village, opts: AdvisorOptions): PlaystyleReport {
  const { dataset, discounts, discountSelection, now, playstyle } = opts;
  const villageType: VillageType = opts.villageType ?? 'home';
  const limitPerQueue = opts.limitPerQueue ?? 5;

  const progress =
    opts.progress && opts.progress.villageType === villageType
      ? opts.progress
      : calculateProgress(village, {
          dataset,
          discounts,
          discountSelection,
          now,
          villageType,
        });

  const currentHall = progress.currentHall;
  const mergePrereqs = buildMergePrereqMap(dataset);
  const busyUids = new Set(
    activeUpgrades(village)
      .filter((u) => u.village === villageType)
      .map((u) => u.groupUid),
  );

  // Check bottleneck (Builder vs Lab)
  const bEst = progress.times.builderEstimatedSec;
  const lEst = progress.times.labEstimatedSec;
  let bottleneck: 'builder' | 'lab' | 'balanced' = 'balanced';
  let bottleneckSummary = 'Builders and Laboratory are well balanced.';
  if (lEst > bEst + 3 * 86400 && lEst > bEst * 1.15) {
    bottleneck = 'lab';
    bottleneckSummary = `Laboratory is ${formatDaysShort(lEst - bEst)} behind Builders — keep research running 24/7.`;
  } else if (bEst > lEst + 3 * 86400 && bEst > lEst * 1.15) {
    bottleneck = 'builder';
    bottleneckSummary = `Builders are ${formatDaysShort(bEst - lEst)} behind Laboratory — avoid idle builders.`;
  }

  // Count remaining non-hall/non-wall upgrades for Hall readiness scoring
  const coreOffenseRemaining = progress.items
    .filter((it) =>
      villageType === 'home' ? HOME_CORE_OFFENSE.has(it.item.id) : BB_CORE_OFFENSE.has(it.item.id),
    )
    .reduce((n, it) => n + it.remainingUpgrades, 0);

  const nonWallRemaining = progress.items
    .filter((it) => it.item.category !== 'townhall' && it.item.category !== 'wall')
    .reduce((n, it) => n + it.remainingUpgrades, 0);

  const queues: Record<AdvisorQueue, UpgradeRecommendation[]> = {
    builder: [],
    hero: [],
    lab: [],
    pet: [],
  };

  for (const entry of progress.items) {
    const item = entry.item;
    if (item.category === 'wall' || item.category === 'equipment') continue;
    const queue = advisorQueueOf(item);
    if (!queue) continue;

    // Pick best representative group for this item: prefer unbuilt first (new building unlocks),
    // otherwise the lowest-level idle group below targetMax.
    const eligibleGroups = entry.groups.filter((g) => {
      if (g.level >= g.targetMax) return false;
      if (g.groupUid && (g.activeUpgradeId || busyUids.has(g.groupUid))) return false;
      return true;
    });
    if (eligibleGroups.length === 0) continue;

    eligibleGroups.sort((a, b) => {
      if (a.unbuilt !== b.unbuilt) return a.unbuilt ? -1 : 1;
      return a.level - b.level;
    });

    const chosen = eligibleGroups[0]!;
    const fromLevel = chosen.level;
    const toLevel = fromLevel + 1;
    const row = getLevel(item, toLevel);
    if (!row) continue;

    const mult = getItemMultipliers(discounts, discountSelection, item);
    const durationSec = applyTimeDiscount(row.time, mult.time, discounts);
    const cost = applyCostDiscount(row.cost, mult.cost, discounts);

    let score = 100;
    let tag = 'Upgrade';
    let reason = `Lv ${fromLevel} → ${toLevel} toward ${villageType === 'home' ? 'TH' : 'BH'}${currentHall} max.`;

    const isHall = item.id === TOWN_HALL_ID || item.id === BUILDER_HALL_ID;
    const isCoreOffense =
      villageType === 'home' ? HOME_CORE_OFFENSE.has(item.id) : BB_CORE_OFFENSE.has(item.id);
    const isStorage =
      villageType === 'home' ? HOME_STORAGES.has(item.id) : BB_STORAGES.has(item.id);
    const isSignature =
      villageType === 'home'
        ? HOME_SIGNATURE_DEFENSES.has(item.id)
        : BB_SIGNATURE_DEFENSES.has(item.id);
    const isCollector = HOME_COLLECTORS.has(item.id);
    const mergeTargets = mergePrereqs.get(item.id);
    const deficitRatio = entry.targetMax > 0 ? (entry.targetMax - fromLevel) / entry.targetMax : 0;

    if (chosen.unbuilt) {
      score += 220;
      tag = 'New Unlock';
      reason = `Place newly unlocked ${item.name} immediately for instant base power.`;
    }

    if (isHall) {
      if (playstyle === 'rush') {
        score = coreOffenseRemaining === 0 ? 960 : 520;
        tag = coreOffenseRemaining === 0 ? 'Ready to Advance' : 'Rush Target';
        reason =
          coreOffenseRemaining === 0
            ? 'Core offense is maxed for this Hall — advance now to unlock higher Magic Item value & new offense.'
            : `${coreOffenseRemaining} core offense upgrades left before advancing Hall.`;
      } else if (playstyle === 'balanced') {
        score = progress.percent >= 80 ? 780 : 120;
        tag = progress.percent >= 80 ? 'Near Ready' : 'Hold Hall';
        reason =
          progress.percent >= 80
            ? `Village is ${Math.round(progress.percent)}% complete — safe to prepare Hall upgrade.`
            : 'Finish core offense, heroes, and key defenses before upgrading Hall.';
      } else {
        score = nonWallRemaining === 0 ? 1100 : 10;
        tag = nonWallRemaining === 0 ? 'Maxed — Upgrade!' : 'Wait for Max';
        reason =
          nonWallRemaining === 0
            ? 'Every non-wall upgrade is complete — ready for the next Hall!'
            : `${nonWallRemaining} non-wall upgrades still remaining before maxing this Hall.`;
      }
    } else if (item.category === 'hero') {
      if (playstyle === 'rush') {
        score += 820 + Math.round(deficitRatio * 80);
        tag = 'Hero Priority';
        reason =
          villageType === 'builderBase'
            ? 'Counts directly toward the 45 combined Hero levels required for 6th Builder (B.O.B).'
            : 'Heroes are the #1 offensive bottleneck when strategic rushing — keep one down constantly.';
      } else if (playstyle === 'balanced') {
        score += 780 + Math.round(deficitRatio * 80);
        tag = 'Hero Power';
        reason = 'Higher hero DPS & ability scaling improves every war and farming attack.';
      } else {
        score += 740 + Math.round(deficitRatio * 120);
        tag = 'Hero Max';
        reason = `Close hero gap (${entry.targetMax - fromLevel} levels behind Hall cap).`;
      }
    } else if (isCoreOffense) {
      score += playstyle === 'rush' ? 920 : playstyle === 'balanced' ? 860 : 800;
      tag = 'Core Offense';
      reason =
        villageType === 'builderBase' && item.id === 1000039
          ? 'Clock Tower boosts both Builder Base builders and Star Lab every day.'
          : 'Unlocks army capacity, troop levels, spells, or hero slots — highest offensive ROI.';
    } else if (isStorage) {
      score += playstyle === 'rush' ? 760 : playstyle === 'balanced' ? 680 : 620;
      tag = 'Capacity & Runes';
      reason = 'Required to afford top-tier upgrades and maximizes Rune value.';
    } else if (mergeTargets && mergeTargets.length > 0 && currentHall >= 15) {
      score += playstyle === 'rush' ? 680 : playstyle === 'balanced' ? 640 : 620;
      tag = 'Merge Prereq';
      reason = `Needed to unlock merged defense (${mergeTargets.slice(0, 2).join(', ')}).`;
    } else if (isSignature) {
      score += playstyle === 'rush' ? 420 : playstyle === 'balanced' ? 660 : 680;
      tag = 'Key Defense';
      reason =
        villageType === 'builderBase' && item.id === 1000045
          ? 'High-impact defense and counts toward the Lv 9 defense B.O.B milestone & Home Mortar Gear-Up.'
          : 'High war-defense impact per builder day.';
    } else if (item.queue === 'lab') {
      const levelBonus =
        villageType === 'builderBase' && playstyle === 'rush'
          ? Math.round((fromLevel / Math.max(1, entry.targetMax)) * 220)
          : Math.round(deficitRatio * 140);
      score += 560 + levelBonus;
      if (bottleneck === 'lab') score += 60;
      tag =
        villageType === 'builderBase' && playstyle === 'rush'
          ? 'B.O.B Troop Rush'
          : item.category === 'spell'
            ? 'Core Spell'
            : item.category === 'siege'
              ? 'Siege Machine'
              : 'Lab Upgrade';
      reason =
        villageType === 'builderBase' && playstyle === 'rush'
          ? 'Focus your highest-level troop straight to Lv 18 to unlock the 6th Builder faster.'
          : 'Keeps the Laboratory busy and strengthens army versatility.';
    } else if (item.queue === 'pet') {
      score += 650 + Math.round(deficitRatio * 100);
      tag = 'Pet House';
      reason = 'Independent Pet House queue — zero builder conflict.';
    } else if (item.category === 'trap') {
      score += playstyle === 'rush' ? 180 : playstyle === 'balanced' ? 390 : 540 + Math.round(deficitRatio * 100);
      tag = playstyle === 'max' ? 'Trap Cleanup' : 'Trap';
      reason =
        playstyle === 'max'
          ? 'Short upgrade time — great for filling builder gaps on the road to 100% max.'
          : 'Low-cost defensive surprise; slot between major upgrades.';
    } else if (isCollector) {
      score += playstyle === 'rush' ? 150 : playstyle === 'balanced' ? 300 : 480 + Math.round(deficitRatio * 90);
      tag = 'Passive Income';
      reason = 'Steady passive resource income; prioritize after core offense and defenses.';
    } else {
      // Standard point defenses
      score += playstyle === 'rush' ? 240 : playstyle === 'balanced' ? 490 : 600 + Math.round(deficitRatio * 110);
      tag = playstyle === 'max' ? 'Defense Max' : 'Defense';
      reason =
        playstyle === 'max'
          ? `${entry.targetMax - fromLevel} levels below Hall cap — keeps defense curve even.`
          : 'Solid point defense upgrade once core offense and signature defenses are up.';
    }

    // In 'max' mode, give a slight tiebreaker bump to behind-curve items so everything finishes evenly
    if (playstyle === 'max' && !isHall) {
      score += Math.round(deficitRatio * 60);
    }

    queues[queue].push({
      itemId: item.id,
      itemName: item.name,
      category: item.category,
      village: villageType,
      queue,
      groupUid: chosen.groupUid,
      unbuilt: chosen.unbuilt,
      fromLevel,
      toLevel,
      targetMax: entry.targetMax,
      durationSec,
      cost,
      score,
      tag,
      reason,
    });
  }

  const sortRecs = (a: UpgradeRecommendation, b: UpgradeRecommendation) =>
    b.score - a.score || b.durationSec - a.durationSec || a.itemName.localeCompare(b.itemName);

  for (const q of Object.keys(queues) as AdvisorQueue[]) {
    queues[q].sort(sortRecs);
    queues[q] = queues[q].slice(0, limitPerQueue);
  }

  const topOverall = [
    ...queues.builder,
    ...queues.hero,
    ...queues.lab,
    ...queues.pet,
  ]
    .sort(sortRecs)
    .slice(0, limitPerQueue);

  return {
    playstyle,
    villageType,
    currentHall,
    bottleneck,
    bottleneckSummary,
    queues,
    topOverall,
  };
}
