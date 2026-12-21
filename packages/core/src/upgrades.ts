import type { ActiveUpgrade, Dataset, HelperAssignments, HistoryEntry, ItemGroup, UpgradeKind, UpgradeStatus, ValueSource, Village } from './types';
import { BUILDER_APPRENTICE_ID, LAB_ASSISTANT_ID, TOWN_HALL_ID, BUILDER_HALL_ID, absoluteMaxLevel, getItem, getLevel } from './dataset';
import { compactGroups } from './export/parse';
import { makeId } from './util';

export const HISTORY_LIMIT = 300;
/** Finished/stale upgrades stay visible this long before being pruned. */
export const FINISHED_RETENTION_MS = 7 * 24 * 3600 * 1000;

export function upgradeStatus(u: Pick<ActiveUpgrade, 'status' | 'endsAt'>, now: number): UpgradeStatus {
  if (u.status === 'in_progress' && now >= u.endsAt) return 'probably_finished';
  return u.status;
}

export function remainingMs(u: Pick<ActiveUpgrade, 'endsAt'>, now: number): number {
  return Math.max(0, u.endsAt - now);
}

/** 0..1 progress of a running upgrade, when its full duration is known. */
export function upgradeProgress(u: Pick<ActiveUpgrade, 'endsAt' | 'durationSec'>, now: number): number | null {
  if (!u.durationSec) return null;
  const total = u.durationSec * 1000;
  return Math.min(1, Math.max(0, 1 - remainingMs(u, now) / total));
}

export function activeUpgrades(v: Village): ActiveUpgrade[] {
  return v.upgrades.filter((u) => u.status === 'in_progress');
}

function pushHistory(v: Village, e: HistoryEntry): HistoryEntry[] {
  return [...v.history, e].slice(-HISTORY_LIMIT);
}

function busyGroupUids(v: Village): Set<string> {
  return new Set(activeUpgrades(v).map((u) => u.groupUid));
}

export type UpgradeOpResult = { ok: true; village: Village; upgrade?: ActiveUpgrade } | { ok: false; error: string };

export interface StartOptions {
  groupUid: string;
  now: number;
  kind?: UpgradeKind;
  /** Seconds the upgrade will take (already discounted). Defaults to the dataset time × timeMultiplier. */
  durationSec?: number;
  timeMultiplier?: number;
}

/** Manually start an upgrade on one instance of a group (splits the group when count > 1). */
export function startUpgrade(v: Village, ds: Dataset, opts: StartOptions): UpgradeOpResult {
  const group = v.groups.find((g) => g.uid === opts.groupUid);
  if (!group) return { ok: false, error: 'That item no longer exists in this village.' };
  if (busyGroupUids(v).has(group.uid)) return { ok: false, error: 'That item is already upgrading.' };
  const item = getItem(ds, group.itemId);
  if (!item) return { ok: false, error: `No upgrade data for id ${group.itemId}.` };

  const absMax = absoluteMaxLevel(item);
  let kind: UpgradeKind = opts.kind ?? 'level';
  if (!opts.kind && group.level.value >= absMax && item.superchargeable && item.supercharge) kind = 'supercharge';

  let fromLevel: number;
  let fullTime: number | undefined;
  if (kind === 'level') {
    fromLevel = group.level.value;
    if (fromLevel + 1 > absMax) return { ok: false, error: `${item.name} is already at the highest level in the dataset.` };
    fullTime = getLevel(item, fromLevel + 1)?.time;
  } else if (kind === 'supercharge') {
    fromLevel = group.supercharge?.value ?? 0;
    const next = item.supercharge?.levels.find((l) => l.level === fromLevel + 1);
    if (!next) return { ok: false, error: `${item.name} has no further supercharge level.` };
    fullTime = next.time;
  } else {
    fromLevel = group.weapon?.value ?? 0;
    const weapon = ds.halls[item.village][String(group.level.value)]?.weapon;
    const next = weapon?.levels.find((l) => l.level === fromLevel + 1);
    if (!next) return { ok: false, error: 'No further weapon level.' };
    fullTime = next.time;
  }

  const duration = opts.durationSec ?? Math.round((fullTime ?? 0) * (opts.timeMultiplier ?? 1));
  let groups = v.groups;
  let target = group;
  if (group.count > 1) {
    target = { ...group, uid: makeId('g-'), count: 1 };
    groups = groups.map((g) => (g.uid === group.uid ? { ...g, count: g.count - 1 } : g)).concat(target);
  }
  const upgrade: ActiveUpgrade = {
    id: makeId('u-'),
    groupUid: target.uid,
    itemId: item.id,
    village: item.village,
    kind,
    fromLevel,
    toLevel: fromLevel + 1,
    endsAt: opts.now + duration * 1000,
    durationSec: duration,
    source: 'manual',
    createdAt: opts.now,
    status: 'in_progress',
  };
  return {
    ok: true,
    upgrade,
    village: {
      ...v,
      groups,
      upgrades: [...v.upgrades, upgrade],
      history: pushHistory(v, { at: opts.now, action: 'start', source: 'manual', itemId: item.id, upgradeId: upgrade.id, detail: `${item.name} ${kind} ${fromLevel}→${fromLevel + 1}` }),
    },
  };
}

function clearHelperAssignmentForUpgrade(assignments: HelperAssignments | undefined, upgradeId: string): HelperAssignments | undefined {
  if (!assignments) return undefined;
  let changed = false;
  const next: HelperAssignments = { ...assignments };
  if (next.builderApprenticeUpgradeId === upgradeId) {
    next.builderApprenticeUpgradeId = null;
    next.builderApprenticeRecurrent = false;
    changed = true;
  }
  if (next.labAssistantUpgradeId === upgradeId) {
    next.labAssistantUpgradeId = null;
    next.labAssistantRecurrent = false;
    changed = true;
  }
  return changed ? next : assignments;
}

/** Cancel a running upgrade: level stays, upgrade is flagged stale/cancelled. */
export function cancelUpgrade(v: Village, upgradeId: string, now: number, source: ValueSource = 'manual'): UpgradeOpResult {
  const u = v.upgrades.find((x) => x.id === upgradeId);
  if (!u) return { ok: false, error: 'Upgrade not found.' };
  if (u.status !== 'in_progress') return { ok: false, error: 'Upgrade is not running.' };
  const upgrades = v.upgrades.map((x) => (x.id === upgradeId ? { ...x, status: 'stale' as const, staleReason: 'cancelled' as const, statusAt: now, helperActive: undefined } : x));
  return {
    ok: true,
    village: {
      ...v,
      upgrades,
      helperAssignments: clearHelperAssignmentForUpgrade(v.helperAssignments, upgradeId),
      groups: compactGroups(v.groups, upgrades),
      history: pushHistory(v, { at: now, action: 'cancel', source, itemId: u.itemId, upgradeId }),
    },
  };
}

/** Apply a finished upgrade's level to its group. Used by manual "complete" and (later) API confirmation. */
export function completeUpgrade(v: Village, upgradeId: string, now: number, source: ValueSource = 'manual'): UpgradeOpResult {
  const u = v.upgrades.find((x) => x.id === upgradeId);
  if (!u) return { ok: false, error: 'Upgrade not found.' };
  if (u.status !== 'in_progress') return { ok: false, error: 'Upgrade is not running.' };
  const stamp = { value: u.toLevel, source, at: now };
  let townHall = v.townHall;
  let builderHall = v.builderHall;
  const groups: ItemGroup[] = v.groups.map((g) => {
    if (g.uid !== u.groupUid) return g;
    if (u.kind === 'level') {
      if (g.itemId === TOWN_HALL_ID) townHall = stamp;
      if (g.itemId === BUILDER_HALL_ID) builderHall = stamp;
      return { ...g, level: stamp };
    }
    if (u.kind === 'supercharge') return { ...g, supercharge: stamp };
    return { ...g, weapon: stamp };
  });
  const upgrades = v.upgrades.map((x) => (x.id === upgradeId ? { ...x, status: 'confirmed_finished' as const, statusAt: now, source, helperActive: undefined } : x));
  return {
    ok: true,
    village: {
      ...v,
      townHall,
      builderHall,
      groups: compactGroups(groups, upgrades),
      upgrades,
      helperAssignments: clearHelperAssignmentForUpgrade(v.helperAssignments, upgradeId),
      history: pushHistory(v, { at: now, action: 'complete', source, itemId: u.itemId, upgradeId }),
    },
  };
}

/** Remove finished/stale upgrades from the list (user dismiss, or retention). */
export function dismissUpgrade(v: Village, upgradeId: string): Village {
  return { ...v, upgrades: v.upgrades.filter((u) => !(u.id === upgradeId && u.status !== 'in_progress')) };
}

export function pruneUpgrades(v: Village, now: number): Village {
  const upgrades = v.upgrades.filter((u) => u.status === 'in_progress' || now - (u.statusAt ?? u.createdAt) < FINISHED_RETENTION_MS);
  return upgrades.length === v.upgrades.length ? v : { ...v, upgrades };
}

/**
 * Manually set a Helper Hut level (Builder's Apprentice or Lab Assistant) on a village.
 * Persists as a standard `home` ItemGroup with `source: 'manual'`, and is naturally updated
 * whenever a newer village export includes the `helpers` array.
 */
export function setHelperLevel(
  v: Village,
  ds: Dataset,
  helperId: number,
  level: number,
  now: number,
  source: ValueSource = 'manual',
): UpgradeOpResult {
  const item = getItem(ds, helperId);
  if (!item || item.category !== 'helper') {
    return { ok: false, error: `Unknown helper id ${helperId}.` };
  }
  if (!Number.isFinite(level)) {
    return { ok: false, error: 'Helper level must be a valid number.' };
  }
  const maxLvl = absoluteMaxLevel(item);
  const clamped = Math.max(0, Math.min(maxLvl, Math.floor(level)));
  const existing = v.groups.find((g) => g.village === 'home' && g.itemId === helperId);
  const stamp = { value: clamped, source, at: now };

  let groups: ItemGroup[];
  if (existing) {
    groups = v.groups.map((g) => (g.uid === existing.uid ? { ...g, level: stamp, count: 1 } : g));
  } else {
    groups = [
      ...v.groups,
      {
        uid: makeId('g-'),
        itemId: helperId,
        village: 'home',
        level: stamp,
        count: 1,
      },
    ];
  }

  return {
    ok: true,
    village: {
      ...v,
      groups,
      history: pushHistory(v, {
        at: now,
        action: 'complete',
        source,
        itemId: helperId,
        detail: `${item.name} set to Lv ${clamped}`,
      }),
    },
  };
}

/**
 * Assign (or unassign when `upgradeId` is null) the Builder's Apprentice or Lab Assistant
 * to an active Home Village upgrade, with an optional "keep assigned daily" flag.
 */
export function assignHelperToUpgrade(
  v: Village,
  ds: Dataset,
  helperId: number,
  upgradeId: string | null,
  recurrent: boolean,
  now: number,
  source: ValueSource = 'manual',
): UpgradeOpResult {
  if (helperId !== BUILDER_APPRENTICE_ID && helperId !== LAB_ASSISTANT_ID) {
    return { ok: false, error: `Helper id ${helperId} does not support upgrade assignments.` };
  }
  const helperItem = getItem(ds, helperId);
  const helperName = helperItem?.name ?? (helperId === BUILDER_APPRENTICE_ID ? "Builder's Apprentice" : 'Lab Assistant');
  const expectedQueue = helperId === BUILDER_APPRENTICE_ID ? 'builder' : 'lab';

  let targetName: string | null = null;
  if (upgradeId !== null) {
    const u = v.upgrades.find((x) => x.id === upgradeId);
    if (!u || u.status !== 'in_progress') {
      return { ok: false, error: 'Selected upgrade is no longer running.' };
    }
    if (u.village !== 'home') {
      return { ok: false, error: `${helperName} can only be assigned to Home Village upgrades.` };
    }
    const item = getItem(ds, u.itemId);
    if (!item || item.queue !== expectedQueue) {
      return {
        ok: false,
        error:
          expectedQueue === 'builder'
            ? `${helperName} can only assist builder/hero upgrades.`
            : `${helperName} can only assist Laboratory upgrades.`,
      };
    }
    targetName = `${item.name} Lv ${u.toLevel}`;
  }

  const nextAssignments: HelperAssignments = {
    ...(v.helperAssignments ?? {}),
  };
  if (helperId === BUILDER_APPRENTICE_ID) {
    nextAssignments.builderApprenticeUpgradeId = upgradeId;
    nextAssignments.builderApprenticeRecurrent = upgradeId ? Boolean(recurrent) : false;
  } else {
    nextAssignments.labAssistantUpgradeId = upgradeId;
    nextAssignments.labAssistantRecurrent = upgradeId ? Boolean(recurrent) : false;
  }

  const assignedIds = new Set(
    [nextAssignments.builderApprenticeUpgradeId, nextAssignments.labAssistantUpgradeId].filter((id): id is string => Boolean(id)),
  );
  const upgrades = v.upgrades.map((u) => {
    if (u.status !== 'in_progress') return u;
    const isAssigned = assignedIds.has(u.id);
    return isAssigned ? { ...u, helperActive: true } : { ...u, helperActive: undefined };
  });

  return {
    ok: true,
    village: {
      ...v,
      upgrades,
      helperAssignments: nextAssignments,
      history: pushHistory(v, {
        at: now,
        action: 'start',
        source,
        itemId: helperId,
        upgradeId: upgradeId ?? undefined,
        detail: targetName
          ? `${helperName} assigned to ${targetName}${recurrent ? ' (daily)' : ''}`
          : `${helperName} unassigned`,
      }),
    },
  };
}

// ------------------------------------------------------------------ reimport ---

export interface ReimportChange {
  upgradeId: string;
  itemId: number;
  result: 'carried_over' | 'confirmed_finished' | 'stale';
}

function countAtLeast(groups: ItemGroup[], itemId: number, kind: UpgradeKind, level: number): number {
  return groups
    .filter((g) => g.itemId === itemId)
    .reduce((n, g) => {
      const v = kind === 'level' ? g.level.value : kind === 'supercharge' ? (g.supercharge?.value ?? 0) : (g.weapon?.value ?? 0);
      return n + (v >= level ? g.count : 0);
    }, 0);
}

/**
 * Re-import into an existing village. The new export is the source of truth for buildings and timers.
 * Previously tracked running upgrades are matched to the new export:
 *  - still running in the export            -> carried over (same id, so notifications don't duplicate)
 *  - gone and the level went up             -> confirmed_finished (source export)
 *  - gone and the level did not go up       -> stale (cancelled)
 */
export function reconcileReimport(prev: Village, next: Village, now: number): { village: Village; changes: ReimportChange[] } {
  const changes: ReimportChange[] = [];
  const nextUpgrades = [...next.upgrades];
  const claimed = new Set<string>();
  const carried: ActiveUpgrade[] = [];
  const history: HistoryEntry[] = [...prev.history, ...next.history];

  for (const old of prev.upgrades) {
    if (old.status !== 'in_progress') {
      if (now - (old.statusAt ?? old.createdAt) < FINISHED_RETENTION_MS) carried.push(old);
      continue;
    }
    const match = nextUpgrades.find(
      (n) => !claimed.has(n.id) && n.itemId === old.itemId && n.kind === old.kind && n.toLevel === old.toLevel && n.village === old.village,
    );
    if (match) {
      claimed.add(match.id);
      // keep the old identity so notifications/scheduled checks stay attached
      const idx = nextUpgrades.indexOf(match);
      nextUpgrades[idx] = { ...match, id: old.id, createdAt: old.createdAt };
      changes.push({ upgradeId: old.id, itemId: old.itemId, result: 'carried_over' });
      continue;
    }
    const before = countAtLeast(prev.groups, old.itemId, old.kind, old.toLevel);
    const after = countAtLeast(next.groups, old.itemId, old.kind, old.toLevel);
    if (after > before) {
      carried.push({ ...old, status: 'confirmed_finished', statusAt: now, source: 'export' });
      changes.push({ upgradeId: old.id, itemId: old.itemId, result: 'confirmed_finished' });
      history.push({ at: now, action: 'confirm', source: 'export', itemId: old.itemId, upgradeId: old.id, detail: 'Level increase seen in new export' });
    } else {
      carried.push({ ...old, status: 'stale', staleReason: 'cancelled', statusAt: now });
      changes.push({ upgradeId: old.id, itemId: old.itemId, result: 'stale' });
      history.push({ at: now, action: 'stale', source: 'export', itemId: old.itemId, upgradeId: old.id, detail: 'Not running in new export and level did not increase (cancelled?)' });
    }
  }

  const mergedUpgrades = [...nextUpgrades, ...carried];
  const activeIds = new Set(mergedUpgrades.filter((u) => u.status === 'in_progress').map((u) => u.id));
  const idRemap = new Map<string, string>();
  for (const old of prev.upgrades) {
    if (old.status !== 'in_progress') continue;
    const matched = nextUpgrades.find((n) => n.id === old.id);
    if (matched) idRemap.set(old.id, matched.id);
  }
  const resolvedAssignments: HelperAssignments = {};
  if (next.helperAssignments?.builderApprenticeUpgradeId) {
    // Map new export's upgradeId if it was carried over under old.id
    const carriedMatch = nextUpgrades.find(
      (n) => n.id === next.helperAssignments?.builderApprenticeUpgradeId || n.helperActive && n.village === 'home',
    );
    resolvedAssignments.builderApprenticeUpgradeId = carriedMatch?.id ?? next.helperAssignments.builderApprenticeUpgradeId;
    resolvedAssignments.builderApprenticeRecurrent = next.helperAssignments.builderApprenticeRecurrent;
  } else if (prev.helperAssignments?.builderApprenticeUpgradeId && activeIds.has(prev.helperAssignments.builderApprenticeUpgradeId)) {
    resolvedAssignments.builderApprenticeUpgradeId = prev.helperAssignments.builderApprenticeUpgradeId;
    resolvedAssignments.builderApprenticeRecurrent = prev.helperAssignments.builderApprenticeRecurrent;
  }
  if (next.helperAssignments?.labAssistantUpgradeId) {
    resolvedAssignments.labAssistantUpgradeId = next.helperAssignments.labAssistantUpgradeId;
    resolvedAssignments.labAssistantRecurrent = next.helperAssignments.labAssistantRecurrent;
  } else if (prev.helperAssignments?.labAssistantUpgradeId && activeIds.has(prev.helperAssignments.labAssistantUpgradeId)) {
    resolvedAssignments.labAssistantUpgradeId = prev.helperAssignments.labAssistantUpgradeId;
    resolvedAssignments.labAssistantRecurrent = prev.helperAssignments.labAssistantRecurrent;
  }
  const hasResolved = Boolean(resolvedAssignments.builderApprenticeUpgradeId || resolvedAssignments.labAssistantUpgradeId);

  return {
    changes,
    village: {
      ...next,
      id: prev.id,
      tag: next.tag ?? prev.tag,
      name: next.name ?? prev.name,
      importedAt: Math.max(now, next.importedAt, prev.importedAt + 1),
      ...(next.playerProfile ?? prev.playerProfile
        ? { playerProfile: next.playerProfile ?? prev.playerProfile }
        : {}),
      ...(next.lastApiSyncAt ?? prev.lastApiSyncAt
        ? { lastApiSyncAt: next.lastApiSyncAt ?? prev.lastApiSyncAt }
        : {}),
      ...(next.lastApiError ?? prev.lastApiError
        ? { lastApiError: next.lastApiError ?? prev.lastApiError }
        : {}),
      upgrades: mergedUpgrades,
      helperAssignments: hasResolved ? resolvedAssignments : undefined,
      history: history.slice(-HISTORY_LIMIT),
    },
  };
}
