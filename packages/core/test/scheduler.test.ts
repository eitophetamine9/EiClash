import { describe, expect, it } from 'vitest';
import upgradesData from '@eiclashtracker/data/upgrades.json';
import idMapData from '@eiclashtracker/data/id-map.json';
import type { Dataset, IdMap } from '../src/types';
import { parseExport } from '../src/export/parse';
import {
  DEFAULT_BACKOFF_BASE_MS,
  DEFAULT_BACKOFF_MAX_MS,
  DEFAULT_EVENT_DELAY_MS,
  DEFAULT_SAFETY_INTERVAL_MS,
  computeBackoffMs,
  computeNextPollAt,
  isApiVerifiableCategory,
} from '../src/api/scheduler';

const dataset = upgradesData as unknown as Dataset;
const idMap = idMapData as unknown as IdMap;
const T0 = Date.UTC(2026, 11, 14, 12, 0, 0);

describe('API polling scheduler', () => {
  it('identifies API-verifiable categories accurately', () => {
    for (const cat of ['hero', 'troop', 'siege', 'pet', 'spell', 'equipment'] as const) {
      expect(isApiVerifiableCategory(cat)).toBe(true);
    }
    for (const cat of ['building', 'wall', 'trap', 'townhall', 'helper', 'guardian'] as const) {
      expect(isApiVerifiableCategory(cat)).toBe(false);
    }
    expect(isApiVerifiableCategory(undefined)).toBe(false);
  });

  it('returns null for villages without a valid registered tag', () => {
    const parsed = parseExport(
      JSON.stringify({
        buildings: [{ data: 1000001, lvl: 15 }],
        heroes: [{ data: 28000000, lvl: 80, timer: 600 }],
      }),
      { dataset, idMap, now: T0 },
    );
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(parsed.village.tag).toBeUndefined();
    expect(computeNextPollAt(parsed.village, dataset, T0)).toBeNull();

    const badTag = { ...parsed.village, tag: 'not-a-valid-tag!' };
    expect(computeNextPollAt(badTag, dataset, T0)).toBeNull();
  });

  it('schedules event-driven check at earliest verifiable endsAt + eventDelayMs and ignores buildings', () => {
    const parsed = parseExport(
      JSON.stringify({
        tag: '#2PP',
        buildings: [
          { data: 1000001, lvl: 15 },
          { data: 1000008, lvl: 18, timer: 300 }, // Cannon ends in 5 min (should be IGNORED)
        ],
        heroes: [{ data: 28000000, lvl: 80, timer: 3600 }], // BK ends in 60 min
        units: [{ data: 4000000, lvl: 10, timer: 1800 }],   // Barbarian ends in 30 min
      }),
      { dataset, idMap, now: T0 },
    );
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));

    const next = computeNextPollAt(parsed.village, dataset, T0);
    expect(next).not.toBeNull();
    expect(next!.reason).toBe('event');
    expect(next!.at).toBe(T0 + 1800 * 1000 + DEFAULT_EVENT_DELAY_MS);
  });

  it('falls back to safety-net poll when only building upgrades or no upgrades are running', () => {
    const parsed = parseExport(
      JSON.stringify({
        tag: '#2PP',
        buildings: [
          { data: 1000001, lvl: 15 },
          { data: 1000008, lvl: 18, timer: 300 },
        ],
      }),
      { dataset, idMap, now: T0 },
    );
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));

    const next = computeNextPollAt(parsed.village, dataset, T0);
    expect(next).toEqual({
      at: T0 + DEFAULT_SAFETY_INTERVAL_MS,
      reason: 'safety',
    });

    // When lastApiSyncAt is present, safety poll anchors to lastApiSyncAt
    const syncedAt = T0 + 60 * 60 * 1000;
    const afterSync = computeNextPollAt({ ...parsed.village, lastApiSyncAt: syncedAt }, dataset, syncedAt);
    expect(afterSync).toEqual({
      at: syncedAt + DEFAULT_SAFETY_INTERVAL_MS,
      reason: 'safety',
    });
  });

  it('picks safety poll if the event-driven check is further out than safetyIntervalMs', () => {
    const parsed = parseExport(
      JSON.stringify({
        tag: '#2PP',
        buildings: [{ data: 1000001, lvl: 15 }],
        heroes: [{ data: 28000000, lvl: 80, timer: 24 * 3600 }], // 24h > 4h safety interval
      }),
      { dataset, idMap, now: T0 },
    );
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));

    const next = computeNextPollAt(parsed.village, dataset, T0);
    expect(next?.reason).toBe('safety');
    expect(next?.at).toBe(T0 + DEFAULT_SAFETY_INTERVAL_MS);
  });

  it('computes exponential backoff with cap and Retry-After support', () => {
    expect(computeBackoffMs(0)).toBe(0);
    expect(computeBackoffMs(1)).toBe(DEFAULT_BACKOFF_BASE_MS);
    expect(computeBackoffMs(2)).toBe(DEFAULT_BACKOFF_BASE_MS * 2);
    expect(computeBackoffMs(3)).toBe(DEFAULT_BACKOFF_BASE_MS * 4);
    expect(computeBackoffMs(100)).toBe(DEFAULT_BACKOFF_MAX_MS);

    // Retry-After overrides when larger than exponential backoff
    expect(computeBackoffMs(1, 300)).toBe(300_000);
    // Exponential backoff wins when larger than Retry-After
    expect(computeBackoffMs(4, 10)).toBe(DEFAULT_BACKOFF_BASE_MS * 8);
  });
});
