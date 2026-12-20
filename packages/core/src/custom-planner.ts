import type {
  Category,
  Cost,
  Dataset,
  DatasetItem,
  DiscountConfig,
  DiscountSelection,
  Queue,
  Village,
  VillageType,
} from './types';
import {
  absoluteMaxLevel,
  expectedCount,
  getItem,
  getLevel,
  isCountedCategory,
  maxLevelAt,
  trackableItems,
} from './dataset';
import { applyCostDiscount, applyTimeDiscount, getItemMultipliers } from './discounts';
import { countBuilders, getVillageHelpers } from './progress';
import { addCost } from './util';

const DAY_SEC = 86_400;

export type CustomPlanKind = 'level' | 'supercharge';

export interface CustomPlanEntry {
  id: string;
  itemId: number;
  village: VillageType;
  kind: CustomPlanKind;
  fromLevel: number;
  toLevel: number;
  quantity: number;
}

export interface ItemPlanBaseline {
  item: DatasetItem;
  minLevel: number;
  maxLevel: number;
  ownedCount: number;
  maxCountAtHall: number;
  maxLevelAtHall: number;
  absoluteMax: number;
  superchargeCurrent: number;
  superchargeMax: number;
}

export interface CustomPlanItemBreakdown {
  entry: CustomPlanEntry;
  item: DatasetItem;
  steps: number;
  cost: Cost;
  rawCost: Cost;
  timeSec: number;
  rawTimeSec: number;
  queue: Queue;
}

export interface CustomPlanSummary {
  items: CustomPlanItemBreakdown[];
  totalSteps: number;
  totalCost: Cost;
  rawCost: Cost;
  savedCost: Cost;
  builderSec: number;
  labSec: number;
  petSec: number;
  totalTimeSec: number;
  rawTimeSec: number;
  savedTimeSec: number;
  builderCount: number;
  builderDailySavedSec: number;
  labDailySavedSec: number;
  estimatedBuilderWallSec: number;
  estimatedLabWallSec: number;
  estimatedWallSec: number;
}

export interface CustomPlanOptions {
  dataset: Dataset;
  discounts: DiscountConfig;
  discountSelection: DiscountSelection;
  villageType?: VillageType;
  useHelperSpeedup?: boolean;
  builderCountOverride?: number;
}

export type CustomPlanPreset =
  | 'heroes_plus_1'
  | 'core_offense'
  | 'core_defenses'
  | 'pets_plus_1'
  | 'equipment_breakpoints';

function subtractCost(raw: Cost, discounted: Cost): Cost {
  const out: Cost = {};
  for (const key of Object.keys(raw)) {
    const diff = Math.max(0, (raw[key] ?? 0) - (discounted[key] ?? 0));
    if (diff > 0) out[key] = diff;
  }
  return out;
}

export function getItemPlanBaseline(
  village: Village,
  dataset: Dataset,
  itemId: number,
  villageType: VillageType,
): ItemPlanBaseline | null {
  const item = getItem(dataset, itemId);
  if (!item || item.village !== villageType) return null;

  const hall = villageType === 'home' ? village.townHall.value : (village.builderHall?.value ?? 1);
  const villageGroups = village.groups.filter((g) => g.village === villageType);
  const ownedGroups = villageGroups.filter((g) => g.itemId === itemId);
  const ownedCount = ownedGroups.reduce((n, g) => n + g.count, 0);

  const absMax = absoluteMaxLevel(item);
  const hallMax = maxLevelAt(dataset, item, hall);
  const maxCountAtHall = isCountedCategory(item)
    ? Math.max(1, ownedCount, expectedCount(dataset, villageType, itemId, hall, villageGroups))
    : 1;

  let minLevel = 0;
  let maxLevel = 0;
  if (ownedGroups.length > 0) {
    const levels = ownedGroups.map((g) => g.level.value);
    minLevel = Math.min(...levels);
    maxLevel = Math.max(...levels);
    if (ownedCount < maxCountAtHall && isCountedCategory(item)) {
      minLevel = 0;
    }
  }

  const scMax = item.supercharge?.levels?.length ?? 0;
  const scCurrent =
    ownedGroups.length > 0
      ? Math.min(...ownedGroups.map((g) => g.supercharge?.value ?? 0))
      : 0;

  return {
    item,
    minLevel,
    maxLevel,
    ownedCount,
    maxCountAtHall,
    maxLevelAtHall: hallMax > 0 ? hallMax : absMax,
    absoluteMax: absMax,
    superchargeCurrent: scCurrent,
    superchargeMax: scMax,
  };
}

export function calculateCustomPlan(
  entries: CustomPlanEntry[],
  village: Village,
  opts: CustomPlanOptions,
): CustomPlanSummary {
  const { dataset, discounts, discountSelection } = opts;
  const villageType: VillageType = opts.villageType ?? 'home';
  const useHelperSpeedup = opts.useHelperSpeedup ?? true;

  const totalCost: Cost = {};
  const rawCost: Cost = {};
  let builderSec = 0;
  let labSec = 0;
  let petSec = 0;
  let totalTimeSec = 0;
  let rawTimeSec = 0;
  let totalSteps = 0;
  const items: CustomPlanItemBreakdown[] = [];

  for (const entry of entries) {
    if (entry.village !== villageType) continue;
    const item = getItem(dataset, entry.itemId);
    if (!item || item.village !== villageType) continue;

    const qty = Math.max(1, Math.floor(entry.quantity || 1));
    const maxCap =
      entry.kind === 'supercharge'
        ? (item.supercharge?.levels?.length ?? 0)
        : absoluteMaxLevel(item);
    const fromLv = Math.max(0, Math.min(maxCap, Math.floor(entry.fromLevel)));
    const toLv = Math.max(fromLv, Math.min(maxCap, Math.floor(entry.toLevel)));
    if (toLv <= fromLv) continue;

    const mult = getItemMultipliers(discounts, discountSelection, item);
    const entryCost: Cost = {};
    const entryRawCost: Cost = {};
    let entryTimeSec = 0;
    let entryRawTimeSec = 0;
    let entrySteps = 0;

    for (let lv = fromLv + 1; lv <= toLv; lv++) {
      const row =
        entry.kind === 'supercharge'
          ? item.supercharge?.levels?.find((s) => s.level === lv)
          : getLevel(item, lv);
      if (!row) continue;

      const stepRawCost: Cost = {};
      for (const [res, amt] of Object.entries(row.cost)) {
        if (typeof amt === 'number' && amt > 0) stepRawCost[res] = amt * qty;
      }
      const stepDiscCost = applyCostDiscount(stepRawCost, mult.cost, discounts);
      addCost(entryRawCost, stepRawCost);
      addCost(entryCost, stepDiscCost);

      const stepRawTime = Math.max(0, row.time) * qty;
      const stepDiscTime = applyTimeDiscount(row.time, mult.time, discounts) * qty;
      entryRawTimeSec += stepRawTime;
      entryTimeSec += stepDiscTime;
      entrySteps += qty;
    }

    if (entrySteps === 0) continue;

    addCost(totalCost, entryCost);
    addCost(rawCost, entryRawCost);
    totalTimeSec += entryTimeSec;
    rawTimeSec += entryRawTimeSec;
    totalSteps += entrySteps;

    if (item.queue === 'builder') builderSec += entryTimeSec;
    else if (item.queue === 'lab') labSec += entryTimeSec;
    else if (item.queue === 'pet') petSec += entryTimeSec;

    items.push({
      entry: { ...entry, fromLevel: fromLv, toLevel: toLv, quantity: qty },
      item,
      steps: entrySteps,
      cost: entryCost,
      rawCost: entryRawCost,
      timeSec: entryTimeSec,
      rawTimeSec: entryRawTimeSec,
      queue: item.queue,
    });
  }

  const builderCount = Math.max(
    1,
    Math.floor(opts.builderCountOverride ?? countBuilders(village, villageType)),
  );
  const helpers =
    villageType === 'home' && useHelperSpeedup
      ? getVillageHelpers(village, dataset)
      : null;
  const builderDailySavedSec = helpers?.builderApprentice.dailySavedSec ?? 0;
  const labDailySavedSec = helpers?.labAssistant.dailySavedSec ?? 0;

  const effectiveBuilders = builderCount + builderDailySavedSec / DAY_SEC;
  const effectiveLabSpeed = 1 + labDailySavedSec / DAY_SEC;

  const estimatedBuilderWallSec =
    builderSec > 0 ? Math.round(builderSec / Math.max(1, effectiveBuilders)) : 0;
  const estimatedLabWallSec =
    labSec > 0 ? Math.round(labSec / Math.max(1, effectiveLabSpeed)) : 0;
  const estimatedWallSec = Math.max(estimatedBuilderWallSec, estimatedLabWallSec, petSec);

  return {
    items,
    totalSteps,
    totalCost,
    rawCost,
    savedCost: subtractCost(rawCost, totalCost),
    builderSec,
    labSec,
    petSec,
    totalTimeSec,
    rawTimeSec,
    savedTimeSec: Math.max(0, rawTimeSec - totalTimeSec),
    builderCount,
    builderDailySavedSec,
    labDailySavedSec,
    estimatedBuilderWallSec,
    estimatedLabWallSec,
    estimatedWallSec,
  };
}

const CORE_OFFENSE_NAMES = new Set([
  'clan castle',
  'laboratory',
  'army camp',
  'hero hall',
  'blacksmith',
  'barracks',
  'dark barracks',
  'spell factory',
  'dark spell factory',
  'workshop',
  'pet house',
  'star laboratory',
  'builder barracks',
  'reinforcement camp',
]);

const CORE_DEFENSE_NAMES = new Set([
  'eagle artillery',
  'monolith',
  'scattershot',
  'inferno tower',
  'x-bow',
  'spell tower',
  'ricochet cannon',
  'multi-archer tower',
  'firespitter',
  'multi-gear tower',
  'air defense',
  'mega tesla',
  'lava launcher',
  'roaster',
  'giant cannon',
  'x-bow',
]);

export function buildCustomPlanPreset(
  village: Village,
  dataset: Dataset,
  villageType: VillageType,
  preset: CustomPlanPreset,
): CustomPlanEntry[] {
  const out: CustomPlanEntry[] = [];
  const allItems = trackableItems(dataset, villageType);

  const pushIfUpgradable = (
    item: DatasetItem,
    opts: { delta?: number; cap?: number; qty?: number; ownedOnly?: boolean },
  ) => {
    const base = getItemPlanBaseline(village, dataset, item.id, villageType);
    if (!base) return;
    if (opts.ownedOnly && base.ownedCount === 0) return;
    const cap = opts.cap !== undefined ? Math.min(base.maxLevelAtHall, opts.cap) : base.maxLevelAtHall;
    const toLv = opts.delta !== undefined ? Math.min(cap, base.minLevel + opts.delta) : cap;
    if (toLv <= base.minLevel) return;
    out.push({
      id: `plan-${item.id}-level`,
      itemId: item.id,
      village: villageType,
      kind: 'level',
      fromLevel: base.minLevel,
      toLevel: toLv,
      quantity: opts.qty ?? Math.max(1, base.ownedCount || 1),
    });
  };

  if (preset === 'heroes_plus_1') {
    for (const item of allItems) {
      if (item.category === 'hero') pushIfUpgradable(item, { delta: 1, qty: 1, ownedOnly: true });
    }
    return out;
  }

  if (preset === 'pets_plus_1') {
    for (const item of allItems) {
      if (item.category === 'pet') pushIfUpgradable(item, { delta: 1, qty: 1, ownedOnly: true });
    }
    return out;
  }

  if (preset === 'equipment_breakpoints') {
    for (const item of allItems) {
      if (item.category !== 'equipment') continue;
      const absMax = absoluteMaxLevel(item);
      const breakpoint = absMax >= 27 ? 21 : 18;
      pushIfUpgradable(item, { cap: breakpoint, qty: 1, ownedOnly: true });
    }
    return out;
  }

  if (preset === 'core_offense') {
    for (const item of allItems) {
      if (item.category === 'building' && CORE_OFFENSE_NAMES.has(item.name.toLowerCase())) {
        pushIfUpgradable(item, {});
      }
    }
    return out;
  }

  if (preset === 'core_defenses') {
    for (const item of allItems) {
      if (item.category === 'building' && CORE_DEFENSE_NAMES.has(item.name.toLowerCase())) {
        pushIfUpgradable(item, {});
      }
    }
    return out;
  }

  return out;
}

export const PLANNER_CATEGORY_ORDER: readonly Category[] = [
  'hero',
  'building',
  'equipment',
  'pet',
  'troop',
  'spell',
  'siege',
  'trap',
  'wall',
  'townhall',
];
