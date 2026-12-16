import upgradesJson from '@eiclashtracker/data/upgrades.json';
import idMapJson from '@eiclashtracker/data/id-map.json';
import discountsJson from '@eiclashtracker/data/discounts.json';
import combatJson from '@eiclashtracker/data/combat.json';
import type { CombatDataset, Dataset, DiscountConfig, IdMap } from '@eiclashtracker/core';

export const dataset = upgradesJson as unknown as Dataset;
export const idMap = idMapJson as unknown as IdMap;
export const discountConfig = discountsJson as unknown as DiscountConfig;
export const combatDataset = combatJson as unknown as CombatDataset;
