import { describe, expect, it } from 'vitest';
import type { Village } from '../src/types';
import { DEFAULT_AGING_AFTER_MS, DEFAULT_STALE_AFTER_MS, evaluateStaleStatus } from '../src/stale';

const BASE = Date.UTC(2026, 11, 14, 12, 0, 0);

function makeVillage(overrides: Partial<Village> = {}): Village {
  return {
    id: '#2PP',
    tag: '#2PP',
    name: 'Test Village',
    townHall: { value: 14, source: 'export', at: BASE },
    groups: [],
    upgrades: [],
    history: [],
    unknownIds: [],
    importedAt: BASE,
    timerBase: BASE,
    datasetVersion: '2026-12-14',
    warnings: [],
    ...overrides,
  };
}

describe('evaluateStaleStatus', () => {
  it('returns fresh when recently imported and no upgrades are unconfirmed finished', () => {
    const v = makeVillage();
    const res = evaluateStaleStatus(v, BASE + 2 * 3600 * 1000);
    expect(res.level).toBe('fresh');
    expect(res.inactiveMs).toBe(2 * 3600 * 1000);
    expect(res.unconfirmedFinishedCount).toBe(0);
    expect(res.shouldNudge).toBe(false);
  });

  it('nudges when fresh but upgrades have probably finished without confirmation', () => {
    const v = makeVillage({
      upgrades: [
        {
          id: 'u1',
          groupUid: 'g1',
          itemId: 1000008,
          village: 'home',
          kind: 'level',
          fromLevel: 10,
          toLevel: 11,
          endsAt: BASE + 3600 * 1000,
          source: 'export',
          createdAt: BASE,
          status: 'in_progress',
        },
      ],
    });
    const res = evaluateStaleStatus(v, BASE + 2 * 3600 * 1000);
    expect(res.level).toBe('fresh');
    expect(res.unconfirmedFinishedCount).toBe(1);
    expect(res.shouldNudge).toBe(true);
    expect(res.message).toContain('1 upgrade');
  });

  it('transitions to aging after 24h and stale after 72h by default', () => {
    const v = makeVillage();
    const aging = evaluateStaleStatus(v, BASE + DEFAULT_AGING_AFTER_MS);
    expect(aging.level).toBe('aging');
    expect(aging.shouldNudge).toBe(true);

    const stale = evaluateStaleStatus(v, BASE + DEFAULT_STALE_AFTER_MS);
    expect(stale.level).toBe('stale');
    expect(stale.shouldNudge).toBe(true);
    expect(stale.message).toContain('3d');
  });

  it('uses lastApiSyncAt and history timestamps to keep village fresh and honors custom thresholds', () => {
    const v = makeVillage({
      lastApiSyncAt: BASE + 50 * 3600 * 1000,
    });
    const res = evaluateStaleStatus(v, BASE + 55 * 3600 * 1000);
    expect(res.level).toBe('fresh');
    expect(res.inactiveMs).toBe(5 * 3600 * 1000);

    const custom = evaluateStaleStatus(v, BASE + 55 * 3600 * 1000, {
      agingAfterMs: 4 * 3600 * 1000,
      staleAfterMs: 10 * 3600 * 1000,
    });
    expect(custom.level).toBe('aging');
    expect(custom.shouldNudge).toBe(true);
  });
});
