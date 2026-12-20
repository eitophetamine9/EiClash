// ============================================================================
// Merge an official API player payload into a Village.
//
// The export stays the source of truth for buildings, walls, traps and builder
// timers. The API only contributes: Town Hall level (+ weapon), Builder Hall
// level, heroes, troops (incl. siege machines & pets), spells and hero
// equipment — matched BY NAME and tagged `source: 'api'`.
// ============================================================================

import type { ActiveUpgrade, Category, Dataset, DatasetItem, HeroEquippedGear, HistoryEntry, ItemGroup, PlayerProfileStats, Sourced, Village, VillageType } from '../types';
import { BUILDER_HALL_ID, TOWN_HALL_ID, getItem } from '../dataset';
import { compactGroups } from '../export/parse';
import { HISTORY_LIMIT } from '../upgrades';
import { makeId, normalizeTag } from '../util';
import type { ApiPlayerItem, ApiPlayerPayload } from './types';
import { DEFAULT_STALE_GRACE_MS, isApiVerifiableCategory } from './scheduler';

export interface MergeApiOptions {
  /** How long after `endsAt` an upgrade the API doesn't confirm is flagged stale. Default 3 min. */
  staleGraceMs?: number;
}

export interface MergeApiSummary {
  /** Items whose level changed, or that were newly added from the API. */
  updatedItems: number;
  confirmedUpgrades: number;
  staleUpgrades: number;
  /** API names that matched no dataset item (e.g. super troops, brand-new content). */
  unmatchedApiNames: string[];
}

export interface MergeApiResult {
  village: Village;
  summary: MergeApiSummary;
}

type ApiSection = 'heroes' | 'troops' | 'spells' | 'heroEquipment';

/** In the official API, siege machines and hero pets are listed inside `troops[]`. */
const SECTION_CATEGORIES: Record<ApiSection, Category[]> = {
  heroes: ['hero'],
  troops: ['troop', 'siege', 'pet'],
  spells: ['spell'],
  heroEquipment: ['equipment'],
};

/** Case-insensitive, trimmed, whitespace-collapsed name key. */
export function normalizeApiName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function looseName(name: string): string {
  return normalizeApiName(name).replace(/[^a-z0-9]/g, '');
}

interface NameIndex {
  exact: Map<string, DatasetItem[]>;
  loose: Map<string, DatasetItem[]>;
}

const indexCache = new WeakMap<Dataset, NameIndex>();

function nameIndex(ds: Dataset): NameIndex {
  const cached = indexCache.get(ds);
  if (cached) return cached;
  const idx: NameIndex = { exact: new Map(), loose: new Map() };
  const add = (map: Map<string, DatasetItem[]>, key: string, item: DatasetItem) => {
    const list = map.get(key);
    if (list) list.push(item);
    else map.set(key, [item]);
  };
  for (const item of Object.values(ds.items)) {
    if (!isApiVerifiableCategory(item.category)) continue;
    add(idx.exact, `${item.village}|${normalizeApiName(item.name)}`, item);
    add(idx.loose, `${item.village}|${looseName(item.name)}`, item);
  }
  indexCache.set(ds, idx);
  return idx;
}

/** Find the dataset item for an API entry (by name, within its village and allowed categories). */
export function matchApiItem(ds: Dataset, entry: Pick<ApiPlayerItem, 'name' | 'village'>, categories: Category[]): DatasetItem | undefined {
  if (entry.village !== 'home' && entry.village !== 'builderBase') return undefined;
  const village: VillageType = entry.village;
  const idx = nameIndex(ds);
  const pick = (list: DatasetItem[] | undefined) => list?.find((i) => categories.includes(i.category));
  return pick(idx.exact.get(`${village}|${normalizeApiName(entry.name)}`)) ?? pick(idx.loose.get(`${village}|${looseName(entry.name)}`));
}

export function mergeApiPlayer(village: Village, apiPlayer: ApiPlayerPayload, dataset: Dataset, now: number, opts: MergeApiOptions = {}): MergeApiResult {
  const grace = opts.staleGraceMs ?? DEFAULT_STALE_GRACE_MS;
  const stamp = (value: number): Sourced<number> => ({ value, source: 'api', at: now });

  // ---- 1. resolve API entries to dataset items (highest level wins on duplicates)
  const apiLevels = new Map<number, number>();
  const unmatched = new Set<string>();
  for (const section of Object.keys(SECTION_CATEGORIES) as ApiSection[]) {
    const list = Array.isArray(apiPlayer[section]) ? apiPlayer[section] : [];
    for (const entry of list) {
      if (!entry || typeof entry.name !== 'string' || typeof entry.level !== 'number') continue;
      if (entry.village === 'clanCapital') continue;
      const item = matchApiItem(dataset, entry, SECTION_CATEGORIES[section]);
      if (!item) {
        unmatched.add(entry.name);
        continue;
      }
      apiLevels.set(item.id, Math.max(apiLevels.get(item.id) ?? 0, entry.level));
    }
  }

  const groups: ItemGroup[] = village.groups.map((g) => ({ ...g }));
  const upgrades: ActiveUpgrade[] = village.upgrades.map((u) => ({ ...u }));
  const history: HistoryEntry[] = [];
  const changed = new Set<number>();
  /** groupUid -> level forced by an API-confirmed upgrade. */
  const forced = new Map<string, { kind: 'level' | 'weapon'; value: number }>();
  let confirmedUpgrades = 0;
  let staleUpgrades = 0;

  const thLevel = Number.isFinite(apiPlayer.townHallLevel) && apiPlayer.townHallLevel > 0 ? apiPlayer.townHallLevel : undefined;
  const thWeapon = typeof apiPlayer.townHallWeaponLevel === 'number' && apiPlayer.townHallWeaponLevel > 0 ? apiPlayer.townHallWeaponLevel : undefined;
  const bhLevel = typeof apiPlayer.builderHallLevel === 'number' && apiPlayer.builderHallLevel > 0 ? apiPlayer.builderHallLevel : undefined;

  const confirm = (i: number, u: ActiveUpgrade, level: number, label: string) => {
    upgrades[i] = { ...u, status: 'confirmed_finished', source: 'api', statusAt: now };
    delete upgrades[i]!.staleReason;
    confirmedUpgrades += 1;
    history.push({ at: now, action: 'confirm', source: 'api', itemId: u.itemId, upgradeId: u.id, detail: `${label} reported at level ${level} by the official API` });
  };

  // ---- 2. reconcile running upgrades
  for (let i = 0; i < upgrades.length; i++) {
    const u = upgrades[i]!;
    if (u.status !== 'in_progress') continue;
    const item = getItem(dataset, u.itemId);
    const label = item?.name ?? `Item ${u.itemId}`;

    if (item && isApiVerifiableCategory(item.category)) {
      if (u.kind !== 'level') continue;
      const level = apiLevels.get(u.itemId);
      if (level === undefined) continue; // API can't speak about it: leave the timer alone
      if (level >= u.toLevel) {
        confirm(i, u, level, label);
        forced.set(u.groupUid, { kind: 'level', value: level });
      } else if (now >= u.endsAt + grace) {
        upgrades[i] = { ...u, status: 'stale', staleReason: 'cancelled', statusAt: now };
        staleUpgrades += 1;
        history.push({
          at: now,
          action: 'stale',
          source: 'api',
          itemId: u.itemId,
          upgradeId: u.id,
          detail: `${label} still level ${level} (< ${u.toLevel}) after the timer ended (cancelled?)`,
        });
      }
      continue;
    }

    // Halls: the API reports their level, so a finished hall/weapon upgrade can be confirmed too
    // (never flagged stale from the API — builder timers belong to the export).
    if (u.itemId === TOWN_HALL_ID && u.kind === 'level' && thLevel !== undefined && thLevel >= u.toLevel) {
      confirm(i, u, thLevel, label);
      forced.set(u.groupUid, { kind: 'level', value: thLevel });
    } else if (u.itemId === TOWN_HALL_ID && u.kind === 'weapon' && thWeapon !== undefined && thWeapon >= u.toLevel) {
      confirm(i, u, thWeapon, `${label} weapon`);
      forced.set(u.groupUid, { kind: 'weapon', value: thWeapon });
    } else if (u.itemId === BUILDER_HALL_ID && u.kind === 'level' && bhLevel !== undefined && bhLevel >= u.toLevel) {
      confirm(i, u, bhLevel, label);
      forced.set(u.groupUid, { kind: 'level', value: bhLevel });
    }
  }

  // ---- 3. levels of API-verifiable items (api wins when it is at least as new)
  for (const [itemId, level] of apiLevels) {
    const item = getItem(dataset, itemId)!;
    const existing = groups.filter((g) => g.itemId === itemId && g.village === item.village);
    if (existing.length === 0) {
      groups.push({ uid: makeId('g-'), itemId, village: item.village, level: stamp(level), count: 1 });
      changed.add(itemId);
      continue;
    }
    for (const g of existing) {
      if (!forced.has(g.uid) && now < g.level.at) continue; // a newer local observation wins
      if (g.level.value !== level) changed.add(itemId);
      g.level = stamp(level);
    }
  }

  // ---- 4. halls (the only "building" values the API may set)
  let townHall = village.townHall;
  let builderHall = village.builderHall;
  if (thLevel !== undefined && now >= townHall.at) {
    if (townHall.value !== thLevel) changed.add(TOWN_HALL_ID);
    townHall = stamp(thLevel);
  }
  if (bhLevel !== undefined && (!builderHall || now >= builderHall.at)) {
    if (builderHall?.value !== bhLevel) changed.add(BUILDER_HALL_ID);
    builderHall = stamp(bhLevel);
  }
  for (const g of groups) {
    const hallLevel = g.itemId === TOWN_HALL_ID ? thLevel : g.itemId === BUILDER_HALL_ID ? bhLevel : undefined;
    if (hallLevel === undefined) continue;
    const f = forced.get(g.uid);
    if ((f?.kind === 'level') || now >= g.level.at) {
      if (g.level.value !== hallLevel) changed.add(g.itemId);
      g.level = stamp(hallLevel);
    }
    if (g.itemId === TOWN_HALL_ID && thWeapon !== undefined && g.level.value === thLevel && (f?.kind === 'weapon' || now >= (g.weapon?.at ?? 0))) {
      if (g.weapon?.value !== thWeapon) changed.add(TOWN_HALL_ID);
      g.weapon = stamp(thWeapon);
    }
  }

  // ---- 5. extract rank, clan, active hero equipment & super troops profile
  const equippedGear: HeroEquippedGear[] = [];
  for (const h of Array.isArray(apiPlayer.heroes) ? apiPlayer.heroes : []) {
    if (h.village !== 'home' || !Array.isArray(h.equipment) || h.equipment.length === 0) continue;
    equippedGear.push({
      heroName: h.name,
      heroLevel: h.level,
      equipment: h.equipment.map((eq) => ({
        name: eq.name,
        level: eq.level,
        maxLevel: eq.maxLevel,
      })),
    });
  }
  const activeSuperTroops: string[] = [];
  for (const t of Array.isArray(apiPlayer.troops) ? apiPlayer.troops : []) {
    if (t.superTroopIsActive && !activeSuperTroops.includes(t.name)) {
      activeSuperTroops.push(t.name);
    }
  }
  const playerProfile: PlayerProfileStats = {
    syncedAt: now,
    ...(apiPlayer.expLevel !== undefined ? { expLevel: apiPlayer.expLevel } : {}),
    ...(apiPlayer.trophies !== undefined ? { trophies: apiPlayer.trophies } : {}),
    ...(apiPlayer.bestTrophies !== undefined ? { bestTrophies: apiPlayer.bestTrophies } : {}),
    ...(apiPlayer.builderBaseTrophies !== undefined ? { builderBaseTrophies: apiPlayer.builderBaseTrophies } : {}),
    ...(apiPlayer.bestBuilderBaseTrophies !== undefined ? { bestBuilderBaseTrophies: apiPlayer.bestBuilderBaseTrophies } : {}),
    ...(apiPlayer.warStars !== undefined ? { warStars: apiPlayer.warStars } : {}),
    ...(apiPlayer.attackWins !== undefined ? { attackWins: apiPlayer.attackWins } : {}),
    ...(apiPlayer.defenseWins !== undefined ? { defenseWins: apiPlayer.defenseWins } : {}),
    ...(apiPlayer.donations !== undefined ? { donations: apiPlayer.donations } : {}),
    ...(apiPlayer.donationsReceived !== undefined ? { donationsReceived: apiPlayer.donationsReceived } : {}),
    ...(apiPlayer.leagueTier
      ? {
          leagueTier: {
            id: apiPlayer.leagueTier.id,
            name: apiPlayer.leagueTier.name,
            iconUrl:
              apiPlayer.leagueTier.iconUrls?.large ??
              apiPlayer.leagueTier.iconUrls?.medium ??
              apiPlayer.leagueTier.iconUrls?.small ??
              apiPlayer.leagueTier.iconUrls?.tiny,
          },
        }
      : {}),
    ...(apiPlayer.league
      ? {
          league: {
            id: apiPlayer.league.id,
            name: apiPlayer.league.name,
            iconUrl: apiPlayer.league.iconUrls?.medium ?? apiPlayer.league.iconUrls?.small ?? apiPlayer.league.iconUrls?.tiny,
          },
        }
      : {}),
    ...(apiPlayer.builderBaseLeague
      ? {
          builderBaseLeague: {
            id: apiPlayer.builderBaseLeague.id,
            name: apiPlayer.builderBaseLeague.name,
            iconUrl: apiPlayer.builderBaseLeague.iconUrls?.medium ?? apiPlayer.builderBaseLeague.iconUrls?.small,
          },
        }
      : {}),
    ...(apiPlayer.legendStatistics?.legendTrophies !== undefined
      ? { legendTrophies: apiPlayer.legendStatistics.legendTrophies }
      : {}),
    ...(apiPlayer.legendStatistics?.currentSeason?.rank !== undefined
      ? { legendCurrentSeasonRank: apiPlayer.legendStatistics.currentSeason.rank }
      : {}),
    ...(apiPlayer.legendStatistics?.currentSeason?.trophies !== undefined
      ? { legendCurrentSeasonTrophies: apiPlayer.legendStatistics.currentSeason.trophies }
      : {}),
    ...(apiPlayer.legendStatistics?.bestSeason?.trophies !== undefined
      ? { legendBestSeasonTrophies: apiPlayer.legendStatistics.bestSeason.trophies }
      : {}),
    ...(apiPlayer.clan
      ? {
          clan: {
            tag: normalizeTag(apiPlayer.clan.tag) ?? apiPlayer.clan.tag,
            name: apiPlayer.clan.name,
            clanLevel: apiPlayer.clan.clanLevel,
            badgeUrl: apiPlayer.clan.badgeUrls?.medium ?? apiPlayer.clan.badgeUrls?.small ?? apiPlayer.clan.badgeUrls?.large,
            role: apiPlayer.role,
          },
        }
      : {}),
    equippedGear,
    activeSuperTroops,
  };

  const tag = village.tag ?? normalizeTag(apiPlayer.tag) ?? undefined;
  const next: Village = {
    ...village,
    ...(tag ? { tag } : {}),
    name: village.name && village.name.trim() ? village.name : apiPlayer.name,
    townHall,
    ...(builderHall ? { builderHall } : {}),
    groups: compactGroups(groups, upgrades),
    upgrades,
    history: [...village.history, ...history].slice(-HISTORY_LIMIT),
    playerProfile,
    lastApiSyncAt: now,
  };
  delete next.lastApiError;

  return {
    village: next,
    summary: {
      updatedItems: changed.size,
      confirmedUpgrades,
      staleUpgrades,
      unmatchedApiNames: [...unmatched],
    },
  };
}
