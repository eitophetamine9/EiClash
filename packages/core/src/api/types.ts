// ============================================================================
// Official Clash of Clans API payload types (GET /v1/players/{encodedTag})
// Only the fields EiClashTracker uses are typed; the rest is tolerated.
// ============================================================================

export type ApiVillage = 'home' | 'builderBase' | 'clanCapital';

export interface ApiPlayerItem {
  name: string;
  level: number;
  maxLevel: number;
  village: ApiVillage;
  superTroopIsActive?: boolean;
  /** Present on heroes: equipment currently worn. */
  equipment?: { name: string; level: number; maxLevel: number; village: ApiVillage }[];
}

export interface ApiLeaguePayload {
  id?: number;
  name: string;
  iconUrls?: { small?: string; tiny?: string; medium?: string; large?: string };
}

export interface ApiClanPayload {
  tag: string;
  name: string;
  clanLevel?: number;
  badgeUrls?: { small?: string; medium?: string; large?: string };
}

export interface ApiLegendStatisticsPayload {
  legendTrophies?: number;
  currentSeason?: { rank?: number; trophies?: number };
  bestSeason?: { id?: string; rank?: number; trophies?: number };
}

export interface ApiPlayerPayload {
  tag: string;
  name: string;
  townHallLevel: number;
  townHallWeaponLevel?: number;
  builderHallLevel?: number;
  expLevel?: number;
  trophies?: number;
  bestTrophies?: number;
  warStars?: number;
  attackWins?: number;
  defenseWins?: number;
  builderBaseTrophies?: number;
  bestBuilderBaseTrophies?: number;
  donations?: number;
  donationsReceived?: number;
  role?: string;
  /** Current Ranked Battles league tier (GET /players/{tag} `leagueTier`). */
  leagueTier?: ApiLeaguePayload;
  /** Legacy trophy-based league (`league`). */
  league?: ApiLeaguePayload;
  builderBaseLeague?: ApiLeaguePayload;
  legendStatistics?: ApiLegendStatisticsPayload;
  clan?: ApiClanPayload;
  /** Heroes (home + builder base). */
  heroes: ApiPlayerItem[];
  /** Troops, INCLUDING siege machines and hero pets (all reported with `village: 'home'`). */
  troops: ApiPlayerItem[];
  spells: ApiPlayerItem[];
  heroEquipment: ApiPlayerItem[];
  [k: string]: unknown;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function toItems(raw: unknown): ApiPlayerItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ApiPlayerItem[] = [];
  for (const it of raw) {
    if (!isObj(it) || typeof it.name !== 'string' || typeof it.level !== 'number' || !Number.isFinite(it.level)) continue;
    out.push({
      ...(it as object),
      name: it.name,
      level: it.level,
      maxLevel: typeof it.maxLevel === 'number' ? it.maxLevel : it.level,
      village: it.village === 'builderBase' || it.village === 'clanCapital' ? it.village : 'home',
      ...(typeof it.superTroopIsActive === 'boolean' ? { superTroopIsActive: it.superTroopIsActive } : {}),
      ...(Array.isArray(it.equipment) ? { equipment: toItems(it.equipment) } : {}),
    } as ApiPlayerItem);
  }
  return out;
}

function parseLeague(raw: unknown): ApiLeaguePayload | undefined {
  if (!isObj(raw) || typeof raw.name !== 'string') return undefined;
  const iconUrls = isObj(raw.iconUrls)
    ? {
        small: typeof raw.iconUrls.small === 'string' ? raw.iconUrls.small : undefined,
        tiny: typeof raw.iconUrls.tiny === 'string' ? raw.iconUrls.tiny : undefined,
        medium: typeof raw.iconUrls.medium === 'string' ? raw.iconUrls.medium : undefined,
        large: typeof raw.iconUrls.large === 'string' ? raw.iconUrls.large : undefined,
      }
    : undefined;
  return {
    id: typeof raw.id === 'number' ? raw.id : undefined,
    name: raw.name,
    iconUrls,
  };
}

function parseClan(raw: unknown): ApiClanPayload | undefined {
  if (!isObj(raw) || typeof raw.tag !== 'string' || typeof raw.name !== 'string') return undefined;
  const badgeUrls = isObj(raw.badgeUrls)
    ? {
        small: typeof raw.badgeUrls.small === 'string' ? raw.badgeUrls.small : undefined,
        medium: typeof raw.badgeUrls.medium === 'string' ? raw.badgeUrls.medium : undefined,
        large: typeof raw.badgeUrls.large === 'string' ? raw.badgeUrls.large : undefined,
      }
    : undefined;
  return {
    tag: raw.tag,
    name: raw.name,
    clanLevel: typeof raw.clanLevel === 'number' ? raw.clanLevel : undefined,
    badgeUrls,
  };
}

function parseLegend(raw: unknown): ApiLegendStatisticsPayload | undefined {
  if (!isObj(raw)) return undefined;
  const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  const cur = isObj(raw.currentSeason)
    ? { rank: num(raw.currentSeason.rank), trophies: num(raw.currentSeason.trophies) }
    : undefined;
  const best = isObj(raw.bestSeason)
    ? {
        id: typeof raw.bestSeason.id === 'string' ? raw.bestSeason.id : undefined,
        rank: num(raw.bestSeason.rank),
        trophies: num(raw.bestSeason.trophies),
      }
    : undefined;
  return {
    legendTrophies: num(raw.legendTrophies),
    currentSeason: cur,
    bestSeason: best,
  };
}

/** Validate + normalise an untrusted `/players/{tag}` JSON body. Returns null when it is not a player. */
export function parseApiPlayer(raw: unknown): ApiPlayerPayload | null {
  if (!isObj(raw)) return null;
  if (typeof raw.tag !== 'string' || typeof raw.name !== 'string') return null;
  if (typeof raw.townHallLevel !== 'number' || !Number.isFinite(raw.townHallLevel)) return null;
  const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  return {
    ...raw,
    tag: raw.tag,
    name: raw.name,
    townHallLevel: raw.townHallLevel,
    townHallWeaponLevel: num(raw.townHallWeaponLevel),
    builderHallLevel: num(raw.builderHallLevel),
    expLevel: num(raw.expLevel),
    trophies: num(raw.trophies),
    bestTrophies: num(raw.bestTrophies),
    warStars: num(raw.warStars),
    attackWins: num(raw.attackWins),
    defenseWins: num(raw.defenseWins),
    builderBaseTrophies: num(raw.builderBaseTrophies),
    bestBuilderBaseTrophies: num(raw.bestBuilderBaseTrophies),
    donations: num(raw.donations),
    donationsReceived: num(raw.donationsReceived),
    role: typeof raw.role === 'string' ? raw.role : undefined,
    leagueTier: parseLeague(raw.leagueTier),
    league: parseLeague(raw.league),
    builderBaseLeague: parseLeague(raw.builderBaseLeague),
    legendStatistics: parseLegend(raw.legendStatistics),
    clan: parseClan(raw.clan),
    heroes: toItems(raw.heroes),
    troops: toItems(raw.troops),
    spells: toItems(raw.spells),
    heroEquipment: toItems(raw.heroEquipment),
  };
}
