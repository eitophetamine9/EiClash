import { describe, expect, it } from 'vitest';
import upgradesData from '@eiclashtracker/data/upgrades.json';
import idMapData from '@eiclashtracker/data/id-map.json';
import discountsData from '@eiclashtracker/data/discounts.json';
import type { Dataset, DiscountConfig, IdMap } from '../src/types';
import { parseExport } from '../src/export/parse';
import { calculateProgress, countBuilders } from '../src/progress';
import { expectedCount, getItem, getLevel, maxLevelAt } from '../src/dataset';

const dataset = upgradesData as unknown as Dataset;
const idMap = idMapData as unknown as IdMap;
const discounts = discountsData as unknown as DiscountConfig;
const NOW = Date.UTC(2026, 11, 14, 12, 0, 0);

describe('calculateProgress', () => {
  it('calculates remaining upgrades, costs by resource, and builder/lab times with and without discounts', () => {
    const raw = JSON.stringify({
      tag: '#2PP',
      buildings: [
        { data: 1000001, lvl: 3 },
        { data: 1000008, lvl: 2, cnt: 2 }, // Cannons (TH3 max is 4, expected 2)
        { data: 1000015, lvl: 1, cnt: 2 }, // 2 Builders
      ],
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const base = calculateProgress(parsed.village, {
      dataset,
      discounts,
      discountSelection: {},
      now: NOW,
    });
    const discounted = calculateProgress(parsed.village, {
      dataset,
      discounts,
      discountSelection: { goldPass: '20' },
      now: NOW,
    });

    expect(base.currentHall).toBe(3);
    expect(base.targetHall).toBe(3);
    expect(base.remainingUpgrades).toBeGreaterThan(0);
    expect(base.remainingCost.Gold).toBeGreaterThan(0);
    expect(base.remainingCost.Elixir).toBeGreaterThan(0);
    expect(base.times.builderCount).toBe(2);
    expect(base.times.builderEstimatedSec).toBe(Math.ceil(base.times.builderSec / 2));

    // Gold Pass 20% should reduce builder & lab time by ~20% (walls have 0 time, so builder time drops cleanly)
    expect(discounted.times.builderSec).toBeLessThan(base.times.builderSec);
    expect(discounted.times.builderSec / base.times.builderSec).toBeCloseTo(0.8, 2);
    expect(discounted.times.labSec / base.times.labSec).toBeCloseTo(0.8, 2);

    // Walls are excluded from discounts, so wall remaining cost must be identical
    expect(discounted.byCategory.wall.remainingCost.Gold).toBe(base.byCategory.wall.remainingCost.Gold);
  });

  it('treats an active upgrade as already paid and counts only its remaining timer (0s when probably finished)', () => {
    const cannon = getItem(dataset, 1000008)!;
    const lvl4 = getLevel(cannon, 4)!;
    const raw = JSON.stringify({
      buildings: [
        { data: 1000001, lvl: 3 },
        { data: 1000008, lvl: 3, cnt: 1 },
        { data: 1000008, lvl: 3, timer: 300 }, // upgrading 3 -> 4 with 300s left
        { data: 1000015, lvl: 1, cnt: 2 },
      ],
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const pNow = calculateProgress(parsed.village, { dataset, discounts, discountSelection: {}, now: NOW });
    const cannonProg = pNow.items.find((i) => i.item.id === 1000008)!;
    expect(cannonProg.inProgressCount).toBe(1);
    // Only the idle cannon needs to pay for level 4; the upgrading one already paid
    expect(cannonProg.remainingCost.Gold).toBe(lvl4.cost.Gold);
    // Remaining time = idle cannon full time + 300s for the upgrading cannon
    expect(cannonProg.remainingTimeSec).toBe(lvl4.time + 300);

    // Once timer passes (probably_finished), remaining time for that active step becomes 0
    const pLater = calculateProgress(parsed.village, { dataset, discounts, discountSelection: {}, now: NOW + 600_000 });
    const cannonLater = pLater.items.find((i) => i.item.id === 1000008)!;
    expect(cannonLater.remainingTimeSec).toBe(lvl4.time);
  });

  it('respects merged buildings in expectedCount (Multi-Archer Tower consumes Archer Towers, TH17 consumes Eagle Artillery)', () => {
    const th16ArchersBefore = expectedCount(dataset, 'home', 1000009, 16, []);
    const th16ArchersAfter = expectedCount(dataset, 'home', 1000009, 16, [
      { itemId: 1000084, count: 2, level: { value: 1, source: 'export', at: NOW } },
    ]);
    expect(th16ArchersAfter).toBe(th16ArchersBefore - 4);

    // Eagle Artillery merged into TH17
    expect(expectedCount(dataset, 'home', 1000031, 16, [])).toBe(1);
    expect(expectedCount(dataset, 'home', 1000031, 17, [])).toBe(0);
  });

  it('counts Builder Huts + B.O.B Hut for builderCount and guards 0-level buildings in maxLevelAt', () => {
    const raw = JSON.stringify({
      buildings: [
        { data: 1000001, lvl: 12 },
        { data: 1000015, lvl: 1, cnt: 5 },
        { data: 1000064, lvl: 1, cnt: 1 }, // B.O.B's Hut
      ],
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(countBuilders(parsed.village, 'home')).toBe(6);

    const bob = getItem(dataset, 1000064)!;
    expect(maxLevelAt(dataset, bob, 12)).toBe(0);
  });
});
