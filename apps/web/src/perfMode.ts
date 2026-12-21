export type PerfModePreference = 'auto' | 'lite' | 'full';
export type ResolvedPerfMode = 'lite' | 'full';

export const PERF_MODE_STORAGE_KEY = 'eiclash:perf:v1';

interface NavigatorLike {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  connection?: { saveData?: boolean; effectiveType?: string };
}

/**
 * Conservatively detects low-spec / constrained devices (budget phones, older laptops,
 * Data Saver mode, or prefers-reduced-motion) so Lite Mode engages smoothly in `'auto'` mode.
 */
export function detectLowSpecDevice(
  nav?: NavigatorLike,
  prefersReducedMotion?: boolean,
): boolean {
  const reduced =
    prefersReducedMotion ??
    (typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (reduced) return true;

  const info: NavigatorLike | undefined =
    nav ?? (typeof navigator !== 'undefined' ? (navigator as unknown as NavigatorLike) : undefined);
  if (!info) return false;

  if (info.connection?.saveData) return true;
  if (info.connection?.effectiveType === '2g' || info.connection?.effectiveType === 'slow-2g') {
    return true;
  }
  if (typeof info.deviceMemory === 'number' && info.deviceMemory > 0 && info.deviceMemory <= 4) {
    return true;
  }
  if (
    typeof info.hardwareConcurrency === 'number' &&
    info.hardwareConcurrency > 0 &&
    info.hardwareConcurrency <= 4
  ) {
    return true;
  }
  return false;
}

export function loadPerfModePreference(storage?: Pick<Storage, 'getItem'>): PerfModePreference {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return 'auto';
  try {
    const raw = store.getItem(PERF_MODE_STORAGE_KEY);
    if (raw === 'lite' || raw === 'full' || raw === 'auto') return raw;
  } catch {
    // Ignore privacy/storage errors
  }
  return 'auto';
}

export function savePerfModePreference(
  pref: PerfModePreference,
  storage?: Pick<Storage, 'setItem'>,
): void {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(PERF_MODE_STORAGE_KEY, pref);
  } catch {
    // Ignore storage quota errors
  }
}

export function resolvePerfMode(
  pref: PerfModePreference,
  nav?: NavigatorLike,
  prefersReducedMotion?: boolean,
): ResolvedPerfMode {
  if (pref === 'lite') return 'lite';
  if (pref === 'full') return 'full';
  return detectLowSpecDevice(nav, prefersReducedMotion) ? 'lite' : 'full';
}

export function applyPerfMode(resolved: ResolvedPerfMode): void {
  if (typeof document === 'undefined') return;
  const el = document.documentElement;
  if (resolved === 'lite') {
    el.setAttribute('data-perf', 'lite');
  } else {
    el.removeAttribute('data-perf');
  }
}

export function isLitePerfActive(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.getAttribute('data-perf') === 'lite';
}
