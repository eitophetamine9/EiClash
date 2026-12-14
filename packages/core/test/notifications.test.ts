import { describe, expect, it } from 'vitest';
import {
  NOTIFICATION_LOOKBACK_MS,
  findDueNotifications,
  formatUpgradeNotification,
  notificationIdempotencyKey,
  type ActiveUpgrade,
  type Dataset,
  type NotificationSchedulePrefs,
  type Village,
} from '../src';

const MOCK_DATASET: Dataset = {
  schemaVersion: 1,
  datasetVersion: '2026-01-01',
  generatedAt: '2026-01-01T00:00:00.000Z',
  source: {
    name: 'test',
    url: 'https://example.com',
    commit: 'abc123',
    commitDate: '2026-01-01',
    license: 'MIT',
    notes: 'test',
  },
  maxHall: { home: 17, builderBase: 10 },
  placeholders: [],
  items: {
    '1000008': {
      id: 1000008,
      name: 'Cannon',
      category: 'building',
      village: 'home',
      queue: 'builder',
      resource: 'Gold',
      superchargeable: false,
      levels: [],
    },
    '28000000': {
      id: 28000000,
      name: 'Barbarian King',
      category: 'hero',
      village: 'home',
      queue: 'builder',
      resource: 'Dark Elixir',
      superchargeable: false,
      levels: [],
    },
  },
  halls: { home: {}, builderBase: {} },
};

const NOW = 1_760_000_000_000;

function makeVillage(upgrades: ActiveUpgrade[]): Village {
  return {
    id: '#2PP',
    tag: '#2PP',
    name: 'Chief Main',
    townHall: { value: 16, source: 'export', at: NOW - 3_600_000 },
    groups: [],
    upgrades,
    history: [],
    unknownIds: [],
    importedAt: NOW - 3_600_000,
    timerBase: NOW - 3_600_000,
    datasetVersion: '2026-01-01',
    warnings: [],
  };
}

const ALL_PREFS: NotificationSchedulePrefs = {
  notifyFinished: true,
  notifyShouldBeDone: true,
  notifyStale: true,
  webPushEnabled: true,
  discordEnabled: true,
  emailEnabled: false,
};

describe('formatUpgradeNotification', () => {
  it('uses "finished" wording for API-confirmed upgrades', () => {
    const msg = formatUpgradeNotification({
      itemName: 'Barbarian King',
      toLevel: 95,
      villageName: 'Chief Main',
      eventKind: 'confirmed_finished',
    });

    expect(msg.confidence).toBe('confirmed');
    expect(msg.title).toBe('Barbarian King finished!');
    expect(msg.body).toContain('finished');
    expect(msg.body).toContain('confirmed via Clash of Clans API');
    expect(msg.body).not.toContain('should be done');
  });

  it('uses "should be done" wording for elapsed export/manual timers', () => {
    const msg = formatUpgradeNotification({
      itemName: 'Cannon',
      toLevel: 21,
      villageName: 'Chief Main',
      eventKind: 'should_be_done',
    });

    expect(msg.confidence).toBe('estimated');
    expect(msg.title).toBe('Cannon should be done');
    expect(msg.body).toContain('should be done');
    expect(msg.body).toContain('Re-import to confirm');
  });

  it('uses cancelled warning wording for stale upgrades', () => {
    const msg = formatUpgradeNotification({
      itemName: 'Barbarian King',
      toLevel: 95,
      villageName: 'Chief Main',
      eventKind: 'stale',
    });

    expect(msg.confidence).toBe('warning');
    expect(msg.title).toBe('Barbarian King upgrade may be cancelled');
    expect(msg.body).toContain('did not increase');
  });
});

describe('findDueNotifications', () => {
  it('emits confirmed_finished (API), should_be_done (elapsed timer), and stale with exact wording', () => {
    const village = makeVillage([
      {
        id: 'u-api-done',
        groupUid: 'g-bk',
        itemId: 28000000,
        village: 'home',
        kind: 'level',
        fromLevel: 94,
        toLevel: 95,
        endsAt: NOW - 10_000,
        source: 'api',
        createdAt: NOW - 86_400_000,
        status: 'confirmed_finished',
        statusAt: NOW - 5_000,
      },
      {
        id: 'u-export-elapsed',
        groupUid: 'g-cannon',
        itemId: 1000008,
        village: 'home',
        kind: 'level',
        fromLevel: 20,
        toLevel: 21,
        endsAt: NOW - 60_000,
        source: 'export',
        createdAt: NOW - 86_400_000,
        status: 'in_progress',
      },
      {
        id: 'u-stale',
        groupUid: 'g-bk-2',
        itemId: 28000000,
        village: 'home',
        kind: 'level',
        fromLevel: 93,
        toLevel: 94,
        endsAt: NOW - 120_000,
        source: 'api',
        createdAt: NOW - 86_400_000,
        status: 'stale',
        statusAt: NOW - 30_000,
        staleReason: 'not_confirmed',
      },
      {
        id: 'u-still-running',
        groupUid: 'g-cannon-2',
        itemId: 1000008,
        village: 'home',
        kind: 'level',
        fromLevel: 19,
        toLevel: 20,
        endsAt: NOW + 600_000,
        source: 'export',
        createdAt: NOW - 10_000,
        status: 'in_progress',
      },
      {
        id: 'u-manual-confirmed',
        groupUid: 'g-cannon-3',
        itemId: 1000008,
        village: 'home',
        kind: 'level',
        fromLevel: 18,
        toLevel: 19,
        endsAt: NOW - 5_000,
        source: 'manual',
        createdAt: NOW - 10_000,
        status: 'confirmed_finished',
        statusAt: NOW - 1_000,
      },
    ]);

    const due = findDueNotifications(village, MOCK_DATASET, NOW, ALL_PREFS, new Set());
    // 3 qualifying upgrades * 2 enabled channels (web_push, discord) = 6
    expect(due).toHaveLength(6);

    const apiEvents = due.filter((d) => d.upgradeId === 'u-api-done');
    expect(apiEvents.map((d) => d.channel).sort()).toEqual(['discord', 'web_push']);
    expect(apiEvents[0]?.eventKind).toBe('confirmed_finished');
    expect(apiEvents[0]?.title).toBe('Barbarian King finished!');

    const elapsedEvents = due.filter((d) => d.upgradeId === 'u-export-elapsed');
    expect(elapsedEvents).toHaveLength(2);
    expect(elapsedEvents[0]?.eventKind).toBe('should_be_done');
    expect(elapsedEvents[0]?.title).toBe('Cannon should be done');

    const staleEvents = due.filter((d) => d.upgradeId === 'u-stale');
    expect(staleEvents).toHaveLength(2);
    expect(staleEvents[0]?.eventKind).toBe('stale');
    expect(staleEvents[0]?.title).toBe('Barbarian King upgrade may be cancelled');
  });

  it('respects user event preferences and channel toggles', () => {
    const village = makeVillage([
      {
        id: 'u-api-done',
        groupUid: 'g-bk',
        itemId: 28000000,
        village: 'home',
        kind: 'level',
        fromLevel: 94,
        toLevel: 95,
        endsAt: NOW - 10_000,
        source: 'api',
        createdAt: NOW - 86_400_000,
        status: 'confirmed_finished',
        statusAt: NOW - 5_000,
      },
      {
        id: 'u-export-elapsed',
        groupUid: 'g-cannon',
        itemId: 1000008,
        village: 'home',
        kind: 'level',
        fromLevel: 20,
        toLevel: 21,
        endsAt: NOW - 60_000,
        source: 'export',
        createdAt: NOW - 86_400_000,
        status: 'in_progress',
      },
    ]);

    const due = findDueNotifications(
      village,
      MOCK_DATASET,
      NOW,
      {
        notifyFinished: false,
        notifyShouldBeDone: true,
        notifyStale: false,
        emailEnabled: true,
      },
      new Set(),
    );

    expect(due).toHaveLength(1);
    expect(due[0]?.upgradeId).toBe('u-export-elapsed');
    expect(due[0]?.channel).toBe('email');
  });

  it('ignores upgrades finished or ended more than 24h ago', () => {
    const village = makeVillage([
      {
        id: 'u-old-api',
        groupUid: 'g-bk',
        itemId: 28000000,
        village: 'home',
        kind: 'level',
        fromLevel: 94,
        toLevel: 95,
        endsAt: NOW - NOTIFICATION_LOOKBACK_MS - 60_000,
        source: 'api',
        createdAt: NOW - NOTIFICATION_LOOKBACK_MS - 120_000,
        status: 'confirmed_finished',
        statusAt: NOW - NOTIFICATION_LOOKBACK_MS - 1_000,
      },
      {
        id: 'u-old-timer',
        groupUid: 'g-cannon',
        itemId: 1000008,
        village: 'home',
        kind: 'level',
        fromLevel: 20,
        toLevel: 21,
        endsAt: NOW - NOTIFICATION_LOOKBACK_MS - 1_000,
        source: 'export',
        createdAt: NOW - NOTIFICATION_LOOKBACK_MS - 10_000,
        status: 'in_progress',
      },
    ]);

    const due = findDueNotifications(village, MOCK_DATASET, NOW, ALL_PREFS, new Set());
    expect(due).toHaveLength(0);
  });

  it('emits zero duplicates when alreadySentKeys contains prior deliveries', () => {
    const village = makeVillage([
      {
        id: 'u-export-elapsed',
        groupUid: 'g-cannon',
        itemId: 1000008,
        village: 'home',
        kind: 'level',
        fromLevel: 20,
        toLevel: 21,
        endsAt: NOW - 60_000,
        source: 'export',
        createdAt: NOW - 86_400_000,
        status: 'in_progress',
      },
    ]);

    const sent = new Set<string>([
      notificationIdempotencyKey('#2PP', 'u-export-elapsed', 'web_push', 'should_be_done'),
    ]);

    const first = findDueNotifications(village, MOCK_DATASET, NOW, ALL_PREFS, sent);
    expect(first).toHaveLength(1);
    expect(first[0]?.channel).toBe('discord');

    sent.add(first[0]!.idempotencyKey);
    const second = findDueNotifications(village, MOCK_DATASET, NOW, ALL_PREFS, sent);
    expect(second).toHaveLength(0);
  });
});
