import { ASSETS_BASE_URL, getTownHallAssetUrl } from './assets';

export const TOUR_STORAGE_KEY = 'eiclashtracker:tour-seen';

export type TourTarget = 'import' | 'progress' | 'discounts' | 'timers' | 'sync';

export interface TourStep {
  id: TourTarget;
  /** Matches a `data-tour="..."` attribute on the live dashboard. */
  target: TourTarget;
  title: string;
  body: string;
  /** Optional hands-on hint shown under the body. */
  tryIt?: string;
  sprite: string;
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'import',
    target: 'import',
    title: 'Village import & multi-village',
    body: 'The in-game JSON export powers every building, wall, trap and builder timer. Switch or add villages up here.',
    tryIt: 'Use + to add an alt, or Re-import to refresh.',
    sprite: getTownHallAssetUrl(12),
  },
  {
    id: 'progress',
    target: 'progress',
    title: 'Town Hall progress',
    body: 'Completion, remaining resources and builder / lab time for your Town Hall.',
    tryIt: 'Switch the target TH to plan ahead.',
    sprite: `${ASSETS_BASE_URL}/buildings/home-village/eagle_artillery/level_3.webp`,
  },
  {
    id: 'discounts',
    target: 'discounts',
    title: 'Discount toggles',
    body: 'Gold Pass and Season boosts cut costs and times.',
    tryIt: 'Toggle one now \u2014 totals recalculate live.',
    sprite: `${ASSETS_BASE_URL}/resources/gold.webp`,
  },
  {
    id: 'timers',
    target: 'timers',
    title: 'Live timers & manual actions',
    body: 'Countdowns tick live. Ended timers show \u201cProbably finished\u201d until you confirm.',
    tryIt: 'Confirm, Cancel or Start upgrades between imports.',
    sprite: `${ASSETS_BASE_URL}/buildings/home-village/inferno_tower/level_6.webp`,
  },
  {
    id: 'sync',
    target: 'sync',
    title: 'API sync & re-import',
    body: 'Add your Player Tag, then Sync from API for heroes, troops, spells & equipment.',
    tryIt: 'Buildings & walls still come from a fast Re-import.',
    sprite: `${ASSETS_BASE_URL}/heroes/archer_queen/icon.webp`,
  },
] as const;

export function clampStep(index: number, total = TOUR_STEPS.length): number {
  if (!Number.isFinite(index) || total <= 0) return 0;
  return Math.min(Math.max(0, Math.floor(index)), total - 1);
}

export function tourSelector(target: TourTarget): string {
  return `[data-tour="${target}"]`;
}

interface TourStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): TourStorage | null {
  try {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

export function hasSeenTour(storage: TourStorage | null = defaultStorage()): boolean {
  try {
    return storage?.getItem(TOUR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markTourSeen(storage: TourStorage | null = defaultStorage()): void {
  try {
    storage?.setItem(TOUR_STORAGE_KEY, '1');
  } catch {
    // storage full / disabled — non-fatal
  }
}
