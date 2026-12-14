import type {
  Cost,
  DatasetItem,
  DiscountConfig,
  DiscountRule,
  DiscountSelection,
  DiscountTier,
  Queue,
  VillageType,
} from './types';

export interface Multipliers {
  cost: number;
  time: number;
}

export interface AppliedDiscountInfo {
  ruleId: string;
  ruleLabel: string;
  tierId: string;
  tierLabel: string;
  placeholder: boolean;
  verified: boolean;
}

function roundWith(value: number, mode: 'round' | 'floor' | 'ceil'): number {
  if (mode === 'floor') return Math.floor(value);
  if (mode === 'ceil') return Math.ceil(value);
  return Math.round(value);
}

export function findSelectedTier(rule: DiscountRule, selection: DiscountSelection): DiscountTier | null {
  const tierId = selection[rule.id];
  if (!tierId) return null;
  return rule.tiers.find((t) => t.id === tierId) ?? null;
}

/** Return the active discount rules/tiers selected by the user. */
export function activeDiscounts(config: DiscountConfig, selection: DiscountSelection): AppliedDiscountInfo[] {
  const out: AppliedDiscountInfo[] = [];
  for (const rule of config.rules) {
    const tier = findSelectedTier(rule, selection);
    if (!tier) continue;
    out.push({
      ruleId: rule.id,
      ruleLabel: rule.label,
      tierId: tier.id,
      tierLabel: tier.label,
      placeholder: Boolean(rule.placeholder || tier.placeholder),
      verified: rule.verified,
    });
  }
  return out;
}

/**
 * Compute cost & time multipliers for an item under the chosen discount rules.
 * Rules can stack multiplicatively (default) or additively, configured in discounts.json.
 */
export function getItemMultipliers(
  config: DiscountConfig,
  selection: DiscountSelection,
  item: Pick<DatasetItem, 'id' | 'category' | 'village' | 'queue'>,
  queueOverride?: Queue,
): Multipliers {
  const queue = queueOverride ?? item.queue;
  let costMult = 1;
  let timeMult = 1;
  let costReductionSum = 0;
  let timeReductionSum = 0;

  for (const rule of config.rules) {
    const tier = findSelectedTier(rule, selection);
    if (!tier) continue;
    if (!rule.villages.includes(item.village)) continue;
    if (rule.excludeCategories.includes(item.category)) continue;
    if (rule.excludeItemIds?.includes(item.id)) continue;

    for (const effect of tier.effects) {
      if (!effect.queues.includes(queue)) continue;
      if (config.stacking === 'add') {
        costReductionSum += Math.max(0, 1 - effect.cost);
        timeReductionSum += Math.max(0, 1 - effect.time);
      } else {
        costMult *= effect.cost;
        timeMult *= effect.time;
      }
    }
  }

  if (config.stacking === 'add') {
    costMult = Math.max(0, 1 - costReductionSum);
    timeMult = Math.max(0, 1 - timeReductionSum);
  }

  return {
    cost: Math.max(0, Math.min(1, costMult)),
    time: Math.max(0, Math.min(1, timeMult)),
  };
}

/** Compute multipliers for a generic village + queue (e.g. Town Hall weapon upgrades). */
export function getQueueMultipliers(
  config: DiscountConfig,
  selection: DiscountSelection,
  village: VillageType,
  queue: Queue,
): Multipliers {
  return getItemMultipliers(config, selection, { id: -1, category: 'building', village, queue });
}

export function applyCostDiscount(cost: Cost, multiplier: number, config: DiscountConfig): Cost {
  if (multiplier === 1) return { ...cost };
  const out: Cost = {};
  for (const [resource, amount] of Object.entries(cost)) {
    const discounted = roundWith(amount * multiplier, config.rounding.cost);
    if (discounted > 0) out[resource] = discounted;
  }
  return out;
}

export function applyTimeDiscount(seconds: number, multiplier: number, config: DiscountConfig): number {
  if (seconds <= 0) return 0;
  if (multiplier === 1) return seconds;
  return Math.max(0, roundWith(seconds * multiplier, config.rounding.time));
}
