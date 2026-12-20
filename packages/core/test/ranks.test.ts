import { describe, expect, it } from 'vitest';
import {
  RANKED_LEAGUE_FAMILIES,
  legacyLeagueForTrophies,
  parseRankedLeagueTier,
  resolveLegacyLeague,
  resolveRankedLeague,
} from '../src/ranks';
import type { PlayerProfileStats } from '../src/types';

describe('Ranked Battles & Legacy League resolution', () => {
  it('defines all 12 official Ranked Battles league families spanning 34 tiers', () => {
    expect(RANKED_LEAGUE_FAMILIES).toHaveLength(12);
    expect(RANKED_LEAGUE_FAMILIES[0]!.name).toBe('Skeleton League');
    expect(RANKED_LEAGUE_FAMILIES[9]!.name).toBe('Dragon League');
    expect(RANKED_LEAGUE_FAMILIES[10]!.name).toBe('Electro League');
    expect(RANKED_LEAGUE_FAMILIES[11]!.name).toBe('Legend League');
  });

  it('parses official Supercell leagueTier payloads accurately by id and name', () => {
    const dragon = parseRankedLeagueTier({
      id: 105000030,
      name: 'Dragon League 30',
      iconUrl: 'https://api-assets.clashofclans.com/leaguetiers/dragon30.png',
    });
    expect(dragon.placed).toBe(true);
    expect(dragon.tierNumber).toBe(30);
    expect(dragon.family?.id).toBe('dragon');
    expect(dragon.nextTierName).toBe('Electro League 31');
    expect(dragon.progressPercent).toBe(Math.round((30 / 34) * 100));

    const legend = parseRankedLeagueTier({
      id: 105000034,
      name: 'Legend League',
    });
    expect(legend.placed).toBe(true);
    expect(legend.tierNumber).toBe(34);
    expect(legend.family?.id).toBe('legend');
    expect(legend.nextTierName).toBeNull();
    expect(legend.progressPercent).toBe(100);
  });

  it('resolves both new Ranked Battles tier and preserved Legacy trophy ranks side by side', () => {
    const profile: PlayerProfileStats = {
      syncedAt: 1_700_000_000_000,
      trophies: 4820,
      bestTrophies: 5410,
      leagueTier: {
        id: 105000031,
        name: 'Electro League 31',
        iconUrl: 'https://api-assets.clashofclans.com/leaguetiers/electro31.png',
      },
      league: {
        id: 29000021,
        name: 'Titan League I',
        iconUrl: 'https://api-assets.clashofclans.com/leagues/titan1.png',
      },
      equippedGear: [],
      activeSuperTroops: [],
    };

    const ranked = resolveRankedLeague(profile);
    expect(ranked.placed).toBe(true);
    expect(ranked.name).toBe('Electro League 31');
    expect(ranked.tierNumber).toBe(31);
    expect(ranked.family?.shortName).toBe('Electro');

    const legacy = resolveLegacyLeague(profile);
    expect(legacy.currentName).toBe('Titan League I');
    expect(legacy.currentFamily).toBe('Titan');
    expect(legacy.bestName).toBe('Legend League');
    expect(legacy.bestTrophies).toBe(5410);
    expect(legacy.fromApiLegacyField).toBe(true);
  });

  it('derives Legacy League brackets from trophies even when Supercell omits the legacy league field', () => {
    expect(legacyLeagueForTrophies(350).name).toBe('Unranked');
    expect(legacyLeagueForTrophies(2150).name).toBe('Crystal League III');
    expect(legacyLeagueForTrophies(4850).name).toBe('Titan League I');
    expect(legacyLeagueForTrophies(5200).name).toBe('Legend League');
  });
});
