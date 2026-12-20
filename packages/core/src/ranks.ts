import type { PlayerLeagueInfo, PlayerProfileStats } from './types';

export interface RankedLeagueFamily {
  id: string;
  name: string;
  shortName: string;
  minTier: number;
  maxTier: number;
  accent: string;
}

/**
 * Official Clash of Clans Ranked Battles league ladder (2025/2026 overhaul).
 * 12 league families spanning 34 progressive tiers from Skeleton League 1 up to Legend League.
 */
export const RANKED_LEAGUE_FAMILIES: readonly RankedLeagueFamily[] = [
  { id: 'skeleton', name: 'Skeleton League', shortName: 'Skeleton', minTier: 1, maxTier: 3, accent: '#94a3b8' },
  { id: 'barbarian', name: 'Barbarian League', shortName: 'Barbarian', minTier: 4, maxTier: 6, accent: '#f59e0b' },
  { id: 'archer', name: 'Archer League', shortName: 'Archer', minTier: 7, maxTier: 9, accent: '#ec4899' },
  { id: 'wizard', name: 'Wizard League', shortName: 'Wizard', minTier: 10, maxTier: 12, accent: '#38bdf8' },
  { id: 'valkyrie', name: 'Valkyrie League', shortName: 'Valkyrie', minTier: 13, maxTier: 15, accent: '#f97316' },
  { id: 'witch', name: 'Witch League', shortName: 'Witch', minTier: 16, maxTier: 18, accent: '#a855f7' },
  { id: 'golem', name: 'Golem League', shortName: 'Golem', minTier: 19, maxTier: 21, accent: '#a8a29e' },
  { id: 'pekka', name: 'P.E.K.K.A League', shortName: 'P.E.K.K.A', minTier: 22, maxTier: 24, accent: '#6366f1' },
  { id: 'titan', name: 'Titan League', shortName: 'Titan', minTier: 25, maxTier: 27, accent: '#eab308' },
  { id: 'dragon', name: 'Dragon League', shortName: 'Dragon', minTier: 28, maxTier: 30, accent: '#ef4444' },
  { id: 'electro', name: 'Electro League', shortName: 'Electro', minTier: 31, maxTier: 33, accent: '#06b6d4' },
  { id: 'legend', name: 'Legend League', shortName: 'Legend', minTier: 34, maxTier: 34, accent: '#c084fc' },
] as const;

export const MAX_RANKED_TIER = 34;

export interface LegacyLeagueBracket {
  family: string;
  name: string;
  minTrophies: number;
  maxTrophies: number | null;
  accent: string;
}

/** Classic Clash of Clans trophy-based Legacy Leagues preserved for history & profile archiving. */
export const LEGACY_LEAGUE_BRACKETS: readonly LegacyLeagueBracket[] = [
  { family: 'Unranked', name: 'Unranked', minTrophies: 0, maxTrophies: 399, accent: '#64748b' },
  { family: 'Bronze', name: 'Bronze League III', minTrophies: 400, maxTrophies: 499, accent: '#b45309' },
  { family: 'Bronze', name: 'Bronze League II', minTrophies: 500, maxTrophies: 599, accent: '#b45309' },
  { family: 'Bronze', name: 'Bronze League I', minTrophies: 600, maxTrophies: 799, accent: '#b45309' },
  { family: 'Silver', name: 'Silver League III', minTrophies: 800, maxTrophies: 999, accent: '#94a3b8' },
  { family: 'Silver', name: 'Silver League II', minTrophies: 1000, maxTrophies: 1199, accent: '#94a3b8' },
  { family: 'Silver', name: 'Silver League I', minTrophies: 1200, maxTrophies: 1399, accent: '#94a3b8' },
  { family: 'Gold', name: 'Gold League III', minTrophies: 1400, maxTrophies: 1599, accent: '#eab308' },
  { family: 'Gold', name: 'Gold League II', minTrophies: 1600, maxTrophies: 1799, accent: '#eab308' },
  { family: 'Gold', name: 'Gold League I', minTrophies: 1800, maxTrophies: 1999, accent: '#eab308' },
  { family: 'Crystal', name: 'Crystal League III', minTrophies: 2000, maxTrophies: 2199, accent: '#a855f7' },
  { family: 'Crystal', name: 'Crystal League II', minTrophies: 2200, maxTrophies: 2399, accent: '#a855f7' },
  { family: 'Crystal', name: 'Crystal League I', minTrophies: 2400, maxTrophies: 2599, accent: '#a855f7' },
  { family: 'Master', name: 'Master League III', minTrophies: 2600, maxTrophies: 2799, accent: '#475569' },
  { family: 'Master', name: 'Master League II', minTrophies: 2800, maxTrophies: 2999, accent: '#475569' },
  { family: 'Master', name: 'Master League I', minTrophies: 3000, maxTrophies: 3199, accent: '#475569' },
  { family: 'Champion', name: 'Champion League III', minTrophies: 3200, maxTrophies: 3499, accent: '#dc2626' },
  { family: 'Champion', name: 'Champion League II', minTrophies: 3500, maxTrophies: 3799, accent: '#dc2626' },
  { family: 'Champion', name: 'Champion League I', minTrophies: 3800, maxTrophies: 4099, accent: '#dc2626' },
  { family: 'Titan', name: 'Titan League III', minTrophies: 4100, maxTrophies: 4399, accent: '#f59e0b' },
  { family: 'Titan', name: 'Titan League II', minTrophies: 4400, maxTrophies: 4699, accent: '#f59e0b' },
  { family: 'Titan', name: 'Titan League I', minTrophies: 4700, maxTrophies: 4999, accent: '#f59e0b' },
  { family: 'Legend', name: 'Legend League', minTrophies: 5000, maxTrophies: null, accent: '#c084fc' },
] as const;

export const LEGACY_LEAGUE_FAMILIES = [
  { family: 'Bronze', minTrophies: 400, accent: '#b45309' },
  { family: 'Silver', minTrophies: 800, accent: '#94a3b8' },
  { family: 'Gold', minTrophies: 1400, accent: '#eab308' },
  { family: 'Crystal', minTrophies: 2000, accent: '#a855f7' },
  { family: 'Master', minTrophies: 2600, accent: '#64748b' },
  { family: 'Champion', minTrophies: 3200, accent: '#dc2626' },
  { family: 'Titan', minTrophies: 4100, accent: '#f59e0b' },
  { family: 'Legend', minTrophies: 5000, accent: '#c084fc' },
] as const;

export interface ResolvedRankedLeague {
  placed: boolean;
  name: string;
  tierNumber: number | null;
  familyIndex: number;
  family: RankedLeagueFamily | null;
  nextTierName: string | null;
  progressPercent: number;
  iconUrl?: string;
}

export interface ResolvedLegacyLeague {
  currentName: string;
  currentFamily: string;
  currentAccent: string;
  bestName: string;
  bestFamily: string;
  bestAccent: string;
  bestTrophies: number;
  iconUrl?: string;
  fromApiLegacyField: boolean;
}

function rankedTierName(tierNumber: number): string {
  const clamped = Math.max(1, Math.min(MAX_RANKED_TIER, tierNumber));
  const fam =
    RANKED_LEAGUE_FAMILIES.find((f) => clamped >= f.minTier && clamped <= f.maxTier) ??
    RANKED_LEAGUE_FAMILIES[RANKED_LEAGUE_FAMILIES.length - 1]!;
  if (fam.id === 'legend') return 'Legend League';
  return `${fam.name} ${clamped}`;
}

export function parseRankedLeagueTier(leagueTier?: PlayerLeagueInfo | null): ResolvedRankedLeague {
  if (!leagueTier || !leagueTier.name || /^unranked$/i.test(leagueTier.name.trim())) {
    return {
      placed: false,
      name: leagueTier?.name || 'Unranked',
      tierNumber: null,
      familyIndex: -1,
      family: null,
      nextTierName: 'Skeleton League 1',
      progressPercent: 0,
      iconUrl: leagueTier?.iconUrl,
    };
  }

  const name = leagueTier.name.trim();
  const lower = name.toLowerCase();

  let tierNumber: number | null = null;
  // 1. Official API leagueTier IDs are 105000001..105000034
  if (typeof leagueTier.id === 'number' && leagueTier.id >= 105000001 && leagueTier.id <= 105000036) {
    tierNumber = Math.min(MAX_RANKED_TIER, leagueTier.id - 105000000);
  }

  // 2. Fallback: parse explicit number from name (e.g. "Dragon League 30", "Electro League 32")
  if (tierNumber === null) {
    const numMatch = name.match(/\b(\d{1,2})\b/);
    if (numMatch) {
      const parsed = Number(numMatch[1]);
      if (parsed >= 1 && parsed <= MAX_RANKED_TIER) tierNumber = parsed;
    }
  }

  // 3. Fallback: match league family name directly (e.g. "Legend League", "Legend League II")
  let familyIndex = -1;
  if (tierNumber !== null) {
    familyIndex = RANKED_LEAGUE_FAMILIES.findIndex(
      (f) => tierNumber! >= f.minTier && tierNumber! <= f.maxTier,
    );
  }
  if (familyIndex === -1) {
    familyIndex = RANKED_LEAGUE_FAMILIES.findIndex(
      (f) =>
        lower.includes(f.shortName.toLowerCase()) ||
        lower.replace(/[^a-z]/g, '').includes(f.id),
    );
    if (familyIndex !== -1 && tierNumber === null) {
      tierNumber = RANKED_LEAGUE_FAMILIES[familyIndex]!.minTier;
    }
  }

  const family = familyIndex >= 0 ? RANKED_LEAGUE_FAMILIES[familyIndex]! : null;
  const nextTierName =
    tierNumber !== null && tierNumber < MAX_RANKED_TIER ? rankedTierName(tierNumber + 1) : null;
  const progressPercent =
    tierNumber !== null ? Math.round((tierNumber / MAX_RANKED_TIER) * 100) : 0;

  return {
    placed: family !== null,
    name,
    tierNumber,
    familyIndex,
    family,
    nextTierName,
    progressPercent,
    iconUrl: leagueTier.iconUrl,
  };
}

export function legacyLeagueForTrophies(trophies: number): LegacyLeagueBracket {
  const safe = Math.max(0, Math.floor(Number.isFinite(trophies) ? trophies : 0));
  for (let i = LEGACY_LEAGUE_BRACKETS.length - 1; i >= 0; i--) {
    const bracket = LEGACY_LEAGUE_BRACKETS[i]!;
    if (safe >= bracket.minTrophies) return bracket;
  }
  return LEGACY_LEAGUE_BRACKETS[0]!;
}

export function resolveRankedLeague(profile: PlayerProfileStats): ResolvedRankedLeague {
  if (profile.leagueTier) {
    return parseRankedLeagueTier(profile.leagueTier);
  }
  // If only `league` exists and it is Legend League or already uses a new Ranked family name
  if (profile.league && /^(skeleton|barbarian|archer|wizard|valkyrie|witch|golem|p\.?e\.?k\.?k\.?a|dragon|electro|legend)/i.test(profile.league.name)) {
    return parseRankedLeagueTier(profile.league);
  }
  return parseRankedLeagueTier(null);
}

export function resolveLegacyLeague(profile: PlayerProfileStats): ResolvedLegacyLeague {
  const trophies = profile.trophies ?? 0;
  const bestTrophies = Math.max(profile.bestTrophies ?? 0, trophies);
  const byCurrent = legacyLeagueForTrophies(trophies);
  const byBest = legacyLeagueForTrophies(bestTrophies);

  const apiLegacy = profile.league;
  const isClassicApiName = Boolean(
    apiLegacy &&
      /^(unranked|bronze|silver|gold|crystal|master|champion|titan|legend)/i.test(apiLegacy.name),
  );

  let currentName = byCurrent.name;
  let currentFamily = byCurrent.family;
  let currentAccent = byCurrent.accent;

  if (isClassicApiName && apiLegacy) {
    currentName = apiLegacy.name;
    const matched = LEGACY_LEAGUE_BRACKETS.find(
      (b) =>
        b.name.toLowerCase() === apiLegacy.name.toLowerCase() ||
        apiLegacy.name.toLowerCase().startsWith(b.family.toLowerCase()),
    );
    if (matched) {
      currentFamily = matched.family;
      currentAccent = matched.accent;
    }
  }

  return {
    currentName,
    currentFamily,
    currentAccent,
    bestName: byBest.name,
    bestFamily: byBest.family,
    bestAccent: byBest.accent,
    bestTrophies,
    iconUrl: isClassicApiName ? apiLegacy?.iconUrl : undefined,
    fromApiLegacyField: isClassicApiName,
  };
}
