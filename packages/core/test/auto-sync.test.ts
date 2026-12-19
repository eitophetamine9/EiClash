import { describe, expect, it } from 'vitest';
import upgradesData from '@eiclashtracker/data/upgrades.json';
import idMapData from '@eiclashtracker/data/id-map.json';
import type { Dataset, IdMap } from '../src/types';
import { parseExport } from '../src/export/parse';
import { assignHelperToUpgrade, setHelperLevel } from '../src/upgrades';
import { BUILDER_APPRENTICE_ID } from '../src/dataset';
import {
  autoAdvanceFinishedUpgrades,
  effectiveUpgradeEndsAt,
  looksLikeVillageExport,
} from '../src/auto-sync';

const dataset = upgradesData as unknown as Dataset;
const idMap = idMapData as unknown as IdMap;
const NOW = Date.UTC(2026, 11, 19, 12, 0, 0);

describe('Smart Auto-Resync core helpers', () => {
  it('detects valid Clash of Clans export JSON strings and ignores normal clipboard text', () => {
    expect(looksLikeVillageExport('hello world')).toBe(false);
    expect(looksLikeVillageExport('{"foo": 123}')).toBe(false);
    expect(looksLikeVillageExport('')).toBe(false);
    expect(
      looksLikeVillageExport('{"tag":"#2PP","buildings":[{"data":1000001,"lvl":16}]}'),
    ).toBe(true);
  });

  it('shortens effectiveUpgradeEndsAt when a daily recurring Helper Hut helper is assigned', () => {
    const parsed = parseExport(
      JSON.stringify({
        buildings: [
          { data: 1000001, lvl: 16 },
          { data: 1000008, lvl: 18, timer: 4 * 86_400 }, // 4 days remaining
        ],
      }),
      { dataset, idMap, now: NOW },
    );
    if (!parsed.ok) throw new Error('expected parse ok');

    // Set Builder's Apprentice to Lv 8 (saves 8h/day = 28,800s/day -> speedFactor = 4/3)
    const withHelper = setHelperLevel(parsed.village, dataset, BUILDER_APPRENTICE_ID, 8, NOW);
    if (!withHelper.ok) throw new Error('expected helper level ok');

    const cannonUp = withHelper.village.upgrades[0]!;
    const assigned = assignHelperToUpgrade(
      withHelper.village,
      dataset,
      BUILDER_APPRENTICE_ID,
      cannonUp.id,
      true,
      NOW,
    );
    if (!assigned.ok) throw new Error('expected assign ok');

    const unadjusted = effectiveUpgradeEndsAt(cannonUp, assigned.village, dataset, false);
    expect(unadjusted.endsAt).toBe(cannonUp.endsAt);
    expect(unadjusted.savedMs).toBe(0);

    const adjusted = effectiveUpgradeEndsAt(cannonUp, assigned.village, dataset, true);
    expect(adjusted.endsAt).toBeLessThan(cannonUp.endsAt);
    expect(adjusted.savedMs).toBeGreaterThan(20 * 3600 * 1000); // ~1 day saved on a 4-day upgrade
  });

  it('auto-advances elapsed upgrades cleanly and leaves running ones untouched', () => {
    const parsed = parseExport(
      JSON.stringify({
        buildings: [
          { data: 1000001, lvl: 12 },
          { data: 1000008, lvl: 10, timer: 1800 }, // finishes in 30m
          { data: 1000009, lvl: 10, timer: 7200 }, // finishes in 2h
        ],
      }),
      { dataset, idMap, now: NOW },
    );
    if (!parsed.ok) throw new Error('expected parse ok');

    const afterOneHour = NOW + 3600 * 1000;
    const { village, completed } = autoAdvanceFinishedUpgrades(parsed.village, dataset, afterOneHour);

    expect(completed).toHaveLength(1);
    expect(completed[0]?.itemId).toBe(1000008);

    const cannonGroup = village.groups.find((g) => g.itemId === 1000008);
    expect(cannonGroup?.level.value).toBe(11);

    const running = village.upgrades.filter((u) => u.status === 'in_progress');
    expect(running).toHaveLength(1);
    expect(running[0]?.itemId).toBe(1000009);
  });
});
