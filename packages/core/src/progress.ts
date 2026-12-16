import type {
  ActiveUpgrade,
  Category,
  Cost,
  Dataset,
  DatasetItem,
  DiscountConfig,
  DiscountSelection,
  ItemGroup,
  Queue,
  Village,
  VillageType,
} from './types';
import {
  BOB_HUT_ID,
  BUILDER_APPRENTICE_ID,
  BUILDER_HUT_ID,
  LAB_ASSISTANT_ID,
  absoluteMaxLevel,
  expectedCount,
  getItem,
  getLevel,
  isCountedCategory,
  maxLevelAt,
  trackableItems,
  unlockHall,
} from './dataset';
import { applyCostDiscount, applyTimeDiscount, getItemMultipliers, getQueueMultipliers } from './discounts';
import { activeUpgrades, remainingMs } from './upgrades';
import { addCost } from './util';

export interface SuperchargeProgress {
  current: number;
  max: number;
  remainingUpgrades: number;
  remainingCost: Cost;
  remainingTimeSec: number;
  upgradingTo?: number;
}

export interface ItemGroupProgress {
  groupUid?: string;
  /** True when the player owns fewer instances than unlocked at targetHall (level 0). */
  unbuilt: boolean;
  count: number;
  level: number;
  targetMax: number;
  source: ItemGroup['level']['source'] | 'unbuilt';
  upgradingTo?: number;
  activeUpgradeId?: string;
  remainingUpgrades: number;
  remainingCost: Cost;
  remainingTimeSec: number;
  supercharge?: SuperchargeProgress;
}

export interface ItemProgress {
  item: DatasetItem;
  targetMax: number;
  ownedCount: number;
  expectedCount: number;
  unbuiltCount: number;
  completedLevels: number;
  totalLevels: number;
  remainingUpgrades: number;
  inProgressCount: number;
  remainingCost: Cost;
  remainingTimeSec: number;
  supercharge?: SuperchargeProgress;
  groups: ItemGroupProgress[];
}

export interface CategoryProgress {
  category: Category;
  completedLevels: number;
  totalLevels: number;
  remainingUpgrades: number;
  remainingCost: Cost;
  remainingTimeSec: number;
  percent: number;
}

export interface HelperBoostInfo {
  itemId: number;
  name: string;
  level: number;
  maxAtHall: number;
  absoluteMax: number;
  source: ItemGroup['level']['source'] | 'none';
  /** Seconds of upgrade time saved per 24-hour day when used daily. */
  dailySavedSec: number;
}

export interface VillageHelpersSummary {
  builderApprentice: HelperBoostInfo;
  labAssistant: HelperBoostInfo;
}

export interface QueueTimes {
  builderSec: number;
  /** Lower bound: total builder time divided by effective builders (including Builder's Apprentice when active). */
  builderEstimatedSec: number;
  builderCount: number;
  labSec: number;
  /** Effective lab time factoring in Lab Assistant daily speedup. */
  labEstimatedSec: number;
  petSec: number;
  totalSec: number;
  builderDailySavedSec: number;
  labDailySavedSec: number;
}

export interface VillageProgress {
  villageType: VillageType;
  currentHall: number;
  targetHall: number;
  completedLevels: number;
  totalLevels: number;
  /** 0..100 overall level completion percentage. */
  percent: number;
  remainingUpgrades: number;
  inProgressCount: number;
  remainingCost: Cost;
  times: QueueTimes;
  helpers: VillageHelpersSummary;
  byCategory: Record<Category, CategoryProgress>;
  items: ItemProgress[];
}

export interface ProgressOptions {
  dataset: Dataset;
  discounts: DiscountConfig;
  discountSelection: DiscountSelection;
  now: number;
  villageType?: VillageType;
  /** Defaults to the village's current Town Hall (or Builder Hall). */
  targetHall?: number;
  /** Whether to include supercharge levels/cost/time in totals (defaults to true). */
  includeSupercharges?: boolean;
}

const ALL_CATEGORIES: Category[] = [
  'townhall',
  'building',
  'wall',
  'trap',
  'hero',
  'troop',
  'siege',
  'spell',
  'pet',
  'equipment',
  'helper',
  'guardian',
];

function emptyCategoryMap(): Record<Category, CategoryProgress> {
  const map = {} as Record<Category, CategoryProgress>;
  for (const category of ALL_CATEGORIES) {
    map[category] = {
      category,
      completedLevels: 0,
      totalLevels: 0,
      remainingUpgrades: 0,
      remainingCost: {},
      remainingTimeSec: 0,
      percent: 100,
    };
  }
  return map;
}

/** Count active builders in a village (Builder's Huts + B.O.B's Hut for Home Village). */
export function countBuilders(village: Village, villageType: VillageType = 'home'): number {
  if (villageType === 'builderBase') {
    const masterHuts = village.groups
      .filter((g) => g.village === 'builderBase' && (g.itemId === 1000047 || g.itemId === 1000078))
      .reduce((n, g) => n + g.count, 0);
    return Math.max(1, masterHuts);
  }
  const huts = village.groups
    .filter((g) => g.village === 'home' && (g.itemId === BUILDER_HUT_ID || g.itemId === BOB_HUT_ID))
    .reduce((n, g) => n + g.count, 0);
  return Math.max(1, huts);
}

/** Resolve Builder's Apprentice or Lab Assistant level and daily time saved from a village. */
export function getHelperBoostInfo(
  village: Village,
  dataset: Dataset,
  helperId: number,
  targetHall: number,
): HelperBoostInfo {
  const item = getItem(dataset, helperId);
  const group = village.groups.find((g) => g.village === 'home' && g.itemId === helperId);
  const absoluteMax = item ? absoluteMaxLevel(item) : 0;
  let maxAtHall = 0;
  if (item) {
    for (const row of item.levels) {
      if ((row.hall ?? 0) <= targetHall) maxAtHall = Math.max(maxAtHall, row.level);
    }
  }
  const rawLevel = group ? Math.max(0, Math.floor(group.level.value)) : 0;
  const level = absoluteMax > 0 ? Math.min(rawLevel, absoluteMax) : rawLevel;
  let dailySavedSec = 0;
  if (level > 0 && item) {
    const row = getLevel(item, level);
    const boostTime = row?.boostTimeSec ?? 3600;
    const boostMult = row?.boostMultiplier ?? level;
    dailySavedSec = Math.max(0, boostTime * boostMult);
  }
  return {
    itemId: helperId,
    name: item?.name ?? (helperId === BUILDER_APPRENTICE_ID ? "Builder's Apprentice" : 'Lab Assistant'),
    level,
    maxAtHall,
    absoluteMax,
    source: group ? group.level.source : 'none',
    dailySavedSec,
  };
}

export function getVillageHelpers(
  village: Village,
  dataset: Dataset,
  targetHall = village.townHall.value,
): VillageHelpersSummary {
  return {
    builderApprentice: getHelperBoostInfo(village, dataset, BUILDER_APPRENTICE_ID, targetHall),
    labAssistant: getHelperBoostInfo(village, dataset, LAB_ASSISTANT_ID, targetHall),
  };
}

function addTimeToQueue(times: { builder: number; lab: number; pet: number }, queue: Queue, seconds: number): void {
  if (seconds <= 0) return;
  if (queue === 'builder') times.builder += seconds;
  else if (queue === 'lab') times.lab += seconds;
  else if (queue === 'pet') times.pet += seconds;
}

/**
 * Calculate Town Hall (or Builder Hall) upgrade progress, remaining costs by resource,
 * and remaining times by queue, applying the chosen discount multipliers.
 *
 * Active in-progress upgrades are accounted for: their step cost is treated as already
 * paid, and their step time is replaced by `remainingMs(u, now) / 1000` (0 once elapsed).
 */
export function calculateProgress(village: Village, opts: ProgressOptions): VillageProgress {
  const { dataset, discounts, discountSelection, now } = opts;
  const includeSupercharges = opts.includeSupercharges ?? true;
  const villageType: VillageType = opts.villageType ?? 'home';
  const currentHall = villageType === 'home' ? village.townHall.value : (village.builderHall?.value ?? 1);
  const targetHall = Math.max(1, Math.min(dataset.maxHall[villageType], opts.targetHall ?? currentHall));

  const running = activeUpgrades(village).filter((u) => u.village === villageType);
  const runningByGroup = new Map<string, ActiveUpgrade>();
  for (const u of running) runningByGroup.set(u.groupUid, u);

  const villageGroups = village.groups.filter((g) => g.village === villageType);
  const groupsByItem = new Map<number, ItemGroup[]>();
  for (const g of villageGroups) {
    const list = groupsByItem.get(g.itemId);
    if (list) list.push(g);
    else groupsByItem.set(g.itemId, [g]);
  }

  const byCategory = emptyCategoryMap();
  const remainingCost: Cost = {};
  const queueSec = { builder: 0, lab: 0, pet: 0 };
  const itemsOut: ItemProgress[] = [];

  let totalCompleted = 0;
  let totalTargetLevels = 0;
  let totalRemainingUpgrades = 0;
  let totalInProgress = 0;

  for (const item of trackableItems(dataset, villageType)) {
    if (item.levels.length === 0) continue;
    const targetMax = maxLevelAt(dataset, item, targetHall);
    if (targetMax <= 0) continue;

    const ownedGroups = groupsByItem.get(item.id) ?? [];
    const ownedCount = ownedGroups.reduce((n, g) => n + g.count, 0);

    // Only track Hero Equipment that the player actually owns (from export or API sync).
    if (item.category === 'equipment' && ownedCount === 0) continue;

    let expected = 1;
    if (item.category === 'townhall') {
      expected = 1;
    } else if (isCountedCategory(item)) {
      if (item.id === BUILDER_HUT_ID) {
        // Extra Builder's Huts are bought with Gems, so only track the huts the player owns.
        expected = ownedCount;
      } else {
        expected = Math.max(ownedCount, expectedCount(dataset, villageType, item.id, targetHall, villageGroups));
      }
    } else {
      // Characters/spells/heroes/pets/equipment: 1 when unlocked at targetHall (or already owned).
      const unlocked = unlockHall(dataset, item) <= targetHall;
      expected = ownedCount > 0 ? ownedCount : unlocked ? 1 : 0;
    }

    if (expected === 0 && ownedCount === 0) continue;

    const mult = getItemMultipliers(discounts, discountSelection, item);
    const groupResults: ItemGroupProgress[] = [];
    let itemCompleted = 0;
    let itemTotal = 0;
    let itemRemaining = 0;
    let itemInProgress = 0;
    const itemCost: Cost = {};
    let itemTimeSec = 0;
    let itemScCurrent = 0;
    let itemScMax = 0;
    let itemScRemaining = 0;
    const itemScCost: Cost = {};
    let itemScTimeSec = 0;
    let itemScUpgradingTo: number | undefined;
    let hasItemSupercharge = false;

    const scSpec =
      item.superchargeable && item.supercharge && targetHall >= (item.supercharge.hall ?? 0)
        ? item.supercharge
        : undefined;
    const scMax = scSpec ? scSpec.levels.reduce((m, l) => Math.max(m, l.level), 0) : 0;

    // 1. Owned groups
    for (const g of ownedGroups) {
      const currentLvl = g.level.value;
      const active = runningByGroup.get(g.uid);
      const isLevelUpgrade = active && active.kind === 'level';
      const isSuperchargeUpgrade = active && active.kind === 'supercharge';
      const cappedCurrent = Math.min(currentLvl, targetMax);

      itemCompleted += cappedCurrent * g.count;
      itemTotal += targetMax * g.count;

      const gCost: Cost = {};
      let gTime = 0;
      let gRemaining = 0;

      for (let lvl = currentLvl + 1; lvl <= targetMax; lvl++) {
        gRemaining += g.count;
        if (isLevelUpgrade && active.toLevel === lvl && g.count === 1) {
          // Cost already spent; count only the remaining live timer for this step.
          const remSec = Math.ceil(remainingMs(active, now) / 1000);
          gTime += remSec;
          itemInProgress += 1;
          continue;
        }
        const row = getLevel(item, lvl);
        if (!row) continue;
        const stepCost = applyCostDiscount(row.cost, mult.cost, discounts);
        const stepTime = applyTimeDiscount(row.time, mult.time, discounts);
        addCost(gCost, stepCost, g.count);
        gTime += stepTime * g.count;
      }

      // Supercharge levels when group is at baseLevel (or targetMax)
      let groupSupercharge: SuperchargeProgress | undefined;
      if (scSpec && scMax > 0 && (currentLvl >= scSpec.baseLevel || currentLvl >= targetMax)) {
        const curSc = Math.min(g.supercharge?.value ?? 0, scMax);
        const scCost: Cost = {};
        let scTime = 0;
        let scRem = 0;
        let scActiveMatch = false;

        for (let sl = curSc + 1; sl <= scMax; sl++) {
          scRem += g.count;
          if (isSuperchargeUpgrade && active.toLevel === sl && g.count === 1) {
            scTime += Math.ceil(remainingMs(active, now) / 1000);
            scActiveMatch = true;
            continue;
          }
          const sRow = scSpec.levels.find((l) => l.level === sl);
          if (!sRow) continue;
          addCost(scCost, applyCostDiscount(sRow.cost, mult.cost, discounts), g.count);
          scTime += applyTimeDiscount(sRow.time, mult.time, discounts) * g.count;
        }

        groupSupercharge = {
          current: curSc,
          max: scMax,
          remainingUpgrades: scRem,
          remainingCost: scCost,
          remainingTimeSec: scTime,
          upgradingTo: isSuperchargeUpgrade ? active.toLevel : undefined,
        };

        hasItemSupercharge = true;
        itemScCurrent += curSc * g.count;
        itemScMax += scMax * g.count;
        itemScRemaining += scRem;
        addCost(itemScCost, scCost);
        itemScTimeSec += scTime;
        if (isSuperchargeUpgrade && itemScUpgradingTo === undefined) {
          itemScUpgradingTo = active.toLevel;
        }

        if (includeSupercharges) {
          itemCompleted += curSc * g.count;
          itemTotal += scMax * g.count;
          gRemaining += scRem;
          addCost(gCost, scCost);
          gTime += scTime;
          if (scActiveMatch) itemInProgress += 1;
        }
      }

      // Town Hall weapon upgrades (e.g., TH17 Inferno Artillery) when at that TH
      if (item.category === 'townhall') {
        const hallSpec = dataset.halls[villageType][String(targetHall)];
        if (hallSpec?.weapon && currentLvl === targetHall) {
          const curW = g.weapon?.value ?? 1;
          const maxW = hallSpec.weapon.levels.reduce((m, l) => Math.max(m, l.level), 0);
          const wMult = getQueueMultipliers(discounts, discountSelection, villageType, 'builder');
          itemCompleted += Math.min(curW, maxW);
          itemTotal += maxW;
          for (let wl = curW + 1; wl <= maxW; wl++) {
            gRemaining += 1;
            if (active && active.kind === 'weapon' && active.toLevel === wl) {
              gTime += Math.ceil(remainingMs(active, now) / 1000);
              itemInProgress += 1;
              continue;
            }
            const wRow = hallSpec.weapon.levels.find((l) => l.level === wl);
            if (!wRow) continue;
            addCost(gCost, applyCostDiscount(wRow.cost, wMult.cost, discounts), 1);
            gTime += applyTimeDiscount(wRow.time, wMult.time, discounts);
          }
        }
      }

      addCost(itemCost, gCost);
      itemTimeSec += gTime;
      itemRemaining += gRemaining;

      groupResults.push({
        groupUid: g.uid,
        unbuilt: false,
        count: g.count,
        level: currentLvl,
        targetMax,
        source: g.level.source,
        upgradingTo: isLevelUpgrade ? active.toLevel : undefined,
        activeUpgradeId: active?.id,
        remainingUpgrades: gRemaining,
        remainingCost: gCost,
        remainingTimeSec: gTime,
        ...(groupSupercharge ? { supercharge: groupSupercharge } : {}),
      });
    }

    // 2. Unbuilt instances (e.g. newly unlocked defenses/walls/traps or unresearched troops at targetHall)
    const unbuiltCount = Math.max(0, expected - ownedCount);
    if (unbuiltCount > 0) {
      // For troops/spells/heroes/pets/equipment, level 1 is unlocked when the production building is built (0 upgrade cost).
      const startLevel = isCountedCategory(item) ? 0 : 1;
      itemCompleted += startLevel * unbuiltCount;
      itemTotal += targetMax * unbuiltCount;

      const uCost: Cost = {};
      let uTime = 0;
      let uRemaining = 0;
      for (let lvl = startLevel + 1; lvl <= targetMax; lvl++) {
        uRemaining += unbuiltCount;
        const row = getLevel(item, lvl);
        if (!row) continue;
        addCost(uCost, applyCostDiscount(row.cost, mult.cost, discounts), unbuiltCount);
        uTime += applyTimeDiscount(row.time, mult.time, discounts) * unbuiltCount;
      }

      addCost(itemCost, uCost);
      itemTimeSec += uTime;
      itemRemaining += uRemaining;

      groupResults.push({
        unbuilt: true,
        count: unbuiltCount,
        level: startLevel,
        targetMax,
        source: 'unbuilt',
        remainingUpgrades: uRemaining,
        remainingCost: uCost,
        remainingTimeSec: uTime,
      });
    }

    // Aggregate into category and village totals
    const cat = byCategory[item.category];
    cat.completedLevels += itemCompleted;
    cat.totalLevels += itemTotal;
    cat.remainingUpgrades += itemRemaining;
    addCost(cat.remainingCost, itemCost);
    cat.remainingTimeSec += itemTimeSec;

    totalCompleted += itemCompleted;
    totalTargetLevels += itemTotal;
    totalRemainingUpgrades += itemRemaining;
    totalInProgress += itemInProgress;
    addCost(remainingCost, itemCost);
    addTimeToQueue(queueSec, item.queue, itemTimeSec);

    itemsOut.push({
      item,
      targetMax,
      ownedCount,
      expectedCount: expected,
      unbuiltCount,
      completedLevels: itemCompleted,
      totalLevels: itemTotal,
      remainingUpgrades: itemRemaining,
      inProgressCount: itemInProgress,
      remainingCost: itemCost,
      remainingTimeSec: itemTimeSec,
      ...(hasItemSupercharge
        ? {
            supercharge: {
              current: itemScCurrent,
              max: itemScMax,
              remainingUpgrades: itemScRemaining,
              remainingCost: itemScCost,
              remainingTimeSec: itemScTimeSec,
              upgradingTo: itemScUpgradingTo,
            },
          }
        : {}),
      groups: groupResults,
    });
  }

  for (const cat of Object.values(byCategory)) {
    cat.percent = cat.totalLevels > 0 ? Math.min(100, (cat.completedLevels / cat.totalLevels) * 100) : 100;
  }

  const builderCount = countBuilders(village, villageType);
  const helpers = getVillageHelpers(village, dataset, villageType === 'home' ? targetHall : village.townHall.value);
  const builderDailySavedSec = villageType === 'home' ? helpers.builderApprentice.dailySavedSec : 0;
  const labDailySavedSec = villageType === 'home' ? helpers.labAssistant.dailySavedSec : 0;

  const effectiveBuilders = builderCount + builderDailySavedSec / 86400;
  const builderEstimatedSec = queueSec.builder > 0 ? Math.ceil(queueSec.builder / effectiveBuilders) : 0;
  const effectiveLabRate = 1 + labDailySavedSec / 86400;
  const labEstimatedSec = queueSec.lab > 0 ? Math.ceil(queueSec.lab / effectiveLabRate) : 0;

  return {
    villageType,
    currentHall,
    targetHall,
    completedLevels: totalCompleted,
    totalLevels: totalTargetLevels,
    percent: totalTargetLevels > 0 ? Math.min(100, (totalCompleted / totalTargetLevels) * 100) : 100,
    remainingUpgrades: totalRemainingUpgrades,
    inProgressCount: totalInProgress,
    remainingCost,
    times: {
      builderSec: queueSec.builder,
      builderEstimatedSec,
      builderCount,
      labSec: queueSec.lab,
      labEstimatedSec,
      petSec: queueSec.pet,
      totalSec: queueSec.builder + queueSec.lab + queueSec.pet,
      builderDailySavedSec,
      labDailySavedSec,
    },
    helpers,
    byCategory,
    items: itemsOut,
  };
}
