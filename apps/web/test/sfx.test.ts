import { describe, expect, it } from 'vitest';
import {
  SFX_CATALOG,
  SFX_STORAGE_KEY,
  SfxEngine,
  loadSfxMuted,
  saveSfxMuted,
  type SfxEvent,
} from '../src/sfx';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('SfxEngine & official ClashKing SFX catalog', () => {
  it('defines valid ClashKing .ogg URLs and Web Audio fallbacks for every event', () => {
    const events = Object.keys(SFX_CATALOG) as SfxEvent[];
    expect(events.length).toBeGreaterThanOrEqual(15);
    for (const ev of events) {
      const spec = SFX_CATALOG[ev];
      expect(spec.url).toMatch(/^https:\/\/assets\.clashk\.ing\/sfx\/.+\.ogg$/);
      expect(spec.volume).toBeGreaterThan(0);
      expect(spec.volume).toBeLessThanOrEqual(1);
      expect(spec.cooldownMs).toBeGreaterThan(0);
      expect(spec.synth.durationSec).toBeGreaterThan(0);
    }
  });

  it('persists mute preference in storage and suppresses playback when muted', () => {
    const storage = createMemoryStorage();
    expect(loadSfxMuted(storage)).toBe(false);

    const engine = new SfxEngine(storage);
    expect(engine.isMuted()).toBe(false);
    expect(engine.play('place', 1000)).toBe(true);

    expect(engine.toggleMuted()).toBe(true);
    expect(loadSfxMuted(storage)).toBe(true);
    expect(storage.getItem(SFX_STORAGE_KEY)).toBe('{"muted":true}');
    expect(engine.play('place', 2000)).toBe(false);

    saveSfxMuted(false, storage);
    expect(loadSfxMuted(storage)).toBe(false);
  });

  it('throttles rapid repeat events within their cooldown window', () => {
    const storage = createMemoryStorage();
    const engine = new SfxEngine(storage);
    const cd = SFX_CATALOG.place.cooldownMs;

    expect(engine.play('place', 10_000)).toBe(true);
    expect(engine.play('place', 10_000 + Math.floor(cd / 2))).toBe(false);
    expect(engine.play('place', 10_000 + cd + 1)).toBe(true);
  });
});
