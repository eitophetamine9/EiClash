import type { Dataset, Village, VillageType } from '../types';
import {
  BUILDER_HALL_ID,
  BUILDER_HUT_ID,
  TOWN_HALL_ID,
  WALL_ID,
  expectedCount,
  getItem,
  maxLevelAt,
} from '../dataset';
import { makeId } from '../util';
import type {
  BaseLayoutData,
  CombatDataset,
  CombatItemProfile,
  CombatLevelStats,
  LayoutInventoryEntry,
  PlacedBuilding,
} from './types';

export const HOME_GRID_SIZE = 44;
export const BUILDER_GRID_SIZE = 44;

export function getCombatProfile(combat: CombatDataset, itemId: number): CombatItemProfile | undefined {
  return combat.items[String(itemId)];
}

export function getCombatStats(
  combat: CombatDataset,
  itemId: number,
  level: number,
): CombatLevelStats | undefined {
  const profile = getCombatProfile(combat, itemId);
  if (!profile) return undefined;
  const direct = profile.levels[String(level)];
  if (direct) return direct;
  const keys = Object.keys(profile.levels)
    .map(Number)
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
  if (keys.length === 0) return undefined;
  const clamped = Math.max(keys[0]!, Math.min(keys[keys.length - 1]!, Math.round(level)));
  return profile.levels[String(clamped)] ?? profile.levels[String(keys[keys.length - 1]!)];
}

export function createEmptyLayout(villageType: VillageType, townHallLevel: number): BaseLayoutData {
  return {
    gridSize: villageType === 'builderBase' ? BUILDER_GRID_SIZE : HOME_GRID_SIZE,
    villageType,
    townHallLevel,
    buildings: [],
  };
}

export function isWithinBounds(x: number, y: number, width: number, gridSize: number): boolean {
  return (
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    width >= 1 &&
    x >= 0 &&
    y >= 0 &&
    x + width <= gridSize &&
    y + width <= gridSize
  );
}

export function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  bx: number,
  by: number,
  bw: number,
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bw && ay + aw > by;
}

export function hasCollision(
  buildings: PlacedBuilding[],
  x: number,
  y: number,
  width: number,
  ignoreUid?: string,
): boolean {
  for (const b of buildings) {
    if (ignoreUid && b.uid === ignoreUid) continue;
    if (rectsOverlap(x, y, width, b.x, b.y, b.width)) return true;
  }
  return false;
}

export type GridOpResult =
  | { ok: true; layout: BaseLayoutData; placed?: PlacedBuilding }
  | { ok: false; error: string };

export function placeBuilding(
  layout: BaseLayoutData,
  combat: CombatDataset,
  input: { itemId: number; level: number; x: number; y: number; uid?: string; mode?: PlacedBuilding['mode'] },
): GridOpResult {
  const profile = getCombatProfile(combat, input.itemId);
  const width = profile?.width ?? 3;
  if (!isWithinBounds(input.x, input.y, width, layout.gridSize)) {
    return { ok: false, error: 'Placement is outside the grid bounds.' };
  }
  if (hasCollision(layout.buildings, input.x, input.y, width)) {
    return { ok: false, error: 'Tile space is already occupied by another building.' };
  }
  const placed: PlacedBuilding = {
    uid: input.uid ?? makeId('b-'),
    itemId: input.itemId,
    level: Math.max(1, Math.floor(input.level)),
    x: input.x,
    y: input.y,
    width,
    ...(input.mode ? { mode: input.mode } : {}),
  };
  return {
    ok: true,
    placed,
    layout: {
      ...layout,
      buildings: [...layout.buildings, placed],
    },
  };
}

export function moveBuilding(
  layout: BaseLayoutData,
  uid: string,
  x: number,
  y: number,
): GridOpResult {
  const target = layout.buildings.find((b) => b.uid === uid);
  if (!target) return { ok: false, error: 'Building not found on grid.' };
  if (!isWithinBounds(x, y, target.width, layout.gridSize)) {
    return { ok: false, error: 'Target position is outside the grid bounds.' };
  }
  if (hasCollision(layout.buildings, x, y, target.width, uid)) {
    return { ok: false, error: 'Target tile space overlaps another building.' };
  }
  const updated: PlacedBuilding = { ...target, x, y };
  return {
    ok: true,
    placed: updated,
    layout: {
      ...layout,
      buildings: layout.buildings.map((b) => (b.uid === uid ? updated : b)),
    },
  };
}

export function removeBuilding(layout: BaseLayoutData, uid: string): BaseLayoutData {
  return {
    ...layout,
    buildings: layout.buildings.filter((b) => b.uid !== uid),
  };
}

/**
 * Draw an orthogonal/diagonal line of 1×1 walls between two tile points, skipping occupied tiles
 * and stopping once `maxWalls` has been reached.
 */
export function placeWallLine(
  layout: BaseLayoutData,
  combat: CombatDataset,
  input: {
    wallItemId?: number;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    level: number;
    maxWalls: number;
  },
): { layout: BaseLayoutData; placedCount: number } {
  const wallId = input.wallItemId ?? (layout.villageType === 'builderBase' ? 1000033 : WALL_ID);
  const dx = input.toX - input.fromX;
  const dy = input.toY - input.fromY;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  let cur = layout;
  let placedCount = 0;

  for (let i = 0; i <= steps && placedCount < input.maxWalls; i++) {
    const t = steps === 0 ? 0 : i / steps;
    const x = Math.round(input.fromX + dx * t);
    const y = Math.round(input.fromY + dy * t);
    const res = placeBuilding(cur, combat, { itemId: wallId, level: input.level, x, y });
    if (res.ok) {
      cur = res.layout;
      placedCount += 1;
    }
  }
  return { layout: cur, placedCount };
}

export function mirrorLayout(
  layout: BaseLayoutData,
  axis: 'horizontal' | 'vertical',
): BaseLayoutData {
  const n = layout.gridSize;
  return {
    ...layout,
    buildings: layout.buildings.map((b) =>
      axis === 'horizontal'
        ? { ...b, x: n - b.x - b.width }
        : { ...b, y: n - b.y - b.width },
    ),
  };
}

export function rotateLayout90(layout: BaseLayoutData): BaseLayoutData {
  const n = layout.gridSize;
  return {
    ...layout,
    buildings: layout.buildings.map((b) => ({
      ...b,
      x: n - b.y - b.width,
      y: b.x,
    })),
  };
}

export function shiftLayout(layout: BaseLayoutData, dx: number, dy: number): GridOpResult {
  const shifted: PlacedBuilding[] = [];
  for (const b of layout.buildings) {
    const nx = b.x + dx;
    const ny = b.y + dy;
    if (!isWithinBounds(nx, ny, b.width, layout.gridSize)) {
      return { ok: false, error: 'Cannot shift layout past the map edge.' };
    }
    shifted.push({ ...b, x: nx, y: ny });
  }
  return { ok: true, layout: { ...layout, buildings: shifted } };
}

/**
 * Compute real building/trap/wall inventory from the player's actual village export,
 * matched against currently placed buildings in the layout.
 */
export function computeLayoutInventory(
  village: Village,
  dataset: Dataset,
  combat: CombatDataset,
  layout: BaseLayoutData,
): LayoutInventoryEntry[] {
  const ownedMap = new Map<number, { count: number; maxLevel: number }>();
  for (const g of village.groups) {
    if (g.village !== layout.villageType) continue;
    const item = getItem(dataset, g.itemId);
    if (!item) continue;
    if (
      item.category !== 'townhall' &&
      item.category !== 'building' &&
      item.category !== 'wall' &&
      item.category !== 'trap'
    ) {
      continue;
    }
    if (!getCombatProfile(combat, g.itemId)) continue;
    const prev = ownedMap.get(g.itemId);
    if (prev) {
      prev.count += g.count;
      prev.maxLevel = Math.max(prev.maxLevel, g.level.value);
    } else {
      ownedMap.set(g.itemId, { count: g.count, maxLevel: Math.max(1, g.level.value) });
    }
  }

  const placedCounts = new Map<number, number>();
  for (const b of layout.buildings) {
    placedCounts.set(b.itemId, (placedCounts.get(b.itemId) ?? 0) + 1);
  }

  const entries: LayoutInventoryEntry[] = [];
  for (const [itemId, owned] of ownedMap.entries()) {
    const profile = getCombatProfile(combat, itemId);
    const item = getItem(dataset, itemId);
    if (!profile || !item) continue;
    const placedCount = placedCounts.get(itemId) ?? 0;
    entries.push({
      itemId,
      name: item.name,
      category: item.category,
      type: profile.type,
      width: profile.width,
      ownedCount: owned.count,
      placedCount,
      remainingCount: Math.max(0, owned.count - placedCount),
      defaultLevel: owned.maxLevel,
    });
  }

  const categoryOrder: Record<string, number> = {
    townhall: 0,
    building: 1,
    wall: 2,
    trap: 3,
  };

  return entries.sort((a, b) => {
    const ca = categoryOrder[a.category] ?? 9;
    const cb = categoryOrder[b.category] ?? 9;
    if (ca !== cb) return ca - cb;
    if (a.type === 'Defense' && b.type !== 'Defense') return -1;
    if (b.type === 'Defense' && a.type !== 'Defense') return 1;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Compute full building/trap/wall inventory for ANY Town Hall (1..19) or Builder Hall (1..10)
 * using official dataset unlock caps and max levels (enables on-the-go building without an export).
 */
export function computeHallInventory(
  dataset: Dataset,
  combat: CombatDataset,
  villageType: VillageType,
  hallLevel: number,
  layout: BaseLayoutData,
): LayoutInventoryEntry[] {
  const hall = Math.max(1, Math.min(dataset.maxHall[villageType], Math.floor(hallLevel)));
  const placedCounts = new Map<number, number>();
  for (const b of layout.buildings) {
    placedCounts.set(b.itemId, (placedCounts.get(b.itemId) ?? 0) + 1);
  }

  const entries: LayoutInventoryEntry[] = [];
  for (const item of Object.values(dataset.items)) {
    if (item.village !== villageType) continue;
    if (
      item.category !== 'townhall' &&
      item.category !== 'building' &&
      item.category !== 'wall' &&
      item.category !== 'trap'
    ) {
      continue;
    }
    const profile = getCombatProfile(combat, item.id);
    if (!profile) continue;

    let maxCount = 0;
    if (item.category === 'townhall') {
      maxCount = 1;
    } else if (item.id === BUILDER_HUT_ID) {
      maxCount = hall >= 10 ? 5 : hall >= 6 ? 4 : 3;
    } else {
      maxCount = expectedCount(dataset, villageType, item.id, hall, []);
    }
    if (maxCount <= 0) continue;

    const maxLvl = Math.max(1, maxLevelAt(dataset, item, hall));
    const placedCount = placedCounts.get(item.id) ?? 0;
    entries.push({
      itemId: item.id,
      name: item.name,
      category: item.category,
      type: profile.type,
      width: profile.width,
      ownedCount: maxCount,
      placedCount,
      remainingCount: Math.max(0, maxCount - placedCount),
      defaultLevel: maxLvl,
    });
  }

  const categoryOrder: Record<string, number> = {
    townhall: 0,
    building: 1,
    wall: 2,
    trap: 3,
  };

  return entries.sort((a, b) => {
    const ca = categoryOrder[a.category] ?? 9;
    const cb = categoryOrder[b.category] ?? 9;
    if (ca !== cb) return ca - cb;
    if (a.type === 'Defense' && b.type !== 'Defense') return -1;
    if (b.type === 'Defense' && a.type !== 'Defense') return 1;
    return a.name.localeCompare(b.name);
  });
}

function populateFromInventory(
  inventory: LayoutInventoryEntry[],
  combat: CombatDataset,
  villageType: VillageType,
  hallLevel: number,
): BaseLayoutData {
  let layout = createEmptyLayout(villageType, hallLevel);
  const center = Math.floor(layout.gridSize / 2);

  const findSpot = (
    width: number,
    minRadius: number,
    maxRadius: number,
    gap = 0,
  ): { x: number; y: number } | null => {
    for (let r = minRadius; r <= maxRadius; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = center + dx - Math.floor(width / 2);
          const y = center + dy - Math.floor(width / 2);
          if (!isWithinBounds(x, y, width, layout.gridSize)) continue;
          if (gap > 0) {
            if (hasCollision(layout.buildings, x - gap, y - gap, width + gap * 2)) continue;
          } else {
            if (hasCollision(layout.buildings, x, y, width)) continue;
          }
          return { x, y };
        }
      }
    }
    return null;
  };

  const hallId = villageType === 'builderBase' ? BUILDER_HALL_ID : TOWN_HALL_ID;
  const hallEntry = inventory.find((e) => e.itemId === hallId);
  if (hallEntry) {
    const startX = center - Math.floor(hallEntry.width / 2);
    const startY = center - Math.floor(hallEntry.width / 2);
    const res = placeBuilding(layout, combat, {
      itemId: hallEntry.itemId,
      level: hallEntry.defaultLevel,
      x: startX,
      y: startY,
    });
    if (res.ok) layout = res.layout;
  }

  const defenses = inventory.filter((e) => e.category === 'building' && e.type === 'Defense');
  const storagesAndCore = inventory.filter(
    (e) =>
      e.category === 'building' &&
      e.type !== 'Defense' &&
      (e.type === 'Resource' || e.itemId === 1000014),
  );
  const otherBuildings = inventory.filter(
    (e) =>
      e.category === 'building' &&
      e.type !== 'Defense' &&
      e.type !== 'Resource' &&
      e.itemId !== 1000014,
  );
  const traps = inventory.filter((e) => e.category === 'trap');
  const wallEntry = inventory.find((e) => e.category === 'wall');

  const placeList = (list: LayoutInventoryEntry[], minR: number, maxR: number, gap: number) => {
    for (const entry of list) {
      for (let i = 0; i < entry.ownedCount; i++) {
        const spot = findSpot(entry.width, minR, maxR, gap) ?? findSpot(entry.width, 0, 20, 0);
        if (!spot) break;
        const res = placeBuilding(layout, combat, {
          itemId: entry.itemId,
          level: entry.defaultLevel,
          x: spot.x,
          y: spot.y,
        });
        if (res.ok) layout = res.layout;
      }
    }
  };

  placeList(defenses, 3, 14, 1);
  placeList(traps, 3, 14, 0);
  placeList(storagesAndCore, 3, 16, 0);
  placeList(otherBuildings, 11, 20, 0);

  if (wallEntry && wallEntry.ownedCount > 0) {
    let remaining = wallEntry.ownedCount;
    for (const ring of [10, 15, 6]) {
      if (remaining <= 0) break;
      const min = Math.max(1, center - ring);
      const max = Math.min(layout.gridSize - 2, center + ring);
      const edges: [number, number, number, number][] = [
        [min, min, max, min],
        [max, min + 1, max, max],
        [max - 1, max, min, max],
        [min, max - 1, min, min + 1],
      ];
      for (const [fx, fy, tx, ty] of edges) {
        if (remaining <= 0) break;
        const drawn = placeWallLine(layout, combat, {
          wallItemId: wallEntry.itemId,
          fromX: fx,
          fromY: fy,
          toX: tx,
          toY: ty,
          level: wallEntry.defaultLevel,
          maxWalls: remaining,
        });
        layout = drawn.layout;
        remaining -= drawn.placedCount;
      }
    }
  }

  return layout;
}

/**
 * Auto-populate a valid starter layout for ANY Town Hall / Builder Hall without needing an imported village.
 */
export function autoPopulateForHall(
  dataset: Dataset,
  combat: CombatDataset,
  villageType: VillageType,
  hallLevel: number,
): BaseLayoutData {
  const empty = createEmptyLayout(villageType, hallLevel);
  const inv = computeHallInventory(dataset, combat, villageType, hallLevel, empty);
  return populateFromInventory(inv, combat, villageType, hallLevel);
}

/**
 * Auto-populate a valid, non-overlapping starter base layout using ONLY the player's
 * real buildings, traps, and walls.
 */
export function autoPopulateLayout(
  village: Village,
  dataset: Dataset,
  combat: CombatDataset,
  villageType: VillageType,
): BaseLayoutData {
  const hallLevel =
    villageType === 'builderBase' ? (village.builderHall?.value ?? 1) : village.townHall.value;
  const empty = createEmptyLayout(villageType, hallLevel);
  const inventory = computeLayoutInventory(village, dataset, combat, empty);
  return populateFromInventory(inventory, combat, villageType, hallLevel);
}
