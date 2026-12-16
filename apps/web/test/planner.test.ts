import { describe, expect, it } from 'vitest';
import { calculateProgress, parseExport } from '@eiclashtracker/core';
import { dataset, discountConfig, idMap } from '../src/data';
import {
  resolveBuilderCount,
  simulateTimeline,
  suggestQuickQueue,
  type PlannedUpgradeStep,
} from '../src/planner';
import { AGING_THRESHOLD_MS, evaluateStaleStatus, STALE_THRESHOLD_MS } from '../src/stale';

const BASE_NOW = 1_765_800_000_000;

function loadFixtureVillage(now = BASE_NOW) {
  const exportTimestampSec = Math.floor((now - 10 * 60 * 1000) / 1000);
  const fixture = JSON.stringify({
    tag: '#2PP8YQ9V',
    timestamp: exportTimestampSec,
    buildings: [
      { data: 1000001, lvl: 12 },
      { data: 1000015, lvl: 1, cnt: 5 },
      { data: 1000008, lvl: 15, cnt: 6 },
      { data: 1000008, lvl: 15, timer: 300 },
      { data: 1000009, lvl: 15, timer: 645 },
      { data: 1000012, lvl: 9, timer: 18_420 },
      { data: 1000013, lvl: 10, cnt: 4 },
      { data: 1000011, lvl: 10, cnt: 5 },
      { data: 1000019, lvl: 9, cnt: 5 },
      { data: 1000021, lvl: 5, cnt: 4 },
    ],
    units: [
      { data: 4000000, lvl: 8 },
      { data: 4000001, lvl: 8 },
    ],
    heroes: [
      { data: 28000000, lvl: 56 },
      { data: 28000001, lvl: 59, timer: 98_200 },
    ],
    spells: [
      { data: 26000000, lvl: 8 },
      { data: 26000002, lvl: 5, timer: 46_800 },
    ],
    buildings2: [
      { data: 1000034, lvl: 7 },
      { data: 1000047, lvl: 1 },
      { data: 1000078, lvl: 6 },
      { data: 1000041, lvl: 6, cnt: 2 },
      { data: 1000044, lvl: 6, timer: 7200 },
    ],
    heroes2: [{ data: 28000003, lvl: 15 }],
    units2: [{ data: 4000031, lvl: 12 }],
  });
  const parsed = parseExport(fixture, { dataset, idMap, now });
  if (!parsed.ok) throw new Error('Expected valid test fixture export');
  return parsed.village;
}

describe('Phase 5 Timeline Planner', () => {
  it('seeds active timers into builder & lab lanes and schedules queued steps onto earliest free lane', () => {
    const village = loadFixtureVillage(BASE_NOW);
    expect(resolveBuilderCount(village, 'home')).toBe(5);
    expect(resolveBuilderCount(village, 'builderBase')).toBe(2); // Master Builder + O.T.T.O's Outpost

    const steps: PlannedUpgradeStep[] = [
      {
        id: 'step-cannon',
        itemId: 1000008, // Cannon
        village: 'home',
        kind: 'level',
        fromLevel: 15,
        toLevel: 16,
      },
      {
        id: 'step-mortar',
        itemId: 1000013, // Mortar
        village: 'home',
        kind: 'level',
        fromLevel: 10,
        toLevel: 11,
      },
      {
        id: 'step-lightning',
        itemId: 26000000, // Lightning Spell (Lab)
        village: 'home',
        kind: 'level',
        fromLevel: 8,
        toLevel: 9,
      },
    ];

    const sim = simulateTimeline(village, steps, {
      dataset,
      discounts: discountConfig,
      discountSelection: {},
      now: BASE_NOW,
      villageType: 'home',
    });

    expect(sim.builderCount).toBe(5);
    expect(sim.lanes.filter((l) => l.queue === 'builder')).toHaveLength(5);
    expect(sim.lanes.filter((l) => l.queue === 'lab')).toHaveLength(1);

    // Sample export has 3 running home builder timers (Archer Tower, Air Defense, Archer Queen)
    // and 1 running lab timer (Rage Spell).
    // Note: Cannon expired 5m ago so endsAt <= BASE_NOW and does not block a lane.
    const activeBars = sim.bars.filter((b) => b.isActive);
    expect(activeBars.length).toBeGreaterThanOrEqual(4);

    // Planned Cannon & Mortar should land on the two completely free builders starting at BASE_NOW!
    const plannedCannon = sim.bars.find((b) => b.stepId === 'step-cannon');
    const plannedMortar = sim.bars.find((b) => b.stepId === 'step-mortar');
    expect(plannedCannon?.startMs).toBe(BASE_NOW);
    expect(plannedMortar?.startMs).toBe(BASE_NOW);
    expect(plannedCannon?.laneId).not.toBe(plannedMortar?.laneId);

    // Planned Lightning Spell must wait until the active Rage Spell finishes in the Lab!
    const activeRage = sim.bars.find((b) => b.isActive && b.queue === 'lab');
    const plannedLightning = sim.bars.find((b) => b.stepId === 'step-lightning');
    expect(activeRage).toBeDefined();
    expect(plannedLightning?.startMs).toBe(activeRage?.endMs);
    expect(sim.makespanSec).toBeGreaterThan(0);
    expect(Object.keys(sim.totalCost).length).toBeGreaterThan(0);
  });

  it('applies Gold Pass discounts to planned upgrade durations and costs', () => {
    const village = loadFixtureVillage(BASE_NOW);
    const steps: PlannedUpgradeStep[] = [
      {
        id: 'step-1',
        itemId: 1000008, // Cannon 15 -> 16
        village: 'home',
        kind: 'level',
        fromLevel: 15,
        toLevel: 16,
      },
    ];

    const fullSim = simulateTimeline(village, steps, {
      dataset,
      discounts: discountConfig,
      discountSelection: {},
      now: BASE_NOW,
      villageType: 'home',
    });
    const gpSim = simulateTimeline(village, steps, {
      dataset,
      discounts: discountConfig,
      discountSelection: { goldPass: '20' },
      now: BASE_NOW,
      villageType: 'home',
    });

    const fullBar = fullSim.bars.find((b) => b.stepId === 'step-1')!;
    const gpBar = gpSim.bars.find((b) => b.stepId === 'step-1')!;
    expect(gpBar.durationSec).toBeLessThan(fullBar.durationSec);
    expect(gpBar.durationSec).toBe(Math.round(fullBar.durationSec * 0.8));
    expect(gpSim.totalCost.Gold!).toBeLessThan(fullSim.totalCost.Gold!);
  });

  it('shortens simulated Home Village durations when Builder Apprentice or Lab Assistant is set', () => {
    const village = loadFixtureVillage(BASE_NOW);
    const boostedVillage = {
      ...village,
      groups: [
        ...village.groups,
        {
          uid: 'helper-ba',
          itemId: 93000000,
          village: 'home' as const,
          level: { value: 8, source: 'export' as const, at: BASE_NOW },
          count: 1,
        },
        {
          uid: 'helper-la',
          itemId: 93000001,
          village: 'home' as const,
          level: { value: 12, source: 'export' as const, at: BASE_NOW },
          count: 1,
        },
      ],
    };

    const steps: PlannedUpgradeStep[] = [
      { id: 'b1', itemId: 1000008, village: 'home', kind: 'level', fromLevel: 15, toLevel: 16 },
      { id: 'l1', itemId: 26000000, village: 'home', kind: 'level', fromLevel: 8, toLevel: 9 },
    ];

    const baseSim = simulateTimeline(village, steps, {
      dataset,
      discounts: discountConfig,
      discountSelection: {},
      now: BASE_NOW,
      villageType: 'home',
    });
    const helperSim = simulateTimeline(boostedVillage, steps, {
      dataset,
      discounts: discountConfig,
      discountSelection: {},
      now: BASE_NOW,
      villageType: 'home',
    });

    expect(helperSim.bars.find((b) => b.stepId === 'b1')!.durationSec).toBeLessThan(
      baseSim.bars.find((b) => b.stepId === 'b1')!.durationSec,
    );
    expect(helperSim.bars.find((b) => b.stepId === 'l1')!.durationSec).toBeLessThan(
      baseSim.bars.find((b) => b.stepId === 'l1')!.durationSec,
    );
  });

  it('suggests a balanced quick queue of up to 6 upgrades for both Home Village and Builder Base', () => {
    const village = loadFixtureVillage(BASE_NOW);

    const homeProgress = calculateProgress(village, {
      dataset,
      discounts: discountConfig,
      discountSelection: {},
      now: BASE_NOW,
      villageType: 'home',
    });
    const homeQueue = suggestQuickQueue(village, homeProgress, { dataset, count: 6 });
    expect(homeQueue).toHaveLength(6);
    expect(homeQueue.every((s) => s.village === 'home')).toBe(true);

    const bbProgress = calculateProgress(village, {
      dataset,
      discounts: discountConfig,
      discountSelection: {},
      now: BASE_NOW,
      villageType: 'builderBase',
    });
    expect(bbProgress.currentHall).toBe(7);
    const bbQueue = suggestQuickQueue(village, bbProgress, { dataset, count: 6 });
    expect(bbQueue.length).toBeGreaterThan(0);
    expect(bbQueue.length).toBeLessThanOrEqual(6);
    expect(bbQueue.every((s) => s.village === 'builderBase')).toBe(true);
  });
});

describe('Phase 5 Stale-Data Evaluation', () => {
  it('classifies fresh (<24h), aging (24h-72h or finished timers), and stale (>=72h) villages', () => {
    const freshParsed = parseExport(
      JSON.stringify({
        tag: '#FRESH01',
        buildings: [{ data: 1000001, lvl: 12 }],
      }),
      { dataset, idMap, now: BASE_NOW },
    );
    if (!freshParsed.ok) throw new Error('Expected valid export');
    const v = freshParsed.village;

    // Fresh: 2 hours old, no finished timers
    const fresh = evaluateStaleStatus(v, BASE_NOW + 2 * 3600 * 1000);
    expect(fresh.severity).toBe('fresh');
    expect(fresh.shouldNudge).toBe(false);

    // Aging: 30 hours old
    const aging = evaluateStaleStatus(v, BASE_NOW + AGING_THRESHOLD_MS + 6 * 3600 * 1000);
    expect(aging.severity).toBe('aging');
    expect(aging.shouldNudge).toBe(true);

    // Stale: 75 hours old
    const stale = evaluateStaleStatus(v, BASE_NOW + STALE_THRESHOLD_MS + 3 * 3600 * 1000);
    expect(stale.severity).toBe('stale');
    expect(stale.shouldNudge).toBe(true);
    expect(stale.headline).toContain('3+ days old');

    // Aging via unconfirmed probably_finished timer even when imported < 24h ago
    const sampleWithExpiredTimer = loadFixtureVillage(BASE_NOW);
    const withTimer = evaluateStaleStatus(sampleWithExpiredTimer, BASE_NOW);
    expect(withTimer.severity).toBe('aging');
    expect(withTimer.probablyFinishedCount).toBeGreaterThanOrEqual(1);
    expect(withTimer.shouldNudge).toBe(true);
  });
});
