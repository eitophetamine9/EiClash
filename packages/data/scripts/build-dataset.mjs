#!/usr/bin/env node
/**
 * EiClashTracker dataset generator.
 *
 * Converts the community-maintained coc.py static data (MIT, extracted from the
 * game's asset CSVs) into EiClashTracker's normalised, versioned upgrade dataset.
 *
 *   node packages/data/scripts/build-dataset.mjs [--source path/to/static_data.json]
 *
 * Outputs (committed to git):
 *   packages/data/upgrades.json  – costs/times/required halls per item & level
 *   packages/data/id-map.json    – export data ID -> name/category/village
 *
 * Normalised semantics (IMPORTANT – the core library relies on this):
 *   levels[i].cost / .time  = cost & time to REACH that level from the previous one
 *   levels[i].hall          = Town Hall (home) or Builder Hall (builder base) required
 *                             to REACH that level
 *
 * Upgrading for a new patch: see packages/data/README.md.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(here, '..');

const SOURCE_META = {
  name: 'ClashKingAssets static_data.json',
  url: 'https://github.com/ClashKingInc/ClashKingAssets/blob/6da8ce864a/assets/static_data.json',
  repository: 'https://github.com/ClashKingInc/ClashKingAssets',
  commit: '6da8ce864a',
  commitDate: '2026-11-17',
  license: 'Community',
  notes:
    'Community game-data extract maintained by ClashKingAssets. Supercell does not publish upgrade costs/times. ' +
    'Regenerate with `npm run dataset:build` after each Clash of Clans balance patch.',
};

const args = process.argv.slice(2);
const srcIdx = args.indexOf('--source');
const sourcePath = srcIdx >= 0 ? resolve(args[srcIdx + 1]) : join(dataDir, 'sources', 'clashking', 'static_data.json');
if (!existsSync(sourcePath)) {
  console.error(`Source file not found: ${sourcePath}`);
  process.exit(1);
}
const src = JSON.parse(readFileSync(sourcePath, 'utf8'));

const ORE_NAMES = { shiny_ore: 'Shiny Ore', glowy_ore: 'Glowy Ore', starry_ore: 'Starry Ore' };
const villageOf = (o) => (o.village === 'builderBase' ? 'builderBase' : 'home');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const costOf = (resource, amount) => (num(amount) > 0 ? { [resource]: num(amount) } : {});

const items = {};
const idMap = {};
const warnings = [];

function addId(id, name, category, village) {
  idMap[String(id)] = { name, category, village };
}

// ---------- Buildings / walls / traps (reach semantics already) ----------
function buildingCategory(b) {
  if (b.type === 'Wall') return 'wall';
  if (b.type === 'Town Hall') return 'townhall';
  return 'building';
}

for (const b of src.buildings) {
  const village = villageOf(b);
  const category = buildingCategory(b);
  addId(b._id, b.name, category, village);
  const levels = [];
  let supercharge;
  let merge;
  for (const l of b.levels) {
    const entry = {
      level: l.level,
      cost: costOf(b.upgrade_resource, l.build_cost),
      time: num(l.build_time),
      hall: l.required_townhall ?? null,
    };
    if (l.alt_upgrade_resource) entry.altResource = l.alt_upgrade_resource;
    levels.push(entry);
    if (l.supercharge) {
      supercharge = {
        resource: l.supercharge.upgrade_resource,
        // ASSUMPTION: supercharging becomes available at the hall that unlocks the level it is attached to.
        baseLevel: l.level,
        hall: l.required_townhall ?? null,
        levels: l.supercharge.levels.map((s) => ({
          level: s.level,
          cost: costOf(l.supercharge.upgrade_resource, s.build_cost),
          time: num(s.build_time),
        })),
      };
    }
    if (l.merge_requirement && category !== 'townhall') {
      merge = { atLevel: l.level, consumes: l.merge_requirement.map((m) => ({ id: m._id, level: m.level, gearedUp: !!m.geared_up })) };
    }
  }
  const item = {
    id: b._id,
    name: b.name,
    category,
    village,
    queue: 'builder',
    resource: b.upgrade_resource,
    superchargeable: !!b.superchargeable,
    levels,
  };
  if (supercharge) item.supercharge = supercharge;
  if (merge) item.merge = merge;
  if (b.gear_up) item.gearUp = { levelRequired: b.gear_up.level_required, resource: b.gear_up.resource, builderBaseBuildingId: b.gear_up.building_id };
  if (b.upgrade_resource === 'Gems') {
    item.excludeFromTotals = true;
    item.excludeReason = 'Upgraded with gems';
  }
  if (b.seasonal_defenses) {
    item.excludeFromTotals = true;
    item.excludeReason = 'Crafting Station modules are not tracked yet';
  }
  items[b._id] = item;
}

for (const t of src.traps) {
  const village = villageOf(t);
  addId(t._id, t.name, 'trap', village);
  items[t._id] = {
    id: t._id,
    name: t.name,
    category: 'trap',
    village,
    queue: 'builder',
    resource: t.upgrade_resource,
    superchargeable: false,
    levels: t.levels.map((l) => ({ level: l.level, cost: costOf(t.upgrade_resource, l.build_cost), time: num(l.build_time), hall: l.required_townhall ?? null })),
  };
}

// ---------- Characters (row L = cost to go L -> L+1; shift to reach semantics) ----------
function shiftLevels(rows, resource, { timeKey = 'upgrade_time', costKey = 'upgrade_cost' } = {}) {
  const sorted = [...rows].sort((a, b) => a.level - b.level);
  return sorted.map((row, i) => {
    const prev = i > 0 ? sorted[i - 1] : null;
    let cost = {};
    if (prev) {
      const c = prev[costKey];
      if (c && typeof c === 'object') {
        for (const [k, v] of Object.entries(c)) if (num(v) > 0) cost[ORE_NAMES[k] ?? k] = num(v);
      } else cost = costOf(resource, c);
    }
    return { level: row.level, cost, time: prev ? num(prev[timeKey]) : 0, hall: row.required_townhall ?? null };
  });
}

for (const t of src.troops) {
  const village = villageOf(t);
  const category = t.production_building === 'Workshop' ? 'siege' : 'troop';
  addId(t._id, t.name, category, village);
  const item = {
    id: t._id,
    name: t.name,
    category,
    village,
    queue: 'lab',
    resource: t.upgrade_resource,
    superchargeable: false,
    levels: shiftLevels(t.levels, t.upgrade_resource),
  };
  if (t.super_troop) {
    item.excludeFromTotals = true;
    item.excludeReason = 'Super troop (boosted, not researched)';
  } else if (t.is_seasonal) {
    item.excludeFromTotals = true;
    item.excludeReason = 'Seasonal/event troop';
  }
  items[t._id] = item;
}

for (const s of src.spells) {
  addId(s._id, s.name, 'spell', 'home');
  const item = { id: s._id, name: s.name, category: 'spell', village: 'home', queue: 'lab', resource: s.upgrade_resource, superchargeable: false, levels: shiftLevels(s.levels, s.upgrade_resource) };
  if (s.is_seasonal) {
    item.excludeFromTotals = true;
    item.excludeReason = 'Seasonal/event spell';
  }
  items[s._id] = item;
}

for (const h of src.heroes) {
  const village = villageOf(h);
  addId(h._id, h.name, 'hero', village);
  items[h._id] = { id: h._id, name: h.name, category: 'hero', village, queue: 'builder', resource: h.upgrade_resource, superchargeable: false, levels: shiftLevels(h.levels, h.upgrade_resource) };
}

for (const p of src.pets) {
  addId(p._id, p.name, 'pet', 'home');
  items[p._id] = { id: p._id, name: p.name, category: 'pet', village: 'home', queue: 'pet', resource: p.upgrade_resource, superchargeable: false, levels: shiftLevels(p.levels, p.upgrade_resource) };
}

for (const e of src.equipment) {
  addId(e._id, e.name, 'equipment', 'home');
  items[e._id] = {
    id: e._id,
    name: e.name,
    category: 'equipment',
    village: 'home',
    queue: 'blacksmith',
    resource: 'Ore',
    superchargeable: false,
    hero: e.hero,
    rarity: e.rarity,
    levels: shiftLevels(e.levels, 'Ore').map((l) => ({ ...l, time: 0 })),
  };
}

for (const g of src.guardians ?? []) {
  addId(g._id, g.name, 'guardian', 'home');
  items[g._id] = {
    id: g._id, name: g.name, category: 'guardian', village: 'home', queue: 'builder', resource: g.upgrade_resource, superchargeable: false,
    levels: shiftLevels(g.levels, g.upgrade_resource), excludeFromTotals: true, excludeReason: 'Guardians are not tracked yet',
  };
}

for (const h of src.helpers ?? []) {
  addId(h._id, h.name, 'helper', 'home');
  const sorted = [...(h.levels ?? [])].sort((a, b) => a.level - b.level);
  items[h._id] = {
    id: h._id,
    name: h.name,
    category: 'helper',
    village: 'home',
    queue: 'none',
    resource: h.upgrade_resource ?? 'Gems',
    superchargeable: false,
    levels: sorted.map((l) => {
      const entry = {
        level: l.level,
        cost: costOf(h.upgrade_resource ?? 'Gems', l.upgrade_cost),
        time: 0,
        hall: l.required_townhall ?? null,
      };
      if (typeof l.boost_time_seconds === 'number' && l.boost_time_seconds > 0) {
        entry.boostTimeSec = l.boost_time_seconds;
      }
      if (typeof l.boost_multiplier === 'number' && l.boost_multiplier > 0) {
        entry.boostMultiplier = l.boost_multiplier;
      }
      return entry;
    }),
    excludeFromTotals: true,
    excludeReason: 'Upgraded with gems',
  };
}

// ---------- Unlock hall for lab/hero/pet/equipment items ----------
// Resolved from production_building + production_building_level -> that building's required hall.
const sourceByCat = { troops: src.troops, spells: src.spells, heroes: src.heroes, pets: src.pets, equipment: src.equipment };
for (const list of Object.values(sourceByCat)) {
  for (const o of list) {
    const item = items[o._id];
    if (!item || !o.production_building) continue;
    const v = item.village;
    const pb = src.buildings.find((b) => b.name === o.production_building && villageOf(b) === v)
      ?? src.buildings.find((b) => b.name === o.production_building);
    const lvl = pb?.levels.find((l) => l.level === (o.production_building_level ?? 1));
    if (pb && lvl) {
      item.unlock = { buildingId: pb._id, buildingLevel: lvl.level, hall: lvl.required_townhall ?? null };
    } else if (!item.excludeFromTotals) {
      warnings.push(`${o.name}: could not resolve unlock building "${o.production_building}" L${o.production_building_level}`);
    }
  }
}

// ---------- Halls: unlock counts, merges into hall, weapons ----------
function hallTable(hallId) {
  const hall = src.buildings.find((b) => b._id === hallId);
  const out = {};
  for (const l of hall.levels) {
    const unlocks = {};
    for (const u of l.unlocks ?? []) unlocks[u._id] = (unlocks[u._id] ?? 0) + num(u.quantity);
    const entry = { unlocks };
    if (l.merge_requirement) entry.mergeConsumes = l.merge_requirement.map((m) => ({ id: m._id, level: m.level, gearedUp: !!m.geared_up }));
    if (l.weapon) {
      entry.weapon = {
        name: l.weapon.name,
        resource: l.weapon.upgrade_resource,
        levels: l.weapon.levels.map((w) => ({ level: w.level, cost: costOf(l.weapon.upgrade_resource, w.build_cost), time: num(w.build_time) })),
      };
    }
    out[l.level] = entry;
  }
  return out;
}

const halls = { home: hallTable(1000001), builderBase: hallTable(1000034) };

// ---------- sanity checks ----------
for (const it of Object.values(items)) {
  for (const l of it.levels) {
    if (l.level > 1 && Object.keys(l.cost).length === 0 && l.time === 0 && !it.excludeFromTotals && it.category !== 'equipment') {
      warnings.push(`${it.name} (${it.id}) level ${l.level}: zero cost and zero time`);
    }
  }
}

const dataset = {
  schemaVersion: 1,
  datasetVersion: `${SOURCE_META.commitDate}+clashking.${SOURCE_META.commit.slice(0, 7)}`,
  generatedAt: new Date().toISOString(),
  source: SOURCE_META,
  semantics: {
    cost: 'Resources needed to REACH this level from the previous level',
    time: 'Seconds needed to REACH this level from the previous level (before discounts)',
    hall: 'Town Hall (home) / Builder Hall (builderBase) level required to REACH this level',
  },
  maxHall: { home: Math.max(...Object.keys(halls.home).map(Number)), builderBase: Math.max(...Object.keys(halls.builderBase).map(Number)) },
  /** Explicit list of values that are placeholders (none from this generator; manual overrides may add some). */
  placeholders: [],
  items,
  halls,
};

writeFileSync(join(dataDir, 'upgrades.json'), JSON.stringify(dataset));
writeFileSync(
  join(dataDir, 'id-map.json'),
  JSON.stringify({ schemaVersion: 1, datasetVersion: dataset.datasetVersion, source: SOURCE_META.url, ids: idMap }, null, 1),
);

// ---------- Combat stats & tile footprints for Base Builder & Attack Simulator ----------
const toTiles = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Number((v / 100).toFixed(2)) : 0);
const combatItems = {};

for (const b of src.buildings) {
  const village = villageOf(b);
  const category = buildingCategory(b);
  const width = typeof b.width === 'number' && b.width > 0 ? b.width : category === 'wall' ? 1 : 3;
  const levels = {};
  for (const l of b.levels ?? []) {
    const weaponLvls = l.weapon?.levels ?? [];
    const maxWeapon = weaponLvls[weaponLvls.length - 1];
    const dps = num(l.dps) || num(maxWeapon?.dps) || (l.damage && l.attack_speed ? Math.round((l.damage * 1000) / l.attack_speed) : 0);
    const range = toTiles(l.attack_range) || toTiles(maxWeapon?.attack_range);
    const minRange = toTiles(l.min_range);
    levels[String(l.level)] = {
      hp: num(l.hitpoints),
      dps,
      damage: num(l.damage) || num(maxWeapon?.damage),
      attackSpeedMs: num(l.attack_speed) || num(maxWeapon?.attack_speed),
      range,
      ...(minRange > 0 ? { minRange } : {}),
    };
  }
  const hasWeapon = (b.levels ?? []).some((l) => Boolean(l.weapon));
  combatItems[String(b._id)] = {
    id: b._id,
    name: b.name,
    category,
    village,
    type: b.type ?? 'Other',
    width,
    airTargeting: Boolean(b.is_air_targeting) || hasWeapon,
    groundTargeting: Boolean(b.is_ground_targeting) || hasWeapon,
    levels,
  };
}

for (const t of src.traps) {
  const village = villageOf(t);
  const width = typeof t.width === 'number' && t.width > 0 ? t.width : 1;
  const triggerRadius = toTiles(t.trigger_radius);
  const damageRadius = toTiles(t.damage_radius) || (t.name === 'Giant Bomb' ? 3.5 : triggerRadius);
  const levels = {};
  for (const l of t.levels ?? []) {
    levels[String(l.level)] = {
      hp: 0,
      dps: 0,
      damage: num(l.damage),
      attackSpeedMs: 0,
      range: triggerRadius,
    };
  }
  combatItems[String(t._id)] = {
    id: t._id,
    name: t.name,
    category: 'trap',
    village,
    type: 'Trap',
    width,
    airTargeting: Boolean(t.air_trigger),
    groundTargeting: Boolean(t.ground_trigger),
    triggerRadius,
    damageRadius,
    levels,
  };
}

const combatDataset = {
  schemaVersion: 1,
  datasetVersion: dataset.datasetVersion,
  source: SOURCE_META.url,
  items: combatItems,
};
writeFileSync(join(dataDir, 'combat.json'), JSON.stringify(combatDataset));
console.log(`Wrote ${Object.keys(items).length} items, ${Object.keys(idMap).length} ids, ${Object.keys(combatItems).length} combat profiles. Dataset ${dataset.datasetVersion}`);
if (warnings.length) {
  console.log(`${warnings.length} sanity warnings (zero cost & time):`);
  for (const w of warnings.slice(0, 40)) console.log('  - ' + w);
}
