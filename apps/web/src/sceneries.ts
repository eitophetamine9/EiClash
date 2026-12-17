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

export interface SceneryBoardTheme {
  /** Wider surrounding rim diamond color (outer unbuildable meadow/cliff/lava/snow). */
  outerTrim: string;
  /** Translucent tint laid over the clipped official scenery texture inside the 44×44 grid. */
  boardTint: string;
  /** Solid fallback fill when no scenery image is active. */
  boardFallback: string;
  /** Minor 1-tile gridline stroke. */
  gridMinor: string;
  /** Major 4-tile gridline stroke. */
  gridMajor: string;
  /** Perimeter outline of the 44×44 buildable diamond. */
  borderStroke: string;
  /** Left 3D beveled cliff/slab edge under the diamond board. */
  slabLeft: string;
  /** Right 3D beveled cliff/slab edge under the diamond board. */
  slabRight: string;
  /** Opacity of the official scenery artwork rendered directly inside the main grid (0–1). */
  textureOpacity: number;
}

export interface SceneryPreset {
  id: SceneryId;
  name: string;
  mode: 'both' | ThemeMode;
  tagline: string;
  thumbnailUrl: string | null;
  iconUrl: string | null;
  swatch: string;
  /** Terrain colors & grid styling applied directly to the 44×44 Base Builder diamond grid. */
  boardTheme: SceneryBoardTheme;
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
    tagline: 'Clean tactical dark grid (no scenery image)',
    thumbnailUrl: null,
    iconUrl: null,
    swatch: '#a855f7',
    boardTheme: {
      outerTrim: '#0a101d',
      boardTint: 'rgba(13, 20, 36, 0)',
      boardFallback: '#0d1424',
      gridMinor: 'rgba(148, 163, 184, 0.11)',
      gridMajor: 'rgba(148, 163, 184, 0.26)',
      borderStroke: 'rgba(45, 212, 191, 0.55)',
      slabLeft: '#0a1120',
      slabRight: '#152038',
      textureOpacity: 0,
    },
  },
  // --- Official Dark Mode Sceneries ---
  {
    id: 'shadow_scenery',
    name: 'Shadow',
    mode: 'dark',
    tagline: 'Obsidian cliffs & moonlit steel',
    ...sceneryUrls('shadow_scenery'),
    swatch: '#64748b',
    boardTheme: {
      outerTrim: '#141926',
      boardTint: 'rgba(15, 20, 34, 0.38)',
      boardFallback: '#1a2030',
      gridMinor: 'rgba(203, 213, 225, 0.18)',
      gridMajor: 'rgba(226, 232, 240, 0.36)',
      borderStroke: 'rgba(148, 163, 184, 0.72)',
      slabLeft: '#0f131f',
      slabRight: '#242c40',
      textureOpacity: 0.92,
    },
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
    boardTheme: {
      outerTrim: '#1e261b',
      boardTint: 'rgba(26, 30, 18, 0.34)',
      boardFallback: '#283220',
      gridMinor: 'rgba(253, 230, 138, 0.18)',
      gridMajor: 'rgba(251, 191, 36, 0.38)',
      borderStroke: 'rgba(245, 158, 11, 0.75)',
      slabLeft: '#1b2016',
      slabRight: '#333b28',
      textureOpacity: 0.92,
    },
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
    boardTheme: {
      outerTrim: '#091128',
      boardTint: 'rgba(8, 15, 36, 0.38)',
      boardFallback: '#0d193a',
      gridMinor: 'rgba(34, 211, 238, 0.22)',
      gridMajor: 'rgba(34, 211, 238, 0.48)',
      borderStroke: 'rgba(34, 211, 238, 0.85)',
      slabLeft: '#08122b',
      slabRight: '#152954',
      textureOpacity: 0.92,
    },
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
    boardTheme: {
      outerTrim: '#140f30',
      boardTint: 'rgba(24, 16, 56, 0.34)',
      boardFallback: '#1d1542',
      gridMinor: 'rgba(196, 181, 253, 0.20)',
      gridMajor: 'rgba(167, 139, 250, 0.44)',
      borderStroke: 'rgba(167, 139, 250, 0.82)',
      slabLeft: '#120d2c',
      slabRight: '#2a1f5c',
      textureOpacity: 0.94,
    },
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
    boardTheme: {
      outerTrim: '#142420',
      boardTint: 'rgba(18, 30, 28, 0.32)',
      boardFallback: '#1c2f2a',
      gridMinor: 'rgba(253, 186, 116, 0.18)',
      gridMajor: 'rgba(251, 146, 60, 0.42)',
      borderStroke: 'rgba(249, 115, 22, 0.80)',
      slabLeft: '#131d1c',
      slabRight: '#263834',
      textureOpacity: 0.94,
    },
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
    boardTheme: {
      outerTrim: '#2b120d',
      boardTint: 'rgba(42, 14, 10, 0.30)',
      boardFallback: '#361610',
      gridMinor: 'rgba(252, 165, 165, 0.18)',
      gridMajor: 'rgba(248, 113, 113, 0.42)',
      borderStroke: 'rgba(239, 68, 68, 0.85)',
      slabLeft: '#260d09',
      slabRight: '#471b12',
      textureOpacity: 0.94,
    },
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
    boardTheme: {
      outerTrim: '#356125',
      boardTint: 'rgba(54, 104, 34, 0.24)',
      boardFallback: '#487f31',
      gridMinor: 'rgba(255, 255, 255, 0.22)',
      gridMajor: 'rgba(254, 240, 138, 0.45)',
      borderStroke: 'rgba(250, 204, 21, 0.85)',
      slabLeft: '#2d4f1e',
      slabRight: '#4e7535',
      textureOpacity: 0.95,
    },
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
    boardTheme: {
      outerTrim: '#8cb3d9',
      boardTint: 'rgba(204, 228, 248, 0.22)',
      boardFallback: '#c8def2',
      gridMinor: 'rgba(15, 23, 42, 0.18)',
      gridMajor: 'rgba(3, 105, 161, 0.42)',
      borderStroke: 'rgba(56, 189, 248, 0.92)',
      slabLeft: '#5f87b0',
      slabRight: '#85add4',
      textureOpacity: 0.95,
    },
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
    boardTheme: {
      outerTrim: '#2e5746',
      boardTint: 'rgba(48, 28, 84, 0.24)',
      boardFallback: '#3c6b56',
      gridMinor: 'rgba(243, 232, 255, 0.22)',
      gridMajor: 'rgba(233, 213, 255, 0.48)',
      borderStroke: 'rgba(192, 132, 252, 0.88)',
      slabLeft: '#263f38',
      slabRight: '#446b5c',
      textureOpacity: 0.95,
    },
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
    boardTheme: {
      outerTrim: '#4d6127',
      boardTint: 'rgba(72, 86, 32, 0.24)',
      boardFallback: '#5e7830',
      gridMinor: 'rgba(255, 251, 235, 0.22)',
      gridMajor: 'rgba(253, 224, 71, 0.46)',
      borderStroke: 'rgba(251, 191, 36, 0.88)',
      slabLeft: '#3e4d1e',
      slabRight: '#6b7e34',
      textureOpacity: 0.95,
    },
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
    boardTheme: {
      outerTrim: '#487f39',
      boardTint: 'rgba(66, 122, 54, 0.20)',
      boardFallback: '#5a9946',
      gridMinor: 'rgba(255, 255, 255, 0.24)',
      gridMajor: 'rgba(249, 168, 212, 0.52)',
      borderStroke: 'rgba(244, 114, 182, 0.90)',
      slabLeft: '#3a662d',
      slabRight: '#629c4c',
      textureOpacity: 0.95,
    },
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
