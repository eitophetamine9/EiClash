import { describe, expect, it } from 'vitest';
import {
  SCENERY_PRESETS,
  SCENERY_STORAGE_KEY,
  applyScenery,
  getSceneriesForMode,
  isValidSceneryForMode,
  loadStoredSceneries,
  saveStoredSceneries,
} from '../src/sceneries';

function makeMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('Official Clash of Clans Scenery Themes', () => {
  it('provides Default plus curated official sceneries for both Dark and Light modes', () => {
    const dark = getSceneriesForMode('dark');
    const light = getSceneriesForMode('light');

    expect(dark[0]?.id).toBe('default');
    expect(light[0]?.id).toBe('default');
    expect(dark.length).toBeGreaterThanOrEqual(6);
    expect(light.length).toBeGreaterThanOrEqual(5);

    for (const preset of SCENERY_PRESETS) {
      if (preset.id === 'default') {
        expect(preset.thumbnailUrl).toBeNull();
      } else {
        expect(preset.thumbnailUrl).toMatch(/^https:\/\/assets\.clashk\.ing\/sceneries\/.+\/thumbnail\.webp$/);
        expect(preset.iconUrl).toMatch(/^https:\/\/assets\.clashk\.ing\/sceneries\/.+\/icon\.webp$/);
      }
    }
  });

  it('validates mode compatibility and persists per-mode selections', () => {
    expect(isValidSceneryForMode('cyber_scenery', 'dark')).toBe(true);
    expect(isValidSceneryForMode('cyber_scenery', 'light')).toBe(false);
    expect(isValidSceneryForMode('epic_winter_scenery', 'light')).toBe(true);
    expect(isValidSceneryForMode('default', 'dark')).toBe(true);
    expect(isValidSceneryForMode('default', 'light')).toBe(true);

    const store = makeMemoryStorage();
    expect(loadStoredSceneries(store)).toEqual({ dark: 'default', light: 'default' });

    saveStoredSceneries({ dark: 'cyber_scenery', light: 'epic_winter_scenery' }, store);
    expect(loadStoredSceneries(store)).toEqual({
      dark: 'cyber_scenery',
      light: 'epic_winter_scenery',
    });

    // Corrupted JSON falls back cleanly to default
    const bad = makeMemoryStorage({ [SCENERY_STORAGE_KEY]: '{broken' });
    expect(loadStoredSceneries(bad)).toEqual({ dark: 'default', light: 'default' });
  });

  it('applies and clears data-scenery and CSS variables on documentElement', () => {
    const props = new Map<string, string>();
    const mockDoc = {
      documentElement: {
        dataset: {} as Record<string, string>,
        style: {
          setProperty: (k: string, v: string) => props.set(k, v),
          removeProperty: (k: string) => props.delete(k),
        },
      },
    } as unknown as Document;

    applyScenery('cyber_scenery', 'dark', mockDoc);
    expect(mockDoc.documentElement.dataset.scenery).toBe('cyber_scenery');
    expect(props.get('--scenery-image')).toContain('cyber_scenery/thumbnail.webp');
    expect(props.get('--accent-primary')).toBe('#22d3ee');

    applyScenery('default', 'dark', mockDoc);
    expect(mockDoc.documentElement.dataset.scenery).toBeUndefined();
    expect(props.has('--scenery-image')).toBe(false);
    expect(props.has('--accent-primary')).toBe(false);
  });
});
