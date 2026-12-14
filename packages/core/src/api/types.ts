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

export interface ApiPlayerPayload {
  tag: string;
  name: string;
  townHallLevel: number;
  townHallWeaponLevel?: number;
  builderHallLevel?: number;
  expLevel?: number;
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
    } as ApiPlayerItem);
  }
  return out;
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
    heroes: toItems(raw.heroes),
    troops: toItems(raw.troops),
    spells: toItems(raw.spells),
    heroEquipment: toItems(raw.heroEquipment),
  };
}
