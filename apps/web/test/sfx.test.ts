import { beforeEach, describe, expect, it } from 'vitest';
import {
  SFX_CATALOG,
  SFX_STORAGE_KEY,
  isSfxMuted,
  playSfx,
  resetSfxThrottle,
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
    expect(shouldThrottleSfx('place', 1000)).toBe(false);
    expect(shouldThrottleSfx('place', 1020)).toBe(true);
    expect(shouldThrottleSfx('place', 1200)).toBe(false);

    resetSfxThrottle();
    expect(playSfx('fireball', { muted: true, nowMs: 2000 })).toBe(false);
    expect(playSfx('fireball', { muted: false, nowMs: 2000 })).toBe(true);
    expect(playSfx('fireball', { muted: false, nowMs: 2050 })).toBe(false);
  });
});
