import { ASSETS_BASE_URL } from './assets';
import type { ThemeMode } from './theme';

export const SCENERY_STORAGE_KEY = 'eiclash:scenery:v1';

export type SceneryId =
  | 'default'
  | 'shadow_scenery'
  | 'dark_ages_scenery'
  | 'cyber_scenery'
  | 'cosmic_scenery'
  | 'pumpkin_graveyard'
  | 'inferno_war_base_scenery'
  | 'classic_scenery'
  | 'epic_winter_scenery'
  | 'magic_scenery'
  | 'hog_mountain_scenery'
  | 'anime_scenery';

export interface SceneryPreset {
  id: SceneryId;
  name: string;
  mode: 'both' | ThemeMode;
  tagline: string;
  thumbnailUrl: string | null;
  iconUrl: string | null;
  swatch: string;
  /** Optional CSS variable overrides harmonizing borders/accents/scrim with the official scenery. */
  cssVars?: Record<string, string>;
}

function sceneryUrls(slug: string): { thumbnailUrl: string; iconUrl: string } {
  return {
    thumbnailUrl: `${ASSETS_BASE_URL}/sceneries/${slug}/thumbnail.webp`,
    iconUrl: `${ASSETS_BASE_URL}/sceneries/${slug}/icon.webp`,
  };
}

export const SCENERY_PRESETS: SceneryPreset[] = [
  {
    id: 'default',
    name: 'Default',
    mode: 'both',
    tagline: 'Clean theme backdrop (no scenery image)',
    thumbnailUrl: null,
    iconUrl: null,
    swatch: '#a855f7',
  },
  // --- Official Dark Mode Sceneries ---
  {
    id: 'shadow_scenery',
    name: 'Shadow',
    mode: 'dark',
    tagline: 'Obsidian cliffs & moonlit steel',
    ...sceneryUrls('shadow_scenery'),
    swatch: '#64748b',
    cssVars: {
      '--scenery-scrim': 'rgba(8, 10, 18, 0.78)',
      '--accent-primary': '#94a3b8',
      '--accent-primary-text': '#cbd5e1',
      '--accent-primary-soft': 'rgba(148, 163, 184, 0.16)',
    },
  },
  {
    id: 'dark_ages_scenery',
    name: 'Dark Ages',
    mode: 'dark',
    tagline: 'Medieval twilight & torchlight gold',
    ...sceneryUrls('dark_ages_scenery'),
    swatch: '#d97706',
    cssVars: {
      '--scenery-scrim': 'rgba(14, 10, 18, 0.77)',
      '--accent-primary': '#fbbf24',
      '--accent-primary-text': '#fde68a',
      '--accent-primary-soft': 'rgba(251, 191, 36, 0.16)',
    },
  },
  {
    id: 'cyber_scenery',
    name: 'Cyber',
    mode: 'dark',
    tagline: 'Neon gridlines, cyan & synth magenta',
    ...sceneryUrls('cyber_scenery'),
    swatch: '#06b6d4',
    cssVars: {
      '--scenery-scrim': 'rgba(7, 10, 22, 0.78)',
      '--accent-primary': '#22d3ee',
      '--accent-primary-text': '#a5f3fc',
      '--accent-primary-soft': 'rgba(34, 211, 238, 0.16)',
    },
  },
  {
    id: 'cosmic_scenery',
    name: 'Cosmic',
    mode: 'dark',
    tagline: 'Astral nebula & starlight violet',
    ...sceneryUrls('cosmic_scenery'),
    swatch: '#818cf8',
    cssVars: {
      '--scenery-scrim': 'rgba(10, 8, 24, 0.76)',
      '--accent-primary': '#a78bfa',
      '--accent-primary-text': '#ddd6fe',
      '--accent-primary-soft': 'rgba(167, 139, 250, 0.18)',
    },
  },
  {
    id: 'pumpkin_graveyard',
    name: 'Pumpkin Graveyard',
    mode: 'dark',
    tagline: 'Haunted plum & jack-o-lantern amber',
    ...sceneryUrls('pumpkin_graveyard'),
    swatch: '#f97316',
    cssVars: {
      '--scenery-scrim': 'rgba(16, 9, 22, 0.78)',
      '--accent-primary': '#fb923c',
      '--accent-primary-text': '#fed7aa',
      '--accent-primary-soft': 'rgba(251, 146, 60, 0.16)',
    },
  },
  {
    id: 'inferno_war_base_scenery',
    name: 'Inferno War',
    mode: 'dark',
    tagline: 'Volcanic obsidian & molten ember',
    ...sceneryUrls('inferno_war_base_scenery'),
    swatch: '#ef4444',
    cssVars: {
      '--scenery-scrim': 'rgba(18, 8, 10, 0.80)',
      '--accent-primary': '#f87171',
      '--accent-primary-text': '#fecaca',
      '--accent-primary-soft': 'rgba(248, 113, 113, 0.16)',
    },
  },
  // --- Official Light Mode Sceneries ---
  {
    id: 'classic_scenery',
    name: 'Classic Village',
    mode: 'light',
    tagline: 'Sunlit emerald grass & village gold',
    ...sceneryUrls('classic_scenery'),
    swatch: '#16a34a',
    cssVars: {
      '--scenery-scrim': 'rgba(250, 246, 238, 0.82)',
    },
  },
  {
    id: 'epic_winter_scenery',
    name: 'Epic Winter',
    mode: 'light',
    tagline: 'Alpine snowfields & glacier sky',
    ...sceneryUrls('epic_winter_scenery'),
    swatch: '#0284c7',
    cssVars: {
      '--scenery-scrim': 'rgba(244, 249, 255, 0.84)',
      '--accent-primary': '#0284c7',
      '--accent-primary-text': '#0369a1',
      '--accent-primary-soft': 'rgba(2, 132, 199, 0.13)',
    },
  },
  {
    id: 'magic_scenery',
    name: 'Magic',
    mode: 'light',
    tagline: 'Arcane crystals & gilded clouds',
    ...sceneryUrls('magic_scenery'),
    swatch: '#9333ea',
    cssVars: {
      '--scenery-scrim': 'rgba(250, 246, 255, 0.84)',
      '--accent-primary': '#7e22ce',
      '--accent-primary-text': '#6b21a8',
      '--accent-primary-soft': 'rgba(126, 34, 206, 0.12)',
    },
  },
  {
    id: 'hog_mountain_scenery',
    name: 'Hog Mountain',
    mode: 'light',
    tagline: 'Golden sunrise peaks & jade pines',
    ...sceneryUrls('hog_mountain_scenery'),
    swatch: '#d97706',
    cssVars: {
      '--scenery-scrim': 'rgba(253, 248, 238, 0.83)',
    },
  },
  {
    id: 'anime_scenery',
    name: 'Anime',
    mode: 'light',
    tagline: 'Vibrant sky-blue & sakura bloom',
    ...sceneryUrls('anime_scenery'),
    swatch: '#db2777',
    cssVars: {
      '--scenery-scrim': 'rgba(255, 247, 252, 0.84)',
      '--accent-primary': '#be185d',
      '--accent-primary-text': '#9d174d',
      '--accent-primary-soft': 'rgba(190, 24, 93, 0.12)',
    },
  },
];

const MANAGED_CSS_VARS = [
  '--scenery-scrim',
  '--accent-primary',
  '--accent-primary-text',
  '--accent-primary-soft',
];

export type StoredSceneryMap = Record<ThemeMode, SceneryId>;

export function getSceneriesForMode(mode: ThemeMode): SceneryPreset[] {
  return SCENERY_PRESETS.filter((s) => s.mode === 'both' || s.mode === mode);
}

export function getSceneryPreset(id: SceneryId): SceneryPreset {
  return SCENERY_PRESETS.find((s) => s.id === id) ?? SCENERY_PRESETS[0]!;
}

export function isValidSceneryForMode(id: unknown, mode: ThemeMode): id is SceneryId {
  if (typeof id !== 'string') return false;
  return getSceneriesForMode(mode).some((s) => s.id === id);
}

export function loadStoredSceneries(
  storage?: Pick<Storage, 'getItem'> | null,
): StoredSceneryMap {
  const defaults: StoredSceneryMap = { dark: 'default', light: 'default' };
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return defaults;
    const raw = store.getItem(SCENERY_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Record<ThemeMode, unknown>>;
    return {
      dark: isValidSceneryForMode(parsed.dark, 'dark') ? parsed.dark : 'default',
      light: isValidSceneryForMode(parsed.light, 'light') ? parsed.light : 'default',
    };
  } catch {
    return defaults;
  }
}

export function saveStoredSceneries(
  map: StoredSceneryMap,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    store?.setItem(SCENERY_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore private browsing / storage quota errors
  }
}

export function applyScenery(
  sceneryId: SceneryId,
  mode: ThemeMode,
  doc?: Document | null,
): void {
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : null);
  if (!targetDoc) return;
  const root = targetDoc.documentElement;
  const preset = isValidSceneryForMode(sceneryId, mode)
    ? getSceneryPreset(sceneryId)
    : SCENERY_PRESETS[0]!;

  // Reset previous scenery overrides first
  for (const key of MANAGED_CSS_VARS) {
    root.style.removeProperty(key);
  }

  if (preset.id === 'default' || !preset.thumbnailUrl) {
    delete root.dataset.scenery;
    root.style.removeProperty('--scenery-image');
    return;
  }

  root.dataset.scenery = preset.id;
  root.style.setProperty('--scenery-image', `url("${preset.thumbnailUrl}")`);
  if (preset.cssVars) {
    for (const [k, v] of Object.entries(preset.cssVars)) {
      root.style.setProperty(k, v);
    }
  }
}
