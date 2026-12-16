import {
  applyCostDiscount,
  applyTimeDiscount,
  getItem,
  getItemMultipliers,
  getLevel,
  getVillageHelpers,
  type Category,
  type Cost,
  type Dataset,
  type DiscountConfig,
  type DiscountSelection,
  type Queue,
  type UpgradeKind,
  type Village,
  type VillageProgress,
  type VillageType,
} from '@eiclashtracker/core';

export const PLAN_STORAGE_KEY = 'eiclashtracker:plan:v1';

const HOME_BUILDER_HUT_ID = 1000015;
const HOME_BOB_HUT_ID = 1000064;
const BUILDER_OTTO_OUTPOST_ID = 1000078;

export interface PlannedUpgradeStep {
  id: string;
  groupUid?: string;
  itemId: number;
  village: VillageType;
  kind: UpgradeKind;
  fromLevel: number;
  toLevel: number;
}

export interface TimelineBar {
  id: string;
  stepId?: string;
  activeUpgradeId?: string;
  itemId: number;
  itemName: string;
  category: Category;
  village: VillageType;
  kind: UpgradeKind;
  fromLevel: number;
  toLevel: number;
  queue: Queue;
  laneId: string;
  laneLabel: string;
  startMs: number;
  endMs: number;
  durationSec: number;
  isActive: boolean;
  cost: Cost;
}

export interface TimelineLane {
  id: string;
  label: string;
  queue: 'builder' | 'lab' | 'pet';
  freeAtMs: number;
  bars: TimelineBar[];
}

export interface TimelineSimulation {
  now: number;
  villageType: VillageType;
  builderCount: number;
  lanes: TimelineLane[];
  bars: TimelineBar[];
  makespanSec: number;
  finishAtMs: number;
  totalCost: Cost;
  skippedStepIds: string[];
}

export interface SimulateTimelineOptions {
  dataset: Dataset;
  discounts: DiscountConfig;
  discountSelection: DiscountSelection;
  now: number;
  villageType: VillageType;
  builderCountOverride?: number;
}

function addCostTo(target: Cost, addition: Cost): void {
  for (const [res, amt] of Object.entries(addition)) {
    if (amt > 0) {
      target[res] = (target[res] ?? 0) + amt;
    }
  }
}

export function resolveBuilderCount(village: Village, villageType: VillageType): number {
  if (villageType === 'builderBase') {
    const hasOtto = village.groups.some(
      (g) => g.village === 'builderBase' && g.itemId === BUILDER_OTTO_OUTPOST_ID && g.level.value > 0,
    );
    return hasOtto ? 2 : 1;
  }

  let huts = 0;
  let hasBob = false;
  for (const g of village.groups) {
    if (g.village !== 'home') continue;
    if (g.itemId === HOME_BUILDER_HUT_ID) huts += g.count;
    if (g.itemId === HOME_BOB_HUT_ID && g.level.value > 0) hasBob = true;
  }
  const total = (huts > 0 ? huts : 5) + (hasBob ? 1 : 0);
  return Math.max(1, Math.min(6, total));
}

function stepRawCostAndTime(
  dataset: Dataset,
  step: PlannedUpgradeStep,
): { cost: Cost; timeSec: number } | null {
  const item = getItem(dataset, step.itemId);
  if (!item) return null;

  if (step.kind === 'supercharge') {
    const scRow = item.supercharge?.levels.find((l) => l.level === step.toLevel);
    if (!scRow) return null;
    return { cost: scRow.cost, timeSec: scRow.time };
  }

  if (step.kind === 'weapon') {
    const hallData = dataset.halls[item.village]?.[String(step.fromLevel)];
    const wRow = hallData?.weapon?.levels.find((l) => l.level === step.toLevel);
    if (!wRow) return null;
    return { cost: wRow.cost, timeSec: wRow.time };
  }

  const lvlRow = getLevel(item, step.toLevel);
  if (!lvlRow) return null;
  return { cost: lvlRow.cost, timeSec: lvlRow.time };
}

function pickEarliestLane(lanes: TimelineLane[], queue: 'builder' | 'lab' | 'pet'): TimelineLane | null {
  let best: TimelineLane | null = null;
  for (const lane of lanes) {
    if (lane.queue !== queue) continue;
    if (!best || lane.freeAtMs < best.freeAtMs) {
      best = lane;
    }
  }
  return best;
}

/**
 * Simulate multi-builder, laboratory, and pet house upgrade scheduling.
 * Seeds currently running `in_progress` timers into lanes first, then assigns
 * queued steps to the earliest free lane for their queue with active discounts applied.
 */
export function simulateTimeline(
  village: Village,
  steps: PlannedUpgradeStep[],
  options: SimulateTimelineOptions,
): TimelineSimulation {
  const { dataset, discounts, discountSelection, now, villageType } = options;
  const builderCount =
    options.builderCountOverride !== undefined
      ? Math.max(1, Math.min(6, Math.floor(options.builderCountOverride)))
      : resolveBuilderCount(village, villageType);
  const helpers = getVillageHelpers(village, dataset, village.townHall.value);
  const builderSpeedFactor =
    villageType === 'home' && helpers.builderApprentice.dailySavedSec > 0
      ? builderCount / (builderCount + helpers.builderApprentice.dailySavedSec / 86400)
      : 1;
  const labSpeedFactor =
    villageType === 'home' && helpers.labAssistant.dailySavedSec > 0
      ? 1 / (1 + helpers.labAssistant.dailySavedSec / 86400)
      : 1;

  const lanes: TimelineLane[] = [];
  for (let i = 1; i <= builderCount; i += 1) {
    lanes.push({
      id: `builder-${i}`,
      label: villageType === 'builderBase' ? (i === 1 ? 'Master Builder' : 'O.T.T.O Builder') : `Builder ${i}`,
      queue: 'builder',
      freeAtMs: now,
      bars: [],
    });
  }

  lanes.push({
    id: 'lab-1',
    label: villageType === 'builderBase' ? 'Star Laboratory' : 'Laboratory',
    queue: 'lab',
    freeAtMs: now,
    bars: [],
  });

  if (villageType === 'home') {
    lanes.push({
      id: 'pet-1',
      label: 'Pet House',
      queue: 'pet',
      freeAtMs: now,
      bars: [],
    });
  }

  const allBars: TimelineBar[] = [];

  // 1. Seed currently running in_progress timers for this village
  const running = village.upgrades
    .filter((u) => u.village === villageType && u.status === 'in_progress' && u.endsAt > now)
    .sort((a, b) => a.endsAt - b.endsAt);

  for (const u of running) {
    const item = getItem(dataset, u.itemId);
    const queue = item?.queue === 'lab' || item?.queue === 'pet' ? item.queue : 'builder';
    const lane = pickEarliestLane(lanes, queue);
    if (!lane) continue;

    const startMs = Math.max(now, lane.freeAtMs);
    const endMs = Math.max(startMs, u.endsAt);
    const bar: TimelineBar = {
      id: `active-${u.id}`,
      activeUpgradeId: u.id,
      itemId: u.itemId,
      itemName: item?.name ?? `Item #${u.itemId}`,
      category: item?.category ?? 'building',
      village: villageType,
      kind: u.kind,
      fromLevel: u.fromLevel,
      toLevel: u.toLevel,
      queue,
      laneId: lane.id,
      laneLabel: lane.label,
      startMs,
      endMs,
      durationSec: Math.max(0, Math.round((endMs - startMs) / 1000)),
      isActive: true,
      cost: {},
    };
    lane.bars.push(bar);
    lane.freeAtMs = endMs;
    allBars.push(bar);
  }

  // 2. Schedule planned queued steps onto the earliest free lane for each step's queue
  const totalCost: Cost = {};
  const skippedStepIds: string[] = [];

  for (const step of steps) {
    if (step.village !== villageType) continue;
    const item = getItem(dataset, step.itemId);
    if (!item) {
      skippedStepIds.push(step.id);
      continue;
    }
    if (item.queue !== 'builder' && item.queue !== 'lab' && item.queue !== 'pet') {
      skippedStepIds.push(step.id);
      continue;
    }

    const raw = stepRawCostAndTime(dataset, step);
    if (!raw) {
      skippedStepIds.push(step.id);
      continue;
    }

    const lane = pickEarliestLane(lanes, item.queue);
    if (!lane) {
      skippedStepIds.push(step.id);
      continue;
    }

    const mult = getItemMultipliers(discounts, discountSelection, item);
    const baseDiscountedSec = applyTimeDiscount(raw.timeSec, mult.time, discounts);
    const speedFactor =
      item.queue === 'builder' ? builderSpeedFactor : item.queue === 'lab' ? labSpeedFactor : 1;
    const discountedSec =
      baseDiscountedSec > 0 ? Math.max(1, Math.round(baseDiscountedSec * speedFactor)) : 0;
    const discountedCost = applyCostDiscount(raw.cost, mult.cost, discounts);
    addCostTo(totalCost, discountedCost);

    const startMs = lane.freeAtMs;
    const endMs = startMs + discountedSec * 1000;
    const bar: TimelineBar = {
      id: `plan-${step.id}`,
      stepId: step.id,
      itemId: item.id,
      itemName: item.name,
      category: item.category,
      village: villageType,
      kind: step.kind,
      fromLevel: step.fromLevel,
      toLevel: step.toLevel,
      queue: item.queue,
      laneId: lane.id,
      laneLabel: lane.label,
      startMs,
      endMs,
      durationSec: discountedSec,
      isActive: false,
      cost: discountedCost,
    };
    lane.bars.push(bar);
    lane.freeAtMs = endMs;
    allBars.push(bar);
  }

  let finishAtMs = now;
  for (const lane of lanes) {
    if (lane.freeAtMs > finishAtMs) {
      finishAtMs = lane.freeAtMs;
    }
  }

  return {
    now,
    villageType,
    builderCount,
    lanes,
    bars: allBars,
    makespanSec: Math.max(0, Math.round((finishAtMs - now) / 1000)),
    finishAtMs,
    totalCost,
    skippedStepIds,
  };
}

/**
 * Generate a balanced 1-click "Auto-plan" queue of up to `count` unmaxed upgrades
 * (1 lab + 1 pet if available + shortest builder upgrades) for the active village.
 */
export function suggestQuickQueue(
  village: Village,
  progress: VillageProgress,
  options: { dataset: Dataset; count?: number },
): PlannedUpgradeStep[] {
  const maxSteps = options.count ?? 6;
  const busyUids = new Set(
    village.upgrades
      .filter((u) => u.village === progress.villageType && u.status === 'in_progress')
      .map((u) => u.groupUid),
  );

  interface Candidate {
    groupUid: string;
    itemId: number;
    queue: 'builder' | 'lab' | 'pet';
    fromLevel: number;
    toLevel: number;
    timeSec: number;
    priority: number;
  }

  const candidates: Candidate[] = [];
  for (const entry of progress.items) {
    const item = entry.item;
    if (item.category === 'wall' || item.category === 'equipment') continue;
    if (item.queue !== 'builder' && item.queue !== 'lab' && item.queue !== 'pet') continue;

    for (const g of entry.groups) {
      if (g.unbuilt || !g.groupUid) continue;
      if (g.activeUpgradeId || busyUids.has(g.groupUid)) continue;
      if (g.level >= g.targetMax) continue;
      const nextRow = getLevel(item, g.level + 1);
      if (!nextRow || nextRow.time <= 0) continue;

      // Slightly prefer heroes & offense/core buildings, then shortest duration
      const priority = item.category === 'hero' ? 1 : item.category === 'building' ? 2 : 3;
      candidates.push({
        groupUid: g.groupUid,
        itemId: item.id,
        queue: item.queue,
        fromLevel: g.level,
        toLevel: g.level + 1,
        timeSec: nextRow.time,
        priority,
      });
    }
  }

  const bySpeed = (a: Candidate, b: Candidate) =>
    a.timeSec - b.timeSec || a.priority - b.priority || a.itemId - b.itemId;

  const labCandidates = candidates.filter((c) => c.queue === 'lab').sort(bySpeed);
  const petCandidates = candidates.filter((c) => c.queue === 'pet').sort(bySpeed);
  const builderCandidates = candidates.filter((c) => c.queue === 'builder').sort(bySpeed);

  const chosen: Candidate[] = [];
  const usedItems = new Set<string>();

  const pushUnique = (c: Candidate | undefined) => {
    if (!c || chosen.length >= maxSteps) return;
    const key = `${c.groupUid}:${c.toLevel}`;
    if (usedItems.has(key)) return;
    usedItems.add(key);
    chosen.push(c);
  };

  // Pick 1 lab and 1 pet upgrade first so parallel queues stay busy
  pushUnique(labCandidates[0]);
  pushUnique(petCandidates[0]);

  // Fill remaining slots with builder upgrades, then any leftover lab/pet
  for (const c of builderCandidates) {
    if (chosen.length >= maxSteps) break;
    pushUnique(c);
  }
  for (const c of labCandidates.slice(1)) {
    if (chosen.length >= maxSteps) break;
    pushUnique(c);
  }
  for (const c of petCandidates.slice(1)) {
    if (chosen.length >= maxSteps) break;
    pushUnique(c);
  }

  return chosen.map((c, idx) => ({
    id: `auto-${progress.villageType}-${c.itemId}-${c.toLevel}-${idx}`,
    groupUid: c.groupUid,
    itemId: c.itemId,
    village: progress.villageType,
    kind: 'level' as const,
    fromLevel: c.fromLevel,
    toLevel: c.toLevel,
  }));
}

function planKey(villageId: string, villageType: VillageType): string {
  return `${villageId}::${villageType}`;
}

function readAllPlans(): Record<string, PlannedUpgradeStep[]> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(PLAN_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, PlannedUpgradeStep[]>;
  } catch {
    return {};
  }
}

export function loadPlanQueue(villageId: string, villageType: VillageType): PlannedUpgradeStep[] {
  const all = readAllPlans();
  const list = all[planKey(villageId, villageType)];
  return Array.isArray(list) ? list : [];
}

export function savePlanQueue(
  villageId: string,
  villageType: VillageType,
  steps: PlannedUpgradeStep[],
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const all = readAllPlans();
    all[planKey(villageId, villageType)] = steps;
    window.localStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }
}
