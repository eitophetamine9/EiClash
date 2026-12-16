import { describe, expect, it } from 'vitest';
import upgradesData from '@eiclashtracker/data/upgrades.json';
import idMapData from '@eiclashtracker/data/id-map.json';
import combatData from '@eiclashtracker/data/combat.json';
import type { Dataset, IdMap } from '../src/types';
import type { CombatDataset } from '../src/base-builder/types';
import { parseExport } from '../src/export/parse';
import {
  ATTACK_ARCHETYPES,
  autoPopulateLayout,
  simulateAttack,
} from '../src/base-builder';

const dataset = upgradesData as unknown as Dataset;
const idMap = idMapData as unknown as IdMap;
const combat = combatData as unknown as CombatDataset;
const NOW = Date.UTC(2026, 11, 16, 12, 0, 0);

function sampleLayout() {
  const raw = JSON.stringify({
    tag: '#2PP',
    buildings: [
      { data: 1000001, lvl: 16 },
      { data: 1000031, lvl: 7 }, // Eagle Artillery
      { data: 1000027, lvl: 10, cnt: 3 }, // Inferno Towers
      { data: 1000021, lvl: 11, cnt: 4 }, // X-Bows
      { data: 1000067, lvl: 5, cnt: 2 }, // Scattershots
      { data: 1000012, lvl: 14, cnt: 4 }, // Air Defenses
      { data: 1000008, lvl: 20, cnt: 4 }, // Cannons
      { data: 1000005, lvl: 17, cnt: 4 }, // Gold Storages
    ],
    traps: [
      { data: 12000005, lvl: 9, cnt: 4 }, // Giant Bombs
      { data: 12000016, lvl: 3, cnt: 1 }, // Tornado Trap
    ],
  });
  const parsed = parseExport(raw, { dataset, idMap, now: NOW });
  if (!parsed.ok) throw new Error('Expected valid export');
  return autoPopulateLayout(parsed.village, dataset, combat, 'home');
}

describe('Deterministic Attack Simulator', () => {
  it('produces identical deterministic results across repeated runs and covers all 6 archetypes', () => {
    const layout = sampleLayout();

    const run1 = simulateAttack(layout, combat, {
      archetype: 'super_bowler_smash',
      entryAngleDeg: 180,
    });
    const run2 = simulateAttack(layout, combat, {
      archetype: 'super_bowler_smash',
      entryAngleDeg: 180,
    });

    expect(run1.finalDestructionPct).toBe(run2.finalDestructionPct);
    expect(run1.stars).toBe(run2.stars);
    expect(run1.frames.length).toBe(run2.frames.length);
    expect(run1.frames.length).toBeGreaterThan(3);

    // Super Bowler Smash must emit 3-bounce projectile effects
    const hasBounce = run1.frames.some((f) =>
      f.effects.some((e) => e.kind === 'super_bowler_bounce' && e.bounces.length === 3),
    );
    expect(hasBounce).toBe(true);

    // Verify all 6 presets run cleanly and produce valid 0..100% destruction and 0..3 stars
    for (const preset of ATTACK_ARCHETYPES) {
      const sim = simulateAttack(layout, combat, {
        archetype: preset.id,
        entryAngleDeg: 225,
      });
      expect(sim.finalDestructionPct).toBeGreaterThanOrEqual(0);
      expect(sim.finalDestructionPct).toBeLessThanOrEqual(100);
      expect(sim.stars).toBeGreaterThanOrEqual(0);
      expect(sim.stars).toBeLessThanOrEqual(3);
      expect(sim.frames.length).toBeGreaterThan(1);
    }
  });

  it('emits Fireball 5.5-tile explosion & Giant Arrow corridor effects in their respective archetypes', () => {
    const layout = sampleLayout();

    const fb = simulateAttack(layout, combat, {
      archetype: 'fireball_qc',
      entryAngleDeg: 45,
    });
    expect(
      fb.frames.some((f) => f.effects.some((e) => e.kind === 'fireball_explosion' && e.radius === 5.5)),
    ).toBe(true);

    const ll = simulateAttack(layout, combat, {
      archetype: 'lavaloon',
      entryAngleDeg: 90,
    });
    expect(ll.frames.some((f) => f.effects.some((e) => e.kind === 'giant_arrow'))).toBe(true);
  });
});
