import type { BaseLayoutData, CombatDataset, PlacedBuilding } from './types';
import { getCombatProfile, getCombatStats } from './grid';

export type DpsHeatmapMode = 'combined' | 'ground' | 'air';

export interface DpsHeatmapResult {
  gridSize: number;
  mode: DpsHeatmapMode;
  /** Flat row-major array of length gridSize * gridSize containing DPS at each tile center. */
  cells: number[];
  maxDps: number;
}

export interface ZapCluster {
  centerX: number;
  centerY: number;
  radius: number;
  buildingUids: string[];
  buildingNames: string[];
  combinedDps: number;
}

export interface ChainLink {
  fromUid: string;
  toUid: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  tileGap: number;
}

export interface FireballHotspot {
  targetUid: string;
  targetName: string;
  centerX: number;
  centerY: number;
  radius: number;
  affectedUids: string[];
  affectedCount: number;
  totalDps: number;
  totalHp: number;
}

export interface BaseAnalysisReport {
  totalBuildings: number;
  defenseCount: number;
  wallCount: number;
  trapCount: number;
  totalGroundDps: number;
  totalAirDps: number;
  zapClusters: ZapCluster[];
  chainLinks: ChainLink[];
  fireballHotspots: FireballHotspot[];
}

function buildingCenter(b: PlacedBuilding): { cx: number; cy: number } {
  return { cx: b.x + b.width / 2, cy: b.y + b.width / 2 };
}

/** Shortest Chebyshev tile gap between two square footprints (0 = touching, 1 = 1-tile E-Drag chainable gap). */
export function edgeTileGap(a: PlacedBuilding, b: PlacedBuilding): number {
  const dx = Math.max(0, b.x - (a.x + a.width), a.x - (b.x + b.width));
  const dy = Math.max(0, b.y - (a.y + a.width), a.y - (b.y + b.width));
  return Math.max(dx, dy);
}

/**
 * Compute per-tile Ground, Air, or Combined defensive DPS coverage across the 44×44 map.
 */
export function computeDpsHeatmap(
  layout: BaseLayoutData,
  combat: CombatDataset,
  mode: DpsHeatmapMode = 'combined',
): DpsHeatmapResult {
  const n = layout.gridSize;
  const cells = new Array<number>(n * n).fill(0);
  let maxDps = 0;

  for (const b of layout.buildings) {
    const profile = getCombatProfile(combat, b.itemId);
    if (!profile || profile.category === 'wall' || profile.category === 'trap') continue;
    const stats = getCombatStats(combat, b.itemId, b.level);
    if (!stats || stats.dps <= 0 || stats.range <= 0) continue;

    const hitsAir = b.mode === 'air_ground' ? true : b.mode === 'ground' ? false : profile.airTargeting;
    const hitsGround = profile.groundTargeting || b.mode === 'ground' || b.mode === 'air_ground';
    if (mode === 'air' && !hitsAir) continue;
    if (mode === 'ground' && !hitsGround) continue;

    const { cx, cy } = buildingCenter(b);
    const rangeSq = stats.range * stats.range;
    const minRangeSq = (stats.minRange ?? 0) * (stats.minRange ?? 0);

    const minX = Math.max(0, Math.floor(cx - stats.range));
    const maxX = Math.min(n - 1, Math.ceil(cx + stats.range));
    const minY = Math.max(0, Math.floor(cy - stats.range));
    const maxY = Math.min(n - 1, Math.ceil(cy + stats.range));

    for (let y = minY; y <= maxY; y++) {
      const ty = y + 0.5;
      const dy = ty - cy;
      for (let x = minX; x <= maxX; x++) {
        const tx = x + 0.5;
        const dx = tx - cx;
        const distSq = dx * dx + dy * dy;
        if (distSq <= rangeSq && distSq >= minRangeSq) {
          const idx = y * n + x;
          const nextVal = cells[idx]! + stats.dps;
          cells[idx] = nextVal;
          if (nextVal > maxDps) maxDps = nextVal;
        }
      }
    }
  }

  return { gridSize: n, mode, cells, maxDps };
}

/**
 * Identify pairs/clusters of defenses within Lightning Spell splash diameter (<= 4.2 tiles center distance).
 */
export function findZapQuakeClusters(layout: BaseLayoutData, combat: CombatDataset): ZapCluster[] {
  const defenses = layout.buildings.filter((b) => {
    const p = getCombatProfile(combat, b.itemId);
    const s = getCombatStats(combat, b.itemId, b.level);
    return p && (p.type === 'Defense' || p.category === 'townhall') && (s?.dps ?? 0) > 0;
  });

  const clusters: ZapCluster[] = [];
  const seenKey = new Set<string>();

  for (let i = 0; i < defenses.length; i++) {
    const a = defenses[i]!;
    const ac = buildingCenter(a);
    for (let j = i + 1; j < defenses.length; j++) {
      const b = defenses[j]!;
      const bc = buildingCenter(b);
      const dist = Math.hypot(ac.cx - bc.cx, ac.cy - bc.cy);
      if (dist > 4.2) continue;

      const midX = (ac.cx + bc.cx) / 2;
      const midY = (ac.cy + bc.cy) / 2;
      // Collect all defenses touched by a 2.4-tile radius Lightning drop at midpoint
      const group = defenses.filter((d) => {
        const dc = buildingCenter(d);
        return Math.hypot(dc.cx - midX, dc.cy - midY) <= 2.4 + d.width * 0.35;
      });
      if (group.length < 2) continue;

      const key = group
        .map((g) => g.uid)
        .sort()
        .join('|');
      if (seenKey.has(key)) continue;
      seenKey.add(key);

      let combinedDps = 0;
      const names: string[] = [];
      for (const g of group) {
        combinedDps += getCombatStats(combat, g.itemId, g.level)?.dps ?? 0;
        names.push(getCombatProfile(combat, g.itemId)?.name ?? `Item ${g.itemId}`);
      }

      clusters.push({
        centerX: Number(midX.toFixed(2)),
        centerY: Number(midY.toFixed(2)),
        radius: 2.0,
        buildingUids: group.map((g) => g.uid),
        buildingNames: names,
        combinedDps,
      });
    }
  }

  return clusters.sort((a, b) => b.combinedDps - a.combinedDps).slice(0, 8);
}

/**
 * Detect non-wall, non-trap buildings separated by <= 1 tile (Electro Dragon / Super Wizard chainable).
 */
export function findChainGaps(layout: BaseLayoutData, combat: CombatDataset): ChainLink[] {
  const structures = layout.buildings.filter((b) => {
    const p = getCombatProfile(combat, b.itemId);
    return p && p.category !== 'wall' && p.category !== 'trap';
  });

  const links: ChainLink[] = [];
  for (let i = 0; i < structures.length; i++) {
    const a = structures[i]!;
    const ac = buildingCenter(a);
    for (let j = i + 1; j < structures.length; j++) {
      const b = structures[j]!;
      const gap = edgeTileGap(a, b);
      if (gap <= 1) {
        const bc = buildingCenter(b);
        links.push({
          fromUid: a.uid,
          toUid: b.uid,
          fromX: ac.cx,
          fromY: ac.cy,
          toX: bc.cx,
          toY: bc.cy,
          tileGap: gap,
        });
      }
    }
  }
  return links;
}

/**
 * Evaluate Grand Warden Fireball (5.5-tile splash radius) value centered on each defensive building.
 */
export function findFireballTargets(
  layout: BaseLayoutData,
  combat: CombatDataset,
  radius = 5.5,
): FireballHotspot[] {
  const structures = layout.buildings.filter((b) => {
    const p = getCombatProfile(combat, b.itemId);
    return p && p.category !== 'wall' && p.category !== 'trap';
  });

  const defenses = structures.filter((b) => {
    const p = getCombatProfile(combat, b.itemId);
    return p && (p.type === 'Defense' || p.category === 'townhall');
  });

  const spots: FireballHotspot[] = [];
  for (const def of defenses) {
    const { cx, cy } = buildingCenter(def);
    const affected: PlacedBuilding[] = [];
    let totalDps = 0;
    let totalHp = 0;
    for (const s of structures) {
      const sc = buildingCenter(s);
      if (Math.hypot(sc.cx - cx, sc.cy - cy) <= radius) {
        affected.push(s);
        const st = getCombatStats(combat, s.itemId, s.level);
        totalDps += st?.dps ?? 0;
        totalHp += st?.hp ?? 0;
      }
    }
    if (affected.length >= 2) {
      spots.push({
        targetUid: def.uid,
        targetName: getCombatProfile(combat, def.itemId)?.name ?? `Building ${def.itemId}`,
        centerX: cx,
        centerY: cy,
        radius,
        affectedUids: affected.map((a) => a.uid),
        affectedCount: affected.length,
        totalDps,
        totalHp,
      });
    }
  }

  return spots.sort((a, b) => b.totalDps - a.totalDps || b.affectedCount - a.affectedCount).slice(0, 5);
}

export function analyzeBaseLayout(
  layout: BaseLayoutData,
  combat: CombatDataset,
): BaseAnalysisReport {
  let defenseCount = 0;
  let wallCount = 0;
  let trapCount = 0;
  let totalGroundDps = 0;
  let totalAirDps = 0;

  for (const b of layout.buildings) {
    const p = getCombatProfile(combat, b.itemId);
    if (!p) continue;
    if (p.category === 'wall') {
      wallCount += 1;
      continue;
    }
    if (p.category === 'trap') {
      trapCount += 1;
      continue;
    }
    const stats = getCombatStats(combat, b.itemId, b.level);
    if (p.type === 'Defense' || (p.category === 'townhall' && (stats?.dps ?? 0) > 0)) {
      defenseCount += 1;
    }
    if (stats && stats.dps > 0) {
      if (p.groundTargeting || b.mode === 'ground' || b.mode === 'air_ground') totalGroundDps += stats.dps;
      if (p.airTargeting || b.mode === 'air_ground') totalAirDps += stats.dps;
    }
  }

  return {
    totalBuildings: layout.buildings.length,
    defenseCount,
    wallCount,
    trapCount,
    totalGroundDps,
    totalAirDps,
    zapClusters: findZapQuakeClusters(layout, combat),
    chainLinks: findChainGaps(layout, combat),
    fireballHotspots: findFireballTargets(layout, combat),
  };
}
