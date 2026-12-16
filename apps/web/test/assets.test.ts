import { describe, expect, it } from 'vitest';
import {
  ASSETS_BASE_URL,
  clampAssetLevel,
  getAssetUrlByName,
  getBuilderHallAssetUrl,
  getItemAssetUrl,
  getMagicItemAssetUrl,
  getResourceAssetUrl,
  getTownHallAssetUrl,
  toAssetSlug,
} from '../src/assets';
import { dataset } from '../src/data';

describe('ClashKing game assets resolver', () => {
  it('generates exact ClashKing slugs for tricky Clash of Clans names', () => {
    expect(toAssetSlug('P.E.K.K.A')).toBe('pekka');
    expect(toAssetSlug('L.A.S.S.I')).toBe('lassi');
    expect(toAssetSlug('X-Bow')).toBe('x-bow');
    expect(toAssetSlug("Builder's Hut")).toBe("builder's_hut");
    expect(toAssetSlug("B.O.B's Hut")).toBe("bob's_hut");
    expect(toAssetSlug('Multi-Archer Tower')).toBe('multi-archer_tower');
    expect(toAssetSlug('Multi-Gear Tower')).toBe('multi-gear_tower');
    expect(toAssetSlug('Mini-Warden')).toBe('grand_warden');
    expect(toAssetSlug('Town Hall')).toBe('town_hall');
    expect(toAssetSlug('Barbarian King')).toBe('barbarian_king');
    expect(toAssetSlug('Rage Spell')).toBe('rage_spell');
    expect(toAssetSlug('Giant Gauntlet')).toBe('giant_gauntlet');
    expect(toAssetSlug('Air Defense')).toBe('air_defense');
    expect(toAssetSlug('Wizard Tower')).toBe('wizard_tower');
  });

  it('resolves Town Hall hero emblems and clamps out-of-range levels', () => {
    expect(getTownHallAssetUrl(12)).toBe(
      `${ASSETS_BASE_URL}/buildings/home-village/town_hall/level_12.webp`,
    );
    expect(getTownHallAssetUrl(0)).toBe(
      `${ASSETS_BASE_URL}/buildings/home-village/town_hall/level_1.webp`,
    );
    expect(getTownHallAssetUrl(99)).toBe(
      `${ASSETS_BASE_URL}/buildings/home-village/town_hall/level_19.webp`,
    );
    expect(clampAssetLevel(undefined, 10)).toBe(1);
    expect(clampAssetLevel(-4, 10)).toBe(1);
    expect(clampAssetLevel(25, 10)).toBe(10);
  });

  it('resolves category-specific URLs for buildings, traps, heroes, troops, spells, pets, and equipment', () => {
    expect(getAssetUrlByName('building', 'X-Bow', { level: 11 })).toBe(
      `${ASSETS_BASE_URL}/buildings/home-village/x-bow/level_11.webp`,
    );
    expect(getAssetUrlByName('building', "Builder's Hut", { level: 5 })).toBe(
      `${ASSETS_BASE_URL}/buildings/home-village/builder's_hut/level_5.webp`,
    );
    expect(getAssetUrlByName('building', "B.O.B's Hut", { level: 3 })).toBe(
      `${ASSETS_BASE_URL}/buildings/home-village/bob's_hut/level_1.webp`,
    );
    expect(getAssetUrlByName('wall', 'Wall', { level: 15 })).toBe(
      `${ASSETS_BASE_URL}/buildings/home-village/wall/level_15.webp`,
    );
    expect(getAssetUrlByName('trap', 'Giant Bomb', { level: 8 })).toBe(
      `${ASSETS_BASE_URL}/traps/home-village/giant_bomb/level_8.webp`,
    );
    expect(getAssetUrlByName('hero', 'Barbarian King')).toBe(
      `${ASSETS_BASE_URL}/heroes/barbarian_king/icon.webp`,
    );
    expect(getAssetUrlByName('hero', 'Barbarian King', { variant: 'portrait' })).toBe(
      `${ASSETS_BASE_URL}/heroes/barbarian_king/portrait.webp`,
    );
    expect(getAssetUrlByName('troop', 'P.E.K.K.A')).toBe(
      `${ASSETS_BASE_URL}/troops/pekka/icon.webp`,
    );
    expect(getAssetUrlByName('siege', 'Wall Wrecker')).toBe(
      `${ASSETS_BASE_URL}/troops/wall_wrecker/icon.webp`,
    );
    expect(getAssetUrlByName('spell', 'Rage Spell')).toBe(
      `${ASSETS_BASE_URL}/spells/rage_spell.webp`,
    );
    expect(getAssetUrlByName('pet', 'L.A.S.S.I')).toBe(
      `${ASSETS_BASE_URL}/pets/lassi/icon.webp`,
    );
    expect(getAssetUrlByName('equipment', 'Giant Gauntlet')).toBe(
      `${ASSETS_BASE_URL}/equipment/giant_gauntlet.webp`,
    );
    expect(getAssetUrlByName('helper', "Builder's Apprentice")).toBe(
      `${ASSETS_BASE_URL}/helpers/builder's_apprentice.webp`,
    );
    expect(getAssetUrlByName('helper', 'Lab Assistant')).toBe(
      `${ASSETS_BASE_URL}/helpers/lab_assistant.webp`,
    );
  });

  it('resolves all Clash of Clans resource icons', () => {
    expect(getResourceAssetUrl('Gold')).toBe(`${ASSETS_BASE_URL}/resources/gold.webp`);
    expect(getResourceAssetUrl('Elixir')).toBe(`${ASSETS_BASE_URL}/resources/elixir.webp`);
    expect(getResourceAssetUrl('Dark Elixir')).toBe(`${ASSETS_BASE_URL}/resources/dark_elixir.webp`);
    expect(getResourceAssetUrl('Shiny Ore')).toBe(`${ASSETS_BASE_URL}/resources/shiny_ore.webp`);
    expect(getResourceAssetUrl('Glowy Ore')).toBe(`${ASSETS_BASE_URL}/resources/glowy_ore.webp`);
    expect(getResourceAssetUrl('Starry Ore')).toBe(`${ASSETS_BASE_URL}/resources/starry_ore.webp`);
    expect(getResourceAssetUrl('Builder Gold')).toBe(
      `${ASSETS_BASE_URL}/resources/builder_gold.webp`,
    );
    expect(getResourceAssetUrl('Builder Elixir')).toBe(
      `${ASSETS_BASE_URL}/resources/builder_elixir.webp`,
    );
    expect(getResourceAssetUrl('Unknown Resource')).toBeNull();
    expect(getMagicItemAssetUrl('book_of_building')).toBe(
      `${ASSETS_BASE_URL}/magic_items/book_of_building.webp`,
    );
    expect(getMagicItemAssetUrl('hammer_of_heroes')).toBe(
      `${ASSETS_BASE_URL}/magic_items/hammer_of_heroes.webp`,
    );
  });

  it('maps every home-village item in the dataset to a valid WebP URL', () => {
    const homeItems = Object.values(dataset.items).filter((item) => item.village === 'home');
    expect(homeItems.length).toBeGreaterThan(100);

    for (const item of homeItems) {
      const maxLvl = item.levels.length > 0 ? item.levels[item.levels.length - 1]!.level : 1;
      const url = getItemAssetUrl(item, { level: maxLvl });
      expect(url, `Missing URL for ${item.category}: ${item.name}`).not.toBeNull();
      expect(url).toMatch(/^https:\/\/assets\.clashk\.ing\/.+\.webp$/);
    }
  });

  it('resolves Builder Hall sprites, Builder Base overrides, and every Builder Base dataset item', () => {
    expect(getBuilderHallAssetUrl(7)).toBe(
      `${ASSETS_BASE_URL}/buildings/builder-base/builder_hall/level_7.webp`,
    );
    expect(getBuilderHallAssetUrl(0)).toBe(
      `${ASSETS_BASE_URL}/buildings/builder-base/builder_hall/level_1.webp`,
    );
    expect(getBuilderHallAssetUrl(99)).toBe(
      `${ASSETS_BASE_URL}/buildings/builder-base/builder_hall/level_10.webp`,
    );

    expect(
      getAssetUrlByName('building', "O.T.T.O's Outpost", { village: 'builderBase', level: 8 }),
    ).toBe(`${ASSETS_BASE_URL}/buildings/builder-base/otto's_outpost/level_8.webp`);
    expect(
      getAssetUrlByName('building', 'B.O.B Control', { village: 'builderBase', level: 5 }),
    ).toBe(`${ASSETS_BASE_URL}/buildings/builder-base/bob_control/level_5.webp`);
    expect(
      getAssetUrlByName('building', "Master Builder's Hut", { village: 'builderBase', level: 1 }),
    ).toBe(`${ASSETS_BASE_URL}/buildings/builder-base/botos_shack/level_1.webp`);
    expect(
      getAssetUrlByName('building', 'Builder Barracks', { village: 'builderBase', level: 12 }),
    ).toBe(`${ASSETS_BASE_URL}/buildings/builder-base/builder_barracks/level_12.webp`);
    expect(
      getAssetUrlByName('trap', 'Spring Trap', { village: 'builderBase', level: 8 }),
    ).toBe(`${ASSETS_BASE_URL}/traps/builder-base/spring_trap/level_5.webp`);
    expect(
      getAssetUrlByName('hero', 'Battle Machine', { village: 'builderBase' }),
    ).toBe(`${ASSETS_BASE_URL}/heroes/battle_machine/icon.webp`);
    expect(
      getAssetUrlByName('troop', 'Power P.E.K.K.A', { village: 'builderBase' }),
    ).toBe(`${ASSETS_BASE_URL}/troops/power_pekka/icon.webp`);

    const bbItems = Object.values(dataset.items).filter((item) => item.village === 'builderBase');
    expect(bbItems.length).toBeGreaterThan(40);
    for (const item of bbItems) {
      const maxLvl = item.levels.length > 0 ? item.levels[item.levels.length - 1]!.level : 1;
      const url = getItemAssetUrl(item, { level: maxLvl });
      expect(url, `Missing BB URL for ${item.category}: ${item.name}`).not.toBeNull();
      expect(url).toMatch(/^https:\/\/assets\.clashk\.ing\/.+\.webp$/);
    }
  });
});
