import { describe, expect, it } from 'vitest';
import upgradesData from '@eiclashtracker/data/upgrades.json';
import idMapData from '@eiclashtracker/data/id-map.json';
import discountsData from '@eiclashtracker/data/discounts.json';
import type { Dataset, DiscountConfig, IdMap } from '../src/types';
import { parseExport } from '../src/export/parse';
import { calculateOreEconomy } from '../src/ore-economy';
import { evaluateCwlReadiness } from '../src/cwl-readiness';

const dataset = upgradesData as unknown as Dataset;
const idMap = idMapData as unknown as IdMap;
const discounts = discountsData as unknown as DiscountConfig;
const NOW = Date.UTC(2026, 11, 16, 12, 0, 0);

describe('Ore Economy & War/CWL Readiness', () => {
  it('computes remaining Shiny/Glowy/Starry Ore across owned equipment only and identifies bottleneck Ore', () => {
    // Find one Epic equipment ID dynamically from dataset
    const epicItem = Object.values(dataset.items).find(
      (i) => i.category === 'equipment' && i.rarity === 'Epic',
    )!;

    const raw = JSON.stringify({
      tag: '#2PP',
      buildings: [{ data: 1000001, lvl: 16 }],
      equipment: [
        { data: 90000000, lvl: 14 }, // Common Barbarian Puppet
        { data: epicItem.id, lvl: 18 }, // Epic equipment -> needs Starry Ore!
      ],
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const report = calculateOreEconomy(parsed.village, {
      dataset,
      league: 'titan_1',
      warsPerWeek: 3,
      warWinRate: 0.6,
    });

    expect(report.ownedCount).toBe(2);
    expect(report.remaining.shiny).toBeGreaterThan(0);
    expect(report.remaining.glowy).toBeGreaterThan(0);
    expect(report.remaining.starry).toBeGreaterThan(0);
    expect(report.daysToMax.overall).toBeGreaterThan(0);
    expect(['Shiny Ore', 'Glowy Ore', 'Starry Ore']).toContain(report.bottleneck);

    // With 0 wars/week, Starry Ore days-to-max becomes -1 (infinite) and bottleneck is Starry Ore
    const noWar = calculateOreEconomy(parsed.village, {
      dataset,
      league: 'titan_1',
      warsPerWeek: 0,
    });
    expect(noWar.daysToMax.starry).toBe(-1);
    expect(noWar.bottleneck).toBe('Starry Ore');
  });

  it('flags War/CWL hero timer conflicts and computes offensive readiness', () => {
    const raw = JSON.stringify({
      tag: '#2PP',
      buildings: [
        { data: 1000001, lvl: 15 },
        { data: 1000000, lvl: 12, cnt: 4 },
      ],
      heroes: [
        { data: 28000000, lvl: 85 }, // Ready
        { data: 28000001, lvl: 85, timer: 40_000 }, // ~11h -> finishing_soon in 24h window
        { data: 28000002, lvl: 60, timer: 200_000 }, // ~55h -> down_for_war in 24h window
      ],
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const cwl = evaluateCwlReadiness(parsed.village, {
      dataset,
      discounts,
      discountSelection: {},
      now: NOW,
      windowHours: 24,
    });

    expect(cwl.heroesTotal).toBe(3);
    expect(cwl.heroesReady).toBe(1);
    expect(cwl.heroesDown).toBe(1);
    expect(cwl.verdict).toBe('caution');
    expect(cwl.alerts.length).toBeGreaterThan(0);
    expect(cwl.offensePercent).toBeGreaterThanOrEqual(0);
  });
});
