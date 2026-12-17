import { describe, expect, it } from 'vitest';
import upgradesData from '@eiclashtracker/data/upgrades.json';
import idMapData from '@eiclashtracker/data/id-map.json';
import type { Dataset, IdMap } from '../src/types';
import { parseExport, chooseTimerBase } from '../src/export/parse';

const dataset = upgradesData as unknown as Dataset;
const idMap = idMapData as unknown as IdMap;
const NOW = Date.UTC(2026, 11, 14, 12, 0, 0);

describe('parseExport', () => {
  it('parses a valid village export with buildings, walls, heroes, troops, spells, and active timers', () => {
    const raw = JSON.stringify({
      tag: '#2pp0o9',
      timestamp: Math.floor((NOW - 120_000) / 1000),
      buildings: [
        { data: 1000001, lvl: 12 },
        { data: 1000008, lvl: 14, cnt: 5 },
        { data: 1000008, lvl: 14, timer: 3600 },
        { data: 1000010, lvl: 12, cnt: 250 },
        { data: 1000015, lvl: 1, cnt: 5 },
      ],
      heroes: [
        { data: 28000000, lvl: 55, timer: 7200 },
        { data: 28000001, lvl: 60 },
      ],
      units: [{ data: 4000000, lvl: 8 }],
      spells: [{ data: 26000000, lvl: 8, timer: 1800 }],
      equipment: [{ data: 90000010, lvl: 18 }],
    });

    const res = parseExport(raw, { dataset, idMap, now: NOW });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.village.id).toBe('#2PP009'); // O normalized to 0
    expect(res.village.tag).toBe('#2PP009');
    expect(res.village.townHall.value).toBe(12);
    expect(res.village.townHall.source).toBe('export');
    expect(res.village.timerBase).toBe(NOW - 120_000);
    expect(res.village.importedAt).toBe(NOW);

    // 3 active upgrades: Cannon, Barbarian King, Lightning Spell
    expect(res.village.upgrades).toHaveLength(3);
    const cannonUp = res.village.upgrades.find((u) => u.itemId === 1000008);
    expect(cannonUp).toBeDefined();
    expect(cannonUp?.fromLevel).toBe(14);
    expect(cannonUp?.toLevel).toBe(15);
    expect(cannonUp?.endsAt).toBe(NOW - 120_000 + 3600 * 1000);
    expect(cannonUp?.source).toBe('export');
    expect(cannonUp?.status).toBe('in_progress');
  });

  it('rejects empty, malformed JSON, non-object, missing buildings, and missing Town Hall', () => {
    const empty = parseExport('   ', { dataset, idMap, now: NOW });
    expect(empty.ok).toBe(false);

    const brokenJson = parseExport('{"buildings": [', { dataset, idMap, now: NOW });
    expect(brokenJson.ok).toBe(false);
    if (!brokenJson.ok) expect(brokenJson.errors[0]?.message).toMatch(/Invalid JSON/i);

    const arrayJson = parseExport('[]', { dataset, idMap, now: NOW });
    expect(arrayJson.ok).toBe(false);

    const noBuildings = parseExport('{"heroes":[]}', { dataset, idMap, now: NOW });
    expect(noBuildings.ok).toBe(false);
    if (!noBuildings.ok) expect(noBuildings.errors[0]?.path).toBe('$.buildings');

    const noTh = parseExport('{"buildings":[{"data":1000008,"lvl":5}]}', { dataset, idMap, now: NOW });
    expect(noTh.ok).toBe(false);
    if (!noTh.ok) expect(noTh.errors[0]?.message).toMatch(/Town Hall/i);
  });

  it('reports field-level errors for malformed entry values', () => {
    const badEntries = JSON.stringify({
      buildings: [
        { data: 'not-a-number', lvl: 10 },
        { data: 1000008, lvl: -2, cnt: 0, timer: -50 },
      ],
    });
    const res = parseExport(badEntries, { dataset, idMap, now: NOW });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    const paths = res.errors.map((e) => e.path);
    expect(paths).toContain('$.buildings[0].data');
    expect(paths).toContain('$.buildings[1].lvl');
    expect(paths).toContain('$.buildings[1].cnt');
    expect(paths).toContain('$.buildings[1].timer');
  });

  it('reports unknown data IDs as-is without guessing or failing the import', () => {
    const raw = JSON.stringify({
      buildings: [
        { data: 1000001, lvl: 10 },
        { data: 9999999, lvl: 3, cnt: 2, timer: 600 },
      ],
      units: [{ data: 8888888, lvl: 1 }],
    });
    const res = parseExport(raw, { dataset, idMap, now: NOW });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.village.unknownIds).toHaveLength(2);
    expect(res.village.unknownIds).toEqual(
      expect.arrayContaining([
        { section: 'buildings', id: 9999999, level: 3, count: 2, hasTimer: true },
        { section: 'units', id: 8888888, level: 1, count: 1, hasTimer: false },
      ]),
    );
    expect(res.warnings.some((w) => w.includes('unknown data id'))).toBe(true);
  });

  it('splits cnt > 1 when an entry has a timer and warns', () => {
    const raw = JSON.stringify({
      buildings: [
        { data: 1000001, lvl: 8 },
        { data: 1000008, lvl: 7, cnt: 3, timer: 1200 },
      ],
    });
    const res = parseExport(raw, { dataset, idMap, now: NOW });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const cannons = res.village.groups.filter((g) => g.itemId === 1000008);
    expect(cannons.reduce((n, g) => n + g.count, 0)).toBe(3);
    expect(res.village.upgrades).toHaveLength(1);
    expect(res.warnings.some((w) => w.includes('cnt=3'))).toBe(true);
  });

  it('falls back to import time when export timestamp is older than 7 days or in the future', () => {
    const eightDaysAgo = NOW - 8 * 24 * 3600 * 1000;
    expect(chooseTimerBase(NOW, eightDaysAgo)).toBe(NOW);
    expect(chooseTimerBase(NOW, NOW + 600_000)).toBe(NOW);
    expect(chooseTimerBase(NOW, NOW - 60_000)).toBe(NOW - 60_000);
  });

  it('infers supercharge upgrade when a superchargeable building is already at max level', () => {
    const inferno = dataset.items['1000027']!;
    const maxLvl = Math.max(...inferno.levels.map((l) => l.level));
    const raw = JSON.stringify({
      buildings: [
        { data: 1000001, lvl: 17 },
        { data: 1000027, lvl: maxLvl, supercharge: 0, timer: 3600 },
      ],
    });
    const res = parseExport(raw, { dataset, idMap, now: NOW });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const scUp = res.village.upgrades.find((u) => u.itemId === 1000027);
    expect(scUp?.kind).toBe('supercharge');
    expect(scUp?.fromLevel).toBe(0);
    expect(scUp?.toLevel).toBe(1);
  });

  it('warns when active boosts or helpers are present in export and auto-detects helperAssignments', () => {
    const raw = JSON.stringify({
      buildings: [
        { data: 1000001, lvl: 11 },
        { data: 1000008, lvl: 10, timer: 5000, helper_timer: 1800, recurrent_helper: 1 },
      ],
      spells: [{ data: 26000000, lvl: 7, timer: 4000, helper_timer: 900 }],
      boosts: { builder_boost: 3000, lab_boost: 1200 },
    });
    const res = parseExport(raw, { dataset, idMap, now: NOW });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.warnings.some((w) => w.includes('builder boost'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('research boost'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('helper'))).toBe(true);
    const cannonUp = res.village.upgrades.find((u) => u.itemId === 1000008)!;
    const spellUp = res.village.upgrades.find((u) => u.itemId === 26000000)!;
    expect(res.village.helperAssignments?.builderApprenticeUpgradeId).toBe(cannonUp.id);
    expect(res.village.helperAssignments?.builderApprenticeRecurrent).toBe(true);
    expect(res.village.helperAssignments?.labAssistantUpgradeId).toBe(spellUp.id);
    expect(res.village.helperAssignments?.labAssistantRecurrent).toBe(false);
  });
});
