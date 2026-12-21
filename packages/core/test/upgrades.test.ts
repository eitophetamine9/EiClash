import { describe, expect, it } from 'vitest';
import upgradesData from '@eiclashtracker/data/upgrades.json';
import idMapData from '@eiclashtracker/data/id-map.json';
import type { Dataset, IdMap } from '../src/types';
import { parseExport } from '../src/export/parse';
import {
  assignHelperToUpgrade,
  cancelUpgrade,
  completeUpgrade,
  reconcileReimport,
  startUpgrade,
  upgradeStatus,
} from '../src/upgrades';
import { BUILDER_APPRENTICE_ID, LAB_ASSISTANT_ID } from '../src/dataset';

const dataset = upgradesData as unknown as Dataset;
const idMap = idMapData as unknown as IdMap;
const NOW = Date.UTC(2026, 11, 14, 12, 0, 0);

describe('upgrades lifecycle & re-import reconciliation', () => {
  it('starts an upgrade (splitting cnt > 1), transitions to probably_finished, and completes it', () => {
    const parsed = parseExport(
      JSON.stringify({
        buildings: [
          { data: 1000001, lvl: 8 },
          { data: 1000008, lvl: 7, cnt: 4 },
        ],
      }),
      { dataset, idMap, now: NOW },
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const cannonGroup = parsed.village.groups.find((g) => g.itemId === 1000008)!;
    const started = startUpgrade(parsed.village, dataset, {
      groupUid: cannonGroup.uid,
      now: NOW,
      timeMultiplier: 0.8,
    });
    expect(started.ok).toBe(true);
    if (!started.ok || !started.upgrade) return;

    expect(started.upgrade.source).toBe('manual');
    expect(started.upgrade.fromLevel).toBe(7);
    expect(started.upgrade.toLevel).toBe(8);
    expect(started.village.groups.filter((g) => g.itemId === 1000008)).toHaveLength(2);

    // Status is in_progress before endsAt, probably_finished at/after endsAt
    expect(upgradeStatus(started.upgrade, NOW)).toBe('in_progress');
    expect(upgradeStatus(started.upgrade, started.upgrade.endsAt)).toBe('probably_finished');

    // Manual complete bumps the group to level 8 and tags it manual
    const done = completeUpgrade(started.village, started.upgrade.id, started.upgrade.endsAt + 1000);
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    const lvl8 = done.village.groups.find((g) => g.itemId === 1000008 && g.level.value === 8);
    const lvl7 = done.village.groups.find((g) => g.itemId === 1000008 && g.level.value === 7);
    expect(lvl8?.count).toBe(1);
    expect(lvl8?.level.source).toBe('manual');
    expect(lvl7?.count).toBe(3);
  });

  it('cancels an active upgrade without changing level and compacts groups back together', () => {
    const parsed = parseExport(
      JSON.stringify({
        buildings: [
          { data: 1000001, lvl: 8 },
          { data: 1000008, lvl: 7, cnt: 4 },
        ],
      }),
      { dataset, idMap, now: NOW },
    );
    if (!parsed.ok) throw new Error('expected ok');

    const grp = parsed.village.groups.find((g) => g.itemId === 1000008)!;
    const started = startUpgrade(parsed.village, dataset, { groupUid: grp.uid, now: NOW });
    if (!started.ok || !started.upgrade) throw new Error('expected start');

    const cancelled = cancelUpgrade(started.village, started.upgrade.id, NOW + 5000);
    expect(cancelled.ok).toBe(true);
    if (!cancelled.ok) return;

    const u = cancelled.village.upgrades.find((x) => x.id === started.upgrade!.id)!;
    expect(u.status).toBe('stale');
    expect(u.staleReason).toBe('cancelled');
    // Re-compacted back into 1 group of 4 level-7 cannons
    const cannons = cancelled.village.groups.filter((g) => g.itemId === 1000008);
    expect(cannons).toHaveLength(1);
    expect(cannons[0]?.count).toBe(4);
    expect(cannons[0]?.level.value).toBe(7);
  });

  it('reconciles a re-import: carries over running, confirms finished, and flags cancelled upgrades', () => {
    const first = parseExport(
      JSON.stringify({
        tag: '#2PP',
        buildings: [
          { data: 1000001, lvl: 10 },
          { data: 1000008, lvl: 10, timer: 7200 }, // will still be running
          { data: 1000009, lvl: 10, timer: 1000 }, // will finish
          { data: 1000011, lvl: 7, timer: 5000 },  // will be cancelled (stays lvl 7, no timer)
        ],
      }),
      { dataset, idMap, now: NOW },
    );
    if (!first.ok) throw new Error('first failed');

    const later = NOW + 3600_000;
    const second = parseExport(
      JSON.stringify({
        tag: '#2PP',
        buildings: [
          { data: 1000001, lvl: 10 },
          { data: 1000008, lvl: 10, timer: 3600 }, // still running
          { data: 1000009, lvl: 11 },              // finished!
          { data: 1000011, lvl: 7 },               // cancelled!
        ],
      }),
      { dataset, idMap, now: later },
    );
    if (!second.ok) throw new Error('second failed');

    const { village, changes } = reconcileReimport(first.village, second.village, later);
    const byItem = new Map(changes.map((c) => [c.itemId, c.result]));
    expect(byItem.get(1000008)).toBe('carried_over');
    expect(byItem.get(1000009)).toBe('confirmed_finished');
    expect(byItem.get(1000011)).toBe('stale');

    // Carried-over upgrade kept its original ID
    const oldCannonId = first.village.upgrades.find((u) => u.itemId === 1000008)!.id;
    expect(village.upgrades.find((u) => u.itemId === 1000008)?.id).toBe(oldCannonId);

    const staleWizard = village.upgrades.find((u) => u.itemId === 1000011);
    expect(staleWizard?.status).toBe('stale');
    expect(staleWizard?.staleReason).toBe('cancelled');
  });

  it('assigns Builder Apprentice and Lab Assistant to matching active upgrades and clears on complete/cancel', () => {
    const parsed = parseExport(
      JSON.stringify({
        buildings: [
          { data: 1000001, lvl: 14 },
          { data: 1000008, lvl: 18, timer: 86400 },
        ],
        spells: [{ data: 26000000, lvl: 8, timer: 43200 }],
      }),
      { dataset, idMap, now: NOW },
    );
    if (!parsed.ok) throw new Error('expected ok');
    const cannonUp = parsed.village.upgrades.find((u) => u.itemId === 1000008)!;
    const spellUp = parsed.village.upgrades.find((u) => u.itemId === 26000000)!;

    // Reject mismatched queue
    const badQueue = assignHelperToUpgrade(parsed.village, dataset, BUILDER_APPRENTICE_ID, spellUp.id, true, NOW);
    expect(badQueue.ok).toBe(false);

    // Assign Builder's Apprentice to Cannon (daily)
    const assignedBuilder = assignHelperToUpgrade(parsed.village, dataset, BUILDER_APPRENTICE_ID, cannonUp.id, true, NOW);
    expect(assignedBuilder.ok).toBe(true);
    if (!assignedBuilder.ok) return;
    expect(assignedBuilder.village.helperAssignments?.builderApprenticeUpgradeId).toBe(cannonUp.id);
    expect(assignedBuilder.village.helperAssignments?.builderApprenticeRecurrent).toBe(true);
    expect(assignedBuilder.village.upgrades.find((u) => u.id === cannonUp.id)?.helperActive).toBe(true);

    // Assign Lab Assistant to Lightning Spell (one-time)
    const assignedLab = assignHelperToUpgrade(assignedBuilder.village, dataset, LAB_ASSISTANT_ID, spellUp.id, false, NOW);
    expect(assignedLab.ok).toBe(true);
    if (!assignedLab.ok) return;
    expect(assignedLab.village.helperAssignments?.labAssistantUpgradeId).toBe(spellUp.id);
    expect(assignedLab.village.helperAssignments?.labAssistantRecurrent).toBe(false);

    // Completing Cannon clears Builder's Apprentice assignment while preserving Lab Assistant
    const completed = completeUpgrade(assignedLab.village, cannonUp.id, NOW + 1000);
    expect(completed.ok).toBe(true);
    if (!completed.ok) return;
    expect(completed.village.helperAssignments?.builderApprenticeUpgradeId).toBeNull();
    expect(completed.village.helperAssignments?.labAssistantUpgradeId).toBe(spellUp.id);

    // Cancelling Spell clears Lab Assistant assignment
    const cancelled = cancelUpgrade(completed.village, spellUp.id, NOW + 2000);
    expect(cancelled.ok).toBe(true);
    if (!cancelled.ok) return;
    expect(cancelled.village.helperAssignments?.labAssistantUpgradeId).toBeNull();
  });

  it('preserves API sync metadata & playerProfile across re-imports with strictly increasing importedAt', () => {
    const first = parseExport(
      JSON.stringify({
        tag: '#2PP',
        buildings: [
          { data: 1000001, lvl: 16 },
          { data: 1000008, lvl: 20 },
        ],
      }),
      { dataset, idMap, now: NOW },
    );
    if (!first.ok) throw new Error('first failed');

    const prevWithApi = {
      ...first.village,
      lastApiSyncAt: NOW + 10_000,
      playerProfile: {
        syncedAt: NOW + 10_000,
        trophies: 5200,
        leagueTier: { id: 105000030, name: 'Dragon League 30' },
        equippedGear: [],
        activeSuperTroops: ['Sneaky Goblin'],
      },
    };

    const second = parseExport(
      JSON.stringify({
        tag: '#2PP',
        buildings: [
          { data: 1000001, lvl: 16 },
          { data: 1000008, lvl: 21 },
        ],
      }),
      { dataset, idMap, now: NOW },
    );
    if (!second.ok) throw new Error('second failed');

    const { village } = reconcileReimport(prevWithApi, second.village, NOW);
    expect(village.importedAt).toBeGreaterThan(prevWithApi.importedAt);
    expect(village.lastApiSyncAt).toBe(NOW + 10_000);
    expect(village.playerProfile?.leagueTier?.name).toBe('Dragon League 30');
    expect(village.groups.find((g) => g.itemId === 1000008)?.level.value).toBe(21);
  });
});
