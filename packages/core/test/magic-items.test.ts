import { describe, expect, it } from 'vitest';
import upgradesData from '@eiclashtracker/data/upgrades.json';
import idMapData from '@eiclashtracker/data/id-map.json';
import discountsData from '@eiclashtracker/data/discounts.json';
import type { Dataset, DiscountConfig, IdMap } from '../src/types';
import { parseExport } from '../src/export/parse';
import { evaluateMagicItems } from '../src/magic-items';

const dataset = upgradesData as unknown as Dataset;
const idMap = idMapData as unknown as IdMap;
const discounts = discountsData as unknown as DiscountConfig;
const NOW = Date.UTC(2026, 11, 16, 12, 0, 0);

describe('evaluateMagicItems (Magic Item Value Optimizer)', () => {
  it('ranks longest building for Book/Hammer of Building and flags idle/partial Builder Potion waste', () => {
    const raw = JSON.stringify({
      tag: '#2PP',
      buildings: [
        { data: 1000001, lvl: 14 },
        { data: 1000015, lvl: 1, cnt: 5 },
        { data: 1000008, lvl: 18, cnt: 4 }, // Cannon
        { data: 1000031, lvl: 4 }, // Eagle Artillery (long upgrade!)
        { data: 1000005, lvl: 13, cnt: 4 }, // Gold Storage not maxed -> triggers Rune warning
        { data: 1000010, lvl: 13, cnt: 50 }, // Walls
        { data: 1000012, lvl: 10, timer: 50_000 }, // 1 active builder timer (~13.8h)
      ],
      heroes: [{ data: 28000000, lvl: 70 }],
      units: [{ data: 4000000, lvl: 9 }],
      spells: [{ data: 26000000, lvl: 8 }],
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const recs = evaluateMagicItems(parsed.village, {
      dataset,
      discounts,
      discountSelection: {},
      now: NOW,
      villageType: 'home',
    });

    const bookBuilding = recs.find((r) => r.id === 'book_of_building')!;
    const hammerBuilding = recs.find((r) => r.id === 'hammer_of_building')!;
    const builderPotion = recs.find((r) => r.id === 'builder_potion')!;
    const goldRune = recs.find((r) => r.id === 'rune_of_gold')!;
    const wallRing = recs.find((r) => r.id === 'wall_ring')!;

    expect(bookBuilding.targets.length).toBeGreaterThan(0);
    expect(hammerBuilding.targets.length).toBeGreaterThan(0);
    expect(hammerBuilding.targets[0]!.cwlHoursPerMedal).toBeGreaterThan(0);
    // Running upgrade must not be recommended for Hammer
    expect(hammerBuilding.targets.every((t) => !t.isRunning)).toBe(true);

    // Only 1 of 5 builders is busy -> Builder Potion warning must trigger!
    expect(builderPotion.warning).toBeDefined();
    expect(builderPotion.headline).toContain('1/5 builders busy');

    // Storage not maxed -> Rune warning must trigger
    expect(goldRune.warning).toContain('not maxed');

    // Wall Ring computes ring count
    expect(wallRing.targets.length).toBeGreaterThan(0);
    expect(wallRing.targets[0]!.ringsNeeded).toBeGreaterThanOrEqual(1);
  });

  it('gives zero warning on Builder Potion when all builders are busy with 10h+ timers', () => {
    const raw = JSON.stringify({
      tag: '#2PP',
      buildings: [
        { data: 1000001, lvl: 12 },
        { data: 1000015, lvl: 1, cnt: 2 },
        { data: 1000008, lvl: 14, timer: 50_000 },
        { data: 1000009, lvl: 14, timer: 60_000 },
      ],
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const recs = evaluateMagicItems(parsed.village, {
      dataset,
      discounts,
      discountSelection: {},
      now: NOW,
      villageType: 'home',
    });
    const bp = recs.find((r) => r.id === 'builder_potion')!;
    expect(bp.warning).toBeUndefined();
    expect(bp.headline).toContain('18h');
  });
});
