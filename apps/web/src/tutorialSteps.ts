import { ASSETS_BASE_URL, getTownHallAssetUrl } from './assets';

export const TOUR_STORAGE_KEY = 'eiclashtracker:tour-seen';

export type TourTarget = 'import' | 'progress' | 'discounts' | 'timers' | 'sync' | 'base-builder';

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
    title: 'Import & switch villages',
    body: 'Paste your in-game village JSON to load every building, wall, trap and active timer. Switch or add alt accounts from the menu.',
    tryIt: 'Use Resync anytime to refresh buildings and timers.',
    sprite: getTownHallAssetUrl(12),
  },
  {
    id: 'progress',
    target: 'progress',
    title: 'Town Hall & Builder Base progress',
    body: 'See completion, remaining Gold, Elixir & Dark Elixir, plus total builder and lab time.',
    tryIt: 'Switch between Home Village and Builder Base at the top.',
    sprite: `${ASSETS_BASE_URL}/buildings/home-village/eagle_artillery/level_3.webp`,
  },
  {
    id: 'discounts',
    target: 'discounts',
    title: 'Boosts & Helper Hut',
    body: 'Toggle Gold Pass or Season boosts and assign your Builder’s Apprentice & Lab Assistant.',
    tryIt: 'Toggle a discount — costs and times recalculate live.',
    sprite: `${ASSETS_BASE_URL}/resources/gold.webp`,
  },
  {
    id: 'timers',
    target: 'timers',
    title: 'Live upgrade timers',
    body: 'Countdowns tick live. Because potions and Helpers can shift timers, manually re-import your JSON for exact times.',
    tryIt: 'Mark upgrades Complete, Cancel, or Start new ones between imports.',
    sprite: `${ASSETS_BASE_URL}/buildings/home-village/inferno_tower/level_6.webp`,
  },
  {
    id: 'sync',
    target: 'sync',
    title: 'API sync for heroes & lab',
    body: 'Link your Player Tag to sync hero, troop, spell and owned equipment levels straight from Clash of Clans.',
    tryIt: 'Buildings, walls and timers always come from a quick JSON re-import.',
    sprite: `${ASSETS_BASE_URL}/heroes/archer_queen/icon.webp`,
  },
  {
    id: 'base-builder',
    target: 'base-builder',
    title: '3D Base Builder & Attack Simulator',
    body: 'Design layouts for any Town Hall or Builder Hall on an isometric 3D grid, replay attacks like Fireball or Super Bowler, and generate official CoC QR codes.',
    tryIt: 'Open 3D Base Builder from the menu or the landing page anytime.',
    sprite: getTownHallAssetUrl(17),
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
