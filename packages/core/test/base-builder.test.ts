import { describe, expect, it } from 'vitest';
import upgradesData from '@eiclashtracker/data/upgrades.json';
import idMapData from '@eiclashtracker/data/id-map.json';
import combatData from '@eiclashtracker/data/combat.json';
import type { Dataset, IdMap } from '../src/types';
import type { CombatDataset } from '../src/base-builder/types';
import { parseExport } from '../src/export/parse';
import {
  analyzeBaseLayout,
  autoPopulateForHall,
  autoPopulateLayout,
  buildingFootprintCorners,
  computeDpsHeatmap,
  computeHallInventory,
  computeLayoutInventory,
  createEmptyLayout,
  findChainGaps,
  findFireballTargets,
  findZapQuakeClusters,
  isoToTile,
  mirrorLayout,
  moveBuilding,
  placeBuilding,
  placeWallLine,
  rotateLayout90,
  shiftLayout,
  sortBuildingsByDepth,
  tileToIso,
  validateCocLayoutUrl,
} from '../src/base-builder';

const dataset = upgradesData as unknown as Dataset;
const idMap = idMapData as unknown as IdMap;
const combat = combatData as unknown as CombatDataset;
const NOW = Date.UTC(2026, 11, 16, 12, 0, 0);

describe('Base Builder grid, transforms, analysis & CoC OpenLayout link validator', () => {
  it('enforces bounds, collisions, moves, wall lines, mirror, rotate, and shift', () => {
    let layout = createEmptyLayout('home', 16);

    const th = placeBuilding(layout, combat, { itemId: 1000001, level: 16, x: 20, y: 20 });
    expect(th.ok).toBe(true);
    if (!th.ok || !th.placed) return;
    layout = th.layout;
    expect(th.placed.width).toBe(4);

    // Overlapping placement rejected
    const overlap = placeBuilding(layout, combat, { itemId: 1000008, level: 20, x: 22, y: 22 });
    expect(overlap.ok).toBe(false);

    // Out of bounds rejected
    const oob = placeBuilding(layout, combat, { itemId: 1000008, level: 20, x: 43, y: 20 });
    expect(oob.ok).toBe(false);

    // Valid adjacent Inferno Tower (width 2)
    const inf = placeBuilding(layout, combat, { itemId: 1000027, level: 10, x: 25, y: 20 });
    expect(inf.ok).toBe(true);
    if (!inf.ok || !inf.placed) return;
    layout = inf.layout;

    // Move Inferno Tower cleanly
    const moved = moveBuilding(layout, inf.placed.uid, 26, 20);
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    layout = moved.layout;

    // Draw wall line across 6 tiles
    const walls = placeWallLine(layout, combat, {
      fromX: 18,
      fromY: 18,
      toX: 23,
      toY: 18,
      level: 16,
      maxWalls: 10,
    });
    expect(walls.placedCount).toBe(6);
    layout = walls.layout;

    // Mirror & rotate preserve building count and remain in bounds
    const mirrored = mirrorLayout(layout, 'horizontal');
    expect(mirrored.buildings.length).toBe(layout.buildings.length);
    const rotated = rotateLayout90(mirrored);
    expect(rotated.buildings.length).toBe(layout.buildings.length);

    // Shift by (+1, +1) succeeds, shifting by (+40, 0) fails bounds check
    expect(shiftLayout(layout, 1, 1).ok).toBe(true);
    expect(shiftLayout(layout, 40, 0).ok).toBe(false);
  });

  it('auto-populates from real imported village inventory with zero collisions', () => {
    const raw = JSON.stringify({
      tag: '#2PP',
      buildings: [
        { data: 1000001, lvl: 14 },
        { data: 1000027, lvl: 8, cnt: 3 }, // Inferno Towers
        { data: 1000021, lvl: 9, cnt: 4 }, // X-Bows
        { data: 1000012, lvl: 12, cnt: 4 }, // Air Defenses
        { data: 1000008, lvl: 19, cnt: 5 }, // Cannons
        { data: 1000005, lvl: 15, cnt: 4 }, // Gold Storages
        { data: 1000010, lvl: 14, cnt: 60 }, // Walls
      ],
      traps: [{ data: 12000005, lvl: 7, cnt: 4 }], // Giant Bombs
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const layout = autoPopulateLayout(parsed.village, dataset, combat, 'home');
    expect(layout.buildings.length).toBeGreaterThan(20);

    const inv = computeLayoutInventory(parsed.village, dataset, combat, layout);
    const thInv = inv.find((e) => e.itemId === 1000001)!;
    expect(thInv.placedCount).toBe(1);
    expect(thInv.remainingCount).toBe(0);

    // Every pair of placed buildings must be non-overlapping
    for (let i = 0; i < layout.buildings.length; i++) {
      const a = layout.buildings[i]!;
      for (let j = i + 1; j < layout.buildings.length; j++) {
        const b = layout.buildings[j]!;
        const overlaps =
          a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.width && a.y + a.width > b.y;
        expect(overlaps).toBe(false);
      }
    }
  });

  it('computes DPS heatmaps, Zap/EQ clusters, 1-tile E-Drag chain gaps, and Fireball hotspots', () => {
    let layout = createEmptyLayout('home', 16);
    // Place Air Defense + Inferno Tower right next to each other (1-tile gap)
    const ad = placeBuilding(layout, combat, { itemId: 1000012, level: 13, x: 20, y: 20 });
    expect(ad.ok).toBe(true);
    if (!ad.ok) return;
    layout = ad.layout;

    const inf = placeBuilding(layout, combat, { itemId: 1000027, level: 10, x: 24, y: 20 });
    expect(inf.ok).toBe(true);
    if (!inf.ok) return;
    layout = inf.layout;

    const cannon = placeBuilding(layout, combat, { itemId: 1000008, level: 21, x: 20, y: 24 });
    expect(cannon.ok).toBe(true);
    if (!cannon.ok) return;
    layout = cannon.layout;

    const combined = computeDpsHeatmap(layout, combat, 'combined');
    const air = computeDpsHeatmap(layout, combat, 'air');
    const ground = computeDpsHeatmap(layout, combat, 'ground');
    expect(combined.maxDps).toBeGreaterThan(0);
    expect(air.maxDps).toBeGreaterThan(0);
    expect(ground.maxDps).toBeGreaterThan(0);
    // Cannon doesn't target air, Air Defense doesn't target ground
    expect(combined.maxDps).toBeGreaterThanOrEqual(air.maxDps);

    const zaps = findZapQuakeClusters(layout, combat);
    expect(zaps.length).toBeGreaterThan(0);

    const chains = findChainGaps(layout, combat);
    expect(chains.length).toBeGreaterThanOrEqual(2);
    expect(chains.every((c) => c.tileGap <= 1)).toBe(true);

    const fireballs = findFireballTargets(layout, combat);
    expect(fireballs.length).toBeGreaterThan(0);
    expect(fireballs[0]!.affectedCount).toBe(3);

    const report = analyzeBaseLayout(layout, combat);
    expect(report.defenseCount).toBe(3);
    expect(report.totalAirDps).toBeGreaterThan(0);
    expect(report.totalGroundDps).toBeGreaterThan(0);
  });

  it('validates official Clash of Clans OpenLayout URLs and rejects unsafe or non-Supercell links', () => {
    const valid = validateCocLayoutUrl(
      'https://link.clashofclans.com/en?action=OpenLayout&id=TH16%3AHV%3AAAAAGAAAAAJxSampleToken',
    );
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.parsed.hallLevel).toBe(16);
      expect(valid.parsed.villageKind).toBe('HV');
    }

    expect(validateCocLayoutUrl('https://evil.example.com/en?action=OpenLayout&id=TH16:HV:123').ok).toBe(false);
    expect(validateCocLayoutUrl('javascript:alert(1)').ok).toBe(false);
    expect(validateCocLayoutUrl('https://link.clashofclans.com/en?action=OpenPlayerProfile&tag=2PP').ok).toBe(false);
  });

  it('projects and inverts 2:1 isometric coordinates accurately, depth-sorts buildings, and computes standalone Hall inventory', () => {
    const pt = tileToIso(12.5, 7.5);
    const inv = isoToTile(pt.sx, pt.sy);
    expect(inv).toEqual({ x: 12, y: 7 });

    const corners = buildingFootprintCorners(20, 20, 4);
    expect(corners).toHaveLength(4);
    expect(corners[2]!.sy).toBeGreaterThan(corners[0]!.sy); // south vertex lower than north vertex

    const sorted = sortBuildingsByDepth([
      { uid: 'front', itemId: 1000008, level: 20, x: 30, y: 30, width: 3 },
      { uid: 'back', itemId: 1000001, level: 18, x: 10, y: 10, width: 4 },
    ]);
    expect(sorted[0]!.uid).toBe('back');
    expect(sorted[1]!.uid).toBe('front');

    const emptyTh18 = createEmptyLayout('home', 18);
    const invTh18 = computeHallInventory(dataset, combat, 'home', 18, emptyTh18);
    expect(invTh18.find((e) => e.itemId === 1000001)?.ownedCount).toBe(1);
    expect(invTh18.find((e) => e.category === 'wall')?.ownedCount).toBeGreaterThanOrEqual(300);

    const autoTh16 = autoPopulateForHall(dataset, combat, 'home', 16);
    expect(autoTh16.buildings.length).toBeGreaterThan(50);
  });
});
