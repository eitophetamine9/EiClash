import upgradesJson from '@eiclashtracker/data/upgrades.json';
import idMapJson from '@eiclashtracker/data/id-map.json';
import discountsJson from '@eiclashtracker/data/discounts.json';
import type { Dataset, DiscountConfig, IdMap } from '@eiclashtracker/core';

export const dataset = upgradesJson as unknown as Dataset;
export const idMap = idMapJson as unknown as IdMap;
export const discountConfig = discountsJson as unknown as DiscountConfig;
