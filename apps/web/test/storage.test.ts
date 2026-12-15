import { describe, expect, it } from 'vitest';
import { calculateProgress, parseExport, upgradeStatus } from '@eiclashtracker/core';
import { dataset, discountConfig, idMap } from '../src/data';
import {
  STORAGE_KEY,
  emptyStore,
  loadStore,
  removeVillage,
  saveStore,
  updateDiscountSelection,
  upsertVillage,
  type StorageLike,
} from '../src/storage';

function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('localStorage persistence', () => {
  it('persists villages keyed by villageId with importedAt and discount selections', () => {
    const mem = memoryStorage();
    const now = Date.UTC(2026, 11, 14, 15, 0, 0);
    const parsed = parseExport(
      JSON.stringify({
        tag: '#2PP8YQ9V',
        buildings: [{ data: 1000001, lvl: 12 }],
      }),
      { dataset, idMap, now },
    );
    if (!parsed.ok) throw new Error('expected valid export');

    let state = emptyStore();
    state = upsertVillage(state, parsed.village);
    state = updateDiscountSelection(state, parsed.village.id, { goldPass: '20' });
    expect(saveStore(state, mem)).toBe(true);

    const loaded = loadStore(mem);
    expect(loaded.recoveredFromError).toBeUndefined();
    expect(loaded.state.activeVillageId).toBe('#2PP8YQ9V');
    expect(loaded.state.villages['#2PP8YQ9V']?.importedAt).toBe(now);
    expect(loaded.state.discounts['#2PP8YQ9V']).toEqual({ goldPass: '20' });

    const afterRemove = removeVillage(loaded.state, '#2PP8YQ9V');
    expect(afterRemove.activeVillageId).toBeNull();
    expect(Object.keys(afterRemove.villages)).toHaveLength(0);
  });

  it('recovers cleanly from corrupted JSON in localStorage', () => {
    const mem = memoryStorage();
    mem.setItem(STORAGE_KEY, '{not-valid-json');
    const loaded = loadStore(mem);
    expect(loaded.recoveredFromError).toMatch(/corrupted/i);
    expect(loaded.state.activeVillageId).toBeNull();
    expect(loaded.state.villages).toEqual({});
  });

  it('parses an imported Home + Builder Base export with running and probably_finished timers and strips legacy dummy data', () => {
    const now = Date.UTC(2026, 11, 14, 18, 0, 0);
    const fixture = JSON.stringify({
      tag: '#2PP8YQ9V',
      timestamp: Math.floor((now - 600_000) / 1000),
      buildings: [
        { data: 1000001, lvl: 12 },
        { data: 1000015, lvl: 1, cnt: 5 },
        { data: 1000008, lvl: 15, timer: 300 },
        { data: 1000009, lvl: 15, timer: 3600 },
      ],
      buildings2: [
        { data: 1000034, lvl: 7 },
        { data: 1000047, lvl: 1 },
      ],
    });
    const parsed = parseExport(fixture, { dataset, idMap, now });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.warnings).toHaveLength(0);
    expect(parsed.village.townHall.value).toBe(12);
    expect(parsed.village.builderHall?.value).toBe(7);

    const statuses = parsed.village.upgrades.map((u) => upgradeStatus(u, now));
    expect(statuses).toContain('probably_finished');
    expect(statuses).toContain('in_progress');

    const prog = calculateProgress(parsed.village, {
      dataset,
      discounts: discountConfig,
      discountSelection: { goldPass: '20' },
      now,
    });
    expect(prog.remainingUpgrades).toBeGreaterThan(0);
    expect(prog.times.builderCount).toBe(5);

    // Verify legacy dummy Sample TH12 Village is automatically stripped on load
    const mem = memoryStorage();
    let state = emptyStore();
    state = upsertVillage(state, { ...parsed.village, name: 'Sample TH12 Village' });
    saveStore(state, mem);
    const reloaded = loadStore(mem);
    expect(Object.keys(reloaded.state.villages)).toHaveLength(0);
    expect(reloaded.state.activeVillageId).toBeNull();
  });
});
