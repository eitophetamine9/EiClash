import { describe, expect, it } from 'vitest';
import upgradesData from '@eiclashtracker/data/upgrades.json';
import idMapData from '@eiclashtracker/data/id-map.json';
import type { Dataset, IdMap } from '../src/types';
import { parseExport } from '../src/export/parse';
import { evaluateBobChecklist } from '../src/bob';

const dataset = upgradesData as unknown as Dataset;
const idMap = idMapData as unknown as IdMap;
const NOW = Date.UTC(2026, 11, 16, 12, 0, 0);

describe('evaluateBobChecklist (6th Builder / B.O.B)', () => {
  it('tracks partial progress across all 4 B.O.B unlock milestones', () => {
    const raw = JSON.stringify({
      tag: '#2PP',
      buildings: [
        { data: 1000001, lvl: 11 },
        { data: 1000008, lvl: 15, gear_up: 1 }, // Geared Cannon
        { data: 1000009, lvl: 15, gear_up: 1 }, // Geared Archer Tower
        { data: 1000013, lvl: 10 }, // Mortar not geared up yet
      ],
      buildings2: [
        { data: 1000034, lvl: 9 },
        { data: 1000045, lvl: 9 }, // Multi Mortar Lv 9 -> Defense milestone DONE
        { data: 1000047, lvl: 1 },
      ],
      units2: [{ data: 4000031, lvl: 16 }], // Troop 16 / 18
      heroes2: [
        { data: 28000003, lvl: 25 }, // Battle Machine 25
        { data: 28000005, lvl: 15 }, // Battle Copter 15 -> Combined 40 / 45
      ],
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const report = evaluateBobChecklist(parsed.village, dataset);
    expect(report.unlocked).toBe(false);
    expect(report.completedCount).toBe(1);
    expect(report.milestones.find((m) => m.id === 'gear_ups')?.current).toBe(2);
    expect(report.milestones.find((m) => m.id === 'troop_18')?.current).toBe(16);
    expect(report.milestones.find((m) => m.id === 'defense_9')?.completed).toBe(true);
    expect(report.milestones.find((m) => m.id === 'heroes_45')?.current).toBe(40);
  });

  it('marks 6th Builder unlocked when B.O.B Hut is present in Home Village', () => {
    const raw = JSON.stringify({
      tag: '#2PP',
      buildings: [
        { data: 1000001, lvl: 14 },
        { data: 1000064, lvl: 1 }, // B.O.B's Hut
      ],
      buildings2: [{ data: 1000034, lvl: 10 }],
    });
    const parsed = parseExport(raw, { dataset, idMap, now: NOW });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const report = evaluateBobChecklist(parsed.village, dataset);
    expect(report.unlocked).toBe(true);
    expect(report.overallPercent).toBe(100);
  });
});
