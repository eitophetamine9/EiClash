import { describe, expect, it } from 'vitest';
import {
  clampStep,
  hasSeenTour,
  markTourSeen,
  TOUR_STEPS,
  TOUR_STORAGE_KEY,
  tourSelector,
} from '../src/tutorialSteps';

describe('InteractiveTutorial step definitions & persistence', () => {
  it('defines all 6 curated dashboard & base builder tour steps with unique targets and valid sprites', () => {
    expect(TOUR_STEPS).toHaveLength(6);
    expect(TOUR_STEPS.map((s) => s.target)).toEqual([
      'import',
      'progress',
      'discounts',
      'timers',
      'sync',
      'base-builder',
    ]);

    for (const step of TOUR_STEPS) {
      expect(step.title.length).toBeGreaterThan(3);
      expect(step.body.length).toBeGreaterThan(10);
      expect(step.sprite).toMatch(/^https:\/\/assets\.clashk\.ing\/.+\.webp$/);
      expect(tourSelector(step.target)).toBe(`[data-tour="${step.target}"]`);
    }
  });

  it('clamps step indices safely within bounds', () => {
    expect(clampStep(-3)).toBe(0);
    expect(clampStep(0)).toBe(0);
    expect(clampStep(2.9)).toBe(2);
    expect(clampStep(99)).toBe(TOUR_STEPS.length - 1);
    expect(clampStep(Number.NaN)).toBe(0);
  });

  it('persists and reads eiclashtracker:tour-seen in storage', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };

    expect(TOUR_STORAGE_KEY).toBe('eiclashtracker:tour-seen');
    expect(hasSeenTour(storage)).toBe(false);

    markTourSeen(storage);
    expect(hasSeenTour(storage)).toBe(true);
    expect(map.get(TOUR_STORAGE_KEY)).toBe('1');
  });
});
