import { describe, expect, it } from 'vitest';
import datasetJson from '@eiclashtracker/data/upgrades.json';
import discountsJson from '@eiclashtracker/data/discounts.json';
import type { Dataset, DiscountConfig, Village } from '../src/types';
import {
  buildCustomPlanPreset,
  calculateCustomPlan,
  getItemPlanBaseline,
  type CustomPlanEntry,
} from '../src/custom-planner';

const dataset = datasetJson as unknown as Dataset;
const discounts = discountsJson as unknown as DiscountConfig;

const NOW = 1_700_000_000_000;

function findItemByName(name: string, village: 'home' | 'builderBase' = 'home') {
  const item = Object.values(dataset.items).find(
    (i) => i.village === village && i.name.toLowerCase() === name.toLowerCase(),
  );
  if (!item) throw new Error(`Missing dataset item: ${name}`);
  return item;
}

function makeSampleVillage(): Village {
  const queen = findItemByName('Archer Queen');
  const airDef = findItemByName('Air Defense');
  const fireball = findItemByName('Fireball');
  const spiritFox = findItemByName('Spirit Fox');
  const dragon = findItemByName('Dragon');

  return {
    id: '#TESTPLAN',
    tag: '#TESTPLAN',
    name: 'PlannerTest',
    importedAt: NOW,
    timerBase: NOW,
    datasetVersion: dataset.datasetVersion,
    townHall: { value: 16, source: 'export', at: NOW },
    builderHall: { value: 10, source: 'export', at: NOW },
    groups: [
      { uid: 'g-th', itemId: 1000001, village: 'home', level: { value: 16, source: 'export', at: NOW }, count: 1 },
      { uid: 'g-hut', itemId: 1000015, village: 'home', level: { value: 6, source: 'export', at: NOW }, count: 5 },
      { uid: 'g-aq', itemId: queen.id, village: 'home', level: { value: 90, source: 'api', at: NOW }, count: 1 },
      { uid: 'g-ad', itemId: airDef.id, village: 'home', level: { value: 12, source: 'export', at: NOW }, count: 4 },
      { uid: 'g-fb', itemId: fireball.id, village: 'home', level: { value: 18, source: 'api', at: NOW }, count: 1 },
      { uid: 'g-fox', itemId: spiritFox.id, village: 'home', level: { value: 6, source: 'api', at: NOW }, count: 1 },
      { uid: 'g-drg', itemId: dragon.id, village: 'home', level: { value: 10, source: 'api', at: NOW }, count: 1 },
    ],
    upgrades: [],
    unknownIds: [],
    warnings: [],
    history: [],
  };
}

describe('Custom Upgrade Planner engine', () => {
  it('computes exact multi-category resource totals (Gold, Elixir, Dark Elixir, Ores) & queue times with Gold Pass discounts', () => {
    const village = makeSampleVillage();
    const queen = findItemByName('Archer Queen');
    const airDef = findItemByName('Air Defense');
    const fireball = findItemByName('Fireball');
    const spiritFox = findItemByName('Spirit Fox');
    const dragon = findItemByName('Dragon');

    const entries: CustomPlanEntry[] = [
      { id: '1', itemId: queen.id, village: 'home', kind: 'level', fromLevel: 90, toLevel: 92, quantity: 1 },
      { id: '2', itemId: airDef.id, village: 'home', kind: 'level', fromLevel: 12, toLevel: 13, quantity: 4 },
      { id: '3', itemId: fireball.id, village: 'home', kind: 'level', fromLevel: 18, toLevel: 21, quantity: 1 },
      { id: '4', itemId: spiritFox.id, village: 'home', kind: 'level', fromLevel: 6, toLevel: 8, quantity: 1 },
      { id: '5', itemId: dragon.id, village: 'home', kind: 'level', fromLevel: 10, toLevel: 11, quantity: 1 },
    ];

    const noDiscount = calculateCustomPlan(entries, village, {
      dataset,
      discounts,
      discountSelection: {},
      villageType: 'home',
      useHelperSpeedup: false,
    });

    expect(noDiscount.items).toHaveLength(5);
    expect(noDiscount.totalSteps).toBe(2 + 4 + 3 + 2 + 1);
    expect(noDiscount.totalCost['Gold'] ?? 0).toBeGreaterThan(0);
    expect(noDiscount.totalCost['Elixir'] ?? 0).toBeGreaterThan(0);
    expect(noDiscount.totalCost['Dark Elixir'] ?? 0).toBeGreaterThan(0);
    expect(noDiscount.totalCost['Shiny Ore'] ?? 0).toBeGreaterThan(0);
    expect(noDiscount.totalCost['Glowy Ore'] ?? 0).toBeGreaterThan(0);
    expect(noDiscount.totalCost['Starry Ore'] ?? 0).toBeGreaterThan(0);
    expect(noDiscount.builderSec).toBeGreaterThan(0);
    expect(noDiscount.labSec).toBeGreaterThan(0);
    expect(noDiscount.petSec).toBeGreaterThan(0);
    expect(noDiscount.builderCount).toBe(5);
    expect(noDiscount.estimatedBuilderWallSec).toBe(Math.round(noDiscount.builderSec / 5));

    const goldPass20 = calculateCustomPlan(entries, village, {
      dataset,
      discounts,
      discountSelection: { goldPass: '20' },
      villageType: 'home',
      useHelperSpeedup: false,
    });

    expect(goldPass20.totalTimeSec).toBeLessThan(noDiscount.totalTimeSec);
    expect(goldPass20.savedTimeSec).toBeGreaterThan(0);
    expect(goldPass20.totalCost['Gold'] ?? 0).toBeLessThan(noDiscount.totalCost['Gold'] ?? 0);
  });

  it('resolves item baselines and builds helpful quick presets from the player village', () => {
    const village = makeSampleVillage();
    const queen = findItemByName('Archer Queen');
    const base = getItemPlanBaseline(village, dataset, queen.id, 'home');
    expect(base).not.toBeNull();
    expect(base!.minLevel).toBe(90);
    expect(base!.maxLevelAtHall).toBeGreaterThanOrEqual(95);

    const heroesPreset = buildCustomPlanPreset(village, dataset, 'home', 'heroes_plus_1');
    expect(heroesPreset.some((e) => e.itemId === queen.id && e.fromLevel === 90 && e.toLevel === 91)).toBe(true);

    const eqPreset = buildCustomPlanPreset(village, dataset, 'home', 'equipment_breakpoints');
    const fireball = findItemByName('Fireball');
    expect(eqPreset.some((e) => e.itemId === fireball.id && e.fromLevel === 18 && e.toLevel === 21)).toBe(true);

    const petsPreset = buildCustomPlanPreset(village, dataset, 'home', 'pets_plus_1');
    const fox = findItemByName('Spirit Fox');
    expect(petsPreset.some((e) => e.itemId === fox.id && e.fromLevel === 6 && e.toLevel === 7)).toBe(true);
  });
});
