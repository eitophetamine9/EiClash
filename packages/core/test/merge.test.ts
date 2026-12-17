import { describe, expect, it } from 'vitest';
import upgradesData from '@eiclashtracker/data/upgrades.json';
import idMapData from '@eiclashtracker/data/id-map.json';
import type { Dataset, IdMap, Village } from '../src/types';
import { parseExport } from '../src/export/parse';
import { mergeApiPlayer } from '../src/api/merge';
import type { ApiPlayerPayload } from '../src/api/types';
import { parseApiPlayer } from '../src/api/types';

const dataset = upgradesData as unknown as Dataset;
const idMap = idMapData as unknown as IdMap;
const T0 = Date.UTC(2026, 11, 14, 10, 0, 0);

function makeBaseVillage(): Village {
  const parsed = parseExport(
    JSON.stringify({
      tag: '#2PP',
      buildings: [
        { data: 1000001, lvl: 15, weapon: 3 }, // Town Hall
        { data: 1000008, lvl: 18, cnt: 2 },    // Cannon
        { data: 1000010, lvl: 15, cnt: 10 },   // Wall
      ],
      buildings2: [
        { data: 1000034, lvl: 9 },             // Builder Hall
      ],
      heroes: [
        { data: 28000000, lvl: 80, timer: 3600 }, // Barbarian King 80 -> 81
      ],
      units: [
        { data: 4000000, lvl: 10, timer: 1800 }, // Barbarian 10 -> 11
      ],
      spells: [
        { data: 26000000, lvl: 9 }, // Lightning Spell
      ],
      equipment: [
        { data: 90000000, lvl: 12 }, // Barbarian Puppet
      ],
    }),
    { dataset, idMap, now: T0 },
  );
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.village;
}

describe('mergeApiPlayer', () => {
  it('merges API levels over export, adds missing items, updates halls, and never touches buildings/walls', () => {
    const v = makeBaseVillage();
    v.lastApiError = 'API_MAINTENANCE';
    const now = T0 + 10 * 60 * 1000;

    const apiPlayer: ApiPlayerPayload = {
      tag: '#2PP',
      name: 'Chief Tester',
      townHallLevel: 16,
      townHallWeaponLevel: 1,
      builderHallLevel: 10,
      heroes: [
        { name: 'Barbarian King', level: 80, maxLevel: 95, village: 'home' },
        { name: 'Archer Queen', level: 85, maxLevel: 95, village: 'home' }, // newly added
        { name: 'Battle Machine', level: 30, maxLevel: 35, village: 'builderBase' },
      ],
      troops: [
        { name: 'Barbarian', level: 10, maxLevel: 12, village: 'home' },
        { name: 'Raged Barbarian', level: 18, maxLevel: 20, village: 'builderBase' },
      ],
      spells: [
        { name: 'Lightning Spell', level: 11, maxLevel: 13, village: 'home' },
      ],
      heroEquipment: [
        { name: 'Barbarian Puppet', level: 15, maxLevel: 18, village: 'home' },
      ],
    };

    const { village, summary } = mergeApiPlayer(v, apiPlayer, dataset, now);

    // Halls updated
    expect(village.townHall).toEqual({ value: 16, source: 'api', at: now });
    expect(village.builderHall).toEqual({ value: 10, source: 'api', at: now });
    const thGroup = village.groups.find((g) => g.itemId === 1000001)!;
    expect(thGroup.level).toEqual({ value: 16, source: 'api', at: now });
    expect(thGroup.weapon).toEqual({ value: 1, source: 'api', at: now });

    // Buildings & walls untouched
    const cannon = village.groups.find((g) => g.itemId === 1000008)!;
    expect(cannon.level).toEqual({ value: 18, source: 'export', at: T0 });
    expect(cannon.count).toBe(2);
    const walls = village.groups.find((g) => g.itemId === 1000010)!;
    expect(walls.level).toEqual({ value: 15, source: 'export', at: T0 });

    // API overwrites export & adds missing
    const aq = village.groups.find((g) => g.itemId === 28000001)!;
    expect(aq.level).toEqual({ value: 85, source: 'api', at: now });
    const lightning = village.groups.find((g) => g.itemId === 26000000)!;
    expect(lightning.level).toEqual({ value: 11, source: 'api', at: now });
    const puppet = village.groups.find((g) => g.itemId === 90000000)!;
    expect(puppet.level).toEqual({ value: 15, source: 'api', at: now });

    // Metadata updated
    expect(village.lastApiSyncAt).toBe(now);
    expect(village.lastApiError).toBeUndefined();
    expect(village.name).toBe('Chief Tester');
    expect(summary.updatedItems).toBeGreaterThanOrEqual(7);
    expect(summary.unmatchedApiNames).toEqual([]);
  });

  it('matches Hero Pets and Siege Machines inside API troops[] and reports unmatched names', () => {
    const v = makeBaseVillage();
    const now = T0 + 60_000;

    const apiPlayer: ApiPlayerPayload = {
      tag: '#2PP',
      name: 'Chief Tester',
      townHallLevel: 15,
      heroes: [],
      troops: [
        { name: 'Wall Wrecker', level: 4, maxLevel: 5, village: 'home' },
        { name: 'L.A.S.S.I', level: 10, maxLevel: 15, village: 'home' },
        { name: 'Future Event Troop', level: 11, maxLevel: 12, village: 'home' },
        { name: 'Capital Troop', level: 5, maxLevel: 5, village: 'clanCapital' },
      ],
      spells: [],
      heroEquipment: [],
    };

    const { village, summary } = mergeApiPlayer(v, apiPlayer, dataset, now);

    const wrecker = village.groups.find((g) => g.itemId === 4000051);
    expect(wrecker?.level).toEqual({ value: 4, source: 'api', at: now });

    const lassi = village.groups.find((g) => g.itemId === 73000000);
    expect(lassi?.level).toEqual({ value: 10, source: 'api', at: now });

    // Future Event Troop is unmatched; clanCapital is ignored
    expect(summary.unmatchedApiNames).toEqual(['Future Event Troop']);
  });

  it('confirms finished hero and lab upgrades and appends confirm history', () => {
    const v = makeBaseVillage();
    const now = T0 + 3700 * 1000; // after both timers

    const apiPlayer: ApiPlayerPayload = {
      tag: '#2PP',
      name: 'Chief Tester',
      townHallLevel: 15,
      heroes: [{ name: 'Barbarian King', level: 81, maxLevel: 95, village: 'home' }],
      troops: [{ name: 'Barbarian', level: 11, maxLevel: 12, village: 'home' }],
      spells: [],
      heroEquipment: [],
    };

    const { village, summary } = mergeApiPlayer(v, apiPlayer, dataset, now);

    expect(summary.confirmedUpgrades).toBe(2);
    expect(summary.staleUpgrades).toBe(0);

    const bkUpgrade = village.upgrades.find((u) => u.itemId === 28000000)!;
    expect(bkUpgrade.status).toBe('confirmed_finished');
    expect(bkUpgrade.source).toBe('api');
    expect(bkUpgrade.statusAt).toBe(now);

    const bkGroup = village.groups.find((g) => g.itemId === 28000000)!;
    expect(bkGroup.level).toEqual({ value: 81, source: 'api', at: now });

    const confirmHistory = village.history.filter((h) => h.action === 'confirm' && h.source === 'api');
    expect(confirmHistory).toHaveLength(2);
  });

  it('flags cancelled/stale upgrade only after staleGraceMs when API level has not increased', () => {
    const v = makeBaseVillage();
    // Barbarian upgrade ends at T0 + 1800s.
    // Check 1 minute after endsAt (< default 3 min grace): should remain in_progress.
    const beforeGrace = T0 + 1800 * 1000 + 60 * 1000;
    const apiPlayer: ApiPlayerPayload = {
      tag: '#2PP',
      name: 'Chief Tester',
      townHallLevel: 15,
      heroes: [{ name: 'Barbarian King', level: 80, maxLevel: 95, village: 'home' }],
      troops: [{ name: 'Barbarian', level: 10, maxLevel: 12, village: 'home' }],
      spells: [],
      heroEquipment: [],
    };

    const early = mergeApiPlayer(v, apiPlayer, dataset, beforeGrace);
    expect(early.summary.staleUpgrades).toBe(0);
    expect(early.village.upgrades.find((u) => u.itemId === 4000000)?.status).toBe('in_progress');

    // Check 4 minutes after endsAt (>= 3 min grace): should be flagged stale/cancelled.
    const afterGrace = T0 + 1800 * 1000 + 240 * 1000;
    const late = mergeApiPlayer(v, apiPlayer, dataset, afterGrace);
    expect(late.summary.staleUpgrades).toBe(1);
    const barbUpgrade = late.village.upgrades.find((u) => u.itemId === 4000000)!;
    expect(barbUpgrade.status).toBe('stale');
    expect(barbUpgrade.staleReason).toBe('cancelled');
    expect(barbUpgrade.statusAt).toBe(afterGrace);

    // BK ends at T0 + 3600s, so still in_progress
    expect(late.village.upgrades.find((u) => u.itemId === 28000000)?.status).toBe('in_progress');

    const staleHistory = late.village.history.filter((h) => h.action === 'stale' && h.source === 'api');
    expect(staleHistory).toHaveLength(1);
    expect(staleHistory[0]!.itemId).toBe(4000000);
  });

  it('respects timestamp precedence when existing observation is newer than API sync', () => {
    const v = makeBaseVillage();
    const lightning = v.groups.find((g) => g.itemId === 26000000)!;
    lightning.level = { value: 12, source: 'manual', at: T0 + 500_000 };

    const apiPlayer: ApiPlayerPayload = {
      tag: '#2PP',
      name: 'Ignored Name',
      townHallLevel: 15,
      heroes: [],
      troops: [],
      spells: [{ name: 'Lightning Spell', level: 9, maxLevel: 13, village: 'home' }],
      heroEquipment: [],
    };
    v.name = 'Existing Name';

    const { village } = mergeApiPlayer(v, apiPlayer, dataset, T0 + 100_000);
    const updatedLightning = village.groups.find((g) => g.itemId === 26000000)!;
    expect(updatedLightning.level).toEqual({ value: 12, source: 'manual', at: T0 + 500_000 });
    expect(village.name).toBe('Existing Name');
  });

  it('parseApiPlayer validates and normalises raw JSON payloads', () => {
    expect(parseApiPlayer(null)).toBeNull();
    expect(parseApiPlayer({ name: 'No Tag' })).toBeNull();
    const ok = parseApiPlayer({
      tag: '#2PP',
      name: 'Chief',
      townHallLevel: 16,
      heroes: [{ name: 'Barbarian King', level: 90, maxLevel: 95, village: 'home' }],
    });
    expect(ok).not.toBeNull();
    expect(ok?.troops).toEqual([]);
    expect(ok?.heroes).toHaveLength(1);
  });

  it('extracts playerProfile rank stats, clan, equipped hero gear, and active super troops', () => {
    const v = makeBaseVillage();
    const now = T0 + 10_000;
    const apiPlayer = parseApiPlayer({
      tag: '#2PP',
      name: 'Chief Tester',
      townHallLevel: 16,
      expLevel: 215,
      trophies: 5420,
      bestTrophies: 5890,
      builderBaseTrophies: 4100,
      warStars: 1450,
      attackWins: 42,
      defenseWins: 8,
      donations: 3200,
      donationsReceived: 1800,
      role: 'coLeader',
      league: { id: 29000022, name: 'Legend League', iconUrls: { medium: 'https://example.com/legend.png' } },
      legendStatistics: { legendTrophies: 1200, currentSeason: { rank: 15000, trophies: 5420 } },
      clan: { tag: '#CLAN1', name: 'EiClash Squad', clanLevel: 20 },
      heroes: [
        {
          name: 'Archer Queen',
          level: 95,
          maxLevel: 95,
          village: 'home',
          equipment: [
            { name: 'Giant Arrow', level: 18, maxLevel: 18, village: 'home' },
            { name: 'Healer Puppet', level: 18, maxLevel: 18, village: 'home' },
          ],
        },
      ],
      troops: [
        { name: 'Super Wall Breaker', level: 12, maxLevel: 12, village: 'home', superTroopIsActive: true },
        { name: 'Sneaky Goblin', level: 9, maxLevel: 9, village: 'home', superTroopIsActive: true },
      ],
      spells: [],
      heroEquipment: [],
    })!;

    const { village } = mergeApiPlayer(v, apiPlayer, dataset, now);
    expect(village.playerProfile?.trophies).toBe(5420);
    expect(village.playerProfile?.league?.name).toBe('Legend League');
    expect(village.playerProfile?.clan?.name).toBe('EiClash Squad');
    expect(village.playerProfile?.warStars).toBe(1450);
    expect(village.playerProfile?.activeSuperTroops).toEqual(['Super Wall Breaker', 'Sneaky Goblin']);
    expect(village.playerProfile?.equippedGear).toHaveLength(1);
    expect(village.playerProfile?.equippedGear[0]?.equipment.map((e) => e.name)).toEqual([
      'Giant Arrow',
      'Healer Puppet',
    ]);
  });
});
