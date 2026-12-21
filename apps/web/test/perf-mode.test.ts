import { describe, expect, it } from 'vitest';
import {
  PERF_MODE_STORAGE_KEY,
  detectLowSpecDevice,
  loadPerfModePreference,
  resolvePerfMode,
  savePerfModePreference,
} from '../src/perfMode';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('Performance / Lite Mode detection & persistence', () => {
  it('detects constrained devices cleanly and keeps high-spec devices in full mode', () => {
    expect(detectLowSpecDevice({ hardwareConcurrency: 2, deviceMemory: 2 }, false)).toBe(true);
    expect(detectLowSpecDevice({ hardwareConcurrency: 4, deviceMemory: 8 }, false)).toBe(true);
    expect(detectLowSpecDevice({ hardwareConcurrency: 8, deviceMemory: 16, connection: { saveData: true } }, false)).toBe(true);
    expect(detectLowSpecDevice({ hardwareConcurrency: 8, deviceMemory: 16 }, true)).toBe(true);
    expect(detectLowSpecDevice({ hardwareConcurrency: 8, deviceMemory: 16 }, false)).toBe(false);
  });

  it('respects explicit lite/full overrides over auto detection', () => {
    const highSpec = { hardwareConcurrency: 12, deviceMemory: 32 };
    const lowSpec = { hardwareConcurrency: 2, deviceMemory: 2 };

    expect(resolvePerfMode('auto', highSpec, false)).toBe('full');
    expect(resolvePerfMode('auto', lowSpec, false)).toBe('lite');
    expect(resolvePerfMode('lite', highSpec, false)).toBe('lite');
    expect(resolvePerfMode('full', lowSpec, false)).toBe('full');
  });

  it('persists and falls back safely on malformed storage values', () => {
    const store = createMemoryStorage();
    expect(loadPerfModePreference(store)).toBe('auto');

    savePerfModePreference('lite', store);
    expect(loadPerfModePreference(store)).toBe('lite');

    store.setItem(PERF_MODE_STORAGE_KEY, 'invalid-mode');
    expect(loadPerfModePreference(store)).toBe('auto');
  });
});
