import { describe, expect, it } from 'vitest';
import upgradesData from '@eiclashtracker/data/upgrades.json';
import idMapData from '@eiclashtracker/data/id-map.json';
import discountsData from '@eiclashtracker/data/discounts.json';
import type { Dataset, DiscountConfig, IdMap } from '../src/types';
import { parseExport } from '../src/export/parse';
import { getItem, getLevel } from '../src/dataset';
import { simulateTimeline, suggestQuickQueue, type PlannedUpgradeStep } from '../src/planner';

const dataset = upgradesData as unknown as Dataset;
const idMap = idMapData as unknown as IdMap;
const discounts = discountsData as unknown as DiscountConfig;
const NOW = Date.UTC(2026, 11, 14, 12, 0, 0);

describe('planner', () => {
  it('schedules parallel multi-builder upgrades, respects active timer occupancy, and separates lab/pet lanes', () => {
    const raw = JSON.stringify({
      buildings: [
        { data: 1000001, lvl: 14 },
        { data: 1000015, lvl: 1, cnt: 2 }, // 2 builders
        { data: 1000008, lvl: 2, cnt: 2 }, // Cannons
        { data: 1000008, lvl: 2, timer: 600 }, // 1 Cannon actively upgrading (600s left)
      ],
      units: [{ data: 4000000, lvl: 2 }], // Barbarian (lab)
      pets: [{ data: 73000000, lvl: 1 }], // L.A.S.S.I (pet)
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const cannon = getItem(dataset, 1000008)!;
    const barb = getItem(dataset, 4000000)!;
    const lassi = getItem(dataset, 73000000)!;
    const cannonL3 = getLevel(cannon, 3)!;
    const cannonL4 = getLevel(cannon, 4)!;
    const barbL3 = getLevel(barb, 3)!;
    const lassiL2 = getLevel(lassi, 2)!;

    const steps: PlannedUpgradeStep[] = [
      { id: 's1', itemId: 1000008, kind: 'level', fromLevel: 2, toLevel: 3 },
      { id: 's2', itemId: 1000008, kind: 'level', fromLevel: 3, toLevel: 4 },
      { id: 's3', itemId: 4000000, kind: 'level', fromLevel: 2, toLevel: 3 },
      { id: 's4', itemId: 73000000, kind: 'level', fromLevel: 1, toLevel: 2 },
    ];

    const sim = simulateTimeline(parsed.village, steps, {
      dataset,
      discounts,
      discountSelection: {},
      now: NOW,
    });

    expect(sim.lanes.builderCount).toBe(2);
    // Active timer occupies builder lane 0 until NOW + 600s
    const activeSlot = sim.lanes.items.find((s) => s.isActive);
    expect(activeSlot).toBeDefined();
    expect(activeSlot!.queue).toBe('builder');
    expect(activeSlot!.laneIndex).toBe(0);
    expect(activeSlot!.startAt).toBe(NOW);
    expect(activeSlot!.endAt).toBe(NOW + 600_000);

    // First planned builder step goes to free builder lane 1 at NOW
    const s1 = sim.lanes.items.find((s) => s.stepId === 's1')!;
    expect(s1.queue).toBe('builder');
    expect(s1.laneIndex).toBe(1);
    expect(s1.startAt).toBe(NOW);
    expect(s1.durationSec).toBe(cannonL3.time);
    expect(s1.endAt).toBe(NOW + cannonL3.time * 1000);

    // Second planned builder step goes to whichever builder finishes earliest
    const s2 = sim.lanes.items.find((s) => s.stepId === 's2')!;
    expect(s2.queue).toBe('builder');
    const expectedS2Start = Math.min(NOW + 600_000, s1.endAt);
    expect(s2.startAt).toBe(expectedS2Start);
    expect(s2.durationSec).toBe(cannonL4.time);

    // Lab and Pet run independently at NOW on their own lane 0
    const s3 = sim.lanes.items.find((s) => s.stepId === 's3')!;
    expect(s3.queue).toBe('lab');
    expect(s3.laneIndex).toBe(0);
    expect(s3.startAt).toBe(NOW);
    expect(s3.durationSec).toBe(barbL3.time);

    const s4 = sim.lanes.items.find((s) => s.stepId === 's4')!;
    expect(s4.queue).toBe('pet');
    expect(s4.laneIndex).toBe(0);
    expect(s4.startAt).toBe(NOW);
    expect(s4.durationSec).toBe(lassiL2.time);

    expect(sim.totalPlannedDurationSec).toBe(cannonL3.time + cannonL4.time + barbL3.time + lassiL2.time);
    expect(sim.totalCost.Gold).toBe((cannonL3.cost.Gold ?? 0) + (cannonL4.cost.Gold ?? 0));
    expect(sim.totalCost.Elixir).toBe(barbL3.cost.Elixir ?? 0);
    expect(sim.totalCost['Dark Elixir']).toBe(lassiL2.cost['Dark Elixir'] ?? 0);
    expect(sim.makespanEndAt).toBe(Math.max(...sim.lanes.items.map((i) => i.endAt)));
  });

  it('applies discounts to planned step duration and cost', () => {
    const raw = JSON.stringify({
      buildings: [
        { data: 1000001, lvl: 8 },
        { data: 1000015, lvl: 1, cnt: 2 },
        { data: 1000008, lvl: 5, cnt: 1 },
      ],
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const steps: PlannedUpgradeStep[] = [
      { id: 'c6', itemId: 1000008, kind: 'level', fromLevel: 5, toLevel: 6 },
    ];

    const base = simulateTimeline(parsed.village, steps, {
      dataset,
      discounts,
      discountSelection: {},
      now: NOW,
    });
    const discounted = simulateTimeline(parsed.village, steps, {
      dataset,
      discounts,
      discountSelection: { goldPass: '20', seasonBoost: 'hammer-jam-full' },
      now: NOW,
    });

    // 0.8 * 0.5 = 0.4 multiplier
    expect(discounted.totalPlannedDurationSec).toBe(Math.round(base.totalPlannedDurationSec * 0.4));
    expect(discounted.totalCost.Gold).toBe(Math.round((base.totalCost.Gold ?? 0) * 0.4));
    expect(discounted.makespanEndAt).toBeLessThan(base.makespanEndAt);
  });

  it('suggestQuickQueue returns a mix of shortest non-zero-time builder and lab upgrades', () => {
    const raw = JSON.stringify({
      buildings: [
        { data: 1000001, lvl: 5 },
        { data: 1000015, lvl: 1, cnt: 2 },
        { data: 1000008, lvl: 1, cnt: 2 }, // Cannons
        { data: 1000009, lvl: 1, cnt: 2 }, // Archer Towers
        { data: 1000010, lvl: 1, cnt: 10 }, // Walls (0s time -> should NOT be suggested)
      ],
      units: [
        { data: 4000000, lvl: 1 }, // Barbarian
        { data: 4000001, lvl: 1 }, // Archer
      ],
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const suggested = suggestQuickQueue(
      parsed.village,
      { dataset, discounts, discountSelection: {}, now: NOW },
      6,
    );

    expect(suggested.length).toBeGreaterThan(0);
    expect(suggested.length).toBeLessThanOrEqual(6);

    const queues = new Set(suggested.map((s) => getItem(dataset, s.itemId)?.queue));
    expect(queues.has('builder')).toBe(true);
    expect(queues.has('lab')).toBe(true);
    // Walls have 0 upgrade time and must not appear
    expect(suggested.some((s) => s.itemId === 1000010)).toBe(false);
  });
});
