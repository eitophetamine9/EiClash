import { getItem } from '../dataset';
import type { ActiveUpgrade, Dataset, Village } from '../types';
import {
  formatUpgradeNotification,
  notificationIdempotencyKey,
  type NotificationChannel,
  type NotificationConfidence,
  type NotificationEventKind,
} from './messages';

/** Ignore upgrades that finished/ended more than 24h ago so backfills don't spam users. */
export const NOTIFICATION_LOOKBACK_MS = 24 * 60 * 60 * 1000;

export interface NotificationSchedulePrefs {
  notifyFinished: boolean;
  notifyShouldBeDone: boolean;
  notifyStale: boolean;
  webPushEnabled?: boolean;
  discordEnabled?: boolean;
  emailEnabled?: boolean;
  channels?: NotificationChannel[];
}

export interface DueNotification {
  villageId: string;
  villageName: string;
  upgradeId: string;
  itemId: number;
  itemName: string;
  toLevel: number;
  channel: NotificationChannel;
  eventKind: NotificationEventKind;
  confidence: NotificationConfidence;
  idempotencyKey: string;
  title: string;
  body: string;
  occurredAt: number;
}

function resolveEnabledChannels(prefs: NotificationSchedulePrefs): NotificationChannel[] {
  if (prefs.channels) {
    return Array.from(new Set(prefs.channels));
  }
  const channels: NotificationChannel[] = [];
  if (prefs.webPushEnabled) channels.push('web_push');
  if (prefs.discordEnabled) channels.push('discord');
  if (prefs.emailEnabled) channels.push('email');
  return channels;
}

function classifyUpgradeEvent(
  upgrade: ActiveUpgrade,
  now: number,
  prefs: NotificationSchedulePrefs,
): { eventKind: NotificationEventKind; occurredAt: number } | null {
  if (upgrade.status === 'confirmed_finished' && upgrade.source === 'api') {
    if (!prefs.notifyFinished) return null;
    return {
      eventKind: 'confirmed_finished',
      occurredAt: upgrade.statusAt ?? upgrade.endsAt,
    };
  }

  if (upgrade.status === 'in_progress' && now >= upgrade.endsAt) {
    if (!prefs.notifyShouldBeDone) return null;
    return {
      eventKind: 'should_be_done',
      occurredAt: upgrade.endsAt,
    };
  }

  if (upgrade.status === 'stale') {
    if (!prefs.notifyStale) return null;
    return {
      eventKind: 'stale',
      occurredAt: upgrade.statusAt ?? upgrade.endsAt,
    };
  }

  return null;
}

/**
 * Pure scheduler that scans a village's upgrades and returns all due notifications
 * across the user's enabled channels that have not already been sent.
 */
export function findDueNotifications(
  village: Village,
  dataset: Dataset,
  now: number,
  prefs: NotificationSchedulePrefs,
  alreadySentKeys: ReadonlySet<string>,
): DueNotification[] {
  const channels = resolveEnabledChannels(prefs);
  if (channels.length === 0) return [];

  const villageName = village.name?.trim() || village.tag || village.id;
  const due: DueNotification[] = [];

  for (const upgrade of village.upgrades) {
    const classified = classifyUpgradeEvent(upgrade, now, prefs);
    if (!classified) continue;

    const { eventKind, occurredAt } = classified;
    if (now - occurredAt > NOTIFICATION_LOOKBACK_MS) {
      continue;
    }

    const itemName = getItem(dataset, upgrade.itemId)?.name ?? `Item #${upgrade.itemId}`;
    const formatted = formatUpgradeNotification({
      itemName,
      toLevel: upgrade.toLevel,
      villageName,
      eventKind,
    });

    for (const channel of channels) {
      const idempotencyKey = notificationIdempotencyKey(
        village.id,
        upgrade.id,
        channel,
        eventKind,
      );
      if (alreadySentKeys.has(idempotencyKey)) continue;

      due.push({
        villageId: village.id,
        villageName,
        upgradeId: upgrade.id,
        itemId: upgrade.itemId,
        itemName,
        toLevel: upgrade.toLevel,
        channel,
        eventKind,
        confidence: formatted.confidence,
        idempotencyKey,
        title: formatted.title,
        body: formatted.body,
        occurredAt,
      });
    }
  }

  return due;
}
