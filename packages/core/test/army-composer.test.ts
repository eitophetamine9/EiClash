import { describe, expect, it } from 'vitest';
import {
  buildCocArmyLink,
  computeArmyTotals,
  getArmyCapsForTh,
  parseCocArmyLink,
  summarizeFavoriteUsage,
  type SavedArmy,
} from '../src/army-composer';

describe('Army Composer, CopyArmy links & Favorite Usage', () => {
  it('computes housing space caps, super troop DE cost, and cap overflows accurately', () => {
    const caps16 = getArmyCapsForTh(16);
    expect(caps16.troopSpace).toBe(320);
    expect(caps16.spellSpace).toBe(11);
    expect(caps16.siegeSlots).toBe(1);

    const totals = computeArmyTotals(
      [
        { armyId: 110, kind: 'troop', count: 8 }, // 8 Root Riders = 160
        { armyId: 12, kind: 'troop', count: 10 }, // 10 Valkyries = 80
        { armyId: 28, kind: 'super_troop', count: 3 }, // 3 Super Wall Breakers = 24
        { armyId: 2, kind: 'spell', count: 3 }, // 3 Rage = 6
        { armyId: 70, kind: 'spell', count: 2 }, // 2 Overgrowth = 4
        { armyId: 5, kind: 'spell', count: 1 }, // 1 Freeze = 1
        { armyId: 62, kind: 'siege', count: 1 }, // 1 Siege Barracks
      ],
      16,
    );
    expect(totals.troopSpace).toBe(264);
    expect(totals.spellSpace).toBe(11);
    expect(totals.siegeCount).toBe(1);
    expect(totals.superTroopCount).toBe(1);
    expect(totals.superTroopDarkElixirCost).toBe(25_000);
    expect(totals.overTroopCap).toBe(false);
    expect(totals.overSpellCap).toBe(false);
  });

  it('builds and parses official Clash of Clans CopyArmy links round-trip', () => {
    const entries = [
      { armyId: 110, kind: 'troop' as const, count: 6 },
      { armyId: 62, kind: 'siege' as const, count: 1 },
      { armyId: 2, kind: 'spell' as const, count: 3 },
      { armyId: 70, kind: 'spell' as const, count: 2 },
    ];
    const link = buildCocArmyLink(entries);
    expect(link).toBe('https://link.clashofclans.com/en/?action=CopyArmy&army=u6x110-1x62s3x2-2x70');

    const parsed = parseCocArmyLink(link!);
    expect(parsed).toEqual(entries);
    expect(parseCocArmyLink('https://example.com/no-army')).toBeNull();
  });

  it('aggregates most-used armies, troops, heroes, and pets from logged usage', () => {
    const armies: SavedArmy[] = [
      {
        id: 'a1',
        name: 'Root Rider Smash',
        tag: 'war',
        townHall: 16,
        entries: [
          { armyId: 110, kind: 'troop', count: 8 },
          { armyId: 12, kind: 'troop', count: 8 },
        ],
        heroPets: [
          { heroName: 'Barbarian King', petName: 'Phoenix' },
          { heroName: 'Archer Queen', petName: 'Unicorn' },
          { heroName: 'Royal Champion', petName: 'Spirit Fox' },
        ],
        superTroops: [],
        uses: 12,
        updatedAt: '2026-12-17T00:00:00Z',
      },
      {
        id: 'a2',
        name: 'Sneaky Goblin Farm',
        tag: 'farming',
        townHall: 16,
        entries: [{ armyId: 55, kind: 'super_troop', count: 80 }],
        heroPets: [{ heroName: 'Archer Queen', petName: 'Unicorn' }],
        superTroops: ['Sneaky Goblin'],
        uses: 5,
        updatedAt: '2026-12-17T00:00:00Z',
      },
    ];
    const summary = summarizeFavoriteUsage(armies);
    expect(summary.totalLoggedAttacks).toBe(17);
    expect(summary.topArmies[0]?.name).toBe('Root Rider Smash');
    expect(summary.topHeroes[0]).toEqual({ name: 'Archer Queen', totalUses: 17 });
    expect(summary.topPets[0]).toEqual({ name: 'Unicorn', totalUses: 17 });
    expect(summary.topTroops[0]).toEqual({ name: 'Root Rider', totalUses: 12 });
  });
});
