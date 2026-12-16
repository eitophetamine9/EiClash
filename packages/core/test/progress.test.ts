import { describe, expect, it } from 'vitest';
import upgradesData from '@eiclashtracker/data/upgrades.json';
import idMapData from '@eiclashtracker/data/id-map.json';
import discountsData from '@eiclashtracker/data/discounts.json';
import type { Dataset, DiscountConfig, IdMap } from '../src/types';
import { parseExport } from '../src/export/parse';
import { calculateProgress, countBuilders, getVillageHelpers } from '../src/progress';
import { BUILDER_APPRENTICE_ID, LAB_ASSISTANT_ID, expectedCount, getItem, getLevel, maxLevelAt } from '../src/dataset';
import { setHelperLevel } from '../src/upgrades';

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
    expect(maxLevelAt(dataset, { ...bob, levels: [] }, 12)).toBe(0);
  });

  it('calculates Builder Base progress including Master Builder / O.T.T.O counts', () => {
    const raw = JSON.stringify({
      buildings: [{ data: 1000001, lvl: 10 }],
      buildings2: [
        { data: 1000034, lvl: 6 }, // Builder Hall 6
        { data: 1000035, lvl: 4, cnt: 2 }, // Builder Base Elixir Collector
        { data: 1000047, lvl: 1, cnt: 1 }, // Master Builder's Hut
        { data: 1000078, lvl: 1, cnt: 1 }, // O.T.T.O's Outpost
      ],
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const bb = calculateProgress(parsed.village, {
      dataset,
      discounts,
      discountSelection: {},
      now: NOW,
      villageType: 'builderBase',
    });

    expect(bb.villageType).toBe('builderBase');
    expect(bb.currentHall).toBe(6);
    expect(bb.targetHall).toBe(6);
    expect(bb.times.builderCount).toBe(2);
    expect(bb.remainingUpgrades).toBeGreaterThan(0);
    expect(bb.items.every((i) => i.item.village === 'builderBase')).toBe(true);

    const collector = bb.items.find((i) => i.item.id === 1000035);
    expect(collector).toBeDefined();
    expect(collector!.ownedCount).toBe(2);
    expect(collector!.remainingUpgrades).toBeGreaterThan(0);
  });

  it('computes supercharge progress, respects active supercharge timers, discounts, and includeSupercharges toggle', () => {
    const infernoItem = getItem(dataset, 1000027)!;
    const sc = infernoItem.supercharge!;
    const scLvl1 = sc.levels.find((l) => l.level === 1)!;
    const scLvl2 = sc.levels.find((l) => l.level === 2)!;
    const targetHall = sc.hall ?? 18;

    const raw = JSON.stringify({
      buildings: [
        { data: 1000001, lvl: targetHall },
        { data: 1000015, lvl: 1, cnt: 5 },
        // One Inferno Tower at baseLevel with supercharge 0 -> 1 running (600s left)
        { data: 1000027, lvl: sc.baseLevel, supercharge: 0, timer: 600 },
        // One Inferno Tower below baseLevel (not yet eligible for supercharge)
        { data: 1000027, lvl: sc.baseLevel - 1, cnt: 1 },
      ],
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const withSc = calculateProgress(parsed.village, {
      dataset,
      discounts,
      discountSelection: {},
      now: NOW,
      includeSupercharges: true,
    });
    const withoutSc = calculateProgress(parsed.village, {
      dataset,
      discounts,
      discountSelection: {},
      now: NOW,
      includeSupercharges: false,
    });
    const discountedSc = calculateProgress(parsed.village, {
      dataset,
      discounts,
      discountSelection: { goldPass: '20' },
      now: NOW,
      includeSupercharges: true,
    });

    const itemWith = withSc.items.find((i) => i.item.id === 1000027)!;
    const itemWithout = withoutSc.items.find((i) => i.item.id === 1000027)!;
    const itemDiscounted = discountedSc.items.find((i) => i.item.id === 1000027)!;

    const scGroup = itemWith.groups.find((g) => g.level === sc.baseLevel)!;
    expect(scGroup.supercharge).toBeDefined();
    expect(scGroup.supercharge!.current).toBe(0);
    expect(scGroup.supercharge!.max).toBe(sc.levels.length);
    expect(scGroup.supercharge!.upgradingTo).toBe(1);
    expect(scGroup.supercharge!.remainingUpgrades).toBe(sc.levels.length);
    // Level 1 is already paid (active timer 600s), so only level 2 cost remains
    expect(scGroup.supercharge!.remainingCost.Gold).toBe(scLvl2.cost.Gold);
    expect(scGroup.supercharge!.remainingTimeSec).toBe(600 + scLvl2.time);

    // Non-baseLevel group should not have supercharge progress yet
    const lowerGroup = itemWith.groups.find((g) => g.level === sc.baseLevel - 1)!;
    expect(lowerGroup.supercharge).toBeUndefined();

    // Item-level supercharge summary matches the eligible group
    expect(itemWith.supercharge).toEqual(scGroup.supercharge);
    expect(itemWith.remainingUpgrades).toBe(itemWithout.remainingUpgrades + sc.levels.length);
    expect(itemWith.remainingTimeSec).toBe(itemWithout.remainingTimeSec + 600 + scLvl2.time);
    expect(itemWith.inProgressCount).toBe(1);
    expect(itemWithout.inProgressCount).toBe(0);

    // Gold Pass 20% discounts remaining supercharge level 2 (not the already-running timer)
    expect(itemDiscounted.supercharge!.remainingCost.Gold).toBe(Math.round((scLvl2.cost.Gold ?? 0) * 0.8));
    expect(itemDiscounted.supercharge!.remainingTimeSec).toBe(600 + Math.round(scLvl2.time * 0.8));
    expect(scLvl1.time).toBeGreaterThan(0);
  });

  it('hides unowned Hero Equipment from progress and only tracks owned equipment', () => {
    const raw = JSON.stringify({
      buildings: [
        { data: 1000001, lvl: 16 },
        { data: 1000015, lvl: 1, cnt: 5 },
      ],
      equipment: [
        { data: 90000000, lvl: 12 }, // Barbarian Puppet (owned)
      ],
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const prog = calculateProgress(parsed.village, {
      dataset,
      discounts,
      discountSelection: {},
      now: NOW,
    });

    const equipItems = prog.items.filter((i) => i.item.category === 'equipment');
    expect(equipItems).toHaveLength(1);
    expect(equipItems[0]!.item.id).toBe(90000000);
    expect(equipItems[0]!.ownedCount).toBe(1);

    // When a village owns zero equipment, no equipment items or Ore costs appear
    const rawNoEquip = JSON.stringify({
      buildings: [{ data: 1000001, lvl: 16 }],
    });
    const parsedNoEquip = parseExport(rawNoEquip, { dataset, idMap, now: NOW });
    expect(parsedNoEquip.ok).toBe(true);
    if (!parsedNoEquip.ok) return;
    const progNoEquip = calculateProgress(parsedNoEquip.village, {
      dataset,
      discounts,
      discountSelection: {},
      now: NOW,
    });
    expect(progNoEquip.items.filter((i) => i.item.category === 'equipment')).toHaveLength(0);
    expect(progNoEquip.byCategory.equipment.totalLevels).toBe(0);
    expect(progNoEquip.remainingCost['Shiny Ore']).toBeUndefined();
  });

  it('reads Builder Apprentice and Lab Assistant from export helpers and supports manual updates', () => {
    const baseRaw = JSON.stringify({
      buildings: [
        { data: 1000001, lvl: 14 },
        { data: 1000008, lvl: 10, cnt: 2 },
        { data: 1000015, lvl: 1, cnt: 5 },
      ],
      units: [{ data: 4000000, lvl: 5 }], // Barbarian
    });
    const withHelpersRaw = JSON.stringify({
      buildings: [
        { data: 1000001, lvl: 14 },
        { data: 1000008, lvl: 10, cnt: 2 },
        { data: 1000015, lvl: 1, cnt: 5 },
      ],
      units: [{ data: 4000000, lvl: 5 }],
      helpers: [
        { data: BUILDER_APPRENTICE_ID, lvl: 6 }, // 6h/day saved
        { data: LAB_ASSISTANT_ID, lvl: 8 }, // 8h/day saved
      ],
    });

    const parsedBase = parseExport(baseRaw, { dataset, idMap, now: NOW });
    const parsedHelpers = parseExport(withHelpersRaw, { dataset, idMap, now: NOW });
    expect(parsedBase.ok && parsedHelpers.ok).toBe(true);
    if (!parsedBase.ok || !parsedHelpers.ok) return;

    const pBase = calculateProgress(parsedBase.village, { dataset, discounts, discountSelection: {}, now: NOW });
    const pHelpers = calculateProgress(parsedHelpers.village, { dataset, discounts, discountSelection: {}, now: NOW });

    expect(pBase.helpers.builderApprentice.level).toBe(0);
    expect(pBase.helpers.labAssistant.level).toBe(0);
    expect(pBase.times.labEstimatedSec).toBe(pBase.times.labSec);

    expect(pHelpers.helpers.builderApprentice.level).toBe(6);
    expect(pHelpers.helpers.builderApprentice.source).toBe('export');
    expect(pHelpers.helpers.builderApprentice.dailySavedSec).toBe(6 * 3600);
    expect(pHelpers.helpers.labAssistant.level).toBe(8);
    expect(pHelpers.helpers.labAssistant.source).toBe('export');
    expect(pHelpers.helpers.labAssistant.dailySavedSec).toBe(8 * 3600);

    // Effective builder rate = 5 + 6/24 = 5.25
    expect(pHelpers.times.builderEstimatedSec).toBe(Math.ceil(pHelpers.times.builderSec / (5 + 6 / 24)));
    expect(pHelpers.times.builderEstimatedSec).toBeLessThan(pBase.times.builderEstimatedSec);
    // Effective lab rate = 1 + 8/24 = 1.3333...
    expect(pHelpers.times.labEstimatedSec).toBe(Math.ceil(pHelpers.times.labSec / (1 + 8 / 24)));
    expect(pHelpers.times.labEstimatedSec).toBeLessThan(pBase.times.labEstimatedSec);

    // Manual update via setHelperLevel clamps to dataset max and tags source = manual
    const updated = setHelperLevel(parsedBase.village, dataset, BUILDER_APPRENTICE_ID, 99, NOW);
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    const summary = getVillageHelpers(updated.village, dataset, 14);
    expect(summary.builderApprentice.level).toBe(8);
    expect(summary.builderApprentice.source).toBe('manual');

    const bad = setHelperLevel(parsedBase.village, dataset, 1000008, 3, NOW);
    expect(bad.ok).toBe(false);
  });
});
