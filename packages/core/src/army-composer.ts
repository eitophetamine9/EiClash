// ============================================================================
// EiClash Army Composer, Super Troop Planner & Official CopyArmy Link Engine
// ============================================================================

export type ArmyUnitKind = 'troop' | 'super_troop' | 'spell' | 'siege';

export interface ArmyCatalogUnit {
  /** Official CoC CopyArmy numeric ID (dataId - 4000000 for troops/sieges, dataId - 26000000 for spells). */
  armyId: number;
  name: string;
  kind: ArmyUnitKind;
  housingSpace: number;
  minTh: number;
  /** Asset category used for ClashKing sprite lookup. */
  assetCategory: 'troop' | 'spell' | 'siege';
}

export interface ArmyEntry {
  armyId: number;
  kind: ArmyUnitKind;
  count: number;
}

export interface HeroPetPair {
  heroName: string;
  petName: string | null;
}

export interface SavedArmy {
  id: string;
  name: string;
  tag: 'war' | 'cwl' | 'farming' | 'legend';
  townHall: number;
  entries: ArmyEntry[];
  heroPets: HeroPetPair[];
  superTroops: string[];
  /** User-logged attack usage count for tracking favorite armies, troops, heroes & pets. */
  uses: number;
  updatedAt: string;
}

export interface ArmyCaps {
  troopSpace: number;
  spellSpace: number;
  siegeSlots: number;
  superTroopSlots: number;
}

export interface ArmyTotals {
  troopSpace: number;
  spellSpace: number;
  siegeCount: number;
  superTroopCount: number;
  superTroopDarkElixirCost: number;
  overTroopCap: boolean;
  overSpellCap: boolean;
  overSiegeCap: boolean;
}

export interface FavoriteUsageSummary {
  totalLoggedAttacks: number;
  topArmies: { id: string; name: string; tag: SavedArmy['tag']; uses: number }[];
  topTroops: { name: string; totalUses: number }[];
  topHeroes: { name: string; totalUses: number }[];
  topPets: { name: string; totalUses: number }[];
}

export const SUPER_TROOP_DE_COST = 25_000;
export const SUPER_TROOP_MAX_SLOTS = 2;

const TROOP_CAP_BY_TH: Record<number, number> = {
  1: 20, 2: 30, 3: 70, 4: 80, 5: 135, 6: 150, 7: 200, 8: 200, 9: 220,
  10: 240, 11: 260, 12: 280, 13: 300, 14: 300, 15: 320, 16: 320, 17: 340, 18: 340, 19: 340,
};

const SPELL_CAP_BY_TH: Record<number, number> = {
  1: 0, 2: 0, 3: 0, 4: 0, 5: 2, 6: 4, 7: 6, 8: 7, 9: 9,
  10: 11, 11: 11, 12: 11, 13: 11, 14: 11, 15: 11, 16: 11, 17: 11, 18: 11, 19: 11,
};

export function getArmyCapsForTh(townHall: number): ArmyCaps {
  const th = Math.max(1, Math.min(19, Math.floor(townHall)));
  return {
    troopSpace: TROOP_CAP_BY_TH[th] ?? 320,
    spellSpace: SPELL_CAP_BY_TH[th] ?? 11,
    siegeSlots: th >= 12 ? 1 : 0,
    superTroopSlots: th >= 11 ? SUPER_TROOP_MAX_SLOTS : 0,
  };
}

export const HERO_NAMES = [
  'Barbarian King',
  'Archer Queen',
  'Minion Prince',
  'Grand Warden',
  'Royal Champion',
] as const;

export const PET_NAMES = [
  'L.A.S.S.I',
  'Electro Owl',
  'Mighty Yak',
  'Unicorn',
  'Frosty',
  'Diggy',
  'Poison Lizard',
  'Phoenix',
  'Spirit Fox',
  'Angry Jelly',
  'Sneezy',
] as const;

export const ARMY_CATALOG: readonly ArmyCatalogUnit[] = [
  // Standard Troops
  { armyId: 0, name: 'Barbarian', kind: 'troop', housingSpace: 1, minTh: 1, assetCategory: 'troop' },
  { armyId: 1, name: 'Archer', kind: 'troop', housingSpace: 1, minTh: 1, assetCategory: 'troop' },
  { armyId: 2, name: 'Giant', kind: 'troop', housingSpace: 5, minTh: 1, assetCategory: 'troop' },
  { armyId: 3, name: 'Goblin', kind: 'troop', housingSpace: 1, minTh: 2, assetCategory: 'troop' },
  { armyId: 4, name: 'Wall Breaker', kind: 'troop', housingSpace: 2, minTh: 3, assetCategory: 'troop' },
  { armyId: 5, name: 'Balloon', kind: 'troop', housingSpace: 5, minTh: 4, assetCategory: 'troop' },
  { armyId: 6, name: 'Wizard', kind: 'troop', housingSpace: 4, minTh: 5, assetCategory: 'troop' },
  { armyId: 7, name: 'Healer', kind: 'troop', housingSpace: 14, minTh: 6, assetCategory: 'troop' },
  { armyId: 8, name: 'Dragon', kind: 'troop', housingSpace: 20, minTh: 7, assetCategory: 'troop' },
  { armyId: 9, name: 'P.E.K.K.A', kind: 'troop', housingSpace: 25, minTh: 8, assetCategory: 'troop' },
  { armyId: 23, name: 'Baby Dragon', kind: 'troop', housingSpace: 10, minTh: 9, assetCategory: 'troop' },
  { armyId: 24, name: 'Miner', kind: 'troop', housingSpace: 6, minTh: 10, assetCategory: 'troop' },
  { armyId: 59, name: 'Electro Dragon', kind: 'troop', housingSpace: 30, minTh: 11, assetCategory: 'troop' },
  { armyId: 53, name: 'Yeti', kind: 'troop', housingSpace: 18, minTh: 12, assetCategory: 'troop' },
  { armyId: 65, name: 'Dragon Rider', kind: 'troop', housingSpace: 25, minTh: 13, assetCategory: 'troop' },
  { armyId: 95, name: 'Electro Titan', kind: 'troop', housingSpace: 32, minTh: 14, assetCategory: 'troop' },
  { armyId: 110, name: 'Root Rider', kind: 'troop', housingSpace: 20, minTh: 15, assetCategory: 'troop' },
  { armyId: 132, name: 'Thrower', kind: 'troop', housingSpace: 16, minTh: 16, assetCategory: 'troop' },
  // Dark Troops
  { armyId: 10, name: 'Minion', kind: 'troop', housingSpace: 2, minTh: 7, assetCategory: 'troop' },
  { armyId: 11, name: 'Hog Rider', kind: 'troop', housingSpace: 5, minTh: 7, assetCategory: 'troop' },
  { armyId: 12, name: 'Valkyrie', kind: 'troop', housingSpace: 8, minTh: 8, assetCategory: 'troop' },
  { armyId: 13, name: 'Golem', kind: 'troop', housingSpace: 30, minTh: 8, assetCategory: 'troop' },
  { armyId: 15, name: 'Witch', kind: 'troop', housingSpace: 12, minTh: 9, assetCategory: 'troop' },
  { armyId: 17, name: 'Lava Hound', kind: 'troop', housingSpace: 30, minTh: 9, assetCategory: 'troop' },
  { armyId: 22, name: 'Bowler', kind: 'troop', housingSpace: 6, minTh: 10, assetCategory: 'troop' },
  { armyId: 58, name: 'Ice Golem', kind: 'troop', housingSpace: 15, minTh: 11, assetCategory: 'troop' },
  { armyId: 82, name: 'Headhunter', kind: 'troop', housingSpace: 6, minTh: 12, assetCategory: 'troop' },
  { armyId: 97, name: 'Apprentice Warden', kind: 'troop', housingSpace: 20, minTh: 13, assetCategory: 'troop' },
  { armyId: 123, name: 'Druid', kind: 'troop', housingSpace: 16, minTh: 14, assetCategory: 'troop' },
  // Popular Super Troops
  { armyId: 26, name: 'Super Barbarian', kind: 'super_troop', housingSpace: 5, minTh: 11, assetCategory: 'troop' },
  { armyId: 27, name: 'Super Archer', kind: 'super_troop', housingSpace: 12, minTh: 11, assetCategory: 'troop' },
  { armyId: 28, name: 'Super Wall Breaker', kind: 'super_troop', housingSpace: 8, minTh: 11, assetCategory: 'troop' },
  { armyId: 55, name: 'Sneaky Goblin', kind: 'super_troop', housingSpace: 3, minTh: 11, assetCategory: 'troop' },
  { armyId: 57, name: 'Rocket Balloon', kind: 'super_troop', housingSpace: 8, minTh: 12, assetCategory: 'troop' },
  { armyId: 66, name: 'Super Witch', kind: 'super_troop', housingSpace: 40, minTh: 12, assetCategory: 'troop' },
  { armyId: 80, name: 'Super Bowler', kind: 'super_troop', housingSpace: 30, minTh: 12, assetCategory: 'troop' },
  { armyId: 81, name: 'Super Dragon', kind: 'super_troop', housingSpace: 40, minTh: 12, assetCategory: 'troop' },
  { armyId: 83, name: 'Super Wizard', kind: 'super_troop', housingSpace: 10, minTh: 12, assetCategory: 'troop' },
  { armyId: 84, name: 'Super Minion', kind: 'super_troop', housingSpace: 12, minTh: 12, assetCategory: 'troop' },
  // Spells
  { armyId: 0, name: 'Lightning Spell', kind: 'spell', housingSpace: 1, minTh: 5, assetCategory: 'spell' },
  { armyId: 1, name: 'Healing Spell', kind: 'spell', housingSpace: 2, minTh: 6, assetCategory: 'spell' },
  { armyId: 2, name: 'Rage Spell', kind: 'spell', housingSpace: 2, minTh: 7, assetCategory: 'spell' },
  { armyId: 3, name: 'Jump Spell', kind: 'spell', housingSpace: 2, minTh: 9, assetCategory: 'spell' },
  { armyId: 5, name: 'Freeze Spell', kind: 'spell', housingSpace: 1, minTh: 9, assetCategory: 'spell' },
  { armyId: 16, name: 'Clone Spell', kind: 'spell', housingSpace: 3, minTh: 10, assetCategory: 'spell' },
  { armyId: 35, name: 'Invisibility Spell', kind: 'spell', housingSpace: 1, minTh: 11, assetCategory: 'spell' },
  { armyId: 53, name: 'Recall Spell', kind: 'spell', housingSpace: 2, minTh: 13, assetCategory: 'spell' },
  { armyId: 70, name: 'Overgrowth Spell', kind: 'spell', housingSpace: 2, minTh: 12, assetCategory: 'spell' },
  { armyId: 98, name: 'Revive Spell', kind: 'spell', housingSpace: 2, minTh: 15, assetCategory: 'spell' },
  { armyId: 9, name: 'Poison Spell', kind: 'spell', housingSpace: 1, minTh: 8, assetCategory: 'spell' },
  { armyId: 10, name: 'Earthquake Spell', kind: 'spell', housingSpace: 1, minTh: 8, assetCategory: 'spell' },
  { armyId: 11, name: 'Haste Spell', kind: 'spell', housingSpace: 1, minTh: 9, assetCategory: 'spell' },
  { armyId: 17, name: 'Skeleton Spell', kind: 'spell', housingSpace: 1, minTh: 9, assetCategory: 'spell' },
  { armyId: 28, name: 'Bat Spell', kind: 'spell', housingSpace: 1, minTh: 10, assetCategory: 'spell' },
  // Siege Machines
  { armyId: 51, name: 'Wall Wrecker', kind: 'siege', housingSpace: 1, minTh: 12, assetCategory: 'siege' },
  { armyId: 52, name: 'Battle Blimp', kind: 'siege', housingSpace: 1, minTh: 12, assetCategory: 'siege' },
  { armyId: 62, name: 'Siege Barracks', kind: 'siege', housingSpace: 1, minTh: 13, assetCategory: 'siege' },
  { armyId: 75, name: 'Log Launcher', kind: 'siege', housingSpace: 1, minTh: 13, assetCategory: 'siege' },
  { armyId: 87, name: 'Flame Flinger', kind: 'siege', housingSpace: 1, minTh: 14, assetCategory: 'siege' },
  { armyId: 92, name: 'Battle Drill', kind: 'siege', housingSpace: 1, minTh: 15, assetCategory: 'siege' },
];

export function findCatalogUnit(kind: ArmyUnitKind, armyId: number): ArmyCatalogUnit | undefined {
  return ARMY_CATALOG.find((u) => u.kind === kind && u.armyId === armyId);
}

export function computeArmyTotals(
  entries: ArmyEntry[],
  townHall: number,
  extraSuperTroops: string[] = [],
): ArmyTotals {
  const caps = getArmyCapsForTh(townHall);
  let troopSpace = 0;
  let spellSpace = 0;
  let siegeCount = 0;
  const superSet = new Set<string>(extraSuperTroops);

  for (const e of entries) {
    if (e.count <= 0) continue;
    const unit = findCatalogUnit(e.kind, e.armyId);
    if (!unit) continue;
    if (e.kind === 'spell') {
      spellSpace += unit.housingSpace * e.count;
    } else if (e.kind === 'siege') {
      siegeCount += e.count;
    } else {
      troopSpace += unit.housingSpace * e.count;
      if (e.kind === 'super_troop') superSet.add(unit.name);
    }
  }

  return {
    troopSpace,
    spellSpace,
    siegeCount,
    superTroopCount: superSet.size,
    superTroopDarkElixirCost: superSet.size * SUPER_TROOP_DE_COST,
    overTroopCap: troopSpace > caps.troopSpace,
    overSpellCap: spellSpace > caps.spellSpace,
    overSiegeCap: siegeCount > caps.siegeSlots,
  };
}

/**
 * Generates an official Clash of Clans in-game CopyArmy deep link:
 * `https://link.clashofclans.com/en/?action=CopyArmy&army=u{cnt}x{id}-...s{cnt}x{id}-...`
 */
export function buildCocArmyLink(entries: ArmyEntry[]): string | null {
  const units = entries.filter((e) => e.count > 0 && e.kind !== 'spell');
  const spells = entries.filter((e) => e.count > 0 && e.kind === 'spell');
  if (units.length === 0 && spells.length === 0) return null;

  let code = '';
  if (units.length > 0) {
    code += 'u' + units.map((u) => `${Math.floor(u.count)}x${u.armyId}`).join('-');
  }
  if (spells.length > 0) {
    code += 's' + spells.map((s) => `${Math.floor(s.count)}x${s.armyId}`).join('-');
  }
  return `https://link.clashofclans.com/en/?action=CopyArmy&army=${code}`;
}

/**
 * Parses an official Clash of Clans CopyArmy link back into ArmyEntry items.
 */
export function parseCocArmyLink(rawUrl: string): ArmyEntry[] | null {
  const trimmed = rawUrl.trim();
  const match = /[?&]army=([us0-9x-]+)/i.exec(trimmed);
  if (!match) return null;
  const code = match[1]!;
  const out: ArmyEntry[] = [];

  const uPart = /u([0-9x-]+)/i.exec(code)?.[1];
  const sPart = /s([0-9x-]+)/i.exec(code)?.[1];

  if (uPart) {
    for (const seg of uPart.split('-')) {
      const m = /^(\d+)x(\d+)$/.exec(seg);
      if (!m) continue;
      const count = Number(m[1]);
      const armyId = Number(m[2]);
      const unit = ARMY_CATALOG.find((u) => u.kind !== 'spell' && u.armyId === armyId);
      if (unit && count > 0) out.push({ armyId, kind: unit.kind, count });
    }
  }
  if (sPart) {
    for (const seg of sPart.split('-')) {
      const m = /^(\d+)x(\d+)$/.exec(seg);
      if (!m) continue;
      const count = Number(m[1]);
      const armyId = Number(m[2]);
      const spell = ARMY_CATALOG.find((u) => u.kind === 'spell' && u.armyId === armyId);
      if (spell && count > 0) out.push({ armyId, kind: 'spell', count });
    }
  }

  return out.length > 0 ? out : null;
}

/**
 * Aggregates user-logged attacks across saved armies to surface most-used
 * armies, troops, heroes, and pets.
 */
export function summarizeFavoriteUsage(armies: SavedArmy[]): FavoriteUsageSummary {
  let totalLoggedAttacks = 0;
  const troopUses = new Map<string, number>();
  const heroUses = new Map<string, number>();
  const petUses = new Map<string, number>();

  for (const army of armies) {
    const uses = Math.max(0, Math.floor(army.uses));
    totalLoggedAttacks += uses;
    if (uses === 0) continue;

    for (const entry of army.entries) {
      if (entry.count <= 0) continue;
      const unit = findCatalogUnit(entry.kind, entry.armyId);
      if (!unit) continue;
      troopUses.set(unit.name, (troopUses.get(unit.name) ?? 0) + uses);
    }
    for (const hp of army.heroPets) {
      heroUses.set(hp.heroName, (heroUses.get(hp.heroName) ?? 0) + uses);
      if (hp.petName) {
        petUses.set(hp.petName, (petUses.get(hp.petName) ?? 0) + uses);
      }
    }
  }

  const sortMap = (m: Map<string, number>) =>
    [...m.entries()]
      .map(([name, totalUses]) => ({ name, totalUses }))
      .sort((a, b) => b.totalUses - a.totalUses || a.name.localeCompare(b.name))
      .slice(0, 6);

  return {
    totalLoggedAttacks,
    topArmies: [...armies]
      .filter((a) => a.uses > 0)
      .sort((a, b) => b.uses - a.uses)
      .slice(0, 5)
      .map((a) => ({ id: a.id, name: a.name, tag: a.tag, uses: a.uses })),
    topTroops: sortMap(troopUses),
    topHeroes: sortMap(heroUses),
    topPets: sortMap(petUses),
  };
}
