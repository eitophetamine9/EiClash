import { beforeEach, describe, expect, it } from 'vitest';
import {
  SFX_CATALOG,
  SFX_STORAGE_KEY,
  isSfxMuted,
  playBuildingSfx,
  playSfx,
  resetSfxThrottle,
  resolveBuildingSfxUrl,
  setSfxMuted,
  shouldThrottleSfx,
  type SfxId,
} from '../src/sfx';

describe('Clash of Clans SFX engine', () => {
  beforeEach(() => {
    resetSfxThrottle();
  });

  it('defines valid ClashKingAssets .ogg URLs and Web Audio fallbacks for all SFX ids', () => {
    const ids = Object.keys(SFX_CATALOG) as SfxId[];
    expect(ids.length).toBeGreaterThanOrEqual(16);
    for (const id of ids) {
      const entry = SFX_CATALOG[id];
      expect(entry.url).toMatch(/^https:\/\/assets\.clashk\.ing\/sfx\/.+\.ogg$/);
      expect(entry.volume).toBeGreaterThan(0);
      expect(entry.volume).toBeLessThanOrEqual(1);
      expect(entry.cooldownMs).toBeGreaterThan(0);
      expect(entry.fallback.freq).toBeGreaterThan(0);
    }
  });

  it('maps buildings to their authentic Clash of Clans pickup and placement .ogg sound effects', () => {
    expect(resolveBuildingSfxUrl('Cannon', 'place')).toContain('cannon_drop2.ogg');
    expect(resolveBuildingSfxUrl('Cannon', 'pickup')).toContain('cannon_pickup3.ogg');
    expect(resolveBuildingSfxUrl('Archer Tower', 'place')).toContain('archer_tower_place_02.ogg');
    expect(resolveBuildingSfxUrl('Inferno Tower', 'place')).toContain('darktower_place_01.ogg');
    expect(resolveBuildingSfxUrl('Monolith', 'place')).toContain('monolith_place_01.ogg');
    expect(resolveBuildingSfxUrl('Town Hall', 'place')).toContain('town_hall_placing_04.ogg');
    expect(resolveBuildingSfxUrl('Clan Castle', 'place')).toContain('alliance_build_drop_04.ogg');
    expect(resolveBuildingSfxUrl('Gold Storage', 'place')).toContain('golden_haus_drop_02.ogg');
    expect(resolveBuildingSfxUrl('Wall', 'place', 'wall')).toContain('wall_place_01.ogg');
    expect(resolveBuildingSfxUrl('Hidden Tesla', 'place')).toContain('tesla_drop_09.ogg');

    expect(playBuildingSfx('Inferno Tower', 'place', { muted: false, nowMs: 1000 })).toBe(true);
    expect(playBuildingSfx('Inferno Tower', 'place', { muted: true, nowMs: 2000 })).toBe(false);
  });

  it('persists and reads mute preference safely', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };

    expect(isSfxMuted(storage)).toBe(false);
    setSfxMuted(true, storage);
    expect(map.get(SFX_STORAGE_KEY)).toBe('muted');
    expect(isSfxMuted(storage)).toBe(true);
    setSfxMuted(false, storage);
    expect(isSfxMuted(storage)).toBe(false);
  });

  it('throttles rapid repeats within cooldownMs and respects muted flag', () => {
    expect(shouldThrottleSfx('place', 75, 1000)).toBe(false);
    expect(shouldThrottleSfx('place', 75, 1020)).toBe(true);
    expect(shouldThrottleSfx('place', 75, 1200)).toBe(false);

    resetSfxThrottle();
    expect(playSfx('fireball', { muted: true, nowMs: 2000 })).toBe(false);
    expect(playSfx('fireball', { muted: false, nowMs: 2000 })).toBe(true);
    expect(playSfx('fireball', { muted: false, nowMs: 2050 })).toBe(false);
  });
});
