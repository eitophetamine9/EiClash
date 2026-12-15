import { describe, expect, it } from 'vitest';
import discountsData from '@eiclashtracker/data/discounts.json';
import type { DiscountConfig } from '../src/types';
import { activeDiscounts, applyCostDiscount, applyTimeDiscount, getItemMultipliers } from '../src/discounts';

const discounts = discountsData as unknown as DiscountConfig;

describe('discounts', () => {
  it('returns multiplier 1 when no discount is selected', () => {
    const m = getItemMultipliers(discounts, {}, { id: 1000008, category: 'building', village: 'home', queue: 'builder' });
    expect(m).toEqual({ cost: 1, time: 1 });
    expect(activeDiscounts(discounts, {})).toHaveLength(0);
  });

  it('applies Gold Pass tiers to buildings and lab troops, but excludes walls and equipment', () => {
    const sel = { goldPass: '20' };
    const cannon = getItemMultipliers(discounts, sel, { id: 1000008, category: 'building', village: 'home', queue: 'builder' });
    expect(cannon).toEqual({ cost: 0.8, time: 0.8 });

    const barb = getItemMultipliers(discounts, sel, { id: 4000000, category: 'troop', village: 'home', queue: 'lab' });
    expect(barb).toEqual({ cost: 0.8, time: 0.8 });

    const wall = getItemMultipliers(discounts, sel, { id: 1000010, category: 'wall', village: 'home', queue: 'builder' });
    expect(wall).toEqual({ cost: 1, time: 1 });

    const equip = getItemMultipliers(discounts, sel, { id: 90000010, category: 'equipment', village: 'home', queue: 'blacksmith' });
    expect(equip).toEqual({ cost: 1, time: 1 });
  });

  it('stacks Gold Pass and Season Boost multiplicatively by default, or additively when configured', () => {
    const sel = { goldPass: '20', seasonBoost: 'builder-10' };
    const building = { id: 1000008, category: 'building' as const, village: 'home' as const, queue: 'builder' as const };

    const mult = getItemMultipliers(discounts, sel, building);
    expect(mult.cost).toBeCloseTo(0.72, 6);
    expect(mult.time).toBeCloseTo(0.72, 6);

    const additiveConfig: DiscountConfig = { ...discounts, stacking: 'add' };
    const add = getItemMultipliers(additiveConfig, sel, building);
    expect(add.cost).toBeCloseTo(0.7, 6);
    expect(add.time).toBeCloseTo(0.7, 6);

    // Season boost builder-10 should not stack onto lab
    const troop = getItemMultipliers(discounts, sel, { id: 4000000, category: 'troop', village: 'home', queue: 'lab' });
    expect(troop).toEqual({ cost: 0.8, time: 0.8 });
  });

  it('exposes non-placeholder Season Boost variants including Hammer Jam', () => {
    const list = activeDiscounts(discounts, { goldPass: '15', seasonBoost: 'all-10' });
    expect(list).toHaveLength(2);
    const gp = list.find((d) => d.ruleId === 'goldPass');
    const sb = list.find((d) => d.ruleId === 'seasonBoost');
    expect(gp?.verified).toBe(false);
    expect(gp?.placeholder).toBe(false);
    expect(sb?.placeholder).toBe(false);
    expect(sb?.tierLabel).not.toContain('placeholder');

    const building = { id: 1000008, category: 'building' as const, village: 'home' as const, queue: 'builder' as const };
    const troop = { id: 4000000, category: 'troop' as const, village: 'home' as const, queue: 'lab' as const };
    const pet = { id: 73000000, category: 'pet' as const, village: 'home' as const, queue: 'pet' as const };

    expect(getItemMultipliers(discounts, { seasonBoost: 'builder-20' }, building)).toEqual({ cost: 0.8, time: 0.8 });
    expect(getItemMultipliers(discounts, { seasonBoost: 'builder-20' }, troop)).toEqual({ cost: 1, time: 1 });

    expect(getItemMultipliers(discounts, { seasonBoost: 'lab-20' }, troop)).toEqual({ cost: 0.8, time: 0.8 });
    expect(getItemMultipliers(discounts, { seasonBoost: 'lab-20' }, building)).toEqual({ cost: 1, time: 1 });

    expect(getItemMultipliers(discounts, { seasonBoost: 'hammer-jam-cost' }, building)).toEqual({ cost: 0.5, time: 1 });
    expect(getItemMultipliers(discounts, { seasonBoost: 'hammer-jam-cost' }, pet)).toEqual({ cost: 0.5, time: 1 });

    expect(getItemMultipliers(discounts, { seasonBoost: 'hammer-jam-full' }, building)).toEqual({ cost: 0.5, time: 0.5 });
    expect(getItemMultipliers(discounts, { seasonBoost: 'hammer-jam-full' }, troop)).toEqual({ cost: 0.5, time: 0.5 });
    expect(getItemMultipliers(discounts, { seasonBoost: 'hammer-jam-full' }, pet)).toEqual({ cost: 0.5, time: 0.5 });
  });

  it('applies rounding rules to costs and times', () => {
    const floorCfg: DiscountConfig = { ...discounts, rounding: { cost: 'floor', time: 'ceil' } };
    expect(applyCostDiscount({ Gold: 1001 }, 0.8, floorCfg)).toEqual({ Gold: 800 });
    expect(applyTimeDiscount(101, 0.8, floorCfg)).toBe(81);
    expect(applyTimeDiscount(0, 0.8, floorCfg)).toBe(0);
  });
});
