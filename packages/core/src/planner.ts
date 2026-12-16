import type {
  Cost,
  Dataset,
  DiscountConfig,
  DiscountSelection,
  UpgradeKind,
  Village,
  VillageType,
} from './types';
import { getItem, getLevel } from './dataset';
import { applyCostDiscount, applyTimeDiscount, getItemMultipliers, getQueueMultipliers } from './discounts';
import { calculateProgress, countBuilders, getVillageHelpers } from './progress';
import { activeUpgrades } from './upgrades';
import { addCost } from './util';

export type PlannerQueue = 'builder' | 'lab' | 'pet';

export interface PlannedUpgradeStep {
  id: string;
  itemId: number;
  groupUid?: string;
  kind: 'level' | 'supercharge' | 'weapon';
  fromLevel: number;
  toLevel: number;
}

export interface ScheduledSlotItem {
  stepId: string;
  itemId: number;
  itemName: string;
  queue: PlannerQueue;
  laneIndex: number;
  kind: UpgradeKind;
  fromLevel: number;
  toLevel: number;
  startAt: number;
  endAt: number;
  durationSec: number;
  cost: Cost;
  isActive?: boolean;
}

export interface PlannerOptions {
  dataset: Dataset;
  discounts: DiscountConfig;
  discountSelection: DiscountSelection;
  now: number;
  villageType?: VillageType;
}

export interface TimelineSimulation {
  lanes: {
    builderCount: number;
    items: ScheduledSlotItem[];
  };
  totalCost: Cost;
  makespanEndAt: number;
  totalPlannedDurationSec: number;
}

function isPlannerQueue(queue: string | undefined): queue is PlannerQueue {
  return queue === 'builder' || queue === 'lab' || queue === 'pet';
}

function pickEarliestLane(freeAt: number[]): number {
  let best = 0;
  for (let i = 1; i < freeAt.length; i++) {
    if (freeAt[i]! < freeAt[best]!) {
      best = i;
    }
  }
  return best;
}

/**
 * Simulates parallel Builder, Lab, and Pet queues by seeding active in-progress
 * timers and scheduling planned upgrade steps onto the earliest available lane.
 */
export function simulateTimeline(
  village: Village,
  queueSteps: PlannedUpgradeStep[],
  opts: PlannerOptions,
): TimelineSimulation {
  const { dataset, discounts, discountSelection, now } = opts;
  const villageType: VillageType = opts.villageType ?? 'home';
  const builderCount = countBuilders(village, villageType);
  const currentHall = villageType === 'home' ? village.townHall.value : (village.builderHall?.value ?? 1);
  const helpers = getVillageHelpers(village, dataset, village.townHall.value);
  const builderSpeedFactor =
    villageType === 'home' && helpers.builderApprentice.dailySavedSec > 0
      ? builderCount / (builderCount + helpers.builderApprentice.dailySavedSec / 86400)
      : 1;
  const labSpeedFactor =
    villageType === 'home' && helpers.labAssistant.dailySavedSec > 0
      ? 1 / (1 + helpers.labAssistant.dailySavedSec / 86400)
      : 1;

  const laneFreeAt: Record<PlannerQueue, number[]> = {
    builder: Array.from({ length: builderCount }, () => now),
    lab: [now],
    pet: [now],
  };

  const items: ScheduledSlotItem[] = [];
  const totalCost: Cost = {};
  let totalPlannedDurationSec = 0;

  // 1. Seed lanes with currently running in_progress upgrades for this villageType
  const running = activeUpgrades(village)
    .filter((u) => u.village === villageType)
    .sort((a, b) => a.endsAt - b.endsAt || a.id.localeCompare(b.id));

  for (const u of running) {
    const item = getItem(dataset, u.itemId);
    const rawQueue = u.kind === 'weapon' ? 'builder' : item?.queue;
    if (!isPlannerQueue(rawQueue)) continue;

    const lanes = laneFreeAt[rawQueue];
    const laneIndex = pickEarliestLane(lanes);
    const startAt = now;
    const endAt = Math.max(now, u.endsAt);
    const durationSec = Math.ceil((endAt - startAt) / 1000);

    lanes[laneIndex] = Math.max(lanes[laneIndex]!, endAt);
    items.push({
      stepId: u.id,
      itemId: u.itemId,
      itemName: item?.name ?? `Item ${u.itemId}`,
      queue: rawQueue,
      laneIndex,
      kind: u.kind,
      fromLevel: u.fromLevel,
      toLevel: u.toLevel,
      startAt,
      endAt,
      durationSec,
      cost: {},
      isActive: true,
    });
  }

  // 2. Schedule each planned step onto the earliest-available lane for its queue
  for (const step of queueSteps) {
    const item = getItem(dataset, step.itemId);
    if (!item || item.village !== villageType) continue;

    const rawQueue = step.kind === 'weapon' ? 'builder' : item.queue;
    if (!isPlannerQueue(rawQueue)) continue;

    let rawCost: Cost = {};
    let rawTime = 0;
    let mult = getItemMultipliers(discounts, discountSelection, item);

    if (step.kind === 'level') {
      const row = getLevel(item, step.toLevel);
      if (!row) continue;
      rawCost = row.cost;
      rawTime = row.time;
    } else if (step.kind === 'supercharge') {
      const sRow = item.supercharge?.levels.find((l) => l.level === step.toLevel);
      if (!sRow) continue;
      rawCost = sRow.cost;
      rawTime = sRow.time;
    } else {
      const hallSpec = dataset.halls[villageType][String(currentHall)];
      const wRow = hallSpec?.weapon?.levels.find((l) => l.level === step.toLevel);
      if (!wRow) continue;
      rawCost = wRow.cost;
      rawTime = wRow.time;
      mult = getQueueMultipliers(discounts, discountSelection, villageType, 'builder');
    }

    const cost = applyCostDiscount(rawCost, mult.cost, discounts);
    const baseDurationSec = applyTimeDiscount(rawTime, mult.time, discounts);
    const speedFactor = rawQueue === 'builder' ? builderSpeedFactor : rawQueue === 'lab' ? labSpeedFactor : 1;
    const durationSec = baseDurationSec > 0 ? Math.max(1, Math.round(baseDurationSec * speedFactor)) : 0;

    const lanes = laneFreeAt[rawQueue];
    const laneIndex = pickEarliestLane(lanes);
    const startAt = lanes[laneIndex]!;
    const endAt = startAt + durationSec * 1000;
    lanes[laneIndex] = endAt;

    addCost(totalCost, cost, 1);
    totalPlannedDurationSec += durationSec;

    items.push({
      stepId: step.id,
      itemId: item.id,
      itemName: item.name,
      queue: rawQueue,
      laneIndex,
      kind: step.kind,
      fromLevel: step.fromLevel,
      toLevel: step.toLevel,
      startAt,
      endAt,
      durationSec,
      cost,
    });
  }

  let makespanEndAt = now;
  for (const slot of items) {
    if (slot.endAt > makespanEndAt) {
      makespanEndAt = slot.endAt;
    }
  }

  return {
    lanes: {
      builderCount,
      items,
    },
    totalCost,
    makespanEndAt,
    totalPlannedDurationSec,
  };
}

interface CandidateStep {
  queue: PlannerQueue;
  durationSec: number;
  step: PlannedUpgradeStep;
}

/**
 * Suggests the next shortest non-zero-time unmaxed upgrades (a mix of builder + lab)
 * for one-click "Auto-plan".
 */
export function suggestQuickQueue(
  village: Village,
  opts: PlannerOptions,
  limit = 6,
): PlannedUpgradeStep[] {
  if (limit <= 0) return [];

  const { dataset, discounts, discountSelection } = opts;
  const progress = calculateProgress(village, {
    ...opts,
    includeSupercharges: true,
  });

  const builderCandidates: CandidateStep[] = [];
  const labCandidates: CandidateStep[] = [];
  const petCandidates: CandidateStep[] = [];

  for (const itemProg of progress.items) {
    const { item } = itemProg;
    if (!isPlannerQueue(item.queue)) continue;
    const mult = getItemMultipliers(discounts, discountSelection, item);

    for (const g of itemProg.groups) {
      if (g.unbuilt) continue;
      if (g.activeUpgradeId && g.count === 1) continue;

      if (g.level < g.targetMax) {
        const nextLvl = g.level + 1;
        const row = getLevel(item, nextLvl);
        if (!row || row.time <= 0) continue;
        const durationSec = applyTimeDiscount(row.time, mult.time, discounts);
        if (durationSec <= 0) continue;

        const candidate: CandidateStep = {
          queue: item.queue,
          durationSec,
          step: {
            id: `quick-${item.id}-${g.groupUid ?? 'grp'}-lvl-${nextLvl}`,
            itemId: item.id,
            groupUid: g.groupUid,
            kind: 'level',
            fromLevel: g.level,
            toLevel: nextLvl,
          },
        };

        if (item.queue === 'builder') builderCandidates.push(candidate);
        else if (item.queue === 'lab') labCandidates.push(candidate);
        else petCandidates.push(candidate);
      } else if (g.supercharge && g.supercharge.current < g.supercharge.max && !g.supercharge.upgradingTo) {
        const nextSc = g.supercharge.current + 1;
        const sRow = item.supercharge?.levels.find((l) => l.level === nextSc);
        if (!sRow || sRow.time <= 0) continue;
        const durationSec = applyTimeDiscount(sRow.time, mult.time, discounts);
        if (durationSec <= 0) continue;

        builderCandidates.push({
          queue: 'builder',
          durationSec,
          step: {
            id: `quick-${item.id}-${g.groupUid ?? 'grp'}-sc-${nextSc}`,
            itemId: item.id,
            groupUid: g.groupUid,
            kind: 'supercharge',
            fromLevel: g.supercharge.current,
            toLevel: nextSc,
          },
        });
      }
    }
  }

  const byShortest = (a: CandidateStep, b: CandidateStep) =>
    a.durationSec - b.durationSec ||
    a.step.itemId - b.step.itemId ||
    a.step.fromLevel - b.step.fromLevel;

  builderCandidates.sort(byShortest);
  labCandidates.sort(byShortest);
  petCandidates.sort(byShortest);

  const selected: CandidateStep[] = [];
  const labTarget =
    labCandidates.length > 0 && builderCandidates.length > 0 && limit >= 2
      ? Math.min(labCandidates.length, Math.max(1, Math.floor(limit / 3)))
      : 0;

  for (let i = 0; i < labTarget; i++) {
    selected.push(labCandidates[i]!);
  }

  const remainingPool = [
    ...builderCandidates,
    ...labCandidates.slice(labTarget),
    ...petCandidates,
  ].sort(byShortest);

  for (const cand of remainingPool) {
    if (selected.length >= limit) break;
    selected.push(cand);
  }

  selected.sort(byShortest);
  return selected.map((c) => c.step);
}
