import type { Dataset, DatasetItem, DatasetLevel, VillageType, ItemGroup } from './types';

export const TOWN_HALL_ID = 1000001;
export const BUILDER_HALL_ID = 1000034;
export const WALL_ID = 1000010;
export const BUILDER_HUT_ID = 1000015;
export const BOB_HUT_ID = 1000064;
export const BUILDER_APPRENTICE_ID = 93000000;
export const LAB_ASSISTANT_ID = 93000001;

export function hallIdFor(village: VillageType): number {
  return village === 'home' ? TOWN_HALL_ID : BUILDER_HALL_ID;
}

export function getItem(ds: Dataset, id: number): DatasetItem | undefined {
  return ds.items[String(id)];
}

export function getLevel(item: DatasetItem, level: number): DatasetLevel | undefined {
  // levels are sorted ascending and contiguous from 1 in the generated data, but don't rely on it
  const direct = item.levels[level - 1];
  if (direct && direct.level === level) return direct;
  return item.levels.find((l) => l.level === level);
}

export function absoluteMaxLevel(item: DatasetItem): number {
  return item.levels.reduce((m, l) => Math.max(m, l.level), 0);
}

/** Hall level at which the item first becomes available (0 = always). */
export function unlockHall(ds: Dataset, item: DatasetItem): number {
  if (item.unlock?.hall != null) return item.unlock.hall;
  const first = item.levels[0];
  return first?.hall ?? 0;
}

/**
 * Highest level reachable at the given hall level, or 0 if the item is not yet unlocked.
 * Uses the dataset's per-level `hall` requirement.
 */
export function maxLevelAt(ds: Dataset, item: DatasetItem, hall: number): number {
  if (item.levels.length === 0) return 0;
  if (item.category === 'townhall') return hall;
  if (unlockHall(ds, item) > hall) return 0;
  let max = 0;
  for (const l of item.levels) {
    if ((l.hall ?? 0) <= hall) max = Math.max(max, l.level);
  }
  // an unlocked character always has at least level 1
  return Math.max(max, 1);
}

/**
 * Number of instances of a building/trap/wall the player can own at a hall level,
 * from the hall's cumulative `unlocks`, minus instances consumed by merges.
 */
export function expectedCount(
  ds: Dataset,
  village: VillageType,
  itemId: number,
  hall: number,
  groups: Pick<ItemGroup, 'itemId' | 'count' | 'level'>[] = [],
): number {
  const table = ds.halls[village];
  let count = 0;
  for (let h = 1; h <= hall; h++) {
    count += table[String(h)]?.unlocks[String(itemId)] ?? 0;
  }
  // Merges that consume this item: merged buildings the player actually owns.
  for (const g of groups) {
    const merged = getItem(ds, g.itemId);
    if (merged?.merge && g.level.value >= merged.merge.atLevel) {
      const consumed = merged.merge.consumes.filter((c) => c.id === itemId).length;
      count -= consumed * g.count;
    }
  }
  // Town Hall level merges (e.g. Eagle Artillery merged into Town Hall 17)
  for (let h = 1; h <= hall; h++) {
    const mc = table[String(h)]?.mergeConsumes;
    if (mc) count -= mc.filter((c) => c.id === itemId).length;
  }
  return Math.max(0, count);
}

/** Items of a village that participate in remaining-cost totals. */
export function trackableItems(ds: Dataset, village: VillageType): DatasetItem[] {
  return Object.values(ds.items).filter((i) => i.village === village && !i.excludeFromTotals);
}

export function isCountedCategory(item: DatasetItem): boolean {
  return item.category === 'building' || item.category === 'wall' || item.category === 'trap';
}
