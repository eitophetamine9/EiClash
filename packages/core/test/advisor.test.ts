import { describe, expect, it } from 'vitest';
import upgradesData from '@eiclashtracker/data/upgrades.json';
import idMapData from '@eiclashtracker/data/id-map.json';
import discountsData from '@eiclashtracker/data/discounts.json';
import type { Dataset, DiscountConfig, IdMap } from '../src/types';
import { parseExport } from '../src/export/parse';
import { recommendUpgrades } from '../src/advisor';

const dataset = upgradesData as unknown as Dataset;
const idMap = idMapData as unknown as IdMap;
const discounts = discountsData as unknown as DiscountConfig;
const NOW = Date.UTC(2026, 11, 16, 12, 0, 0);

describe('recommendUpgrades (Playstyle Upgrade Advisor)', () => {
  it('ranks Core Offense & Heroes ahead of point defenses in Strategic Rush mode', () => {
    const raw = JSON.stringify({
      tag: '#2PP',
      buildings: [
        { data: 1000001, lvl: 12 }, // TH12
        { data: 1000015, lvl: 1, cnt: 5 },
        { data: 1000000, lvl: 9, cnt: 4 }, // Army Camp (below TH12 max 10)
        { data: 1000007, lvl: 9 }, // Laboratory (below TH12 max 10)
        { data: 1000008, lvl: 12, cnt: 7 }, // Cannons (point defense)
        { data: 1000004, lvl: 10, cnt: 7 }, // Gold Mines (collectors)
      ],
      heroes: [
        { data: 28000000, lvl: 45 }, // Barbarian King
        { data: 28000001, lvl: 50 }, // Archer Queen
      ],
      units: [{ data: 4000000, lvl: 7 }],
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const rush = recommendUpgrades(parsed.village, {
      dataset,
      discounts,
      discountSelection: {},
      now: NOW,
      playstyle: 'rush',
    });

    expect(rush.playstyle).toBe('rush');
    expect(rush.queues.builder.length).toBeGreaterThan(0);
    // Top builder picks in Strategic Rush must be Core Offense (never Gold Mines or Cannons)
    expect(rush.queues.builder.slice(0, 3).every((r) => r.tag === 'Core Offense')).toBe(true);
    expect(rush.queues.builder.slice(0, 3).every((r) => r.itemId !== 1000004 && r.itemId !== 1000008)).toBe(true);
    expect(rush.queues.hero.length).toBeGreaterThan(0);
    expect(rush.queues.hero[0]!.tag).toBe('Hero Priority');
  });

  it('penalizes Town Hall until all non-wall upgrades are complete in Full Max mode', () => {
    const raw = JSON.stringify({
      tag: '#2PP',
      buildings: [
        { data: 1000001, lvl: 5 }, // TH5
        { data: 1000015, lvl: 1, cnt: 3 },
        { data: 1000008, lvl: 4, cnt: 3 }, // Cannons unmaxed
      ],
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const fullMax = recommendUpgrades(parsed.village, {
      dataset,
      discounts,
      discountSelection: {},
      now: NOW,
      playstyle: 'max',
      limitPerQueue: 10,
    });

    const thRec = fullMax.queues.builder.find((r) => r.itemId === 1000001);
    // TH should either not make top 10 or have a very low score compared to defenses
    if (thRec) {
      expect(thRec.score).toBeLessThan(fullMax.queues.builder[0]!.score);
    }
  });

  it('supports Builder Base recommendations including B.O.B rush priorities', () => {
    const raw = JSON.stringify({
      tag: '#2PP',
      buildings: [{ data: 1000001, lvl: 11 }],
      buildings2: [
        { data: 1000034, lvl: 9 },
        { data: 1000039, lvl: 5 }, // Clock Tower
        { data: 1000045, lvl: 7 }, // Multi Mortar
        { data: 1000046, lvl: 8 }, // Star Lab
        { data: 1000047, lvl: 1 },
      ],
      heroes2: [{ data: 28000003, lvl: 20 }],
      units2: [{ data: 4000031, lvl: 15 }],
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const bbRush = recommendUpgrades(parsed.village, {
      dataset,
      discounts,
      discountSelection: {},
      now: NOW,
      playstyle: 'rush',
      villageType: 'builderBase',
    });

    expect(bbRush.villageType).toBe('builderBase');
    expect(bbRush.queues.builder.length).toBeGreaterThan(0);
    // Unbuilt Battle Copter (28000005) or Battle Machine (28000003) should be top Hero Priority
    expect([28000003, 28000005]).toContain(bbRush.queues.hero[0]?.itemId);
    expect(bbRush.queues.hero[0]?.tag).toBe('Hero Priority');
    expect(bbRush.queues.lab[0]?.tag).toBe('B.O.B Troop Rush');
  });
});
