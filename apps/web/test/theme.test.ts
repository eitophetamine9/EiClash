import { describe, expect, it } from 'vitest';
import { HEALER_ICON_URL, NIGHT_WITCH_ICON_URL } from '../src/assets';
import {
  THEME_DESCRIPTORS,
  THEME_STORAGE_KEY,
  applyTheme,
  detectSystemTheme,
  isThemeMode,
  loadStoredTheme,
  nextTheme,
  resolveInitialTheme,
  saveTheme,
} from '../src/theme';

function makeMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

describe('Dual Color Theme System (Healer Light + Night Witch Dark)', () => {
  it('defines Healer Squad light and Night Witch dark descriptors with verified ClashKing sprites', () => {
    expect(THEME_DESCRIPTORS.light.name).toBe('Light');
    expect(THEME_DESCRIPTORS.light.spriteUrl).toBe(HEALER_ICON_URL);
    expect(THEME_DESCRIPTORS.light.spriteUrl).toContain('/troops/healer_squad/icon.webp');
    expect(THEME_DESCRIPTORS.light.themeColor).toBe('#FAF6EE');
    expect(THEME_DESCRIPTORS.light.switchAriaLabel).toBe('Switch to dark mode');

    expect(THEME_DESCRIPTORS.dark.name).toBe('Dark');
    expect(THEME_DESCRIPTORS.dark.spriteUrl).toBe(NIGHT_WITCH_ICON_URL);
    expect(THEME_DESCRIPTORS.dark.spriteUrl).toContain('/troops/night_witch/icon.webp');
    expect(THEME_DESCRIPTORS.dark.themeColor).toBe('#0E0A16');
    expect(THEME_DESCRIPTORS.dark.switchAriaLabel).toBe('Switch to light mode');
  });

  it('validates and persists theme mode under eiclashtracker:theme', () => {
    expect(isThemeMode('light')).toBe(true);
    expect(isThemeMode('dark')).toBe(true);
    expect(isThemeMode('sepia')).toBe(false);
    expect(isThemeMode(null)).toBe(false);

    const storage = makeMemoryStorage();
    expect(loadStoredTheme(storage)).toBeNull();

    saveTheme('light', storage);
    expect(storage.dump()[THEME_STORAGE_KEY]).toBe('light');
    expect(loadStoredTheme(storage)).toBe('light');

    saveTheme('dark', storage);
    expect(loadStoredTheme(storage)).toBe('dark');
  });

  it('resolves initial theme from storage first, then prefers-color-scheme, defaulting to dark', () => {
    const lightMedia = (q: string) => ({ matches: q === '(prefers-color-scheme: light)' });
    const darkMedia = () => ({ matches: false });

    expect(detectSystemTheme(lightMedia)).toBe('light');
    expect(detectSystemTheme(darkMedia)).toBe('dark');

    const empty = makeMemoryStorage();
    expect(resolveInitialTheme({ storage: empty, matchMedia: lightMedia })).toBe('light');
    expect(resolveInitialTheme({ storage: empty, matchMedia: darkMedia })).toBe('dark');

    // Stored preference overrides system preference
    const storedDark = makeMemoryStorage({ [THEME_STORAGE_KEY]: 'dark' });
    expect(resolveInitialTheme({ storage: storedDark, matchMedia: lightMedia })).toBe('dark');

    // Corrupted stored value falls back to system preference
    const corrupted = makeMemoryStorage({ [THEME_STORAGE_KEY]: 'invalid' });
    expect(resolveInitialTheme({ storage: corrupted, matchMedia: lightMedia })).toBe('light');
  });

  it('toggles cleanly and applies data-theme + meta theme-color to document', () => {
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('light');

    const meta = { content: '' };
    const mockDoc = {
      documentElement: {
        dataset: {} as Record<string, string>,
        style: { colorScheme: '' },
      },
      querySelector: (selector: string) => (selector === 'meta[name="theme-color"]' ? meta : null),
    } as unknown as Document;

    applyTheme('light', mockDoc);
    expect(mockDoc.documentElement.dataset.theme).toBe('light');
    expect(mockDoc.documentElement.style.colorScheme).toBe('light');
    expect(meta.content).toBe('#FAF6EE');

    applyTheme('dark', mockDoc);
    expect(mockDoc.documentElement.dataset.theme).toBe('dark');
    expect(mockDoc.documentElement.style.colorScheme).toBe('dark');
    expect(meta.content).toBe('#0E0A16');
  });
});
