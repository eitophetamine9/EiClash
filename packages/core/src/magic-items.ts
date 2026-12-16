import type {
  Category,
  Cost,
  Dataset,
  DatasetItem,
  DiscountConfig,
  DiscountSelection,
  Village,
  VillageType,
} from './types';
import { getItem, getLevel } from './dataset';
import { applyCostDiscount, applyTimeDiscount, getItemMultipliers } from './discounts';
import { calculateProgress, countBuilders, type VillageProgress } from './progress';
import { activeUpgrades, remainingMs } from './upgrades';

export type MagicItemId =
  | 'book_of_building'
  | 'book_of_fighting'
  | 'book_of_spells'
  | 'book_of_heroes'
  | 'book_of_everything'
  | 'hammer_of_building'
  | 'hammer_of_fighting'
  | 'hammer_of_spells'
  | 'hammer_of_heroes'
  | 'builder_potion'
  | 'research_potion'
  | 'pet_potion'
  | 'rune_of_gold'
  | 'rune_of_elixir'
  | 'rune_of_dark_elixir'
  | 'rune_of_builder_gold'
  | 'rune_of_builder_elixir'
  | 'wall_ring';

export type MagicItemKind = 'book' | 'hammer' | 'potion' | 'rune' | 'ring';

export interface MagicItemTarget {
  itemId: number;
  itemName: string;
  category: Category;
  village: VillageType;
  fromLevel: number;
  toLevel: number;
  timeSavedSec: number;
  costSaved: Cost;
  cwlHoursPerMedal?: number;
  ringsNeeded?: number;
  isRunning?: boolean;
  reason: string;
}

export interface MagicItemRecommendation {
  id: MagicItemId;
  label: string;
  spriteSlug: string;
  kind: MagicItemKind;
  cwlMedals?: number;
  headline: string;
  summary: string;
  warning?: string;
  targets: MagicItemTarget[];
}

export interface MagicItemAdvisorOptions {
  dataset: Dataset;
  discounts: DiscountConfig;
  discountSelection: DiscountSelection;
  now: number;
  villageType?: VillageType;
  progress?: VillageProgress;
  limitTargets?: number;
}

interface CandidateStep {
  item: DatasetItem;
  fromLevel: number;
  toLevel: number;
  durationSec: number;
  cost: Cost;
  isRunning: boolean;
}

function totalCostSum(cost: Cost): number {
  let sum = 0;
  for (const v of Object.values(cost)) sum += v;
  return sum;
}

function fmtHours(sec: number): string {
  const h = sec / 3600;
  if (h >= 24) {
    const d = h / 24;
    return `${d.toFixed(1)}d`;
  }
  return `${Math.round(h)}h`;
}

function collectCandidates(
  village: Village,
  progress: VillageProgress,
  opts: MagicItemAdvisorOptions,
): CandidateStep[] {
  const { dataset, discounts, discountSelection, now } = opts;
  const out: CandidateStep[] = [];
  const runningByGroup = new Map(
    activeUpgrades(village)
      .filter((u) => u.village === progress.villageType)
      .map((u) => [u.groupUid, u]),
  );

  for (const entry of progress.items) {
    const item = entry.item;
    if (item.category === 'equipment') continue;
    const mult = getItemMultipliers(discounts, discountSelection, item);

    // Track highest-value step per item so duplicates (e.g. 5 cannons) don't spam the top 3
    let bestForItem: CandidateStep | null = null;

    for (const g of entry.groups) {
      if (g.level >= g.targetMax) continue;
      const running = g.groupUid ? runningByGroup.get(g.groupUid) : undefined;
      if (running && running.kind === 'level') {
        const remSec = Math.ceil(remainingMs(running, now) / 1000);
        if (remSec <= 0) continue;
        const cand: CandidateStep = {
          item,
          fromLevel: running.fromLevel,
          toLevel: running.toLevel,
          durationSec: remSec,
          cost: {},
          isRunning: true,
        };
        if (!bestForItem || cand.durationSec > bestForItem.durationSec) bestForItem = cand;
        continue;
      }

      const nextLvl = g.level + 1;
      const row = getLevel(item, nextLvl);
      if (!row) continue;
      const durationSec = applyTimeDiscount(row.time, mult.time, discounts);
      const cost = applyCostDiscount(row.cost, mult.cost, discounts);
      const cand: CandidateStep = {
        item,
        fromLevel: g.level,
        toLevel: nextLvl,
        durationSec,
        cost,
        isRunning: false,
      };
      if (
        !bestForItem ||
        cand.durationSec > bestForItem.durationSec ||
        (cand.durationSec === bestForItem.durationSec && totalCostSum(cand.cost) > totalCostSum(bestForItem.cost))
      ) {
        bestForItem = cand;
      }
    }

    if (bestForItem) out.push(bestForItem);
  }

  return out;
}

function buildBookRec(
  id: MagicItemId,
  label: string,
  spriteSlug: string,
  candidates: CandidateStep[],
  filter: (item: DatasetItem) => boolean,
  currentHall: number,
  limit: number,
): MagicItemRecommendation {
  const eligible = candidates
    .filter((c) => filter(c.item) && c.durationSec > 0)
    .sort((a, b) => b.durationSec - a.durationSec || totalCostSum(b.cost) - totalCostSum(a.cost))
    .slice(0, limit);

  const top = eligible[0];
  const minGoodDays = id === 'book_of_heroes' ? 3 : currentHall >= 12 ? 5 : 2;
  const warning =
    top && top.durationSec < minGoodDays * 86400
      ? `Top target is only ${fmtHours(top.durationSec)} — consider holding this book for a longer upgrade.`
      : undefined;

  return {
    id,
    label,
    spriteSlug,
    kind: 'book',
    headline: top
      ? `Use on ${top.item.name} (Lv ${top.fromLevel} → ${top.toLevel})`
      : 'No eligible upgrades remaining',
    summary: top
      ? `Saves ${fmtHours(top.durationSec)} of upgrade time${top.isRunning ? ' (finishes active timer immediately)' : ''}.`
      : 'All eligible upgrades in this category are maxed for your current Hall.',
    warning,
    targets: eligible.map((c) => ({
      itemId: c.item.id,
      itemName: c.item.name,
      category: c.item.category,
      village: c.item.village,
      fromLevel: c.fromLevel,
      toLevel: c.toLevel,
      timeSavedSec: c.durationSec,
      costSaved: {},
      isRunning: c.isRunning,
      reason: c.isRunning
        ? `Currently running — finishes ${fmtHours(c.durationSec)} remaining instantly.`
        : `Longest eligible upgrade time (${fmtHours(c.durationSec)}).`,
    })),
  };
}

function buildHammerRec(
  id: MagicItemId,
  label: string,
  spriteSlug: string,
  cwlMedals: number,
  candidates: CandidateStep[],
  filter: (item: DatasetItem) => boolean,
  limit: number,
): MagicItemRecommendation {
  // Hammers cannot be used on already-running upgrades and skip BOTH time & resource cost
  const eligible = candidates
    .filter((c) => !c.isRunning && filter(c.item) && c.durationSec > 0)
    .sort((a, b) => b.durationSec - a.durationSec || totalCostSum(b.cost) - totalCostSum(a.cost))
    .slice(0, limit);

  const top = eligible[0];
  const topHoursPerMedal = top ? Number(((top.durationSec / 3600) / cwlMedals).toFixed(2)) : undefined;
  const warning =
    id === 'hammer_of_heroes' && topHoursPerMedal !== undefined && topHoursPerMedal < 1.2
      ? `Hammer of Heroes costs ${cwlMedals} CWL medals (${topHoursPerMedal}h/medal) — Hammer of Building or Fighting usually gives higher time-per-medal ROI.`
      : undefined;

  return {
    id,
    label,
    spriteSlug,
    kind: 'hammer',
    cwlMedals,
    headline: top
      ? `Use on ${top.item.name} (Lv ${top.fromLevel} → ${top.toLevel})`
      : 'No eligible unstarted upgrades',
    summary: top
      ? `Saves ${fmtHours(top.durationSec)} + full upgrade cost (${topHoursPerMedal}h per CWL medal).`
      : 'All eligible upgrades are maxed or currently running.',
    warning,
    targets: eligible.map((c) => {
      const hpm = Number(((c.durationSec / 3600) / cwlMedals).toFixed(2));
      return {
        itemId: c.item.id,
        itemName: c.item.name,
        category: c.item.category,
        village: c.item.village,
        fromLevel: c.fromLevel,
        toLevel: c.toLevel,
        timeSavedSec: c.durationSec,
        costSaved: c.cost,
        cwlHoursPerMedal: hpm,
        reason: `Skips ${fmtHours(c.durationSec)} & full resource cost (${hpm}h/medal).`,
      };
    }),
  };
}

/**
 * Evaluate the best Magic Item targets for the active village using real upgrade costs,
 * remaining timers, active discounts, and CWL medal efficiency.
 */
export function evaluateMagicItems(
  village: Village,
  opts: MagicItemAdvisorOptions,
): MagicItemRecommendation[] {
  const { dataset, discounts, discountSelection, now } = opts;
  const villageType: VillageType = opts.villageType ?? 'home';
  const limit = opts.limitTargets ?? 3;

  const progress =
    opts.progress && opts.progress.villageType === villageType
      ? opts.progress
      : calculateProgress(village, {
          dataset,
          discounts,
          discountSelection,
          now,
          villageType,
        });

  const candidates = collectCandidates(village, progress, opts);
  const recs: MagicItemRecommendation[] = [];

  // 1. Books
  recs.push(
    buildBookRec(
      'book_of_building',
      'Book of Building',
      'book_of_building',
      candidates,
      (i) => i.category === 'building' || i.category === 'townhall' || i.category === 'trap',
      progress.currentHall,
      limit,
    ),
  );
  recs.push(
    buildBookRec(
      'book_of_fighting',
      'Book of Fighting',
      'book_of_fighting',
      candidates,
      (i) => i.category === 'troop' || i.category === 'siege',
      progress.currentHall,
      limit,
    ),
  );
  if (villageType === 'home') {
    recs.push(
      buildBookRec(
        'book_of_spells',
        'Book of Spells',
        'book_of_spells',
        candidates,
        (i) => i.category === 'spell',
        progress.currentHall,
        limit,
      ),
    );
  }
  recs.push(
    buildBookRec(
      'book_of_heroes',
      'Book of Heroes',
      'book_of_heroes',
      candidates,
      (i) => i.category === 'hero' || i.category === 'pet',
      progress.currentHall,
      limit,
    ),
  );
  recs.push(
    buildBookRec(
      'book_of_everything',
      'Book of Everything',
      'book_of_everything',
      candidates,
      (i) => i.category !== 'wall',
      progress.currentHall,
      limit,
    ),
  );

  // 2. Hammers (Home Village CWL Shop)
  if (villageType === 'home') {
    recs.push(
      buildHammerRec(
        'hammer_of_building',
        'Hammer of Building',
        'hammer_of_building',
        120,
        candidates,
        (i) => i.category === 'building' || i.category === 'townhall' || i.category === 'trap',
        limit,
      ),
    );
    recs.push(
      buildHammerRec(
        'hammer_of_fighting',
        'Hammer of Fighting',
        'hammer_of_fighting',
        120,
        candidates,
        (i) => i.category === 'troop' || i.category === 'siege',
        limit,
      ),
    );
    recs.push(
      buildHammerRec(
        'hammer_of_spells',
        'Hammer of Spells',
        'hammer_of_spells',
        120,
        candidates,
        (i) => i.category === 'spell',
        limit,
      ),
    );
    recs.push(
      buildHammerRec(
        'hammer_of_heroes',
        'Hammer of Heroes',
        'hammer_of_heroes',
        165,
        candidates,
        (i) => i.category === 'hero' || i.category === 'pet',
        limit,
      ),
    );
  }

  // 3. Potions (Home Village)
  if (villageType === 'home') {
    const runningHome = activeUpgrades(village).filter((u) => u.village === 'home');
    const builderCount = countBuilders(village, 'home');
    const runningBuilders = runningHome.filter((u) => {
      const it = getItem(dataset, u.itemId);
      return !it || it.queue === 'builder' || u.kind === 'weapon';
    });
    const maxBuilderGainSec = builderCount * 9 * 3600;
    let actualBuilderGainSec = 0;
    for (const u of runningBuilders) {
      const remSec = Math.ceil(remainingMs(u, now) / 1000);
      // 1h real time at 10x completes up to 10h of work (saving up to 9h)
      actualBuilderGainSec += Math.min(9 * 3600, Math.round(remSec * 0.9));
    }
    const efficiencyPct = maxBuilderGainSec > 0 ? Math.round((actualBuilderGainSec / maxBuilderGainSec) * 100) : 0;
    recs.push({
      id: 'builder_potion',
      label: 'Builder Potion',
      spriteSlug: 'builder_potion',
      kind: 'potion',
      cwlMedals: 30,
      headline:
        runningBuilders.length > 0
          ? `Saves ${Math.round(actualBuilderGainSec / 3600)}h right now (${runningBuilders.length}/${builderCount} builders busy)`
          : `Wait — all ${builderCount} builders are idle`,
      summary: `Max potential with ${builderCount} builders: ${builderCount * 9}h saved per potion (${efficiencyPct}% efficiency right now).`,
      warning:
        efficiencyPct < 85
          ? `Only ${efficiencyPct}% value right now — start upgrades on all ${builderCount} builders (each with 10h+ left) before popping Builder Potions.`
          : undefined,
      targets: runningBuilders.slice(0, limit).map((u) => {
        const it = getItem(dataset, u.itemId);
        const remSec = Math.ceil(remainingMs(u, now) / 1000);
        return {
          itemId: u.itemId,
          itemName: it?.name ?? `Item ${u.itemId}`,
          category: it?.category ?? 'building',
          village: 'home',
          fromLevel: u.fromLevel,
          toLevel: u.toLevel,
          timeSavedSec: Math.min(9 * 3600, Math.round(remSec * 0.9)),
          costSaved: {},
          isRunning: true,
          reason: remSec >= 10 * 3600 ? 'Full +9h value captured.' : 'Under 10h left — partial potion overflow.',
        };
      }),
    });

    const runningLab = runningHome.find((u) => getItem(dataset, u.itemId)?.queue === 'lab');
    const labRemSec = runningLab ? Math.ceil(remainingMs(runningLab, now) / 1000) : 0;
    const labSavedSec = Math.min(23 * 3600, Math.round(labRemSec * (23 / 24)));
    recs.push({
      id: 'research_potion',
      label: 'Research Potion',
      spriteSlug: 'research_potion',
      kind: 'potion',
      headline: runningLab
        ? `Saves ${Math.round(labSavedSec / 3600)}h on ${getItem(dataset, runningLab.itemId)?.name ?? 'Lab upgrade'}`
        : 'Laboratory is idle — start research first',
      summary: 'Speeds up the Laboratory 24× for 1 hour (+23h net time saved).',
      warning:
        !runningLab || labRemSec < 24 * 3600
          ? 'Start a Lab upgrade with at least 24h remaining to avoid wasting boost time.'
          : undefined,
      targets: runningLab
        ? [
            {
              itemId: runningLab.itemId,
              itemName: getItem(dataset, runningLab.itemId)?.name ?? `Item ${runningLab.itemId}`,
              category: getItem(dataset, runningLab.itemId)?.category ?? 'troop',
              village: 'home',
              fromLevel: runningLab.fromLevel,
              toLevel: runningLab.toLevel,
              timeSavedSec: labSavedSec,
              costSaved: {},
              isRunning: true,
              reason: labRemSec >= 24 * 3600 ? 'Full +23h value captured.' : 'Under 24h left — partial overflow.',
            },
          ]
        : [],
    });

    const runningPet = runningHome.find((u) => getItem(dataset, u.itemId)?.queue === 'pet');
    const petRemSec = runningPet ? Math.ceil(remainingMs(runningPet, now) / 1000) : 0;
    const petSavedSec = Math.min(23 * 3600, Math.round(petRemSec * (23 / 24)));
    recs.push({
      id: 'pet_potion',
      label: 'Pet Potion',
      spriteSlug: 'pet_potion',
      kind: 'potion',
      headline: runningPet
        ? `Saves ${Math.round(petSavedSec / 3600)}h on ${getItem(dataset, runningPet.itemId)?.name ?? 'Pet upgrade'}`
        : 'Pet House is idle — start a pet upgrade first',
      summary: 'Speeds up the Pet House 24× for 1 hour (+23h net time saved).',
      warning:
        !runningPet || petRemSec < 24 * 3600
          ? 'Ensure a Pet upgrade has 24h+ remaining before using a Pet Potion.'
          : undefined,
      targets: runningPet
        ? [
            {
              itemId: runningPet.itemId,
              itemName: getItem(dataset, runningPet.itemId)?.name ?? `Item ${runningPet.itemId}`,
              category: 'pet',
              village: 'home',
              fromLevel: runningPet.fromLevel,
              toLevel: runningPet.toLevel,
              timeSavedSec: petSavedSec,
              costSaved: {},
              isRunning: true,
              reason: petRemSec >= 24 * 3600 ? 'Full +23h value captured.' : 'Under 24h left — partial overflow.',
            },
          ]
        : [],
    });
  }

  // 4. Runes (most expensive upgrade per resource + storage check)
  const runeSpecs: { id: MagicItemId; label: string; slug: string; resource: string; storageId: number }[] =
    villageType === 'home'
      ? [
          { id: 'rune_of_gold', label: 'Rune of Gold', slug: 'rune_of_gold', resource: 'Gold', storageId: 1000005 },
          { id: 'rune_of_elixir', label: 'Rune of Elixir', slug: 'rune_of_elixir', resource: 'Elixir', storageId: 1000003 },
          {
            id: 'rune_of_dark_elixir',
            label: 'Rune of Dark Elixir',
            slug: 'rune_of_dark_elixir',
            resource: 'Dark Elixir',
            storageId: 1000024,
          },
        ]
      : [
          {
            id: 'rune_of_builder_gold',
            label: 'Rune of Builder Gold',
            slug: 'rune_of_builder_gold',
            resource: 'Builder Gold',
            storageId: 1000038,
          },
          {
            id: 'rune_of_builder_elixir',
            label: 'Rune of Builder Elixir',
            slug: 'rune_of_builder_elixir',
            resource: 'Builder Elixir',
            storageId: 1000036,
          },
        ];

  for (const r of runeSpecs) {
    const storageEntry = progress.items.find((i) => i.item.id === r.storageId);
    const storageNotMaxed = Boolean(storageEntry && storageEntry.remainingUpgrades > 0);
    const expensive = candidates
      .filter((c) => !c.isRunning && (c.cost[r.resource] ?? 0) > 0 && c.item.category !== 'wall')
      .sort((a, b) => (b.cost[r.resource] ?? 0) - (a.cost[r.resource] ?? 0))
      .slice(0, limit);
    const top = expensive[0];
    recs.push({
      id: r.id,
      label: r.label,
      spriteSlug: r.slug,
      kind: 'rune',
      headline: top
        ? `Fund ${top.item.name} (Lv ${top.fromLevel} → ${top.toLevel})`
        : `No pending ${r.resource} upgrades`,
      summary: top
        ? `Drain storages completely before popping to fund your highest ${r.resource} upgrade.`
        : `All tracked ${r.resource} non-wall upgrades are maxed.`,
      warning: storageNotMaxed
        ? `Your ${storageEntry!.item.name} is not maxed for ${villageType === 'home' ? 'TH' : 'BH'}${progress.currentHall} yet — upgrade storages first for maximum Rune capacity.`
        : undefined,
      targets: expensive.map((c) => ({
        itemId: c.item.id,
        itemName: c.item.name,
        category: c.item.category,
        village: c.item.village,
        fromLevel: c.fromLevel,
        toLevel: c.toLevel,
        timeSavedSec: 0,
        costSaved: { [r.resource]: c.cost[r.resource] ?? 0 },
        reason: `Highest single ${r.resource} upgrade cost on your account.`,
      })),
    });
  }

  // 5. Wall Rings
  const wallEntry = progress.items.find((i) => i.item.category === 'wall');
  const ringValue = villageType === 'home' ? 1_000_000 : 500_000;
  const wallTargets: MagicItemTarget[] = [];
  if (wallEntry) {
    const seenLevels = new Set<number>();
    for (const g of wallEntry.groups) {
      if (g.level >= g.targetMax || seenLevels.has(g.level)) continue;
      seenLevels.add(g.level);
      const row = getLevel(wallEntry.item, g.level + 1);
      if (!row) continue;
      const wallCost = totalCostSum(row.cost);
      if (wallCost <= 0) continue;
      const ringsNeeded = Math.max(1, Math.ceil(wallCost / ringValue));
      const efficiency = Math.min(100, Math.round((wallCost / (ringsNeeded * ringValue)) * 100));
      wallTargets.push({
        itemId: wallEntry.item.id,
        itemName: wallEntry.item.name,
        category: 'wall',
        village: villageType,
        fromLevel: g.level,
        toLevel: g.level + 1,
        timeSavedSec: 0,
        costSaved: row.cost,
        ringsNeeded,
        reason: `${ringsNeeded} ${ringsNeeded === 1 ? 'ring' : 'rings'} per wall (${efficiency}% value efficiency).`,
      });
    }
    wallTargets.sort((a, b) => totalCostSum(b.costSaved) - totalCostSum(a.costSaved));
  }
  const bestWall = wallTargets[0];
  const bestWallCost = bestWall ? totalCostSum(bestWall.costSaved) : 0;
  recs.push({
    id: 'wall_ring',
    label: 'Wall Ring',
    spriteSlug: 'wall_ring',
    kind: 'ring',
    headline: bestWall
      ? `Upgrade Wall Lv ${bestWall.fromLevel} → ${bestWall.toLevel} (${bestWall.ringsNeeded} rings)`
      : 'All Walls maxed for current Hall',
    summary: `Each Wall Ring covers up to ${villageType === 'home' ? '1,000,000 Gold/Elixir' : '500,000 Builder Gold/Elixir'} per wall segment.`,
    warning:
      bestWall && bestWallCost < ringValue
        ? `Current wall upgrades cost under ${villageType === 'home' ? '1M' : '500k'} — save Wall Rings until walls reach full ring value.`
        : undefined,
    targets: wallTargets.slice(0, limit),
  });

  return recs;
}
