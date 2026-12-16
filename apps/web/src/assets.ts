import type { Category, DatasetItem, VillageType } from '@eiclashtracker/core';

export const ASSETS_BASE_URL = 'https://assets.clashk.ing';
export const HEALER_ICON_URL = `${ASSETS_BASE_URL}/troops/healer_squad/icon.webp`;
export const NIGHT_WITCH_ICON_URL = `${ASSETS_BASE_URL}/troops/night_witch/icon.webp`;
export const BRAND_ICON_URL = HEALER_ICON_URL;

/**
 * Explicit slug overrides for tricky or alias Clash of Clans item names.
 * Verified against https://assets.clashk.ing/manifest.json.
 */
export const SLUG_OVERRIDES: Record<string, string> = {
  'P.E.K.K.A': 'pekka',
  'Power P.E.K.K.A': 'power_pekka',
  'L.A.S.S.I': 'lassi',
  'M.E.C.H.A': 'mecha',
  'C.O.O.K.I.E': 'cookie',
  'K.A.N.E': 'kane',
  'X-Bow': 'x-bow',
  "Builder's Hut": "builder's_hut",
  "B.O.B's Hut": "bob's_hut",
  'B.O.B Control': 'bob_control',
  "O.T.T.O's Outpost": "otto's_outpost",
  "Master Builder's Hut": 'botos_shack',
  'Multi-Archer Tower': 'multi-archer_tower',
  'Multi-Gear Tower': 'multi-gear_tower',
  'Mini-Warden': 'grand_warden',
  "Santa's Surprise": "santa's_surprise",
  "Builder's Apprentice": "builder's_apprentice",
};

/**
 * Maximum available level sprites per home-village building/trap slug
 * verified against https://assets.clashk.ing/manifest.json.
 */
export const HOME_BUILDING_MAX_LEVEL: Record<string, number> = {
  air_defense: 17,
  air_sweeper: 7,
  archer_tower: 21,
  army_camp: 14,
  barracks: 19,
  blacksmith: 10,
  "bob's_hut": 1,
  bomb_tower: 13,
  "builder's_hut": 9,
  cannon: 21,
  clan_castle: 15,
  crafting_station: 1,
  dark_barracks: 13,
  dark_elixir_drill: 12,
  dark_elixir_storage: 14,
  dark_spell_factory: 8,
  eagle_artillery: 7,
  elixir_collector: 18,
  elixir_storage: 20,
  firecracker_tower: 2,
  firespitter: 3,
  gold_mine: 18,
  gold_storage: 20,
  guardian_shrine: 1,
  helper_hut: 1,
  hero_hall: 13,
  hidden_tesla: 18,
  inferno_tower: 12,
  laboratory: 17,
  monolith: 5,
  mortar: 18,
  'multi-archer_tower': 5,
  'multi-gear_tower': 4,
  pet_house: 12,
  revenge_tower: 2,
  ricochet_cannon: 5,
  scattershot: 7,
  sour_elixir_cauldron: 1,
  spell_factory: 10,
  spell_tower: 4,
  spiky_tower: 2,
  squad_barracks: 12,
  super_wizard_tower: 2,
  town_hall: 19,
  wall: 20,
  wizard_tower: 17,
  workshop: 9,
  'x-bow': 14,
};

export const HOME_TRAP_MAX_LEVEL: Record<string, number> = {
  air_bomb: 14,
  bomb: 14,
  giant_bomb: 12,
  giga_bomb: 4,
  seeking_air_mine: 8,
  skeleton_trap: 6,
  spring_trap: 14,
  tornado_trap: 3,
};

/**
 * Maximum available level sprites per Builder Base building/trap slug
 * verified against https://assets.clashk.ing/manifest.json.
 */
export const BUILDER_BUILDING_MAX_LEVEL: Record<string, number> = {
  air_bombs: 10,
  archer_tower: 10,
  army_camp: 1,
  battle_copter: 1,
  battle_machine: 1,
  bob_control: 5,
  botos_shack: 1,
  builder_barracks: 12,
  builder_hall: 10,
  cannon: 10,
  clock_tower: 10,
  crusher: 10,
  double_cannon: 10,
  elixir_collector: 10,
  elixir_storage: 10,
  firecrackers: 10,
  gem_mine: 10,
  giant_cannon: 10,
  gold_mine: 10,
  gold_storage: 10,
  guard_post: 10,
  healing_hut: 6,
  hidden_tesla: 10,
  lava_launcher: 10,
  mega_tesla: 10,
  multi_mortar: 10,
  "otto's_outpost": 10,
  reinforcement_camp: 1,
  roaster: 10,
  star_laboratory: 10,
  wall: 10,
  'x-bow': 5,
};

export const BUILDER_TRAP_MAX_LEVEL: Record<string, number> = {
  mega_mine: 10,
  mine: 10,
  push_trap: 10,
  spring_trap: 5,
};

/**
 * Resource name -> ClashKing resource WebP filename stem.
 */
export const RESOURCE_SLUGS: Record<string, string> = {
  Gold: 'gold',
  Elixir: 'elixir',
  'Dark Elixir': 'dark_elixir',
  'Shiny Ore': 'shiny_ore',
  'Glowy Ore': 'glowy_ore',
  'Starry Ore': 'starry_ore',
  'Builder Gold': 'builder_gold',
  'Builder Elixir': 'builder_elixir',
  Gems: 'gems',
  'Capital Gold': 'capital_gold',
};

/**
 * Representative game sprites for each category strip pill.
 */
export const CATEGORY_ICON_URLS: Partial<Record<Category, string>> = {
  building: `${ASSETS_BASE_URL}/buildings/home-village/cannon/level_16.webp`,
  trap: `${ASSETS_BASE_URL}/traps/home-village/giant_bomb/level_8.webp`,
  wall: `${ASSETS_BASE_URL}/buildings/home-village/wall/level_15.webp`,
  hero: `${ASSETS_BASE_URL}/heroes/barbarian_king/icon.webp`,
  troop: `${ASSETS_BASE_URL}/troops/pekka/icon.webp`,
  spell: `${ASSETS_BASE_URL}/spells/rage_spell.webp`,
  siege: `${ASSETS_BASE_URL}/troops/wall_wrecker/icon.webp`,
  pet: `${ASSETS_BASE_URL}/pets/lassi/icon.webp`,
  equipment: `${ASSETS_BASE_URL}/equipment/giant_gauntlet.webp`,
};

export const BUILDER_CATEGORY_ICON_URLS: Partial<Record<Category, string>> = {
  building: `${ASSETS_BASE_URL}/buildings/builder-base/double_cannon/level_10.webp`,
  trap: `${ASSETS_BASE_URL}/traps/builder-base/mega_mine/level_10.webp`,
  wall: `${ASSETS_BASE_URL}/buildings/builder-base/wall/level_10.webp`,
  hero: `${ASSETS_BASE_URL}/heroes/battle_machine/icon.webp`,
  troop: `${ASSETS_BASE_URL}/troops/night_witch/icon.webp`,
};

/**
 * Convert an in-game item name to ClashKing's canonical asset slug.
 * ClashKing keeps hyphens and apostrophes, drops periods, and converts spaces to underscores.
 */
export function toAssetSlug(name: string): string {
  const trimmed = name.trim();
  const override = SLUG_OVERRIDES[trimmed];
  if (override) return override;
  return trimmed
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/\s+/g, '_');
}

/**
 * Clamp a requested building/trap level into the available asset range [1, max].
 */
export function clampAssetLevel(level: number | undefined, maxLevel: number): number {
  const raw = typeof level === 'number' && Number.isFinite(level) ? Math.floor(level) : 1;
  if (raw < 1) return 1;
  if (raw > maxLevel) return maxLevel;
  return raw;
}

/**
 * URL for a Home Village Town Hall sprite at the given level.
 */
export function getTownHallAssetUrl(level: number): string {
  const clamped = clampAssetLevel(level, HOME_BUILDING_MAX_LEVEL.town_hall ?? 19);
  return `${ASSETS_BASE_URL}/buildings/home-village/town_hall/level_${clamped}.webp`;
}

/**
 * URL for a Builder Base Builder Hall sprite at the given level.
 */
export function getBuilderHallAssetUrl(level: number): string {
  const clamped = clampAssetLevel(level, BUILDER_BUILDING_MAX_LEVEL.builder_hall ?? 10);
  return `${ASSETS_BASE_URL}/buildings/builder-base/builder_hall/level_${clamped}.webp`;
}

/**
 * URL for a Clash of Clans resource icon (Gold, Elixir, Dark Elixir, Ores, etc.).
 */
export function getResourceAssetUrl(resource: string): string | null {
  const slug = RESOURCE_SLUGS[resource];
  if (!slug) return null;
  return `${ASSETS_BASE_URL}/resources/${slug}.webp`;
}

/**
 * URL for a Clash of Clans Magic Item icon (Books, Hammers, Potions, Runes, Wall Rings).
 */
export function getMagicItemAssetUrl(slug: string): string {
  return `${ASSETS_BASE_URL}/magic_items/${slug}.webp`;
}

export interface ItemAssetOptions {
  /** Desired level for buildings, walls, and traps (automatically clamped). */
  level?: number;
  /** Hero/troop/pet artwork style: square icon vs portrait. */
  variant?: 'icon' | 'portrait';
}

/**
 * Resolve the verified ClashKing WebP URL for any dataset item.
 */
export function getItemAssetUrl(
  item: Pick<DatasetItem, 'name' | 'category' | 'village'>,
  options: ItemAssetOptions = {},
): string | null {
  const slug = toAssetSlug(item.name);
  const villageDir = item.village === 'builderBase' ? 'builder-base' : 'home-village';

  switch (item.category) {
    case 'townhall':
      return item.village === 'builderBase'
        ? getBuilderHallAssetUrl(options.level ?? 1)
        : getTownHallAssetUrl(options.level ?? 1);

    case 'building':
    case 'wall': {
      if (item.village === 'builderBase' && slug === 'builder_hall') {
        return getBuilderHallAssetUrl(options.level ?? 1);
      }
      const maxLvl =
        item.village === 'home'
          ? (HOME_BUILDING_MAX_LEVEL[slug] ?? 1)
          : (BUILDER_BUILDING_MAX_LEVEL[slug] ?? 10);
      const lvl = clampAssetLevel(options.level, maxLvl);
      return `${ASSETS_BASE_URL}/buildings/${villageDir}/${slug}/level_${lvl}.webp`;
    }

    case 'trap': {
      const maxLvl =
        item.village === 'home'
          ? (HOME_TRAP_MAX_LEVEL[slug] ?? 1)
          : (BUILDER_TRAP_MAX_LEVEL[slug] ?? 10);
      const lvl = clampAssetLevel(options.level, maxLvl);
      return `${ASSETS_BASE_URL}/traps/${villageDir}/${slug}/level_${lvl}.webp`;
    }

    case 'hero': {
      const variant = options.variant === 'portrait' ? 'portrait' : 'icon';
      return `${ASSETS_BASE_URL}/heroes/${slug}/${variant}.webp`;
    }

    case 'troop':
    case 'siege': {
      const variant = options.variant === 'portrait' ? 'portrait' : 'icon';
      return `${ASSETS_BASE_URL}/troops/${slug}/${variant}.webp`;
    }

    case 'spell':
      return `${ASSETS_BASE_URL}/spells/${slug}.webp`;

    case 'pet': {
      const variant = options.variant === 'portrait' ? 'portrait' : 'icon';
      return `${ASSETS_BASE_URL}/pets/${slug}/${variant}.webp`;
    }

    case 'equipment':
      return `${ASSETS_BASE_URL}/equipment/${slug}.webp`;

    case 'helper':
      return `${ASSETS_BASE_URL}/helpers/${slug}.webp`;

    case 'guardian':
      return `${ASSETS_BASE_URL}/guardians/${slug}/icon.webp`;

    default:
      return null;
  }
}

/**
 * Convenience helper for resolving an asset directly from category + name.
 */
export function getAssetUrlByName(
  category: Category,
  name: string,
  options: ItemAssetOptions & { village?: VillageType } = {},
): string | null {
  return getItemAssetUrl(
    { name, category, village: options.village ?? 'home' },
    options,
  );
}
