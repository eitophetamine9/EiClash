import { HEALER_ICON_URL, NIGHT_WITCH_ICON_URL } from './assets';

export type ThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'eiclashtracker:theme';

export interface ThemeDescriptor {
  id: ThemeMode;
  name: string;
  troopName: string;
  spriteUrl: string;
  themeColor: string;
  switchAriaLabel: string;
}

export const THEME_DESCRIPTORS: Record<ThemeMode, ThemeDescriptor> = {
  light: {
    id: 'light',
    name: 'Healer Light',
    troopName: 'Healer Squad',
    spriteUrl: HEALER_ICON_URL,
    themeColor: '#FAF6EE',
    switchAriaLabel: 'Switch to Night Witch dark theme',
  },
  dark: {
    id: 'dark',
    name: 'Night Witch Dark',
    troopName: 'Night Witch',
    spriteUrl: NIGHT_WITCH_ICON_URL,
    themeColor: '#0E0A16',
    switchAriaLabel: 'Switch to Healer light theme',
  },
};

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark';
}

export function loadStoredTheme(storage?: Pick<Storage, 'getItem'> | null): ThemeMode | null {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return null;
    const raw = store.getItem(THEME_STORAGE_KEY);
    return isThemeMode(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function saveTheme(
  theme: ThemeMode,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    store?.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore private browsing / quota errors
  }
}

export function detectSystemTheme(
  matchMediaFn?: ((query: string) => { matches: boolean }) | null,
): ThemeMode {
  try {
    const mm =
      matchMediaFn ??
      (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia.bind(window)
        : null);
    if (mm && mm('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
  } catch {
    // Fallback to dark
  }
  return 'dark';
}

export function resolveInitialTheme(options?: {
  storage?: Pick<Storage, 'getItem'> | null;
  matchMedia?: ((query: string) => { matches: boolean }) | null;
}): ThemeMode {
  const stored = loadStoredTheme(options?.storage);
  if (stored) return stored;
  return detectSystemTheme(options?.matchMedia);
}

export function nextTheme(current: ThemeMode): ThemeMode {
  return current === 'light' ? 'dark' : 'light';
}

export function applyTheme(theme: ThemeMode, doc?: Document | null): void {
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : null);
  if (!targetDoc) return;
  targetDoc.documentElement.dataset.theme = theme;
  targetDoc.documentElement.style.colorScheme = theme;

  const meta = targetDoc.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) {
    meta.content = THEME_DESCRIPTORS[theme].themeColor;
  }
}
