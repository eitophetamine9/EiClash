import type {
  ActiveUpgrade,
  Category,
  Dataset,
  HelperAssignments,
  IdMap,
  ItemGroup,
  RawExportEntry,
  UnknownId,
  UpgradeKind,
  Village,
  VillageType,
} from '../types';
import { BUILDER_HALL_ID, TOWN_HALL_ID, absoluteMaxLevel, getItem, getLevel } from '../dataset';
import { makeId, normalizeTag } from '../util';

/**
 * ASSUMPTION A5 (docs/ASSUMPTIONS.md): while an upgrade is running, the export's `lvl` is the
 * CURRENT level and the upgrade goes to lvl + 1. Flip this if that turns out to be wrong.
 */
export const EXPORT_LVL_IS_CURRENT = true;

/** Maximum age of the export's own `timestamp` that we trust as timer base. */
export const MAX_EXPORT_TIMESTAMP_AGE_MS = 7 * 24 * 3600 * 1000;

interface SectionSpec {
  village: VillageType;
  categories: Category[];
}

const BASE_SECTIONS: Record<string, Category[]> = {
  buildings: ['townhall', 'building', 'wall'],
  traps: ['trap'],
  units: ['troop', 'siege'],
  siege_machines: ['siege', 'troop'],
  spells: ['spell'],
  heroes: ['hero'],
  pets: ['pet'],
  equipment: ['equipment'],
  helpers: ['helper'],
  guardians: ['guardian'],
};

/** Sections we know exist but deliberately don't track. */
const IGNORED_SECTIONS = new Set(['decos', 'obstacles', 'skins', 'sceneries', 'house_parts', 'boosts', 'tag', 'timestamp', 'name']);

function sectionSpec(key: string): SectionSpec | null {
  if (BASE_SECTIONS[key]) return { village: 'home', categories: BASE_SECTIONS[key]! };
  if (key.endsWith('2')) {
    const base = key.slice(0, -1);
    if (BASE_SECTIONS[base]) return { village: 'builderBase', categories: BASE_SECTIONS[base]! };
  }
  return null;
}

export interface ParseError {
  path: string;
  message: string;
}

export interface ParseOptions {
  dataset: Dataset;
  idMap: IdMap;
  /** Import time, epoch ms. */
  now: number;
  /** Village id to use when the export carries no tag (e.g. re-importing into the active village). */
  fallbackVillageId?: string;
}

export type ParseResult =
  | { ok: true; village: Village; warnings: string[] }
  | { ok: false; errors: ParseError[] };

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isNonNegNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** Choose the moment export timers were measured from (assumption A7). */
export function chooseTimerBase(now: number, exportTimestamp?: number): number {
  if (exportTimestamp && exportTimestamp <= now + 60_000 && now - exportTimestamp <= MAX_EXPORT_TIMESTAMP_AGE_MS) {
    return exportTimestamp;
  }
  return now;
}

function describeJsonError(err: unknown, text: string): string {
  const msg = err instanceof Error ? err.message : String(err);
  const m = /position (\d+)/i.exec(msg);
  if (m) {
    const pos = Number(m[1]);
    const before = text.slice(0, pos);
    const line = before.split('\n').length;
    const col = pos - before.lastIndexOf('\n');
    return `Invalid JSON at line ${line}, column ${col}: ${msg}`;
  }
  return `Invalid JSON: ${msg}`;
}

/**
 * Parse and validate an in-game village export (Settings → More Settings → Export village data).
 * Never throws; returns structured errors for malformed input.
 */
export function parseExport(text: string, opts: ParseOptions): ParseResult {
  const errors: ParseError[] = [];
  const warnings: string[] = [];
  const trimmed = (text ?? '').trim();
  if (!trimmed) return { ok: false, errors: [{ path: '$', message: 'The export is empty. Paste the text copied from the game.' }] };

  let raw: unknown;
  try {
    raw = JSON.parse(trimmed);
  } catch (e) {
    const hint = trimmed.startsWith('{') ? ' Make sure you copied the complete text (it may have been cut off).' : ' The export should start with "{".';
    return { ok: false, errors: [{ path: '$', message: describeJsonError(e, trimmed) + hint }] };
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, errors: [{ path: '$', message: 'Expected a JSON object (the export starts with "{").' }] };
  }
  const obj = raw as Record<string, unknown>;

  if (!('buildings' in obj)) {
    return {
      ok: false,
      errors: [{ path: '$.buildings', message: 'No "buildings" section found. This does not look like a Clash of Clans village export.' }],
    };
  }

  // ---------- structural validation ----------
  const sections: { key: string; spec: SectionSpec; entries: RawExportEntry[] }[] = [];
  const ignored: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const spec = sectionSpec(key);
    if (!spec) {
      if (!IGNORED_SECTIONS.has(key) && !IGNORED_SECTIONS.has(key.replace(/2$/, ''))) ignored.push(key);
      continue;
    }
    if (!Array.isArray(value)) {
      errors.push({ path: `$.${key}`, message: `"${key}" should be a list but is ${value === null ? 'null' : typeof value}.` });
      continue;
    }
    const entries: RawExportEntry[] = [];
    value.forEach((e, i) => {
      const p = `$.${key}[${i}]`;
      if (typeof e !== 'object' || e === null || Array.isArray(e)) {
        errors.push({ path: p, message: 'Entry should be an object like {"data": 1000001, "lvl": 10}.' });
        return;
      }
      const entry = e as RawExportEntry;
      if (!isInt(entry.data) || entry.data <= 0) errors.push({ path: `${p}.data`, message: `"data" must be a positive integer id (got ${JSON.stringify(entry.data)}).` });
      if (entry.lvl !== undefined && (!isInt(entry.lvl) || entry.lvl < 0)) errors.push({ path: `${p}.lvl`, message: `"lvl" must be a non-negative integer (got ${JSON.stringify(entry.lvl)}).` });
      if (entry.cnt !== undefined && (!isInt(entry.cnt) || entry.cnt < 1)) errors.push({ path: `${p}.cnt`, message: `"cnt" must be a positive integer (got ${JSON.stringify(entry.cnt)}).` });
      if (entry.timer !== undefined && !isNonNegNumber(entry.timer)) errors.push({ path: `${p}.timer`, message: `"timer" must be a non-negative number of seconds (got ${JSON.stringify(entry.timer)}).` });
      if (entry.supercharge !== undefined && (!isInt(entry.supercharge) || entry.supercharge < 0)) errors.push({ path: `${p}.supercharge`, message: `"supercharge" must be a non-negative integer.` });
      if (entry.weapon !== undefined && (!isInt(entry.weapon) || entry.weapon < 0)) errors.push({ path: `${p}.weapon`, message: `"weapon" must be a non-negative integer.` });
      entries.push(entry);
    });
    sections.push({ key, spec, entries });
  }

  if (errors.length) return { ok: false, errors: errors.slice(0, 50) };

  const { dataset, idMap, now } = opts;

  // ---------- export metadata ----------
  let exportTimestamp: number | undefined;
  if (typeof obj.timestamp === 'number' && obj.timestamp > 0) {
    exportTimestamp = obj.timestamp > 1e12 ? obj.timestamp : obj.timestamp * 1000;
    if (exportTimestamp > now + 60_000) warnings.push('The export timestamp is in the future; using the import time for timers instead.');
    else if (now - exportTimestamp > MAX_EXPORT_TIMESTAMP_AGE_MS) warnings.push('The export is more than 7 days old; timers were measured from the import time and are probably wrong. Export a fresh copy.');
  }
  const timerBase = chooseTimerBase(now, exportTimestamp);
  const tag = typeof obj.tag === 'string' ? normalizeTag(obj.tag) : null;
  if (typeof obj.tag === 'string' && !tag) warnings.push(`The export tag "${obj.tag}" is not a valid player tag; it was ignored.`);
  const villageId = tag ?? opts.fallbackVillageId ?? makeId('local-');

  // ---------- entries -> groups / upgrades ----------
  const groups: ItemGroup[] = [];
  const upgrades: ActiveUpgrade[] = [];
  const helperAssignments: HelperAssignments = {};
  const unknownMap = new Map<string, UnknownId>();
  let townHall: number | null = null;
  let builderHall: number | null = null;
  let uidCounter = 0;
  const nextUid = () => `g${++uidCounter}`;

  for (const { key, spec, entries } of sections) {
    entries.forEach((entry) => {
      const id = entry.data;
      const mapped = idMap.ids[String(id)];
      const item = getItem(dataset, id);
      const lvl = entry.lvl ?? 0;
      const cnt = entry.cnt ?? 1;
      if (!mapped || !item) {
        const k = `${key}:${id}:${lvl}`;
        const u = unknownMap.get(k) ?? { section: key, id, level: entry.lvl, count: 0, hasTimer: false };
        u.count += cnt;
        u.hasTimer ||= entry.timer !== undefined;
        unknownMap.set(k, u);
        return;
      }
      if (!spec.categories.includes(item.category)) {
        warnings.push(`Id ${id} (${item.name}) appeared in "${key}", which normally holds ${spec.categories.join('/')}. Kept as ${item.category}.`);
      }
      if (item.village !== spec.village) {
        warnings.push(`Id ${id} (${item.name}) is a ${item.village} item but appeared in "${key}".`);
      }

      if (id === TOWN_HALL_ID) townHall = Math.max(townHall ?? 0, lvl);
      if (id === BUILDER_HALL_ID) builderHall = Math.max(builderHall ?? 0, lvl);

      const base: Omit<ItemGroup, 'uid' | 'count'> = {
        itemId: id,
        village: item.village,
        level: { value: lvl, source: 'export', at: timerBase },
      };
      if (entry.supercharge !== undefined) base.supercharge = { value: entry.supercharge, source: 'export', at: timerBase };
      if (entry.weapon !== undefined) base.weapon = { value: entry.weapon, source: 'export', at: timerBase };
      if (entry.gear_up) base.gearedUp = true;

      if (entry.timer === undefined) {
        groups.push({ ...base, uid: nextUid(), count: cnt });
        return;
      }

      // ---- active upgrade ----
      if (cnt > 1) {
        warnings.push(`${item.name}: an entry with a timer had cnt=${cnt}; assuming only one instance is upgrading.`);
        groups.push({ ...base, uid: nextUid(), count: cnt - 1 });
      }
      const group: ItemGroup = { ...base, uid: nextUid(), count: 1 };
      groups.push(group);
      const inferred = inferUpgrade(dataset, item.id, entry, lvl, warnings);
      const upgradeId = makeId('u-');
      const hasHelper = (entry.helper_timer !== undefined && entry.helper_timer > 0) || Boolean(entry.recurrent_helper);
      upgrades.push({
        id: upgradeId,
        groupUid: group.uid,
        itemId: id,
        village: item.village,
        kind: inferred.kind,
        fromLevel: inferred.fromLevel,
        toLevel: inferred.toLevel,
        endsAt: timerBase + Math.round(entry.timer * 1000),
        durationSec: inferred.durationSec,
        source: 'export',
        createdAt: now,
        status: 'in_progress',
        helperActive: hasHelper ? true : undefined,
        extraBuilder: entry.extra ? true : undefined,
        ambiguous: inferred.ambiguous,
      });
      if (hasHelper && item.village === 'home') {
        if (item.queue === 'builder' && !helperAssignments.builderApprenticeUpgradeId) {
          helperAssignments.builderApprenticeUpgradeId = upgradeId;
          helperAssignments.builderApprenticeRecurrent = Boolean(entry.recurrent_helper);
        } else if (item.queue === 'lab' && !helperAssignments.labAssistantUpgradeId) {
          helperAssignments.labAssistantUpgradeId = upgradeId;
          helperAssignments.labAssistantRecurrent = Boolean(entry.recurrent_helper);
        }
      }
    });
  }

  if (townHall === null) {
    return {
      ok: false,
      errors: [{ path: '$.buildings', message: 'No Town Hall (id 1000001) found in "buildings". This does not look like a complete village export.' }],
    };
  }

  if (ignored.length) warnings.push(`Ignored unrecognised sections: ${ignored.join(', ')}.`);
  const unknownIds = [...unknownMap.values()];
  if (unknownIds.length) warnings.push(`${unknownIds.length} unknown data id(s) were kept as-is (the dataset may be older than your game version).`);

  let boosts: Record<string, number> | undefined;
  if (obj.boosts && typeof obj.boosts === 'object' && !Array.isArray(obj.boosts)) {
    boosts = {};
    for (const [k, v] of Object.entries(obj.boosts as Record<string, unknown>)) if (typeof v === 'number') boosts[k] = v;
    if ((boosts.builder_boost ?? 0) > 0 || (boosts.builder_consumable ?? 0) > 0) warnings.push('A builder boost was active at export time; builder timers may finish earlier than shown.');
    if ((boosts.lab_boost ?? 0) > 0 || (boosts.lab_consumable ?? 0) > 0) warnings.push('A research boost was active at export time; lab timers may finish earlier than shown.');
    if ((boosts.clocktower_boost ?? 0) > 0) warnings.push('Clock Tower boost was active at export time (Builder Base timers).');
  }
  if (upgrades.some((u) => u.helperActive)) warnings.push('A helper (e.g. Builder\'s Apprentice / Lab Assistant) was boosting an upgrade; it may finish earlier than shown.');

  const hasHelperAssignments = Boolean(
    helperAssignments.builderApprenticeUpgradeId || helperAssignments.labAssistantUpgradeId,
  );

  const village: Village = {
    id: villageId,
    tag: tag ?? undefined,
    townHall: { value: townHall, source: 'export', at: timerBase },
    builderHall: builderHall !== null ? { value: builderHall, source: 'export', at: timerBase } : undefined,
    groups: compactGroups(groups, upgrades),
    upgrades,
    history: [{ at: now, action: 'import', source: 'export', detail: `Imported export (TH${townHall}, ${upgrades.length} active upgrades)` }],
    unknownIds,
    importedAt: now,
    exportTimestamp,
    timerBase,
    datasetVersion: dataset.datasetVersion,
    warnings,
    boosts,
    helperAssignments: hasHelperAssignments ? helperAssignments : undefined,
  };
  return { ok: true, village, warnings };
}

interface Inferred {
  kind: UpgradeKind;
  fromLevel: number;
  toLevel: number;
  durationSec?: number;
  ambiguous?: string;
}

/** Work out what a timer on an entry belongs to (assumptions A5, A8). */
export function inferUpgrade(ds: Dataset, itemId: number, entry: RawExportEntry, lvl: number, warnings: string[]): Inferred {
  const item = getItem(ds, itemId)!;
  const current = EXPORT_LVL_IS_CURRENT ? lvl : lvl - 1;
  const timer = entry.timer ?? 0;
  const absMax = absoluteMaxLevel(item);
  const levelStep = (): Inferred => ({ kind: 'level', fromLevel: current, toLevel: current + 1, durationSec: getLevel(item, current + 1)?.time });

  // Town Hall weapon
  if (item.category === 'townhall' && entry.weapon !== undefined) {
    const weapon = ds.halls[item.village][String(current)]?.weapon;
    const wl = entry.weapon;
    const wNext = weapon?.levels.find((l) => l.level === wl + 1);
    const thNext = getLevel(item, current + 1);
    const weaponFits = !!wNext && wNext.time >= timer;
    const thFits = !!thNext && thNext.time >= timer;
    if (weaponFits && !thFits) return { kind: 'weapon', fromLevel: wl, toLevel: wl + 1, durationSec: wNext!.time };
    if (thFits && !weaponFits) return levelStep();
    if (weaponFits && thFits) {
      return {
        kind: 'weapon',
        fromLevel: wl,
        toLevel: wl + 1,
        durationSec: wNext!.time,
        ambiguous: 'Timer could be the Town Hall or its weapon; assumed weapon.',
      };
    }
  }

  // Supercharge: only possible once at the absolute max level
  if (item.superchargeable && item.supercharge && current >= absMax) {
    const sc = entry.supercharge ?? 0;
    const next = item.supercharge.levels.find((l) => l.level === sc + 1);
    if (next) return { kind: 'supercharge', fromLevel: sc, toLevel: sc + 1, durationSec: next.time };
  }

  if (current + 1 > absMax) {
    warnings.push(`${item.name} is level ${current} (dataset max ${absMax}) but has a timer; the dataset may be outdated.`);
  } else {
    const d = getLevel(item, current + 1)?.time;
    if (d !== undefined && d > 0 && timer > d * 1.01 + 60) {
      warnings.push(`${item.name}: timer (${Math.round(timer)}s) is longer than the dataset's full upgrade time (${d}s). Check the dataset version or assumption A5.`);
    }
  }
  return levelStep();
}

/** Merge identical idle groups (same item/level/supercharge/gear) to keep storage small. */
export function compactGroups(groups: ItemGroup[], upgrades: Pick<ActiveUpgrade, 'groupUid' | 'status'>[]): ItemGroup[] {
  const busy = new Set(upgrades.filter((u) => u.status === 'in_progress').map((u) => u.groupUid));
  const out: ItemGroup[] = [];
  const index = new Map<string, ItemGroup>();
  for (const g of groups) {
    if (busy.has(g.uid)) {
      out.push(g);
      continue;
    }
    const key = `${g.itemId}|${g.village}|${g.level.value}|${g.supercharge?.value ?? ''}|${g.weapon?.value ?? ''}|${g.gearedUp ? 1 : 0}|${g.level.source}`;
    const existing = index.get(key);
    if (existing) {
      existing.count += g.count;
      if (g.level.at > existing.level.at) existing.level = g.level;
    } else {
      const copy = { ...g };
      index.set(key, copy);
      out.push(copy);
    }
  }
  return out;
}
